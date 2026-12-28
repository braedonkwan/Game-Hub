const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSessionRecorder } = require('./sessionRecords');
const { createRoomSession } = require('./roomSession');
const { createRoomWallet } = require('./roomWallet');
const { createMatchPot } = require('./matchPot');
const { readStandings } = require('../../scripts/standings');

function setup(save) {
    const wallet = createRoomWallet();
    const session = createRoomSession(wallet, save);
    session.choose('survival');
    session.enter('A', 500);
    session.enter('B', 725);
    return { wallet, session };
}

test('disk record matches standings, excludes pending buy-ins and survives a room reset', t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'gamehub-records-'));
    t.after(() => {
        for (const file of fs.readdirSync(directory)) fs.unlinkSync(path.join(directory, file));
        fs.rmdirSync(directory);
    });
    const { wallet, session } = setup(createSessionRecorder(directory));
    assert.equal(session.start(['A', 'B']), undefined);
    const [file] = fs.readdirSync(directory);
    const read = () => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
    assert.equal(read().revision, 0);
    session.disconnect({ username: 'A', id: 1, resumeToken: 'private-token' });
    const pot = createMatchPot(wallet, ['A', 'B'], 125);
    assert.equal(read().standings.find(row => row.username === 'A').balanceCents, 500);
    pot.update([{ username: 'A', score: 1 }, { username: 'B', score: 0 }], true);
    assert.equal(session.settle('trivia'), true);
    const saved = read();
    assert.equal(saved.revision, 1);
    assert.equal(saved.gameId, 'trivia');
    assert.doesNotMatch(JSON.stringify(saved), /private-token|resumeToken/);
    assert.deepEqual(saved.standings.map(p => p.balanceCents), [625, 600]);
    assert.deepEqual(saved.standings.map(p => p.byGame.trivia), [125, -125]);
    const unfinished = createMatchPot(wallet, ['A', 'B'], 50);
    assert.deepEqual(read(), saved);
    unfinished.refund();
    session.finish('Ended');
    assert.deepEqual(saved.standings, session.describe({ players: [] }).room.standings);
    session.reset();
    assert.deepEqual(read(), saved);
    assert.deepEqual(fs.readdirSync(directory), [file]);
    const report = readStandings(directory);
    assert.deepEqual(report.players, [
        { Player: 'A', Opening: '5.00', Settled: '6.25', Net: '1.25' },
        { Player: 'B', Opening: '7.25', Settled: '6.00', Net: '-1.25' },
    ]);
    assert.deepEqual(readStandings(directory, saved.sessionId), report);
    saved.standings[0].balanceCents++;
    fs.writeFileSync(path.join(directory, file), JSON.stringify(saved));
    assert.throws(() => readStandings(directory), /do not match/);
    saved.standings[0].byGame.trivia++;
    fs.writeFileSync(path.join(directory, file), JSON.stringify(saved));
    assert.throws(() => readStandings(directory), /do not balance/);
});

test('a storage error at startup keeps lobby entries available for retry', () => {
    let fail = true;
    const { session, wallet } = setup(() => { if (fail) throw new Error('Disk full'); });
    assert.match(session.start(['A', 'B']), /storage/);
    assert.equal(session.running, false);
    assert.equal(wallet.balance('A'), 0);
    fail = false;
    assert.equal(session.start(['A', 'B']), undefined);
    assert.equal(wallet.balance('B'), 725);
});

test('an unbalanced result rolls back to the last settlement, including per-game totals', () => {
    const records = [];
    const { session, wallet } = setup(record => records.push(record));
    session.start(['A', 'B']);
    wallet.setBalance('B', 700);
    wallet.setBalance('A', 525);
    assert.equal(session.settle('colours'), true);
    wallet.setBalance('B', 701);
    assert.equal(session.settle('mines'), false);
    assert.equal(records.length, 2);
    assert.equal(wallet.balance('B'), 700);
    assert.deepEqual(session.describe({ players: [] }).room.table, records[1].standings);
});
