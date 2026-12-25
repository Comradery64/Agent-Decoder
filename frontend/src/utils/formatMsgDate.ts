// One shared formatter: toLocaleString() builds a new one per call, which added
// up to a noticeable part of opening a chat.
const FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

export function formatMsgDate(ts: string | null): string {
  if (!ts) return "";
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? "" : FORMAT.format(d);
}
