import React from 'react';
import { PartyRound } from '../screens/party/PartyRound';
import { PartySetup } from '../screens/party/PartySetup';
import RoomScreen from '../screens/RoomScreen';
import { CardTableSetup, CardTableRound } from '../screens/CardTableScreen';
import { MinesSetup, MinesRound } from '../screens/MinesScreen';
import { ChompRound } from '../screens/chomp/ChompRound';
import { ChompSetup } from '../screens/chomp/ChompSetup';
import { GolfRound } from '../screens/golf/GolfRound';
import { GolfSetup } from '../screens/golf/GolfSetup';
import GameSelectScreen from '../screens/GameSelectScreen';
import NextVote from './NextVote';
import ReadyUp from './ReadyUp';
import Screen from './Screen';
import PlayAgainScreen from '../screens/PlayAgainScreen';
import RoundWaitingScreen from '../screens/RoundWaitingScreen';
import ScoreboardScreen from '../screens/ScoreboardScreen';
import SelectionScreen from '../screens/SelectionScreen';
import SetupScreen from '../screens/SetupScreen';
import TriviaQuestionScreen from '../screens/TriviaQuestionScreen';
import TriviaSetupScreen from '../screens/TriviaSetupScreen';
import UsernameScreen from '../screens/UsernameScreen';
import WaitingScreen from '../screens/WaitingScreen';
import WinnerScreen from '../screens/WinnerScreen';
import ColoursRoundScreen from '../screens/ColoursRoundScreen';
import ColoursScoreboardScreen from '../screens/ColoursScoreboardScreen';
import ColoursSetupScreen from '../screens/ColoursSetupScreen';
import ColoursWinnerScreen from '../screens/ColoursWinnerScreen';
import { GameActionContext } from '../hooks/gameActionContext';
import { GAME_STATES } from '../utils/gameState';
import { findGameId } from '../utils/gameRules';
import { findPlayer } from '../utils/username';

const {
  SET_USERNAME, LOBBY, SESSION_OVER, READY, SELECT_GAME, SETUP,
  SELECT_ANSWER, WAITING, SCOREBOARD, GAME_OVER, PLAY_AGAIN,
} = GAME_STATES;

// Setup screens, chosen by the settings payload the server sent.
const setupScreens = {
  party_setup: ({ gameData, ...props }) => <PartySetup data={gameData} {...props} />,
  blackjack_setup: ({ gameData, ...props }) => <CardTableSetup data={gameData} {...props} />,
  baccarat_setup: ({ gameData, ...props }) => <CardTableSetup data={gameData} {...props} />,
  golf_setup: ({ gameData, ...props }) => <GolfSetup data={gameData} {...props} />,
  chomp_setup: ({ gameData, ...props }) => <ChompSetup data={gameData} {...props} />,
  mines_setup: ({ gameData, actions, ...props }) => (
    <MinesSetup data={gameData} onStart={actions.startGame} onNewGame={actions.newGame} {...props} />
  ),
  colours_setup: ({ gameData, actions, ...props }) => (
    <ColoursSetupScreen config={gameData} onStart={actions.startGame} onNewGame={actions.newGame} {...props} />
  ),
  trivia_setup: ({ gameData, actions, ...props }) => (
    <TriviaSetupScreen config={gameData} onStart={actions.startGame} onNewGame={actions.newGame} {...props} />
  ),
};

// These rounds keep one screen from the first move through to the result.
const cardTable = ({ gameData, ...props }) => <CardTableRound data={gameData} {...props} />;
const roundScreens = {
  party_round: ({ gameData, done, ...props }) => <PartyRound data={gameData} done={done} {...props} />,
  golf_round: ({ gameData, ...props }) => <GolfRound data={gameData} {...props} />,
  chomp_round: ({ gameData, ...props }) => <ChompRound data={gameData} {...props} />,
  blackjack_round: cardTable,
  baccarat_round: cardTable,
  mines_round: ({ gameData, username, canMove, nextVote, actions }) => (
    <MinesRound
      data={gameData}
      username={username}
      canPick={canMove}
      onPick={actions.sendMinesPick}
      onPass={actions.sendMinesPass}
      nextVote={nextVote}
    />
  ),
};

const GameScreen = ({
  gameState,
  room = {},
  gameData,
  isConnected,
  players,
  currentUsername,
  screenData,
  actions,
  actionError,
}) => {
  const {
    listData, playlistError, playlistSetupConfig, usernameError, scoreboardPayload, scoreboardData,
  } = screenData;
  const type = gameData?.type;
  const currentPlayer = findPlayer(players, currentUsername);
  const survival = room.mode === 'survival';

  const voting = {
    players, me: currentPlayer, connected: isConnected, starting: Boolean(room.starting),
  };

  const renderRound = [SELECT_ANSWER, WAITING, GAME_OVER].includes(gameState) && roundScreens[type];
  if (renderRound) {
    return renderRound({
      gameData, actions, username: currentUsername,
      done: gameState === GAME_OVER,
      canMove: isConnected && gameState === SELECT_ANSWER,
      nextVote: gameState === GAME_OVER ? <NextVote {...voting} onVote={actions.voteNext} /> : null,
    });
  }
  if ([SELECT_ANSWER, WAITING].includes(gameState) && type === 'colours_round') {
    return (
      <ColoursRoundScreen
        data={gameData}
        currentUsername={currentUsername}
        onBet={(bets) => actions.sendColoursBet(bets, gameData.roundId)}
        onChooseColour={(colour) => actions.sendColoursChoice(colour, gameData.roundId)}
      />
    );
  }

  switch (gameState) {
    case LOBBY:
    case SESSION_OVER:
      return (
        <RoomScreen
          room={room}
          players={players}
          me={currentPlayer}
          actions={actions}
          connected={isConnected}
          finished={gameState === SESSION_OVER}
          error={actionError}
        />
      );
    case SET_USERNAME:
      return (
        <UsernameScreen
          onSubmit={actions.sendUsername}
          isConnected={isConnected}
          error={usernameError || actionError}
        />
      );
    case READY:
      return (
        <WaitingScreen
          message={room.setupName ? 'Next up: ' + room.setupName : 'Waiting for the next game…'}
          note={room.setupName && 'The leader is choosing the settings. The game starts once everyone is ready.'}
          action={room.setupName && <ReadyUp {...voting} onReady={actions.setReady} />}
          gameId={findGameId(room.setupName)}
          players={players}
          currentUsername={currentUsername}
        />
      );
    case SELECT_GAME:
      return (
        <GameSelectScreen
          survival={survival}
          games={listData}
          onSelect={actions.voteGame}
          players={players}
          currentUsername={currentUsername}
        />
      );
    case SETUP: {
      const renderSetup = setupScreens[type];
      const waiting = currentPlayer?.ready === true;
      const form = renderSetup ? renderSetup({ gameData, actions, players, survival }) : (
        <SetupScreen
          survival={survival}
          players={players}
          onNewGame={actions.newGame}
          playlists={listData}
          config={playlistSetupConfig}
          onStart={actions.startGame}
          error={playlistError}
        />
      );
      // The form stays mounted so its choices survive a change of mind.
      return (
        <>
          <div className="setup-stage" hidden={waiting}>{form}</div>
          {waiting && (
            <Screen contentClassName="vertical fade-in">
              <h1 className="title">Settings saved</h1>
              <ReadyUp {...voting} onReady={actions.setReady} doneLabel="Change settings" />
            </Screen>
          )}
        </>
      );
    }
    case SELECT_ANSWER:
      return type === 'trivia_question' ? (
        <TriviaQuestionScreen
          key={gameData.roundId}
          potCents={gameData.potCents}
          category={gameData.category}
          difficulty={gameData.difficulty}
          question={gameData.question}
          questionType={gameData.questionType}
          options={gameData.options}
          round={gameData.round}
          total={gameData.total}
          startedAt={gameData.roundStartedAt}
          deadlineAt={gameData.answerDeadlineAt}
          serverSentAt={gameData.serverSentAt}
          maxScore={gameData.maxScore}
          error={gameData.error}
          onAnswer={(answer) => actions.sendTriviaAnswer(answer, gameData.roundId)}
        />
      ) : (
        <SelectionScreen key={gameData?.roundId} selections={gameData}
          onGuess={(guess) => Boolean(gameData?.roundId) && actions.sendGuess(guess, gameData.roundId)} />
      );
    case WAITING:
      return type === 'round_waiting' ? (
        <RoundWaitingScreen data={gameData} players={players} currentUsername={currentUsername} />
      ) : (
        <WaitingScreen
          message="Waiting for other players to guess..."
          players={players}
          currentUsername={currentUsername}
        />
      );
    case SCOREBOARD:
      return scoreboardPayload?.gameId === 'colours' ? (
        <ColoursScoreboardScreen
          players={players}
          payload={scoreboardPayload}
          currentUsername={currentUsername}
          onReady={() => actions.sendReady(scoreboardPayload.roundId)}
        />
      ) : (
        <ScoreboardScreen
          players={players}
          gameId={scoreboardPayload?.gameId}
          scoreboard={scoreboardData}
          error={scoreboardPayload?.error}
          round={scoreboardPayload?.round}
          total={scoreboardPayload?.total}
          roundResult={scoreboardPayload?.roundResult}
          currentUsername={currentUsername}
          onReady={() => Boolean(scoreboardPayload?.roundId) && actions.sendReady(scoreboardPayload.roundId)}
        />
      );
    case GAME_OVER:
      return scoreboardPayload?.gameId === 'colours' ? (
        <ColoursWinnerScreen payload={scoreboardPayload} currentUsername={currentUsername} />
      ) : (
        <WinnerScreen scoreboard={scoreboardData} currentUsername={currentUsername} />
      );
    case PLAY_AGAIN:
      return (
        <PlayAgainScreen {...voting} onVote={actions.voteNext} />
      );
    default:
      return null;
  }
};

const GameScreenRouter = ({ actionRejection, ...props }) => {
  const error = actionRejection?.message;
  const inlineError = [SET_USERNAME, LOBBY, SESSION_OVER].includes(props.gameState);
  const waiting = props.gameState === SETUP && findPlayer(props.players, props.currentUsername)?.ready === true;
  return (
    <GameActionContext.Provider value={{ connected: props.isConnected, rejection: actionRejection ?? null, waiting }}>
      {error && !inlineError && <div className="error-text action-rejection" role="alert">{error}</div>}
      <GameScreen {...props} actionError={inlineError ? error : undefined} />
    </GameActionContext.Provider>
  );
};

export default GameScreenRouter;
