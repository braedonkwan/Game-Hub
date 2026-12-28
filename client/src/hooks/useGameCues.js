import { useCallback, useEffect, useState } from 'react';
import { getResultCue, getTickDelays, getTurnId, isMusicRound } from '../utils/cues';
import { loadMuted, playCue, saveMuted, unlockSound } from '../utils/sound';

const TITLE = 'Game Hub';

// Calls players back when it is their move: a chime, a buzz, a tab title and a final countdown.
const useGameCues = ({ gameState, gameData, username }) => {
  const [muted, setMuted] = useState(loadMuted);
  const turnId = getTurnId(gameState, gameData);
  const quiet = muted || isMusicRound(gameData);
  const result = getResultCue(gameState, gameData, username);

  useEffect(() => {
    window.addEventListener('click', unlockSound);
    window.addEventListener('keydown', unlockSound);
    return () => {
      window.removeEventListener('click', unlockSound);
      window.removeEventListener('keydown', unlockSound);
    };
  }, []);

  useEffect(() => {
    document.title = turnId ? `Your turn · ${TITLE}` : TITLE;
    return () => { document.title = TITLE; };
  }, [turnId]);

  // Muting mid-turn must not replay the chime, so only a new turn or result triggers these.
  useEffect(() => {
    if (!turnId || quiet) return;
    playCue('turn');
    navigator.vibrate?.(120);
  }, [turnId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (result && !quiet) playCue(result);
  }, [result]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!turnId || quiet) return undefined;
    const timers = getTickDelays(gameData).map((delay) => window.setTimeout(playCue, delay, 'tick'));
    return () => timers.forEach(window.clearTimeout);
  }, [turnId, quiet, gameData]);

  const toggleMuted = useCallback(() => {
    saveMuted(!muted);
    setMuted(!muted);
  }, [muted]);

  return { muted, toggleMuted };
};

export default useGameCues;
