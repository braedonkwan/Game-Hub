const { GAME_STATES } = require('./constants');
const { applyTriviaSetup } = require('./gameSetup');
const { selectTriviaQuestions, triviaKey } = require('./trivia');

function createTriviaController({ game, triviaApi, jobs, canSendSetup, startSelectionPhase, updateClientState, resetToSetupWithError }) {
    const history = new Map();
    let questionNumber = 0;

    function resetHistory() {
        history.clear();
        questionNumber = 0;
    }

    function sendTriviaSetup(client, error) {
        // A setup ID identifies the form session, not a categories refresh.
        const metadata = { setupId: game.setupId, ...(error ? { error } : {}) };
        const send = (payload) => updateClientState(client, GAME_STATES.SETUP, { ...payload, ...metadata });
        send(triviaApi.buildTriviaSetupPayload([], metadata));
        jobs.run('trivia-setup:' + client.id,
            (signal) => triviaApi.getTriviaSetupPayload({ signal, ...metadata }),
            send,
            { guard: () => canSendSetup(client, 'trivia'),
                fail: () => send(triviaApi.buildTriviaSetupPayload([], {
                    error: error || 'Some categories are unavailable. General Knowledge also works offline.',
                })) });
    }
    function startTriviaRound(predicate, options) {
        const payload = triviaApi.buildTriviaPayload({ trivia: game.trivia, round: game.rounds, total: game.maxRounds });
        if (!payload) return false;
        game.correctOptionId = game.trivia.correctOptionId;
        startSelectionPhase(predicate, payload, options);
        if (game.phase === GAME_STATES.SELECT_ANSWER) {
            history.set(triviaKey(payload.question), ++questionNumber);
        }
        return true;
    }
    function startTriviaGame(predicate, options = {}, validated) {
        if (jobs.has('game')) return;
        const rounds = validated?.rounds ?? game.maxRounds;
        const settings = validated || { category: game.trivia.category, difficulty: game.trivia.difficulty, type: game.trivia.type };
        jobs.invalidate();
        const extraQuestions = Math.min(history.size, rounds);
        jobs.run('game', (signal) => triviaApi.loadTriviaQuestions(rounds, { ...settings, signal, extraQuestions }, history), (candidates) => {
            const questions = selectTriviaQuestions(candidates, rounds, history);
            if (!questions.length) {
                return resetToSetupWithError('No usable trivia questions found. Try fewer rounds or a broader topic or difficulty.');
            }
            if (validated) applyTriviaSetup(game, validated);
            game.maxRounds = questions.length;
            game.trivia.questions = questions;
            game.trivia.index = 0;
            startTriviaRound(predicate, options);
        }, { fail: (error) => resetToSetupWithError(error.message || 'Unable to load trivia questions.') });
    }
    function setup(client, settings, predicate) {
        const validated = triviaApi.validateTriviaSetup(settings);
        if (!validated.ok) { sendTriviaSetup(client, validated.error); return; }
        startTriviaGame(predicate, { resetScores: true }, validated);
    }
    return { setup, sendTriviaSetup, startTriviaRound, startTriviaGame, resetHistory };
}

module.exports = { createTriviaController };
