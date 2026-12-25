import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render } from "@testing-library/react";
import type { Message, SessionDetail } from "../../../api/types";
import { useAppStore } from "../../../store";

const messages: Message[] = Array.from({ length: 100 }, (_, i) => ({
  id: `m${i}`, session_id: "s1", parent_id: null, role: "user",
  content_blocks: [{ type: "text", text: `message ${i}` }],
  timestamp: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(), model: null,
  is_sidechain: false, is_meta: false, cwd: null, git_branch: null,
  source_tool_assistant_uuid: null, usage: null,
}));
const detail = { id: "s1", messages, updated_at: "x", provider: "claude" } as unknown as SessionDetail;

const shown = vi.hoisted(() => ({ detail: null as SessionDetail | null }));

vi.mock("../hooks/useSessionDetail", () => ({
  useSessionDetail: () => ({ detail: shown.detail ?? detail, ephemerals: [] }),
  isSessionActive: () => false,
}));

const { default: MessageList } = await import("../MessageList");

const anchors = (c: HTMLElement) =>
  [...c.querySelectorAll<HTMLElement>(".turn-anchor")].map((e) => e.dataset.messageId);

describe("MessageList history window", () => {
  beforeEach(() => useAppStore.setState({ pendingScrollMessageId: null }));

  it("renders only the newest 40 turns on open", () => {
    const { container } = render(<MessageList sessionId="s1" />);
    const ids = anchors(container);
    expect(ids).toHaveLength(40);
    expect(ids[0]).toBe("m60");
    expect(ids[39]).toBe("m99");
  });

  it("widens the window to reach a jump target above it", () => {
    const { container } = render(<MessageList sessionId="s1" />);
    act(() => useAppStore.setState({ pendingScrollMessageId: "m5" }));
    expect(anchors(container)).toContain("m5");
    expect(anchors(container).slice(-1)[0]).toBe("m99");
  });

  it("keeps the same turns on screen when the older part of a long chat arrives", () => {
    shown.detail = { ...detail, messages: messages.slice(50), total_message_count: 100 };
    const { container, rerender } = render(<MessageList sessionId="s1" />);
    expect(anchors(container)[0]).toBe("m60");
    shown.detail = null;
    rerender(<MessageList sessionId="s1" recaps={[]} />);
    expect(anchors(container)).toHaveLength(40);
    expect(anchors(container)[0]).toBe("m60");
  });
});
