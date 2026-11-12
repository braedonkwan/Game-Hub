const test = require('node:test');
const assert = require('node:assert/strict');
const { createTaskQueue } = require('./taskQueue');
const { createRoomJobs } = require('./roomJobs');
const tick = () => new Promise((resolve) => setImmediate(resolve));

test('network work does not hold the queue and stale responses never commit', async () => {
    const enqueue = createTaskQueue();
    const jobs = createRoomJobs({ enqueue });
    let resolve;
    let committed = false;
    let responsive = false;
    jobs.run('game', () => new Promise((done) => { resolve = done; }), () => { committed = true; });
    await enqueue(() => { responsive = true; });
    assert.equal(responsive, true);
    assert.equal(jobs.has('game'), true);
    jobs.invalidate();
    resolve('obsolete');
    await tick();
    await enqueue(() => {});
    assert.equal(committed, false);
    jobs.close();
});

test('a replacement job can finish even when the old request finishes later', async () => {
    const enqueue = createTaskQueue();
    const jobs = createRoomJobs({ enqueue });
    const commits = [];
    let oldResult;
    jobs.run('game', () => new Promise((resolve) => { oldResult = resolve; }), (value) => commits.push(value));
    await tick();
    jobs.invalidate();
    jobs.run('game', async () => 'current', (value) => commits.push(value));
    oldResult('old');
    await tick();
    await enqueue(() => {});
    assert.deepEqual(commits, ['current']);
    jobs.close();
});

test('closing cancels a stuck request and suppresses callbacks', async () => {
    const enqueue = createTaskQueue();
    const jobs = createRoomJobs({ enqueue });
    let called = false;
    jobs.run('game', () => new Promise(() => {}), () => { called = true; });
    jobs.close();
    await tick();
    assert.equal(called, false);
    assert.equal(jobs.run('game', async () => 1, () => {}), false);
});

test('invalidating before a request starts prevents any external work', async () => {
    const enqueue = createTaskQueue();
    const jobs = createRoomJobs({ enqueue });
    let started = false;
    jobs.run('game', async () => { started = true; }, () => {});
    jobs.invalidate();
    await tick();
    assert.equal(started, false);
    jobs.close();
});
