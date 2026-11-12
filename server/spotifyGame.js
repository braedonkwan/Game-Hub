const { randomUUID } = require('node:crypto');
const { shuffleArray } = require('./utils');

const cleanTrackName = (name) => name.replace(/\s(?:\(feat\..*|\(with.*)/i, '');

const selectionKey = (selection) =>
    `${selection?.name || ''}::${selection?.artists || ''}`;

const toSelection = (track) => ({
    name: cleanTrackName(track.name),
    artists: track.artists.map((artist) => artist.name).join(', '),
});

async function songSelection(playlist, current) {
    if (!current) {
        throw new Error('No track currently playing. Start Spotify playback and try again.');
    }

    const seen = new Set([selectionKey(toSelection(current))]);
    const decoys = [];
    playlist.forEach((track) => {
        if (!track?.id || seen.has(selectionKey(toSelection(track)))) {
            return;
        }
        seen.add(selectionKey(toSelection(track)));
        decoys.push(track);
    });

    if (decoys.length < 3) {
        throw new Error('Playlist must have at least 4 unique tracks.');
    }

    const answer = { id: randomUUID(), ...toSelection(current) };
    const options = shuffleArray([answer, ...shuffleArray(decoys).slice(0, 3)
        .map((track) => ({ id: randomUUID(), ...toSelection(track) }))]);
    return {
        payload: { type: 'spotify_question', gameId: 'spotify', options },
        correctOptionId: answer.id,
        currentTrack: toSelection(current),
    };
}

module.exports = {
    selectionKey,
    songSelection,
};
