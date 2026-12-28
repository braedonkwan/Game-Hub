// @ts-check
const noop = () => {};

/**
 * Fills in the lifecycle hooks a game does not need. GameController in types.ts describes each one.
 * @param {import('../types.js').GameControllerDefinition} definition @returns {import('../types.js').GameController}
 */
const createGameController = definition => ({
    usesBuyIn: false,
    directReplay: false,
    concealedStatus: '',
    canAdvance: () => false,
    advance: noop,
    cancelAdvance: noop,
    delayRemoval: () => 0,
    onSessionStart: noop,
    onJoin: noop,
    onDisconnect: noop,
    onRemove: noop,
    ...definition,
});

module.exports = { createGameController };
