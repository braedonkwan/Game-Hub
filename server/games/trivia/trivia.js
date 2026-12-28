const axios = require('axios');
const { setTimeout: delay } = require('node:timers/promises');
const { decodeHtml, shuffleArray } = require('../../utils');
const { randomUUID } = require('node:crypto');
const { TriviaError, parseRetryAfter, triviaRateLimitError } = require('./triviaErrors');
const generalKnowledge = require('./generalKnowledge.json');
const { additionalRequests, fallbackCategories } = require('./triviaSources');

const GENERAL = { id: 9, name: 'General Knowledge' };
// Each row is a prompt followed by either a truth value or the correct choice and three distractors.
const localQuestions = Object.entries(generalKnowledge).flatMap(([difficulty, rows]) =>
    rows.map(([question, answer, ...others]) => {
        const boolean = typeof answer === 'boolean';
        return {
            category: GENERAL.name, difficulty, question, type: boolean ? 'boolean' : 'multiple',
            correctAnswer: boolean ? (answer ? 'True' : 'False') : answer,
            incorrectAnswers: boolean ? [answer ? 'False' : 'True'] : others,
        };
    }));

const TRIVIA_MIN_ROUNDS = 1;
const TRIVIA_MAX_ROUNDS = 20;
const TRIVIA_DEFAULT_ROUNDS = 5;
const TRIVIA_MIN_GUESS_SECONDS = 5;
const TRIVIA_DEFAULT_GUESS_SECONDS = 30;
const TRIVIA_MAX_GUESS_SECONDS = 120;
const TRIVIA_DEFAULT_CATEGORY = 'any';
const TRIVIA_DEFAULT_DIFFICULTY = 'any';
const TRIVIA_DEFAULT_TYPE = 'multiple';
const TRIVIA_DIFFICULTIES = [
    { id: 'any', name: 'Any difficulty' },
    { id: 'easy', name: 'Easy' },
    { id: 'medium', name: 'Medium' },
    { id: 'hard', name: 'Hard' },
];
const TRIVIA_TYPES = [
    { id: 'multiple', name: 'Multiple choice' },
    { id: 'boolean', name: 'True or false' },
];

const TRIVIA_DIFFICULTY_SET = new Set(['easy', 'medium', 'hard']);
const TRIVIA_TYPE_SET = new Set(['multiple', 'boolean']);

const parseInteger = (value) => {
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : null;
};

const decodeUrlEncodedText = (value) => {
    const text = String(value || '');
    if (!text.includes('%')) {
        return text;
    }
    try {
        return decodeURIComponent(text);
    } catch {
        return text;
    }
};

const cleanTriviaText = (value) =>
    decodeHtml(decodeUrlEncodedText(value)).trim();

let triviaCategoriesCache = [];
let triviaCategoriesRequest = null;

const createTriviaRoundState = () => ({
    index: 0,
    correctAnswer: '',
    correctOptionId: null,
    currentPayload: null,
});

/** @param {Partial<import('../../types.js').TriviaState>} [overrides] @returns {import('../../types.js').TriviaState} */
const createTriviaState = (overrides = {}) => ({
    ...createTriviaRoundState(),
    questions: [],
    category: TRIVIA_DEFAULT_CATEGORY,
    difficulty: TRIVIA_DEFAULT_DIFFICULTY,
    type: TRIVIA_DEFAULT_TYPE,
    ...overrides,
});

const loadTriviaCategories = async (signal) => {
    if (triviaCategoriesCache.length) {
        return triviaCategoriesCache;
    }
    if (triviaCategoriesRequest && !triviaCategoriesRequest.signal?.aborted
        && triviaCategoriesRequest.signal === signal) {
        return triviaCategoriesRequest.promise;
    }
    const request = { signal, promise: null };
    request.promise = axios
        .get('https://opentdb.com/api_category.php', { timeout: 10000, signal })
        .then((resp) => {
            if (!Array.isArray(resp.data?.trivia_categories)
                || !resp.data.trivia_categories.every((entry) => Number.isInteger(entry?.id) && entry.id >= 0 && typeof entry.name === 'string')) {
                throw new TriviaError('invalid_response', 'Trivia returned an invalid category list. Please try again.');
            }
            const categories = resp.data.trivia_categories;
            triviaCategoriesCache = categories.map((category) => ({
                id: category.id,
                name: decodeHtml(category.name),
            }));
            return triviaCategoriesCache;
        })
        .catch((err) => {
            throw toTriviaError(err, signal);
        })
        .finally(() => {
            if (triviaCategoriesRequest === request) triviaCategoriesRequest = null;
        });
    triviaCategoriesRequest = request;
    return request.promise;
};

function toTriviaError(error, signal) {
    if (signal?.aborted || axios.isCancel(error) || error instanceof TriviaError) return error;
    if (error?.response?.status === 429) {
        return triviaRateLimitError(parseRetryAfter(error.response.headers?.['retry-after']));
    }
    if (['ECONNABORTED', 'ETIMEDOUT'].includes(error?.code)) {
        return new TriviaError('timeout', 'Trivia took too long to respond. Please try again.');
    }
    if (error?.response) {
        return new TriviaError('service', 'The trivia service is unavailable. Please try again shortly.');
    }
    return new TriviaError('network', 'Cannot reach the trivia service. Check your internet connection, then try again.');
}

const buildTriviaSetupPayload = (categories = [], overrides = {}) => {
    return {
        type: 'trivia_setup',
        maxRoundsDefault: TRIVIA_DEFAULT_ROUNDS,
        maxRoundsMin: TRIVIA_MIN_ROUNDS,
        maxRoundsMax: TRIVIA_MAX_ROUNDS,
        guessSecondsDefault: TRIVIA_DEFAULT_GUESS_SECONDS,
        guessSecondsMin: TRIVIA_MIN_GUESS_SECONDS,
        guessSecondsMax: TRIVIA_MAX_GUESS_SECONDS,
        categories: !categories.length ? fallbackCategories :
            categories.some(entry => entry.id === GENERAL.id) ? categories : [GENERAL, ...categories],
        difficulties: TRIVIA_DIFFICULTIES,
        types: TRIVIA_TYPES,
        defaultCategory: TRIVIA_DEFAULT_CATEGORY,
        defaultDifficulty: TRIVIA_DEFAULT_DIFFICULTY,
        defaultType: TRIVIA_DEFAULT_TYPE,
        setupId: overrides.setupId ?? 0,
        ...overrides,
    };
};

const getTriviaSetupPayload = async ({ signal, ...overrides } = {}) => {
    const categories = await loadTriviaCategories(signal);
    return buildTriviaSetupPayload(categories, overrides);
};

const normalizeTriviaCategory = (value) => {
    if (!value || value === TRIVIA_DEFAULT_CATEGORY) {
        return null;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
};

const normalizeTriviaDifficulty = (value) => {
    if (!value || value === TRIVIA_DEFAULT_DIFFICULTY) {
        return null;
    }
    const normalized = String(value).toLowerCase();
    return TRIVIA_DIFFICULTY_SET.has(normalized) ? normalized : null;
};

const normalizeTriviaType = (value) => {
    if (!value || value === TRIVIA_DEFAULT_TYPE) {
        return TRIVIA_DEFAULT_TYPE;
    }
    const normalized = String(value).toLowerCase();
    return TRIVIA_TYPE_SET.has(normalized) ? normalized : TRIVIA_DEFAULT_TYPE;
};

const validateTriviaSetup = (cfg) => {
    const rounds = parseInteger(cfg?.['max rounds'] ?? cfg?.maxRounds);
    if (rounds === null) {
        return { ok: false, error: 'Questions must be a whole number.' };
    }
    if (rounds < TRIVIA_MIN_ROUNDS || rounds > TRIVIA_MAX_ROUNDS) {
        return {
            ok: false,
            error: `Questions must be between ${TRIVIA_MIN_ROUNDS} and ${TRIVIA_MAX_ROUNDS}.`,
        };
    }

    const guessSeconds =
        parseInteger(cfg?.guessSeconds ?? cfg?.['guess seconds']) ??
        TRIVIA_DEFAULT_GUESS_SECONDS;
    if (
        guessSeconds < TRIVIA_MIN_GUESS_SECONDS ||
        guessSeconds > TRIVIA_MAX_GUESS_SECONDS
    ) {
        return {
            ok: false,
            error: `Answer time must be between ${TRIVIA_MIN_GUESS_SECONDS} and ${TRIVIA_MAX_GUESS_SECONDS} seconds.`,
        };
    }

    return {
        ok: true,
        rounds,
        guessMs: guessSeconds * 1000,
        category: normalizeTriviaCategory(cfg?.category) ?? TRIVIA_DEFAULT_CATEGORY,
        difficulty:
            normalizeTriviaDifficulty(cfg?.difficulty) ?? TRIVIA_DEFAULT_DIFFICULTY,
        type: normalizeTriviaType(cfg?.type),
    };
};

const toTriviaQuestion = (question) => ({
    category: cleanTriviaText(question.category),
    difficulty: String(question.difficulty || ''),
    question: cleanTriviaText(question.question),
    type: String(question.type || TRIVIA_DEFAULT_TYPE),
    correctAnswer: cleanTriviaText(question.correct_answer),
    incorrectAnswers: Array.isArray(question.incorrect_answers)
        ? question.incorrect_answers.map(cleanTriviaText)
        : [],
});

const buildTriviaPayload = ({ trivia, round, total }) => {
    const question = trivia.questions[trivia.index];
    if (!question) {
        return null;
    }
    const answer = { id: randomUUID(), text: question.correctAnswer };
    const options = shuffleArray([...question.incorrectAnswers.map((text) => ({ id: randomUUID(), text })), answer]);
    trivia.correctAnswer = question.correctAnswer;
    trivia.correctOptionId = answer.id;
    trivia.currentPayload = {
        type: 'trivia_question',
        category: question.category,
        difficulty: question.difficulty,
        question: question.question,
        questionType: question.type,
        options,
        round,
        total,
    };
    return trivia.currentPayload;
};

const answerKey = text => text.normalize('NFC').trim().replace(/\s+/g, ' ')
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').toLowerCase();
const triviaKey = text => answerKey(text).replace(/\s*[?.!]+$/, '');

function selectTriviaQuestions(candidates, rounds, history) {
    const unique = new Map();
    for (const candidate of candidates) {
        const key = triviaKey(candidate.question);
        if (!key || unique.has(key)) continue;
        const answers = [candidate.correctAnswer, ...candidate.incorrectAnswers].map(answerKey);
        if (answers.length < 2 || answers.includes('') || new Set(answers).size !== answers.length) continue;
        unique.set(key, candidate);
    }
    // Randomize ties, then prefer unseen questions and the least recently played repeats.
    const keys = shuffleArray([...unique.keys()]);
    keys.sort((a, b) => (history.get(a) ?? 0) - (history.get(b) ?? 0));
    return shuffleArray(keys.slice(0, rounds).map(key => unique.get(key)));
}

async function loadTriviaQuestions(amount, settings = {}, history = new Map()) {
    const category = normalizeTriviaCategory(settings.category);
    const type = normalizeTriviaType(settings.type);
    const difficulty = normalizeTriviaDifficulty(settings.difficulty);
    const { signal, extraQuestions = 0 } = settings;
    signal?.throwIfAborted();
    const limit = Math.min(50, amount + extraQuestions);
    const results = await Promise.allSettled([
        fetchTriviaQuestions(amount, settings),
        ...additionalRequests({ category, difficulty, type, limit, signal }),
    ]);
    signal?.throwIfAborted();
    const remote = results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
    if (category !== null && category !== GENERAL.id) {
        if (!remote.length && results[0].status === 'rejected') throw results[0].reason;
        return remote;
    }
    const local = localQuestions.filter(q => q.type === type && (!difficulty || difficulty === q.difficulty));
    if (!remote.length) return local;
    // Sample roughly one local batch for General Knowledge, less for Any Category.
    const fresh = selectTriviaQuestions(remote, remote.length, history)
        .filter(q => !history.has(triviaKey(q.question)));
    const sampleSize = Math.max(amount - fresh.length, Math.ceil(limit / (category === null ? 4 : 1)));
    const seen = new Set(fresh.map(q => triviaKey(q.question)));
    return [...remote, ...selectTriviaQuestions(local.filter(q => !seen.has(triviaKey(q.question))), sampleSize, history)];
}

async function fetchTriviaQuestions(amount, { category, difficulty, type, signal, extraQuestions = 0 } = {}) {
    const count = Math.min(Math.max(amount, TRIVIA_MIN_ROUNDS), TRIVIA_MAX_ROUNDS);
    const normalizedCategory = normalizeTriviaCategory(category);
    const normalizedDifficulty = normalizeTriviaDifficulty(difficulty);
    const normalizedType = normalizeTriviaType(type);
    try {
        const request = size => axios.get('https://opentdb.com/api.php', {
            timeout: 10000,
            signal,
            params: {
                amount: size,
                encode: 'url3986',
                type: normalizedType,
                ...(normalizedCategory ? { category: normalizedCategory } : {}),
                ...(normalizedDifficulty ? { difficulty: normalizedDifficulty } : {}),
            },
        });
        const sampleSize = Math.min(50, count + extraQuestions);
        let resp = await request(sampleSize);
        if (resp.data?.response_code === 1 && sampleSize > count) {
            // Narrow categories may only support the original round count.
            await delay(5100, undefined, { signal });
            resp = await request(count);
        }
        switch (resp.data?.response_code) {
            case 0: break;
            case 1: throw new TriviaError('no_results', 'Not enough trivia questions match these settings. Try fewer questions or a different topic or difficulty.');
            case 2: throw new TriviaError('invalid_settings', 'Trivia rejected these settings. Change your question settings and try again.');
            case 5: throw triviaRateLimitError();
            default: throw new TriviaError('service', 'The trivia service is unavailable. Please try again shortly.');
        }
        if (!Array.isArray(resp.data.results) || !resp.data.results.length
            || !resp.data.results.every((question) => typeof question?.question === 'string'
                && typeof question.correct_answer === 'string' && Array.isArray(question.incorrect_answers)
                && question.incorrect_answers.length > 0 && question.incorrect_answers.every((answer) => typeof answer === 'string'))) {
            throw new TriviaError('invalid_response', 'Trivia returned an invalid question list. Please try again.');
        }
        return resp.data.results.map(toTriviaQuestion);
    } catch (err) {
        throw toTriviaError(err, signal);
    }
}

module.exports = {
    TRIVIA_DEFAULT_CATEGORY,
    TRIVIA_DEFAULT_DIFFICULTY,
    TRIVIA_DEFAULT_GUESS_SECONDS,
    TRIVIA_DEFAULT_TYPE,
    TRIVIA_MAX_ROUNDS,
    TRIVIA_MAX_GUESS_SECONDS,
    TRIVIA_MIN_ROUNDS,
    TRIVIA_MIN_GUESS_SECONDS,
    buildTriviaSetupPayload,
    buildTriviaPayload,
    createTriviaState,
    createTriviaRoundState,
    getTriviaSetupPayload,
    fetchTriviaQuestions,
    loadTriviaQuestions,
    selectTriviaQuestions,
    triviaKey,
    normalizeTriviaCategory,
    normalizeTriviaDifficulty,
    normalizeTriviaType,
    validateTriviaSetup,
};
