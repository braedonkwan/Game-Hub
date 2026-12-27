import React, { useEffect, useRef, useState } from 'react';
import { formatCurrency } from '../utils/colours';
import './SessionStandings.css';

const games = { memory_royale: 'Memory Royale', colour_rush: 'Colour Rush', liars_dice: "Liar's Dice", crash: 'Crash', rps_royale: 'Rock Paper Scissors Royale',
  in_between: 'In Between', baccarat: 'Baccarat', blackjack: 'Blackjack', mines: 'Mines', colours: 'Colours', trivia: 'Trivia', spotify: 'Guess the Song' };
const key = name => name?.toLowerCase();
const total = row => row.balanceCents + row.committedCents;

function Net({ cents }) {
  return <span className="standings-net" data-sign={Math.sign(cents)}>{formatCurrency(cents, { signed: true })}</span>;
}

export default function SessionStandings({ room, players = [], username }) {
  const rows = room.standings || room.table || [];
  const roster = new Map(players.map(player => [key(player.username), player]));
  const [expanded, setExpanded] = useState('');
  const held = rows.reduce((sum, p) => sum + p.committedCents, 0);
  const available = rows.reduce((sum, p) => sum + p.balanceCents, 0);
  const observers = players.filter(p => p.username && p.isConnected && !rows.some(r => key(r.username) === key(p.username)));
  let rank = 0;

  return (
    <section className="standings" aria-label="Session standings">
      <div className="standings-totals">
        <div>At the table<strong>{formatCurrency(available + held)}</strong></div>
        {held > 0 ? <div>In the pot<strong>{formatCurrency(held)}</strong></div>
          : room.mode === 'survival' ? <div>Still in<strong>{rows.filter(row => total(row) > 0).length} / {rows.length}</strong></div>
          : <div>Players<strong>{rows.length}</strong></div>}
      </div>
      <div className="standing-columns" aria-hidden="true">
        <span>Player</span><span>Net</span><span>{held ? 'Available' : 'Balance'}</span><span />
      </div>
      <ol>
        {rows.map((row, i) => {
          const id = key(row.username);
          const player = roster.get(id);
          const mine = id === key(username);
          const open = expanded === id;
          const out = room.mode === 'survival' && total(row) === 0;
          if (!i || total(row) !== total(rows[i - 1])) rank = i + 1;
          const tags = [mine && 'You', room.running && player?.isLeader && 'Leader',
            room.running && !player?.isConnected ? 'Offline' : out ? 'Out' :
              room.running && player?.spectating ? 'Watching' : ''].filter(Boolean);
          return (
            <li key={id} className={mine ? 'standing-self' : ''}>
              <button type="button" className="standing-columns" aria-expanded={open}
                onClick={() => setExpanded(open ? '' : id)}>
                <span className="standing-name">
                  <span className="standing-rank">{rank}</span>
                  <span>{row.username}{tags.length > 0 && <small>{tags.join(' · ')}</small>}</span>
                </span>
                <Net cents={total(row) - row.openingCents} />
                <b>{formatCurrency(row.balanceCents)}</b>
                <span className="standing-toggle" aria-hidden="true">{open ? '−' : '+'}</span>
              </button>
              {open && <dl className="standing-details">
                <div><dt>Started with</dt><dd>{formatCurrency(row.openingCents)}</dd></div>
                {Object.entries(games).map(([game, name]) => (
                  <div key={game}><dt>{name}</dt><dd><Net cents={row.byGame[game] ?? 0} /></dd></div>
                ))}
                {row.committedCents > 0 && <div><dt>In the pot</dt><dd>{formatCurrency(row.committedCents)}</dd></div>}
              </dl>}
            </li>
          );
        })}
      </ol>
      {room.running && observers.length > 0 && <p>Watching · {observers.map(p => p.username).join(', ')}</p>}
      <p>{held ? 'Rank and net include your buy-in until the pot is paid. Available funds exclude it.' :
        'Select a player to see gains and losses by game.'}</p>
    </section>
  );
}

export function StandingsButton({ room, players, username, balanceCents, activeTurn }) {
  const dialog = useRef(null);
  const [open, setOpen] = useState(false);
  // Return focus to play when a timed decision begins.
  useEffect(() => {
    if (activeTurn && dialog.current?.open) dialog.current.close();
  }, [activeTurn]);

  return (
    <>
      <button className="standings-button" type="button" aria-haspopup="dialog"
        onClick={() => { setOpen(true); dialog.current.showModal(); }}>
        <svg viewBox="0 0 20 20" width="18" height="18" fill="currentColor" aria-hidden="true">
          <rect x="1" y="8" width="5" height="10" rx="1" />
          <rect x="7.5" y="2" width="5" height="16" rx="1" />
          <rect x="14" y="11" width="5" height="7" rx="1" />
        </svg>
        <span>Standings<strong className="header-wallet">{formatCurrency(balanceCents)}</strong></span>
      </button>
      <dialog ref={dialog} className="standings-dialog" aria-labelledby="standings-title"
        onClose={() => setOpen(false)} onClick={event => {
          if (event.target === dialog.current) dialog.current.close();
        }}>
        <div>
          <header>
            <div>
              <div className="screen-kicker">{room.mode === 'earn' ? 'Earn in Mines' : 'Last Player Standing'}</div>
              <h2 id="standings-title">Live standings</h2>
            </div>
            <button type="button" aria-label="Close standings" onClick={() => dialog.current.close()}>×</button>
          </header>
          {open && <SessionStandings room={room} players={players} username={username} />}
        </div>
      </dialog>
    </>
  );
}
