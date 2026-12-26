const fs = require('node:fs');
const path = require('node:path');

function readStandings(directory, sessionId) {
    const files = fs.existsSync(directory) ? fs.readdirSync(directory)
        .filter(file => file.endsWith('.json')) : [];
    if (!files.length) throw new Error('No saved sessions found.');
    const file = sessionId
        ? files.find(name => name === sessionId + '.json')
        : files.map(name => ({ name, time: fs.statSync(path.join(directory, name)).mtimeMs }))
            .sort((a, b) => b.time - a.time)[0].name;
    if (!file) throw new Error('No record found for that session ID.');
    const saved = JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
    if (file !== saved.sessionId + '.json' || !['survival', 'earn'].includes(saved.mode) ||
        !Array.isArray(saved.standings) || !saved.standings.length) {
        throw new Error('Invalid session record.');
    }
    let net = 0;
    const names = new Set();
    const players = saved.standings.map(({ username, openingCents, balanceCents, byGame }) => {
        const change = balanceCents - openingCents;
        const amounts = Object.values(byGame);
        if (!username || names.has(username.toLowerCase()) ||
            ![openingCents, balanceCents, ...amounts].every(Number.isSafeInteger) ||
            openingCents < 0 || balanceCents < 0 || change !== amounts.reduce((sum, n) => sum + n, 0)) {
            throw new Error('Player balances do not match the game results.');
        }
        names.add(username.toLowerCase());
        net += change;
        return {
            Player: username, Opening: (openingCents / 100).toFixed(2),
            Settled: (balanceCents / 100).toFixed(2), Net: (change / 100).toFixed(2),
        };
    });
    if (saved.mode === 'survival' && net !== 0) throw new Error('Session totals do not balance.');
    return { ...saved, players };
}

if (require.main === module) {
    try {
        const record = readStandings(path.join(__dirname, '..', 'session-records'), process.argv[2]);
        console.log('Session', record.sessionId, '·', record.mode, '·', record.savedAt);
        console.log('Saved result', record.revision, '·', record.gameId ?? 'Opening balances');
        console.table(record.players);
        console.log('Unsettled buy-ins are excluded. Confirm the session time and players before using these totals.');
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}

module.exports = { readStandings };
