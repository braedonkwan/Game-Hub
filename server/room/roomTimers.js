// @ts-check

/**
 * Tracks every room timer so shutdown can cancel them all. Expired tasks run in the room queue.
 * @param {(task: () => unknown) => unknown} enqueue @returns {import('../types.js').RoomTimers}
 */
function createRoomTimers(enqueue) {
    /** @type {Set<ReturnType<typeof setTimeout>>} */
    const timers = new Set();
    /** @type {ReturnType<typeof setTimeout> | null} */
    let round = null;
    let closed = false;

    /** @type {import('../types.js').RoomTimers['schedule']} */
    function schedule(task, delay) {
        if (closed) return null;
        const timer = setTimeout(() => {
            enqueue(() => {
                // The room can cancel a timer while its callback waits in the queue.
                if (!timers.delete(timer)) return;
                if (round === timer) round = null;
                return task();
            });
        }, delay);
        timers.add(timer);
        return timer;
    }

    /** @type {import('../types.js').RoomTimers['cancel']} */
    function cancel(timer) {
        clearTimeout(timer);
        timers.delete(timer);
    }

    // Only one deadline drives the current round, turn or reveal.
    function clearRound() {
        if (round) cancel(round);
        round = null;
    }

    return {
        schedule, cancel, clearRound,
        setRound(task, delay) {
            clearRound();
            round = schedule(task, delay);
        },
        close() {
            closed = true;
            for (const timer of timers) clearTimeout(timer);
            timers.clear();
            round = null;
        },
    };
}

module.exports = { createRoomTimers };
