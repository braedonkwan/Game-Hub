import { useCallback, useEffect, useRef } from 'react';

// Up, right, down and left, numbered as in shared/chomp.mjs.
const KEYS = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };
// The server closes connections that send more than 20 messages a second.
const SEND_GAP_MS = 65;

/** The main direction of a drag, or null while it is too short to tell. */
export const readHeading = (dx, dy, minimum) => {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < minimum) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 1 : 3;
  return dy > 0 ? 2 : 0;
};

/** Turns keys and touches into steering. Moves show at once and are sent no faster than the server allows. */
const useSteering = ({ enabled, motion, send }) => {
  const latest = useRef({});
  latest.current = { enabled, motion, send };
  const pending = useRef({ timer: null, sentAt: -Infinity, heading: null });

  const steer = useCallback((heading) => {
    const { enabled: active, motion: current } = latest.current;
    if (!active || !current.steer(heading)) return;
    const queue = pending.current;
    queue.heading = heading;
    if (queue.timer) return;
    const flush = () => {
      queue.timer = null;
      queue.sentAt = performance.now();
      if (latest.current.enabled) latest.current.send(queue.heading);
    };
    const wait = queue.sentAt + SEND_GAP_MS - performance.now();
    if (wait <= 0) flush();
    else queue.timer = window.setTimeout(flush, wait);
  }, []);

  useEffect(() => () => window.clearTimeout(pending.current.timer), []);

  useEffect(() => {
    if (!enabled) return undefined;
    const handleKey = (event) => {
      const heading = KEYS[event.code];
      if (heading === undefined || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      steer(heading);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [enabled, steer]);

  return steer;
};

export default useSteering;
