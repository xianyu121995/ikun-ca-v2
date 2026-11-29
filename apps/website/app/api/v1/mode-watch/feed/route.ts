import { authorizeApiRequest } from "../../../../../lib/auth";
import { enrichModeWatchFeed } from "../../../../../lib/flap-launcher-index";
import { parseModeWatchFeed } from "../../../../../lib/mode-watch-feed";
import { readModeWatchFeed } from "../../../../../lib/mode-watch-feed-server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const blocked = authorizeApiRequest(request);
  if (blocked) return blocked;
  const loaded = readModeWatchFeed(process.env.IKUN_MODE_WATCH_FEED);
  if (!loaded.ok) {
    return Response.json({ error: { reason: loaded.reason, message: "监控快照还不可用" } }, { status: 503, headers: { "cache-control": "no-store" } });
  }
  // Re-parse so the client receives the same normalized shape the board already uses.
  const parsed = parseModeWatchFeed(loaded.feed) ?? loaded.feed;
  const feed = await enrichModeWatchFeed(parsed);
  return Response.json({ data: feed }, { headers: { "cache-control": "no-store" } });
}
