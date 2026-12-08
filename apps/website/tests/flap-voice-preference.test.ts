import assert from "node:assert/strict";
import { test } from "node:test";
import {
  flapVoiceCanAnnounce,
  flapVoicePreferenceKey,
  hasGlobalVoiceOptOut,
  readFlapVoiceChoice,
  readGlobalVoiceEnabled,
  shouldDefaultFlapVoiceOn,
  writeFlapVoiceChoice,
} from "../lib/flap-voice-preference.ts";

class MemoryStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

test("flap voice defaults on only when nobody has chosen yet", () => {
  assert.equal(shouldDefaultFlapVoiceOn({ pageChoice: "unset", globalOptOut: false, globalEnabled: null }), true);
  assert.equal(shouldDefaultFlapVoiceOn({ pageChoice: "on", globalOptOut: false, globalEnabled: null }), true);
  assert.equal(shouldDefaultFlapVoiceOn({ pageChoice: "off", globalOptOut: false, globalEnabled: null }), false);
  assert.equal(shouldDefaultFlapVoiceOn({ pageChoice: "unset", globalOptOut: true, globalEnabled: null }), false);
  assert.equal(shouldDefaultFlapVoiceOn({ pageChoice: "unset", globalOptOut: false, globalEnabled: false }), false);
  assert.equal(shouldDefaultFlapVoiceOn({ pageChoice: "unset", globalOptOut: false, globalEnabled: true }), true);
  assert.equal(shouldDefaultFlapVoiceOn({ pageChoice: "on", globalOptOut: true, globalEnabled: false }), true);
  assert.equal(shouldDefaultFlapVoiceOn({ pageChoice: "off", globalOptOut: false, globalEnabled: true }), false);
});

test("flap voice choice uses a page-specific key and does not write the shared preference", () => {
  const storage = new MemoryStorage();
  const userId = "usr_demo";
  assert.equal(readFlapVoiceChoice(storage, userId), "unset");
  assert.equal(writeFlapVoiceChoice(storage, userId, "off"), true);
  assert.equal(readFlapVoiceChoice(storage, userId), "off");
  assert.equal(storage.getItem(flapVoicePreferenceKey(userId)), "off");
  assert.equal(readGlobalVoiceEnabled(storage, userId), null);
  assert.equal(hasGlobalVoiceOptOut(storage, userId), false);
  writeFlapVoiceChoice(storage, userId, "on");
  assert.equal(readFlapVoiceChoice(storage, userId), "on");
});

test("saved global dock preference is read without being rewritten", () => {
  const storage = new MemoryStorage();
  const userId = "usr_demo";
  storage.setItem("ikun.voice.v1." + encodeURIComponent(userId), JSON.stringify({ version: 1, enabled: false, disabled_subscription_ids: [], quiet_hours: {} }));
  storage.setItem("ikun.voice.optout." + encodeURIComponent(userId), "1");
  assert.equal(readGlobalVoiceEnabled(storage, userId), false);
  assert.equal(hasGlobalVoiceOptOut(storage, userId), true);
  assert.equal(shouldDefaultFlapVoiceOn({
    pageChoice: readFlapVoiceChoice(storage, userId),
    globalOptOut: hasGlobalVoiceOptOut(storage, userId),
    globalEnabled: readGlobalVoiceEnabled(storage, userId),
  }), false);
  assert.equal(storage.getItem("ikun.voice.v1." + encodeURIComponent(userId))?.includes('"enabled":false'), true);
});

test("announce is allowed only when voice is enabled, armed, and connected", () => {
  assert.equal(flapVoiceCanAnnounce(null), false);
  assert.equal(flapVoiceCanAnnounce({ enabled: false, armed: false, connected: true, status: "off" }), false);
  assert.equal(flapVoiceCanAnnounce({ enabled: true, armed: false, connected: true, status: "locked" }), false);
  assert.equal(flapVoiceCanAnnounce({ enabled: true, armed: true, connected: false, status: "disconnected" }), false);
  assert.equal(flapVoiceCanAnnounce({ enabled: true, armed: true, connected: true, status: "quiet-hours" }), false);
  assert.equal(flapVoiceCanAnnounce({ enabled: true, armed: true, connected: true, status: "ready" }), true);
  assert.equal(flapVoiceCanAnnounce({ enabled: true, armed: true, connected: true, status: "failed" }), true);
  assert.equal(flapVoiceCanAnnounce({ enabled: true, armed: false, connected: true, status: "failed" }), false);
});
