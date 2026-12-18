import { useEffect } from 'react';

function createClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function useServerSession(): void {
  useEffect(() => {
    if (typeof EventSource === 'undefined') {
      return;
    }

    const clientId = createClientId();
    const encodedClientId = encodeURIComponent(clientId);
    let eventSource: EventSource | null = null;
    let isDisabled = false;
    let isAutoExitEnabled = false;
    let closeNotified = false;

    const closeConnection = () => {
      if (eventSource) {
        eventSource.close();
        eventSource = null;
      }
    };

    const sendPong = () => {
      if (!isAutoExitEnabled || isDisabled) {
        return;
      }
      void fetch(`/api/session/pong?clientId=${encodedClientId}`, {
        method: 'POST',
        keepalive: true,
      }).catch(() => undefined);
    };

    const notifyClose = () => {
      if (!isAutoExitEnabled || isDisabled || closeNotified) {
        return;
      }
      closeNotified = true;
      const url = `/api/session/close?clientId=${encodedClientId}`;
      const sent =
        typeof navigator !== 'undefined' &&
        typeof navigator.sendBeacon === 'function' &&
        navigator.sendBeacon(url);
      if (!sent) {
        void fetch(url, {
          method: 'POST',
          keepalive: true,
        }).catch(() => undefined);
      }
    };

    const connect = () => {
      if (isDisabled || eventSource) {
        return;
      }

      const es = new EventSource(`/api/session?clientId=${encodedClientId}`);
      eventSource = es;

      es.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as { autoExit?: boolean };
          if (parsed.autoExit === false) {
            isDisabled = true;
            closeConnection();
            return;
          }
          if (parsed.autoExit === true) {
            isAutoExitEnabled = true;
            closeNotified = false;
          }
        } catch {
          // Ignore malformed messages
        }
      };

      es.addEventListener('ping', sendPong);
    };

    const handleBeforeUnload = () => {
      notifyClose();
    };

    const handlePageHide = () => {
      notifyClose();
      closeConnection();
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        closeNotified = false;
        connect();
      }
    };

    connect();
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
      notifyClose();
      closeConnection();
    };
  }, []);
}
