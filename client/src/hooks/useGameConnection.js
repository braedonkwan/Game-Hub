// @ts-check
import { useCallback, useMemo, useRef, useState } from 'react';
import { GAME_STATES } from '../utils/gameState.js';
import { deriveStateFromPayload } from '../utils/connection.js';
import {
  buildModeMessage, buildEntryMessage, START_SESSION, END_SESSION, OPEN_LOBBY,
  NEW_GAME_MESSAGE,
  PLAY_AGAIN_MESSAGE,
  buildReadyMessage,
  SETUP_GAME_MESSAGE,
  buildVoteMessage, buildGameSelectMessage,
  buildGuessMessage,
  buildPartyMove, buildDiceBid, buildBaccaratMove, buildBlackjackMove, buildMinesPickMessage, buildMinesPassMessage,
  buildStartGameMessage,
  buildTriviaAnswerMessage,
  buildColoursBetMessage,
  buildColoursChoiceMessage,
  buildUsernameMessage,
} from '../utils/clientMessages.js';
import {
  clearStoredSession,
  loadStoredSession,
  saveStoredSession,
} from '../utils/session.js';
import useReconnectingSocket from './useReconnectingSocket.js';

/** @typedef {import('../../../shared/types.js').ClientMessage} ClientMessage */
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
  const [players, setPlayers] = useState(/** @type {Extract<import('../../../shared/types.js').ServerMessage, {type: 'player_list'}>['players']} */ ([]));
  const [room, setRoom] = useState(/** @type {NonNullable<Room>} */ ({ mode: null, running: false }));
  const [currentUsername, setCurrentUsername] = useState(
    initialSessionRef.current?.username || ''
  );
  const lastUsernameRef = useRef(initialSessionRef.current?.username || '');
  const roundIdRef = useRef('');
  const resumeTokenRef = useRef(initialSessionRef.current?.resumeToken || '');

  const handleMessage = useCallback(/** @param {import('../../../shared/types.js').ServerMessage} message */ (message) => {
    if (message.type === 'state') {
      const state = message.state;
      setGameState(state);
      if (statesWithoutGameData.has(state)) setGameData(null);
      return;
    }

    if (message.type === 'protocol_error') {
      setGameData((current) => current ? {
        ...current, error: message.message,
        // A rejected lobby action is a new snapshot, even if its catalog did
        // not change. This releases the pending selection on every rejection.
        ...('games' in current ? { games: [...current.games] } : {}),
      } : current);
      return;
    }
    if ('roundId' in message) roundIdRef.current = message.roundId;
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
      lastUsernameRef.current = '';
      resumeTokenRef.current = '';
      setCurrentUsername('');
      clearStoredSession();
      setGameData(message);
      setGameState(GAME_STATES.SET_USERNAME);
      return;
    }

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
        previousUsername.toLowerCase() !== username.toLowerCase()
      ) {
        resumeTokenRef.current = '';
        setCurrentUsername('');
        clearStoredSession();
      }
      lastUsernameRef.current = username;
      setGameData(null);
      return send(
        buildUsernameMessage({ username, resumeToken: resumeTokenRef.current })
      );
    },
    [send]
  );

  const startGame = useCallback(
    /** @param {import('../../../shared/types.js').GameSettings} setup */
    (setup) => send(buildStartGameMessage(setup)),
    [send]
  );
  const selectGame = useCallback(
    /** @param {Extract<ClientMessage, {type: 'select_game'}>['gameId']} gameId */
    (gameId) => send(buildGameSelectMessage(gameId)),
    [send]
  );
  const sendReady = useCallback(() => send(buildReadyMessage(roundIdRef.current)), [send]);
  const playAgain = useCallback(() => send(PLAY_AGAIN_MESSAGE), [send]);
  const setupGame = useCallback(() => send(SETUP_GAME_MESSAGE), [send]);
  const newGame = useCallback(() => send(NEW_GAME_MESSAGE), [send]);

  const sendGuess = useCallback(
    /** @param {{id: string}} selection */
    (selection) => send(buildGuessMessage(selection, roundIdRef.current)),
    [send]
  );
  const sendMinesPick = useCallback(
    /** @param {number} index @param {string} roundId */
    (index, roundId) => send(buildMinesPickMessage(index, roundId)),
    [send]
  );
  const sendTriviaAnswer = useCallback(
    /** @param {string} answer */
    (answer) => send(buildTriviaAnswerMessage(answer, roundIdRef.current)),
    [send]
  );
  const sendColoursBet = useCallback(
    /** @param {Partial<Record<import('../../../shared/types.js').Colour, string | number>>} bets */
    (bets) => send(buildColoursBetMessage(bets, roundIdRef.current)),
    [send]
  );
  const sendColoursChoice = useCallback(
    /** @param {import('../../../shared/types.js').Colour} colour */
    (colour) => send(buildColoursChoiceMessage(colour, roundIdRef.current)),
    [send]
  );

  const actions = useMemo(
    () => ({
      /** @param {Extract<ClientMessage, {type: 'vote_game'}>['gameId']} gameId */
      voteGame: gameId => send(buildVoteMessage(gameId)),
      /** @param {Extract<ClientMessage, {type: 'choose_mode'}>['mode']} mode */
      chooseMode: mode => send(buildModeMessage(mode)),
      /** @param {number} cents */
      setEntry: cents => send(buildEntryMessage(cents)),
      /** @param {'hit' | 'stand'} move @param {string} roundId */
      blackjackMove: (move, roundId) => send(buildBlackjackMove(move, roundId)),
      /** @param {'draw' | 'stand'} move @param {string} roundId */
      baccaratMove: (move, roundId) => send(buildBaccaratMove(move, roundId)),
      /** @param {Extract<ClientMessage, {type: 'party_move'}>['move']} move @param {string} roundId */
      partyMove: (move, roundId) => send(buildPartyMove(move, roundId)),
      /** @param {number} quantity @param {number} face @param {string} roundId */
      diceBid: (quantity, face, roundId) => send(buildDiceBid(quantity, face, roundId)),
      /** @param {string} roundId */
      sendMinesPass: roundId => send(buildMinesPassMessage(roundId)),
      startSession: () => send(START_SESSION),
      endSession: () => send(END_SESSION),
      openLobby: () => send(OPEN_LOBBY),
      sendUsername,
      startGame,
      selectGame,
      sendGuess,
      sendMinesPick,
      sendTriviaAnswer,
      sendColoursBet,
      sendColoursChoice,
      sendReady,
      playAgain,
      setupGame,
      newGame,
      reconnect,
    }),
    [
      send,
      newGame,
      playAgain,
      reconnect,
      selectGame,
      sendGuess,
      sendMinesPick,
      sendReady,
      sendTriviaAnswer,
      sendColoursBet,
      sendColoursChoice,
      sendUsername,
      setupGame,
      startGame,
    ]
  );

  return {
    gameState,
    room,
    gameData,
    isConnected,
    connectionStatus,
    reconnectDelayMs,
    players,
    currentUsername,
    actions,
  };
};

export default useGameConnection;
