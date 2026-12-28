// @ts-check
const { GAME_STATES } = require('../constants');

const { SET_USERNAME, LOBBY, SESSION_OVER, READY, SETUP, SELECT_ANSWER, SCOREBOARD, GAME_OVER, PLAY_AGAIN, SELECT_GAME } = GAME_STATES;
const UNAVAILABLE = 'This action is no longer available. Refresh the current game state.';

/**
 * Routes validated commands. A command runs only when the sender's current screen offers it.
 * @param {import('../types.js').Room} room @returns {import('../types.js').Room['handleCommand']}
 */
function createCommandHandler(room) {
    const { game, session, flow, members } = room;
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
        if (!client.gameleader) return fail('Only the leader can do that.');
        if (message.type === 'choose_mode' && inLobby) {
            session.choose(message.mode);
            return room.roster.broadcast();
        }
        if (message.type === 'start_session' && inLobby) {
            const error = session.start([...room.clients.values()].filter(room.isJoined).map(entry => entry.username));
            if (error) return fail(error);
            for (const mode of Object.values(room.modes)) mode.onSessionStart();
            return flow.returnToGameSelect();
        }
        if (message.type === 'end_session' && session.running) {
            return flow.finishSession('The leader ended the session. Unfinished match buy-ins were returned.');
        }
        if (message.type === 'open_lobby' && game.phase === SESSION_OVER) {
            session.reset();
            return flow.showRoomState(LOBBY);
        }
        return fail('That action is unavailable right now.');
    }

    /** @param {Client} client @param {string} [gameId] */
    function vote(client, gameId) {
        client.vote = /** @type {Client['vote']} */ (gameId);
        room.roster.broadcast();
    }

    /** Find the action this command performs on the sender's screen, if any. */
    /** @param {Client} client @param {Message} message @param {number} receivedAt @returns {(() => unknown) | undefined} */
    function findAction(client, message, receivedAt) {
        const { state, gameleader: leader } = client;
        const mode = room.mode();
        const canReplay = leader && (state === PLAY_AGAIN || (state === GAME_OVER && mode?.directReplay));
        switch (message.type) {
            case 'set_username':
                return state === SET_USERNAME ? () => members.join(client, message) : undefined;
            case 'vote_game': {
                const { gameId } = message;
                const canVote = state === READY && game.phase === SELECT_GAME && !leader;
                return canVote && (!gameId || flow.isGameAvailable(gameId)) ? () => vote(client, gameId) : undefined;
            }
            case 'select_game':
                return leader && state === SELECT_GAME ? () => flow.selectGame(client, message.gameId) : undefined;
            case 'start_game':
                return leader && state === SETUP ? () => flow.startGame(client, message.settings) : undefined;
            case 'ready':
                return state === SCOREBOARD ? () => flow.confirmReady(client) : undefined;
            case 'play_again':
                return canReplay ? () => flow.replay(client) : undefined;
            case 'setup_game':
                return canReplay ? () => flow.setupAgain(client) : undefined;
            case 'new_game':
                return canReplay || (leader && state === SETUP) ? () => flow.returnToGameSelect() : undefined;
            default:
                return state === SELECT_ANSWER && mode?.answerTypes.some(type => type === message.type)
                    ? () => mode.handleAnswer(client, /** @type {import('../types.js').AnswerCommand} */ (message), receivedAt)
                    : undefined;
        }
    }

    return async (client, message, receivedAt) => {
        if ('roundId' in message && message.roundId !== game.roundId) return room.reject(client, UNAVAILABLE);
        switch (message.type) {
            case 'choose_mode':
            case 'set_entry':
            case 'start_session':
            case 'end_session':
            case 'open_lobby':
                return handleSessionCommand(client, message);
        }
        const action = findAction(client, message, receivedAt);
        if (!action) return room.reject(client, UNAVAILABLE);
        await action();
    };
}

module.exports = { createCommandHandler };
