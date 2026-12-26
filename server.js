require('dotenv').config();
const { createGameHubServer } = require('./server/gameHub');
const { createSessionRecorder } = require('./server/sessionRecords');
const path = require('node:path');

async function main() {
    const hub = createGameHubServer({
        saveSession: createSessionRecorder(path.join(__dirname, 'session-records')),
    });
    const stop = async () => {
        try { await hub.close(); } catch (error) { console.error(error.message); process.exitCode = 1; }
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    try { await hub.start(); }
    catch (error) {
        if (error.code === 'EADDRINUSE') {
            console.error(`Port ${error.port} is already in use. Check for a running Game Hub server or choose another PORT.`);
        } else {
            console.error(error.message);
        }
        await hub.close();
        process.exitCode = 1;
    }
}
if (require.main === module) main();
module.exports = { createGameHubServer };
