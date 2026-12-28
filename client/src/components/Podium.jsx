import React from 'react';
import PlayerCritter from './PlayerCritter';

// First place stands in the middle, with later places alternating outward.
const arrange = (rows) => rows.reduce((line, row, i) => (i % 2 ? [row, ...line] : [...line, row]), []);

const Podium = ({ rows }) => {
  const placed = rows.filter(({ rank, eliminated }) => rank <= 3 && !eliminated);
  if (!placed.length) return null;
  return (
    <div className="podium" aria-hidden="true">
      {arrange(placed).map(({ username, rank }) => (
        <div key={username} className={`podium-place podium-place--${rank}`}>
          <PlayerCritter name={username} />
          <span>{rank}</span>
        </div>
      ))}
    </div>
  );
};

export default Podium;
