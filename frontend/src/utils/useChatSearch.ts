import { useCallback, useEffect, useState } from "react";
import type { SearchHit } from "../api/types";
import { api } from "../api/client";
import { getCached, fetchSession } from "../api/sessionCache";
import { navigateTo } from "../router";
import { useAppStore } from "../store";
import { useArchivedSet } from "./sessionMeta";
import { useDebounce } from "./useDebounce";

const PAGE_SIZE = 50;

/** Message search with one result per chat; a chat's other matches load on request. */
export function useChatSearch(query: string, onNavigate?: () => void) {
  const setPendingScrollMessageId = useAppStore((s) => s.setPendingScrollMessageId);
  const [chats, setChats] = useState<SearchHit[]>([]);
  const [expanded, setExpanded] = useState<Record<string, SearchHit[]>>({});
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const archived = useArchivedSet();
  const debouncedQuery = useDebounce(query, 120);
  const hideAgentChats = useAppStore((s) => s.hideAgentChats);
  const [withAgents, setWithAgents] = useState(false);
  const agents = withAgents || !hideAgentChats;

  useEffect(() => {
    setExpanded({});
    if (debouncedQuery.length < 2) {
      setChats([]);
      setHasMore(false);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .searchChats(debouncedQuery, agents, PAGE_SIZE)
      .catch(() => [] as SearchHit[])
      .then((data) => {
        if (cancelled) return;
        setChats(data);
        setHasMore(data.length === PAGE_SIZE);
        setActiveIndex(0);
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [debouncedQuery, agents]);

  const loadMore = useCallback(() => {
    if (loadingMore) return;
    setLoadingMore(true);
    api
      .searchChats(debouncedQuery, agents, PAGE_SIZE, chats.length)
      .then((data) => {
        setChats((prev) => [...prev, ...data]);
        setHasMore(data.length === PAGE_SIZE);
      })
      .catch(() => setHasMore(false))
      .finally(() => setLoadingMore(false));
  }, [debouncedQuery, agents, chats.length, loadingMore]);

  const expand = useCallback((hit: SearchHit) => {
    api
      .search(`${debouncedQuery} session:${hit.session_id}`)
      .then((data) => setExpanded((prev) => ({
        ...prev,
        [hit.session_id]: data.filter((h) => h.message_id !== hit.message_id),
      })))
      .catch(() => {});
  }, [debouncedQuery]);

  const select = useCallback((hit: SearchHit) => {
    // If the session is archived, unarchive it so it surfaces in the sidebar
    if (archived.has(hit.session_id)) archived.remove(hit.session_id);
    setPendingScrollMessageId(hit.message_id, /<b>(.*?)<\/b>/s.exec(hit.snippet)?.[1]);
    const navigate = () => { navigateTo(`/chat/${hit.session_id}`); onNavigate?.(); };
    // Load first so the chat paints at once instead of flashing a spinner; on
    // error navigate anyway and let MessageList retry.
    if (getCached(hit.session_id)) navigate();
    else fetchSession(hit.session_id, api.getSession).then(navigate, navigate);
  }, [archived, setPendingScrollMessageId, onNavigate]);

  const results = chats.flatMap((hit) => [hit, ...(expanded[hit.session_id] ?? [])]);

  /** Arrow keys and Enter; returns true when it used the key. */
  const handleKey = (e: React.KeyboardEvent): boolean => {
    if (e.key === "ArrowDown") {
      setActiveIndex((i) => Math.min(i + 1, Math.max(results.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && results[activeIndex]) {
      select(results[activeIndex]);
    } else {
      return false;
    }
    e.preventDefault();
    return true;
  };

  return {
    results, expanded, archived, loading, loadingMore, hasMore, activeIndex,
    /** Set while agent chats are left out: searches them too. */
    includeAgents: agents ? undefined : () => setWithAgents(true),
    setActiveIndex, loadMore, expand, select, handleKey,
    // The debounce hasn't caught up yet: "no results" would be premature.
    pending: loading || query !== debouncedQuery,
  };
}
