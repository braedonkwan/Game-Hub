import type { ServerMessage } from '../../shared/types.js';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline' | 'error';
export interface SavedSession { username: string; resumeToken: string }
export interface SocketCallbacks {
    onMessage?: (message: ServerMessage) => void;
    onOpen?: (socket: WebSocket) => void;
}
export type GameData = Exclude<ServerMessage, { type: 'state' | 'session' | 'player_list' | 'protocol_error' | 'chomp_frame' }>;
