import React, { useState } from 'react';
import SessionStandings from '../components/SessionStandings';
import PlayerCritter from '../components/PlayerCritter';
import Screen from '../components/Screen';
import { formatCurrency, isPartialStake, parseCurrencyCents } from '../utils/currency';
import { copyRoomUrl, getRoomUrl } from '../utils/shareRoom';
import './Room.css';

const modes = [
  { id: 'survival', name: 'Last Player Standing', info: 'Bring your own starting balance. The last player with money wins. In Mines, the survivor takes the pot.' },
  { id: 'earn', name: 'Earn in Mines', info: 'Everyone starts at $0. Earn $5 per safe pick and bank it when you survive a board.' },
];

function EntryForm({ me, onSave, connected }) {
  const [amount, setAmount] = useState('');
  const cents = parseCurrencyCents(amount);
  const saved = me?.entryCents;
  return (
    <form className="room-entry" onSubmit={event => {
      event.preventDefault();
      if (cents > 0 && connected && onSave(cents)) setAmount('');
    }}>
      <label htmlFor="entry-amount">Your starting balance ($)</label>
      <input id="entry-amount" type="text" inputMode="decimal" className="short-input"
        placeholder={saved ? (saved / 100).toFixed(2) : '0.00'} value={amount}
        onChange={event => { if (isPartialStake(event.target.value)) setAmount(event.target.value); }} />
      <button className="button button-small" disabled={!connected || !cents || saved === cents}>
        {saved ? 'Update amount' : 'Confirm amount'}
      </button>
    </form>
  );
}

export default function RoomScreen({ room, players, me, actions, connected, finished, error }) {
  const [share, setShare] = useState('Copy invite link');
  const leader = me?.isLeader;
  const active = players.filter(p => p.username && p.isConnected);
  const survival = room.mode === 'survival';
  const waiting = active.filter(p => !p.entryCents).length;
  const hint = !room.mode ? 'Waiting for the leader to choose a mode.' :
    survival && active.length < 2 ? 'Waiting for a second player.' :
    survival && waiting ? 'Waiting for ' + waiting + (waiting === 1 ? ' amount.' : ' amounts.') : '';
  const total = active.reduce((sum, p) => sum + (p.entryCents || 0), 0);
  return (
    <Screen contentClassName="vertical room-screen fade-in">
      <div className="screen-kicker">{finished ? 'FINAL BALANCES' : 'GAME HUB · LOBBY'}</div>
      <h1 className="title">{finished ? (room.winner ? room.winner + ' wins!' : 'Session ended') : 'Waiting room'}</h1>
      {finished ? <p>{room.summary}</p> : <>
        <div className="room-invite">
          <span>{leader ? 'Start when everyone is here.' : 'The leader starts the session.'}</span>
          <button type="button" onClick={async () => {
            const url = getRoomUrl();
            if (await copyRoomUrl(url)) setShare('Link copied');
            else window.prompt('Copy this link to invite players', url);
          }}>{share}</button>
        </div>
        <div className="room-modes" role="group" aria-label="Session mode">
          {modes.map(mode => (
            <button key={mode.id} type="button" data-mode={mode.id} aria-pressed={room.mode === mode.id}
              disabled={!leader || !connected} onClick={() => actions.chooseMode(mode.id)}>
              <strong>{mode.name}</strong>
              <span>{mode.info}</span>
            </button>
          ))}
        </div>
        {survival && <EntryForm me={me} onSave={actions.setEntry} connected={connected} />}
      </>}
      {finished ? <SessionStandings room={room} username={me?.username} /> : (
      <section className="room-roster">
        <h2>{active.length + (active.length === 1 ? ' player' : ' players')}
          {survival && <span>{formatCurrency(total)} at the table</span>}
        </h2>
        <ol>
          {active.map(p => (
            <li key={p.username}>
              <PlayerCritter name={p.username} />
              <span>{p.username}
                {p.username === me?.username && ' (you)'}{p.isLeader && <small>Leader</small>}
              </span>
              <b>{survival
                ? (p.entryCents ? formatCurrency(p.entryCents) : 'Entering…') : 'Joined'}</b>
            </li>
          ))}
        </ol>
      </section>)}
      {error && <div role="alert">{error}</div>}
      {!finished && <div role="status">{leader && !room.mode ? 'Choose a mode to begin.' : hint ||
        (leader ? 'Ready to start.' : 'Waiting for the leader to start.')}</div>}
      {leader && <button className="button" disabled={!connected || (!finished && Boolean(hint))}
        onClick={finished ? actions.openLobby : actions.startSession}>
        {finished ? 'Back to lobby' : 'Start session'}
      </button>}
      {finished && !leader && <p>Waiting for the leader to reopen the lobby.</p>}
    </Screen>
  );
}
