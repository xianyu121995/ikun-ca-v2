'use client';

import { useEffect, useRef, useState } from "react";
import { useSiteVoice } from "../../components/voice-context";
import { alertSpeechText, createAlertVoiceGate, type FeedLoad, type ModeAlert, type ModeWatchFeed } from "../../lib/mode-watch-feed";
import { ModeWatchBoard } from "./board";

const FEED_PATH = "/api/v1/mode-watch/feed";

export function ModeWatchLive({ initial }: { initial: FeedLoad }) {
  const [load, setLoad] = useState<FeedLoad>(initial);
  const controller = useSiteVoice();
  // The gate lives for the whole visit. Platform filtering is display state in the board and must not reset it.
  const gate = useRef(createAlertVoiceGate());
  const pending = useRef<ModeAlert[]>([]);
  const voice = useRef(controller);
  voice.current = controller;

  function speak(alerts: ModeAlert[]) {
    const target = voice.current;
    if (!target) { pending.current.push(...alerts); return; }
    for (const alert of alerts) {
      const text = alertSpeechText(alert);
      if (text && alert.id) target.announceScript(alert.id, text);
    }
  }

  useEffect(() => {
    if (initial.ok) gate.current.ingest(initial.feed.alerts);
    let stopped = false;
    const pull = async () => {
      try {
        const response = await fetch(FEED_PATH, { credentials: "same-origin", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
        if (stopped || response.status === 401 || response.status === 403) return;
        if (!response.ok) return;
        const envelope = await response.json() as { data?: ModeWatchFeed };
        if (stopped || !envelope.data) return;
        const next: FeedLoad = { ok: true, feed: envelope.data };
        const fresh = gate.current.ingest(next.feed.alerts);
        setLoad(next);
        speak(fresh);
      } catch { /* Keep the last snapshot; a failed poll must not replay old alerts. */ }
    };
    const timer = setInterval(() => { void pull(); }, 15000);
    void pull();
    return () => { stopped = true; clearInterval(timer); };
  }, [initial]);

  useEffect(() => {
    if (!controller || !pending.current.length) return;
    const queued = pending.current;
    pending.current = [];
    speak(queued);
  }, [controller]);

  return <ModeWatchBoard load={load} />;
}
