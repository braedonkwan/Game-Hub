// @ts-check
const { GAME_STATES } = require('../constants');

const { SET_USERNAME, LOBBY, SESSION_OVER, SETUP, SELECT_ANSWER, SCOREBOARD, GAME_OVER, PLAY_AGAIN, SELECT_GAME } = GAME_STATES;
const UNAVAILABLE = 'This action is no longer available. Refresh the current game state.';

/**
 * Routes validated commands. A command runs only when the sender's current screen offers it.
 * @param {import('../types.js').Room} room @returns {import('../types.js').Room['handleCommand']}
 */
function createCommandHandler(room) {
    const { game, session, flow, members, ballots, jobs } = room;
    /** @typedef {import('../types.js').ClientRecord} Client @typedef {import('../../shared/types.js').ClientMessage} Message */

    /** Lobby and session commands depend on the room phase and explain why they fail. */
    /** @param {Client} client @param {Message} message */
    async function handleSessionCommand(client, message) {
        /** @param {string} reason */
        const fail = reason => room.reject(client, reason);
        if (!client.username) return fail('Join the lobby first.');
        const inLobby = game.phase === LOBBY;
        if (message.type === 'set_entry' && inLobby) {
            if (!session.enter(client.username, message.cents)) return fail('Enter a positive starting balance.');
            return room.roster.broadcast();
        }
        if (message.type === 'set_ready' && (inLobby || game.phase === SESSION_OVER)) {
            if (inLobby && !session.mode) return fail('Wait for the leader to choose a mode.');
            if (inLobby && session.survival && !session.entered(client.username)) return fail('Confirm your starting balance first.');
            return ballots.cast(client, { ready: message.ready });
        }
        if (message.type === 'set_ready' && game.phase === SETUP && ballots.counts(client) && !jobs.has('game')) {
            if (!client.gameleader) return ballots.cast(client, { ready: message.ready });
            if (message.ready) return fail('Choose the settings to ready up.');
            // Reopen the form.
            client.ballot.settings = undefined;
            return room.roster.broadcast();
        }
        if (message.type === 'set_ready') return fail(UNAVAILABLE);
        if (!client.gameleader) return fail('Only the leader can do that.');
        if (message.type === 'choose_mode' && inLobby) {
            // Everyone readied up for the old mode.
            if (session.mode !== message.mode) ballots.clear();
            session.choose(message.mode);
            return room.roster.broadcast();
        }
        if (message.type === 'end_session' && session.running) {
            return flow.finishSession('The leader ended the session. Unfinished match buy-ins were returned.');
        }
        return fail('That action is unavailable right now.');
    }

    /** Find the action this command performs on the sender's screen, if any. */
    /** @param {Client} client @param {Message} message @param {number} receivedAt @returns {(() => unknown) | undefined} */
    function findAction(client, message, receivedAt) {
        const { state, gameleader: leader } = client;
        const mode = room.mode();
        switch (message.type) {
            case 'set_username':
                return state === SET_USERNAME ? () => members.join(client, message) : undefined;
            case 'vote_game': {
                const { gameId } = message;
                const canVote = game.phase === SELECT_GAME && ballots.counts(client);
                return canVote && (!gameId || flow.isGameAvailable(gameId)) ? () => ballots.cast(client, { game: gameId }) : undefined;
            }
            case 'vote_next': {
                const over = game.phase === GAME_OVER || game.phase === PLAY_AGAIN;
                return over && ballots.counts(client) && !jobs.has('game') ? () => ballots.cast(client, { next: message.choice }) : undefined;
            }
            case 'start_game':
                if (!leader || state !== SETUP) return undefined;
                return jobs.has('game') ? () => room.reject(client, 'The game is already starting. Please wait.')
                    : () => ballots.cast(client, { settings: message.settings });
            case 'ready':
                return state === SCOREBOARD ? () => flow.confirmReady(client) : undefined;
            case 'new_game':
                return leader && state === SETUP ? () => flow.returnToGameSelect() : undefined;
            default:
                return state === SELECT_ANSWER && mode?.answerTypes.some(type => type === message.type)
                    ? () => mode.handleAnswer(client, /** @type {import('../types.js').AnswerCommand} */ (message), receivedAt)
                    : undefined;
        }
    }

    return async (client, message, receivedAt) => {
        // Steering never stops, so some always lands just after a round ends. Nobody needs to hear about it.
        const refuse = () => { if (message.type !== 'chomp_steer') room.reject(client, UNAVAILABLE); };
        if ('roundId' in message && message.roundId !== game.roundId) return refuse();
        switch (message.type) {
            case 'choose_mode':
            case 'set_entry':
            case 'set_ready':
            case 'end_session':
                return handleSessionCommand(client, message);
        }
        const action = findAction(client, message, receivedAt);
        if (!action) return refuse();
        await action();
    };
}

module.exports = { createCommandHandler };
