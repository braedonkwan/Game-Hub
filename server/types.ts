import type WebSocket from 'ws';
import type { ClientMessage, GameSettings, GameState, ServerMessage } from '../shared/types.js';

export type GameId = Extract<ClientMessage, { type: 'select_game' }>['gameId'];
export type AnswerCommand = Extract<ClientMessage, { type: 'answer' | 'colours_bet' | 'colours_choice' | 'mines_pick' | 'mines_pass' | 'blackjack_move' | 'baccarat_move' | 'party_move' | 'dice_bid' }>;
export interface ClientRecord {
    id: number;
    ws: WebSocket;
    state: GameState;
    username: string;
    resumeToken: string;
    gameleader: boolean;
    disconnectedAt: number | null;
    reconnectCleanup: ReturnType<typeof setTimeout> | null;
}
export type ClientPredicate = (client: ClientRecord) => boolean;
export interface Track {
    id: string;
    name: string;
    type?: string;
    artists: { name: string }[];
}
export interface MusicProvider {
    isReady(): boolean;
    getUnavailableReason(): string;
    getPlaylists(options: { signal: AbortSignal }): Promise<{ name: string; playlistID: string }[]>;
    startPlaylist(playlistId: string, options: { signal: AbortSignal }): Promise<{ tracks: Track[]; track: Track }>;
    advance(options: { playlistId: string; tracks: Track[]; previousTrackId?: string; retry?: boolean; signal: AbortSignal }): Promise<Track>;
}
export interface TriviaQuestion {
    question: string;
    correctAnswer: string;
    incorrectAnswers: string[];
    category: string;
    difficulty: string;
    type: 'multiple' | 'boolean';
}
type TriviaPayload = Omit<Extract<ServerMessage, {type: 'trivia_question'}>, 'roundId' | 'roundStartedAt' | 'answerDeadlineAt' | 'serverSentAt' | 'maxScore'>;
export interface TriviaState {
    questions: TriviaQuestion[];
    index: number;
    correctAnswer: string;
    correctOptionId: string | null;
    currentPayload: TriviaPayload | null;
    category: string | number;
    difficulty: string;
    type: 'multiple' | 'boolean';
}
export interface RoomState {
    activeGameId: GameId | null;
    setupId: string;
    playlist: Track[];
    playlistId?: string;
    lastTrackId?: string;
    selections: Extract<ServerMessage, { type: 'spotify_question' }> | null;
    scoreboard: Record<string, { username: string; score: number }>;
    rounds: number;
    maxRounds: number;
    startTime: number;
    answerDeadlineAt: number;
    answerTimeoutMs: number;
    roundId: string | null;
    correctOptionId: string | null;
    currentTrack: { name: string; artists: string } | null;
    phase: GameState;
    trivia: TriviaState;
    colours: ReturnType<typeof import('./colours.js').createColoursState>;
    mines: { players: string[]; pot: ReturnType<typeof import('./matchPot.js').createMatchPot>; buyInCents?: number } | null;
    spotifyAdvanceError: string;
    lastRoundDeltas: Record<string, number> | null;
    lastRoundOutcomes: Record<string, { answered: boolean; correct: boolean; answerTimeMs?: number }> | null;
}

export interface GameController {
    answerTypes: readonly AnswerCommand['type'][];
    usesBuyIn?: boolean;
    directReplay?: boolean;
    hasPlayer?(username: string): boolean;
    sendSetup(client: ClientRecord, error?: string): void | Promise<void>;
    setup(client: ClientRecord, settings: GameSettings, predicate: ClientPredicate): void | Promise<void>;
    sync(client: ClientRecord): boolean;
    handleAnswer(client: ClientRecord, command: AnswerCommand, receivedAt: number): void;
    canAdvance(): boolean;
    advance(): void | Promise<void>;
    replay(client: ClientRecord, predicate: ClientPredicate): void | Promise<void>;
    onJoin(client: ClientRecord): void;
    onDisconnect(client: ClientRecord): void;
    onRemove(client: ClientRecord): void | Promise<void>;
}

export interface GameModeContext {
    game: RoomState;
    clients: Map<number, ClientRecord>;
    spotify: ReturnType<typeof import('./spotifyController.js').createSpotifyController>;
    trivia: ReturnType<typeof import('./triviaController.js').createTriviaController>;
    colours: ReturnType<typeof import('./coloursController.js').createColoursController>;
    blackjack: GameController;
    baccarat: GameController;
    partyModes: Record<'liars_dice' | 'crash' | 'rps_royale' | 'in_between' | 'memory_royale' | 'colour_rush', GameController>;
    mines: ReturnType<typeof import('./minesController.js').createMinesController>;
    isActiveClient: ClientPredicate;
    isConnectedParticipant: ClientPredicate;
    updateClientState(client: ClientRecord, state: GameState, payload?: Extract<ServerMessage, {state?: GameState}>): boolean;
    sendJson(ws: WebSocket, payload: ServerMessage): boolean;
    sendScoreboardState(client: ClientRecord, state: GameState): void;
    getCurrentSelectionPayload(): Extract<ServerMessage, { type: 'spotify_question' | 'trivia_question' }> | null;
    finalizeCurrentRound(): boolean;
    advanceFromScoreboard(): Promise<boolean>;
    finishGame(eligible: ClientPredicate, sendScoreboard: (client: ClientRecord, state: GameState) => void): void;
    returnRoomToGameSelect(): Promise<void>;
    broadcastPlayers(): void;
    canEnterQuiz(username: string): boolean;
    sendRoundWaitingState(client: ClientRecord, selection: ReturnType<GameModeContext['getCurrentSelectionPayload']>): void;
    submissions: Map<string, { optionId: string; answerTime: number }>;
    restoreSpotifyScoreboard(error: string): void;
}
