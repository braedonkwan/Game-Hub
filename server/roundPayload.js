const { TRIVIA_GAME_ID } = require('./gameCatalog');
const { buildRoundResult } = require('./roundResult');
const { MAX_ROUND_SCORE } = require('./scoring');

const addRoundMetadata = (
    payload,
    {
        round,
        roundId,
        total,
        roundStartedAt,
        answerDeadlineAt,
        serverSentAt = Date.now(),
        maxScore = MAX_ROUND_SCORE,
    }
) => {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return payload;
    }
    return {
        ...payload,
        round,
        ...(roundId ? { roundId } : {}),
        total,
        roundStartedAt,
        answerDeadlineAt,
        serverSentAt,
        maxScore,
    };
};

const buildSelectionPayload = ({ activeGameId, trivia, selections, roundInfo }) => {
    const payload =
        activeGameId === TRIVIA_GAME_ID ? trivia?.currentPayload : selections;
    return addRoundMetadata(payload, roundInfo);
};

const buildRoundWaitingPayload = ({ gameId, roundInfo, selection, answer, potCents }) => {
    const option = selection?.options?.find(({ id }) => id === answer);
    return {
        type: 'round_waiting',
        gameId,
        ...roundInfo,
        serverSentAt: Date.now(),
        ...(potCents === undefined ? {} : { potCents }),
        ...(option ? {
            lockedAnswer: gameId === TRIVIA_GAME_ID
                ? { answer: option.text }
                : { answer: option.name, detail: option.artists },
        } : {}),
    };
};

const buildScoreboardPayload = ({
    activeGameId,
    lastRoundDeltas,
    lastRoundOutcomes,
    maxRounds,
    round,
    roundId,
    scoreboard,
    selections,
    currentTrack,
    trivia,
}) => ({
    type: 'scoreboard',
    scores: Object.fromEntries(
        Object.entries(scoreboard || {}).map(([id, entry]) => [
            id,
            {
                ...entry,
                delta: lastRoundDeltas?.[id] ?? 0,
                roundOutcome: lastRoundOutcomes?.[id] ?? {
                    answered: false,
                    correct: false,
                },
            },
        ])
    ),
    round,
    ...(roundId ? { roundId } : {}),
    total: maxRounds,
    gameId: activeGameId,
    roundResult: buildRoundResult({
        activeGameId,
        triviaAnswer: trivia?.correctAnswer,
        currentTrack: currentTrack || selections?.['current track'],
    }),
});

module.exports = {
    addRoundMetadata,
    buildRoundWaitingPayload,
    buildScoreboardPayload,
    buildSelectionPayload,
};
