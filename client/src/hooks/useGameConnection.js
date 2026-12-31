// @ts-check
import { useCallback, useMemo, useRef, useState } from 'react';
import { GAME_STATES } from '../utils/gameState.js';
import { deriveStateFromPayload } from '../utils/connection.js';
import { buildUsernameMessage } from '../../../shared/clientMessages.mjs';
import { isSameUsername } from '../utils/username.js';
import {
  clearStoredSession,
  loadStoredSession,
  saveStoredSession,
} from '../utils/session.js';
import { publishFrame } from '../utils/liveFrames.js';
import { createGameActions } from './gameActions.js';
import useReconnectingSocket from './useReconnectingSocket.js';

/** @typedef {Extract<import('../../../shared/types.js').ServerMessage, {type: 'player_list'}>['room']} Room */

/** @type {Set<import('../../../shared/types.js').GameState>} */
const statesWithoutGameData = new Set([GAME_STATES.SET_USERNAME, GAME_STATES.READY, GAME_STATES.LOBBY, GAME_STATES.SESSION_OVER]);

/** @param {string} url */
const useGameConnection = (url) => {
  const initialSessionRef = useRef(/** @type {import('../types.js').SavedSession | null | undefined} */ (undefined));
  if (initialSessionRef.current === undefined) {
    initialSessionRef.current = loadStoredSession();
  }

  const [gameState, setGameState] = useState(/** @type {import('../../../shared/types.js').GameState} */ (GAME_STATES.SET_USERNAME));
  const [gameData, setGameData] = useState(/** @type {import('../types.js').GameData | null} */ (null));
  const [actionRejection, setActionRejection] = useState(/** @type {Extract<import('../../../shared/types.js').ServerMessage, {type: 'protocol_error'}> | null} */ (null));
  const [players, setPlayers] = useState(/** @type {Extract<import('../../../shared/types.js').ServerMessage, {type: 'player_list'}>['players']} */ ([]));
  const [room, setRoom] = useState(/** @type {NonNullable<Room>} */ ({ mode: null, running: false }));
  const [currentUsername, setCurrentUsername] = useState(
    initialSessionRef.current?.username || ''
  );
  const lastUsernameRef = useRef(initialSessionRef.current?.username || '');
  const resumeTokenRef = useRef(initialSessionRef.current?.resumeToken || '');

  const handleMessage = useCallback(/** @param {import('../../../shared/types.js').ServerMessage} message */ (message) => {
    if (message.type === 'state') {
      setActionRejection(null);
      const state = message.state;
      setGameState(state);
      if (statesWithoutGameData.has(state)) setGameData(null);
      return;
    }

    // Frames arrive too fast for React. The screen showing them listens directly.
    if (message.type === 'chomp_frame') {
      publishFrame(message);
      return;
    }
    if (message.type === 'protocol_error') {
      setActionRejection(message);
      return;
    }
    if (message.type === 'session') {
      lastUsernameRef.current = message.username;
      resumeTokenRef.current = message.resumeToken;
      setCurrentUsername(message.username);
      saveStoredSession(message);
      return;
    }
    if (message.type === 'player_list') {
      setPlayers(message.players);
      if (message.room) setRoom(message.room);
      return;
    }
    if (message.type === 'username_error') {
      setActionRejection(null);
      lastUsernameRef.current = '';
      resumeTokenRef.current = '';
      setCurrentUsername('');
      clearStoredSession();
      setGameData(message);
      setGameState(GAME_STATES.SET_USERNAME);
      return;
    }

    setActionRejection(null);
    setGameData(message);
    const state = message.state ?? deriveStateFromPayload(message);
    if (state !== null) setGameState(state);
  }, []);

  const handleOpen = useCallback(/** @param {WebSocket} socket */ (socket) => {
    if (lastUsernameRef.current) {
      socket.send(
        buildUsernameMessage({
          username: lastUsernameRef.current,
          resumeToken: resumeTokenRef.current,
        })
      );
    }
  }, []);

  const {
    connectionStatus,
    isConnected,
    reconnect,
    reconnectDelayMs,
    send,
  } = useReconnectingSocket(url, {
    onMessage: handleMessage,
    onOpen: handleOpen,
  });

  const sendUsername = useCallback(
    /** @param {string} username */
    (username) => {
      const previousUsername = lastUsernameRef.current;
      if (
        previousUsername &&
        !isSameUsername(previousUsername, username)
      ) {
        resumeTokenRef.current = '';
        setCurrentUsername('');
        clearStoredSession();
      }
      lastUsernameRef.current = username;
      setGameData(null);
      setActionRejection(null);
      return send(
        buildUsernameMessage({ username, resumeToken: resumeTokenRef.current })
      );
    },
    [send]
  );

  const actions = useMemo(() => ({
    ...createGameActions((message) => {
      const sent = send(message);
      if (sent) setActionRejection(null);
      return sent;
    }),
    sendUsername,
    reconnect,
  }), [send, sendUsername, reconnect]);

  return {
    gameState,
    room,
    gameData,
    actionRejection,
    isConnected,
    connectionStatus,
    reconnectDelayMs,
    players,
    currentUsername,
    actions,
  };
};

export default useGameConnection;
