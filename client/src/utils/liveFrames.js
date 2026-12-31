// @ts-check
/** @typedef {Extract<import('../../../shared/types.js').ServerMessage, {type: 'chomp_frame'}>} Frame */
/** @type {Set<(frame: Frame) => void>} */
const listeners = new Set();

/** Hands a frame to whichever screen is drawing the game. @param {Frame} frame */
export const publishFrame = (frame) => listeners.forEach((listener) => listener(frame));

/** @param {(frame: Frame) => void} listener */
export const subscribeFrames = (listener) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
