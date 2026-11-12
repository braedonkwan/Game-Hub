const { GAME_STATES } = require('./constants');
const { applyTriviaSetup } = require('./gameSetup');

function createTriviaController({ game, triviaApi, jobs, canSendSetup, startSelectionPhase, updateClientState, resetToSetupWithError }) {
    function sendTriviaSetup(client, error) {
        // A setup ID identifies the form session, not a categories refresh.
        const metadata = { setupId: game.setupId, ...(error ? { error } : {}) };
        const send = (payload) => updateClientState(client, GAME_STATES.SETUP, { ...payload, ...metadata });
        send(triviaApi.buildTriviaSetupPayload([], metadata));
        jobs.run('trivia-setup:' + client.id,
            (signal) => triviaApi.getTriviaSetupPayload({ signal, ...metadata }),
            send,
            { guard: () => canSendSetup(client, 'trivia'),
                fail: (failure) => send(triviaApi.buildTriviaSetupPayload([], { error: error || failure.message })) });
    }
    function startTriviaRound(predicate, options) {
        const payload = triviaApi.buildTriviaPayload({ trivia: game.trivia, round: game.rounds, total: game.maxRounds });
        if (!payload) return false;
        game.correctOptionId = game.trivia.correctOptionId;
        startSelectionPhase(predicate, payload, options);
        return true;
    }
    function startTriviaGame(predicate, options = {}, validated) {
        if (jobs.has('game')) return;
        const rounds = validated?.rounds ?? game.maxRounds;
        const settings = validated || { category: game.trivia.category, difficulty: game.trivia.difficulty, type: game.trivia.type };
        jobs.invalidate();
        jobs.run('game', (signal) => triviaApi.loadTriviaQuestions(rounds, { ...settings, signal }), (questions) => {
            if (!questions.length) { resetToSetupWithError('No trivia questions found for that topic and difficulty.'); return; }
            if (validated) applyTriviaSetup(game, validated);
            game.maxRounds = Math.min(questions.length, rounds);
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
    return { setup, sendTriviaSetup, startTriviaRound, startTriviaGame };
}

module.exports = { createTriviaController };
