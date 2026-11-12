const assert = require('node:assert/strict');
const test = require('node:test');

const {
    COLOUR_NAMES,
    advanceColoursTurn,
    beginColoursBankerChoice,
    buildColoursSetupPayload,
    formatCents,
    getColoursLimits,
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
    });
    assert.deepEqual(validateColoursSetup({ startingCash: '25.55' }), {
        ok: true,
        startingCashCents: 2555,
        betTimeoutMs: 30000,
    });
    assert.equal(validateColoursSetup({ startingCash: '0.99' }).ok, false);
    assert.equal(validateColoursSetup({ startingCash: '10000.01' }).ok, false);
    assert.deepEqual(
        validateColoursSetup({ startingCash: '25.55', betSeconds: 45 }),
        { ok: true, startingCashCents: 2555, betTimeoutMs: 45000 }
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
    });
    assert.equal(validateColoursSetup({ startingCash: '0.99' }, 50).ok, false);
    assert.equal(validateColoursSetup({ startingCash: '1.00' }, 50).ok, true);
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

test('limits floor to cents without changing with the number of players', () => {
    const state = initializeColoursGame(['Ada', 'Bea', 'Cam'], 10001, () => 0);
    assert.deepEqual(getColoursLimits(state), {
        perColourMaxCents: 2000,
        totalMaxCents: 10001,
    });
    prepareColoursRound(state, 1000);
    assert.equal(state.betDeadlineAt, 31000);
    assert.deepEqual(state.eligibleKeys, ['bea']);
    assert.equal(state.bettorKey, 'bea');

    const crowdedState = initializeColoursGame(
        ['Ada', 'Bea', 'Cam', 'Dee', 'Eli'],
        10001,
        () => 0
    );
    assert.deepEqual(getColoursLimits(crowdedState), getColoursLimits(state));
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

test('bet validation enforces per-colour, total, balance, and one submission', () => {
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

test('per-colour cap limits worst-case net banker liability', () => {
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

test('a zero per-colour cap creates a skipped round', () => {
    const state = initializeColoursGame(['Ada', 'Bea'], 100, () => 0);
    state.players.ada.balanceCents = 4;
    prepareColoursRound(state, 500);
    assert.equal(state.skipped, true);
    assert.equal(state.betDeadlineAt, 0);
});

test('winner detection and permanent removal cannot leave a stale banker', () => {
    const state = initializeColoursGame(['Ada', 'Bea', 'Cam'], 10000, () => 1);
    assert.equal(removeColoursPlayer(state, 'Bea'), true);
    assert.equal(state.bankerKey, 'cam');
    removeColoursPlayer(state, 'Cam');
    assert.equal(getColoursWinner(state).username, 'Ada');
});
