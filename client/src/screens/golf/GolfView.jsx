import React, { useEffect, useRef, useState } from 'react';
import { refreshOutdatedPage } from '../../utils/refreshPage';
import { loadMuted, playCue } from '../../utils/sound';

const CUES = { putt: 'putt', knock: 'knock', warp: 'warp', holed: 'sink', water: 'splash', out: 'splash' };

// three.js is large, so it loads only when a round of golf starts.
// An update replaces the file, so a page opened before it has to reload.
const loadScene = () => import('./golfScene').catch((error) => {
  refreshOutdatedPage();
  throw error;
});

/** Hosts the 3D scene and keeps it in step with the latest snapshot. */
export default function GolfView({ data, receivedAt, username, aim, overview }) {
  const container = useRef(null);
  const [scene, setScene] = useState(null);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    let active = true, created;
    loadScene().then(({ createGolfScene }) => {
      if (!active) return;
      created = createGolfScene(container.current, {
        username,
        reducedMotion: Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
        onEvent: (event) => { if (CUES[event] && !loadMuted()) playCue(CUES[event]); },
      });
      setScene(created);
      setStatus('ready');
    }).catch((error) => {
      console.error('[golf]', error);
      if (active) setStatus('failed');
    });
    return () => {
      active = false;
      created?.dispose();
    };
  }, [username]);

  useEffect(() => { scene?.update(data, receivedAt); }, [scene, data, receivedAt]);
  useEffect(() => { scene?.setAim(aim); }, [scene, aim]);
  useEffect(() => { scene?.setOverview(overview); }, [scene, overview]);

  return <div className="golf-view" data-status={status}>
    <div className="golf-canvas" ref={container} aria-hidden="true" />
    {status === 'loading' && <span className="golf-view-note" role="status">Lighting up the course…</span>}
    {status === 'failed' && <span className="golf-view-note" role="alert">
      This browser could not start 3D graphics. Turn on hardware acceleration or try another browser.
    </span>}
  </div>;
}
