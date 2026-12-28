const { GAME_STATES } = require('../../constants');
const { applyTriviaSetup } = require('../quiz/gameSetup');
const { selectTriviaQuestions, triviaKey } = require('./trivia');

function createTriviaController({ game, clients, jobs, quiz, triviaApi, isActiveClient, updateClientState, resetToSetupWithError }) {
    const history = new Map();
    let questionNumber = 0;
    // Kept so a categories response that arrives late cannot erase the reason a start failed.
    let setupError;
    const canSendSetup = client => clients.get(client.id) === client && isActiveClient(client) && client.gameleader
        && game.activeGameId === 'trivia' && game.phase === GAME_STATES.SETUP;

    function resetHistory() {
        history.clear();
        questionNumber = 0;
    }

    function sendTriviaSetup(client, error) {
        setupError = error;
        // A setup ID identifies the form session, not a categories refresh.
        const { setupId } = game;
        const send = (payload) => updateClientState(client, GAME_STATES.SETUP,
            { ...payload, setupId, ...(setupError ? { error: setupError } : {}) });
        send(triviaApi.buildTriviaSetupPayload([]));
        jobs.run('trivia-setup:' + client.id,
            (signal) => triviaApi.getTriviaSetupPayload({ signal, setupId }),
            send,
            { guard: () => canSendSetup(client),
                fail: () => send(triviaApi.buildTriviaSetupPayload([], {
                    error: 'Some categories are unavailable. General Knowledge also works offline.',
                })) });
    }
    function startTriviaRound(predicate, options) {
        const payload = triviaApi.buildTriviaPayload({ trivia: game.trivia, round: game.rounds, total: game.maxRounds });
        if (!payload) return;
        game.correctOptionId = game.trivia.correctOptionId;
        const started = quiz.startRound(predicate, payload, options);
        if (game.phase === GAME_STATES.SELECT_ANSWER) {
            history.set(triviaKey(payload.question), ++questionNumber);
        }
        return started;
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
            return startTriviaRound(predicate, options);
        }, { fail: (error) => resetToSetupWithError(error.message || 'Unable to load trivia questions.') });
    }
    function setup(client, settings, predicate) {
        const validated = triviaApi.validateTriviaSetup(settings);
        if (!validated.ok) { sendTriviaSetup(client, validated.error); return; }
        startTriviaGame(predicate, { resetScores: true }, validated);
    }
    return quiz.createController({
        sendSetup: sendTriviaSetup,
        setup,
        advance() {
            if (quiz.finishIfOver()) return;
            game.rounds++;
            game.trivia.index = game.rounds - 1;
            return startTriviaRound(client => client.state === GAME_STATES.WAITING);
        },
        replay(_client, predicate) {
            game.rounds = 1;
            startTriviaGame(predicate, { resetScores: true });
        },
        onSessionStart: resetHistory,
    });
}

module.exports = { createTriviaController };
