import React, { useEffect, useRef, useState } from 'react';
import { crashRisk, exitTime, MAX_FLIGHT_MS } from '../../../../shared/crash.mjs';
import './Crash.css';

/** The flat flight path, for browsers without 3D graphics. */
function FlightPath({ elapsed, crashed }) {
  const progress = Math.max(0, Math.min(1, elapsed / MAX_FLIGHT_MS));
  const x = 10 + progress * 280;
  const y = 92 - 80 * progress ** 2;
  const curve = 'M10 92 Q' + (x + 10) / 2 + ' 92 ' + x + ' ' + y;
  return <svg className="crash-path" viewBox="0 0 300 100" aria-hidden="true">
    <path d={curve + 'V100H10Z'} fill="currentColor" opacity=".16" />
    <path d={curve} stroke="currentColor" strokeWidth="4" strokeLinecap="round" fill="none" />
    <g transform={'translate(' + x + ' ' + y + ') rotate(' + (90 - 60 * progress) + ')'} stroke="#170d33" strokeWidth="1.5" strokeLinejoin="round">
      {crashed ? <path d="M0-14L4-5 13-7 7 1 13 9 3 7 0 16-4 7-13 9-7 1-13-7-4-5Z" fill="#ff8a3c" /> : <>
        <path className="art-flame" d="M-3 7Q-4 13 0 18Q4 13 3 7Z" fill="#ff8a3c" />
        <path d="M-4 1L-9 6V10L-3 7ZM4 1L9 6V10L3 7Z" fill="#ff5d5d" />
        <path d="M0-12C5-8 6-1 4 8H-4C-6-1-5-8 0-12Z" fill="#fff4dc" />
        <circle cy="-1" r="2.5" fill="#38b6ff" />
      </>}
    </g>
  </svg>;
}

/** The whole flight, from the countdown to the wreck, with its controls on top. */
export function CrashStage({ data, receivedAt, elapsed, username, self, verdict, canMove, move }) {
  const container = useRef(null);
  const [scene, setScene] = useState(null);
  const [failed, setFailed] = useState(false);
  const crashed = data.crashMs !== undefined;
  const flown = crashed ? data.crashMs : elapsed;
  const risk = crashRisk(flown);
  const countdown = flown < 0;

  useEffect(() => {
    let active = true, created;
    // three.js is large, so it loads only when a flight starts.
    import('./crashScene').then(({ createCrashScene }) => {
      if (!active) return;
      created = createCrashScene(container.current, {
        username, reducedMotion: Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
      });
      setScene(created);
    }).catch((error) => {
      console.error('[crash]', error);
      if (active) setFailed(true);
    });
    return () => {
      active = false;
      created?.dispose();
    };
  }, [username]);

  useEffect(() => { scene?.update(data, receivedAt); }, [scene, data, receivedAt]);

  return <div className="crash-stage" data-status={failed ? 'failed' : scene ? 'ready' : 'loading'} style={{ '--risk': risk }}>
    <div className="crash-canvas" ref={container} aria-hidden="true" />
    {failed && <FlightPath elapsed={flown} crashed={crashed} />}
    <div className="crash-heat" aria-hidden="true" />
    <div className="crash-hud">
      <div>
        <strong>{(risk * 100).toFixed(1)}%</strong>
        <small>Cumulative crash chance</small>
      </div>
      <span>{(Math.max(0, flown) / 1000).toFixed(1)}s</span>
      <i aria-hidden="true" />
    </div>
    {countdown && <div className="crash-count" key={Math.ceil(-flown / 1000)}>
      <small>Launch in </small>{Math.ceil(-flown / 1000)}
    </div>}
    {!crashed && !countdown && flown < 1100 && <div className="crash-count crash-count--go" aria-hidden="true">Liftoff!</div>}
    <div className="crash-foot">
      {crashed ? <div className="crash-result" role="status">{verdict && <h2>{verdict}</h2>}{data.message}</div> :
        canMove ? <button className="button" disabled={countdown} onClick={() => move('cash_out')}>Cash out</button> :
          <span className={self?.locked ? 'crash-safe' : ''} role="status">
            {self?.locked ? 'Cashed out at ' + exitTime(self.score) : self ? 'Reconnecting…' : 'Spectating'}
          </span>}
    </div>
  </div>;
}
