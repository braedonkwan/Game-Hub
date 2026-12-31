import React from 'react';
import RoomProgress from './RoomProgress';

/** A ready button that can be taken back until the last player is in. */
export default function ReadyUp({ players, me, onReady, connected = true, disabled = false, starting = false,
  label = 'Ready', doneLabel = '✓ Ready · Tap to undo' }) {
  const ready = me?.ready === true;
  return (
    <div className="ready-up">
      <RoomProgress players={players} starting={starting} />
      {me?.ready !== null && (
        <button type="button" className="button" aria-pressed={ready} disabled={!connected || starting || (disabled && !ready)}
          onClick={() => onReady(!ready)}>{ready ? doneLabel : label}</button>
      )}
    </div>
  );
}
