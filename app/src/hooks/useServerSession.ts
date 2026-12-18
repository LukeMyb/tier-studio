import { useEffect } from 'react';

export function useServerSession(): void {
  useEffect(() => {
    if (typeof EventSource === 'undefined') {
      return;
    }

    let eventSource: EventSource | null = null;
    let isDisabled = false;

    const closeConnection = () => {
      if (eventSource) {
        eventSource.close();
        eventSource = null;
      }
    };

    const connect = () => {
      if (isDisabled || eventSource) {
        return;
      }

      const es = new EventSource('/api/session');
      eventSource = es;

      es.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as { autoExit?: boolean };
          if (parsed.autoExit === false) {
            isDisabled = true;
            closeConnection();
          }
        } catch {
          // Ignore malformed messages
        }
      };
    };

    const handlePageHide = () => {
      closeConnection();
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        connect();
      }
    };

    connect();
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
      closeConnection();
    };
  }, []);
}
