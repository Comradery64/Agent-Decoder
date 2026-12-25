import { useState, useEffect, useRef } from "react";
import { useAppStore } from "../../store";
import { useChatSearch } from "../../utils/useChatSearch";
import { SearchResults } from "../ui/SearchResults";

export default function SearchOverlay() {
  const closeSearch = useAppStore((s) => s.closeSearch);
  const [query, setQuery] = useState("");
  const search = useChatSearch(query, closeSearch);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  // Auto-focus on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Close on Escape, trap Tab within dialog
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { closeSearch(); return; }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'input, button, [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeSearch]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search conversations"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        background: "var(--bg-modal-overlay)",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        paddingTop: "180px",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) closeSearch();
      }}
    >
      <div
        ref={dialogRef}
        style={{
          width: "100%",
          maxWidth: "600px",
          background: "var(--bg-modal)",
          borderRadius: "var(--radius-lg)",
          boxShadow: "var(--shadow-lg)",
          overflow: "hidden",
          margin: "0 16px",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Input */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            padding: "16px",
            borderBottom:
              search.results.length > 0 || search.loading
                ? "1px solid var(--border-subtle)"
                : "none",
            gap: "12px",
          }}
        >
          <span style={{ fontSize: "16px", color: "var(--text-tertiary)" }}>⌕</span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={search.handleKey}
            placeholder={'Search conversations…  "phrase"  -exclude  role:user'}
            style={{
              flex: 1,
              border: "none",
              outline: "none",
              background: "transparent",
              fontSize: "15px",
              color: "var(--text-primary)",
              fontFamily: "var(--font-ui)",
            }}
          />
          {search.loading && (
            <span style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>
              Searching…
            </span>
          )}
          <kbd
            onClick={closeSearch}
            style={{
              fontSize: "11px",
              color: "var(--text-tertiary)",
              background: "var(--bg-tool-block)",
              border: "1px solid var(--border-default)",
              borderRadius: "4px",
              padding: "2px 6px",
              cursor: "pointer",
              fontFamily: "var(--font-ui)",
            }}
          >
            Esc
          </kbd>
        </div>

        <SearchResults query={query} search={search} maxHeight="400px" />
      </div>
    </div>
  );
}
