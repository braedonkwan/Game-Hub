import { useEffect, useState } from 'react';

// Each server snapshot anchors its timestamp to the local receipt time. Keep
// that pair together so same-phase updates cannot subtract elapsed time twice.
const useServerClock = ({ serverSentAt, deadlineAt, startedAt, snapshotId, enabled = true, intervalMs = 250 }) => {
  const [clock, setClock] = useState(() => ({
    serverSentAt, deadlineAt, startedAt, snapshotId, receivedAt: Date.now(), now: Date.now(),
  }));
  const changed = clock.serverSentAt !== serverSentAt || clock.deadlineAt !== deadlineAt
    || clock.startedAt !== startedAt || clock.snapshotId !== snapshotId;
  const current = changed
    ? { serverSentAt, deadlineAt, startedAt, snapshotId, receivedAt: Date.now(), now: Date.now() }
    : clock;
  if (changed) setClock(current);

  useEffect(() => {
    if (!enabled) return undefined;
    const update = () => setClock((value) => ({ ...value, now: Date.now() }));
    const timer = window.setInterval(update, intervalMs);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [enabled, intervalMs]);

  return { receivedAt: current.receivedAt, now: current.now };
};

export default useServerClock;
