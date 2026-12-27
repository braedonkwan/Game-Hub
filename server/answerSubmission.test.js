const assert = require('node:assert/strict');
const test = require('node:test');
const { applyAnswerSubmission } = require('./answerSubmission');

const round = {
    username: 'Ada', roundId: 'round', options: [{ id: 'one' }, { id: 'two' }],
    startedAt: 1000, answeredAt: 1500,
    payload: { type: 'answer', roundId: 'round', optionId: 'one' },
};

test('accepted option and timing survive a reconnect without allowing a second submission', () => {
    const submissions = new Map();
    assert.equal(applyAnswerSubmission({ ...round, submissions }), true);
    assert.equal(applyAnswerSubmission({ ...round, submissions, username: 'ADA',
        payload: { ...round.payload, optionId: 'two' } }), false);
    assert.deepEqual(submissions.get('ada'), { optionId: 'one', answerTime: 500 });
});

test('stale rounds, unknown options and retired answer formats leave the round unchanged', () => {
    const submissions = new Map();
    for (const payload of [null, { type: 'trivia_answer', answer: 'Venus' }, { name: 'Song', artists: 'Artist' },
        { ...round.payload, roundId: 'previous' }, { ...round.payload, optionId: 'unknown' }]) {
        assert.equal(applyAnswerSubmission({ ...round, submissions, payload }), false);
    }
    assert.equal(applyAnswerSubmission({ ...round, submissions, roundId: null }), false);
    assert.equal(submissions.size, 0);
});

test('timing cannot be negative or non-finite', () => {
    const submissions = new Map();
    assert.equal(applyAnswerSubmission({ ...round, submissions, answeredAt: NaN }), false);
    assert.equal(applyAnswerSubmission({ ...round, submissions, answeredAt: 999 }), true);
    assert.equal(submissions.get('ada').answerTime, 0);
});
