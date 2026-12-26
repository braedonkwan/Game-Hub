import React, { useMemo } from 'react';
import './App.css';
import './Arcade.css';
import './Colours.css';
import ConnectionBanner from './components/ConnectionBanner';
import AppHeader from './components/AppHeader';
import GameBackground from './components/GameBackground';
import GameScreenRouter from './components/GameScreenRouter';
import useGameConnection from './hooks/useGameConnection';
import { getGameBackgroundTheme } from './utils/backgroundTheme';
import { GAME_STATES } from './utils/gameState';
import { getScreenData } from './utils/screenData';
import getWebSocketUrl from './utils/websocketUrl';

const App = () => {
  const websocketUrl = getWebSocketUrl();
  const {
    gameState, room,
    gameData,
    isConnected,
    connectionStatus,
    reconnectDelayMs,
    players,
    currentUsername,
    actions,
  } = useGameConnection(websocketUrl);

  const me = players.find(player => player.username.toLowerCase() === currentUsername?.toLowerCase());
  const screenData = useMemo(() => getScreenData(gameData), [gameData]);
  const backgroundTheme = useMemo(
    () => getGameBackgroundTheme(gameData),
    [gameData]
  );

  return (
    <main className={`app-shell theme-${backgroundTheme}`}>
      <GameBackground theme={backgroundTheme} />
      <div className="bg-particles" aria-hidden="true" />
      <AppHeader room={room} players={players}
        activeTurn={gameState === GAME_STATES.SELECT_ANSWER ? gameData?.roundId : null}
        isConnected={isConnected} currentUsername={currentUsername} balanceCents={me?.balanceCents}
        onEnd={room.running && me?.isLeader && isConnected ? actions.endSession : null} />
      <ConnectionBanner
        status={connectionStatus}
        reconnectDelayMs={reconnectDelayMs}
        onReconnect={actions.reconnect}
      />
      <GameScreenRouter
        room={room}
        gameState={gameState}
        gameData={gameData}
        isConnected={isConnected}
        players={players}
        currentUsername={currentUsername}
        screenData={screenData}
        actions={actions}
      />
    </main>
  );
};

export default App;
