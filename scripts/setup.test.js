const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { ensureEnvironment } = require('./setup');

test('setup creates defaults once and preserves existing credentials byte for byte', (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'game-hub-setup-'));
    const example = 'PORT=8888\nSPOTIFY_DISABLED=true\nCLIENT_SECRET=\n';
    fs.writeFileSync(path.join(root, '.env.example'), example);
    t.after(() => { for (const name of ['.env', '.env.example']) fs.unlinkSync(path.join(root, name)); fs.rmdirSync(root); });
    assert.equal(ensureEnvironment(root), true);
    assert.equal(fs.readFileSync(path.join(root, '.env'), 'utf8'), example);
    const credentials = '# Keep comments and line endings\r\nCLIENT_SECRET=test-secret\r\nSPOTIFY_DISABLED=false\r\n';
    fs.writeFileSync(path.join(root, '.env'), credentials);
    assert.equal(ensureEnvironment(root), false);
    assert.equal(fs.readFileSync(path.join(root, '.env'), 'utf8'), credentials);
});
