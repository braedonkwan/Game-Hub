// @ts-check
const os = require('node:os');

const VIRTUAL_ADAPTER = /vethernet|wsl|hyper-v|virtualbox|vbox|vmware|vmnet|docker|^br-|^veth|virbr|tailscale|zerotier|utun|^tun|^tap/i;
const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[?::1\]?)$/i;

/** @param {string | undefined} host */
const isLoopbackHost = host => LOOPBACK.test(host ?? '');

// Home routers mostly hand out 192.168.x.x. 169.254.x.x means the adapter never got an address.
/** @param {string} address */
function rankAddress(address) {
    if (address.startsWith('192.168.')) return 0;
    if (address.startsWith('10.')) return 1;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(address)) return 2;
    return 3;
}

/**
 * The address other devices on the network can use to reach this server, or null if there is none.
 * @param {string} boundHost
 * @param {ReturnType<typeof os.networkInterfaces>} [interfaces]
 * @returns {string | null}
 */
function findLanAddress(boundHost, interfaces = os.networkInterfaces()) {
    if (isLoopbackHost(boundHost)) return null;
    if (boundHost && boundHost !== '0.0.0.0' && boundHost !== '::') return boundHost;
    const candidates = Object.entries(interfaces).flatMap(([name, addresses]) => (addresses ?? [])
        .filter(({ family, internal, address }) => family === 'IPv4' && !internal && !address.startsWith('169.254.'))
        .map(({ address }) => ({ address, rank: rankAddress(address) + (VIRTUAL_ADAPTER.test(name) ? 10 : 0) })));
    candidates.sort((a, b) => a.rank - b.rank);
    return candidates[0]?.address ?? null;
}

module.exports = { findLanAddress, isLoopbackHost };
