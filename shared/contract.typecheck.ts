import type { ClientMessage, GameSettings, ServerMessage } from './types.js';
import { encodeCommand } from './protocol.mjs';

const answer: ClientMessage = { type: 'answer', roundId: 'round', optionId: 'opaque' };
const settings: GameSettings = { maxRounds: 5, startingCash: '10.50', type: 'multiple' };
encodeCommand('answer', answer);
encodeCommand('start_game', { settings });
encodeCommand('colours_choice', { roundId: 'round', colour: 'red' });
// @ts-expect-error Every answer must identify its round.
const stale: ClientMessage = { type: 'answer', optionId: 'opaque' };
// @ts-expect-error Unknown commands are rejected by the inferred union.
const unknown: ClientMessage = { type: 'unknown' };
// @ts-expect-error Settings retain their numeric types.
const malformed: GameSettings = { guessSeconds: '30' };
// @ts-expect-error Choice colours come from the same predicate as runtime validation.
encodeCommand('colours_choice', { roundId: 'round', colour: 'pink' });
// @ts-expect-error Correct-answer data does not belong in an answer command.
encodeCommand('answer', { roundId: 'round', optionId: 'opaque', correct: true });
void [stale, unknown, malformed];

const stateEvent: ServerMessage = { type: 'state', state: 4 };
const catalogEvent: ServerMessage = { type: 'game_list', state: 9, games: [{ id: 'trivia', name: 'Trivia' }] };
// @ts-expect-error Server state values come from the shared state constants.
const badState: ServerMessage = { type: 'state', state: 999 };
// @ts-expect-error Server events have a closed set of message types.
const unknownEvent: ServerMessage = { type: 'unknown' };
// @ts-expect-error Nested game IDs use the same game validator as commands.
const badGame: ServerMessage = { type: 'game_list', games: [{ id: 'unknown', name: 'Unknown' }] };
void [stateEvent, catalogEvent, badState, unknownEvent, badGame];
