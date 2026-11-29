import { AppShell } from "@ikun/ui";
import "@ikun/ui/styles.css";
import "./flap-fourmeme.css";
import { requireAuthPage } from "../../lib/auth";
import { enrichModeWatchFeed } from "../../lib/flap-launcher-index";
import { readModeWatchFeed } from "../../lib/mode-watch-feed-server";
import { WorkspaceLink } from "../../components/auth/forms";
import { ModeWatchLive } from "./live";

export const dynamic = "force-dynamic";

export default async function FlapFourmemePage() {
  await requireAuthPage("/flap-fourmeme");
  const loaded = readModeWatchFeed(process.env.IKUN_MODE_WATCH_FEED);
  const load = loaded.ok ? { ok: true as const, feed: await enrichModeWatchFeed(loaded.feed) } : loaded;
  return <div className="ff-page"><AppShell pathname="/flap-fourmeme" LinkComponent={WorkspaceLink} footer={<p>只读监控快照 · 官方索引补全初售字段 · 缺发现时间显示待确认 · 缺推送时间显示待核实 · 新提醒用站内语音播报 · 不开放公开注册</p>}>
    <ModeWatchLive initial={load} />
  </AppShell></div>;
}
