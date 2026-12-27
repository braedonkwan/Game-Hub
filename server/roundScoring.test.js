const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreRound } = require('./roundScoring');

const scoreboard = {
    1: { username: 'Correct', score: 100, streak: 2 },
    2: { username: 'Wrong', score: 200, streak: 3 },
    3: { username: 'Still answering', score: 300, streak: 1 },
};

test('scoreRound scores only correct submitted trivia answers', () => {
    const result = scoreRound({
        correctOptionId: 'opt-a',
        submissions: new Map([
            ['correct', { optionId: 'opt-a', answerTime: 100 }],
            ['wrong', { optionId: 'opt-b', answerTime: 100 }],
            ['viewer', { optionId: 'opt-a', answerTime: 100 }],
        ]),
        scoreboard,
    });

    assert.deepEqual(result.deltas, { 1: 990, 2: 0, 3: 0 });
    assert.deepEqual(result.outcomes, {
        1: { answered: true, answerTimeMs: 100, correct: true },
        2: { answered: true, answerTimeMs: 100, correct: false },
        3: { answered: false, correct: false },
    });
    assert.equal(result.scoreboard[1].score, 1090);
    assert.equal(result.scoreboard[2].score, 200);
    assert.equal(result.scoreboard[3].score, 300);
    assert.equal(result.scoreboard[1].streak, 3);
    assert.equal(result.scoreboard[2].streak, 0);
    assert.equal(result.scoreboard[3].streak, 0);
    assert.equal(scoreboard[1].score, 100);
    assert.equal(scoreboard[1].streak, 2);
});

test('scoreRound scores Spotify by option ID', () => {
    const result = scoreRound({
        correctOptionId: 'opt-track',
        submissions: new Map([
            [
                'player',
                {
                    optionId: 'opt-track',
                    answerTime: 0,
                },
            ],
        ]),
        scoreboard: { 1: { username: 'Player', score: 0 } },
    });

    assert.deepEqual(result.deltas, { 1: 1000 });
    assert.deepEqual(result.outcomes, {
        1: { answered: true, answerTimeMs: 0, correct: true },
    });
    assert.equal(result.scoreboard[1].score, 1000);
    assert.equal(result.scoreboard[1].streak, 1);
});

test('scoreRound leaves all scores unchanged without a round answer', () => {
    const result = scoreRound({
        submissions: new Map([
            ['player', { optionId: 'opt-a', answerTime: 0 }],
        ]),
        scoreboard: { 1: { username: 'Player', score: 25 } },
    });

    assert.deepEqual(result.deltas, { 1: 0 });
    assert.deepEqual(result.outcomes, {
        1: { answered: true, answerTimeMs: 0, correct: false },
    });
    assert.equal(result.scoreboard[1].score, 25);
    assert.equal(result.scoreboard[1].streak, 0);
});
