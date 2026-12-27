const assert = require('node:assert/strict');
const test = require('node:test');

const {
    COLOUR_NAMES,
    advanceColoursTurn,
    beginColoursBankerChoice,
    buildColoursSetupPayload,
    formatCents,
    getColoursNextTurn,
    getColoursWinner,
    haveAllEligiblePlayersBet,
    initializeColoursGame,
    parseCurrencyToCents,
    prepareColoursRound,
    removeColoursPlayer,
    rotateColoursBanker,
    selectColoursWinningColour,
    settleColoursRound,
    submitColoursBet,
    validateColoursSetup,
} = require('./colours');

const zeroBets = (overrides = {}) =>
    Object.fromEntries(COLOUR_NAMES.map((colour) => [colour, overrides[colour] ?? '0.00']));

test('currency parsing uses exact integer cents', () => {
    assert.equal(parseCurrencyToCents('12'), 1200);
    assert.equal(parseCurrencyToCents('12.3'), 1230);
    assert.equal(parseCurrencyToCents('12.34'), 1234);
    assert.equal(parseCurrencyToCents('12.345'), null);
    assert.equal(parseCurrencyToCents('-1.00'), null);
    assert.equal(formatCents(1234), '12.34');
});

test('Colours setup publishes and validates starting cash bounds', () => {
    assert.deepEqual(buildColoursSetupPayload(), {
        type: 'colours_setup',
        startingCashDefault: '100.00',
        startingCashMin: '1.00',
        startingCashMax: '10000.00',
        betSecondsDefault: 30,
        betSecondsMin: 5,
        betSecondsMax: 120,
        maxRoundsDefault: 10,
        maxRoundsMin: 1,
        maxRoundsMax: 50,
    });
    assert.deepEqual(validateColoursSetup({ startingCash: '25.55' }), {
        ok: true,
        startingCashCents: 2555,
        betTimeoutMs: 30000,
        betLimit: null,
    });
    assert.equal(validateColoursSetup({ startingCash: '0.99' }).ok, false);
    assert.equal(validateColoursSetup({ startingCash: '10000.01' }).ok, false);
    assert.deepEqual(
        validateColoursSetup({ startingCash: '25.55', betSeconds: 45 }),
        { ok: true, startingCashCents: 2555, betTimeoutMs: 45000, betLimit: null }
    );
    assert.equal(
        validateColoursSetup({ startingCash: '25.55', betSeconds: 4 }).ok,
        false
    );
    assert.equal(
        validateColoursSetup({ startingCash: '25.55', betSeconds: 12.5 }).ok,
        false
    );
    assert.equal(validateColoursSetup({ startingCash: '0.99' }, 3).ok, false);
    assert.deepEqual(validateColoursSetup({ startingCash: '1.00' }, 3), {
        ok: true,
        startingCashCents: 100,
        betTimeoutMs: 30000,
        betLimit: null,
    });
    assert.equal(validateColoursSetup({ startingCash: '0.99' }, 50).ok, false);
    assert.equal(validateColoursSetup({ startingCash: '1.00' }, 50).ok, true);
});

test('Colours accepts a Quick Match limit only within the advertised bounds', () => {
    for (const maxRounds of [0, 51, 2.5]) {
        assert.equal(validateColoursSetup({ startingCash: '10.00', maxRounds }).ok, false);
    }
    for (const maxRounds of [1, 10, 50]) {
        assert.equal(validateColoursSetup({ startingCash: '10.00', maxRounds }).betLimit, maxRounds);
    }
});

test('initial banker is selected randomly from a stable player order', () => {
    const state = initializeColoursGame(['Ada', 'Bea', 'Cam'], 10000, () => 1);
    assert.deepEqual(state.playerOrder, ['ada', 'bea', 'cam']);
    assert.equal(state.bankerKey, 'bea');
    assert.equal(state.players.ada.balanceCents, 10000);
});

test('prototype property names can participate, bet, settle and leave normally', () => {
    const state = initializeColoursGame(['constructor', '__proto__', 'Guest'], 10000, () => 0);
    assert.equal(state.playerOrder.length, 3);
    assert.equal(Object.getPrototypeOf(state.players), null);
    assert.equal(Object.hasOwn(state.players, '__proto__'), true);
    prepareColoursRound(state, 1000);
    assert.equal(submitColoursBet(state, '__proto__', { red: '1.00' }).ok, true);
    assert.equal(haveAllEligiblePlayersBet(state), true);
    beginColoursBankerChoice(state, 1100);
    assert.equal(selectColoursWinningColour(state, 'constructor', 'red').ok, true);
    settleColoursRound(state);
    assert.equal(state.players.__proto__.balanceCents, 10500);
    assert.equal(state.players.constructor.balanceCents, 9500);
    assert.equal(removeColoursPlayer(state, '__proto__'), true);
    assert.equal(Object.hasOwn(state.players, '__proto__'), false);
    assert.equal(Object.getPrototypeOf(state.players), null);
});

test('prepares a single bettor with a deadline', () => {
    const state = initializeColoursGame(['Ada', 'Bea', 'Cam'], 10001, () => 0);
    prepareColoursRound(state, 1000);
    assert.equal(state.betDeadlineAt, 31000);
    assert.deepEqual(state.eligibleKeys, ['bea']);
    assert.equal(state.bettorKey, 'bea');

});

test('round deadlines use the configured betting duration', () => {
    const state = initializeColoursGame(
        ['Ada', 'Bea'],
        10000,
        () => 0,
        45000
    );
    prepareColoursRound(state, 1000);
    assert.equal(state.betDeadlineAt, 46000);
});

test('only the banker can choose a valid colour after betting', () => {
    const state = initializeColoursGame(['Ada', 'Bea'], 10000, () => 0, 45000);
    prepareColoursRound(state, 1000);
    assert.equal(selectColoursWinningColour(state, 'Ada', 'red').ok, false);

    beginColoursBankerChoice(state, 2000);
    assert.equal(state.betDeadlineAt, 47000);
    assert.equal(selectColoursWinningColour(state, 'Bea', 'red').ok, false);
    assert.equal(selectColoursWinningColour(state, 'Ada', 'pink').ok, false);
    assert.deepEqual(selectColoursWinningColour(state, 'Ada', 'purple'), {
        ok: true,
        colour: 'purple',
    });
    settleColoursRound(state, () => assert.fail('random choice should not run'));
    assert.equal(state.winningColour, 'purple');
    assert.equal(state.roundStage, 'settled');
});

test('bet validation enforces the banker’s liability and one submission', () => {
    const state = initializeColoursGame(['Ada', 'Bea'], 10000, () => 0);
    prepareColoursRound(state);
    assert.equal(submitColoursBet(state, 'Bea', zeroBets({ red: '20.00' })).ok, true);
    assert.equal(haveAllEligiblePlayersBet(state), true);
    assert.equal(submitColoursBet(state, 'Bea', zeroBets()).ok, false);

    const next = initializeColoursGame(['Ada', 'Bea'], 10000, () => 0);
    prepareColoursRound(next);
    assert.equal(submitColoursBet(next, 'Bea', zeroBets({ red: '20.01' })).ok, false);
    assert.equal(submitColoursBet(next, 'Bea', zeroBets({ red: '1.001' })).ok, false);
});

test('accepts a spread exactly at the banker’s liability and settles every possible outcome', () => {
    const spread = { red: '3.00', orange: '1.50', yellow: '1.50', green: '2.00' };
    for (const [index, colour] of COLOUR_NAMES.entries()) {
        const state = initializeColoursGame(['Ada', 'Bea', 'Cam'], 1000, () => 0);
        prepareColoursRound(state);
        assert.equal(submitColoursBet(state, 'Bea', { ...spread, red: '3.01' }).ok, false);
        assert.deepEqual(submitColoursBet(state, 'Bea', spread), { ok: true, totalCents: 800 });
        settleColoursRound(state, () => index);
        assert.equal(state.winningColour, colour);
        assert.equal(state.players.ada.balanceCents, 1800 - Number(spread[colour] ?? 0) * 600);
        assert.equal(state.players.ada.balanceCents + state.players.bea.balanceCents, 2000);
    }
});

test('the total stake can exceed the banker’s balance when it fits the bettor’s wallet', () => {
    const equalStakes = (amount) => Object.fromEntries(COLOUR_NAMES.map((colour) => [colour, amount]));
    const state = initializeColoursGame(['Ada', 'Bea'], 1200, () => 0);
    state.players.ada.balanceCents = 100;
    prepareColoursRound(state);
    assert.match(submitColoursBet(state, 'Bea', equalStakes('2.01')).error, /exceeds your balance/);
    assert.deepEqual(submitColoursBet(state, 'Bea', equalStakes('2.00')), { ok: true, totalCents: 1200 });
    settleColoursRound(state, () => 4);
    assert.equal(state.players.ada.balanceCents, 100);
    assert.equal(state.players.bea.balanceCents, 1200);
});

test('blank bet values are normalized to zero', () => {
    const state = initializeColoursGame(['Ada', 'Bea'], 10000, () => 0);
    prepareColoursRound(state);

    assert.deepEqual(
        submitColoursBet(state, 'Bea', zeroBets({ red: '', blue: '2.00' })),
        { ok: true, totalCents: 200 }
    );
    assert.equal(state.bets.bea.red, 0);
    assert.equal(state.bets.bea.blue, 200);
});

test('settlement only transfers the current bettor stake and pays six times gross', () => {
    const state = initializeColoursGame(['Ada', 'Bea', 'Cam'], 10000, () => 0);
    prepareColoursRound(state);
    submitColoursBet(state, 'Bea', zeroBets({ red: '5.00', blue: '2.00' }));
    assert.equal(submitColoursBet(state, 'Cam', zeroBets({ green: '4.00' })).ok, false);
    settleColoursRound(state, () => 0);

    assert.equal(state.winningColour, 'red');
    assert.equal(state.players.ada.balanceCents, 7700);
    assert.equal(state.players.bea.balanceCents, 12300);
    assert.equal(state.players.cam.balanceCents, 10000);
    assert.equal(Object.values(state.players).reduce((sum, player) => sum + player.balanceCents, 0), 30000);
});

test('a single-colour stake can use the banker’s full balance', () => {
    const state = initializeColoursGame(['Ada', 'Bea', 'Cam'], 10000, () => 0);
    prepareColoursRound(state);
    submitColoursBet(state, 'Bea', zeroBets({ red: '20.00' }));
    settleColoursRound(state, () => 0);

    assert.equal(state.players.ada.balanceCents, 0);
    assert.equal(state.players.ada.eliminated, true);
    assert.equal(state.players.bea.balanceCents, 20000);
    assert.equal(state.players.cam.balanceCents, 10000);
});

test('bettors take clockwise turns before the banker rotates', () => {
    const state = initializeColoursGame(['Ada', 'Bea', 'Cam', 'Dee'], 10000, () => 1);

    prepareColoursRound(state);
    assert.equal(state.bankerKey, 'bea');
    assert.equal(state.bettorKey, 'cam');
    settleColoursRound(state, () => 0);
    assert.deepEqual(getColoursNextTurn(state), {
        bankerKey: 'bea',
        bettorKey: 'dee',
        bankerRotates: false,
    });
    assert.deepEqual(state.completedBettorKeys, []);
    assert.equal(advanceColoursTurn(state), false);

    prepareColoursRound(state);
    assert.equal(state.bankerKey, 'bea');
    assert.equal(state.bettorKey, 'dee');
    settleColoursRound(state, () => 0);
    assert.equal(advanceColoursTurn(state), false);

    prepareColoursRound(state);
    assert.equal(state.bankerKey, 'bea');
    assert.equal(state.bettorKey, 'ada');
    settleColoursRound(state, () => 0);
    assert.deepEqual(getColoursNextTurn(state), {
        bankerKey: 'cam',
        bettorKey: 'dee',
        bankerRotates: true,
    });
    assert.equal(advanceColoursTurn(state), true);

    prepareColoursRound(state);
    assert.equal(state.bankerKey, 'cam');
    assert.equal(state.bettorKey, 'dee');
});

test('an eliminated banker rotates immediately instead of finishing the circuit', () => {
    const state = initializeColoursGame(['Ada', 'Bea', 'Cam'], 10000, () => 0);
    prepareColoursRound(state);
    submitColoursBet(state, 'Bea', zeroBets({ red: '20.00' }));
    settleColoursRound(state, () => 0);

    assert.equal(advanceColoursTurn(state), true);
    assert.equal(state.bankerKey, 'bea');
    prepareColoursRound(state);
    assert.equal(state.bettorKey, 'cam');
});

test('zero balances are eliminated and banker rotation skips them', () => {
    const state = initializeColoursGame(['Ada', 'Bea', 'Cam'], 10000, () => 0);
    state.players.bea.balanceCents = 0;
    state.players.bea.eliminated = true;
    assert.equal(rotateColoursBanker(state), 'cam');
    assert.equal(rotateColoursBanker(state), 'ada');
});

test('small balances can cover a multi-colour bet and skip only if no positive stake fits', () => {
    const state = initializeColoursGame(['Ada', 'Bea'], 100, () => 0);
    state.players.ada.balanceCents = 4;
    prepareColoursRound(state, 500);
    assert.equal(state.skipped, false);
    assert.equal(submitColoursBet(state, 'Bea', { red: '0.01' }).ok, false);
    assert.equal(submitColoursBet(state, 'Bea', { red: '0.01', blue: '0.01' }).ok, true);

    const short = initializeColoursGame(['Ada', 'Bea'], 100, () => 0);
    short.players.ada.balanceCents = 4;
    short.players.bea.balanceCents = 1;
    prepareColoursRound(short, 500);
    assert.equal(short.skipped, true);
    assert.equal(short.betDeadlineAt, 0);
});

test('an unanswered round cannot accept bets after settlement', () => {
    const state = initializeColoursGame(['Ada', 'Bea'], 10000, () => 0);
    prepareColoursRound(state);
    settleColoursRound(state, () => 0);
    assert.equal(submitColoursBet(state, 'Bea', { red: '1' }).ok, false);
    assert.deepEqual(Object.keys(state.bets), []);
});

test('a replacement banker starts a fresh circuit and the preview matches play', () => {
    const state = initializeColoursGame(['Ada', 'Bea', 'Cam'], 10000, () => 0);
    prepareColoursRound(state);
    advanceColoursTurn(state);
    prepareColoursRound(state);
    assert.equal(state.bettorKey, 'cam');
    removeColoursPlayer(state, 'Ada');
    assert.equal(state.skipped, true);
    const next = { bankerKey: 'bea', bettorKey: 'cam', bankerRotates: true };
    assert.deepEqual(getColoursNextTurn(state), next);
    assert.equal(advanceColoursTurn(state), true);
    prepareColoursRound(state);
    assert.equal(state.bankerKey, next.bankerKey);
    assert.equal(state.bettorKey, next.bettorKey);
});

test('winner detection and permanent removal cannot leave a stale banker', () => {
    const state = initializeColoursGame(['Ada', 'Bea', 'Cam'], 10000, () => 1);
    assert.equal(removeColoursPlayer(state, 'Bea'), true);
    assert.equal(state.bankerKey, 'cam');
    removeColoursPlayer(state, 'Cam');
    assert.equal(getColoursWinner(state).username, 'Ada');
});
