// @ts-check
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CONNECT_TIMEOUT_MS,
  INITIAL_RECONNECT_DELAY,
  canUseNetwork,
  closeActiveSocket,
  getInitialConnectionStatus,
  getNextReconnectDelay,
  isSocketActive,
  isSocketConnecting,
  isSocketOpen,
  parseSocketMessage,
} from '../utils/connection.js';
import { refreshOutdatedPage } from '../utils/refreshPage.js';

/** @param {import('react').MutableRefObject<ReturnType<typeof setTimeout> | null>} timerRef */
const clearTimer = (timerRef) => {
  if (timerRef.current) {
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }
};

/** @template T @param {T} value */
const useLatest = (value) => {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  }, [value]);
  return ref;
};

/** @param {string} url @param {import('../types.js').SocketCallbacks} [callbacks] */
const useReconnectingSocket = (url, { onMessage, onOpen } = {}) => {
  const [isConnected, setIsConnected] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState(
    /** @type {import('../types.js').ConnectionStatus} */ (getInitialConnectionStatus(url))
  );
  const [reconnectDelayMs, setReconnectDelayMs] = useState(0);
  const [connectVersion, setConnectVersion] = useState(0);
  const socketRef = useRef(/** @type {WebSocket | null} */ (null));
  const connectTimeoutRef = useRef(/** @type {ReturnType<typeof setTimeout> | null} */ (null));
  const reconnectTimeoutRef = useRef(/** @type {ReturnType<typeof setTimeout> | null} */ (null));
  const reconnectDelayRef = useRef(INITIAL_RECONNECT_DELAY);
  const shouldReconnectRef = useRef(true);
  const socketIdRef = useRef(0);
  const onMessageRef = useLatest(onMessage);
  const onOpenRef = useLatest(onOpen);

  const send = useCallback(
    /** @param {string} payload */
    (payload) => {
      const socket = socketRef.current;
      if (!socket || !isSocketOpen(socket)) return false;
      socket.send(payload);
      return true;
    },
    []
  );

  useEffect(() => {
    const resetConnection = () => {
      setIsConnected(false);
      setConnectionStatus(getInitialConnectionStatus(url));
      setReconnectDelayMs(0);
    };

    const scheduleReconnect = () => {
      if (!shouldReconnectRef.current) return;
      if (!canUseNetwork()) {
        setConnectionStatus('offline');
        setReconnectDelayMs(0);
        return;
      }
      const delay = reconnectDelayRef.current;
      setConnectionStatus('reconnecting');
      setReconnectDelayMs(delay);
      reconnectDelayRef.current = getNextReconnectDelay(delay);
      reconnectTimeoutRef.current = setTimeout(connect, delay);
    };

    const connect = () => {
      if (!url) {
        resetConnection();
        return;
      }
      if (!canUseNetwork()) {
        setConnectionStatus('offline');
        setReconnectDelayMs(0);
        return;
      }
      if (isSocketActive(socketRef.current)) return;

      setConnectionStatus((status) =>
        status === 'reconnecting' ? status : 'connecting'
      );
      const socketId = ++socketIdRef.current;
      let socket;
      try {
        socket = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }
      socketRef.current = socket;
      const isCurrent = () =>
        socketRef.current === socket && socketIdRef.current === socketId;

      clearTimer(connectTimeoutRef);
      connectTimeoutRef.current = setTimeout(() => {
        if (isCurrent() && isSocketConnecting(socket)) socket.close();
      }, CONNECT_TIMEOUT_MS);

      socket.onopen = () => {
        if (!isCurrent()) {
          socket.close();
          return;
        }
        clearTimer(connectTimeoutRef);
        clearTimer(reconnectTimeoutRef);
        reconnectDelayRef.current = INITIAL_RECONNECT_DELAY;
        setReconnectDelayMs(0);
        setConnectionStatus('connected');
        setIsConnected(true);
        onOpenRef.current?.(socket);
      };

      socket.onmessage = (event) => {
        if (!isCurrent()) return;
        const message = parseSocketMessage(event.data);
        if (message !== null) onMessageRef.current?.(message);
        // The server only sends valid events, so this page is older than the server.
        else refreshOutdatedPage();
      };

      socket.onerror = () => {
        if (isCurrent()) setConnectionStatus('error');
      };

      socket.onclose = () => {
        if (!isCurrent()) return;
        clearTimer(connectTimeoutRef);
        setIsConnected(false);
        socketRef.current = null;
        scheduleReconnect();
      };
    };

    const retryNow = () => {
      if (!url || !shouldReconnectRef.current || !canUseNetwork() || isSocketActive(socketRef.current)) return;
      clearTimer(reconnectTimeoutRef);
      reconnectDelayRef.current = INITIAL_RECONNECT_DELAY;
      setReconnectDelayMs(0);
      setConnectionStatus('connecting');
      connect();
    };

    const handleVisibility = () => {
      if (
        shouldReconnectRef.current &&
        document.visibilityState === 'visible' &&
        !isSocketOpen(socketRef.current)
      ) {
        retryNow();
      }
    };
    const handleOnline = () => retryNow();
    const handleOffline = () => {
      clearTimer(reconnectTimeoutRef);
      setIsConnected(false);
      setReconnectDelayMs(0);
      setConnectionStatus('offline');
      socketRef.current?.close();
    };
    const handleBeforeUnload = () => {
      shouldReconnectRef.current = false;
      socketRef.current?.close();
    };

    shouldReconnectRef.current = true;
    setIsConnected(false);
    connect();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      shouldReconnectRef.current = false;
      clearTimer(reconnectTimeoutRef);
      clearTimer(connectTimeoutRef);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      const socket = socketRef.current;
      socketRef.current = null;
      closeActiveSocket(socket, 1000, 'Connection disposed');
    };
  }, [connectVersion, onMessageRef, onOpenRef, url]);

  const reconnect = useCallback(() => {
    clearTimer(reconnectTimeoutRef);
    clearTimer(connectTimeoutRef);
    shouldReconnectRef.current = true;
    reconnectDelayRef.current = INITIAL_RECONNECT_DELAY;
    setIsConnected(false);
    setReconnectDelayMs(0);
    setConnectionStatus(getInitialConnectionStatus(url));
    const socket = socketRef.current;
    socketRef.current = null;
    closeActiveSocket(socket, 1000, 'Manual reconnect');
    setConnectVersion((version) => version + 1);
  }, [url]);

  return { connectionStatus, isConnected, reconnect, reconnectDelayMs, send };
};

export default useReconnectingSocket;
