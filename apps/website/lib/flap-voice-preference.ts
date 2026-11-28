/** Page-only voice default for /flap-fourmeme. It does not change the shared hunter/tracking preference. */

export type FlapVoiceChoice = "on" | "off" | "unset";

export const FLAP_VOICE_PREFIX = "ikun.voice.flap-fourmeme.";
export const GLOBAL_VOICE_PREFIX = "ikun.voice.v1.";
export const GLOBAL_VOICE_OPTOUT_PREFIX = "ikun.voice.optout.";

export function flapVoicePreferenceKey(userId: string): string {
  return FLAP_VOICE_PREFIX + encodeURIComponent(userId);
}

export function globalVoicePreferenceKey(userId: string): string {
  return GLOBAL_VOICE_PREFIX + encodeURIComponent(userId);
}

export function globalVoiceOptOutKey(userId: string): string {
  return GLOBAL_VOICE_OPTOUT_PREFIX + encodeURIComponent(userId);
}

export function readFlapVoiceChoice(storage: Pick<Storage, "getItem"> | null | undefined, userId: string): FlapVoiceChoice {
  if (!storage || !userId) return "unset";
  try {
    const raw = storage.getItem(flapVoicePreferenceKey(userId));
    if (raw === "on") return "on";
    if (raw === "off") return "off";
    return "unset";
  } catch {
    return "unset";
  }
}

export function writeFlapVoiceChoice(storage: Pick<Storage, "setItem"> | null | undefined, userId: string, choice: "on" | "off"): boolean {
  if (!storage || !userId) return false;
  try {
    storage.setItem(flapVoicePreferenceKey(userId), choice);
    return true;
  } catch {
    return false;
  }
}

export function readGlobalVoiceEnabled(storage: Pick<Storage, "getItem"> | null | undefined, userId: string): boolean | null {
  if (!storage || !userId) return null;
  try {
    const raw = storage.getItem(globalVoicePreferenceKey(userId));
    if (raw === null) return null;
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== "object") return null;
    const enabled = (data as { enabled?: unknown }).enabled;
    return typeof enabled === "boolean" ? enabled : null;
  } catch {
    return null;
  }
}

export function hasGlobalVoiceOptOut(storage: Pick<Storage, "getItem"> | null | undefined, userId: string): boolean {
  if (!storage || !userId) return false;
  try {
    return storage.getItem(globalVoiceOptOutKey(userId)) === "1";
  } catch {
    return false;
  }
}

/** Default ON only when this page has no saved choice and the user has not already turned the shared dock off/on. */
export function shouldDefaultFlapVoiceOn(input: {
  pageChoice: FlapVoiceChoice;
  globalOptOut: boolean;
  globalEnabled: boolean | null;
}): boolean {
  if (input.pageChoice === "on") return true;
  if (input.pageChoice === "off") return false;
  if (input.globalOptOut) return false;
  if (input.globalEnabled !== null) return input.globalEnabled;
  return true;
}

export function userIdFromVoicePreferenceKey(key: string | null | undefined): string | null {
  if (!key || !key.startsWith(GLOBAL_VOICE_PREFIX)) return null;
  try {
    return decodeURIComponent(key.slice(GLOBAL_VOICE_PREFIX.length)) || null;
  } catch {
    return null;
  }
}

type PageVoicePolicy = { sessionOnlyDefaultOn: boolean };

let policy: PageVoicePolicy = { sessionOnlyDefaultOn: false };

export function setFlapVoicePagePolicy(next: PageVoicePolicy): void {
  policy = next;
}

export function flapVoicePagePolicy(): PageVoicePolicy {
  return policy;
}

export function browserVoiceStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function flapVoiceCanAnnounce(snapshot: {
  enabled?: boolean;
  armed?: boolean;
  connected?: boolean;
  status?: string;
} | null | undefined): boolean {
  if (!snapshot) return false;
  if (!snapshot.enabled || !snapshot.armed || !snapshot.connected) return false;
  const blocked = new Set(["signed-out", "failed", "unsupported", "no-local-voice", "quiet-hours", "off", "locked", "disconnected"]);
  if (snapshot.status && blocked.has(snapshot.status)) return false;
  return true;
}
