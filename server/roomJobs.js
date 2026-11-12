function abortable(task, signal) {
    return new Promise((resolve, reject) => {
        const aborted = () => reject(new Error('Room operation cancelled.'));
        if (signal.aborted) { aborted(); return; }
        signal.addEventListener('abort', aborted, { once: true });
        Promise.resolve().then(() => { signal.throwIfAborted(); return task(signal); }).then(resolve, reject)
            .finally(() => signal.removeEventListener('abort', aborted));
    });
}

// Network work never occupies the room queue. Only guarded result commits do.
function createRoomJobs({ enqueue, onError = (error) => console.error('[room job]', error.message) }) {
    const jobs = new Map();
    let revision = 0;
    let closed = false;

    function run(key, work, commit, { guard = () => true, fail = onError, scope = 'room' } = {}) {
        if (closed || jobs.has(key)) return false;
        const job = { revision, scope, abort: new AbortController() };
        jobs.set(key, job);
        const current = () => !closed && !job.abort.signal.aborted && jobs.get(key) === job
            && (scope === 'server' || revision === job.revision) && guard();
        job.done = abortable(work, job.abort.signal).then(
            (result) => enqueue(() => { if (current()) return commit(result); }),
            (error) => enqueue(() => { if (current()) return fail(error); })
        ).catch(onError).finally(() => { if (jobs.get(key) === job) jobs.delete(key); });
        return true;
    }

    function invalidate() {
        revision++;
        for (const [key, job] of jobs) {
            if (job.scope === 'room') { job.abort.abort(); jobs.delete(key); }
        }
    }

    function close() {
        closed = true;
        for (const job of jobs.values()) job.abort.abort();
        jobs.clear();
    }

    return { run, invalidate, close, has: (key) => jobs.has(key) };
}

module.exports = { createRoomJobs };
