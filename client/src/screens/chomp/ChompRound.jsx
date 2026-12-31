import React, { useEffect, useMemo, useState } from 'react';
import Screen from '../../components/Screen';
import useServerClock from '../../hooks/useServerClock';
import { formatCurrency } from '../../utils/currency';
import { isSameUsername } from '../../utils/username';
import { MAZES } from '../../../../shared/chompMazes.mjs';
import { createMotion } from './chompMotion';
import { SEAT_COLOURS } from './chompPainter';
import ChompStage from './ChompStage';
import useSteering, { readHeading } from './useSteering';
import './Chomp.css';

const SCORE_REFRESH_MS = 200;
const PAD_DEAD_ZONE = 12;
const ARROWS = [['Up', '▲'], ['Right', '▶'], ['Down', '▼'], ['Left', '◀']];

const Chomper = ({ colour }) => (
  <svg className="chomp-icon" viewBox="-12 -12 24 24" aria-hidden="true">
    <path d="M8.2-7.4A11 11 0 1 0 8.2 7.4L-1 0Z" fill={colour} /><circle cx="1" cy="-5.5" r="1.7" fill="#0a0624" />
  </svg>
);

const plural = (count, one) => count + ' ' + one + (count === 1 ? '' : 's');
/** What a player got up to over the match. */
export const describeTally = ({ ghosts, steals, caught }) => [
  ghosts && plural(ghosts, 'ghost'), steals && plural(steals, 'rival'), 'caught ' + plural(caught, 'time'),
].filter(Boolean).join(' · ');

function Scores({ players, username, live, final, showGained }) {
  const rows = players.map((player, seat) => ({ ...player, seat, ...live?.[seat] })).sort((a, b) => b.score - a.score);
  return <ol className="chomp-scores" aria-label="Scores">{rows.map((p) => (
    <li key={p.username} className={(p.winner ? 'featured' : '') + (p.away ? ' chomp-away' : '')}
      data-you={isSameUsername(p.username, username)}>
      <Chomper colour={SEAT_COLOURS[p.seat]} />
      <b>{p.username}{isSameUsername(p.username, username) && ' (you)'}{final && <small>{describeTally(p.tally)}</small>}</b>
      {final ? p.payoutCents > 0 && <span>Paid {formatCurrency(p.payoutCents)}</span>
        : showGained ? <span>{(p.gained < 0 ? '−' : '+') + Math.abs(p.gained)}</span>
          : p.away ? <span>Reconnecting</span> : p.power > 0 && <span className="chomp-powered">Powered up</span>}
      <strong>{p.score.toLocaleString('en')}</strong>
    </li>
  ))}</ol>;
}

/** A thumb can slide around the pad without lifting. */
function Pad({ disabled, steer }) {
  const point = (event) => {
    if (event.type === 'pointermove' && !event.buttons) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const heading = readHeading(event.clientX - left - width / 2, event.clientY - top - height / 2, PAD_DEAD_ZONE);
    if (heading !== null) steer(heading);
  };
  return <div className="chomp-pad" onPointerDown={point} onPointerMove={point}>
    {ARROWS.map(([name, arrow], heading) => (
      <button key={name} type="button" aria-label={name} disabled={disabled} onClick={() => steer(heading)}>{arrow}</button>
    ))}
  </div>;
}

export function ChompRound({ data, actions, username, canMove, nextVote, done }) {
  const { roundId, phase, players, serverSentAt, deadlineAt } = data;
  const selfIndex = players.findIndex((player) => isSameUsername(player.username, username));
  // Each round gets a fresh maze. Later snapshots of the same round only correct it.
  const motion = useMemo(() => createMotion(MAZES[data.maze], selfIndex, data.view), [roundId, selfIndex]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { motion.sync(data.view, true); }, [motion, data]);
  const steer = useSteering({
    enabled: canMove && phase !== 'result', motion, send: (heading) => actions.chompSteer(heading, roundId),
  });

  const [live, setLive] = useState(null);
  const playing = phase === 'play' && !done;
  useEffect(() => {
    if (!playing) return undefined;
    const refresh = () => setLive(motion.view());
    refresh();
    const timer = window.setInterval(refresh, SCORE_REFRESH_MS);
    return () => {
      window.clearInterval(timer);
      setLive(null);
    };
  }, [playing, motion]);
  // The setup screen is taller than a phone, so bring the maze into view.
  useEffect(() => { window.scrollTo(0, 0); }, []);

  const { now, receivedAt } = useServerClock({ serverSentAt, deadlineAt, snapshotId: roundId + phase, enabled: !done });
  const seconds = Math.max(0, Math.ceil((deadlineAt - serverSentAt - (now - receivedAt)) / 1000));
  const self = live?.players[selfIndex];
  const frenzy = playing && live?.frenzy;
  const winners = players.filter((player) => player.winner);

  if (done) return <Screen contentClassName="vertical fade-in chomp-round chomp-over">
    <h2>{winners.map((p) => p.username).join(', ')}{winners.length === 1 ? ' wins!' : ' tied'}</h2>
    <Scores players={players} username={username} final />
    {nextVote}
  </Screen>;

  return <Screen contentClassName="fade-in chomp-round">
    <div className="chomp-hud">
      {frenzy ? <b className="chomp-frenzy" role="status">Double pellets!</b>
        : <span><strong>{MAZES[data.maze].name}</strong> Round {data.round}/{data.rounds} · Pot {formatCurrency(data.potCents)}</span>}
      <b className={playing && seconds <= 10 ? 'chomp-clock chomp-clock--low' : 'chomp-clock'} aria-label="Seconds left">
        {phase === 'play' ? seconds : '–'}</b>
    </div>
    <ChompStage data={data} motion={motion} selfIndex={selfIndex} steer={steer}>
      {phase === 'ready' && <span className="chomp-count" key={seconds}>{seconds > 3 ? 'Ready?' : seconds || 'Go!'}</span>}
      {phase === 'result' && <span className="chomp-note" role="status"><b>Round over</b>Next maze in {seconds}s</span>}
      {playing && self?.out > 0 && <span className="chomp-note" role="status"><b>Caught!</b>Back in {Math.ceil(self.out / 1000)}</span>}
      {selfIndex < 0 && phase !== 'result' && <span className="chomp-status" role="status">Spectating</span>}
    </ChompStage>
    {selfIndex >= 0 && <Pad disabled={!canMove} steer={steer} />}
    <Scores players={players} username={username} live={live?.players} showGained={phase === 'result'} />
  </Screen>;
}
