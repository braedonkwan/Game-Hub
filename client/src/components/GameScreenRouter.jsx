import React from 'react';
import { PartySetup, PartyRound } from '../screens/PartyScreen';
import RoomScreen from '../screens/RoomScreen';
import { CardTableSetup, CardTableRound } from '../screens/CardTableScreen';
import { MinesSetup, MinesRound } from '../screens/MinesScreen';
import GameSelectScreen from '../screens/GameSelectScreen';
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
import { GAME_STATES } from '../utils/gameState';

const GameScreenRouter = ({
  gameState, room = {},
  gameData,
  isConnected,
  players,
  currentUsername,
  screenData,
  actions,
}) => {
  const {
    listData,
    playlistError,
    playlistSetupConfig,
    isTriviaSetup,
    isTriviaQuestion,
    isColoursSetup,
    isColoursRound,
    usernameError,
    scoreboardPayload,
    scoreboardData,
  } = screenData;

  const currentPlayer = players?.find(player => player.username.toLowerCase() === currentUsername?.toLowerCase());

  const survival = room.mode === 'survival';
  if (gameState === GAME_STATES.LOBBY || gameState === GAME_STATES.SESSION_OVER) {
    return <RoomScreen room={room} players={players} me={currentPlayer} actions={actions}
      connected={isConnected} finished={gameState === GAME_STATES.SESSION_OVER} />;
  }

  if (gameState === GAME_STATES.SETUP && gameData?.type === 'party_setup') {
    return <PartySetup survival={survival} data={gameData} players={players} actions={actions} />;
  }
  if (gameData?.type === 'party_round' &&
      [GAME_STATES.SELECT_ANSWER, GAME_STATES.WAITING, GAME_STATES.GAME_OVER].includes(gameState)) {
    return <PartyRound data={gameData} actions={actions} username={currentUsername}
      done={gameState === GAME_STATES.GAME_OVER} canMove={isConnected && gameState === GAME_STATES.SELECT_ANSWER}
      leader={isConnected && currentPlayer?.isLeader} />;
  }
  if (gameState === GAME_STATES.SETUP && ['blackjack_setup', 'baccarat_setup'].includes(gameData?.type)) {
    return <CardTableSetup survival={survival} data={gameData} players={players} actions={actions} />;
  }
  if (['blackjack_round', 'baccarat_round'].includes(gameData?.type) &&
      [GAME_STATES.SELECT_ANSWER, GAME_STATES.WAITING, GAME_STATES.GAME_OVER].includes(gameState)) {
    return <CardTableRound data={gameData} actions={actions} username={currentUsername}
      canMove={isConnected && gameState === GAME_STATES.SELECT_ANSWER}
      leader={isConnected && currentPlayer?.isLeader} />;
  }
  if (gameState === GAME_STATES.SETUP && gameData?.type === 'mines_setup') {
    return <MinesSetup survival={survival} onNewGame={actions.newGame} data={gameData} players={players} onStart={actions.startGame} />;
  }
  if ([GAME_STATES.SELECT_ANSWER, GAME_STATES.WAITING, GAME_STATES.GAME_OVER].includes(gameState) &&
      gameData?.type === 'mines_round') {
    const isLeader = currentPlayer?.isLeader;
    return <MinesRound data={gameData} username={currentUsername} onPick={actions.sendMinesPick} onPass={actions.sendMinesPass}
      canPick={isConnected && gameState === GAME_STATES.SELECT_ANSWER}
      replayActions={isLeader && isConnected ? {
        onPlayAgain: actions.playAgain, onSetupGame: actions.setupGame, onNewGame: actions.newGame,
      } : null} />;
  }

  switch (gameState) {
    case GAME_STATES.SET_USERNAME:
      return (
        <UsernameScreen
          onSubmit={actions.sendUsername}
          isConnected={isConnected}
          error={usernameError}
        />
      );
    case GAME_STATES.READY:
      if (gameData?.type === 'game_list') {
        return <GameSelectScreen voting survival={survival} games={listData} players={players}
          currentUsername={currentUsername} onSelect={actions.voteGame} />;
      }
      return (
        <WaitingScreen
          message={room.setupName ? 'The leader is setting up ' + room.setupName + '.' : 'Waiting for the game leader…'}
          players={players}
          currentUsername={currentUsername}
        />
      );
    case GAME_STATES.SELECT_GAME:
      return (
        <GameSelectScreen
          survival={survival}
          games={listData}
          onSelect={actions.selectGame}
          players={players}
          currentUsername={currentUsername}
        />
      );
    case GAME_STATES.SETUP:
      return isColoursSetup ? (
        <ColoursSetupScreen survival={survival}
          config={gameData}
          onStart={actions.startGame}
          onNewGame={actions.newGame}
          players={players}
        />
      ) : isTriviaSetup ? (
        <TriviaSetupScreen survival={survival} players={players} onNewGame={actions.newGame} config={gameData} onStart={actions.startGame} />
      ) : (
        <SetupScreen survival={survival}
          players={players} onNewGame={actions.newGame}
          playlists={listData}
          config={playlistSetupConfig}
          onStart={actions.startGame}
          error={playlistError}
        />
      );
    case GAME_STATES.SELECT_ANSWER:
      return isColoursRound ? (
        <ColoursRoundScreen
          data={gameData}
            currentUsername={currentUsername}
          onBet={actions.sendColoursBet}
          onChooseColour={actions.sendColoursChoice}
        />
      ) : isTriviaQuestion ? (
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
          onAnswer={actions.sendTriviaAnswer}
        />
      ) : (
        <SelectionScreen key={gameData?.roundId} selections={gameData} onGuess={actions.sendGuess} />
      );
    case GAME_STATES.WAITING:
      return isColoursRound ? (
        <ColoursRoundScreen
          data={gameData}
            currentUsername={currentUsername}
          onBet={actions.sendColoursBet}
          onChooseColour={actions.sendColoursChoice}
        />
      ) : gameData?.type === 'round_waiting' ? (
        <RoundWaitingScreen data={gameData} players={players} currentUsername={currentUsername} />
      ) : (
        <WaitingScreen
          message="Waiting for other players to guess..."
          players={players}
          currentUsername={currentUsername}
        />
      );
    case GAME_STATES.SCOREBOARD:
      return scoreboardPayload?.gameId === 'colours' ? (
        <ColoursScoreboardScreen
          players={players}
          payload={scoreboardPayload}
          currentUsername={currentUsername}
          onReady={actions.sendReady}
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
          onReady={actions.sendReady}
        />
      );
    case GAME_STATES.GAME_OVER:
      return scoreboardPayload?.gameId === 'colours' ? (
        <ColoursWinnerScreen
          payload={scoreboardPayload}
          currentUsername={currentUsername}
        />
      ) : (
        <WinnerScreen
          scoreboard={scoreboardData}
          currentUsername={currentUsername}
        />
      );
    case GAME_STATES.PLAY_AGAIN:
      return (
        <PlayAgainScreen
          onPlayAgain={actions.playAgain}
          onSetupGame={actions.setupGame}
          onNewGame={actions.newGame}
        />
      );
    default:
      return null;
  }
};

export default GameScreenRouter;
