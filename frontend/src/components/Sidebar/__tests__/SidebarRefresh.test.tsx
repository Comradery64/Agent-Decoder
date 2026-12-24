import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { emit } from "../../../utils/events";

const SESSIONS_MS = 1500;

vi.mock("../../../api/client", () => {
  const session = {
    id: "s1", project_id: "p", file_path: "/x/projects/p/s1.jsonl", title: "Loaded chat",
    custom_title: null, updated_at: "2026-01-01T00:00:00Z", provider: "claude",
  };
  const replies: Record<string, () => Promise<unknown>> = {
    getAllSessions: () => new Promise((r) => setTimeout(() => r([session]), SESSIONS_MS)),
    getProjects: async () => [{ id: "p", display_name: "a/p", session_count: 1 }],
    getProfiles: async () => ({ profiles: [], active_profile_id: null }),
  };
  return {
    api: new Proxy({}, { get: (_t, k: string) => replies[k] ?? (async () => ({})) }),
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
