const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const {
    buildTriviaPayload,
    buildTriviaSetupPayload,
    createTriviaState,
    fetchTriviaQuestions,
    loadTriviaQuestions,
    triviaKey,
    selectTriviaQuestions,
    getTriviaSetupPayload,
    validateTriviaSetup,
} = require('./trivia');

test('trivia excludes repeated prompts and indistinguishable answers', () => {
    const valid = { question: 'Which planet?', correctAnswer: 'Mars', incorrectAnswers: ['Earth'] };
    const candidates = [
        valid,
        { ...valid, question: ' WHICH   planet? ' },
        { ...valid, question: 'Another?', incorrectAnswers: [' mars '] },
        { ...valid, question: 'Blank?', incorrectAnswers: [' '] },
    ];
    assert.deepEqual(selectTriviaQuestions(candidates, 4, new Map()), [valid]);
});

test('trivia fills limited pools with the oldest repeat after fresh questions', () => {
    const candidates = ['Recent', 'Old', 'New'].map(question => ({
        question, correctAnswer: 'True', incorrectAnswers: ['False'],
    }));
    const history = new Map([['old', 1], ['recent', 2]]);
    const selected = selectTriviaQuestions(candidates, 2, history);
    assert.deepEqual(selected.map(item => item.question).sort(), ['New', 'Old']);
});

test('buildTriviaSetupPayload includes round and answer-time bounds', () => {
    const payload = buildTriviaSetupPayload([{ id: 9, name: 'General' }], {
        setupId: 12,
    });

    assert.equal(payload.type, 'trivia_setup');
    assert.equal(payload.maxRoundsDefault, 5);
    assert.equal(payload.maxRoundsMin, 1);
    assert.equal(payload.maxRoundsMax, 20);
    assert.equal(payload.guessSecondsDefault, 30);
    assert.equal(payload.guessSecondsMin, 5);
    assert.equal(payload.guessSecondsMax, 120);
    assert.deepEqual(payload.types, [
        { id: 'multiple', name: 'Multiple choice' },
        { id: 'boolean', name: 'True or false' },
    ]);
    assert.equal(payload.defaultType, 'multiple');
    assert.deepEqual(payload.categories, [{ id: 9, name: 'General' }]);
    assert.equal(payload.setupId, 12);
});

test('Trivia preserves distinct API, network, and timeout failures with actionable messages', async () => {
    const originalGet = axios.get;
    try {
        const cases = [
            [async () => ({ data: { response_code: 1 } }), 'no_results', /fewer questions/],
            [async () => ({ data: { response_code: 2 } }), 'invalid_settings', /Change your/],
            [async () => ({ data: { response_code: 5 } }), 'rate_limited', /Wait 5 seconds/],
            [async () => { throw Object.assign(new Error('secret service details'), { code: 'ETIMEDOUT' }); }, 'timeout', /try again/i],
            [async () => { throw new Error('secret service details'); }, 'network', /internet connection/],
            [async () => { throw { response: { status: 503 } }; }, 'service', /unavailable/],
            [async () => ({ data: { response_code: 0, results: [{}] } }), 'invalid_response', /invalid question/],
        ];
        for (const [response, code, message] of cases) {
            axios.get = response;
            await assert.rejects(fetchTriviaQuestions(1), (error) => {
                assert.equal(error.code, code);
                assert.match(error.message, message);
                assert.doesNotMatch(error.message, /secret service details/);
                return true;
            });
        }
        axios.get = async () => { throw { response: { status: 429, headers: { 'retry-after': '12' } } }; };
        await assert.rejects(fetchTriviaQuestions(1), (error) => error.code === 'rate_limited' && error.retryAfterMs === 12000);
    } finally { axios.get = originalGet; }
});

test('a cancelled categories request cannot poison the next leader request', async () => {
    const originalGet = axios.get;
    const controller = new AbortController();
    let requests = 0;
    axios.get = (_url, { signal }) => {
        requests++;
        if (requests > 1) return Promise.resolve({ data: { trivia_categories: [{ id: 9, name: 'General' }] } });
        return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('cancelled'), { code: 'ERR_CANCELED' })), { once: true }));
    };
    try {
        const first = getTriviaSetupPayload({ signal: controller.signal });
        const rejected = assert.rejects(first, /cancelled/);
        controller.abort();
        const second = await getTriviaSetupPayload();
        await rejected;
        assert.equal(requests, 2);
        assert.deepEqual(second.categories, [{ id: 9, name: 'General' }]);
    } finally { axios.get = originalGet; }
});

test('validateTriviaSetup accepts category, difficulty, type, and answer time', () => {
    assert.deepEqual(
        validateTriviaSetup({
            maxRounds: 4,
            category: 9,
            difficulty: 'hard',
            type: 'boolean',
            guessSeconds: 45,
        }),
        {
            ok: true,
            rounds: 4,
            guessMs: 45000,
            category: 9,
            difficulty: 'hard',
            type: 'boolean',
        }
    );
});

test('validateTriviaSetup rejects invalid answer time', () => {
    assert.deepEqual(
        validateTriviaSetup({
            maxRounds: 4,
            guessSeconds: 121,
        }),
        {
            ok: false,
            error: 'Answer time must be between 5 and 120 seconds.',
        }
    );
});

test('fetchTriviaQuestions requests configured question type', async () => {
    const originalGet = axios.get;
    const calls = [];
    axios.get = async (url, options) => {
        calls.push({ url, options });
        return {
            data: {
                response_code: 0,
                results: [
                    {
                        category: 'Science &amp; Nature',
                        difficulty: 'easy',
                        type: 'boolean',
                        question: 'Is this a test?',
                        correct_answer: 'True',
                        incorrect_answers: ['False'],
                    },
                ],
            },
        };
    };

    try {
        const questions = await fetchTriviaQuestions(1, {
            category: 9,
            difficulty: 'easy',
            type: 'boolean',
        });

        assert.equal(calls.length, 1);
        assert.equal(calls[0].url, 'https://opentdb.com/api.php');
        assert.deepEqual(calls[0].options.params, {
            amount: 1,
            encode: 'url3986',
            type: 'boolean',
            category: 9,
            difficulty: 'easy',
        });
        assert.deepEqual(questions, [
            {
                category: 'Science & Nature',
                difficulty: 'easy',
                question: 'Is this a test?',
                type: 'boolean',
                correctAnswer: 'True',
                incorrectAnswers: ['False'],
            },
        ]);
    } finally {
        axios.get = originalGet;
    }
});

test('a small category falls back to the requested count when extra questions run out', async t => {
    const amounts = [];
    t.mock.method(axios, 'get', async (url, { params }) => {
        amounts.push(params.amount);
        if (params.amount > 1) return { data: { response_code: 1 } };
        return { data: { response_code: 0, results: [{
            question: 'Is this a test?', type: 'boolean', correct_answer: 'True', incorrect_answers: ['False'],
        }] } };
    });
    const questions = await fetchTriviaQuestions(1, { type: 'boolean', extraQuestions: 1 });
    assert.deepEqual(amounts, [2, 1]);
    assert.equal(questions.length, 1);
});

test('fetchTriviaQuestions cleans encoded trivia text', async () => {
    const originalGet = axios.get;
    axios.get = async () => ({
        data: {
            response_code: 0,
            results: [
                {
                    category: 'Entertainment: Film',
                    difficulty: 'medium',
                    type: 'multiple',
                    question: 'Who%20said%20%22I%27ll%20be%20back%22%3F',
                    correct_answer: 'Arnold%20%26%20Co.',
                    incorrect_answers: [
                        'Someone%20else',
                        'No%20one',
                        'Cafe%20owner%21',
                    ],
                },
            ],
        },
    });

    try {
        const questions = await fetchTriviaQuestions(1);

        assert.deepEqual(questions[0], {
            category: 'Entertainment: Film',
            difficulty: 'medium',
            question: 'Who said "I\'ll be back"?',
            type: 'multiple',
            correctAnswer: 'Arnold & Co.',
            incorrectAnswers: ['Someone else', 'No one', 'Cafe owner!'],
        });
    } finally {
        axios.get = originalGet;
    }
});

test('buildTriviaPayload includes question metadata', () => {
    const trivia = createTriviaState({
        questions: [
            {
                category: 'Entertainment: Music',
                difficulty: 'medium',
                type: 'multiple',
                question: 'Which album came first?',
                correctAnswer: 'A',
                incorrectAnswers: ['B', 'C', 'D'],
            },
        ],
    });

    const payload = buildTriviaPayload({ trivia, round: 1, total: 3 });

    assert.equal(payload.type, 'trivia_question');
    assert.equal(payload.category, 'Entertainment: Music');
    assert.equal(payload.difficulty, 'medium');
    assert.equal(payload.questionType, 'multiple');
    assert.equal(payload.round, 1);
    assert.equal(payload.total, 3);
});

test('General Knowledge can fill every 20-round configuration offline', async t => {
    t.mock.method(axios, 'get', async () => { throw new Error('offline'); });
    assert.ok(buildTriviaSetupPayload().categories.some(c => c.id === 9));
    const all = [];
    for (const difficulty of ['easy', 'medium', 'hard']) {
        for (const type of ['multiple', 'boolean']) {
            const pool = await loadTriviaQuestions(20, { category: '9', difficulty, type });
            assert.equal(pool.length, type === 'multiple' ? 30 : 20);
            if (type === 'boolean') assert.equal(pool.filter(q => q.correctAnswer === 'True').length, 10);
            for (const q of pool) {
                assert.equal(q.category, 'General Knowledge');
                assert.equal(q.difficulty, difficulty);
                assert.equal(q.type, type);
                assert.equal(q.incorrectAnswers.length, type === 'multiple' ? 3 : 1);
            }
            all.push(...pool);
        }
    }
    assert.equal(selectTriviaQuestions(all, all.length, new Map()).length, 150);
    assert.equal((await loadTriviaQuestions(20, { category: 'any' })).length, 90);
    await assert.rejects(loadTriviaQuestions(5, { category: 12 }), { code: 'network' });
});

test('local questions supplement matching API results and respect play history', async t => {
    t.mock.method(axios, 'get', async () => ({ data: { response_code: 0, results: [{
        question: 'Remote prompt', correct_answer: 'True', incorrect_answers: ['False'], type: 'boolean',
    }] } }));
    const settings = { category: 9, type: 'boolean', difficulty: 'easy' };
    const first = await loadTriviaQuestions(1, settings);
    assert.equal(first.length, 2);
    assert.equal(first[0].question, 'Remote prompt');
    const history = new Map(first.map((q, i) => [triviaKey(q.question), i + 1]));
    const replay = await loadTriviaQuestions(1, settings, history);
    assert.ok(!history.has(triviaKey(selectTriviaQuestions(replay, 1, history)[0].question)));
    assert.equal((await loadTriviaQuestions(1, { category: 12 })).length, 1);
    assert.equal((await loadTriviaQuestions(1, { category: 'any' })).length, 2);
});

const historyQuestion = {
    type: 'text_choice', difficulty: 'medium', category: 'history',
    question: { text: 'Which year?' }, correctAnswer: '1900', incorrectAnswers: ['1800','1700','1600'],
};

test('parallel sources respect filters and deduplicate prompts across databases', async t => {
    const urls = [];
    const controller = new AbortController();
    let release;
    t.mock.method(axios, 'get', async (url, { params, signal }) => {
        urls.push(url);
        assert.equal(signal, controller.signal);
        if (url.includes('opentdb.com')) {
            await new Promise(resolve => { release = resolve; });
            return { data: { response_code: 0, results: [{
                question: ' WHICH year ', correct_answer: '1900', incorrect_answers: ['1500','1700','1600'],
                difficulty: 'medium', category: 'History', type: 'multiple',
            }] } };
        }
        if (!url.includes('the-trivia-api.com')) throw new Error('Optional provider unavailable');
        assert.deepEqual(params, { limit: 4, categories: 'history', difficulties: 'medium' });
        return { data: [historyQuestion, { ...historyQuestion, question: { text: 'Who ruled?' } },
            { ...historyQuestion, category: 'music' }, { ...historyQuestion, difficulty: 'easy' }, null] };
    });
    const pending = loadTriviaQuestions(3, { category: 23, difficulty: 'medium', extraQuestions: 1, signal: controller.signal });
    assert.ok(urls.some(url => url.includes('the-trivia-api.com')));
    release();
    const pool = await pending;
    assert.equal(pool.length, 3);
    const selected = selectTriviaQuestions(pool, 3, new Map());
    assert.equal(selected.length, 2);
    assert.ok(selected.every(q => q.category === 'History' && q.difficulty === 'medium'));
});

test('The Trivia API carries a matching game during an OpenTDB outage and skips unsupported filters', async t => {
    t.mock.method(axios, 'get', async url => {
        if (url.includes('the-trivia-api.com')) return { data: [historyQuestion] };
        throw new Error('offline');
    });
    const pool = await loadTriviaQuestions(1, { category: 23 });
    assert.equal(pool[0].question, 'Which year?');
    await assert.rejects(loadTriviaQuestions(1, { category: 23, type: 'boolean' }), { code: 'network' });
    await assert.rejects(loadTriviaQuestions(1, { category: 15 }), { code: 'network' });
});

test('QuizAPI accepts single-answer questions only and keeps its key server-side', async t => {
    const oldKey = process.env.QUIZAPI_KEY;
    process.env.QUIZAPI_KEY = 'test-key';
    t.after(() => {
        if (oldKey === undefined) delete process.env.QUIZAPI_KEY;
        else process.env.QUIZAPI_KEY = oldKey;
    });
    const row = { category: 'Music', text: 'Is this music?', difficulty: 'EASY', type: 'TRUE_FALSE',
        answers: [{ text: 'True', isCorrect: true }, { text: 'False', isCorrect: false }] };
    t.mock.method(axios, 'get', async (url, options) => {
        if (!url.includes('quizapi.io')) throw new Error('offline');
        assert.equal(options.headers.Authorization, 'Bearer test-key');
        assert.equal(options.params.category, 'Music');
        assert.equal(options.params.type, 'TRUE_FALSE');
        return { data: { data: [row, { ...row, answers: [row.answers[0], row.answers[0]] }] } };
    });
    const pool = await loadTriviaQuestions(1, { category: 12, difficulty: 'easy', type: 'boolean' });
    assert.deepEqual(pool, [{ category: 'Entertainment: Music', question: row.text, difficulty: 'easy',
        type: 'boolean', correctAnswer: 'True', incorrectAnswers: ['False'] }]);
});

test('cancelling a game does not start an offline round', async t => {
    const controller = new AbortController();
    t.mock.method(axios, 'get', async () => { controller.abort(); throw new Error('cancelled'); });
    await assert.rejects(loadTriviaQuestions(5, { signal: controller.signal }), { name: 'AbortError' });
});
