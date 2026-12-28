import React from 'react';
import ColourChips from './ColourChips';
import { buildColoursScoreRows } from '../utils/colours';
import { formatCurrency } from '../utils/currency';

const ColoursWatchPanel = ({ data, currentUsername, message }) => {
  const choosing = data?.phase === 'banker_choice';
  const actionName = choosing ? data?.banker?.username : data?.bettor?.username;
  const title = actionName
    ? `${actionName} is ${choosing ? 'choosing a colour' : 'betting now'}`
    : 'Waiting for the table';
  const rows = buildColoursScoreRows(data?.players, currentUsername);

  return (
    <div className="colours-watch-card">
      <ol className="colours-turn-steps" aria-label="Bet progress">
        <li aria-current={choosing ? undefined : 'step'}>{choosing ? (data.submittedCount ? 'Bet locked' : 'Bet closed') : 'Place bet'}</li>
        <li aria-current={choosing ? 'step' : undefined}>Choose colour</li>
        <li>Reveal</li>
      </ol>
      <div aria-live="polite" className="colours-watch-action">
        <ColourChips />
        <h2>{title}</h2>
        {message ? <p>{message}</p> : null}
      </div>
      {rows.length ? (
        <div className="colours-watch-balances">
          <h2>Table balances</h2>
          <ul>
            {rows.map((row) => (
              <li key={row.username}>
                <span>
                  <strong>{row.username}</strong>
                  {row.isCurrentPlayer ? <small>You</small> : null}
                  {row.isBanker ? <small>Banker</small> : null}
                  {row.eliminated ? <small>Eliminated</small> : null}
                </span>
                <strong>{formatCurrency(row.balanceCents)}</strong>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
};

export default ColoursWatchPanel;
