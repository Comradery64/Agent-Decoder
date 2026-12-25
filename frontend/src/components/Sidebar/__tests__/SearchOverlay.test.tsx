import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import SearchOverlay from "../SearchOverlay";
import { api } from "../../../api/client";

describe("SearchOverlay", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, "getAllSessions").mockResolvedValue([]);
  });

  it("renders visible provenance for ephemeral /btw hits", async () => {
    vi.spyOn(api, "searchChats").mockResolvedValue([
      {
        message_id: "e-1",
        session_id: "s-1",
        project_id: "p-1",
        role: "assistant",
        session_title: "Test Session",
        timestamp: "2026-06-04T00:00:00+00:00",
        snippet: "answer said four",
        source: "ephemeral",
        kind: "btw",
        responds_to: 1,
      },
    ]);

    render(<SearchOverlay />);

    fireEvent.change(screen.getByPlaceholderText(/search conversations/i), {
      target: { value: "four" },
    });

    await waitFor(() => {
      expect(screen.getByLabelText(/ephemeral btw/i)).toBeInTheDocument();
    });
    expect(screen.getByText("BTW")).toBeInTheDocument();
  });

  it("shows a chat once and lists its other matches on request", async () => {
    const hit = (id: string, extra = {}) => ({
      message_id: id, session_id: "s-1", project_id: "p-1", role: "user",
      session_title: "Server chat", timestamp: null,
      snippet: `**${id}** \`<b>server</b>\` [docs](https://x.y)`, ...extra,
    });
    vi.spyOn(api, "searchChats").mockResolvedValue([hit("new", { match_count: 2 })]);
    const search = vi.spyOn(api, "search").mockResolvedValue([hit("new"), hit("old")]);

    render(<SearchOverlay />);
    fireEvent.change(screen.getByPlaceholderText(/search conversations/i), { target: { value: "server" } });
    fireEvent.click(await screen.findByRole("button", { name: "1 more match in this chat" }));

    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2));
    expect(search).toHaveBeenCalledWith("server session:s-1");
    expect(screen.getAllByText("Server chat")).toHaveLength(1);
    // Markdown markers are dropped, the match stays bold.
    expect(screen.getAllByRole("option")[1]).toHaveTextContent(/^old server docs$/);
  });
});
