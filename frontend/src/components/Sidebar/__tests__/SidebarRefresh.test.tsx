import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { emit } from "../../../utils/events";

const SESSIONS_MS = 1500;
const calls = vi.hoisted(() => ({ all: 0, ids: [] as string[][], recent: [] as unknown[] }));

vi.mock("../../../api/client", () => {
  const session = {
    id: "s1", project_id: "p", file_path: "/x/projects/p/s1.jsonl", title: "Loaded chat",
    custom_title: null, updated_at: "2026-01-01T00:00:00Z", provider: "claude",
  };
  const replies: Record<string, () => Promise<unknown>> = {
    getAllSessions: () => {
      calls.all++;
      return new Promise((r) => setTimeout(() => r([session]), SESSIONS_MS));
    },
    getRecentSessions: async () => calls.recent,
    getProjects: async () => [{ id: "p", display_name: "a/p", session_count: 1 }],
    getProfiles: async () => ({ profiles: [], active_profile_id: null }),
  };
  return {
    api: new Proxy({
      getSessionsByIds: async (ids: string[]) => {
        calls.ids.push(ids);
        return ids.map((id) => ({ ...session, id, title: `Updated ${id}` }));
      },
    } as Record<string, unknown>, { get: (t, k: string) => t[k] ?? replies[k] ?? (async () => ({})) }),
    getConfigCached: async () => ({}),
  };
});

import Sidebar from "../Sidebar";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("shows the session list even when refreshes arrive faster than it loads", async () => {
  render(<Sidebar />);
  for (let i = 0; i < 12; i++) {
    await act(async () => {
      emit("refresh", undefined);
      await vi.advanceTimersByTimeAsync(500);
    });
  }
  expect(screen.getByText("Loaded chat")).toBeInTheDocument();
  expect(screen.queryByText("Loading…")).not.toBeInTheDocument();
});

it("fetches only the chats that changed once the list is loaded", async () => {
  render(<Sidebar />);
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  calls.all = 0;
  await act(async () => {
    emit("refresh", "s1");
    await vi.advanceTimersByTimeAsync(3000);
    emit("refresh", "s2");
    await vi.advanceTimersByTimeAsync(3000);
  });
  expect(calls.all).toBe(0);
  expect(calls.ids).toEqual([["s1"], ["s2"]]);
  expect(screen.getByText("Updated s1")).toBeInTheDocument();
  expect(screen.getByText("Updated s2")).toBeInTheDocument();
  expect(screen.queryByText("Loaded chat")).not.toBeInTheDocument();
});

it("shows the newest chats before the whole list has loaded", async () => {
  calls.recent = [{ id: "r1", project_id: "p", file_path: "/x/projects/p/r1.jsonl", title: "Newest chat",
    updated_at: "2026-01-02T00:00:00Z", provider: "claude" }];
  render(<Sidebar />);
  await act(async () => { await vi.advanceTimersByTimeAsync(SESSIONS_MS / 2); });
  expect(screen.getByText("Newest chat")).toBeInTheDocument();
  expect(screen.queryByText("Loading…")).not.toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(SESSIONS_MS); });
  expect(screen.getByText("Loaded chat")).toBeInTheDocument();
});
