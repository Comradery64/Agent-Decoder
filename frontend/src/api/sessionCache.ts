import type { SessionDetail } from "./types";

/**
 * Shared store of session details. Long chats run to tens of MB, so a chat is
 * loaded newest-messages-first (a "partial" detail, marked by
 * total_message_count) with the rest following behind, and live changes fetch
 * only the tail and splice it on. Views subscribe and get each version.
 */

type Fetcher = (id: string, limit?: number) => Promise<SessionDetail>;

/** Newest messages in a first load: comfortably more than one screenful. */
const TAIL = 150;
/** ...and after a live change, which rarely adds more than a few. */
const REFRESH_TAIL = 50;
const MAX_SIZE = 10;

const _cache = new Map<string, SessionDetail>();
const _inflight = new Map<string, Promise<SessionDetail>>();
const _full = new Map<string, Promise<void>>();
const _refreshing = new Map<string, Promise<SessionDetail>>();
const _subscribers = new Map<string, Set<(d: SessionDetail) => void>>();

export const isPartial = (d: SessionDetail) => d.total_message_count != null;

export function subscribeSession(id: string, cb: (d: SessionDetail) => void): () => void {
  const subs = _subscribers.get(id) ?? new Set();
  _subscribers.set(id, subs.add(cb));
  return () => {
    subs.delete(cb);
    if (subs.size === 0 && _subscribers.get(id) === subs) _subscribers.delete(id);
  };
}

export function getCached(id: string): SessionDetail | undefined {
  const v = _cache.get(id);
  if (v !== undefined) {
    _cache.delete(id);
    _cache.set(id, v);
  }
  return v;
}

export function setCached(id: string, detail: SessionDetail): void {
  _cache.delete(id);
  _cache.set(id, detail);
  if (_cache.size > MAX_SIZE) {
    _cache.delete(_cache.keys().next().value!);
  }
  for (const cb of [..._subscribers.get(id) ?? []]) cb(detail);
}

export function invalidateCached(id: string): void {
  _cache.delete(id);
  _inflight.delete(id);
  _full.delete(id);
}

/**
 * `base` with its end replaced by `tail`, or null if they don't line up
 * (history rewritten, or more new messages than the tail holds).
 */
export function spliceTail(base: SessionDetail, tail: SessionDetail): SessionDetail | null {
  if (!isPartial(tail) && tail.messages.length === 0) return tail;
  const first = tail.messages[0]?.id;
  let at = base.messages.length - 1;
  while (at >= 0 && base.messages[at].id !== first) at--;
  if (at < 0) return isPartial(tail) ? null : tail;
  // Keep the old object for a message that didn't change, so its view needn't redraw.
  const fresh = tail.messages.map((m, i) => {
    const old = base.messages[at + i];
    return old?.id === m.id && JSON.stringify(old) === JSON.stringify(m) ? old : m;
  });
  const messages = [...base.messages.slice(0, at), ...fresh];
  if (!isPartial(tail)) return { ...tail, messages: fresh };
  if (isPartial(base)) return { ...tail, messages };
  if (messages.length !== tail.total_message_count) return null;
  return { ...tail, messages, total_message_count: undefined };
}

function loadFull(id: string, fetcher: Fetcher): void {
  if (_full.has(id)) return;
  const p: Promise<void> = fetcher(id)
    .then((full) => {
      if (_full.get(id) !== p) return; // invalidated meanwhile
      // A live update may have landed while this large response was on its way.
      const cur = _cache.get(id);
      const newer = cur && (cur.updated_at ?? "") > (full.updated_at ?? "");
      setCached(id, (newer && spliceTail(full, cur)) || full);
    })
    .catch(() => {}) // stays partial; the next open or refresh retries
    .finally(() => { if (_full.get(id) === p) _full.delete(id); });
  _full.set(id, p);
}

/**
 * Load a session, deduping concurrent callers (e.g. a hover prefetch). Resolves
 * as soon as there is something to show; subscribers get the rest.
 */
export function fetchSession(id: string, fetcher: Fetcher): Promise<SessionDetail> {
  const cached = _cache.get(id);
  if (cached && !isPartial(cached)) return refetchSession(id, fetcher);
  return loadTail(id, fetcher).then((d) => {
    if (isPartial(d)) loadFull(id, fetcher);
    return d;
  });
}

function loadTail(id: string, fetcher: Fetcher): Promise<SessionDetail> {
  const cached = _cache.get(id);
  if (cached) return Promise.resolve(cached);
  const existing = _inflight.get(id);
  if (existing) return existing;
  const p = fetcher(id, TAIL)
    .then((d) => { setCached(id, d); return d; })
    .finally(() => { if (_inflight.get(id) === p) _inflight.delete(id); });
  _inflight.set(id, p);
  return p;
}

/**
 * Refetch after a change. Several components show the same session and all
 * react to one refresh event, so they share one request. Never joins a load
 * already in flight: that one may predate the change.
 */
export function refetchSession(id: string, fetcher: Fetcher): Promise<SessionDetail> {
  const existing = _refreshing.get(id);
  if (existing) return existing;
  const p = fetcher(id, REFRESH_TAIL)
    .then(async (tail) => {
      const base = _cache.get(id);
      const next = base ? spliceTail(base, tail) : tail;
      const d = next ?? await fetcher(id);
      setCached(id, d);
      if (isPartial(d)) loadFull(id, fetcher);
      return d;
    })
    .finally(() => { _refreshing.delete(id); });
  _refreshing.set(id, p);
  return p;
}

/**
 * Reload the whole chat after an edit or delete: it can touch a message further
 * back than the tail a normal refresh fetches. Drops any full load already in
 * flight, which may predate the change.
 */
export function reloadSession(id: string, fetcher: Fetcher): void {
  _full.delete(id);
  loadFull(id, fetcher);
}

/** Warm the cache on hover: just enough to paint the chat instantly. */
export function prefetch(id: string, fetcher: Fetcher): void {
  loadTail(id, fetcher).catch(() => {});
}
