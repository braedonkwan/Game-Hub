const fs = require('node:fs');
const path = require('node:path');

// Keep the previous complete record readable until the replacement is flushed.
function createSessionRecorder(directory) {
    return ({ sessionId, ...snapshot }) => {
        fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
        const file = path.join(directory, sessionId + '.json');
        const temporary = file + '.tmp';
        const data = { sessionId, savedAt: new Date().toISOString(), ...snapshot };
        fs.writeFileSync(temporary, JSON.stringify(data, null, 2) + '\n', { flush: true, mode: 0o600 });
        fs.renameSync(temporary, file);
    };
}

module.exports = { createSessionRecorder };
