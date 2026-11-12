const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

// Keep unrelated settings and comments when saving credentials locally.
function updateEnvFile(filePath, updates) {
    for (const [key, value] of Object.entries(updates)) {
        if (!/^[A-Z_][A-Z0-9_]*$/.test(key) || /[\r\n\0]/.test(String(value))) {
            throw new Error('Invalid environment setting.');
        }
    }
    const contents = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
    const newline = contents.includes('\r\n') ? '\r\n' : '\n';
    const remaining = new Set(Object.keys(updates));
    const lines = contents ? contents.split(/\r?\n/) : [];
    if (lines.at(-1) === '') lines.pop();
    const updated = lines.map((line) => {
        const key = line.match(/^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=/)?.[1];
        if (!Object.hasOwn(updates, key)) return line;
        remaining.delete(key);
        return `${key}=${JSON.stringify(String(updates[key]))}`;
    });
    for (const key of remaining) updated.push(`${key}=${JSON.stringify(String(updates[key]))}`);

    const temporary = path.join(path.dirname(filePath), `.env.${randomUUID()}.tmp`);
    try {
        fs.writeFileSync(temporary, updated.join(newline) + newline, { mode: 0o600, flag: 'wx' });
        fs.renameSync(temporary, filePath);
    } finally {
        if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
}

module.exports = { updateEnvFile };
