import { authorizeApiRequest } from "../../../../../lib/auth";
import { getModeWatchView, modeWatchResponse, readModeWatchHistory } from "../../../../../lib/mode-watch-feed-server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const blocked = authorizeApiRequest(request);
  if (blocked) return blocked;
  const path = process.env.IKUN_MODE_WATCH_FEED;
  const modeId = new URL(request.url).searchParams.get("mode_id");
  if (modeId !== null) {
    const history = await readModeWatchHistory(path, modeId);
    return Response.json(history ? { data: history } : { error: { message: "历史证据暂不可用" } },
      { status: history ? 200 : 404, headers: { "cache-control": "private, no-store" } });
  }
  const loaded = await getModeWatchView(path);
  if (!loaded.ok) {
    return Response.json({ error: { reason: loaded.reason, message: "监控快照还不可用" } }, { status: 503, headers: { "cache-control": "no-store" } });
  }
  return modeWatchResponse(loaded.feed, request.headers.get("if-none-match"));
}
