/**
 * Keeps exactly one event stream open. Starting it resolves once events are
 * flowing, so a prompt sent afterwards can't lose its first updates.
 */
export function createEventSubscription({
  openStream,
  onEvent,
  onError,
  shouldReconnect,
  reconnectDelay = 1000,
  readyTimeout = 5000,
}) {
  let current;

  function start() {
    if (current) {
      return current.ready;
    }

    const abort = new AbortController();
    let markReady;
    const ready = new Promise((resolve) => {
      markReady = resolve;
    });
    const timer = setTimeout(markReady, readyTimeout);
    const subscription = { abort, ready };
    current = subscription;

    void (async () => {
      try {
        const stream = await openStream(abort.signal);

        for await (const event of stream) {
          if (abort.signal.aborted) {
            return;
          }

          // opencode sends an event as soon as the stream is connected.
          markReady();
          onEvent(event);
        }
      } catch (error) {
        if (!abort.signal.aborted) {
          onError(error);
        }
      } finally {
        clearTimeout(timer);
        markReady();

        if (current === subscription) {
          current = undefined;

          if (shouldReconnect()) {
            setTimeout(() => {
              if (shouldReconnect()) void start();
            }, reconnectDelay);
          }
        }
      }
    })();

    return ready;
  }

  return {
    start,
    stop() {
      current?.abort.abort();
      current = undefined;
    },
  };
}
