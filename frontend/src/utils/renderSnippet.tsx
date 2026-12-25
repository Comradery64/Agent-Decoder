import { Fragment, type ReactNode } from "react";

// Drop markup that only adds noise in a two-line preview. Snippets are cut
// mid-text, so markers are often unpaired and can't be parsed as Markdown.
function stripMarkdown(text: string): string {
  return text
    .replace(/<\/?pasted_content\b[^>]*>/g, "")
    .replace(/\[([^\]]*)\]\([^)\s]*\)/g, "$1")
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/\*\*|`+/g, "");
}

// SQLite FTS5 wraps matched terms in `<b>...</b>` tokens (configured in db.py).
// React's JSX escapes those, so they render as literal text. Split on the
// tokens and emit real <strong> nodes — no innerHTML, no sanitizer needed
// because the surrounding text is never parsed as HTML.
export function renderSnippet(snippet: string): ReactNode {
  const parts = stripMarkdown(snippet).split(/<b>|<\/b>/);
  return parts.map((part, i) =>
    i % 2 === 1 ? <strong key={i}>{part}</strong> : <Fragment key={i}>{part}</Fragment>,
  );
}
