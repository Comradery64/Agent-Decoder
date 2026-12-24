import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { coalesce } from "../coalesce";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("never overlaps runs and collapses a burst into one trailing run", async () => {
  const finish: Array<() => void> = [];
  const fn = vi.fn(() => new Promise<void>((r) => { finish.push(r); }));
  const run = coalesce(fn, 100);

  run();
  for (let i = 0; i < 10; i++) run();
  await vi.advanceTimersByTimeAsync(5000);
  expect(fn).toHaveBeenCalledTimes(1); // still in flight, however long it takes

  finish[0]();
  await vi.advanceTimersByTimeAsync(99);
  expect(fn).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(fn).toHaveBeenCalledTimes(2);

  finish[1]();
  await vi.advanceTimersByTimeAsync(5000);
  expect(fn).toHaveBeenCalledTimes(2); // nothing queued, no extra run
});

it("keeps working after a failed run", async () => {
  const fn = vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValue(undefined);
  const run = coalesce(fn, 100);
  run();
  await vi.advanceTimersByTimeAsync(100);
  run();
  expect(fn).toHaveBeenCalledTimes(2);
});
