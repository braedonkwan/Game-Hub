const { randomUUID } = require('node:crypto');
const { shuffleArray } = require('../../utils');

const cleanTrackName = (name) => name.replace(/\s(?:\(feat\..*|\(with.*)/i, '');

const selectionKey = ({ name, artists }) => JSON.stringify([name, artists]);

const toSelection = (track) => ({
    name: cleanTrackName(track.name),
    artists: track.artists.map((artist) => artist.name).join(', '),
});

async function songSelection(playlist, current) {
    if (!current) {
        throw new Error('No track currently playing. Start Spotify playback and try again.');
    }

    const currentTrack = toSelection(current);
    const seen = new Set([selectionKey(currentTrack)]);
    const decoys = [];
    for (const track of playlist) {
        if (!track?.id || track.id === current.id) continue;
        const selection = toSelection(track);
        const key = selectionKey(selection);
        if (seen.has(key)) continue;
        seen.add(key);
        decoys.push(selection);
    }

    if (decoys.length < 3) {
        throw new Error('Playlist must have at least 4 unique tracks.');
    }

    const answer = { id: randomUUID(), ...currentTrack };
    const options = shuffleArray([answer, ...shuffleArray(decoys).slice(0, 3)
        .map(selection => ({ id: randomUUID(), ...selection }))]);
    return {
        payload: { type: 'spotify_question', gameId: 'spotify', options },
        correctOptionId: answer.id,
        currentTrack,
    };
}

module.exports = {
    songSelection,
};
