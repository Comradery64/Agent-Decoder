import React, { useState, useEffect, useRef } from "react";
import { useChatSearch } from "../../utils/useChatSearch";
import { SearchResults } from "../ui/SearchResults";

export function DashboardSearch() {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const search = useChatSearch(query);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onMouseDown);
    return () => window.removeEventListener("mousedown", onMouseDown);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (search.handleKey(e) || e.key !== "Escape") return;
    if (query) {
      setQuery("");
    } else {
      inputRef.current?.blur();
      setOpen(false);
    }
  };

  const showDropdown = open && query.length > 0;

  return (
    <div
      ref={containerRef}
      style={{
        position: "relative",
        width: "100%",
        maxWidth: "520px",
        alignSelf: "center",
      }}
    >
      <div
        onClick={() => inputRef.current?.focus()}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          padding: "11px 14px",
          background: "var(--bg-tool-block)",
          border: "1px solid var(--border-subtle)",
          borderRadius: "var(--radius-md)",
          transition: "border-color 0.15s",
          cursor: "text",
        }}
        onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--border-default)"; }}
        onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border-subtle)"; }}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, opacity: 0.6, color: "var(--text-secondary)" }}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={'Search sessions, messages, code…  "phrase"  -exclude'}
          style={{
            flex: 1,
            border: "none",
            outline: "none",
            background: "transparent",
            fontSize: "13.5px",
            color: "var(--text-primary)",
            fontFamily: "inherit",
            minWidth: 0,
          }}
        />
        {search.loading && (
          <span style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>Searching…</span>
        )}
      </div>

      {showDropdown && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            left: 0,
            right: 0,
            background: "var(--bg-modal)",
            border: "1px solid var(--border-subtle)",
            borderRadius: "var(--radius-md)",
            boxShadow: "var(--shadow-lg)",
            overflow: "hidden",
            zIndex: 50,
          }}
        >
          <SearchResults query={query} search={search} maxHeight="360px" />
        </div>
      )}
    </div>
  );
}
