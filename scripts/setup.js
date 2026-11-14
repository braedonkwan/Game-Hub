const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function ensureEnvironment(root) {
    const target = path.join(root, '.env');
    try {
        fs.copyFileSync(path.join(root, '.env.example'), target, fs.constants.COPYFILE_EXCL);
        fs.chmodSync(target, 0o600);
        console.log('Created .env with Spotify disabled.');
        return true;
    } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        console.log('Using your existing .env.');
        return false;
    }
}

function main() {
    const root = path.resolve(__dirname, '..');
    const npm = process.env.npm_execpath;
    if (!npm) throw new Error('Run this helper with npm run setup.');
    ensureEnvironment(root);
    for (const args of [['ci'], ['--prefix', 'client', 'ci'], ['run', 'build']]) {
        const result = spawnSync(process.execPath, [npm, ...args], { cwd: root, stdio: 'inherit', windowsHide: true });
        if (result.error) throw result.error;
        if (result.status !== 0) { process.exitCode = result.status || 1; return; }
    }
    console.log('Setup complete. Run npm start, then open /game on your configured server port.');
}

if (require.main === module) {
    try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { ensureEnvironment };
