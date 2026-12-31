import React, { useCallback, useMemo } from 'react';
import GameCard from '../components/GameCard';
import PlayerList from '../components/PlayerList';
import RoomProgress from '../components/RoomProgress';
import Screen from '../components/Screen';
import ControlHint from '../components/ControlHint';
import useOptionShortcuts from '../hooks/useOptionShortcuts';
import {
  buildGameOptions,
  findGameOptionByKey,
  getGameAvailabilitySummary,
} from '../utils/gameOptions';
import { findPlayer } from '../utils/username';

const GameSelectScreen = ({ games, survival, onSelect, players = [], currentUsername = '' }) => {
  const gameOptions = useMemo(() => buildGameOptions(games), [games]);
  const availabilitySummary = useMemo(
    () => getGameAvailabilitySummary(games),
    [games]
  );
  const me = findPlayer(players, currentUsername);
  const myVote = me?.vote;
  // Players who are out of money watch the vote.
  const watching = me?.ready === null;
  const votes = players.filter(player => player.isConnected && player.vote);

  const handleSelect = useCallback((gameId) => {
    if (!watching) onSelect(myVote === gameId ? undefined : gameId);
  }, [myVote, watching, onSelect]);
  const handleShortcutSelect = useCallback(
    (option) => handleSelect(option.id),
    [handleSelect]
  );

  useOptionShortcuts({
    disabled: watching,
    findOptionByKey: findGameOptionByKey,
    items: gameOptions,
    onSelect: handleShortcutSelect,
  });

  return (
    <Screen containerClassName="game-hub-container" contentClassName="vertical game-hub">
      <div className="hub-header">
        <div>
          <div className="screen-kicker">{survival ? 'LAST PLAYER STANDING' : 'EARN IN MINES'}</div>
          <h1 className="title">{watching ? 'The table is voting' : 'Vote for a game'}</h1>
          <div className="vote-hint">Once everyone has voted, one vote is drawn at random. Two votes for a game double its chance.</div>
          <RoomProgress players={players} done="voted" />
        </div>
        {availabilitySummary ? (
          <div className="hub-summary">{availabilitySummary}</div>
        ) : null}
      </div>
      <div className="hub-body">
        <div className="hub-side">
          <PlayerList
            players={players}
            currentUsername={currentUsername}
            className="hub-card"
          />
        </div>
        <div className="hub-main">
          {gameOptions.length > 0 && !watching ? (
            <ControlHint className="hub-shortcut-hint" keyboard={gameOptions.length >= 10 ? 'Press A-' + gameOptions.at(-1).label + ' or use 1-9 and 0 for the first ten games.' : `Press A-D or 1-${Math.max(4, gameOptions.length)} to vote.`} touch="Tap a game to vote. Tap it again to take your vote back." />
          ) : null}
          <div className="grid hub-grid">
            {gameOptions.length === 0 ? (
              <div className="hub-empty">No games available yet.</div>
            ) : (
              <>
                {gameOptions.map((game) => {
                  const isSelected = myVote === game.id;
                  const count = votes.filter(player => player.vote === game.id).length;
                  return (
                    <GameCard
                      key={game.id}
                      game={game}
                      votes={count ? count + (count === 1 ? ' vote' : ' votes') + (isSelected ? ' · Yours' : '') : ''}
                      selected={isSelected}
                      onClick={() => handleSelect(game.id)}
                      disabled={watching || game.available === false}
                    />
                  );
                })}
              </>
            )}
          </div>
        </div>
      </div>
    </Screen>
  );
};

export default GameSelectScreen;
