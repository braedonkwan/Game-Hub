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
const trivia = require('../server/trivia');

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const output = path.resolve(__dirname, '../artifacts/responsive');
const browserPaths = [process.env.BROWSER_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/chromium', '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
const browserPath = browserPaths.find((candidate) => fs.existsSync(candidate));
if (!browserPath) throw new Error('Set BROWSER_PATH to your installed Chromium, Chrome, or Edge executable.');

const playlistId = 'a'.repeat(22);
const tracks = ['Midnight City', 'Everybody Wants to Rule the World', 'Dreams', 'Electric Feel']
    .map((name, index) => ({ id: `track-${index}`, type: 'track', name, artists: [{ name: ['M83', 'Tears for Fears', 'Fleetwood Mac', 'MGMT'][index] }] }));
let trackIndex = 0;
const hub = createGameHubServer({
    config: { port: 0, host: '127.0.0.1', spotifyConfigured: false },
    spotify: {
        isSpotifyReady: () => true, getSpotifyUnavailableReason: () => '',
        getUserPlaylists: async () => [{ name: 'Friday night favourites', playlistID: playlistId }],
        loadPlaylist: async () => tracks,
        getPlaybackState: async () => ({ device: { is_active: true }, is_playing: true, context: { uri: `spotify:playlist:${playlistId}` }, item: tracks[trackIndex] }),
        playPlaylist: async () => { trackIndex = 0; }, nextTrack: async () => { trackIndex = (trackIndex + 1) % tracks.length; },
    },
    triviaApi: {
        ...trivia,
        getTriviaSetupPayload: async () => trivia.buildTriviaSetupPayload([{ id: 9, name: 'General knowledge' }]),
        loadTriviaQuestions: async () => [{ question: 'Which planet in our solar system has the most spectacular rings?',
            category: 'Science & nature', difficulty: 'easy', type: 'multiple', correctAnswer: 'Saturn', incorrectAnswers: ['Jupiter', 'Neptune', 'Mars'] }],
    },
    timings: { answerTimeoutMs: 60000, gameOverDisplayMs: 20 },
});
const sizes = [
    { name: 'desktop', width: 1440, height: 1000, mobile: false },
    { name: 'tablet', width: 768, height: 1024, mobile: true },
    { name: 'phone', width: 390, height: 844, mobile: true },
    { name: 'narrow-phone', width: 320, height: 640, mobile: true },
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
    const layout = await evaluate(`(() => {
      const visible = element => { const r = element.getBoundingClientRect(); return r.width && r.height && getComputedStyle(element).visibility !== 'hidden'; };
      const controls = [...document.querySelectorAll('button,input,select')].filter(visible);
      return { width: innerWidth, pageWidth: document.documentElement.scrollWidth,
        smallControls: controls.filter(element => { const r = element.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).map(element => element.outerHTML.slice(0,120)),
        smallInputs: [...document.querySelectorAll('input[type=text],select')].filter(visible).filter(element => parseFloat(getComputedStyle(element).fontSize) < 16).length,
        keyboardHintVisible: [...document.querySelectorAll('.keyboard-hint')].some(visible),
        touchHintVisible: [...document.querySelectorAll('.touch-hint')].some(visible) };
    })()`);
    assert.ok(layout.pageWidth <= layout.width + 1, `${screen}/${size.name}: horizontal overflow ${JSON.stringify(layout)}`);
    assert.deepEqual(layout.smallControls, [], `${screen}/${size.name}: controls smaller than 44px`);
    if (size.mobile) assert.equal(layout.smallInputs, 0, `${screen}/${size.name}: small input text`);
    if (layout.keyboardHintVisible || layout.touchHintVisible) {
        assert.equal(layout.touchHintVisible, size.mobile, `${screen}/${size.name}: input hint did not match device`);
    }
    if (['desktop', 'phone'].includes(size.name)) {
        const shot = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, fromSurface: true });
        fs.writeFileSync(path.join(output, `${size.name}-${screen}.png`), Buffer.from(shot.data, 'base64'));
    }
    report.push({ screen, device: size.name, width: size.width, height: size.height, passed: true });
    console.log(`PASS ${screen}: ${size.name} ${size.width}x${size.height}`);
}
async function captureSizes(screen) { for (const size of sizes) await capture(screen, size); }
async function guest(port, username) {
    const peer = new WebSocket(`ws://127.0.0.1:${port}`);
    peer.on('message', raw => {
        let message; try { message = JSON.parse(raw); } catch { return; }
        const send = value => peer.readyState === WebSocket.OPEN && peer.send(JSON.stringify(value));
        if (['spotify_question', 'trivia_question'].includes(message.type)) {
            const correct = message.options.find(option => option.text === 'Saturn' || option.name === 'Midnight City');
            const option = username === 'Blake' ? correct : message.options.find(option => option.id !== correct?.id);
            send({ type: 'answer', roundId: message.roundId, optionId: option.id });
        }
        if (message.type === 'scoreboard') send({ type: 'ready', roundId: message.roundId });
        if (message.type === 'colours_round' && message.canChooseColour) send({ type: 'colours_choice', roundId: message.roundId, colour: 'red' });
        if (message.type === 'colours_round' && message.canBet) send({ type: 'colours_bet', roundId: message.roundId, bets: { red: '0.00' } });
    });
    await once(peer, 'open');
    peer.send(JSON.stringify({ type: 'set_username', username, resumeToken: '' }));
}
async function backToLobby() {
    await click('input[value="Ready"]');
    await waitFor('input[value="New Game"]');
    await click('input[value="New Game"]');
    await until('!!document.querySelector(".hub-grid")');
}

async function main() {
    fs.mkdirSync(output, { recursive: true });
    await hub.start();
    const port = hub.server.address().port;
    browser = spawn(browserPath, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
        '--disable-background-networking', '--disable-extensions', '--disable-sync', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
    { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    const endpoint = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Browser did not start.')), 20000);
        browser.once('error', reject);
        browser.stderr.on('data', chunk => {
            const match = chunk.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/);
            if (match) { clearTimeout(timer); resolve(match[1]); }
        });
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
    await until('!!document.querySelector(".hub-grid")');
    for (const name of ['Blake', 'Casey', 'Drew', 'EmeryWithALongPlayerName']) await guest(port, name);
    await delay(150);
    await captureSizes('lobby');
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
    await until('!!document.querySelector(".scoreboard-table")');
    await captureSizes('scoreboard');
    await viewport(sizes[0]); await backToLobby();
    await viewport(sizes[2]);
    await click('.selection-box--spotify', true);
    await waitFor('input[value="Start Game"]');
    await click('.short-input', true);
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
    // This fixture puts the browser player immediately after the banker.
    const originalRandomInt = crypto.randomInt;
    try { crypto.randomInt = (length) => length - 1; await click('input[value="Start Colours"]', true); await until('!!document.querySelector(".colour-bet-grid")'); }
    finally { crypto.randomInt = originalRandomInt; }
    await captureSizes('colours');
    await viewport(sizes[2]);
    await click('.colour-bet-max', true);
    assert.notEqual(await evaluate('document.querySelector(".colour-bet-input input").value'), '');
    await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    assert.ok(await evaluate('parseFloat(getComputedStyle(document.querySelector(".vertical")).animationDuration) <= 0.001'));
    assert.deepEqual(errors, [], 'Browser JavaScript errors');
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ checks: report, keyboardAnswerVerified: true, touchAnswerVerified: true, maxBetTouchVerified: true, reducedMotionVerified: true }, null, 2));
    console.log(`Saved ${report.length} layout checks and screenshots to ${output}`);
}

main().catch(error => { console.error(error.stack); process.exitCode = 1; }).finally(async () => {
    if (socket?.readyState === WebSocket.OPEN) { await call('Browser.close', {}, null).catch(() => {}); socket.close(); }
    if (browser && browser.exitCode === null) { await Promise.race([once(browser, 'exit'), delay(2000)]); if (browser.exitCode === null) browser.kill(); }
    for (const item of pending.values()) { clearTimeout(item.timer); item.reject(new Error('Browser closed.')); }
    pending.clear();
    await hub.close();
    const resolved = path.resolve(profile);
    const allowed = path.resolve(os.tmpdir()) + path.sep + 'game-hub-visual-';
    if (resolved.startsWith(allowed)) { try { fs.rmSync(resolved, { recursive: true, force: true }); } catch { /* Browser cleanup can finish after exit on Windows. */ } }
});
