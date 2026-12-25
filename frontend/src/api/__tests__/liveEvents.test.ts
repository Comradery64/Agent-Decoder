import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openLiveEvents } from "../liveEvents";

class Stream extends EventTarget {
  static all: Stream[] = [];
  close = vi.fn();
  constructor() { super(); Stream.all.push(this); }
}

/** Enough of the Web Locks API for one lock. */
function fakeLocks() {
  let held = false;
  const waiting: (() => void)[] = [];
  return {
    async request(_: string, opts: { ifAvailable?: boolean }, cb: (lock: object | null) => unknown) {
      await null; // never calls back synchronously
      if (held && opts.ifAvailable) return cb(null);
      if (held) await new Promise<void>((r) => waiting.push(r));
      held = true;
      try { return await cb({}); } finally { held = false; waiting.shift()?.(); }
    },
  };
}

beforeEach(() => {
  Stream.all = [];
  vi.stubGlobal("EventSource", Stream);
  Object.defineProperty(navigator, "locks", { value: fakeLocks(), configurable: true });
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "locks");
});

it("shares one stream, and another tab takes over when its owner closes", async () => {
  const got: string[] = [];
  const opens = vi.fn();
  const first = openLiveEvents();
  const second = openLiveEvents();
  second.addEventListener("message", (e: MessageEvent) => got.push(e.data));
  second.addEventListener("open", opens);
  await vi.waitFor(() => expect(opens).toHaveBeenCalledTimes(1));
  expect(Stream.all).toHaveLength(1);

  Stream.all[0].dispatchEvent(new MessageEvent("message", { data: "a" }));
  await vi.waitFor(() => expect(got).toEqual(["a"]));

  first.close();
  expect(Stream.all[0].close).toHaveBeenCalled();
  await vi.waitFor(() => expect(Stream.all).toHaveLength(2));
  Stream.all[1].dispatchEvent(new Event("open"));
  expect(opens).toHaveBeenCalledTimes(2); // so the tab catches up on what it missed
  Stream.all[1].dispatchEvent(new MessageEvent("message", { data: "b" }));
  expect(got).toEqual(["a", "b"]);
  second.close();
});
