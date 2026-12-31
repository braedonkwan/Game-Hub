import React, { useState } from 'react';
import { formatCurrency, isPartialStake, parseCurrencyCents } from '../utils/currency';

export function useBuyIn(players = [], survival = false) {
  const [value, setValue] = useState(survival ? '' : '0');
  const active = players.filter(player => player.username && player.isConnected && (!survival || player.balanceCents > 0));
  const limit = active.length < 2 ? 0 : Math.min(...active.map(p => p.balanceCents ?? 0));
  const cents = parseCurrencyCents(value);
  return { survival, value, setValue, cents, limit, count: active.length, valid: cents !== null && cents <= limit && (!survival || cents > 0) };
}

export default function BuyIn({ bet, mines = false, golf = false }) {
  return (
    <div className="match-buy-in">
      <label htmlFor="match-buy-in">Buy-in per player ($)</label>
      <input id="match-buy-in" type="text" inputMode="decimal" className="short-input"
        value={bet.value} onFocus={event => event.target.select()} aria-invalid={!bet.valid}
        aria-describedby="buy-in-hint" onChange={event => {
          if (isPartialStake(event.target.value)) bet.setValue(event.target.value);
        }} />
      <strong>{bet.count} players · Pot {formatCurrency(bet.count * bet.cents)}</strong>
      <small id="buy-in-hint">
        {bet.survival && !bet.limit ? 'Waiting for two players with money.' :
          !bet.valid ? (bet.survival ? 'Enter $0.01 to ' : 'Enter $0 to ') + formatCurrency(bet.limit) + '.' :
          bet.limit === 0 ? 'Play free or earn money in Mines. Paid matches need two players and everyone must have funds.' :
          'Up to ' + formatCurrency(bet.limit) + (mines ? ' each. Last survivor takes the pot.' : golf ? ' each. Fewest strokes takes the pot. Ties split it.' : ' each. Highest score takes the pot. Ties split it.')}
      </small>
    </div>
  );
}
