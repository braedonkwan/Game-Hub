const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const children = [];
let stopping = false;

function stop(code = 0) {
    if (stopping) return;
    stopping = true;
    process.exitCode = code;
    for (const child of children) {
        if (child.exitCode === null) child.kill();
    }
}

function start(args, cwd) {
    const child = spawn(process.execPath, args, { cwd, stdio: 'inherit', windowsHide: true });
    children.push(child);
    child.once('error', (error) => { console.error(error.message); stop(1); });
    child.once('exit', (code) => stop(code ?? 1));
}

process.once('SIGINT', () => stop());
process.once('SIGTERM', () => stop());
start(['server.js'], root);
start([path.join(root, 'client/node_modules/vite/bin/vite.js'), ...process.argv.slice(2)], path.join(root, 'client'));
