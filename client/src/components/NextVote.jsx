import React from 'react';
import RoomProgress from './RoomProgress';

const CHOICES = [['again', 'Play again'], ['settings', 'Change settings'], ['games', 'Pick another game']];

/** After a game, everyone votes on what comes next. The most popular choice wins. */
export default function NextVote({ players = [], me, onVote, connected = true, starting = false }) {
  const canVote = typeof me?.ready === 'boolean';
  const locked = !connected || !canVote || starting;
  const voters = players.filter(player => typeof player.ready === 'boolean').length;
  return (
    <div className="next-vote">
      <div className="next-vote-title">{canVote ? 'What next?' : 'The players are voting on what comes next'}</div>
      <div className="next-vote-choices" role="group" aria-label="Vote for what comes next">
        {CHOICES.map(([choice, label]) => {
          const votes = players.filter(player => player.nextVote === choice).length;
          return (
            <button key={choice} type="button" className="button" aria-pressed={me?.nextVote === choice} disabled={locked}
              onClick={() => onVote(choice)}>
              {label}
              {votes > 0 && <small>{votes} {votes === 1 ? 'vote' : 'votes'}</small>}
            </button>
          );
        })}
      </div>
      <RoomProgress players={players} done="voted" starting={starting} />
      {voters > 1 && !starting && <small>Most votes wins. Ties are drawn at random.</small>}
    </div>
  );
}
