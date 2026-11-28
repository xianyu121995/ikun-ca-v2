import { readFileSync } from "node:fs";
import { parseModeWatchFeed, type FeedLoad } from "./mode-watch-feed";

export function readModeWatchFeed(path: string | undefined): FeedLoad {
  if (!path) return { ok: false, reason: "unconfigured" };
  try {
    const parsed = parseModeWatchFeed(JSON.parse(readFileSync(path, "utf8")));
    return parsed ? { ok: true, feed: parsed } : { ok: false, reason: "invalid" };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return { ok: false, reason: code === "ENOENT" ? "missing" : "invalid" };
  }
}
