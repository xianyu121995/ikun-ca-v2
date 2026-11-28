import { AppShell } from "@ikun/ui";
import "@ikun/ui/styles.css";
import "./flap-fourmeme.css";
import { requireAuthPage } from "../../lib/auth";
import { readModeWatchFeed } from "../../lib/mode-watch-feed-server";
import { WorkspaceLink } from "../../components/auth/forms";
import { ModeWatchLive } from "./live";

export const dynamic = "force-dynamic";

export default async function FlapFourmemePage() {
  await requireAuthPage("/flap-fourmeme");
  const load = readModeWatchFeed(process.env.IKUN_MODE_WATCH_FEED);
  return <div className="ff-page"><AppShell pathname="/flap-fourmeme" LinkComponent={WorkspaceLink} footer={<p>只读监控快照 · 只展示有内容的公开字段 · 未核实线索标待确认 · 新玩法和阶段变化用站内语音播报 · 不开放公开注册</p>}>
    <ModeWatchLive initial={load} />
  </AppShell></div>;
}
