const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const http = require('node:http');
const { findLanAddress, isLoopbackHost } = require('./lanAddress');
const { createHttpServer } = require('./httpServer');

const ipv4 = (address, internal = false) => ({ family: 'IPv4', address, internal });

test('the LAN address skips loopback, unassigned, IPv6 and virtual adapters', () => {
    assert.equal(findLanAddress('0.0.0.0', {
        Loopback: [ipv4('127.0.0.1', true)],
        'vEthernet (WSL)': [ipv4('192.168.96.1')],
        Ethernet: [ipv4('169.254.10.2')],
        'Wi-Fi': [{ family: 'IPv6', address: 'fe80::1', internal: false }, ipv4('10.0.0.7')],
    }), '10.0.0.7');
});

test('a virtual adapter is used only when it is the sole option', () => {
    assert.equal(findLanAddress('0.0.0.0', { tailscale0: [ipv4('100.64.0.3')] }), '100.64.0.3');
    assert.equal(findLanAddress('0.0.0.0', { lo: [ipv4('127.0.0.1', true)] }), null);
});

test('a configured address is respected and a loopback server has no LAN address', () => {
    const interfaces = { 'Wi-Fi': [ipv4('192.168.1.5')] };
    assert.equal(findLanAddress('192.168.1.20', interfaces), '192.168.1.20');
    assert.equal(findLanAddress('127.0.0.1', interfaces), null);
});

test('loopback names are recognized without matching lookalikes', () => {
    for (const host of ['localhost', '127.0.0.1', '::1', '[::1]']) assert.equal(isLoopbackHost(host), true);
    for (const host of ['localhost.example.com', '192.168.1.5', '', undefined]) assert.equal(isLoopbackHost(host), false);
});

test('the invite endpoint only tells the host computer its LAN address', async t => {
    const hub = createHttpServer({
        getHealth: () => ({}), isClosing: () => false, maxConnections: 1, getInviteHost: () => '192.168.1.20',
    });
    t.after(() => hub.close());
    await hub.listen(0, '127.0.0.1');
    const ask = async host => {
        const request = http.get({ port: hub.server.address().port, host: '127.0.0.1', path: '/game/invite', headers: { host } });
        const [response] = await once(request, 'response');
        let body = '';
        for await (const chunk of response) body += chunk;
        return JSON.parse(body);
    };
    assert.deepEqual(await ask('localhost:8888'), { host: '192.168.1.20' });
    assert.deepEqual(await ask('games.example.com'), { host: null });
});
