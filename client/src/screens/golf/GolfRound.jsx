import React, { useEffect, useMemo, useRef, useState } from 'react';
import PlayerCritter from '../../components/PlayerCritter';
import Screen from '../../components/Screen';
import useServerClock from '../../hooks/useServerClock';
import useSingleSendAction from '../../hooks/useSingleSendAction';
import { formatCurrency } from '../../utils/currency';
import { isSameUsername } from '../../utils/username';
import { COURSES, MAX_PUTTS } from '../../../../shared/golfCourses.mjs';
import { describeHole, describePlayer, describeTotal, rankPlayers } from './golfScore';
import GolfView from './GolfView';
import HoldButton from './HoldButton';
import './Golf.css';

const TURN_PER_PIXEL = 0.0055;
const NUDGE = Math.PI / 180;
const DEFAULT_POWER = 0.5;
/** A tap is half a degree. Holding the button speeds up to two. */
const nudge = (repeats) => (NUDGE / 2) * (1 + Math.min(3, repeats / 6));

const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
const clampPower = (power) => Math.min(1, Math.max(0.03, Math.round(power * 100) / 100));

/** Points the first putt down the fairway and later putts at the cup. */
const faceCup = (player, course) => (player.putts
  ? Math.atan2(course.cup[0] - player.x, course.cup[1] - player.y) : 0);

/** Golf cards circle a birdie and box a bogey, so colour is not the only clue. */
function Card({ card, pars }) {
  return <ol className="golf-card" aria-label="Strokes on each hole">{card.map((strokes, hole) => {
    const over = strokes - pars[hole];
    return <li key={hole} className={over < 0 ? 'under' : over > 0 ? 'over' : ''}
      aria-label={`Hole ${hole + 1}: ${strokes}, ${describeHole(strokes, pars[hole])}`}>{strokes}</li>;
  })}</ol>;
}

function Scorecard({ data, username, done }) {
  const ranked = done || data.phase === 'result';
  return <ul className="golf-scores">{(ranked ? rankPlayers(data.players) : data.players).map(p => (
    <li key={p.username} className={p.winner ? 'featured' : ''}>
      <PlayerCritter name={p.username} />
      <b>{p.username}{isSameUsername(p.username, username) && ' (you)'}</b>
      <span>{!ranked ? describePlayer(p, data) : p.payoutCents > 0 && 'Paid ' + formatCurrency(p.payoutCents)}</span>
      {p.card.length > 0 && <em aria-label={describeTotal(p, data.pars) + ' against par'}>{describeTotal(p, data.pars)}</em>}
      <strong aria-label={p.total + ' strokes in total'}>{p.total}</strong>
      {ranked && <Card card={p.card} pars={data.pars} />}
    </li>
  ))}</ul>;
}

export function GolfRound({ data, actions, username, canMove, nextVote, done }) {
  const { roundId, phase, players, serverSentAt, deadlineAt } = data;
  const course = COURSES[data.course];
  const self = players.find(p => isSameUsername(p.username, username));
  const { now, receivedAt } = useServerClock({ serverSentAt, deadlineAt, snapshotId: roundId, enabled: !done });
  const seconds = Math.max(0, Math.ceil((deadlineAt - serverSentAt - (now - receivedAt)) / 1000));
  const { isLocked: sending, run } = useSingleSendAction(data);
  const [aimed, setAimed] = useState({ roundId: null, angle: 0, power: DEFAULT_POWER });
  const [overview, setOverview] = useState(false);
  const drag = useRef(null);
  // The setup screen is taller than a phone, so bring the course into view.
  useEffect(() => { window.scrollTo(0, 0); }, []);

  const aiming = canMove && !sending && phase === 'aim' && self && !self.finished && !self.locked;
  // Each putt starts from a fresh direction and keeps the last power.
  const angle = !self || aimed.roundId === roundId ? aimed.angle : faceCup(self, course);
  const aim = useMemo(() => (aiming ? { angle, power: aimed.power } : null), [aiming, angle, aimed.power]);
  const turn = (by) => aiming && setAimed(value => ({
    ...value, roundId, angle: wrap((value.roundId === roundId ? value.angle : angle) + by),
  }));
  const setPower = (power) => aiming && setAimed(value => ({ ...value, roundId, angle, power: clampPower(power) }));
  const putt = () => run(() => actions.golfPutt(angle, aimed.power, roundId));

  const startDrag = (event) => {
    if (!aiming) return;
    drag.current = event.clientX;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const moveDrag = (event) => {
    if (drag.current === null) return;
    turn((event.clientX - drag.current) * TURN_PER_PIXEL);
    drag.current = event.clientX;
  };
  const endDrag = () => { drag.current = null; };
  const handleKey = (event) => {
    const step = event.shiftKey ? NUDGE / 4 : NUDGE * 2;
    const act = {
      ArrowLeft: () => turn(-step), ArrowRight: () => turn(step),
      Enter: () => putt(),
      ArrowUp: () => setPower(aimed.power + 0.02), ArrowDown: () => setPower(aimed.power - 0.02),
    }[event.key];
    // Enter on the Map button should only press that button.
    if (!act || !aiming || (event.key === 'Enter' && event.target !== event.currentTarget)) return;
    event.preventDefault();
    act();
  };

  const winners = players.filter(p => p.winner);
  const waiting = players.filter(p => !p.finished && !p.locked).length;
  const status = done ? '' : phase === 'roll' ? 'Balls away!'
    : phase === 'result' ? 'Next hole in ' + seconds + 's'
      : !self ? 'Spectating' : self.finished ? describeHole(self.card.at(-1), course.par) + ' Waiting for the table'
        : self.locked ? 'Locked in · ' + waiting + ' to go' : '';

  return <Screen contentClassName="vertical fade-in golf-round">
    {done && winners.length > 0 && <h2>{winners.map(p => p.username).join(', ')}{winners.length === 1 ? ' wins!' : ' tied'}</h2>}
    <div className="golf-stage" data-aiming={Boolean(aiming)} tabIndex={aiming ? 0 : -1} role="group"
      aria-label="Course view. Left and right arrows aim. Up and down arrows set power. Enter putts."
      onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onKeyDown={handleKey}>
      <GolfView data={data} receivedAt={receivedAt} username={username} aim={aim} overview={overview || done} />
      <div className="golf-hud">
        <div>
          <strong>{course.name}</strong>
          <span>Hole {data.hole}/{data.holes} · Par {course.par}</span>
          <span>Pot {formatCurrency(data.potCents)}</span>
          {phase === 'aim' && !done && (!self?.putts || overview) && <>
            <span className="golf-route">Safe way: par {course.par}</span>
            <span className="golf-route golf-route--shortcut">Shortcut: {course.routes.dare}</span>
          </>}
        </div>
        {phase === 'aim' && !done && <b className={seconds <= 5 ? 'golf-clock golf-clock--low' : 'golf-clock'}>{seconds}</b>}
      </div>
      {!done && self?.finished && phase !== 'roll' && <b key={data.hole} className="golf-callout" aria-hidden="true">
        {describeHole(self.card.at(-1), course.par)}</b>}
      {status && <span className="golf-status" role="status">{status}</span>}
      {!done && <button className="button button-small golf-map" aria-pressed={overview}
        onPointerDown={event => event.stopPropagation()} onClick={() => setOverview(value => !value)}>
        {overview ? 'Ball view' : 'Map'}</button>}
    </div>
    {data.error && <div role="alert">{data.error}</div>}
    {!done && self && <div className="golf-controls">
      <HoldButton className="button button-small golf-left" aria-label="Aim left" disabled={!aiming} onPress={(repeats) => turn(-nudge(repeats))}>◀</HoldButton>
      <label className="golf-power" style={{ '--power': aimed.power }}>
        <span>Power <b>{Math.round(aimed.power * 100)}%</b> · Putt {Math.min(MAX_PUTTS, self.putts + 1)}/{MAX_PUTTS}</span>
        <input type="range" min="3" max="100" value={Math.round(aimed.power * 100)} disabled={!aiming}
          onChange={event => setPower(Number(event.target.value) / 100)} />
      </label>
      <HoldButton className="button button-small" aria-label="Aim right" disabled={!aiming} onPress={(repeats) => turn(nudge(repeats))}>▶</HoldButton>
      <button className="button golf-putt" disabled={!aiming} onClick={putt}>Putt</button>
    </div>}
    <Scorecard data={data} username={username} done={done} />
    {done && nextVote}
  </Screen>;
}
