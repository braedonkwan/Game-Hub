import React from 'react';
import './RoomProgress.css';

const listNames = (names) => (names.length > 3
  ? names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' others' : names.join(', '));

/** Shows how many players the room has heard from and who it is waiting for. */
export default function RoomProgress({ players = [], done = 'ready', starting = false }) {
  const counted = players.filter(player => typeof player.ready === 'boolean');
  if (counted.length < 2 && !starting) return null;
  const pending = counted.filter(player => !player.ready).map(player => player.username);
  return (
    <div className="room-progress" role="status">
      <strong>{starting ? 'Starting…' : counted.length - pending.length + ' of ' + counted.length + ' ' + done}</strong>
      {!starting && pending.length > 0 && <span>Waiting for {listNames(pending)}</span>}
    </div>
  );
}
