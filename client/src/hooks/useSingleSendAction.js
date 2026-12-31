import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { GameActionContext } from './gameActionContext';

const useSingleSendAction = (snapshot = null) => {
  const lockedRef = useRef(false);
  const [isLocked, setIsLocked] = useState(false);
  const { connected, rejection, waiting } = useContext(GameActionContext);

  const run = useCallback((action, ...args) => {
    if (lockedRef.current || typeof action !== 'function') {
      return false;
    }

    const sent = action(...args);
    if (sent) {
      lockedRef.current = true;
      setIsLocked(true);
    }
    return sent;
  }, []);

  const reset = useCallback(() => {
    lockedRef.current = false;
    setIsLocked(false);
  }, []);

  useEffect(() => {
    // Saved settings can be reopened, so their form unlocks while the room gets ready.
    if (rejection || !connected || waiting) reset();
  }, [connected, rejection, waiting, reset]);
  useEffect(reset, [snapshot, reset]);

  return { isLocked, run, reset };
};

export default useSingleSendAction;
