import React from 'react';

const ColourChips = () => (
  <div className="chip-fan" aria-hidden="true">
    {[-1, 0, 1].map((offset) => (
      <span key={offset} className={'colour-swatch colour-bet--' + ['red', 'yellow', 'blue'][offset + 1]} style={{ '--offset': offset }} />
    ))}
  </div>
);

export default ColourChips;
