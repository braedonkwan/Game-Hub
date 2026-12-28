const test = require('node:test');
const assert = require('node:assert/strict');
const { createRoomTimers } = require('./roomTimers');

test('replacing an expired round timer cancels its queued callback', async () => {
    const queued = [];
    const timers = createRoomTimers(task => queued.push(task));
    try {
        timers.setRound(() => assert.fail('stale round ran'), 0);
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(queued.length, 1);

        let advanced = false;
        timers.setRound(() => { advanced = true; }, 0);
        queued.shift()();
        await new Promise(resolve => setTimeout(resolve, 0));
        queued.shift()();
        assert.equal(advanced, true);
    } finally {
        timers.close();
    }
});

test('cancellation and shutdown discard queued cleanup tasks', async () => {
    const queued = [];
    const timers = createRoomTimers(task => queued.push(task));
    const task = () => assert.fail('cancelled cleanup ran');
    const cancelled = timers.schedule(task, 0);
    timers.schedule(task, 0);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(queued.length, 2);

    timers.cancel(cancelled);
    queued.shift()();
    timers.close();
    queued.shift()();
});
