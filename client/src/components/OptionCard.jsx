import React from 'react';
import GameArtwork from './GameArtwork';

const OptionCard = ({
  title,
  description,
  eyebrow,
  meta,
  highlights,
  status,
  selected = false,
  submitted = false,
  disabled = false,
  onClick,
  gameId,
  voting,
}) => (
  <button
    type="button"
    className={`selection-box${selected ? ' selection-box--selected' : ''}${
      submitted ? ' selection-box--submitted' : ''
    }${gameId ? ` selection-box--game selection-box--${gameId}` : ''}`}
    onClick={onClick}
    disabled={disabled}
    aria-pressed={selected || submitted}
  >
    {gameId ? <GameArtwork game={gameId} /> : null}
    {eyebrow ? <span className="selection-eyebrow">{eyebrow}</span> : null}
    <span className="selection">
      <strong>{title}</strong>
    </span>
    {description ? (
      <span className="selection selection-description">{description}</span>
    ) : null}
    {meta ? (
      <span className="selection-meta">
        {Object.entries(meta).map(([key, value]) => (
          <span key={key} className="selection-pill" data-stat={key}>
            {value}{key === 'players' ? ' players' : ''}
          </span>
        ))}
      </span>
    ) : null}
    {Array.isArray(highlights) && highlights.length ? (
      <span className="selection-highlights">
        {highlights.slice(0, 2).join(' | ')}
      </span>
    ) : null}
    {status ? <span className="selection-status">{status}</span> : null}
    {gameId ? <span className="game-card-action" aria-hidden="true">{status ? 'Currently unavailable' : voting ? (selected ? 'Withdraw vote' : 'Vote') : 'Let’s play'}<span>{status ? '–' : '↗'}</span></span> : null}
  </button>
);

export default OptionCard;
