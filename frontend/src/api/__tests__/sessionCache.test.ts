import { expect, it, vi } from "vitest";
import type { SessionDetail } from "../types";
import { fetchSession, getCached, refetchSession, reloadSession, spliceTail, subscribeSession } from "../sessionCache";

const chat = (id: string, from: number, to: number, total?: number, updated = "1") => ({
  id, updated_at: updated, total_message_count: total,
  messages: Array.from({ length: to - from }, (_, i) => ({ id: `m${from + i}` })),
}) as unknown as SessionDetail;
const ids = (d?: SessionDetail) => d?.messages.map((m) => m.id);

it("shows the newest messages first, then the whole chat", async () => {
  const fetcher = vi.fn(async (_id: string, limit?: number) =>
    limit ? chat("big", 7, 10, 10) : chat("big", 0, 10));
  const seen: number[] = [];
  subscribeSession("big", (d) => seen.push(d.messages.length));
  expect((await fetchSession("big", fetcher)).messages).toHaveLength(3);
  await vi.waitFor(() => expect(seen).toEqual([3, 10]));
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("loads a short chat with one request", async () => {
  const fetcher = vi.fn(async () => chat("small", 0, 3));
  await fetchSession("small", fetcher);
  await Promise.resolve();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("applies a live change by fetching only the tail", async () => {
  await fetchSession("live", async () => chat("live", 0, 10));
  const fetcher = vi.fn(async () => chat("live", 8, 12, 12));
  await refetchSession("live", fetcher);
  expect(ids(getCached("live"))).toEqual(ids(chat("live", 0, 12)));
  expect(getCached("live")?.total_message_count).toBeUndefined();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("falls back to the whole chat when the tail doesn't line up", async () => {
  await fetchSession("gap", async () => chat("gap", 0, 5));
  await refetchSession("gap", async (_id, limit) => limit ? chat("gap", 20, 25, 25) : chat("gap", 0, 25));
  expect(getCached("gap")?.messages).toHaveLength(25);
  // Same anchor, but older messages were removed.
  expect(spliceTail(chat("x", 0, 10), chat("x", 8, 10, 7))).toBeNull();
});

it("keeps a live change that lands while the whole chat is loading", async () => {
  let deliver!: (d: SessionDetail) => void;
  await fetchSession("race", (_id, limit) => limit
    ? Promise.resolve(chat("race", 7, 10, 10))
    : new Promise((r) => { deliver = r; }));
  await refetchSession("race", async () => chat("race", 8, 11, 11, "2"));
  deliver(chat("race", 0, 10));
  await vi.waitFor(() => expect(ids(getCached("race"))).toEqual(ids(chat("race", 0, 11))));
});

it("shows an edit further back than the refreshed tail", async () => {
  let edited = false;
  const fetcher = async (_id: string, limit?: number) => {
    const d = chat("edit", limit ? 7 : 0, 10, limit ? 10 : undefined);
    if (edited && !limit) d.messages[1] = { ...d.messages[1], model: "edited" };
    return d;
  };
  await fetchSession("edit", fetcher);
  await vi.waitFor(() => expect(getCached("edit")?.messages).toHaveLength(10));
  edited = true;
  await refetchSession("edit", fetcher);
  expect(getCached("edit")?.messages[1].model).toBeUndefined();
  reloadSession("edit", fetcher);
  await vi.waitFor(() => expect(getCached("edit")?.messages[1].model).toBe("edited"));
});
