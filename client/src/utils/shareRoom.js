const LOCAL_ONLY = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/i;

export const getRoomUrl = (
  location = typeof window === 'undefined' ? null : window.location
) => location?.href || '';

// True for addresses that open only on this computer, such as http://localhost:8888/game.
export const isLocalOnlyUrl = (roomUrl) => {
  try {
    return LOCAL_ONLY.test(new URL(roomUrl).hostname);
  } catch {
    return false;
  }
};

// Swaps a localhost link for one that other devices on the network can open.
export const findInviteUrl = async (roomUrl, fetchFn = globalThis.fetch) => {
  if (!isLocalOnlyUrl(roomUrl)) return roomUrl;
  try {
    const response = await fetchFn(new URL('/game/invite', roomUrl).href);
    const { host } = await response.json();
    if (!host) return roomUrl;
    const invite = new URL(roomUrl);
    invite.hostname = host;
    return invite.href;
  } catch {
    return roomUrl;
  }
};

export const copyRoomUrl = async (
  roomUrl,
  clipboard = typeof navigator === 'undefined' ? null : navigator.clipboard
) => {
  if (!roomUrl || typeof clipboard?.writeText !== 'function') {
    return false;
  }

  try {
    await clipboard.writeText(roomUrl);
    return true;
  } catch (_err) {
    return false;
  }
};
