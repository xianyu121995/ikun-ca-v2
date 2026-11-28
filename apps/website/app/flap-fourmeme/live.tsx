'use client';

import { useEffect, useRef, useState } from "react";
import { useSiteVoice } from "../../components/voice-context";
import { alertSpeechText, createAlertVoiceGate, flapVoiceEnabled, flapVoiceStorageKey, type FeedLoad, type ModeAlert, type ModeWatchFeed } from "../../lib/mode-watch-feed";
import { ModeWatchBoard } from "./board";

const FEED_PATH = "/api/v1/mode-watch/feed";

function readFlapVoice(userId: string | null): string | null {
  try { return window.localStorage.getItem(flapVoiceStorageKey(userId)); } catch { return null; }
}

function writeFlapVoice(userId: string | null, value: "on" | "off") {
  try { window.localStorage.setItem(flapVoiceStorageKey(userId), value); } catch { /* The page still follows the in-memory choice. */ }
}

export function ModeWatchLive({ initial }: { initial: FeedLoad }) {
  const [load, setLoad] = useState<FeedLoad>(initial);
  const [choice, setChoice] = useState<"on" | "off" | "unset">("unset");
  const controller = useSiteVoice();
  // The gate lives for the whole visit. Platform filtering and a later AI note must not reset it.
  const gate = useRef(createAlertVoiceGate());
  const waiting = useRef<ModeAlert[]>([]);
  const voice = useRef(controller);
  const enabledRef = useRef(true);
  const readyRef = useRef(false);
  const userRef = useRef<string | null>(null);
  voice.current = controller;

  function speak(alerts: ModeAlert[]) {
    if (!readyRef.current || !voice.current) { waiting.current.push(...alerts); return; }
    if (!enabledRef.current) return;
    const target = voice.current;
    const again: ModeAlert[] = [];
    for (const alert of alerts) {
      const text = alertSpeechText(alert);
      if (!text || !alert.id) continue;
      if (!target.pageVoiceReady()) { again.push(alert); continue; }
      target.announceScript(alert.id, text, "page");
    }
    if (again.length) waiting.current.push(...again);
  }

  function flushWaiting() {
    const queued = waiting.current;
    waiting.current = [];
    speak(queued);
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
    if (!controller) return;
    const userId = controller.voiceUserId();
    userRef.current = userId;
    const stored = readFlapVoice(userId);
    const enabled = flapVoiceEnabled(stored);
    enabledRef.current = enabled;
    readyRef.current = true;
    setChoice(stored === "on" || stored === "off" ? stored : "unset");
    if (enabled) flushWaiting(); else waiting.current = [];
  }, [controller]);

  useEffect(() => {
    if (!controller || choice === "off") return;
    const arm = (event: Event) => {
      controller.notePageGesture(event);
      if (controller.pageVoiceReady()) flushWaiting();
    };
    document.addEventListener("click", arm, true);
    document.addEventListener("keydown", arm, true);
    return () => {
      document.removeEventListener("click", arm, true);
      document.removeEventListener("keydown", arm, true);
    };
  }, [controller, choice]);

  const voiceOn = choice !== "off";
  return <ModeWatchBoard load={load} toolbar={<button type="button" className="ff-voice" aria-pressed={voiceOn} onClick={event => {
    const next = voiceOn ? "off" : "on";
    writeFlapVoice(userRef.current, next);
    enabledRef.current = next === "on";
    readyRef.current = true;
    setChoice(next);
    if (next === "on") { controller?.notePageGesture(event.nativeEvent); flushWaiting(); } else waiting.current = [];
  }}>{voiceOn ? "本页语音开" : "本页语音关"}</button>} />;
}
