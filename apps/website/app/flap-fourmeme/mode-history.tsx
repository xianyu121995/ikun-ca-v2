"use client";

import { useEffect, useState } from "react";
import { formatBeijing, safeHref, type ModeWatchHistory } from "../../lib/mode-watch-feed";

export function ModeHistory({ modeId }: { modeId: string }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [history, setHistory] = useState<ModeWatchHistory | null>(null);

  useEffect(() => {
    if (!open) return;
    const request = new AbortController();
    setState("loading");
    const query = new URLSearchParams({ mode_id: modeId });
    fetch("/api/v1/mode-watch/feed?" + query, {
      credentials: "same-origin", cache: "no-store", redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
    }).then(async response => {
      if (!response.ok) throw new Error("mode history");
      const { data } = await response.json() as { data?: ModeWatchHistory };
      if (!data || data.mode_id !== modeId || !Array.isArray(data.evidence_timeline)) throw new Error("mode history");
      if (request.signal.aborted) return;
      setHistory(data);
      setState("ready");
    }).catch(() => {
      if (!request.signal.aborted) setState("error");
    });
    return () => request.abort();
  }, [modeId, open]);

  return <details onToggle={event => {
    if (event.target === event.currentTarget) setOpen(event.currentTarget.open);
  }}>
    <summary>历史证据</summary>
    {open && state === "loading" && <p role="status">正在读取历史证据…</p>}
    {open && state === "error" && <p role="status">暂时读不到历史证据，合上再打开可以重试。</p>}
    {open && state === "ready" && history && (history.evidence_timeline.length ? <ul>
      {history.evidence_timeline.map((item, index) => {
        const href = safeHref(item.url);
        const source = item.source || "来源";
        return <li key={index}>
          {item.observed_at && <time dateTime={item.observed_at}>{formatBeijing(item.observed_at)} </time>}
          {href ? <a href={href} rel="noreferrer">{source}</a> : source}
          {item.reverted ? "（已撤回）" : ""}{item.description ? ` · ${item.description}` : ""}
        </li>;
      })}
    </ul> : <p>暂无历史证据。</p>)}
  </details>;
}
