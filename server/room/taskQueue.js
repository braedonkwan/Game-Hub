/** Runs tasks one at a time, in order. A failed task does not stop the next one. */
/** @param {(error: Error) => void} [onError] */
const createTaskQueue = (onError = () => {}) => {
    /** @type {Promise<unknown>} */
    let pending = Promise.resolve();

    /** @param {() => unknown} task @returns {Promise<unknown>} */
    return (task) => {
        pending = pending.then(task).catch(onError);
        return pending;
    };
};

module.exports = { createTaskQueue };
