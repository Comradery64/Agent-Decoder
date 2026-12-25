export type LiveEvents = Pick<EventSource, "addEventListener" | "close">;

/**
 * The server's event stream, shared by every tab.
 *
 * Browsers allow about six connections per host and a stream holds one for as
 * long as its tab is open, so with one stream per tab the sixth tab could never
 * load anything. Instead, whichever tab holds a Web Lock owns the only stream
 * and passes events on; when it closes, the next tab takes over.
 *
 * "open" fires when events start flowing, and again whenever some may have been
 * missed, as with a plain EventSource.
 */
export function openLiveEvents(): LiveEvents {
  const url = "/api/events";
  // Web Locks need a secure context, so not plain http to another machine.
  if (!navigator.locks || typeof BroadcastChannel === "undefined") return new EventSource(url);

  const target = new EventTarget();
  const channel = new BroadcastChannel("agent-decoder-events");
  const abort = new AbortController();
  const deliver = (data: string | null) =>
    target.dispatchEvent(data === null ? new Event("open") : new MessageEvent("message", { data }));
  channel.onmessage = (e: MessageEvent<string | null>) => deliver(e.data);

  const own = () =>
    new Promise<void>((release) => {
      if (abort.signal.aborted) return release();
      const es = new EventSource(url);
      const pass = (data: string | null) => { deliver(data); channel.postMessage(data); };
      es.addEventListener("open", () => pass(null));
      es.addEventListener("message", (e) => pass(e.data as string));
      abort.signal.addEventListener("abort", () => { es.close(); release(); });
    });
  void navigator.locks
    .request("agent-decoder-events", { ifAvailable: true }, (lock) => {
      if (lock) return own().then(() => true);
      if (!abort.signal.aborted) deliver(null); // another tab's stream is already running
      return false;
    })
    .then((owned) => {
      if (!owned) return navigator.locks.request("agent-decoder-events", { signal: abort.signal }, own);
    })
    .catch(() => {}); // closed while waiting for the lock

  return {
    addEventListener: target.addEventListener.bind(target) as LiveEvents["addEventListener"],
    close: () => { abort.abort(); channel.close(); },
  };
}
