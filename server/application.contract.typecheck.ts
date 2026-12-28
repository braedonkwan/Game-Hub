import type { ClientRecord, GameController, MusicProvider } from './types.js';
import type { SocketCallbacks } from '../client/src/types.js';
import { createRoomState } from './room/roomState.js';

const room = createRoomState();
room.phase = 4;
// @ts-expect-error Only declared game phases are allowed.
room.phase = 999;
// @ts-expect-error Room scores stay numeric.
room.scoreboard.host = { username: 'Host', score: '100' };

declare const controller: GameController;
declare const client: ClientRecord;
controller.handleAnswer(client, { type: 'answer', roundId: 'round', optionId: 'option' }, Date.now());
// @ts-expect-error Answers require a round identity.
controller.handleAnswer(client, { type: 'answer', optionId: 'option' }, Date.now());
// @ts-expect-error Every game implements its disconnect lifecycle.
const incompleteController: GameController = { sendSetup() {} };

declare const callbacks: SocketCallbacks;
callbacks.onMessage?.({ type: 'state', state: 4 });
// @ts-expect-error Client callbacks accept validated server events only.
callbacks.onMessage?.({ type: 'state', state: 999 });
declare const provider: MusicProvider;
// @ts-expect-error Playback work must have a cancellation signal.
provider.startPlaylist('playlist', {});
