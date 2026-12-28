import React, { useState } from 'react';
import { getColoursBetTotals } from '../../../shared/coloursBet.mjs';
import { COLOUR_LABELS } from '../utils/colours';
import { formatCurrency, isPartialStake, parseCurrencyCents } from '../utils/currency';

const ColoursSplitPanel = ({ colours, bets, totalCents, bettorBalance, bankerBalance, onApply, disabled }) => {
  const [selected, setSelected] = useState(() => colours.filter((colour) => parseCurrencyCents(bets[colour]) > 0));
  const [amount, setAmount] = useState(() => totalCents > 0 ? (totalCents / 100).toFixed(2) : '');
  const splitColours = colours.filter((colour) => selected.includes(colour));
  const cents = parseCurrencyCents(amount);
  const canDivide = splitColours.length >= 2 && cents !== null && cents >= splitColours.length;
  const stakes = canDivide ? splitColours.map((_, index) =>
    Math.floor(cents / splitColours.length) + (index < cents % splitColours.length ? 1 : 0)
  ) : [];
  const { bankerLossCents } = getColoursBetTotals(stakes);
  const withinBalance = cents === null || cents <= bettorBalance;
  const covered = bankerLossCents <= bankerBalance;
  const canApply = canDivide && withinBalance && covered && !disabled;

  const toggleColour = (colour) => {
    setSelected((current) => current.includes(colour)
      ? current.filter((item) => item !== colour)
      : [...current, colour]);
  };

  const apply = () => {
    onApply(Object.fromEntries(splitColours.map((colour, index) => [colour, (stakes[index] / 100).toFixed(2)])));
  };

  return (
    <fieldset id="colours-split-panel" className="colours-split-panel" disabled={disabled}>
      <legend>Choose colours to split a new bet</legend>
      <div className="colours-split-options">
        {colours.map((colour) => (
          <button
            key={colour}
            type="button"
            aria-pressed={selected.includes(colour)}
            className={`colour-bet--${colour}`}
            onClick={() => toggleColour(colour)}
          >
            <span className="colour-swatch" aria-hidden="true" />{COLOUR_LABELS[colour]}
          </button>
        ))}
      </div>
      <div className="colours-split-actions">
        <label htmlFor="colours-split-amount">Total to split ($)</label>
        <input
          id="colours-split-amount"
          className="short-input"
          type="text"
          inputMode="decimal"
          value={amount}
          onChange={(event) => {
            if (isPartialStake(event.target.value)) setAmount(event.target.value);
          }}
        />
        <button className="button button-small" type="button" disabled={!canApply} onClick={apply}>Apply split</button>
      </div>
      <div className="split-preview" role="status">
        {canDivide ? splitColours.map((colour, i) => (
          <span className={'colour-bet--' + colour} key={colour}>{COLOUR_LABELS[colour]} {formatCurrency(stakes[i])}</span>
        )) : 'Select at least two colours and enter the total. Applying replaces your current bets.'}
      </div>
      {!withinBalance ? <p className="field-help">The amount exceeds your balance.</p> : null}
      {!covered ? <p className="field-help">Choose more colours or lower the amount so the banker can cover it.</p> : null}
      {cents > 0 && splitColours.length >= 2 && cents < splitColours.length ? (
        <p className="field-help">Allow at least 1¢ for each selected colour.</p>
      ) : null}
    </fieldset>
  );
};

export default ColoursSplitPanel;
