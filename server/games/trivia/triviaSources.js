const axios = require('axios');

// Keep the existing OpenTDB IDs. Skip broader categories that could change the selected topic.
const topics = [
    { id: 9, name: 'General Knowledge', slug: 'general_knowledge' },
    { id: 12, name: 'Entertainment: Music', slug: 'music', quiz: 'Music' },
    { id: 17, name: 'Science & Nature', slug: 'science', quiz: 'Science' },
    { id: 21, name: 'Sports', slug: 'sport_and_leisure' },
    { id: 22, name: 'Geography', slug: 'geography' },
    { id: 23, name: 'History', slug: 'history' },
];
const fallbackCategories = topics.map(({ id, name }) => ({ id, name }));

function validQuestion(q, difficulty) {
    return ['easy', 'medium', 'hard'].includes(q.difficulty)
        && (!difficulty || q.difficulty === difficulty)
        && q.incorrectAnswers.length === (q.type === 'multiple' ? 3 : 1)
        && [q.question, q.category, q.correctAnswer, ...q.incorrectAnswers]
            .every(value => typeof value === 'string' && value.trim());
}

async function theTriviaApi({ limit, topic, difficulty, signal }) {
    const { data } = await axios.get('https://the-trivia-api.com/v2/questions', {
        signal, timeout: 6000,
        params: { limit, ...(topic && { categories: topic.slug }), ...(difficulty && { difficulties: difficulty }) },
    });
    if (!Array.isArray(data)) return [];
    return data.filter(q => q?.type === 'text_choice' && typeof q.category === 'string'
        && (!topic || q.category === topic.slug) && Array.isArray(q.incorrectAnswers))
        .map(q => ({
            type: 'multiple', difficulty: q.difficulty, question: q.question?.text,
            category: topic?.name ?? q.category.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase()),
            correctAnswer: q.correctAnswer, incorrectAnswers: q.incorrectAnswers,
        })).filter(q => validQuestion(q, difficulty));
}

async function quizApi({ limit, topic, difficulty, type, signal }, key) {
    const category = topic?.quiz ?? topic?.name;
    const format = type === 'multiple' ? 'MULTIPLE_CHOICE' : 'TRUE_FALSE';
    const { data } = await axios.get('https://quizapi.io/api/v1/questions', {
        signal, timeout: 6000, headers: { Authorization: 'Bearer ' + key },
        params: { limit, random: 'true', type: format, ...(category && { category }),
            difficulty: difficulty ?? 'easy,medium,hard' },
    });
    if (!Array.isArray(data?.data)) return [];
    const questions = [];
    for (const row of data.data) {
        if (row?.type !== format || !Array.isArray(row.answers) || typeof row.category !== 'string'
            || (category && row.category.toLowerCase() !== category.toLowerCase())) continue;
        const correct = row.answers.filter(a => a?.isCorrect === true);
        if (correct.length !== 1 || !row.answers.every(a => typeof a?.isCorrect === 'boolean')) continue;
        const q = {
            type, category: topic?.name ?? row.category, question: row.text,
            difficulty: String(row.difficulty).toLowerCase(), correctAnswer: correct[0].text,
            incorrectAnswers: row.answers.filter(a => !a.isCorrect).map(a => a.text),
        };
        if (validQuestion(q, difficulty)) questions.push(q);
    }
    return questions;
}

function additionalRequests({ category, ...filters }) {
    const topic = topics.find(t => t.id === category);
    if (category !== null && !topic) return [];
    const requests = [];
    if (filters.type === 'multiple') requests.push(theTriviaApi({ ...filters, topic }));
    const key = process.env.QUIZAPI_KEY?.trim();
    if (key) requests.push(quizApi({ ...filters, topic }, key));
    return requests;
}

module.exports = { additionalRequests, fallbackCategories };
