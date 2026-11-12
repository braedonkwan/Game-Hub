import type { commandDefinitions, setupFields, GAME_STATES } from './protocol.mjs';
import type { serverEventDefinitions } from './serverMessages.mjs';

type Validated<V> = V extends (value: unknown) => value is infer T ? T : never;
type Fields<S> = { [K in keyof S]: Validated<S[K]> };
export type SchemaValue<R, O> = Fields<R> & Partial<Fields<O>>;
export type GameState = (typeof GAME_STATES)[keyof typeof GAME_STATES];
export type GameSettings = Partial<Fields<typeof setupFields>>;
type Definitions = typeof commandDefinitions;
export type ClientMessage = {
    [K in keyof Definitions]: { type: K }
        & Fields<Definitions[K]['required']>
        & Partial<Fields<Definitions[K]['optional']>>;
}[keyof Definitions];
export type Colour = Extract<ClientMessage, { type: 'colours_choice' }>['colour'];

type ServerDefinitions = typeof serverEventDefinitions;
export type ServerMessage = {
    [K in keyof ServerDefinitions]: { type: K }
        & SchemaValue<ServerDefinitions[K]['required'], ServerDefinitions[K]['optional']>;
}[keyof ServerDefinitions];
