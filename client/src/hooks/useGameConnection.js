import { useCallback, useMemo, useRef, useState } from 'react';
import {
  GAME_STATES,
  isPlayerListPayload,
  isSessionPayload,
  isUsernameErrorPayload,
  parseStateMessage,
} from '../utils/gameState';
import { deriveStateFromPayload } from '../utils/connection';
import {
  buildModeMessage, buildEntryMessage, START_SESSION, END_SESSION, OPEN_LOBBY,
  NEW_GAME_MESSAGE,
  PLAY_AGAIN_MESSAGE,
  buildReadyMessage,
  SETUP_GAME_MESSAGE,
  buildVoteMessage, buildGameSelectMessage,
  buildGuessMessage,
  buildMinesPickMessage,
  buildStartGameMessage,
  buildTriviaAnswerMessage,
  buildColoursBetMessage,
  buildColoursChoiceMessage,
  buildUsernameMessage,
} from '../utils/clientMessages';
import {
  clearStoredSession,
  loadStoredSession,
  saveStoredSession,
} from '../utils/session';
import useReconnectingSocket from './useReconnectingSocket';

const useGameConnection = (url) => {
  const initialSessionRef = useRef(undefined);
  if (initialSessionRef.current === undefined) {
    initialSessionRef.current = loadStoredSession();
  }

  const [gameState, setGameState] = useState(GAME_STATES.SET_USERNAME);
  const [gameData, setGameData] = useState(null);
  const [room, setRoom] = useState({});
  const [players, setPlayers] = useState([]);
  const [currentUsername, setCurrentUsername] = useState(
    initialSessionRef.current?.username || ''
  );
  const lastUsernameRef = useRef(initialSessionRef.current?.username || '');
  const roundIdRef = useRef('');
  const resumeTokenRef = useRef(initialSessionRef.current?.resumeToken || '');

  const handleMessage = useCallback((message) => {
    if (message.type === 'state') {
      const state = parseStateMessage(message);
      if (state === null) return;
      setGameState(state);
      if ([GAME_STATES.SET_USERNAME, GAME_STATES.READY, GAME_STATES.LOBBY, GAME_STATES.SESSION_OVER].includes(state)) setGameData(null);
      return;
    }

    if (message.type === 'protocol_error') {
      setGameData((current) => current ? {
        ...current, error: message.message,
        // A rejected lobby action is a new snapshot, even if its catalog did
        // not change. This releases the pending selection on every rejection.
        ...(Array.isArray(current.games) ? { games: [...current.games] } : {}),
      } : current);
      return;
    }
    if (message.roundId) roundIdRef.current = message.roundId;
    if (isSessionPayload(message)) {
      lastUsernameRef.current = message.username;
      resumeTokenRef.current = message.resumeToken;
      setCurrentUsername(message.username);
      saveStoredSession(message);
      return;
    }
    if (isPlayerListPayload(message)) {
      setPlayers(message.players);
      if (message.room) setRoom(message.room);
      return;
    }
    if (isUsernameErrorPayload(message)) {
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

  const handleOpen = useCallback((socket) => {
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
    (setup) => send(buildStartGameMessage(setup)),
    [send]
  );
  const selectGame = useCallback(
    (gameId) => send(buildGameSelectMessage(gameId)),
    [send]
  );
  const sendReady = useCallback(() => send(buildReadyMessage(roundIdRef.current)), [send]);
  const playAgain = useCallback(() => send(PLAY_AGAIN_MESSAGE), [send]);
  const setupGame = useCallback(() => send(SETUP_GAME_MESSAGE), [send]);
  const newGame = useCallback(() => send(NEW_GAME_MESSAGE), [send]);

  const submitAnswer = useCallback(
    (message) => {
      const sent = send(message);
      return sent;
    },
    [send]
  );
  const sendGuess = useCallback(
    (selection) => submitAnswer(buildGuessMessage(selection, roundIdRef.current)),
    [submitAnswer]
  );
  const sendMinesPick = useCallback(
    (index, roundId) => send(buildMinesPickMessage(index, roundId)),
    [send]
  );
  const sendTriviaAnswer = useCallback(
    (answer) => submitAnswer(buildTriviaAnswerMessage(answer, roundIdRef.current)),
    [submitAnswer]
  );
  const sendColoursBet = useCallback(
    (bets) => send(buildColoursBetMessage(bets, roundIdRef.current)),
    [send]
  );
  const sendColoursChoice = useCallback(
    (colour) => send(buildColoursChoiceMessage(colour, roundIdRef.current)),
    [send]
  );

  const actions = useMemo(
    () => ({
      voteGame: gameId => send(buildVoteMessage(gameId)),
      chooseMode: mode => send(buildModeMessage(mode)),
      setEntry: cents => send(buildEntryMessage(cents)),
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
