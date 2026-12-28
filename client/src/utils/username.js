// @ts-check
// Names are unique in a room regardless of case, matching playerKey on the server.
/** @param {string | null | undefined} left @param {string | null | undefined} right */
export const isSameUsername = (left, right) =>
  Boolean(left && right) && left?.toLowerCase() === right?.toLowerCase();

/** @template {{username: string}} P @param {P[] | null | undefined} players @param {string | null | undefined} username */
export const findPlayer = (players, username) =>
  players?.find((player) => isSameUsername(player.username, username));
