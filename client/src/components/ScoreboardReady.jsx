import React, { useEffect } from 'react';
import useSingleSendAction from '../hooks/useSingleSendAction';

const ScoreboardReady = ({
  players = [], currentUsername = '', scores, onReady, label = 'Ready', startingSong = false,
}) => {
  const { isLocked, reset, run } = useSingleSendAction();
  // A fresh scoreboard also reopens the same round after a failed playback request.
  useEffect(reset, [scores, reset]);

  const me = players.find(player => player.username.toLowerCase() === currentUsername.toLowerCase());
  const watching = me?.scoreboardReady === null;
  const confirmed = me?.scoreboardReady === true;
  const participants = players.filter(player => player.isConnected && typeof player.scoreboardReady === 'boolean');
  const pending = participants.filter(player => !player.scoreboardReady);
  const readyCount = participants.length - pending.length;
  const showProgress = participants.length > 1 || watching || confirmed;
  const allReady = participants.length > 0 && !pending.length;
  let message = '';
  if (allReady) {
    message = startingSong ? 'Starting the next song…' : 'Everyone is ready';
  } else if (pending.length && (confirmed || watching)) {
    message = 'Waiting for ' + pending.map(player => player.username).join(', ');
  } else if (pending.length === 1 && me?.scoreboardReady === false) {
    message = 'Just you left';
  } else if (watching) {
    message = 'Waiting for players to reconnect';
  }

  return (
    <div className="scoreboard-ready">
      {showProgress && (
        <div className="ready-progress" role="status" aria-atomic="true">
          <div className="ready-summary">
            <strong>{readyCount} of {participants.length} ready</strong>
            {message && <span>{message}</span>}
          </div>
          <div className="ready-meter" aria-hidden="true">
            {participants.map((player, index) => (
              <span key={player.id} className={index < readyCount ? 'is-ready' : ''} />
            ))}
          </div>
        </div>
      )}
      {!watching && (
        <input
          type="button"
          value={confirmed ? '✓ Ready' : label}
          onClick={() => run(onReady)}
          disabled={isLocked || confirmed}
          className="button"
        />
      )}
    </div>
  );
};

export default ScoreboardReady;
