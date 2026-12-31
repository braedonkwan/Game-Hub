import React, { useEffect, useRef, useState } from 'react';
import { subscribeFrames } from '../../utils/liveFrames';
import { loadMuted, playCue } from '../../utils/sound';
import { MAZES } from '../../../../shared/chompMazes.mjs';
import { pickCue } from './chompMotion';
import { createPainter } from './chompPainter';
import { readHeading } from './useSteering';

const SWIPE_PIXELS = 14;
const MAX_STEP_SECONDS = 0.1;

/** Draws the maze and turns swipes on it into steering. */
export default function ChompStage({ data, motion, selfIndex, steer, children }) {
  const canvas = useRef(null);
  const painter = useRef(null);
  const swipe = useRef(null);
  const [failed, setFailed] = useState(false);
  const { roundId, maze, phase } = data;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const names = useRef([]);
  names.current = data.players.map((player) => player.username);

  useEffect(() => {
    let frame, last = performance.now();
    try {
      painter.current = createPainter(canvas.current, {
        mazeIndex: maze, maze: MAZES[maze], names: names.current, selfIndex,
        reducedMotion: Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
      });
    } catch (error) {
      console.error('[chomp]', error);
      setFailed(true);
      return undefined;
    }
    const draw = (now) => {
      const seconds = Math.min(MAX_STEP_SECONDS, Math.max(0, now - last) / 1000);
      last = now;
      if (phaseRef.current === 'play') motion.step(seconds);
      painter.current.draw(motion.scene(), seconds, { introducing: phaseRef.current === 'ready' });
      frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(frame);
      painter.current = null;
    };
  }, [motion, maze, selfIndex]);

  useEffect(() => subscribeFrames((message) => {
    if (message.roundId !== roundId) return;
    const cue = pickCue(motion.view(), message, selfIndex);
    motion.sync(message);
    for (const event of message.events) painter.current?.pop(event);
    if (!cue) return;
    if (!loadMuted()) playCue(cue);
    if (cue === 'caught') navigator.vibrate?.(90);
  }), [motion, roundId, selfIndex]);

  const startSwipe = (event) => {
    swipe.current = [event.clientX, event.clientY];
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  // One drag can hold several turns, so each turn starts measuring again.
  const moveSwipe = (event) => {
    if (!swipe.current) return;
    const heading = readHeading(event.clientX - swipe.current[0], event.clientY - swipe.current[1], SWIPE_PIXELS);
    if (heading === null) return;
    swipe.current = [event.clientX, event.clientY];
    steer(heading);
  };
  const endSwipe = () => { swipe.current = null; };

  return <div className="chomp-stage" role="group" aria-label="Maze. Steer with the arrow keys or WASD, or swipe."
    onPointerDown={startSwipe} onPointerMove={moveSwipe} onPointerUp={endSwipe} onPointerCancel={endSwipe}>
    <canvas ref={canvas} aria-hidden="true" />
    {failed ? <span className="chomp-note" role="alert">This browser could not draw the maze. Try another browser.</span> : children}
  </div>;
}
