import { closeSync, fstatSync, openSync, readFileSync, type BigIntStats } from "node:fs";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { basename, dirname, join } from "node:path";
import { enrichModeWatchFeed } from "./flap-launcher-index";
import { parseModeWatchFeed, parseModeWatchHistory, type FeedLoad, type ModeWatchFeed, type ModeWatchHistory } from "./mode-watch-feed";

let cached: { path: string; version: string; load: FeedLoad } | undefined;
const views = new WeakMap<ModeWatchFeed, { expires: number; result: Promise<FeedLoad> }>();
const responses = new WeakMap<ModeWatchFeed, { body: string; etag: string }>();

function revision(stat: BigIntStats): string {
  return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":");
}

export function readModeWatchFeed(path: string | undefined): FeedLoad {
  if (!path) return { ok: false, reason: "unconfigured" };
  let file: number | undefined;
  try {
    file = openSync(path, "r");
    const version = revision(fstatSync(file, { bigint: true }));
    if (cached?.path === path && cached.version === version) return cached.load;
    const parsed = parseModeWatchFeed(JSON.parse(readFileSync(file, "utf8")));
    if (revision(fstatSync(file, { bigint: true })) !== version) return { ok: false, reason: "invalid" };
    const load: FeedLoad = parsed ? { ok: true, feed: parsed } : { ok: false, reason: "invalid" };
    cached = { path, version, load };
    return load;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return { ok: false, reason: code === "ENOENT" ? "missing" : "invalid" };
  } finally {
    if (file !== undefined) closeSync(file);
  }
}

export async function getModeWatchView(path: string | undefined): Promise<FeedLoad> {
  const load = readModeWatchFeed(path);
  if (!load.ok) return load;
  const now = Date.now();
  const saved = views.get(load.feed);
  if (saved && now < saved.expires) return saved.result;
  const result = enrichModeWatchFeed(load.feed).then(feed => ({ ok: true as const, feed }), () => load);
  views.set(load.feed, { expires: now + 15_000, result });
  return result;
}

export function modeWatchResponse(feed: ModeWatchFeed, ifNoneMatch: string | null): Response {
  let saved = responses.get(feed);
  if (!saved) {
    const body = JSON.stringify({ data: feed });
    saved = { body, etag: '"' + createHash("sha256").update(body).digest("hex") + '"' };
    responses.set(feed, saved);
  }
  const headers = { "cache-control": "private, no-store", etag: saved.etag };
  const tags = ifNoneMatch?.split(",").map(tag => tag.trim().replace(/^W\//, ""));
  if (tags?.includes("*") || tags?.includes(saved.etag)) return new Response(null, { status: 304, headers });
  return new Response(saved.body, { headers: { ...headers, "content-type": "application/json" } });
}

export async function readModeWatchHistory(path: string | undefined, modeId: string): Promise<ModeWatchHistory | null> {
  if (!path || !modeId) return null;
  const snapshot = readModeWatchFeed(path);
  const card = snapshot.ok ? snapshot.feed.modes.find(item => item.mode_id === modeId) : null;
  if (!card) return null;
  if (!card.history_available) return parseModeWatchHistory(card, modeId);
  const key = createHash("sha256").update(modeId).digest("hex");
  const file = join(dirname(path), basename(path) + ".history", key + ".json");
  try {
    return parseModeWatchHistory(JSON.parse(await readFile(file, "utf8")), modeId);
  } catch {
    return null;
  }
}
