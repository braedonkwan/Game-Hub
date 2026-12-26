const { cancelReconnectCleanup } = require('./clientLifecycle');
const { isSameUsername } = require('./utils');
const { isOpen } = require('./wsTransport');

const findUsernameConflict = (clients, clientId, username) =>
    [...clients.entries()].find(
        ([id, entry]) => id !== clientId && isSameUsername(entry.username, username)
    ) || null;

const getUsernameConflictMessage = (client, isActiveClient) =>
    isActiveClient(client)
        ? 'That name is already in use.'
        : 'That name is reserved while the player reconnects.';

const transferPlayerScore = (existingId, newId, username, { scoreboard, lastRoundDeltas, lastRoundOutcomes }) => {
    if (scoreboard?.[existingId]) {
        scoreboard[newId] = {
            ...scoreboard[existingId],
            username,
        };
        delete scoreboard[existingId];
        for (const results of [lastRoundDeltas, lastRoundOutcomes]) {
            if (results && Object.hasOwn(results, existingId)) {
                results[newId] = results[existingId];
                delete results[existingId];
            }
        }
    }
};

const applyResumeHandoff = ({
    clients,
    existingId,
    existingClient,
    newClient,
    username,
    scoreboard,
    lastRoundDeltas,
    lastRoundOutcomes,
    cancelCleanup = cancelReconnectCleanup,
    isSocketOpen = isOpen,
}) => {
    cancelCleanup(existingClient);

    if (existingClient.gameleader) {
        existingClient.gameleader = false;
        newClient.gameleader = true;
    }

    transferPlayerScore(existingId, newClient.id, username, { scoreboard, lastRoundDeltas, lastRoundOutcomes });

    newClient.state = existingClient.state;
    newClient.readyRoundId = existingClient.readyRoundId;
    newClient.answer = existingClient.answer;
    newClient.answerTime = existingClient.answerTime;

    if (isSocketOpen(existingClient.ws)) {
        existingClient.ws.close(1000, 'Reconnected');
    }

    clients.delete(existingId);
};

module.exports = {
    applyResumeHandoff,
    transferPlayerScore,
    findUsernameConflict,
    getUsernameConflictMessage,
};
