// Browser checks use a temporary room and fake game services, never the host's Spotify account.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const WebSocket = require('ws');
const crypto = require('node:crypto');
const { createGameHubServer } = require('../server/gameHub');
const trivia = require('../server/games/trivia/trivia');

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const partyOnly = process.argv.includes('--party');
const output = path.resolve(__dirname, '../artifacts/responsive', partyOnly ? 'party' : '.');
const browserPaths = [process.env.BROWSER_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/chromium', '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
const browserPath = browserPaths.find((candidate) => fs.existsSync(candidate));
if (!browserPath) throw new Error('Set BROWSER_PATH to your installed Chromium, Chrome, or Edge executable.');

const playlistId = 'a'.repeat(22);
const tracks = ['Midnight City', 'Everybody Wants to Rule the World', 'Dreams', 'Electric Feel']
    .map((name, index) => ({ id: `track-${index}`, type: 'track', name, artists: [{ name: ['M83', 'Tears for Fears', 'Fleetwood Mac', 'MGMT'][index] }] }));
let trackIndex = 0;
let finishTriviaRound;
let finishColoursTurn;
let driveMines = false;
let firstGuestPick;
// Guests follow the browser player's votes and ready up. A check can hold back their 'vote' or 'ready'.
let holdGuests = '';
const heldReplies = [];
const wallet = require('../server/room/roomWallet').createRoomWallet();
// A full table, with names long enough to test wrapping.
const guests = ['Blake', 'Casey', 'Drew', 'EmeryWithALongPlayerName', 'Frankie', 'Gray', 'HarperWithALongUsername'];
const seats = guests.length + 1;
for (const name of ['Alex', ...guests]) wallet.setBalance(name, 10000);
const hub = createGameHubServer({
    wallet,
    config: { port: 0, host: '127.0.0.1', inviteHost: '192.168.1.20', spotifyConfigured: false },
    spotify: {
        isSpotifyReady: () => true, getSpotifyUnavailableReason: () => '',
        getUserPlaylists: async () => [{ name: 'Friday night favourites', playlistID: playlistId }],
        loadPlaylist: async () => tracks,
        getPlaybackState: async () => ({ device: { is_active: true }, shuffle_state: true, is_playing: true, context: { uri: `spotify:playlist:${playlistId}` }, item: tracks[trackIndex] }),
        playPlaylist: async () => { trackIndex = 0; }, nextTrack: async () => { trackIndex = (trackIndex + 1) % tracks.length; },
    },
    triviaApi: {
        ...trivia,
        getTriviaSetupPayload: async () => trivia.buildTriviaSetupPayload([{ id: 9, name: 'General knowledge' }]),
        loadTriviaQuestions: async () => [{ question: 'Which planet in our solar system has the most spectacular rings?',
            category: 'Science & nature', difficulty: 'easy', type: 'multiple', correctAnswer: 'Saturn', incorrectAnswers: ['Jupiter', 'Neptune', 'Mars'] }],
    },
    timings: { ...(partyOnly ? { partyTurnMs: 60000, golfAimMs: 60000, chompRoundMs: 120000, crashFlightMs: 60000, memoryPreviewMs: 300 } : {}), answerTimeoutMs: 60000, gameOverDisplayMs: 3000, minesRevealMs: 250 },
});
const sizes = [
    { name: 'desktop', width: 1440, height: 1000, mobile: false },
    { name: 'tablet', width: 768, height: 1024, mobile: true },
    { name: 'phone', width: 390, height: 844, mobile: true },
    { name: 'narrow-phone', width: 320, height: 640, mobile: true },
    { name: 'laptop', width: 1366, height: 650, mobile: false },
    { name: 'notebook', width: 1280, height: 720, mobile: false },
    { name: 'hd', width: 1920, height: 1080, mobile: false },
    { name: 'small-landscape', width: 667, height: 375, mobile: true },
    { name: 'landscape', width: 844, height: 390, mobile: true },
];
const report = [];
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'game-hub-visual-'));
let browser;
let socket;
let sessionId;
let sequence = 0;
const pending = new Map();
const errors = [];

function call(method, params = {}, session = sessionId) {
    return new Promise((resolve, reject) => {
        const id = ++sequence;
        const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Browser command timed out: ${method}`)); }, 15000);
        pending.set(id, { resolve, reject, timer });
        socket.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
}
async function evaluate(expression) {
    const response = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
    return response.result.value;
}
async function until(expression) {
    for (let attempt = 0; attempt < 120; attempt++) {
        if (await evaluate(expression)) return;
        await delay(50);
    }
    throw new Error(`Screen did not become ready: ${expression}`);
}
const waitFor = (selector) => until(`!!document.querySelector(${JSON.stringify(selector)})`);
async function viewport(size) {
    await call('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 1, mobile: size.mobile });
    await call('Emulation.setTouchEmulationEnabled', { enabled: size.mobile, maxTouchPoints: size.mobile ? 5 : 1 });
    await evaluate('window.scrollTo(0, 0)');
    await delay(100);
}
async function click(selector, touch = false) {
    const point = await evaluate(`(() => { const element = document.querySelector(${JSON.stringify(selector)}); if (!element) throw new Error('Missing control'); element.scrollIntoView({block:'center'}); const r = element.getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height/2}; })()`);
    if (touch) {
        await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...point, radiusX: 2, radiusY: 2 }] });
        await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
        await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
        await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    }
}
async function key(keyValue, code, virtualKey, modifiers = 0) {
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: keyValue, code, windowsVirtualKeyCode: virtualKey, modifiers });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: keyValue, code, windowsVirtualKeyCode: virtualKey, modifiers: 0 });
}
async function capture(screen, size) {
    await viewport(size);
    // Measure where one-shot entrance animations land, not a frame along the way.
    await evaluate('document.getAnimations().forEach(motion => { if (Number.isFinite(motion.effect?.getComputedTiming().endTime)) motion.finish(); })');
    const layout = await evaluate(`(() => {
      const visible = element => { const r = element.getBoundingClientRect(); return r.width && r.height && getComputedStyle(element).visibility !== 'hidden'; };
      const controls = [...document.querySelectorAll('button,input,select')].filter(visible);
      const labels = [...document.querySelectorAll('label')].filter(visible);
      const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const blocked = el => {
        const r = el.getBoundingClientRect();
        return r.top < 0 || r.bottom > innerHeight + 1 ||
          !el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      };
      const timed = [...document.querySelectorAll('.answer-stage .selection-box, .mine-cell')];
      return { width: innerWidth, pageWidth: document.documentElement.scrollWidth, pageHeight: document.documentElement.scrollHeight,
        overlappingLabels: labels.filter((el, i) => labels.slice(i + 1).some(other =>
          overlaps(el.getBoundingClientRect(), other.getBoundingClientRect()))).map(el => el.innerText),
        timed: timed.length,
        blocked: timed.filter(blocked).map(el => el.innerText),
        lastControl: Math.ceil(Math.max(0, ...controls.map(element => element.getBoundingClientRect().bottom))),
        smallControls: controls.filter(element => { const r = element.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).map(element => element.outerHTML.slice(0,120)),
        smallInputs: [...document.querySelectorAll('input[type=text],select')].filter(visible).filter(element => parseFloat(getComputedStyle(element).fontSize) < 16).length,
        keyboardHintVisible: [...document.querySelectorAll('.keyboard-hint')].some(visible),
        touchHintVisible: [...document.querySelectorAll('.touch-hint')].some(visible) };
    })()`);
    // On mobile, innerWidth grows with overflowing content, so compare with the device itself.
    assert.ok(layout.pageWidth <= size.width + 1, `${screen}/${size.name}: horizontal overflow ${JSON.stringify(layout)}`);
    assert.deepEqual(layout.smallControls, [], `${screen}/${size.name}: controls smaller than 44px`);
    assert.deepEqual(layout.overlappingLabels, [], `${screen}/${size.name}: overlapping field labels`);
    if (['trivia', 'music', 'mines'].includes(screen)) {
        assert.equal(layout.timed, screen === 'mines' ? 16 : 4);
        assert.deepEqual(layout.blocked, [], `${screen}/${size.name}: timed controls covered or off screen`);
    }
    if (['laptop', 'notebook', 'desktop', 'hd'].includes(size.name) &&
        ['waiting-room', 'lobby', 'trivia-setup', 'music-setup', 'colours', 'scoreboard'].includes(screen)) {
        assert.ok(layout.lastControl <= size.height, `${screen}/${size.name}: control ends at ${layout.lastControl}px`);
    }
    if (screen === 'crash-turn') {
        const reachable = await evaluate(`(() => {
            const r = document.querySelector('.crash-foot button').getBoundingClientRect();
            return r.top >= 0 && r.bottom <= innerHeight;
        })()`);
        assert.ok(reachable, size.name + ': Cash out needs scrolling');
    }
    if (size.mobile) assert.equal(layout.smallInputs, 0, `${screen}/${size.name}: small input text`);
    if (layout.keyboardHintVisible || layout.touchHintVisible) {
        assert.equal(layout.touchHintVisible, size.mobile, `${screen}/${size.name}: input hint did not match device`);
    }
    if (screen === 'colours-result') {
        const tallestName = await evaluate('Math.max(...[...document.querySelectorAll(".scoreboard-name")].map(name => name.getBoundingClientRect().height))');
        assert.ok(tallestName < 80, size.name + ' player name wraps too narrowly');
    }
    if (screen === 'colours' && size.mobile) {
        const sticky = await evaluate(`(() => {
            const button = document.querySelector('.colour-actions .button');
            const isVisible = (control) => {
                const { x, y, width, height, bottom } = control.getBoundingClientRect();
                return y >= 0 && bottom <= innerHeight && control.contains(document.elementFromPoint(x + width / 2, y + height / 2));
            };
            const atTop = isVisible(button);
            if (innerWidth === 390 && innerHeight === 844 && !isVisible(document.querySelector('.colour-bet--purple .colour-bet-add'))) {
                throw new Error('The last colour is covered by the submit controls');
            }
            window.scrollTo(0, document.documentElement.scrollHeight / 2);
            const whileScrolling = isVisible(button);
            window.scrollTo(0, document.documentElement.scrollHeight);
            const lastStakeReachable = isVisible(document.querySelector('.colour-bet--purple .colour-bet-add'));
            window.scrollTo(0, 0);
            return { atTop, whileScrolling, lastStakeReachable };
        })()`);
        assert.deepEqual(sticky, { atTop: true, whileScrolling: true, lastStakeReachable: true }, `${size.name}: betting controls left the viewport`);
    }
    if (['desktop', 'phone', 'laptop'].includes(size.name) ||
        (['landscape', 'narrow-phone'].includes(size.name) && ['trivia', 'music', 'mines', 'colours'].includes(screen))) {
        const shot = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, fromSurface: true });
        fs.writeFileSync(path.join(output, `${size.name}-${screen}.png`), Buffer.from(shot.data, 'base64'));
    }
    report.push({ screen, device: size.name, width: size.width, height: size.height,
        pageHeight: layout.pageHeight, lastControl: layout.lastControl, passed: true });
    console.log(`PASS ${screen}: ${size.name} ${size.width}x${size.height}`);
}
async function captureSizes(screen) { for (const size of sizes) await capture(screen, size); }
const lastReply = new Map();
function followHost(roster, username, send) {
    const reply = JSON.stringify(replyToHost(roster, username));
    // Every roster repeats the question. Answering each one would trip the server's message limit.
    if (reply && reply !== lastReply.get(username)) send(JSON.parse(reply));
    lastReply.set(username, reply);
}
function replyToHost({ players, room }, username) {
    const me = players.find(player => player.username === username);
    const host = players.find(player => player.username === 'Alex');
    if (!me || !host || typeof me.ready !== 'boolean' || room.starting) return;
    if (host.vote && me.vote !== host.vote) return { type: 'vote_game', gameId: host.vote };
    if (host.nextVote && me.nextVote !== host.nextVote) return { type: 'vote_next', choice: host.nextVote };
    const canReady = room.setupName || room.standings || (!room.running && (room.mode === 'earn' || (room.mode && me.entryCents)));
    if (canReady && !me.ready) return { type: 'set_ready', ready: true };
}
function releaseGuests() {
    holdGuests = '';
    for (const reply of heldReplies.splice(0)) reply();
}
async function guest(port, username) {
    let entered = false;
    const peer = new WebSocket(`ws://127.0.0.1:${port}`);
    peer.on('message', raw => {
        let message; try { message = JSON.parse(raw); } catch { return; }
        const send = value => peer.readyState === WebSocket.OPEN && peer.send(JSON.stringify(value));
        if (message.type === 'player_list') {
            const reply = () => followHost(message, username, send);
            if (holdGuests === (message.room.setupName ? 'ready' : 'vote')) heldReplies.push(reply);
            else reply();
        }
        if (message.room?.mode !== 'survival') entered = false;
        if (message.room?.mode === 'survival' && !message.room.running && !message.room.standings && !entered) {
            entered = true;
            send({ type: 'set_entry', cents: 500 });
        }
        if (message.type === 'game_list' && username === 'Blake') send({ type: 'vote_game', gameId: 'mines' });
        if (['spotify_question', 'trivia_question'].includes(message.type)) {
            const correct = message.options.find(option => option.text === 'Saturn' || option.name === 'Midnight City');
            const option = username === 'Blake' ? correct : message.options.find(option => option.id !== correct?.id);
            const submit = () => send({ type: 'answer', roundId: message.roundId, optionId: option.id });
            if (message.type === 'trivia_question' && username === 'Drew') finishTriviaRound = submit;
            else submit();
        }
        if (message.type === 'baccarat_round' && message.current === username) {
            send({ type: 'baccarat_move', move: 'stand', roundId: message.roundId });
        }
        if (message.type === 'blackjack_round' && message.current === username) {
            send({ type: 'blackjack_move', move: 'stand', roundId: message.roundId });
        }
        if (driveMines && message.type === 'mines_round' && message.current === username) {
            const index = Array.from({ length: message.size ** 2 }, (_, square) => square)
                .find(square => !message.safe.includes(square));
            const pick = () => send({ type: 'mines_pick', roundId: message.roundId, index });
            if (!firstGuestPick) firstGuestPick = pick;
            else pick();
        }
        if (message.type === 'scoreboard') send({ type: 'ready', roundId: message.roundId });
        if (message.type === 'colours_round' && message.canChooseColour) {
            finishColoursTurn = () => send({ type: 'colours_choice', roundId: message.roundId, colour: 'red' });
        }
        if (message.type === 'colours_round' && message.canBet) send({ type: 'colours_bet', roundId: message.roundId, bets: { red: '0.00' } });
    });
    await once(peer, 'open');
    peer.send(JSON.stringify({ type: 'set_username', username, resumeToken: '' }));
}
async function backToLobby(checkEndScreens = false) {
    await click('input[value="Ready"]');
    if (checkEndScreens) {
        await waitFor('.winner-screen');
        await captureSizes('winner');
    }
    await waitFor('.next-vote-choices .button:last-child:enabled');
    if (checkEndScreens) await captureSizes('replay');
    await click('.next-vote-choices .button:last-child:enabled');
    await until('!!document.querySelector(".hub-grid")');
}

async function leaveGame() {
    await click('.end-session', true);
    await waitFor('.ready-up .button:enabled');
    await click('.ready-up .button:enabled', true);
    await waitFor('[data-mode="earn"]');
    await click('[data-mode="earn"]', true);
    await waitFor('.ready-up .button:enabled');
    await click('.ready-up .button:enabled', true);
    await waitFor('.hub-grid');
}

async function checkGolfScreens() {
    await viewport(sizes[2]);
    holdGuests = 'ready';
    await click('.selection-box--mini_golf', true);
    await waitFor('.golf-setup');
    await captureSizes('mini_golf-setup');
    await viewport(sizes[2]);
    await click('.golf-setup > .button', true);
    await waitFor('.ready-up .button[aria-pressed=true]');
    await captureSizes('settings-saved');
    releaseGuests();
    await waitFor('.golf-view[data-status="ready"] canvas');
    await captureSizes('mini_golf-aim');
    await viewport(sizes[2]);
    const aimed = await evaluate(`(() => {
        const view = document.querySelector('.golf-stage').getBoundingClientRect();
        const putt = document.querySelector('.golf-putt').getBoundingClientRect();
        return view.top >= 0 && putt.bottom <= innerHeight;
    })()`);
    assert.ok(aimed, 'The course and the Putt button should fit on a phone together');
    await click('.golf-putt', true);
    await until('document.querySelector(".golf-status")?.innerText.startsWith("Locked in")');
    await captureSizes('mini_golf-locked');
    await viewport(sizes[2]);
    await leaveGame();
}

async function checkChompScreens() {
    await viewport(sizes[2]);
    await click('.selection-box--chomp', true);
    await waitFor('.chomp-setup');
    await captureSizes('chomp-setup');
    await viewport(sizes[2]);
    await click('.chomp-setup > .button', true);
    await until('/^\\d+$/.test(document.querySelector(".chomp-clock")?.innerText)');
    for (const size of sizes) {
        await capture('chomp-play', size);
        const fits = await evaluate(`(() => {
            const parts = [...document.querySelectorAll('.chomp-stage, .chomp-pad')].map(part => part.getBoundingClientRect()).filter(r => r.height);
            return parts.every(r => r.top >= 0 && r.bottom <= innerHeight + 1);
        })()`);
        assert.ok(fits, size.name + ': the maze and its controls should fit without scrolling');
    }
    await viewport(sizes[2]);
    await click('.chomp-pad button:nth-child(2)', true);
    await leaveGame();
}

async function checkPartyScreens() {
    await evaluate('window.confirm = () => true');
    await checkGolfScreens();
    await checkChompScreens();
    for (const [id, selector] of Object.entries({
        liars_dice: '.party-bid button', rps_royale: '.party-actions button',
        in_between: '.party-actions button:last-child', crash: '.crash-foot button:enabled',
        memory_royale: '.party-recall button', colour_rush: '.rush-pick:enabled',
    })) {
        await viewport(sizes[2]);
        await click('.selection-box--' + id, true);
        await waitFor('.party-setup');
        await captureSizes(id + '-setup');
        // Keep the browser player in the opening seat.
        const originalRandomInt = crypto.randomInt;
        if (id === 'liars_dice') crypto.randomInt = length => length - 1;
        await click('.party-setup > .button', true);
        await waitFor('.party-table');
        crypto.randomInt = originalRandomInt;
        await waitFor({ memory_royale: '.party-recall', colour_rush: '.rush-word', crash: '.crash-stage[data-status="ready"]' }[id] ?? '.party-table');
        await captureSizes(id + '-turn');
        await viewport(sizes[2]);
        if (id === 'memory_royale') {
            await click('.party-recall input', true);
            await call('Input.insertText', { text: '000' });
        }
        await waitFor(selector);
        await click(selector, true);
        await until('!document.querySelector(".party-table button:enabled")');
        await leaveGame();
    }
    assert.deepEqual(errors, [], 'Browser JavaScript errors');
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ checks: report }, null, 2));
    console.log('Passed ' + report.length + ' browser layout checks.');
}

async function main() {
    fs.mkdirSync(output, { recursive: true });
    await hub.start();
    const port = hub.server.address().port;
    browser = spawn(browserPath, ['--headless=new', '--disable-gpu', '--enable-unsafe-swiftshader', '--no-first-run', '--no-default-browser-check',
        '--disable-background-networking', '--disable-extensions', '--disable-sync', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
    { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    const endpoint = await new Promise((resolve, reject) => {
        let startupStderr = '';
        const finish = (error, url) => {
            clearTimeout(timer);
            browser.off('error', onError);
            browser.off('close', onClose);
            browser.stderr.off('data', onStderr);
            if (error) reject(error);
            else resolve(url);
        };
        const fail = reason => {
            finish(new Error(`Browser ${browserPath} ${reason}.\n${startupStderr.trim()}`.trimEnd()));
        };
        const onError = error => finish(error);
        const onClose = (code, signal) => fail(`exited before DevTools was ready (${signal || `code ${code}`})`);
        const onStderr = chunk => {
            startupStderr = (startupStderr + chunk).slice(-8192);
            const match = startupStderr.match(/DevTools listening on (ws:\/\/\S+)\r?\n/);
            if (match) finish(null, match[1]);
        };
        const timer = setTimeout(() => fail('did not expose DevTools within 20 seconds'), 20000);
        browser.once('error', onError);
        browser.once('close', onClose);
        browser.stderr.on('data', onStderr);
    });
    socket = new WebSocket(endpoint);
    socket.on('message', raw => {
        const message = JSON.parse(raw);
        if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
        if (message.id && pending.has(message.id)) {
            const item = pending.get(message.id); pending.delete(message.id); clearTimeout(item.timer);
            if (message.error) item.reject(new Error(message.error.message)); else item.resolve(message.result);
        }
    });
    await once(socket, 'open');
    const target = await call('Target.createTarget', { url: 'about:blank' }, null);
    sessionId = (await call('Target.attachToTarget', { targetId: target.targetId, flatten: true }, null)).sessionId;
    await call('Page.enable'); await call('Runtime.enable');
    await viewport(sizes[0]);
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/game` });
    await until('!!document.querySelector("#username-input") && document.body.innerText.includes("Room connected")');
    await captureSizes('welcome');
    await viewport(sizes[0]);
    await key('Tab', 'Tab', 9);
    assert.equal(await evaluate('document.activeElement.id'), 'username-input');
    assert.ok(await evaluate('parseFloat(getComputedStyle(document.activeElement).outlineWidth) >= 2'));
    await click('#username-input');
    await call('Input.insertText', { text: 'Alex' });
    await click('input[type="submit"]');
    await waitFor('.room-modes');
    for (const name of guests) await guest(port, name);
    await until('document.querySelectorAll(".room-roster li").length === ' + seats);
    await click('[data-mode="survival"]', true);
    await waitFor('#entry-amount');
    await until('document.querySelector(".room-invite code").textContent.startsWith("http://192.168.1.20:")');
    await waitFor('.room-invite .qr-code');
    await captureSizes('waiting-room');
    await click('[data-mode="earn"]', true);
    await waitFor('.ready-up .button:enabled');
    await click('.ready-up .button:enabled', true);
    await waitFor('.hub-grid');
    await until('document.querySelector(".selection-box--mines [data-stat=votes]")?.textContent === "1 vote"');
    await captureSizes('lobby');
    if (partyOnly) return checkPartyScreens();
    await click('.standings-button', true);
    await waitFor('.standings-dialog[open] .standing-columns');
    await key('a', 'KeyA', 65);
    await click('.standings-dialog li button', true);
    await waitFor('.standing-details');
    await captureSizes('live-standings');
    await click('.standings-dialog header button', true);
    await waitFor('.hub-grid');
    await viewport(sizes[2]);
    await click('.selection-box--blackjack', true);
    await waitFor('.bj-settings');
    await captureSizes('blackjack-setup');
    const shuffle = crypto.randomInt;
    try {
        crypto.randomInt = length => length - 1;
        await click('.bj > .button', true);
        await waitFor('.bj-seat.active .button');
    } finally { crypto.randomInt = shuffle; }
    await captureSizes('blackjack-turn');
    // The rigged shoe busts this hit. The turn must stay open until the player ends it.
    await viewport(sizes[2]);
    await click('.bj-seat.active .button:first-child', true);
    await waitFor('.bj-seat.active small');
    await captureSizes('blackjack-bust');
    await click('.bj-seat.active .button:last-child', true);
    await waitFor('.next-vote-choices .button:enabled');
    await captureSizes('blackjack-result');
    await click('.next-vote-choices .button:last-child:enabled', true);
    await waitFor('.hub-grid');
    await viewport(sizes[2]);
    await click('.selection-box--baccarat', true);
    await waitFor('.theme-baccarat .bj-settings');
    await captureSizes('baccarat-setup');
    try {
        crypto.randomInt = length => length - 1;
        await click('.bj > .button', true);
        await waitFor('.bj-seat.active .button');
    } finally { crypto.randomInt = shuffle; }
    await captureSizes('baccarat-turn');
    await click('.bj-seat.active .button:first-child', true);
    await waitFor('.next-vote-choices .button:enabled');
    await captureSizes('baccarat-result');
    await click('.next-vote-choices .button:last-child:enabled', true);
    await waitFor('.hub-grid');
    await viewport(sizes[2]);
    await click('.selection-box--trivia', true);
    await waitFor('input[value="Start Trivia"]');
    await captureSizes('trivia-setup');
    await click('input[value="Start Trivia"]', true);
    await until('!!document.querySelector(".answer-stage .text-container")');
    await captureSizes('trivia');
    await viewport(sizes[0]);
    await evaluate('document.activeElement?.blur()');
    await key('a', 'KeyA', 65);
    await until('document.getElementById("round-lock-count")?.textContent === "' + guests.length + ' of ' + seats + ' locked in"');
    await captureSizes('round-waiting');
    finishTriviaRound();
    await until('!!document.querySelector(".scoreboard-table")');
    await until('document.querySelector(".ready-summary strong")?.textContent === "' + guests.length + ' of ' + seats + ' ready"');
    await captureSizes('scoreboard');
    await viewport(sizes[0]); await backToLobby(true);
    await viewport(sizes[2]);
    await click('.selection-box--spotify', true);
    await waitFor('input[value="Start Game"]');
    await captureSizes('music-setup');
    await viewport(sizes[2]);
    await click('.setup-numbers .short-input', true);
    await key('a', 'KeyA', 65, 2);
    await call('Input.insertText', { text: '1' });
    await click('input[value="Start Game"]', true);
    await until('!!document.querySelector(".question-heading")');
    await captureSizes('music');
    await viewport(sizes[2]); await click('.answer-stage .selection-box', true);
    await waitFor('input[value="Ready"]');
    await backToLobby();
    await click('.selection-box--colours', true);
    await waitFor('input[value="Start Colours"]');
    await evaluate(`(() => {
        const mode = document.querySelector('#setup-select-match-mode');
        mode.value = 'quick';
        mode.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await waitFor('#number-field-bet-limit');
    await captureSizes('colours-quick-setup');
    await viewport(sizes[2]);
    await click('#number-field-bet-limit', true);
    await key('a', 'KeyA', 65, 2);
    await call('Input.insertText', { text: '1' });
    // This fixture puts the browser player immediately after the banker.
    const originalRandomInt = crypto.randomInt;
    try { crypto.randomInt = (length) => length - 1; await click('input[value="Start Colours"]', true); await until('!!document.querySelector(".colour-bet-grid")'); }
    finally { crypto.randomInt = originalRandomInt; }
    await captureSizes('colours');
    assert.equal(await evaluate('new Set([...document.querySelectorAll(".colour-bet > .colour-swatch")].map(chip => getComputedStyle(chip).backgroundImage)).size'), 6);
    await viewport(sizes[2]);
    await click('.colours-draft-tools button:first-child', true);
    await waitFor('#colours-split-panel');
    for (let index = 1; index <= 6; index += 1) {
        await click(`.colours-split-options button:nth-child(${index})`, true);
    }
    await click('#colours-split-amount', true);
    await call('Input.insertText', { text: '6.00' });
    await captureSizes('colours-split');
    await viewport(sizes[2]);
    await click('.colours-split-actions button', true);
    await until('document.querySelector(".colours-draft-status")?.textContent === "Breaks even on every colour"');
    assert.ok(await evaluate('[...document.querySelectorAll(".colour-bet-input input")].every(input => input.value === "1.00")'));
    await click('.colours-draft-tools button:last-child', true);
    assert.ok(await evaluate('[...document.querySelectorAll(".colour-bet-input input")].every(input => input.value === "")'));
    await click('.colour-bet-add', true);
    assert.equal(await evaluate('document.querySelector(".colour-bet-input input").value'), '1.00');
    await click('.colour-bet-max', true);
    const maxStake = await evaluate('document.querySelector(".colour-bet-input input").value');
    const openingBalance = await evaluate('document.querySelector(".header-wallet").textContent');
    const finalBalance = Number(openingBalance.replace(/[^0-9.]/g, '')) + Math.round(Number(maxStake) * 500) / 100;
    const expectedWallet = String.fromCharCode(36) + finalBalance.toFixed(2);
    await click('.colour-actions .button', true);
    await until('document.querySelector(".colours-turn-steps [aria-current=step]")?.textContent === "Choose colour"');
    await captureSizes('colours-watching');
    finishColoursTurn();
    await waitFor('.colour-bet-reveal');
    await until('document.querySelector(".ready-summary strong")?.textContent === "' + guests.length + ' of ' + seats + ' ready"');
    assert.ok((await evaluate('document.querySelector(".colour-payout-formula").textContent')).startsWith(String.fromCharCode(36) + maxStake + ' on Red'));
    await captureSizes('colours-result');
    // Quick Match plays a full lap, so the rest of the table passes in turn.
    for (let turn = 2; turn <= seats; turn++) {
        await click('.scoreboard-container input[type="button"]', true);
        // The banker who went broke leaves a spare turn, which can fall to the browser player.
        await until(`(() => {
            document.querySelector('.colour-actions .button:enabled')?.click();
            const text = document.body.innerText;
            return text.includes('Bet ${turn} of ${seats}') && text.includes('Colours bet result');
        })()`);
    }
    await click('input[value="See final balances"]', true);
    await until('document.body.innerText.includes("Alex wins Quick Match with ' + expectedWallet + '!")');
    await waitFor('.next-vote-choices .button:last-child:enabled');
    await click('.next-vote-choices .button:last-child:enabled');
    await waitFor('.selection-box--mines');
    holdGuests = 'vote';
    await click('.selection-box--mines', true);
    await waitFor('.selection-box--mines[aria-pressed=true]');
    await captureSizes('voted');
    releaseGuests();
    await waitFor('.mines-setup');
    await captureSizes('mines-setup');
    // Keep the browser player first and square one safe for the layout check.
    crypto.randomInt = (length) => length - 1;
    await click('.mines-setup .button', true);
    await waitFor('.mine-cell:enabled');
    await until('document.querySelector(".header-wallet")?.textContent === ' + JSON.stringify(expectedWallet));
    await captureSizes('mines');
    await viewport(sizes[2]);
    driveMines = true;
    const boardTop = 'document.querySelector(".mine-grid").getBoundingClientRect().top + window.scrollY';
    const pickingTop = await evaluate(boardTop);
    await click('.mine-cell:enabled', true);
    await until('!document.querySelector(".mine-cell:enabled")');
    for (let i = 0; !firstGuestPick && i < 100; i++) await delay(40);
    assert.ok(Math.abs(await evaluate(boardTop) - pickingTop) < 1, 'Minefield moved between turns');
    firstGuestPick();
    await until(`(() => {
        if (document.querySelector('.next-vote-choices .button:enabled')) return true;
        document.querySelector('.mine-cell:enabled')?.click();
        return false;
    })()`);
    driveMines = false;
    await captureSizes('mines-result');
    await viewport(sizes[2]);
    await click('.next-vote-choices .button:enabled', true);
    await waitFor('.mine-cell:enabled');
    assert.match(await evaluate('document.querySelector(".mine-heading").textContent'), /Board 1/);
    await evaluate('window.confirm = () => true');
    await click('.end-session', true);
    await waitFor('.ready-up .button:enabled');
    await click('.ready-up .button:enabled', true);
    await waitFor('.room-modes');
    await click('[data-mode="survival"]', true);
    await waitFor('#entry-amount');
    await click('#entry-amount', true);
    await call('Input.insertText', { text: '5' });
    await click('.room-entry .button', true);
    await waitFor('.ready-up .button:enabled');
    await click('.ready-up .button:enabled', true);
    await waitFor('.selection-box--mines');
    await click('.selection-box--mines', true);
    await waitFor('#match-buy-in');
    await click('#match-buy-in', true);
    await call('Input.insertText', { text: '5' });
    await click('.mines-setup .button', true);
    await waitFor('.mine-cell:enabled');
    const fullPot = String.fromCharCode(36) + (5 * seats).toFixed(2);
    assert.ok(await evaluate('document.querySelector(".mine-earnings").textContent.includes("' + fullPot + '")'));
    await click('.standings-button', true);
    await waitFor('.standings-dialog[open] .standings-totals');
    assert.ok(await evaluate('document.querySelector(".standings-totals").textContent.includes("In the pot' + fullPot + '")'));
    await key('Escape', 'Escape', 27);
    await until('!document.querySelector("dialog[open]")');
    driveMines = true;
    await until(`(() => {
        if (document.querySelector('.room-screen')) return true;
        document.querySelector('.mine-cell:enabled')?.click();
        return false;
    })()`);
    assert.equal(await evaluate('document.querySelector(".standings li b").textContent'), fullPot);
    crypto.randomInt = originalRandomInt;
    await captureSizes('session-results');
    await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    assert.ok(await evaluate('parseFloat(getComputedStyle(document.querySelector(".vertical")).animationDuration) <= 0.001'));
    assert.deepEqual(errors, [], 'Browser JavaScript errors');
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({
        checks: report, keyboardAnswerVerified: true, touchAnswerVerified: true, maxBetTouchVerified: true,
        quickStakeTouchVerified: true, splitBetTouchVerified: true, stickyBetVerified: true, quickMatchVerified: true, minesReplayVerified: true, reducedMotionVerified: true,
    }, null, 2));
    console.log(`Saved ${report.length} layout checks and screenshots to ${output}`);
}

main().catch(error => { console.error(error.stack); process.exitCode = 1; }).finally(async () => {
    if (socket?.readyState === WebSocket.OPEN) { await call('Browser.close', {}, null).catch(() => {}); socket.close(); }
    if (browser?.pid && browser.exitCode === null && browser.signalCode === null) {
        await Promise.race([once(browser, 'exit'), delay(2000)]);
        if (browser.exitCode === null && browser.signalCode === null) browser.kill();
    }
    for (const item of pending.values()) { clearTimeout(item.timer); item.reject(new Error('Browser closed.')); }
    pending.clear();
    await hub.close();
    const resolved = path.resolve(profile);
    const allowed = path.resolve(os.tmpdir()) + path.sep + 'game-hub-visual-';
    if (resolved.startsWith(allowed)) { try { fs.rmSync(resolved, { recursive: true, force: true }); } catch { /* Browser cleanup can finish after exit on Windows. */ } }
});
