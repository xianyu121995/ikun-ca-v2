'use client';

import { useEffect, useRef, useState } from "react";
import { VOICE_LIMITS } from "@ikun/ui";
import { useSiteVoice } from "../../components/voice-context";
import { flapVoiceCanAnnounce } from "../../lib/flap-voice-preference";
import { alertSpeechText, createAlertVoiceGate, type FeedLoad, type FlapAlertGroupId, type FourAlertGroupId, type ModeAlert, type ModeWatchFeed, type PlatformFilter } from "../../lib/mode-watch-feed";
import { ModeWatchBoard } from "./board";

const FEED_PATH = "/api/v1/mode-watch/feed";

export function ModeWatchLive({ initial }: { initial: FeedLoad }) {
  const [load, setLoad] = useState<FeedLoad>(initial);
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>("all");
  const [flapAlertGroup, setFlapAlertGroup] = useState<FlapAlertGroupId>();
  const [fourAlertGroup, setFourAlertGroup] = useState<FourAlertGroupId>();
  const controller = useSiteVoice();
  const gate = useRef(createAlertVoiceGate());
  const pending = useRef<{ alert: ModeAlert; expires: number }[]>([]);
  const voice = useRef(controller);
  voice.current = controller;

  function speak(alerts: ModeAlert[]) {
    const target = voice.current;
    const state = target?.getSnapshot();
    if (!target || !state?.enabled || state.status === "quiet-hours") return;
    if (!flapVoiceCanAnnounce(state)) {
      const now = performance.now();
      const waiting = pending.current.filter(item => item.expires > now);
      const incoming = alerts.slice(-VOICE_LIMITS.queue).map(alert => ({ alert, expires: now + VOICE_LIMITS.ttlMs }));
      pending.current = [...waiting, ...incoming].slice(-VOICE_LIMITS.queue);
      return;
    }
    for (const alert of alerts) {
      const text = alertSpeechText(alert);
      if (text) target.announceScript(alert.id as string, text);
    }
  }

  useEffect(() => {
    if (initial.ok) gate.current.ingest(initial.feed.alerts);
    let stopped = false;
    let etag: string | null = null;
    const pull = async () => {
      try {
        const response = await fetch(FEED_PATH, {
          credentials: "same-origin", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
          headers: etag ? { "If-None-Match": etag } : undefined,
        });
        if (stopped || response.status === 401 || response.status === 403) return;
        if (!response.ok) return;
        const envelope = await response.json() as { data?: ModeWatchFeed };
        if (stopped || !envelope.data) return;
        etag = response.headers.get("etag");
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
    if (!controller) return;
    const flush = () => {
      const state = controller.getSnapshot();
      if (!state.enabled || state.status === "quiet-hours") pending.current = [];
      if (!flapVoiceCanAnnounce(state) || !pending.current.length) return;
      const queued = pending.current;
      pending.current = [];
      const now = performance.now();
      speak(queued.filter(item => item.expires > now).map(item => item.alert));
    };
    flush();
    return controller.subscribe(flush);
  }, [controller]);

  return <ModeWatchBoard
    load={load}
    platformFilter={platformFilter}
    onPlatformFilterChange={setPlatformFilter}
    flapAlertGroup={flapAlertGroup}
    onFlapAlertGroupChange={setFlapAlertGroup}
    fourAlertGroup={fourAlertGroup}
    onFourAlertGroupChange={setFourAlertGroup}
  />;
}
