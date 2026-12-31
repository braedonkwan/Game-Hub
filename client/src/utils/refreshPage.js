// @ts-check
const STORAGE_KEY = 'game-hub-refreshed-at';
const RETRY_AFTER_MS = 60000;

/**
 * Reloads a page left open while Game Hub was updated. The saved session puts the player back in the room.
 * Waits a minute between attempts, so a fault that a reload cannot fix never causes a loop.
 * @returns {boolean} whether the page is reloading
 */
export const refreshOutdatedPage = (reload = () => window.location.reload()) => {
  try {
    const last = Number(window.sessionStorage.getItem(STORAGE_KEY));
    if (Date.now() - last < RETRY_AFTER_MS) return false;
    window.sessionStorage.setItem(STORAGE_KEY, String(Date.now()));
  } catch {
    // Without storage there is no way to tell a second attempt from the first.
    return false;
  }
  reload();
  return true;
};
