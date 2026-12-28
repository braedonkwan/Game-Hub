import React from 'react';
import GamePoster from './GamePoster';

const STATS = ['players', 'time'];

const followPointer = (event) => {
  if (event.pointerType !== 'mouse') return;
  const card = event.currentTarget;
  const { left, top, width, height } = card.getBoundingClientRect();
  card.style.setProperty('--tilt-x', ((event.clientX - left) / width - 0.5).toFixed(3));
  card.style.setProperty('--tilt-y', ((event.clientY - top) / height - 0.5).toFixed(3));
};

const levelOut = ({ currentTarget }) => {
  currentTarget.style.removeProperty('--tilt-x');
  currentTarget.style.removeProperty('--tilt-y');
};

const GameCard = ({ game, votes = '', selected = false, disabled = false, onClick }) => {
  const unavailable = game.available === false;
  return (
    <button
      type="button"
      className={`game-card selection-box--${game.id}`}
      onClick={onClick}
      onPointerMove={followPointer}
      onPointerLeave={levelOut}
      disabled={disabled}
      aria-pressed={selected}
    >
      <GamePoster game={game.id}>
        <span className="game-card-tag">{game.eyebrow}</span>
        {votes ? <span className="game-card-votes" data-stat="votes">{votes}</span> : null}
      </GamePoster>
      <span className="game-card-plate">
        <strong>{game.name}</strong>
        {game.description ? <span className="game-card-description">{game.description}</span> : null}
        {unavailable ? <span className="game-card-status">{game.unavailableReason}</span> : (
          <span className="game-card-stats">
            {STATS.filter(key => game.meta?.[key]).map(key => (
              <span key={key} data-stat={key}>{game.meta[key]}{key === 'players' ? ' players' : ''}</span>
            ))}
          </span>
        )}
      </span>
    </button>
  );
};

export default GameCard;
