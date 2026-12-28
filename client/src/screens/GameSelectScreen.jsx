import React, { useCallback, useMemo, useState } from 'react';
import OptionCard from '../components/OptionCard';
import PlayerList from '../components/PlayerList';
import Screen from '../components/Screen';
import ControlHint from '../components/ControlHint';
import useSingleSendAction from '../hooks/useSingleSendAction';
import useOptionShortcuts from '../hooks/useOptionShortcuts';
import {
  buildGameOptions,
  findGameOptionByKey,
  getGameAvailabilitySummary,
} from '../utils/gameOptions';
import { findPlayer } from '../utils/username';

const GameSelectScreen = ({ games, survival, voting = false, onSelect, players = [], currentUsername = '' }) => {
  const [selectedGameId, setSelectedGameId] = useState(null);
  const { isLocked: hasSelected, run } = useSingleSendAction(games);
  const gameOptions = useMemo(() => buildGameOptions(games), [games]);
  const availabilitySummary = useMemo(
    () => getGameAvailabilitySummary(games),
    [games]
  );
  const myVote = findPlayer(players, currentUsername)?.vote;
  const votes = players.filter(player => player.isConnected && player.vote);

  const handleSelect = useCallback((gameId) => {
    if (hasSelected) return;
    if (voting) {
      onSelect(myVote === gameId ? undefined : gameId);
      return;
    }
    if (run(onSelect, gameId)) {
      setSelectedGameId(gameId);
    }
  }, [hasSelected, myVote, voting, onSelect, run]);
  const handleShortcutSelect = useCallback(
    (option) => handleSelect(option.id),
    [handleSelect]
  );

  useOptionShortcuts({
    disabled: hasSelected,
    findOptionByKey: findGameOptionByKey,
    items: gameOptions,
    onSelect: handleShortcutSelect,
  });

  return (
    <Screen containerClassName="game-hub-container" contentClassName="vertical game-hub">
      <div className="hub-header">
        <div>
          <div className="screen-kicker">{survival ? 'LAST PLAYER STANDING' : 'EARN IN MINES'}</div>
          <h1 className="title">{voting ? 'Vote for a game' : 'What are we playing?'}</h1>
          {voting ? (
            <div className="vote-hint">The leader makes the final pick. Select again to withdraw your vote.</div>
          ) : <div className="subtitle">Pick a game for the room. Guest votes are suggestions.</div>}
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
          {gameOptions.length > 0 && !voting ? (
            <ControlHint className="hub-shortcut-hint" keyboard={gameOptions.length >= 10 ? 'Press A-' + gameOptions.at(-1).label + ' or use 1-9 and 0 for the first ten games.' : `Press A-D or 1-${Math.max(4, gameOptions.length)} to pick a game.`} touch="Tap a game to get everyone started." />
          ) : null}
          <div className="grid hub-grid">
            {gameOptions.length === 0 ? (
              <div className="hub-empty">No games available yet.</div>
            ) : (
              <>
                {gameOptions.map((game) => {
                  const isSelected = voting ? myVote === game.id : hasSelected && selectedGameId === game.id;
                  const count = votes.filter(player => player.vote === game.id).length;
                  return (
                    <OptionCard
                      key={game.id}
                      gameId={game.id}
                      title={game.name}
                      description={game.description}
                      eyebrow={game.eyebrow}
                      voting={voting}
                      meta={count ? { ...game.meta, votes: count + (count === 1 ? ' vote' : ' votes') + (voting && isSelected ? ' · Yours' : '') } : game.meta}
                      highlights={game.highlights}
                      status={
                        game.available === false ? game.unavailableReason : null
                      }
                      selected={isSelected}
                      onClick={() => handleSelect(game.id)}
                      disabled={hasSelected || game.available === false}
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
