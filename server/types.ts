import type WebSocket from 'ws';
import type { ClientMessage, GameSettings, GameState, ServerMessage } from '../shared/types.js';

export type { GameId, PartyGameId } from '../shared/games.mjs';
import type { GameId, PartyGameId } from '../shared/games.mjs';
import type { ServerLimits } from './transport/wsLimits.js';
export type AnswerCommand = Extract<ClientMessage, { type: 'answer' | 'colours_bet' | 'colours_choice' | 'mines_pick' | 'mines_pass' | 'blackjack_move' | 'baccarat_move' | 'party_move' | 'dice_bid' | 'golf_putt' | 'chomp_steer' }>;
export interface ClientRecord {
    id: number;
    ws: WebSocket;
    state: GameState;
    username: string;
    resumeToken: string;
    gameleader: boolean;
    disconnectedAt: number | null;
    reconnectCleanup: ReturnType<typeof setTimeout> | null;
    /** What this player has chosen while the room decides its next step. */
    ballot: Ballot;
    /** The last round whose scoreboard this player has confirmed. */
    readyRoundId?: string | null;
}
export interface Ballot {
    game?: GameId;
    next?: Extract<ClientMessage, { type: 'vote_next' }>['choice'];
    ready?: boolean;
    /** The leader's settings, held until everyone is ready. */
    settings?: GameSettings;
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
export type MatchPot = NonNullable<ReturnType<typeof import('./room/matchPot.js').createMatchPot>>;
export interface MinesBoard {
    players: string[];
    out: string[];
    round: number;
    winnings: Map<string, number>;
    passes: Set<string>;
    mine?: number;
    hit?: { username: string; tile: number } | null;
    [detail: string]: unknown;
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
    colours: ReturnType<typeof import('./games/colours/colours.js').createColoursState>;
    mines: MinesBoard | null;
    pot: MatchPot | null;
    buyInCents: number;
    spotifyAdvanceError: string;
    lastRoundDeltas: Record<string, number> | null;
    lastRoundOutcomes: Record<string, { answered: boolean; correct: boolean; answerTimeMs?: number }> | null;
}

type StatePayload = Extract<ServerMessage, { state?: GameState }>;
type SendScoreboard = (client: ClientRecord, state: GameState) => void;

/** The parts of a game that every game must supply. */
interface GameRules {
    /** Commands accepted while the game is being played. */
    answerTypes: readonly AnswerCommand['type'][];
    /** Whether this username is still playing, rather than watching. */
    hasPlayer(username: string): boolean;
    /** Whether this client took part in the match, even if since knocked out. */
    isEntrant(client: ClientRecord): boolean;
    sendSetup(client: ClientRecord, error?: string): unknown;
    /** Validates the leader's settings and starts the first round. */
    setup(client: ClientRecord, settings: GameSettings, entering: ClientPredicate): unknown;
    /** Shows a joining client the current screen. Returns false when there is nothing to show. */
    sync(client: ClientRecord): boolean;
    handleAnswer(client: ClientRecord, command: AnswerCommand, receivedAt: number): unknown;
    replay(client: ClientRecord, returning: ClientPredicate): unknown;
}
/** Optional behaviour. createGameController supplies a default for each one. */
interface GameHooks {
    /** Collects a match buy-in through the shared setup form. */
    usesBuyIn: boolean;
    /** Takes votes for what comes next on the results screen itself, without a delay. */
    directReplay: boolean;
    /** Roster status for players whose moves must stay private. */
    concealedStatus: string;
    /** Whether everyone needed has confirmed the scoreboard. */
    canAdvance(): boolean;
    advance(): unknown;
    /** Abandons a next round that is still loading. */
    cancelAdvance(): void;
    /** Milliseconds to keep a disconnected client beyond the reconnect window. */
    delayRemoval(client: ClientRecord): number;
    onSessionStart(): void;
    onJoin(client: ClientRecord): void;
    onDisconnect(client: ClientRecord): void;
    onRemove(client: ClientRecord): unknown;
}
export type GameController = GameRules & GameHooks;
export type GameControllerDefinition = GameRules & Partial<GameHooks>;

export type RoomWallet = ReturnType<typeof import('./room/roomWallet.js').createRoomWallet>;
export type RoomSession = ReturnType<typeof import('./room/roomSession.js').createRoomSession>;
export type RoomJobs = ReturnType<typeof import('./room/roomJobs.js').createRoomJobs>;
export type SaveSession = NonNullable<Parameters<typeof import('./room/roomSession.js').createRoomSession>[1]>;
export interface Timings {
    answerTimeoutMs?: number;
    blackjackTurnMs?: number;
    baccaratTurnMs?: number;
    gameOverDisplayMs?: number;
    heartbeatMs?: number;
    playbackTimeoutMs?: number;
    reconnectGraceMs?: number;
    spotifyRefreshMs?: number;
    [name: string]: number | undefined;
}
export type Transport = Pick<ReturnType<typeof import('./transport/wsTransport.js').createWsTransport>, 'sendJson' | 'updateClientState'>;

export interface RoomTimers {
    schedule(task: () => unknown, delay: number): ReturnType<typeof setTimeout> | null;
    cancel(timer: ReturnType<typeof setTimeout>): void;
    setRound(task: () => unknown, delay: number): void;
    clearRound(): void;
    close(): void;
}
export interface RoomRoster {
    broadcast(): void;
}
export interface Leadership {
    current(): ClientRecord | null | undefined;
    ensure(): Promise<void>;
}
export interface Ballots {
    /** Whether the room waits for this player before moving on. */
    counts: ClientPredicate;
    /** true once this player is in, false while the room waits for them, null if it does not, undefined outside a vote. */
    status(client: ClientRecord): boolean | null | undefined;
    /** Records a choice and moves the room on if it was the last one needed. */
    cast(client: ClientRecord, choice: Ballot): Promise<void>;
    /** Moves on if nobody is left to wait for. */
    settle(): Promise<unknown>;
    clear(): void;
}
export interface GameFlow {
    sendGameList(client: ClientRecord): void;
    isGameAvailable(gameId: GameId): boolean;
    refreshGameList(): void;
    showRoomState(phase: GameState): void;
    resetRoom(): void;
    finishSession(summary: string, winner?: string): void;
    /** Saves the balances. On failure it ends the session and returns false. */
    settleGame(gameId: GameId): boolean;
    checkSessionWinner(summary: string): void;
    matchPlayers(predicate: ClientPredicate): string[];
    /** Collects buy-ins into game.pot, or returns null when somebody cannot pay. */
    openPot(names: string[]): MatchPot | null;
    returnToGameSelect(): Promise<void>;
    selectGame(gameId: GameId): Promise<void>;
    setupAgain(client: ClientRecord): Promise<void>;
    resetToSetupWithError(error: string): Promise<void>;
    startGame(client: ClientRecord, settings: GameSettings): Promise<void>;
    replay(client: ClientRecord): Promise<void>;
    confirmReady(client: ClientRecord): Promise<void>;
    advanceFromScoreboard(): Promise<void>;
    finishGame(eligible: ClientPredicate, sendScoreboard: SendScoreboard): void;
}
export interface Membership {
    connect(id: number, ws: WebSocket): void;
    join(client: ClientRecord, request: Extract<ClientMessage, { type: 'set_username' }>): Promise<void>;
    disconnect(id: number): Promise<void>;
    close(): void;
}

export interface RoomOptions {
    /** Runs a task in the room's serial queue. */
    enqueue(task: () => unknown): Promise<unknown>;
    transport: Transport;
    limits: ServerLimits;
    timings: Timings;
    wallet: RoomWallet;
    saveSession?: SaveSession;
    music: MusicProvider;
    triviaApi: any;
}
export interface Room extends Pick<RoomOptions, 'limits' | 'timings' | 'wallet' | 'music'>, Transport {
    clients: Map<number, ClientRecord>;
    game: RoomState;
    session: RoomSession;
    jobs: RoomJobs;
    timers: RoomTimers;
    roster: RoomRoster;
    leadership: Leadership;
    ballots: Ballots;
    flow: GameFlow;
    modes: Record<GameId, GameController>;
    members: Membership;
    isActiveClient(client: ClientRecord | null | undefined): boolean;
    /** Connected and past the username screen. */
    isJoined: ClientPredicate;
    /** Connected and taking part in the current match. */
    isParticipant: ClientPredicate;
    /** The controller for the active game. */
    mode(): GameController | undefined;
    broadcast(predicate: ClientPredicate, send: (client: ClientRecord) => void): void;
    reject(client: ClientRecord, message: string): void;
    handleCommand(client: ClientRecord, message: ClientMessage, receivedAt: number): Promise<void>;
}

/** What the room lends to each game. */
export interface GameContext extends Pick<Room, 'game' | 'clients' | 'wallet' | 'session' | 'jobs' | 'timings'
    | 'isActiveClient' | 'isParticipant' | 'broadcast' | 'updateClientState' | 'reject'>,
    Pick<GameFlow, 'matchPlayers' | 'openPot' | 'settleGame' | 'checkSessionWinner' | 'resetToSetupWithError'
    | 'returnToGameSelect' | 'advanceFromScoreboard' | 'finishGame'> {
    broadcastPlayers(): void;
    setRoundTimeout: RoomTimers['setRound'];
    clearRoundTimeout: RoomTimers['clearRound'];
}
export interface QuizMatch {
    /** Adds the scoring, waiting and scoreboard behaviour that quiz games share. */
    createController(definition: Omit<GameControllerDefinition, 'answerTypes' | 'hasPlayer' | 'isEntrant' | 'sync' | 'handleAnswer'>): GameController;
    startRound(predicate: ClientPredicate, payload: any, options?: { resetScores?: boolean }): void | Promise<void>;
    /** After the last round, shows the final results and returns true. */
    finishIfOver(): boolean;
    /** Returns everyone to the scoreboard after the next round failed to load. */
    reopenScoreboard(error: string): void;
}
