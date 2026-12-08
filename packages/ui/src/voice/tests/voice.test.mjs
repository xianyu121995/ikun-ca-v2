import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TrackingVoiceController } from "../controller.ts";
import { candidateFromFrame, isVoiceQuietHours, nextVoiceBoundaryMs, VOICE_LIMITS } from "../validation.ts";
import { voicePreferenceKey } from "../preferences.ts";
import { createWebSpeechPort, bindVoiceBrowserLifecycle } from "../browser.ts";
import { VoiceControls } from "../controls.tsx";
import { FakeClock, MockSpeech, MemoryStorage, frame, metadata, session, initialTime, uuid, flush, gesture } from "./helpers.mjs";

function fixture(options = {}) {
  const clock = options.clock ?? new FakeClock(), speech = options.speech ?? new MockSpeech(), storage = options.storage ?? new MemoryStorage();
  const resolved = [];
  const resolveMetadata = options.resolveMetadata ?? (async (candidate, context) => { resolved.push({ candidate, context }); return metadata(candidate); });
  const voice = new TrackingVoiceController({ speech, storage, clock, resolveMetadata });
  const identity = options.session ?? session;
  voice.setSession(identity); voice.setStreamConnected(true, identity);
  return { clock, speech, storage, voice, resolved, identity, enable: () => voice.enableFromGesture(gesture), send: (n = 1, patch = {}, outer = {}) => voice.consume(frame(n, clock.now(), patch, outer), identity) };
}

test("defaults off, rejects invalid session and requires a real gesture on every page", async () => {
  const f = fixture(); assert.equal(f.voice.getSnapshot().status, "off"); assert.equal(f.send(), false); assert.equal(f.resolved.length, 0);
  assert.equal(f.voice.enableFromGesture({ isTrusted: false }), false); assert.equal(f.send(2), false);
  f.voice.setSession({ ...session, user_id: "" }); assert.equal(f.voice.getSnapshot().status, "signed-out");
  assert.equal(f.enable(), false); f.voice.destroy();
});
for (const role of ["user", "superadmin"]) for (const kind of ["original", "quote"]) {
  test(`${role} may enable personal voice for ${kind}, independently of business write permission`, async () => {
    const f = fixture({ session: { ...session, role } }); assert.equal(f.enable(), true); assert.equal(f.send(1, { tweet_kind: kind, text: "NEVER SPEAK THIS", x_handle: "not_a_note", name: "not_a_note", raw: { secret: "none" } }), true);
    await flush(); assert.deepEqual(f.speech.calls, ["真实项目名称，A级。"]);
    assert.deepEqual(Object.keys(f.resolved[0].candidate).sort(), ["event_id", "activity_id", "subscription_id", "project_id", "tweet_kind", "received_at"].sort());
    assert.equal(f.resolved[0].context.role, role); assert.equal(f.voice.getSnapshot().status, "speaking"); f.speech.end(); assert.equal(f.voice.getSnapshot().status, "ready"); f.voice.destroy();
  });
}
for (const rating of ["S", "A", "B"]) test(`only verified project name plus current ${rating} rating are spoken`, async () => {
  const f = fixture({ resolveMetadata: async c => metadata(c, { rating, project_name: "  真实\n项目  " }) }); f.enable(); f.send(); await flush(); assert.deepEqual(f.speech.calls, [`真实 项目，${rating}级。`]); f.voice.destroy();
});
test("C/D/null/missing and invalid metadata never fall back to event name, handle or rating", async () => {
  const patches = [{ rating: "C" }, { rating: "D" }, { rating: null }, { rating: undefined }, { rating: 90 }, { project_name: "" }, { project_name: " \n\t" }, { project_name: "\u200b" }, { project_name: "\u202e备注" }, { project_name: 2 }, { project_name: "a".repeat(4001) }, { project_name: undefined, notes: "旧备注不能代替名称" }, { subscription_revision: 0 }, { subscription_revision: "1" }, { project_revision: -1 }, { project_revision: NaN }, { project_revision: Infinity }, { subscription_id: "sub_" + uuid(2) }, { project_id: "prj_" + uuid(2) }];
  for (const patch of patches) { const f = fixture({ resolveMetadata: async c => metadata(c, patch) }); f.enable(); f.send(1, { notes: "不可回退", rating: "S", name: "不可回退" }); await flush(); assert.equal(f.speech.calls.length, 0, JSON.stringify(patch)); f.voice.destroy(); }
});
test("failed/null HTTP wrappers are not accepted as verified metadata; resolver throw is isolated", async () => {
  for (const value of [null, { ok: true, data: metadata(frame().data) }, { error: { code: "NOT_FOUND" } }]) { const f = fixture({ resolveMetadata: async () => value }); f.enable(); f.send(); await flush(); assert.equal(f.speech.calls.length, 0); f.voice.destroy(); }
  const f = fixture({ resolveMetadata: async () => { throw Error("private response must not be logged"); } }); f.enable(); f.send(); await flush(); assert.equal(f.voice.getSnapshot().status, "ready"); assert.equal(f.speech.calls.length, 0); f.voice.destroy();
});
test("strict event parser accepts UUIDv5 activities and rejects other types, origins and unreliable fields", () => {
  assert.ok(candidateFromFrame(frame())); assert.ok(candidateFromFrame(frame(2, initialTime, { activity_id: "act_" + uuid(2, 4) })));
  const patches = [{ tweet_kind: "reply" }, { tweet_kind: "retweet" }, { tweet_kind: "unknown" }, { tweet_kind: null }, { source: "rest" }, { source: "rest_recovery" }, { source: "unknown" }, { source: undefined }, { replay: true }, { replay: undefined }, { is_live_new: false }, { is_live_new: 1 }, { received_at: "2026-02-31T10:00:00Z" }, { received_at: "invalid" }, { received_at: "2026-10-16T12:00:00+08:00" }, { activity_id: "bad" }, { subscription_id: "sub_" + uuid(1, 5) }, { project_id: "bad" }];
  for (const patch of patches) assert.equal(candidateFromFrame(frame(1, initialTime, patch)), null, JSON.stringify(patch));
  for (const delivery of ["history", "replay", "rest", undefined]) assert.equal(candidateFromFrame(frame(1, initialTime, {}, { delivery })), null);
  for (const type of ["tracking.feed.activity.updated.v1", "tracking.activity.created", "hunter.discovery.created", "message"]) assert.equal(candidateFromFrame(frame(1, initialTime, {}, { type })), null);
  assert.equal(candidateFromFrame(frame(1, initialTime, {}, { event_id: "missing" })), null);
});
test("invalid delivery and server replay flags never reach metadata", async () => {
  const f = fixture(); f.enable();
  for (const delivery of ["history", "replay", "rest"]) assert.equal(f.send(3, {}, { delivery }), false);
  assert.equal(f.send(4, { replay: true }), false); await flush(); assert.equal(f.resolved.length, 0); f.voice.destroy();
});
for (const [label, offset] of [["one second slow", -1000], ["one minute fast", 60000], ["ten minutes slow", -600000]]) {
  test(`fresh live events speak with browser clock ${label}; replay and duplicates stay silent`, async () => {
    const clock = new FakeClock(); clock.time += offset;
    const f = fixture({clock}); f.enable();
    const live = frame(1, initialTime);
    assert.equal(f.voice.consume(live, f.identity), true);
    await flush(); assert.deepEqual(f.speech.calls, ["真实项目名称，A级。"]); f.speech.end();
    assert.equal(f.voice.consume(live, f.identity), false);
    assert.equal(f.voice.consume(frame(2, initialTime, {activity_id:live.data.activity_id}), f.identity), false);
    assert.equal(f.voice.consume(frame(3, initialTime, {replay:true,is_live_new:false}), f.identity), false);
    await flush(); assert.equal(f.speech.calls.length, 1); f.voice.destroy();
  });
}
test("server timestamps do not bound arrival freshness, including after reconnect", async () => {
  const f = fixture(); f.enable();
  assert.equal(f.voice.consume(frame(1, initialTime - 86400000), f.identity), true);
  await flush(); f.speech.end();
  f.voice.setStreamConnected(false,session); f.clock.advance(1000); f.voice.setStreamConnected(true,session);
  assert.equal(f.voice.resumeAfterReconnect(session,true), true);
  assert.equal(f.voice.consume(frame(2, initialTime + 86400000), f.identity), true);
  await flush(); assert.equal(f.speech.calls.length, 2); f.voice.destroy();
});
test("wall clock changes cannot expire or rejuvenate locally arrived work", async () => {
  const f = fixture(); f.voice.setQuietHours({enabled:false,start:22,end:8}); f.enable();
  f.send(1); f.send(2); await flush();
  f.clock.time += 3600000; f.voice.tick();
  assert.equal(f.voice.getSnapshot().queued,2);
  f.clock.time -= 7200000; f.clock.elapseWithoutTimers(30001);
  f.speech.end(); await flush();
  assert.equal(f.voice.getSnapshot().queued,0); assert.equal(f.speech.calls.length,1); f.voice.destroy();
});
test("an event waiting thirty seconds after browser arrival cannot start speaking", async () => {
  const f = fixture(); f.enable(); f.send(1); await flush();
  f.clock.elapseWithoutTimers(29000); f.send(2);
  // The second event gets its own arrival-based budget, not the first event's deadline.
  f.clock.elapseWithoutTimers(29999); f.speech.end(); await flush();
  assert.equal(f.speech.calls.length,2); f.voice.destroy();
  const expired = fixture(); expired.enable(); expired.send(1); expired.send(2); await flush();
  expired.clock.elapseWithoutTimers(30000); expired.speech.end(); await flush();
  assert.equal(expired.speech.calls.length,1); assert.equal(expired.voice.getSnapshot().queued,0); expired.voice.destroy();
});
test("both stable event and activity IDs deduplicate before and after completion", async () => {
  const f = fixture(); f.enable(); assert.equal(f.send(), true); await flush(); f.speech.end();
  assert.equal(f.send(1, { activity_id: "act_" + uuid(2, 5) }), false);
  assert.equal(f.send(2, { activity_id: "act_" + uuid(1, 5) }), false);
  assert.equal(f.send(), false); await flush(); assert.equal(f.speech.calls.length, 1); f.voice.destroy();
});
test("disable, per-subscription off, logout, revoke, user switch, disconnect, page close and destroy invalidate late metadata", async () => {
  for (const action of ["off", "subscription", "logout", "epoch", "user", "disconnect", "suspend", "destroy", "preferences"]) {
    let answer, signal;
    const f = fixture({ resolveMetadata: (c, context) => { signal = context.signal; return new Promise(resolve => { answer = () => resolve(metadata(c)); }); } });
    f.enable(); f.send(); await flush(); assert.equal(signal.aborted, false);
    if (action === "off") f.voice.disable();
    if (action === "subscription") f.voice.setSubscriptionEnabled("sub_" + uuid(1), false);
    if (action === "logout") f.voice.setSession(null);
    if (action === "epoch") f.voice.setSession({ ...session, epoch: "session-2" });
    if (action === "user") f.voice.setSession({ ...session, user_id: "usr_" + uuid(2) });
    if (action === "disconnect") f.voice.setStreamConnected(false, session);
    if (action === "suspend") f.voice.suspend();
    if (action === "destroy") f.voice.destroy();
    if (action === "preferences") f.voice.reloadPreferences();
    assert.equal(signal.aborted, true, action); answer(); await flush(); assert.equal(f.speech.calls.length, 0, action); assert.equal(f.voice.getSnapshot().queued, 0, action); f.voice.destroy();
  }
});
test("all stop actions cancel active speech immediately, including a speaking subscription switched off", async () => {
  for (const action of [f => f.voice.disable(), f => f.voice.setSession(null), f => f.voice.setSession({ ...session, epoch: "changed" }), f => f.voice.setStreamConnected(false, session), f => f.voice.setSubscriptionEnabled("sub_" + uuid(1), false), f => f.voice.suspend()]) {
    const f = fixture(); f.enable(); f.send(); await flush(); const before = f.speech.cancellations; action(f); assert.ok(f.speech.cancellations > before); assert.equal(f.speech.hooks, null); assert.equal(f.voice.getSnapshot().queued, 0); f.voice.destroy();
  }
});
test("old session callbacks cannot reconnect or inject work into a new session", async () => {
  const f = fixture(); f.enable(); f.voice.setSession({ ...session, epoch: "new" });
  f.voice.setStreamConnected(true, session); assert.equal(f.voice.getSnapshot().connected, false); assert.equal(f.send(), false); assert.equal(f.speech.calls.length, 0); f.voice.destroy();
});
test("disconnect requires a fresh gesture; server-marked replay is not spoken on reconnect", async () => {
  const f = fixture(); f.enable(); f.voice.setStreamConnected(false, session); f.clock.advance(1000); f.voice.setStreamConnected(true, session);
  assert.equal(f.voice.getSnapshot().armed, false); f.enable(); assert.equal(f.voice.consume(frame(1, initialTime, {replay:true,is_live_new:false}), session), false);
  assert.equal(f.send(2), true); await flush(); assert.equal(f.speech.calls.length, 1); f.voice.destroy();
});
test("same-page reconnect resumes prior activation, keeps account mutes and drops disconnected events", async () => {
  const f = fixture(); f.enable();
  f.voice.setSubscriptionEnabled('sub_' + uuid(2), false);
  f.voice.setStreamConnected(false, session); assert.equal(f.send(), false);
  f.clock.advance(1000); f.voice.setStreamConnected(true, session);
  assert.equal(f.voice.resumeAfterReconnect(session, false), false);
  assert.equal(f.voice.getSnapshot().armed, false);
  assert.equal(f.voice.resumeAfterReconnect(session, true), true);
  assert.equal(f.voice.getSnapshot().status, 'ready');
  assert.deepEqual(f.voice.getSnapshot().disabled_subscription_ids, ['sub_' + uuid(2)]);
  assert.equal(f.send(), false); // received during the outage: never replay
  assert.equal(f.voice.consume(frame(2, initialTime, {replay:true,is_live_new:false}), session), false);
  assert.equal(f.send(3), true); await flush(); assert.equal(f.speech.calls.length, 1); f.voice.destroy();
});
test("manual off, logout, a new session/page and lifecycle suspension cannot auto-resume", () => {
  for (const stop of [f => f.voice.disable(), f => f.voice.setSession(null),
    f => f.voice.setSession({...session, epoch:'new-page'}), f => f.voice.suspend()]) {
    const f = fixture(); f.enable(); f.voice.setStreamConnected(false, session); stop(f);
    f.voice.setStreamConnected(true, session);
    assert.equal(f.voice.resumeAfterReconnect(session, true), false); assert.equal(f.voice.getSnapshot().armed, false);
    f.voice.destroy();
  }
  const storage = new MemoryStorage(), old = fixture({storage}); old.enable(); old.voice.destroy();
  const fresh = fixture({storage}); assert.equal(fresh.voice.getSnapshot().enabled, true);
  assert.equal(fresh.voice.resumeAfterReconnect(session, true), false); fresh.voice.destroy();
});
test("reconnect respects browser rejection, availability and the current identity", async () => {
  const f = fixture(); f.enable(); f.send(); await flush(); f.speech.hooks.error("not-allowed");
  f.voice.setStreamConnected(false, session); f.voice.setStreamConnected(true, session);
  assert.equal(f.voice.resumeAfterReconnect(session, true), false); assert.equal(f.voice.getSnapshot().status, 'failed');
  f.enable(); f.voice.setStreamConnected(false, session);
  assert.equal(f.voice.resumeAfterReconnect(session, true), false);
  f.voice.setStreamConnected(true, session); f.speech.state='no-local-voice';
  assert.equal(f.voice.resumeAfterReconnect(session, true), true);
  assert.equal(f.voice.getSnapshot().status, "no-local-voice");
  assert.equal(f.send(2), false);
  f.speech.state='available'; f.speech.observer(); assert.equal(f.voice.getSnapshot().status, "ready");
  assert.equal(f.voice.resumeAfterReconnect({...session,epoch:'old'}, true), false); f.voice.destroy();
});
test("global and per-subscription disabled events are dropped and never buffered for later", async () => {
  const f = fixture(); assert.equal(f.send(), false); f.enable(); assert.equal(f.send(), false);
  f.voice.setSubscriptionEnabled("sub_" + uuid(1), false); assert.equal(f.send(2), false);
  f.voice.setSubscriptionEnabled("sub_" + uuid(1), true); assert.equal(f.send(2), false); f.send(3); await flush(); assert.equal(f.speech.calls.length, 1); f.voice.destroy();
});
test("bounded queue admits at most 20, drops overflow and expires waiting items after 30 seconds", async () => {
  const f = fixture(); f.enable(); for (let n = 1; n <= 20; n++) assert.equal(f.send(n), true); assert.equal(f.send(21), false);
  await flush(); assert.equal(f.voice.getSnapshot().queued, 20); assert.equal(f.speech.calls.length, 1);
  f.clock.elapseWithoutTimers(30_000); f.speech.end(); await flush(); assert.equal(f.voice.getSnapshot().queued, 0); assert.equal(f.speech.calls.length, 1); f.voice.destroy();
});
test("dedupe capacity is bounded without evicting live IDs; overflow cannot replay an earlier event", async () => {
  const f = fixture(); for (let n = 1; n <= 2000; n++) f.send(n); // all off: remember and discard, no metadata
  assert.equal(f.voice.events.size, VOICE_LIMITS.dedupe); assert.equal(f.voice.activities.size, VOICE_LIMITS.dedupe);
  f.enable(); assert.equal(f.send(1), false); await flush(); assert.equal(f.speech.calls.length, 0); f.voice.destroy();
});
test("metadata timeout aborts at four seconds and ignores even a successful late answer", async () => {
  let answer, signal;
  const f = fixture({ resolveMetadata: (c, context) => { signal = context.signal; return new Promise(resolve => { answer = () => resolve(metadata(c)); }); } });
  f.enable(); f.send(); await flush(); f.clock.advance(4000); assert.equal(signal.aborted, true); answer(); await flush(); assert.equal(f.speech.calls.length, 0); assert.equal(f.voice.getSnapshot().queued, 0); f.voice.destroy();
});
test("speech error and missing browser callbacks cancel that utterance without retrying it", async () => {
  for (const reason of ["unknown", "timeout"]) {
    const f = fixture();
    f.enable(); f.send(); await flush();
    if (reason === "timeout") f.clock.advance(30000); else f.speech.error();
    assert.equal(f.voice.getSnapshot().status, "failed");
    assert.equal(f.voice.getSnapshot().playback_error, reason);
    assert.equal(f.voice.getSnapshot().armed, true);
    assert.equal(f.send(), false);
    assert.equal(f.speech.calls.length, 1);
    f.voice.destroy();
  }
});
test("native queued speech that never started is cancelled when its event TTL expires", async () => {
  const f = fixture(); f.speech.startImmediately = false; f.enable(); f.send(); await flush();
  assert.equal(f.voice.getSnapshot().status, "starting"); const before = f.speech.cancellations;
  f.clock.elapseWithoutTimers(30000); f.voice.tick(); assert.ok(f.speech.cancellations > before); assert.equal(f.speech.hooks, null);
  assert.equal(f.voice.getSnapshot().playback_error, "timeout"); f.voice.destroy();
});
test("quiet time is Shanghai 22 inclusive to 08 exclusive regardless of host timezone", () => {
  for (const [at, quiet] of [["2026-10-16T13:59:59.999Z", false], ["2026-10-16T14:00:00.000Z", true], ["2026-10-16T23:59:59.999Z", true], ["2026-10-17T00:00:00.000Z", false]]) assert.equal(isVoiceQuietHours(Date.parse(at)), quiet, at);
});
test("crossing exactly 22 stops speaking and drops queued work; quiet events do not accumulate until 08", async () => {
  const clock = new FakeClock(); clock.time = Date.parse("2026-10-16T13:59:59.000Z"); const f = fixture({ clock }); f.enable(); f.send(1); f.send(2); await flush();
  clock.advance(1000); assert.equal(f.voice.getSnapshot().status, "quiet-hours"); assert.equal(f.voice.getSnapshot().queued, 0); assert.equal(f.speech.hooks, null);
  const quietFrame = frame(3, clock.now()); f.voice.consume(quietFrame, session); clock.advance(10 * 3600_000); await flush(); assert.equal(f.speech.calls.length, 1); assert.equal(f.voice.consume({...quietFrame,data:{...quietFrame.data,replay:true,is_live_new:false}}, session), false); assert.equal(f.send(4), true); await flush(); assert.equal(f.speech.calls.length, 2); f.voice.destroy();
});
test("metadata completed at 22 or a backwards wall clock cannot reopen a quiet queue", async () => {
  const clock = new FakeClock(); clock.time = Date.parse("2026-10-16T13:59:59.000Z"); let answer;
  const f = fixture({ clock, resolveMetadata: c => new Promise(resolve => { answer = () => resolve(metadata(c)); }) }); f.enable(); f.send(); await flush(); clock.advance(1000); answer(); await flush(); assert.equal(f.speech.calls.length, 0);
  clock.time -= 2000; f.voice.tick(); assert.equal(f.voice.getSnapshot().status, "quiet-hours"); f.voice.destroy();
});
test("stored preference is user-isolated, contains no project names/session/events, and never unlocks another page", async () => {
  const storage = new MemoryStorage(); const f = fixture({ storage }); f.enable(); f.voice.setSubscriptionEnabled("sub_" + uuid(2), false); f.send(); await flush();
  const raw = storage.getItem(voicePreferenceKey(session.user_id)); assert.deepEqual(Object.keys(JSON.parse(raw)).sort(), ["version", "enabled", "disabled_subscription_ids", "quiet_hours"].sort()); assert.ok(!raw.includes("真实")); assert.ok(!raw.includes(session.epoch)); f.voice.destroy();
  const otherPage = fixture({ storage }); assert.equal(otherPage.voice.getSnapshot().enabled, true); assert.equal(otherPage.voice.getSnapshot().armed, false); assert.equal(otherPage.send(), false); otherPage.voice.destroy();
  const otherUser = fixture({ storage, session: { ...session, user_id: "usr_" + uuid(2) } }); assert.equal(otherUser.voice.getSnapshot().enabled, false); assert.deepEqual(otherUser.voice.getSnapshot().disabled_subscription_ids, []); otherUser.voice.destroy();
});
test("corrupt, oversized and blocked storage honestly fall back to page-only defaults", () => {
  for (const value of ["not-json", "a".repeat(70000), JSON.stringify({ version: 1, enabled: true, disabled_subscription_ids: ["bad"] })]) { const storage = new MemoryStorage(); storage.setItem(voicePreferenceKey(session.user_id), value); const f = fixture({ storage }); assert.equal(f.voice.getSnapshot().enabled, false); f.voice.destroy(); }
  const f = fixture({ storage: { getItem() { throw Error("denied"); }, setItem() { throw Error("denied"); } } }); assert.equal(f.voice.getSnapshot().storage_available, false); assert.equal(f.enable(), true); assert.equal(f.voice.getSnapshot().storage_available, false); f.voice.destroy();
});
test("an unsupported browser cannot enable or enqueue speech", () => {
  const speech = new MockSpeech(); speech.state = "unsupported";
  const f = fixture({ speech });
  assert.equal(f.enable(), false); assert.equal(f.send(), false);
  assert.equal(f.voice.getSnapshot().status, "unsupported");
  const html = renderToStaticMarkup(createElement(VoiceControls, { controller: f.voice }));
  assert.match(html, /disabled/); assert.match(html, /不可用/); f.voice.destroy();
  assert.equal(createWebSpeechPort().availability(), "unsupported");
});
test("a gesture before local voices finish loading is remembered in the same page", () => {
  const speech = new MockSpeech(); speech.state = "no-local-voice";
  const f = fixture({ speech });
  assert.equal(f.enable(), true);
  assert.equal(f.voice.getSnapshot().status, "no-local-voice");
  assert.equal(f.voice.announceScript("before", "音色还未载入"), false);
  speech.state = "available"; speech.observer();
  assert.equal(f.voice.announceScript("after", "音色载入后的提醒"), true);
  f.voice.destroy();
});
test("local voice loss cancels playback and accepts new alerts when voices return", async () => {
  const f = fixture(); f.enable(); f.send(); await flush(); f.speech.state = "no-local-voice"; f.speech.observer(); assert.equal(f.speech.hooks, null); assert.equal(f.voice.getSnapshot().status, "no-local-voice");
  f.speech.state = "available"; f.speech.observer(); assert.equal(f.voice.getSnapshot().armed, true);
  assert.equal(f.send(2), true); await flush(); assert.equal(f.speech.calls.length, 2); f.voice.destroy();
});
test("browser adapter selects only a local voice, reports start separately, and never speaks on construction/unlock", () => {
  let spoken, cancelled = 0; const listeners = new Map();
  const local = { localService: true, lang: "zh-CN", name: "local" }, remote = { localService: false, default: true, lang: "zh-CN", name: "remote" };
  const target = { SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } }, navigator: { userActivation: { isActive: true } }, speechSynthesis: { getVoices: () => [remote, local], speak: value => { spoken = value; }, cancel: () => cancelled++, addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name) } };
  const port = createWebSpeechPort(target); assert.equal(port.availability(), "available"); assert.equal(port.isUserGesture(gesture), true); assert.equal(spoken, undefined);
  assert.equal(port.isUserGesture({ ...gesture, isTrusted: false }), false); target.navigator.userActivation.isActive = false; assert.equal(port.isUserGesture(gesture), false);
  let started = false; port.speak("真实项目名称，S级。", { start: () => { started = true; }, end() {}, error() {} }); assert.equal(spoken.voice, local); assert.equal(started, false); spoken.onstart(); assert.equal(started, true);
  port.cancel(); assert.equal(cancelled, 1); assert.equal(spoken.onstart, null);
  let failure;
  port.speak("测试", { start() {}, end() {}, error(reason) { failure = reason; } });
  spoken.onerror({ error: "audio-hardware" }); assert.equal(failure, "audio-hardware");
  target.speechSynthesis.getVoices = () => [remote]; assert.equal(port.availability(), "no-local-voice");
  const stop = port.observe(() => {}); assert.equal(listeners.size, 1); stop(); assert.equal(listeners.size, 0);
});
test("browser lifecycle cancels pagehide/freeze, reloads personal storage, and disposes all listeners", () => {
  const target = new EventTarget(); target.document = new EventTarget(); const f = fixture();
  const cleanup = bindVoiceBrowserLifecycle(f.voice, target); f.enable(); target.dispatchEvent(new Event("pagehide")); assert.equal(f.voice.getSnapshot().armed, false);
  f.voice.setStreamConnected(true, session); f.enable(); target.document.dispatchEvent(new Event("freeze")); assert.equal(f.voice.getSnapshot().armed, false);
  f.voice.setStreamConnected(true, session); f.enable(); const event = new Event("storage"); event.key = voicePreferenceKey(session.user_id); target.dispatchEvent(event); assert.equal(f.voice.getSnapshot().armed, true); cleanup(); assert.equal(f.voice.getSnapshot().status, "signed-out"); assert.equal(f.clock.timers.size, 0);
});

test("owner-configurable quiet hours: custom window, same-day window and disabled", () => {
  const at = iso => Date.parse(iso);
  const night = { enabled: true, start: 0, end: 7 };
  assert.equal(isVoiceQuietHours(at("2026-10-16T16:30:00.000Z"), night), true);   // 00:30 Shanghai
  assert.equal(isVoiceQuietHours(at("2026-10-16T23:30:00.000Z"), night), false);  // 07:30 Shanghai
  const noon = { enabled: true, start: 12, end: 14 };
  assert.equal(isVoiceQuietHours(at("2026-10-17T04:30:00.000Z"), noon), true);    // 12:30 Shanghai
  assert.equal(isVoiceQuietHours(at("2026-10-17T07:00:00.000Z"), noon), false);   // 15:00 Shanghai
  assert.equal(isVoiceQuietHours(at("2026-10-16T16:30:00.000Z"), { enabled: false, start: 22, end: 8 }), false);
  assert.equal(nextVoiceBoundaryMs(at("2026-10-17T04:30:00.000Z"), noon), 90 * 60_000);
});

test("announceScript speaks host-provided text once and does not change tweet wording", async () => {
  const f = fixture(); f.enable();
  assert.equal(f.voice.announceScript("alert-1", "  Flap 的示例玩法有新提醒。发现时间 2026-11-29 01:02:43 北京时间。  "), true);
  await flush();
  assert.deepEqual(f.speech.calls, ["Flap 的示例玩法有新提醒。发现时间 2026-11-29 01:02:43 北京时间。"]);
  assert.equal(f.resolved.length, 0);
  f.speech.end();
  assert.equal(f.voice.announceScript("alert-1", "Flap 的示例玩法有新提醒。发现时间 2026-11-29 01:02:43 北京时间。"), false);
  await flush();
  assert.equal(f.speech.calls.length, 1);
  assert.equal(f.send(), true);
  await flush();
  assert.deepEqual(f.speech.calls, [
    "Flap 的示例玩法有新提醒。发现时间 2026-11-29 01:02:43 北京时间。",
    "真实项目名称，A级。",
  ]);
  f.voice.destroy();
});

test("announceScript stays silent without a gesture and rejects empty or unsafe text", async () => {
  const f = fixture();
  assert.equal(f.voice.announceScript("alert-2", "Flap 有新提醒。"), false);
  assert.equal(f.speech.calls.length, 0);
  f.enable();
  assert.equal(f.voice.announceScript("", "Flap 有新提醒。"), false);
  assert.equal(f.voice.announceScript("alert-3", "   "), false);
  assert.equal(f.voice.announceScript("alert-4", "\u202e反向文本"), false);
  assert.equal(f.speech.calls.length, 0);
  f.voice.destroy();
});

test("a page override turns the dock on in memory without writing the shared preference", () => {
  const f = fixture();
  assert.equal(f.voice.getSnapshot().enabled, false);
  assert.equal(f.voice.getSnapshot().status, "off");
  f.voice.setPageEnabled(true);
  assert.equal(f.voice.getSnapshot().enabled, true);
  assert.equal(f.voice.getSnapshot().armed, false);
  assert.equal(f.voice.getSnapshot().status, "locked");
  assert.equal(f.storage.getItem(voicePreferenceKey(session.user_id)), null);
  f.voice.destroy();
});

test("enableFromGestureInSession arms without writing the shared preference", () => {
  const f = fixture();
  assert.equal(f.voice.enableFromGestureInSession(gesture), true);
  assert.equal(f.voice.getSnapshot().enabled, true);
  assert.equal(f.voice.getSnapshot().armed, true);
  assert.equal(f.storage.getItem(voicePreferenceKey(session.user_id)), null);
  const otherPage = fixture({ storage: f.storage });
  assert.equal(otherPage.voice.getSnapshot().enabled, false);
  otherPage.voice.destroy();
  f.voice.destroy();
});

test("leaving the page restores the shared preference even after page-only activation", () => {
  const armed = fixture();
  armed.voice.enableFromGestureInSession(gesture);
  armed.voice.setPageEnabled(null);
  assert.equal(armed.voice.getSnapshot().enabled, false);
  assert.equal(armed.voice.getSnapshot().armed, false);
  assert.equal(armed.storage.getItem(voicePreferenceKey(session.user_id)), null);
  armed.voice.destroy();
});

test("a playback error keeps the preference and gesture, and the next new alert can play", () => {
  const f = fixture();
  f.enable();
  assert.equal(f.voice.announceScript("first", "监控首条"), true);
  f.speech.hooks.error("audio-busy");
  assert.equal(f.voice.getSnapshot().playback_error, "audio-busy");
  assert.equal(f.voice.getSnapshot().armed, true);
  assert.equal(f.voice.getSnapshot().enabled, true);
  f.voice.setStreamConnected(false, session);
  f.voice.setStreamConnected(true, session);
  assert.equal(f.voice.resumeAfterReconnect(session, true), true);
  assert.equal(f.voice.announceScript("first", "监控首条"), false);
  assert.equal(f.voice.announceScript("second", "监控第二条"), true);
  f.speech.end();
  assert.deepEqual(f.speech.calls, ["监控首条", "监控第二条"]);
  assert.equal(f.voice.getSnapshot().playback_error, null);
  f.voice.destroy();
});

test("a browser permission error keeps the preference but requires a fresh trusted gesture", () => {
  const f = fixture();
  f.enable();
  f.voice.announceScript("first", "语音");
  f.speech.hooks.error("not-allowed");
  assert.equal(f.voice.getSnapshot().playback_error, "not-allowed");
  assert.equal(f.voice.getSnapshot().enabled, true);
  assert.equal(f.voice.getSnapshot().armed, false);
  assert.equal(f.voice.resumeAfterReconnect(session, true), false);
  assert.equal(f.voice.announceScript("blocked", "还不能播"), false);
  assert.equal(f.enable(), true);
  assert.equal(f.voice.announceScript("second", "下一条"), true);
  f.speech.end();
  assert.equal(f.voice.getSnapshot().playback_error, null);
  f.voice.destroy();
});

test("another tab editing quiet hours keeps this tab's activation while a mute stops it", () => {
  const storage = new MemoryStorage();
  const current = fixture({ storage });
  current.enable();
  const other = fixture({ storage });
  other.voice.setQuietHours({ enabled: false, start: 21, end: 8 });
  current.voice.reloadPreferences();
  assert.equal(current.voice.getSnapshot().armed, true);
  assert.equal(current.voice.getSnapshot().quiet_hours.start, 21);
  other.voice.disable();
  current.voice.reloadPreferences();
  assert.equal(current.voice.getSnapshot().enabled, false);
  assert.equal(current.voice.getSnapshot().armed, false);
  current.voice.destroy();
  other.voice.destroy();
});

test("the FLAP page preference overrides the shared setting across storage updates", () => {
  const storage = new MemoryStorage();
  const current = fixture({ storage });
  current.voice.setPageEnabled(true);
  assert.equal(current.voice.enableFromGestureInSession(gesture), true);
  current.voice.setQuietHours({ enabled: false, start: 21, end: 8 });
  assert.equal(JSON.parse(storage.getItem(voicePreferenceKey(session.user_id))).enabled, false);
  current.voice.reloadPreferences();
  assert.equal(current.voice.getSnapshot().armed, true);
  current.voice.setPageEnabled(false);
  assert.equal(current.voice.getSnapshot().enabled, false);
  assert.equal(current.voice.getSnapshot().armed, false);
  const other = fixture({ storage });
  other.enable();
  current.voice.reloadPreferences();
  assert.equal(current.voice.getSnapshot().enabled, false);
  current.voice.setPageEnabled(null);
  assert.equal(current.voice.getSnapshot().enabled, true);
  assert.equal(current.voice.getSnapshot().armed, false);
  current.voice.destroy();
  other.voice.destroy();
});
