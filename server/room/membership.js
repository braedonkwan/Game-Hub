// @ts-check
const { GAME_STATES, CONNECTION_RECONNECT_GRACE_MS } = require('../constants');
const { normalizeUsername } = require('../utils');
const { cancelReconnectCleanup, createClientRecord, markClientDisconnected, removeDisconnectedClient } = require('./clientLifecycle');
const { applyResumeHandoff, transferPlayerScore, findUsernameConflict, getUsernameConflictMessage } = require('./clientResume');
const { createResumeToken, isValidResumeToken } = require('./session');

const { LOBBY, SESSION_OVER, SELECT_GAME, SETUP, READY, SELECT_ANSWER, WAITING, SCOREBOARD, PLAY_AGAIN } = GAME_STATES;

/** Joins, reconnects and departures. */
/** @param {import('../types.js').Room} room @returns {import('../types.js').Membership} */
function createMembership(room) {
    const { game, clients, session, jobs, timers, timings, limits } = room;
    /** @param {import('../types.js').ClientRecord} client */
    const cancelRemoval = client => cancelReconnectCleanup(client, timers.cancel);

    // The settings belong to the leader's open form, so a start they asked for ends with it.
    /** @param {import('../types.js').ClientRecord} leader */
    function withdrawSettings(leader) {
        jobs.invalidate();
        leader.ballot.settings = undefined;
    }

    /** @type {import('../types.js').Membership['connect']} */
    function connect(id, ws) {
        clients.set(id, createClientRecord({ id, ws }));
        room.roster.broadcast();
    }

    // Send the screen a joining or returning player should see right now.
    /** @param {import('../types.js').ClientRecord} client */
    async function sync(client) {
        const mode = room.mode();
        switch (game.phase) {
            case LOBBY:
            case SESSION_OVER:
                room.updateClientState(client, game.phase);
                return;
            case SELECT_GAME:
                room.flow.sendGameList(client);
                return;
            case SETUP:
                if (client.gameleader) await mode?.sendSetup(client);
                else room.updateClientState(client, READY);
                return;
        }
        if (mode?.sync(client)) {
            if (game.phase === SCOREBOARD && (client.readyRoundId === game.roundId || jobs.has('game'))) client.state = WAITING;
            return;
        }
        room.updateClientState(client, game.phase === PLAY_AGAIN ? PLAY_AGAIN : READY);
    }

    /** @param {import('../types.js').ClientRecord} client @param {import('../types.js').ClientRecord} previous @param {string} username */
    function resume(client, previous, username) {
        // The old socket may still be open during a resume. Its close
        // handler cannot cancel jobs after the old client is removed.
        if (previous.gameleader && game.phase === SETUP) withdrawSettings(previous);
        applyResumeHandoff({
            clients, existingId: previous.id, existingClient: previous, newClient: client, username,
            scoreboard: game.scoreboard, lastRoundDeltas: game.lastRoundDeltas, lastRoundOutcomes: game.lastRoundOutcomes,
            cancelCleanup: cancelRemoval,
        });
    }

    /** @type {import('../types.js').Membership['join']} */
    async function join(client, { username: requested, resumeToken }) {
        const username = normalizeUsername(requested);
        if (!username) return;
        /** @param {string} message */
        const refuse = message => { room.sendJson(client.ws, { type: 'username_error', message }); };

        const previous = findUsernameConflict(clients, client.id, username)?.[1];
        const reservation = session.reservation(username);
        if (previous) {
            if (!isValidResumeToken(previous.resumeToken, resumeToken)) {
                return refuse(getUsernameConflictMessage(previous, room.isActiveClient));
            }
            resume(client, previous, username);
        } else {
            if (reservation && !isValidResumeToken(reservation.resumeToken, resumeToken)) {
                return refuse('That name is reserved for this session. Rejoin from the original tab or choose another name.');
            }
            if ([...clients.values()].filter(entry => entry.username).length >= limits.maxPlayers) {
                return refuse(`The room is full (${limits.maxPlayers} players). Please try again when a place is available.`);
            }
            if (reservation) transferPlayerScore(reservation.id, client.id, username, game);
        }

        client.username = username;
        client.resumeToken = createResumeToken();
        session.join(username);
        await room.leadership.ensure();
        room.sendJson(client.ws, { type: 'session', username, resumeToken: client.resumeToken });
        await sync(client);
        room.roster.broadcast();
        if (game.phase === SCOREBOARD) await room.flow.advanceFromScoreboard();
        else room.mode()?.onJoin(client);
    }

    // The reconnect window has passed. Take the client out of the room and the current game.
    /** @param {import('../types.js').ClientRecord} client */
    async function remove(client) {
        if (clients.get(client.id) !== client) return;
        const delay = room.mode()?.delayRemoval(client) ?? 0;
        if (delay > 0) {
            client.reconnectCleanup = timers.schedule(() => remove(client), delay);
            return;
        }
        const { roomEmpty } = removeDisconnectedClient({
            clients, clientID: client.id, client,
            // A paid entry stays in the running even after the connection expires.
            scoreboard: game.pot?.total ? undefined : game.scoreboard,
        });
        session.disconnect(client);
        if (roomEmpty) return room.flow.resetRoom();

        const mode = room.mode();
        const inMatch = game.phase === SELECT_ANSWER || game.phase === SCOREBOARD;
        // Nobody from this match remains, even within the reconnect window. Release the
        // pot and let the remaining viewers select a new game.
        if (mode && inMatch && ![...clients.values()].some(entry => mode.isEntrant(entry))) {
            return room.flow.returnToGameSelect();
        }
        await mode?.onRemove(client);
        room.roster.broadcast();
        await room.leadership.ensure();
        await room.ballots.settle();
    }

    /** @type {import('../types.js').Membership['disconnect']} */
    async function disconnect(id) {
        const client = clients.get(id);
        if (!client) return;
        const mode = room.mode();
        if (client.gameleader && game.phase === SETUP) withdrawSettings(client);
        // Do not start a replay for an empty room.
        if (game.phase === PLAY_AGAIN && ![...clients.values()].some(entry => entry !== client && room.isJoined(entry))) jobs.invalidate();
        cancelRemoval(client);
        markClientDisconnected(client);
        client.reconnectCleanup = timers.schedule(() => remove(client), timings.reconnectGraceMs ?? CONNECTION_RECONNECT_GRACE_MS);

        if (game.phase === SCOREBOARD) {
            // Do not begin a round for an empty table.
            if (jobs.has('game') && ![...clients.values()].some(room.isParticipant)) mode?.cancelAdvance();
            else room.roster.broadcast();
            await room.flow.advanceFromScoreboard();
        } else {
            room.roster.broadcast();
            mode?.onDisconnect(client);
        }
        await room.leadership.ensure();
        // Everyone still here may already have voted.
        await room.ballots.settle();
    }

    function close() {
        for (const client of clients.values()) cancelRemoval(client);
        clients.clear();
    }

    return { connect, join, disconnect, close };
}

module.exports = { createMembership };
