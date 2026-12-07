'use client';

import { useEffect, useRef, useState } from "react";
import { useSiteVoice } from "../../components/voice-context";
import {
  browserVoiceStorage,
  flapVoiceCanAnnounce,
  hasGlobalVoiceOptOut,
  readFlapVoiceChoice,
  readGlobalVoiceEnabled,
  setFlapVoicePagePolicy,
  shouldDefaultFlapVoiceOn,
  userIdFromVoicePreferenceKey,
  writeFlapVoiceChoice,
} from "../../lib/flap-voice-preference";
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
  const pending = useRef<ModeAlert[]>([]);
  const voice = useRef(controller);
  voice.current = controller;

  function speak(alerts: ModeAlert[]) {
    const target = voice.current;
    // Do not call announceScript until voice can actually speak; it would burn the alert id.
    if (!target || !flapVoiceCanAnnounce(target.getSnapshot())) {
      pending.current.push(...alerts);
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
    const flush = () => {
      if (!flapVoiceCanAnnounce(controller.getSnapshot()) || !pending.current.length) return;
      const queued = pending.current;
      pending.current = [];
      speak(queued);
    };
    flush();
    return controller.subscribe(flush);
  }, [controller]);

  useEffect(() => {
    if (!controller) return;
    const storage = browserVoiceStorage();
    const userId = userIdFromVoicePreferenceKey(controller.preferenceKey());
    if (!userId) return;
    const pageChoice = readFlapVoiceChoice(storage, userId);
    const wantOn = shouldDefaultFlapVoiceOn({
      pageChoice,
      globalOptOut: hasGlobalVoiceOptOut(storage, userId),
      globalEnabled: readGlobalVoiceEnabled(storage, userId),
    });
    const sessionOnly = wantOn && readGlobalVoiceEnabled(storage, userId) !== true;
    let applied = false;
    if (sessionOnly) {
      setFlapVoicePagePolicy({ sessionOnlyDefaultOn: true });
      applied = controller.preferEnabledInSession();
    } else {
      setFlapVoicePagePolicy({ sessionOnlyDefaultOn: false });
    }
    let wasEnabled = controller.getSnapshot().enabled;
    let wasArmed = controller.getSnapshot().armed;
    const unsubscribe = controller.subscribe(() => {
      const snapshot = controller.getSnapshot();
      if (snapshot.status === "signed-out") return;
      if (!wasArmed && snapshot.armed && snapshot.enabled) writeFlapVoiceChoice(storage, userId, "on");
      if (wasEnabled && !snapshot.enabled) writeFlapVoiceChoice(storage, userId, "off");
      wasEnabled = snapshot.enabled;
      wasArmed = snapshot.armed;
    });
    return () => {
      unsubscribe();
      setFlapVoicePagePolicy({ sessionOnlyDefaultOn: false });
      if (applied) controller.revertSessionEnabledPreference();
    };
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
