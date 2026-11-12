require('dotenv').config();
const { createGameHubServer } = require('./server/gameHub');

async function main() {
    const hub = createGameHubServer();
    const stop = async () => {
        try { await hub.close(); } catch (error) { console.error(error.message); process.exitCode = 1; }
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    try { await hub.start(); }
    catch (error) { console.error(error.message); await hub.close(); process.exitCode = 1; }
}
if (require.main === module) main();
module.exports = { createGameHubServer };
