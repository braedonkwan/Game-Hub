const { MAX_ENTRY_CENTS } = require('../../shared/protocol.mjs');
const { playerKey } = require('../utils');
const { randomUUID } = require('node:crypto');

function createRoomSession(wallet, saveSession = () => {}) {
    const entries = new Map();
    const participants = new Map();
    const reservations = new Map();
    let mode = null;
    let running = false;
    let results;
    let sessionId;
    let revision;

    function reset() {
        entries.clear();
        participants.clear();
        reservations.clear();
        wallet.reset();
        running = false;
        mode = null;
        results = undefined;
    }

    function register(username) {
        const key = playerKey(username);
        if (participants.has(key)) return;
        const openingCents = wallet.balance(username);
        participants.set(key, { username, openingCents, settledCents: openingCents, byGame: {} });
    }

    function join(name) {
        reservations.delete(playerKey(name));
        if (running && mode === 'earn') register(name);
    }

    function disconnect({ username, id, resumeToken }) {
        const key = playerKey(username);
        entries.delete(key);
        // The socket expires before its wallet does. Keep only what a return needs.
        if (participants.has(key)) reservations.set(key, { id, resumeToken });
    }

    function standings(pot) {
        return [...participants.values()].map(({ username, openingCents, byGame }) => ({
            username, openingCents, byGame: { ...byGame }, balanceCents: wallet.balance(username),
            committedCents: pot?.committed(username) ?? 0,
        })).sort((a, b) => (b.balanceCents + b.committedCents) - (a.balanceCents + a.committedCents));
    }

    // Only commit a full settlement. A buy-in in an unfinished game is still refundable.
    function record(gameId) {
        const rows = standings();
        let net = 0;
        for (const row of rows) {
            const previous = participants.get(playerKey(row.username)).settledCents;
            const change = row.balanceCents - previous;
            if (!Number.isSafeInteger(row.balanceCents) || row.balanceCents < 0) {
                throw new Error('Invalid player balance.');
            }
            net += change;
            if (change) row.byGame[gameId] = (row.byGame[gameId] ?? 0) + change;
        }
        const createsRewards = mode === 'earn' && gameId === 'mines';
        if (!Number.isSafeInteger(net) || (createsRewards ? net < 0 : net !== 0)) {
            throw new Error('Settlement does not balance.');
        }
        saveSession({ sessionId, revision, mode, gameId, standings: rows });
        revision++;
        for (const row of rows) {
            const player = participants.get(playerKey(row.username));
            player.byGame = row.byGame;
            player.settledCents = row.balanceCents;
        }
    }

    function settle(gameId) {
        if (!running) return false;
        try {
            record(gameId);
            return true;
        } catch (error) {
            console.error('[session] Settlement cancelled.', error.message);
            for (const player of participants.values()) wallet.setBalance(player.username, player.settledCents);
            return false;
        }
    }

    function start(names) {
        if (!mode) return 'Choose a mode first.';
        const previous = names.map(name => wallet.balance(name));
        if (mode === 'survival') {
            if (names.length < 2) return 'At least two players are needed.';
            if (names.some(name => !entries.has(playerKey(name)))) return 'Everyone must confirm a starting balance.';
            for (const name of names) wallet.setBalance(name, entries.get(playerKey(name)));
        }
        for (const name of names) register(name);
        sessionId = randomUUID();
        revision = 0;
        try {
            record(null);
        } catch (error) {
            console.error('[session] Start cancelled.', error.message);
            names.forEach((name, i) => wallet.setBalance(name, previous[i]));
            participants.clear();
            return 'Could not save opening balances. Check storage on the host and retry.';
        }
        running = true;
        entries.clear();
    }

    /** @param {string} summary @param {string | null} [winner] */
    function finish(summary, winner = null) {
        running = false;
        results = { standings: standings(), winner, summary };
    }

    return {
        reset, join, start, finish, settle,
        get running() { return running; },
        get mode() { return mode; },
        /** @param {string} name */
        entered: name => entries.has(playerKey(name)),
        get survival() { return mode === 'survival'; },
        choose(next) {
            if (next !== mode) entries.clear();
            mode = next;
        },
        enter(name, cents) {
            if (mode !== 'survival' || !Number.isSafeInteger(cents) || cents < 1 || cents > MAX_ENTRY_CENTS) return false;
            entries.set(playerKey(name), cents);
            return true;
        },
        disconnect,
        reservation: name => reservations.get(playerKey(name)),
        remaining: () => [...participants.values()].map(p => p.username).filter(name => wallet.balance(name) > 0),
        /** @param {any} roster @param {any} pot @param {(username: string) => boolean} [watching] */
        describe(roster, pot, watching = () => false) {
            for (const player of roster.players) {
                const entry = entries.get(playerKey(player.username));
                if (entry) player.entryCents = entry;
                if (!running || !player.username) continue;
                const out = mode === 'survival' && !player.balanceCents && !pot?.committed(player.username);
                if (out || watching(player.username)) {
                    player.spectating = true;
                    if (player.isConnected) player.status = 'Spectating';
                }
            }
            return { ...roster, room: { mode, running, ...(running ? { table: standings(pot) } : {}), ...results } };
        },
    };
}

module.exports = { createRoomSession };
