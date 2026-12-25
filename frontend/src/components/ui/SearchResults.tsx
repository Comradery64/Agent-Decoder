import { useEffect, useRef, type CSSProperties } from "react";
import { formatRelative } from "../../utils/formatRelative";
import { renderSnippet } from "../../utils/renderSnippet";
import type { useChatSearch } from "../../utils/useChatSearch";
import { ScrollContainer } from "../ScrollContainer";

const badgeStyle: CSSProperties = {
  fontSize: "10px",
  color: "var(--text-tertiary)",
  background: "var(--bg-tool-block)",
  border: "1px solid var(--border-subtle)",
  borderRadius: "var(--radius-pill)",
  padding: "1px 6px",
  flexShrink: 0,
};

const linkButtonStyle: CSSProperties = {
  border: "none",
  background: "transparent",
  color: "var(--text-secondary)",
  fontSize: "12px",
  fontFamily: "inherit",
};

const noteStyle: CSSProperties = {
  padding: "20px 16px",
  textAlign: "center",
  fontSize: "13px",
  color: "var(--text-tertiary)",
};

/** The result list shared by the ⌘K search and the dashboard search box. */
export function SearchResults({ query, search, maxHeight }: {
  query: string;
  search: ReturnType<typeof useChatSearch>;
  maxHeight: string;
}) {
  const { results, expanded, archived, activeIndex, setActiveIndex, select, expand } = search;
  const listRef = useRef<HTMLUListElement>(null);

  // Scroll active result into view when navigating with keyboard
  useEffect(() => {
    listRef.current?.children[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  if (query.length === 0) return null;
  if (query.length < 2) return <div style={noteStyle}>Type at least 2 characters…</div>;
  const agentsButton = search.includeAgents && (
    <button
      type="button"
      onClick={search.includeAgents}
      style={{ ...linkButtonStyle, display: "block", width: "100%", padding: "10px 16px", cursor: "pointer" }}
    >
      Search agent chats too
    </button>
  );
  if (results.length === 0) {
    return search.pending ? null : <div style={noteStyle}>No results for "{query}"{agentsButton}</div>;
  }

  return (
    <ScrollContainer style={{ maxHeight, fontFamily: "var(--font-ui)" }}>
      <ul ref={listRef} role="listbox" style={{ listStyle: "none", margin: 0, padding: "8px 0" }}>
        {results.map((hit, i) => {
          const isChat = i === 0 || results[i - 1].session_id !== hit.session_id;
          const more = (hit.match_count ?? 1) - 1;
          return (
            <li
              key={hit.message_id}
              role="option"
              aria-selected={i === activeIndex}
              onClick={() => select(hit)}
              onMouseEnter={() => setActiveIndex(i)}
              style={{
                padding: isChat ? "10px 16px" : "6px 16px 6px 32px",
                cursor: "pointer",
                background: i === activeIndex ? "var(--bg-sidebar-hover)" : "transparent",
                transition: "background var(--transition-fast)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "3px", minWidth: 0 }}>
                {isChat && (
                  <span
                    style={{
                      fontSize: "13px",
                      fontWeight: 500,
                      color: "var(--text-primary)",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      flex: 1,
                    }}
                  >
                    {renderSnippet(hit.session_title ?? "Untitled")}
                  </span>
                )}
                {isChat && archived.has(hit.session_id) && <span style={badgeStyle}>archived</span>}
                {hit.source === "ephemeral" && (
                  <span
                    aria-label={`Ephemeral ${hit.kind ?? "message"}`}
                    style={{
                      ...badgeStyle,
                      color: "var(--accent-orange)",
                      background: "var(--accent-orange-subtle)",
                      border: "1px solid var(--border-accent)",
                      fontWeight: 600,
                    }}
                  >
                    {hit.kind?.toUpperCase() ?? "EPHEMERAL"}
                  </span>
                )}
                {hit.timestamp && (
                  <span style={{ fontSize: "11px", color: "var(--text-tertiary)", flexShrink: 0 }}>
                    {formatRelative(hit.timestamp)}
                  </span>
                )}
              </div>
              <div
                style={{
                  fontSize: "12px",
                  color: "var(--text-secondary)",
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                  lineHeight: 1.4,
                }}
              >
                {renderSnippet(hit.snippet)}
              </div>
              {isChat && more > 0 && !expanded[hit.session_id] && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); expand(hit); }}
                  style={{ ...linkButtonStyle, padding: "4px 0 0", cursor: "pointer" }}
                >
                  {more} more {more === 1 ? "match" : "matches"} in this chat
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {search.hasMore && (
        <button
          type="button"
          onClick={search.loadMore}
          disabled={search.loadingMore}
          style={{ ...linkButtonStyle, display: "block", width: "100%", padding: "10px 16px", cursor: search.loadingMore ? "default" : "pointer" }}
        >
          {search.loadingMore ? "Loading…" : "Load more"}
        </button>
      )}
      {agentsButton}
    </ScrollContainer>
  );
}
