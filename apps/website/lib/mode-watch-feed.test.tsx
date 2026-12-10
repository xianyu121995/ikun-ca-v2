import React from "react";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ModeWatchBoard } from "../app/flap-fourmeme/board.tsx";
import {
  UNCONFIRMED,
  coreRules,
  parseLauncherIndexPayload,
  profileFromIndex,
  raiseMatches,
  ratioLabel,
} from "./flap-launch-profile.ts";
import { enrichModeWatchFeed } from "./flap-launcher-index.ts";
import {
  EMPTY_COPY,
  PENDING,
  formatBeijing,
  parseModeWatchFeed,
  pushTime,
  cardSeenTime,
  sourceStatusView,
  sourceStatusSummary,
  textOrPending,
  alertSpeechText,
  isDefaultAlert,
  isOrdinaryParamAlert,
  isSpeakableAlert,
  createAlertVoiceGate,
  discoveryTime,
  matchesPlatformFilter,
  matchesSourceFilter,
  officialSiteHref,
} from "./mode-watch-feed.ts";
import { modeWatchResponse, readModeWatchFeed, readModeWatchHistory } from "./mode-watch-feed-server.ts";

const FEED = {
  version: 1,
  engine_version: 4,
  engine_release: "4.3.1",
  updated_at: "2026-11-28T16:00:00.000Z",
  modes: [
    {
      mode_id: "mode-a",
      merged_mode_ids: ["mode-old"],
      platform: "Flap",
      name: "示例玩法",
      summary: "有依据的简介",
      stage: "open",
      stage_label: "开放参与",
      priority: "P0",
      verification_status: "verified",
      participation_method: null,
      open_at: "2026-11-28T08:00:00.000Z",
      contract_addresses: ["0x0000000000000000000000000000000000000001"],
      official_url: "https://flap.sh/example",
      first_seen_at: "2026-11-28T08:00:00.000Z",
      brief: {
        platform: "Flap",
        name: "示例玩法",
        mechanism: null,
        first_seen_at: "2026-11-28T07:00:00.000Z",
        first_source: "flap-apps",
        first_evidence_url: "https://flap.sh/example",
        stage: "open",
        stage_label: "开放参与",
        verification_status: "verified",
        contract_addresses: ["0x0000000000000000000000000000000000000001"],
      },
    },
    { mode_id: "mode-a", name: "重复卡片不应出现" },
    { name: "没有 mode_id 的项应忽略" },
  ],
  alerts: [
    {
      id: "alert-1",
      mode_id: "mode-a",
      change: "new_mode",
      brief: {
        platform: "Flap",
        name: "示例玩法",
        mechanism: null,
        first_seen_at: "2026-11-28T07:00:00.000Z",
        first_source: "flap-apps",
        first_evidence_url: "https://flap.sh/example",
        stage: "open",
        stage_label: "开放参与",
        verification_status: "verified",
        contract_addresses: [],
      },
    },
  ],
  sources: {
    "flap-apps": { enabled: true, status: "ok", verified_live: true, last_ok: "2026-11-28T16:00:00.000Z" },
    "four-http": { enabled: true, status: "partial", current_error: "page 2 timeout" },
    "github": { enabled: false, status: "disabled" },
    "bsc-logs": { enabled: false, status: "disabled", current_error: "unconfigured rpc" },
    "x-official": { enabled: true, status: "error", current_error: "unauthorized" },
  },
};

test("parseModeWatchFeed keeps one card per mode_id and leaves missing fields null", () => {
  const parsed = parseModeWatchFeed(FEED);
  assert.ok(parsed);
  assert.equal(parsed.modes.length, 1);
  assert.equal(parsed.modes[0]?.mode_id, "mode-a");
  assert.equal(parsed.modes[0]?.participation_method, null);
  assert.equal(parsed.modes[0]?.brief?.mechanism, null);
  assert.equal(parsed.alerts[0]?.id, "alert-1");
  assert.equal(parsed.sources.length, 5);
});

test("missing values render as 待核实 and times use Beijing time", () => {
  assert.equal(textOrPending(null), PENDING);
  assert.equal(textOrPending(""), PENDING);
  assert.equal(textOrPending("开放参与"), "开放参与");
  assert.equal(formatBeijing(null), PENDING);
  assert.equal(formatBeijing("not-a-time"), PENDING);
  assert.equal(formatBeijing("2026-11-28T16:00:00.000Z"), "2026-11-29 00:00:00 北京时间");
});

test("source status labels stay within the agreed set", () => {
  assert.equal(sourceStatusView({ enabled: false, status: "disabled" }).label, "未启用");
  assert.equal(sourceStatusView({ enabled: true, status: "error" }).label, "失败");
  assert.equal(sourceStatusView({ enabled: true, status: "partial" }).label, "部分成功");
  assert.equal(sourceStatusView({ enabled: true, status: "ok" }).label, "正常");
  assert.equal(sourceStatusView({ enabled: true, status: null }).label, "待核实");
});

test("readModeWatchFeed reports unconfigured, missing, and invalid feeds", () => {
  assert.deepEqual(readModeWatchFeed(undefined), { ok: false, reason: "unconfigured" });
  assert.deepEqual(readModeWatchFeed("/tmp/mode-watch-feed-does-not-exist.json"), { ok: false, reason: "missing" });
  const dir = mkdtempSync(join(tmpdir(), "mode-watch-feed-"));
  const invalid = join(dir, "bad.json");
  writeFileSync(invalid, "{not json");
  assert.deepEqual(readModeWatchFeed(invalid), { ok: false, reason: "invalid" });
});

test("the same snapshot is parsed once and an atomic replacement is read immediately", () => {
  const dir = mkdtempSync(join(tmpdir(), "mode-watch-cache-"));
  const path = join(dir, "feed.json");
  const next = join(dir, "feed.tmp");
  writeFileSync(path, JSON.stringify(FEED));
  const original = readModeWatchFeed(path);
  assert.equal(original.ok, true);
  assert.strictEqual(readModeWatchFeed(path), original);

  writeFileSync(next, JSON.stringify({ ...FEED, version: 2 }));
  renameSync(next, path);
  const replaced = readModeWatchFeed(path);
  assert.ok(replaced.ok);
  assert.equal(replaced.feed.version, 2);
  assert.notStrictEqual(replaced, original);

  writeFileSync(next, "{broken");
  renameSync(next, path);
  assert.deepEqual(readModeWatchFeed(path), { ok: false, reason: "invalid" });
});

test("an unchanged response returns 304 without hiding a new alert", async () => {
  const first = parseModeWatchFeed(FEED)!;
  const response = modeWatchResponse(first, null);
  const tag = response.headers.get("etag");
  assert.ok(tag);
  assert.equal(modeWatchResponse(first, tag).status, 304);
  assert.equal(modeWatchResponse(first, '"previous", W/' + tag).status, 304);
  assert.equal(await modeWatchResponse(first, tag).text(), "");
  const added = parseModeWatchFeed({ ...FEED, alerts: [...FEED.alerts, { id: "new-alert" }] })!;
  const changed = modeWatchResponse(added, tag);
  assert.equal(changed.status, 200);
  assert.notEqual(changed.headers.get("etag"), tag);
  assert.equal((await changed.json()).data.alerts.at(-1).id, "new-alert");
});

test("history is only read for a mode in the snapshot and supports old inline evidence", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mode-watch-history-"));
  const path = join(dir, "feed.json");
  const evidence = { observed_at: "2026-11-28T08:00:00.000Z", description: "历史记录" };
  writeFileSync(path, JSON.stringify({ modes: [{ mode_id: "legacy", evidence_timeline: [evidence] }] }));
  assert.equal((await readModeWatchHistory(path, "legacy"))?.evidence_timeline[0]?.description, "历史记录");

  const sidecars = join(dir, "feed.json.history");
  mkdirSync(sidecars);
  const historyPath = join(sidecars, createHash("sha256").update("mode-a").digest("hex") + ".json");
  writeFileSync(path, JSON.stringify({ modes: [{ mode_id: "mode-a", history_available: true }] }));
  assert.equal(await readModeWatchHistory(path, "mode-a"), null);
  writeFileSync(historyPath, JSON.stringify({ mode_id: "other", evidence_timeline: [evidence] }));
  assert.equal(await readModeWatchHistory(path, "mode-a"), null);
  writeFileSync(historyPath, JSON.stringify({ mode_id: "mode-a", evidence_timeline: [evidence] }));
  assert.equal((await readModeWatchHistory(path, "mode-a"))?.evidence_timeline[0]?.description, "历史记录");
  assert.equal(await readModeWatchHistory(path, "../mode-a"), null);
});

test("board renders exact page name, source states, brief reminders, and hides empty 待核实 fields", () => {
  const parsed = parseModeWatchFeed(FEED);
  assert.ok(parsed);
  const html = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: parsed }} />);
  assert.match(html, /FLAP\/FOURMEME监控/);
  assert.match(html, /未启用/);
  assert.match(html, /失败/);
  assert.match(html, /部分成功/);
  assert.match(html, /开放参与/);
  assert.match(html, /示例玩法/);
  assert.match(html, /2026-11-29 00:00:00 北京时间/);
  assert.match(html, /发现新玩法/);
  assert.equal(html.includes("重复卡片不应出现"), false);
  assert.equal(html.includes("提醒 ID"), false);
  assert.equal(html.includes("alert-1"), false);
  assert.equal(html.includes("P0"), false);
  assert.equal(html.includes("P1"), false);
  assert.equal(html.includes("new_mode"), false);
  assert.equal(html.includes(">open<"), false);
  assert.equal(html.includes("verified"), false);
});

test("board explains a missing snapshot without inventing modes", () => {
  const html = renderToStaticMarkup(<ModeWatchBoard load={{ ok: false, reason: "missing" }} />);
  assert.match(html, /FLAP\/FOURMEME监控/);
  assert.match(html, new RegExp(EMPTY_COPY.missing));
});


test("push time uses first_seen_at in Beijing time and stays 待核实 when missing", () => {
  const parsed = parseModeWatchFeed(FEED);
  assert.ok(parsed);
  assert.equal(pushTime(undefined, parsed.modes[0]), "2026-11-28 16:00:00 北京时间");
  assert.equal(pushTime(parsed.alerts[0]), "2026-11-28 15:00:00 北京时间");
  assert.equal(pushTime({ first_seen_at: null }), PENDING);
});

test("alert speech is only name and Chinese stage, without platform, priority letters, or analysis", () => {
  const parsed = parseModeWatchFeed(FEED);
  assert.ok(parsed);
  assert.equal(alertSpeechText({ ...parsed.alerts[0]!, priority: "P1", name: "Royalty", brief: { ...parsed.alerts[0]!.brief!, name: "Royalty", stage_label: "已上线" } }), "Royalty · 已上线");
  assert.equal(alertSpeechText(parsed.alerts[0]!), "示例玩法 · 开放参与");
  assert.equal(alertSpeechText({ ...parsed.alerts[0]!, priority: "P1", brief: { ...parsed.alerts[0]!.brief!, stage_label: null } }), "示例玩法");
  assert.equal(alertSpeechText({ ...parsed.alerts[0]!, name: null, brief: { ...parsed.alerts[0]!.brief!, name: null, stage_label: "已上线" }, priority: "P1" }), null);
  const spoken = alertSpeechText({ ...parsed.alerts[0]!, priority: "P1", name: "Royalty", brief: { ...parsed.alerts[0]!.brief!, name: "Royalty", stage_label: "已上线" } })!;
  assert.equal(spoken.includes("P1"), false);
  assert.equal(spoken.includes("发现时间"), false);
  assert.equal(spoken.includes("new_mode"), false);
  assert.equal(spoken.includes("Flap"), false);
  assert.equal(spoken.includes("发现新玩法"), false);
});

test("voice gate baselines the first snapshot and only returns later new alert ids", () => {
  const parsed = parseModeWatchFeed(FEED);
  assert.ok(parsed);
  const gate = createAlertVoiceGate();
  assert.deepEqual(gate.ingest(parsed.alerts).map(item => item.id), []);
  assert.deepEqual(gate.ingest(parsed.alerts).map(item => item.id), []);
  const extra = { ...parsed.alerts[0]!, id: "alert-2", name: "后出现的提醒" };
  const fresh = gate.ingest([parsed.alerts[0]!, extra]);
  assert.deepEqual(fresh.map(item => item.id), ["alert-2"]);
  assert.deepEqual(gate.ingest([extra]).map(item => item.id), []);
});

test("voice gate does not reopen the same alert after AI analysis is filled in", () => {
  const parsed = parseModeWatchFeed(FEED);
  assert.ok(parsed);
  const gate = createAlertVoiceGate();
  assert.deepEqual(gate.ingest([]).map(item => item.id), []);
  const first = { ...parsed.alerts[0]!, id: "same-alert", ai_analysis: null };
  const fresh = gate.ingest([first]);
  assert.deepEqual(fresh.map(item => item.id), ["same-alert"]);
  const spoken = alertSpeechText({ ...first, priority: "P1", ai_analysis: { intro: "这是简介", innovation: "这是创新点", participation: "这是参与方式" } });
  assert.equal(spoken, "示例玩法 · 开放参与");
  assert.equal(spoken?.includes("简介"), false);
  assert.equal(spoken?.includes("创新"), false);
  assert.equal(spoken?.includes("参与方式"), false);
  assert.deepEqual(gate.ingest([{ ...first, ai_analysis: { intro: "这是简介", innovation: "这是创新点", participation: "这是参与方式" } }]).map(item => item.id), []);
});

test("board details show discovery time and core fields without cancelled internals", () => {
  const parsed = parseModeWatchFeed(FEED);
  assert.ok(parsed);
  const html = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: parsed }} />);
  assert.match(html, /发现 待确认 · 推送 2026-11-28 16:00:00 北京时间/);
  assert.match(html, /发现 待确认 · 推送 2026-11-28 15:00:00 北京时间/);
  const grid = html.slice(html.indexOf("ff-grid"));
  assert.ok(grid.indexOf(">发现时间<") >= 0 && grid.indexOf(">发现时间<") < grid.indexOf(">推送时间<"));
  assert.match(html, /发现时间/);
  assert.match(html, /2026-11-28 16:00:00 北京时间/);
  assert.match(html, /推送时间/);
  assert.match(html, /所属平台/);
  assert.match(html, /本次发现/);
  assert.match(html, /发现来源/);
  assert.match(html, /flap-apps/);
  assert.match(html, /https:\/\/flap\.sh\/example/);
  assert.match(html, /<details/);
  assert.equal(html.includes("参与方式"), false);
  assert.equal(html.includes("提醒详情"), false);
  assert.equal(html.includes("玩法 ID"), false);
});

test("source status summary counts known labels", () => {
  const parsed = parseModeWatchFeed(FEED);
  assert.ok(parsed);
  assert.equal(sourceStatusSummary(parsed.sources), "共 5 项：正常 1，部分成功 1，失败 1，未启用 2");
  assert.equal(sourceStatusSummary([]), `来源状态${PENDING}`);
});

test("board puts alerts and modes before a collapsed source status panel", () => {
  const parsed = parseModeWatchFeed(FEED);
  assert.ok(parsed);
  const html = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: parsed }} />);
  const alertsAt = html.indexOf(">提醒<");
  const modesAt = html.indexOf(">玩法卡片<");
  const sourcesAt = html.indexOf(">来源状态<");
  assert.ok(alertsAt >= 0 && modesAt >= 0 && sourcesAt >= 0);
  assert.ok(alertsAt < sourcesAt);
  assert.ok(modesAt < sourcesAt);
  assert.match(html, /共 5 项：正常 1，部分成功 1，失败 1，未启用 2/);
  const start = html.indexOf("ff-sources-panel");
  assert.ok(start >= 0);
  const tag = html.slice(html.lastIndexOf("<", start), html.indexOf(">", start) + 1);
  assert.match(tag, /<details/);
  assert.equal(tag.includes("open"), false);
  assert.match(html, /class="ff-alert"/);
  assert.match(html, /class="ff-card-wrap"/);
});

test("page css keeps details in block flow so disclosure still works", () => {
  const css = readFileSync(new URL("../app/flap-fourmeme/flap-fourmeme.css", import.meta.url), "utf8");
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const detailsBlock = /\.ff-page \.ff-alert,\s*\.ff-page \.ff-card-wrap,\s*\.ff-page \.ff-sources-panel \{[^}]*display: block;/;
  assert.match(withoutComments, detailsBlock);
  assert.equal(/\.ff-page \.ff-alert,[^{]*\{[^}]*display:\s*flex/.test(withoutComments), false);
});

test("platform filter uses live Flap and Four.meme values and leaves unmatched sources in 全部", () => {
  const parsed = parseModeWatchFeed({
    ...FEED,
    modes: [
      ...(FEED.modes as object[]),
      { mode_id: "mode-four", platform: "Four.meme", name: "Royalty", stage_label: "已上线", priority: "P1" },
    ],
    alerts: [
      ...(FEED.alerts as object[]),
      { id: "alert-four", platform: "Four.meme", name: "Royalty", priority: "P1", stage_label: "已上线", change: "new_mode" },
    ],
    sources: {
      ...FEED.sources,
      "four-announcements": { enabled: true, status: "ok" },
      github: { enabled: true, status: "ok" },
      "wss-56": { enabled: false, status: "disabled" },
    },
  });
  assert.ok(parsed);
  assert.equal(matchesPlatformFilter(parsed.modes[0]!, "Flap"), true);
  assert.equal(matchesPlatformFilter(parsed.modes[0]!, "Four.meme"), false);
  const fourMode = parsed.modes.find(item => item.mode_id === "mode-four");
  assert.ok(fourMode);
  assert.equal(matchesPlatformFilter(fourMode, "Four.meme"), true);
  assert.equal(matchesPlatformFilter({ platform: null, brief: { platform: "Flap", name: null, mechanism: null, first_seen_at: null, first_source: null, first_evidence_url: null, stage: null, stage_label: null, verification_status: null, contract_addresses: [] } }, "Flap"), true);
  assert.equal(matchesSourceFilter({ name: "flap-apps" }, "Flap"), true);
  assert.equal(matchesSourceFilter({ name: "four-announcements" }, "Four.meme"), true);
  assert.equal(matchesSourceFilter({ name: "github" }, "Flap"), false);
  assert.equal(matchesSourceFilter({ name: "wss-56" }, "Four.meme"), false);
  const flapHtml = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: parsed }} platformFilter="Flap" />);
  assert.match(flapHtml, /示例玩法/);
  assert.equal(flapHtml.includes("Royalty"), false);
  assert.match(flapHtml, /flap-apps/);
  assert.equal(flapHtml.includes("four-announcements"), false);
  const fourHtml = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: parsed }} platformFilter="Four.meme" />);
  assert.match(fourHtml, /Royalty/);
  assert.equal(fourHtml.includes("示例玩法"), false);
  assert.match(fourHtml, /four-announcements/);
  assert.equal(fourHtml.includes("flap-apps"), false);
  const allHtml = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: parsed }} />);
  assert.match(allHtml, /aria-label="按平台筛选"/);
  assert.match(allHtml, />全部</);
  assert.match(allHtml, />Flap</);
  assert.match(allHtml, />Four\.meme</);
  assert.match(allHtml, /示例玩法/);
  assert.match(allHtml, /Royalty/);
  assert.match(allHtml, /github/);
  const sourcesAt = allHtml.indexOf(">来源状态<");
  const alertsAt = allHtml.indexOf(">提醒<");
  assert.ok(alertsAt >= 0 && sourcesAt > alertsAt);
  const start = allHtml.indexOf("ff-sources-panel");
  const tag = allHtml.slice(allHtml.lastIndexOf("<", start), allHtml.indexOf(">", start) + 1);
  assert.equal(tag.includes("open"), false);
});

test("Flap category buttons show only the selected reminders, newest first", () => {
  const alerts = [
    { id: "vault-old", name: "旧模板提醒", first_source: "flap-vault-factories-bsc", first_seen_at: "2026-11-30T14:39:01+08:00" },
    { id: "presale", name: "超募预售提醒", first_source: "flap-launcher-index-bsc-testnet" },
    { id: "vault-new", name: "TCG 抽卡提醒", first_source: "flap-vault-store-bsc", first_seen_at: "2026-11-30T22:57:06+08:00" },
    { id: "curve", name: "Agent ID 门槛提醒", first_source: "flap-curve-bsc" },
    { id: "app", name: "ONE 小程序提醒", official_url: "https://flap.sh/apps/one" },
    { id: "config", name: "新增计价资产提醒", first_source: "flap-pool-quotes-bsc" },
    { id: "unknown", name: "未分类提醒", first_source: "flap-docs-index" },
  ].map(alert => ({ ...alert, platform: "Flap", change: "new_mode" }));
  const feed = parseModeWatchFeed({ ...FEED, modes: [], alerts: [...alerts, {
    id: "four", name: "Four 单独的提醒", platform: "Four.meme", change: "new_mode",
  }] });
  assert.ok(feed);
  const flapOnly = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed }} platformFilter="Flap" />);
  assert.match(flapOnly, /aria-label="Flap 提醒分类"/);
  assert.doesNotMatch(flapOnly, /aria-label="Four\.meme 提醒分类"/);
  const labels = ["金库与模板", "募资与发射", "内盘玩法", "Flap Apps", "平台配置", "其他 Flap 动态"];
  for (const label of labels) {
    const button = flapOnly.match(/<button\b[^>]*>[\s\S]*?<\/button>/g)?.find(markup => markup.includes(label));
    assert.ok(button, `Missing category button for ${label}`);
    assert.ok(button.includes(`aria-pressed="${label === "金库与模板"}"`));
  }
  const newest = flapOnly.indexOf(">TCG 抽卡提醒<");
  const oldest = flapOnly.indexOf(">旧模板提醒<");
  assert.ok(newest >= 0 && oldest > newest);
  for (const alert of alerts.filter(alert => !alert.id.startsWith("vault-"))) {
    assert.ok(!flapOnly.includes(`>${alert.name}<`));
  }
  assert.doesNotMatch(flapOnly, /Four 单独的提醒/);

  const fundraising = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed }} platformFilter="Flap" flapAlertGroup="fundraising" />);
  const fundraisingButton = fundraising.match(/<button\b[^>]*>[\s\S]*?<\/button>/g)?.find(markup => markup.includes("募资与发射"));
  assert.ok(fundraisingButton?.includes('aria-pressed="true"'));
  assert.match(fundraising, />超募预售提醒</);
  assert.doesNotMatch(fundraising, /TCG 抽卡提醒|旧模板提醒/);

  const all = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed }} />);
  assert.equal(all.match(/<h2>提醒<\/h2>/g)?.length, 1);
  assert.doesNotMatch(all, /aria-label="(?:Flap|Four\.meme) 提醒分类"/);
  assert.match(all, />Four 单独的提醒</);
  for (const alert of alerts) {
    assert.ok(all.includes(`>${alert.name}<`), `Missing ${alert.name} from all reminders`);
  }

  const fourOnly = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed }} platformFilter="Four.meme" />);
  assert.match(fourOnly, /aria-label="Four\.meme 提醒分类"/);
  assert.doesNotMatch(fourOnly, /aria-label="Flap 提醒分类"|TCG 抽卡提醒|超募预售提醒/);
  assert.match(fourOnly, />Four 单独的提醒</);

  const sparseFeed = { ...feed, alerts: feed.alerts.filter(alert => alert.id === "presale") };
  const sparse = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: sparseFeed }} platformFilter="Flap" />);
  const sparseButtons = sparse.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
  for (const label of labels.slice(0, -1)) {
    const button = sparseButtons.find(markup => markup.includes(label));
    assert.ok(button, `Missing category button for ${label} in sparse feed`);
    assert.ok(button.includes(`aria-pressed="${label === "募资与发射"}"`));
  }
  assert.ok(!sparseButtons.some(markup => markup.includes("其他 Flap 动态")));

  const emptyCategory = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: sparseFeed }} platformFilter="Flap" flapAlertGroup="vault" />);
  const vaultButton = emptyCategory.match(/<button\b[^>]*>[\s\S]*?<\/button>/g)?.find(markup => markup.includes("金库与模板"));
  assert.ok(vaultButton?.includes('aria-pressed="true"'));
  assert.match(emptyCategory, /这个板块暂无提醒/);
  assert.doesNotMatch(emptyCategory, /超募预售提醒/);
});

test("Four.meme shares the Flap category interaction and preserves legacy reminders", () => {
  const fourAlerts = [
    { id: "four-template-old", name: "Royalty", category: "templates", first_source: "four-templates", first_seen_at: "2026-11-30T14:39:01+08:00" },
    { id: "four-template-new", name: "早期记录中的发射模板", category: "templates", first_evidence: { url: "https://four.meme/meme-api/v1/public/token_template/search" }, first_seen_at: "2026-11-30T22:57:06+08:00" },
    { id: "four-create-page", name: "官网发射页旧提醒", category: "templates", first_evidence: { url: "https://four.meme/en/create-token" } },
    { id: "four-open", name: "OpenFour 链上提醒", category: "openFour", brief: { first_source: "openfour-anubis" } },
    { id: "four-classic", name: "经典工厂升级提醒", category: "classic", first_evidence: { source: "four-classic-upgrades" } },
    { id: "four-official", name: "Four 官方公告提醒", category: "official", first_source: "four-announcements" },
    { id: "four-official-page", name: "官网公告页旧提醒", category: "official", first_evidence: { url: "https://four.meme/en/announcement" } },
    { id: "four-legacy", name: "未归类的 Four 旧提醒", category: "otherFour", first_source: "legacy-four-import" },
  ];
  const feed = parseModeWatchFeed({
    ...FEED,
    modes: [],
    alerts: [
      ...fourAlerts.map(alert => ({ ...alert, platform: "Four.meme", change: "new_mode" })),
      { id: "flap-only", name: "仅 Flap 的金库提醒", platform: "Flap", change: "new_mode", first_source: "flap-vault-bsc" },
    ],
  });
  assert.ok(feed);
  const load = { ok: true, feed } as const;
  const defaultFour = renderToStaticMarkup(<ModeWatchBoard load={load} platformFilter="Four.meme" />);
  assert.match(defaultFour, /aria-label="Four\.meme 提醒分类"/);
  assert.doesNotMatch(defaultFour, /aria-label="Flap 提醒分类"|仅 Flap 的金库提醒/);
  const latest = defaultFour.indexOf(">早期记录中的发射模板<");
  assert.ok(latest >= 0 && defaultFour.indexOf(">Royalty<") > latest);

  const categories = [
    ["templates", "发射模板"],
    ["openFour", "OpenFour"],
    ["classic", "经典发射与升级"],
    ["official", "官方动态"],
    ["otherFour", "其他 Four.meme 动态"],
  ] as const;
  for (const [category, label] of categories) {
    const html = category === "templates" ? defaultFour : renderToStaticMarkup(
      <ModeWatchBoard load={load} platformFilter="Four.meme" fourAlertGroup={category} />,
    );
    const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
    for (const [, groupLabel] of categories) {
      const button = buttons.find(markup => markup.includes(groupLabel));
      assert.ok(button, `Missing category button for ${groupLabel}`);
      assert.ok(button.includes(`aria-pressed="${groupLabel === label}"`));
    }
    for (const alert of fourAlerts) {
      assert.equal(html.includes(`>${alert.name}<`), alert.category === category, `${label}: ${alert.name}`);
    }
  }

  const all = renderToStaticMarkup(<ModeWatchBoard load={load} fourAlertGroup="official" />);
  assert.doesNotMatch(all, /aria-label="(?:Flap|Four\.meme) 提醒分类"/);
  assert.match(all, />仅 Flap 的金库提醒</);
  for (const alert of fourAlerts) {
    assert.ok(all.includes(`>${alert.name}<`), `Missing ${alert.name} from all reminders`);
  }

  const sparseFeed = { ...feed, alerts: feed.alerts.filter(alert => alert.id === "four-classic") };
  const sparse = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: sparseFeed }} platformFilter="Four.meme" />);
  const sparseButtons = sparse.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
  for (const [category, label] of categories.slice(0, -1)) {
    const button = sparseButtons.find(markup => markup.includes(label));
    assert.ok(button, `Missing category button for ${label} in sparse feed`);
    assert.ok(button.includes(`aria-pressed="${category === "classic"}"`));
  }
  assert.ok(!sparseButtons.some(button => button.includes("其他 Four.meme 动态")));
  assert.match(sparse, />经典工厂升级提醒</);
});

test("voice speaks first appearance, stage changes, and substantive new rules, not ordinary amount churn", () => {
  const parsed = parseModeWatchFeed(FEED);
  assert.ok(parsed);
  const royalty = { ...parsed.alerts[0]!, name: "Royalty", platform: "Four.meme", priority: "P1", stage_label: "已上线", brief: { ...parsed.alerts[0]!.brief!, platform: "Four.meme", name: "Royalty", stage_label: "已上线" } };
  const amountChurn = { ...royalty, change: "new_rule" as const, change_summary: "template_config.raisedAmount 1026300.7 → 1023960.4", id: "6b507b9d36e600f81d5a51cc8d91a606" };
  const binanceAmount = { ...royalty, name: "Binance Agent ID Exclusive", change: "new_rule" as const, change_summary: "template_config.raisedAmount 18 → 18.1", brief: { ...royalty.brief!, name: "Binance Agent ID Exclusive" } };
  const taxChange = { ...royalty, change: "new_rule" as const, material: true, change_summary: "交易税率 tradeTax由未记录变为 3", id: "fresh-tax" };
  assert.equal(isSpeakableAlert({ change: "unknown_mode" } as typeof royalty), true);
  assert.equal(isSpeakableAlert({ change: "new_mode" } as typeof royalty), true);
  assert.equal(isSpeakableAlert({ change: "stage_change" } as typeof royalty), true);
  assert.equal(isOrdinaryParamAlert(amountChurn), true);
  assert.equal(isOrdinaryParamAlert(binanceAmount), true);
  assert.equal(isDefaultAlert(amountChurn), false);
  assert.equal(isSpeakableAlert(amountChurn), false);
  assert.equal(isSpeakableAlert(taxChange), true);
  assert.equal(alertSpeechText({ ...royalty, change: "unknown_mode" }), "Royalty · 已上线");
  assert.equal(alertSpeechText({ ...royalty, change: "stage_change" }), "Royalty · 已上线");
  assert.equal(alertSpeechText(amountChurn), null);
  assert.equal(alertSpeechText(taxChange), "Royalty · 已上线");
  const gate = createAlertVoiceGate();
  const baseline = [
    { ...royalty, id: "old-unknown", change: "unknown_mode" },
    { ...amountChurn, id: "old-rule" },
  ];
  assert.deepEqual(gate.ingest(baseline).map(item => item.id), []);
  const later = [
    ...baseline,
    amountChurn,
    { ...royalty, id: "fresh-stage", change: "stage_change" },
    taxChange,
  ];
  const fresh = gate.ingest(later);
  assert.deepEqual(fresh.map(item => item.id), ["6b507b9d36e600f81d5a51cc8d91a606", "fresh-stage", "fresh-tax"]);
  assert.deepEqual(fresh.map(item => alertSpeechText(item)), [null, "Royalty · 已上线", "Royalty · 已上线"]);
});

test("board hides ordinary parameter new_rule alerts and marks unverified clues", () => {
  const parsed = parseModeWatchFeed({
    ...FEED,
    alerts: [
      ...(FEED.alerts as object[]),
      { id: "6b507b9d36e600f81d5a51cc8d91a606", platform: "Four.meme", name: "Royalty", change: "new_rule", change_summary: "template_config.raisedAmount 1026300.7 → 1023960.4", priority: "P1", stage_label: "已上线" },
      { id: "binance-amt", platform: "Four.meme", name: "Binance Agent ID Exclusive", change: "new_rule", change_summary: "template_config.raisedAmount 18 → 18.1", priority: "P1", stage_label: "已上线" },
      { id: "tax-rule", platform: "Four.meme", name: "Royalty", change: "new_rule", material: true, change_summary: "交易税率 tradeTax由未记录变为 3", stage_label: "已上线" },
      { id: "pending-mode", platform: "Flap", name: "待核玩法", change: "unknown_mode", stage_label: "测试中" },
    ],
  });
  assert.ok(parsed);
  const html = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: parsed }} />);
  assert.equal(html.includes("1026300.7"), false);
  assert.equal(html.includes("18.1"), false);
  assert.equal(html.includes("6b507b9d36e600f81d5a51cc8d91a606"), false);
  assert.match(html, /交易税率 tradeTax由未记录变为 3/);
  assert.match(html, /待核玩法/);
  assert.match(html, /待确认/);
  assert.equal(html.includes("P1"), false);
  const amount = parsed.alerts.find(item => item.id === "6b507b9d36e600f81d5a51cc8d91a606");
  assert.ok(amount);
  assert.equal(isDefaultAlert(amount), false);
});


test("board shows the original reminder first and later fills AI fields on the same card", () => {
  const parsed = parseModeWatchFeed({
    ...FEED,
    alerts: [
      {
        id: "alert-1",
        mode_id: "mode-a",
        change: "new_mode",
        platform: "Flap",
        name: "示例玩法",
        stage_label: "开放参与",
        change_summary: "发现新玩法",
        summary: "有依据的简介",
        brief: (FEED.alerts as { brief?: object }[])[0]?.brief,
        ai_analysis: { status: "pending" },
      },
    ],
  });
  assert.ok(parsed);
  const pending = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: parsed }} />);
  assert.match(pending, /示例玩法/);
  assert.match(pending, /有依据的简介|发现新玩法/);
  assert.equal(pending.includes("AI 玩法简介"), false);
  assert.equal(pending.includes("alert-1"), false);
  assert.equal(pending.includes("P0"), false);
  const ready = parseModeWatchFeed({
    ...FEED,
    alerts: [
      {
        ...(FEED.alerts as object[])[0],
        id: "alert-1",
        change: "new_mode",
        name: "示例玩法",
        stage_label: "开放参与",
        ai_analysis: {
          status: "ok",
          intro: "这是后补的玩法简介",
          innovation: "这是后补的核心创新",
          participation: "这是后补的参与方式",
          change_judgment: "属于新机制",
          stage: "开放参与",
        },
      },
    ],
  });
  assert.ok(ready);
  const html = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: ready }} />);
  assert.match(html, /示例玩法/);
  assert.match(html, /AI 玩法简介/);
  assert.match(html, /这是后补的玩法简介/);
  assert.match(html, /AI 核心创新分析/);
  assert.match(html, /这是后补的核心创新/);
  assert.match(html, /AI 参与方式分析/);
  assert.match(html, /这是后补的参与方式/);
  assert.equal(html.includes("sk-"), false);
  assert.equal(html.includes("DEEPSEEK_API_KEY"), false);
  assert.equal((html.match(/示例玩法/g) || []).length > 0, true);
});

const SNOWBALL = JSON.parse(readFileSync(new URL("./fixtures/super-snowball-launcher-index.json", import.meta.url), "utf8"));
const LAUNCHER = "0xb9135a13a23a92a2ae3217e721d384193f75b96d";
const FACTORY = "0xa49b8a9e901b59e75ffa9458b4821abc8a6f7ede";

test("launcher index keeps Super Snowball identity and does not invent chain fields", () => {
  const items = parseLauncherIndexPayload(SNOWBALL);
  assert.equal(items.length, 1);
  const profile = profileFromIndex(items[0]!);
  assert.equal(profile.chain_id, 56);
  assert.equal(profile.title_zh, "超级雪球");
  assert.equal(profile.title_en, "Super Snowball");
  assert.equal(profile.launcher, LAUNCHER);
  assert.equal(profile.factory, FACTORY);
  assert.equal(profile.created_at, "2026-11-29T14:20:37.000Z");
  assert.equal(profile.target_raise, "200");
  assert.equal(profile.pool_token_ratio_bps, 714);
  assert.equal(profile.package_name, null);
  assert.equal(profile.predicted_token, null);
  assert.equal(profile.identity_gate, null);
  assert.equal(profile.fee_contract, null);
  assert.equal(profile.refund_at, null);
  assert.equal(profile.progress, null);
  assert.equal(ratioLabel(714), "7.14%");
  assert.equal(ratioLabel(10_000), "100%");
  assert.equal(ratioLabel(5_000), "50%");
  assert.equal(ratioLabel(710), "7.1%");
  assert.equal(raiseMatches("0.01 BNB", "20,000", "200"), true);
  assert.equal(raiseMatches("0.02 BNB", "20,000", "200"), false);
  assert.equal(parseLauncherIndexPayload({ launcher: "not-an-address", factory: FACTORY, createdAt: 1795962037 }).length, 0);
});

test("discovery time uses source_time, then the official index time, and push time stays on first_seen", () => {
  assert.equal(discoveryTime({ source_time: "2026-11-29T14:20:37.000Z", launch: { created_at: "2026-11-29T14:20:41.000Z" } }), "2026-11-29 22:20:37 北京时间");
  assert.equal(cardSeenTime({ source_time: "2026-11-29T14:20:37.000Z", launch: { created_at: "2026-11-29T14:20:41.000Z" } }), "2026-11-29 22:20:37 北京时间");
  assert.equal(discoveryTime({ source_time: null, launch: { created_at: "2026-11-29T14:20:37.000Z" } }), "2026-11-29 22:20:37 北京时间");
  assert.equal(discoveryTime({ source_time: "not-a-time", launch: { created_at: "2026-11-29T14:20:37.000Z" } }), PENDING);
  assert.equal(discoveryTime({ source_time: null, launch: null }), UNCONFIRMED);
  assert.equal(pushTime({ first_seen_at: "2026-11-29T14:20:41.000Z" }), "2026-11-29 22:20:41 北京时间");
  assert.equal(pushTime(undefined, { first_seen_at: "2026-11-29T14:20:41.000Z" }), "2026-11-29 22:20:41 北京时间");
});

function snowballFeed(extra: Record<string, unknown> = {}) {
  return parseModeWatchFeed({
    version: 1,
    updated_at: "2026-11-29T14:21:00.000Z",
    modes: [{
      mode_id: "super-snowball",
      platform: "Flap",
      name: "超级雪球",
      chain_id: 56,
      contract_addresses: [LAUNCHER],
      first_seen_at: "2026-11-29T14:20:41.000Z",
      source_time: "2026-11-29T14:20:37.000Z",
      stage_label: "未开盘",
      official_url: `https://flap.sh/launcher/${LAUNCHER}?chain=bnb&lang=zh`,
      ...extra,
    }],
    alerts: [],
    sources: {},
  });
}

test("super snowball card shows how to play and what to watch without inventing chain data", () => {
  const parsed = snowballFeed();
  assert.ok(parsed);
  parsed.modes[0]!.launch = profileFromIndex(parseLauncherIndexPayload(SNOWBALL)[0]!);
  const html = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: parsed }} />);
  assert.match(html, /Flap · BSC/);
  assert.equal(html.includes("玩法简介"), false);
  assert.equal(html.includes("结合 Agent ID"), false);
  assert.match(html, /核心规则/);
  assert.match(html, /认购：/);
  assert.match(html, /每份0\.01 BNB，目标募集200 BNB。/);
  assert.match(html, /资格：/);
  assert.match(html, /Agent ID 基础额度20份，成功邀请一名首次参与者增加2份。/);
  assert.match(html, /分配：/);
  assert.match(html, /50%加池、35%销毁储备、15%运营。/);
  assert.match(html, /交易：/);
  assert.match(html, /买卖税3%，用于回购。/);
  assert.match(html, /退款：/);
  assert.match(html, /到期未开盘退本金及预存服务费，salt费不退。/);
  assert.match(html, /要盯的合约/);
  assert.match(html, /BSC Mainnet \(chainId: 56\)/);
  assert.match(html, /超级雪球 \/ Super Snowball \(Flap Pool Launch\)/);
  assert.match(html, /合约包/);
  assert.match(html, new RegExp(LAUNCHER));
  assert.match(html, new RegExp(FACTORY));
  assert.match(html, /每份价格/);
  assert.match(html, /0\.01 BNB/);
  assert.match(html, /20,000/);
  assert.match(html, /代币入池比例/);
  assert.match(html, /7\.14%/);
  assert.equal(html.includes("714%"), false);
  assert.equal(html.includes("714 bps"), false);
  assert.equal(html.includes("规则说明"), false);
  assert.equal(html.includes("价格操纵"), false);
  assert.equal(html.includes("人工恢复"), false);
  assert.match(html, /发现时间 2026-11-29 22:20:37 北京时间 · 推送时间 2026-11-29 22:20:41 北京时间/);
  assert.equal(html.includes("推送时间 2026-11-29 22:20:37"), false);
  assert.equal(html.includes("发现时间 2026-11-29 22:20:41"), false);
  assert.equal(html.includes("链上状态"), false);
  assert.equal(html.includes("预计开盘代币 CA"), false);
  assert.equal(html.includes("IdentityGate"), false);
  assert.equal(html.includes("Trigger 服务费合约"), false);
  assert.equal(html.includes("截止退款时间"), false);
  assert.equal(html.includes("当前进度"), false);
  assert.equal(html.includes("不调用公开 RPC"), false);
  assert.equal(html.includes("0x97c5423cd7c10cb9ccf4074c69dcdfef4cb87777"), false);
  assert.equal(html.includes("0xf80b7e7a4ad3f676b73f1de37af48b047859fcc8"), false);
  assert.equal(html.includes("0xcf4ee25035cf883895110f367f5ba8172416a7f9"), false);
  assert.equal(html.includes("0.0002"), false);
  assert.equal(html.includes("super-snowball/0.1.7"), false);
  assert.match(html, /<details class="ff-card-wrap">/);
  assert.equal(/<details class="ff-(?:card-wrap|alert)"[^>]*\sopen/.test(html), false);
  assert.match(html, /核心规则/);
  assert.match(html, /要盯的合约/);
});

test("launched alert cards also start collapsed with discovery before push", () => {
  const parsed = parseModeWatchFeed({
    modes: [],
    alerts: [{
      id: "snow-alert",
      platform: "Flap",
      name: "超级雪球",
      change: "new_mode",
      chain_id: 56,
      stage_label: "未开盘",
      source_time: "2026-11-29T14:20:37.000Z",
      first_seen_at: "2026-11-29T14:20:41.000Z",
      contract_addresses: [LAUNCHER],
    }],
    sources: {},
  });
  assert.ok(parsed);
  parsed.alerts[0]!.launch = profileFromIndex(parseLauncherIndexPayload(SNOWBALL)[0]!);
  const html = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: parsed }} />);
  assert.match(html, /<details class="ff-alert">/);
  assert.equal(/<details class="ff-alert"[^>]*\sopen/.test(html), false);
  assert.match(html, /发现时间 2026-11-29 22:20:37 北京时间 · 推送时间 2026-11-29 22:20:41 北京时间/);
  assert.match(html, /核心规则/);
  assert.match(html, /7\.14%/);
});

test("core rules stay short and only use facts present in that launch", () => {
  const profile = profileFromIndex(parseLauncherIndexPayload(SNOWBALL)[0]!);
  const other = "每份1 BNB，100份开盘。到期未开盘退本金。";
  const rules = coreRules(other, { ...profile, summary_zh: other, target_raise: "100" });
  assert.deepEqual(rules.map(rule => rule.label), ["认购", "退款"]);
  assert.equal(rules[0]?.text, "每份1 BNB，目标募集100 BNB。");
});

test("index enrichment fills a flap card from the official launcher endpoint and leaves other chains alone", async () => {
  const calls: string[] = [];
  const fetchImpl = async (input: string) => {
    const url = new URL(input);
    calls.push(url.toString());
    assert.equal(url.origin, "https://flap.sh");
    assert.equal(url.pathname, "/api/launcher-index");
    assert.equal(url.searchParams.get("chain"), "bnb");
    if (url.searchParams.get("launcher") === LAUNCHER) return new Response(JSON.stringify(SNOWBALL), { status: 200 });
    return new Response("no", { status: 404 });
  };
  const parsed = snowballFeed({ source_time: null, first_seen_at: "2026-11-29T14:20:41.000Z" });
  assert.ok(parsed);
  const enriched = await enrichModeWatchFeed(parsed, { fetch: fetchImpl, cache: new Map(), now: () => 1_000 });
  assert.equal(parsed.modes[0]?.launch, null);
  assert.equal(enriched.modes[0]?.launch?.title_en, "Super Snowball");
  assert.equal(enriched.modes[0]?.launch?.factory, FACTORY);
  assert.equal(enriched.modes[0]?.launch?.predicted_token, null);
  assert.equal(discoveryTime(enriched.modes[0]), "2026-11-29 22:20:37 北京时间");
  assert.equal(cardSeenTime(undefined, enriched.modes[0]), "2026-11-29 22:20:37 北京时间");
  assert.equal(pushTime(undefined, enriched.modes[0]), "2026-11-29 22:20:41 北京时间");
  assert.equal(calls.length, 1);
  const otherChain = parseModeWatchFeed({
    modes: [{ mode_id: "other-chain", platform: "Flap", name: "超级雪球", chain_id: 1, contract_addresses: [LAUNCHER] }],
    alerts: [],
    sources: {},
  });
  assert.ok(otherChain);
  const untouched = await enrichModeWatchFeed(otherChain, { fetch: fetchImpl, cache: new Map(), now: () => 2_000 });
  assert.equal(untouched.modes[0]?.launch, null);
  assert.equal(calls.length, 1);
  const nameOnly = () => {
    const feed = parseModeWatchFeed({
      modes: [],
      alerts: [{ id: "named", platform: "Flap", name: "超级雪球", change: "new_mode", contract_addresses: [] }],
      sources: {},
    });
    assert.ok(feed);
    return feed;
  };
  const named = await enrichModeWatchFeed(nameOnly(), {
    fetch: async () => new Response(JSON.stringify({ items: [SNOWBALL] }), { status: 200 }),
    cache: new Map(),
    now: () => 3_000,
  });
  assert.equal(named.alerts[0]?.launch?.launcher, LAUNCHER);
  const collided = await enrichModeWatchFeed(nameOnly(), {
    fetch: async () => new Response(JSON.stringify({ items: [SNOWBALL, { ...SNOWBALL, launcher: "0x1111111111111111111111111111111111111111" }] }), { status: 200 }),
    cache: new Map(),
    now: () => 4_000,
  });
  assert.equal(collided.alerts[0]?.launch, null);
  const failed = await enrichModeWatchFeed(snowballFeed({ source_time: null, launch: null }), {
    fetch: async () => { throw new Error("down"); },
    cache: new Map(),
    now: () => 5_000,
  });
  assert.equal(failed.modes[0]?.launch, null);
  assert.equal(discoveryTime(failed.modes[0]), UNCONFIRMED);
  assert.equal(pushTime(undefined, failed.modes[0]), "2026-11-29 22:20:41 北京时间");
});

test("a recorded chain field is kept when the index does not have it", async () => {
  const parsed = snowballFeed({
    launch: {
      predicted_token: "0x1111111111111111111111111111111111111111",
      predicted_deployed: false,
      fee_contract: "0x2222222222222222222222222222222222222222",
      fee_wei: "200000000000000",
      refund_at: "2026-12-14T14:20:37.000Z",
      progress: "未开盘，已售 129/20,000 份",
      progress_as_of: "2026-11-29T14:33:00.000Z",
    },
  });
  assert.ok(parsed);
  const enriched = await enrichModeWatchFeed(parsed, {
    fetch: async () => new Response(JSON.stringify(SNOWBALL), { status: 200 }),
    cache: new Map(),
    now: () => 6_000,
  });
  const html = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: enriched }} />);
  assert.match(html, /0x1111111111111111111111111111111111111111（未部署）/);
  assert.match(html, /0x2222222222222222222222222222222222222222（当前 getFee\(\) = 200000000000000 wei = 0\.0002 BNB）/);
  assert.match(html, /1797258037（2026-12-14 22:20:37 北京时间）/);
  assert.match(html, /截至 2026-11-29 22:33:00 北京时间：未开盘，已售 129\/20,000 份/);
  assert.equal(html.includes("链上状态"), false);
  assert.equal(enriched.modes[0]?.launch?.title_en, "Super Snowball");
});

const CORLA = "0x665693d16fce1a5251dccc956fdbd415121b6ec7";
const CORLA_PAGE = `https://flap.sh/launcher/${CORLA}?chain=bnb&lang=zh`;

test("official site link rewrites a bare bsc flap launcher url and keeps other https urls", () => {
  const four = "https://four.meme/token/0x19683a9d2a31508847a026dfe77f53a05a084444";
  const apps = "https://flap.sh/apps/pool";
  const already = `https://flap.sh/launcher/${CORLA}?chain=bnb&lang=en`;
  const bnbOnly = `https://flap.sh/launcher/${CORLA}?chain=bnb`;
  const testnet = `https://flap.sh/launcher/${CORLA}?chain=bnb-testnet&lang=zh`;
  const bare = `https://flap.sh/launcher/${CORLA}`;
  assert.equal(officialSiteHref({ official_url: "https://flap.sh/example", chain_id: 56, launch: { launcher: LAUNCHER, chain_id: 56 } }), "https://flap.sh/example");
  assert.equal(officialSiteHref({ official_url: four, platform: "Four.meme", chain_id: 56 }), four);
  assert.equal(officialSiteHref({ official_url: apps, platform: "Flap", chain_id: 56, launch: { launcher: CORLA, chain_id: 56 } }), apps);
  assert.equal(officialSiteHref({ official_url: already, platform: "Flap", chain_id: 56, launch: { launcher: CORLA, chain_id: 56 } }), already);
  assert.equal(officialSiteHref({ official_url: bnbOnly, platform: "Flap", chain_id: 56, launch: { launcher: CORLA, chain_id: 56 } }), bnbOnly);
  assert.equal(officialSiteHref({ official_url: testnet, platform: "Flap", chain_id: 56, launch: { launcher: CORLA, chain_id: 56 } }), testnet);
  assert.equal(officialSiteHref({ official_url: bare, platform: "Flap", chain_id: 97, launch: { launcher: CORLA, chain_id: 97 } }), bare);
  assert.equal(officialSiteHref({ official_url: bare, platform: "Flap", chain_id: 56, launch: { launcher: CORLA, chain_id: 56 } }), CORLA_PAGE);
  assert.equal(officialSiteHref({ official_url: `https://flap.sh/launcher/${CORLA.toUpperCase()}/`, platform: "Flap", chain_id: "56" }), CORLA_PAGE);
  assert.equal(officialSiteHref({ official_url: `https://flap.sh/launcher/${CORLA}?lang=zh`, platform: "Flap", chain_id: 56, launch: { launcher: LAUNCHER, chain_id: 56 } }), CORLA_PAGE);
  assert.equal(officialSiteHref({ platform: "Flap", chain_id: 56, launch: { launcher: CORLA, chain_id: 56 } }), CORLA_PAGE);
  assert.equal(officialSiteHref({ platform: "Flap", chain_id: "56", launch: { launcher: `0x${CORLA.slice(2).toUpperCase()}`, chain_id: 56 } }), CORLA_PAGE);
  assert.equal(officialSiteHref({ chain_id: 56, launch: { launcher: CORLA, chain_id: null } }), CORLA_PAGE);
  assert.equal(officialSiteHref({ platform: "Flap", launch: { launcher: CORLA, chain_id: 56 } }), CORLA_PAGE);
  assert.equal(officialSiteHref({ platform: "Flap", chain_id: 1, launch: { launcher: CORLA, chain_id: 56 } }), null);
  assert.equal(officialSiteHref({ platform: "Flap", chain_id: 56, launch: { launcher: "not-an-address", chain_id: 56 } }), null);
  assert.equal(officialSiteHref({ platform: "Flap", chain_id: 56, launch: null }), null);
  assert.equal(officialSiteHref({ platform: "Four.meme", chain_id: 56, launch: { launcher: CORLA, chain_id: 56 } }), null);
  assert.equal(officialSiteHref({ platform: "Four.meme", chain_id: 56, contract_addresses: [CORLA] } as { platform: string; chain_id: number }), null);
  assert.equal(officialSiteHref({ official_url: "http://flap.sh/launcher/" + CORLA, platform: "Flap", chain_id: 56, launch: null }), null);
  assert.equal(officialSiteHref({ official_url: "javascript:alert(1)", platform: "Flap", chain_id: 56, launch: { launcher: CORLA, chain_id: 56 } }), CORLA_PAGE);
  assert.equal(officialSiteHref({ official_url: "https://user:pass@flap.sh/launcher/" + CORLA, platform: "Flap", chain_id: 56, launch: { launcher: CORLA, chain_id: 56 } }), CORLA_PAGE);
  assert.equal(officialSiteHref(null), null);
});

test("collapsed cards show 去官网看 when an official page is known and omit it otherwise", () => {
  const fourPage = "https://four.meme/token/0x19683a9d2a31508847a026dfe77f53a05a084444";
  const corla = parseModeWatchFeed({
    modes: [{ mode_id: "four-token", platform: "Four.meme", name: "Four 代币", chain_id: 56, official_url: fourPage }],
    alerts: [{
      id: "corla",
      platform: "Flap",
      name: "Corla 募集发射",
      change: "new_mode",
      chain_id: 56,
      stage_label: "待研究",
      verification_status: "pending",
      source_time: "2026-11-30T08:18:17.000Z",
      first_seen_at: "2026-11-30T08:19:16.000Z",
      official_url: `https://flap.sh/launcher/${CORLA}`,
      launch: {
        chain_id: 56,
        launcher: CORLA,
        title_zh: "Corla 募集发射",
        title_en: "Corla Mint Launch",
        target_raise: "3",
        pool_token_ratio_bps: 5000,
      },
    }],
    sources: {},
  });
  assert.ok(corla);
  const html = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: corla }} />);
  assert.match(html, /<details class="ff-alert">/);
  assert.equal(/<details class="ff-alert"[^>]*\sopen/.test(html), false);
  const href = CORLA_PAGE.replace(/&/g, "&amp;").replace(/[?]/g, "\\?");
  assert.match(html, new RegExp(`<a class="ff-site" href="${href}" target="_blank" rel="noopener noreferrer">去官网看</a>`));
  assert.equal(html.includes(`href="https://flap.sh/launcher/${CORLA}"`), false);
  assert.ok(html.includes(`<a class="ff-site" href="${fourPage}" target="_blank" rel="noopener noreferrer">去官网看</a>`));
  assert.match(html, /发现时间 2026-11-30 16:18:17 北京时间 · 推送时间 2026-11-30 16:19:16 北京时间/);
  assert.equal(html.includes("玩法简介"), false);
  assert.equal(html.includes("链上状态"), false);

  const bare = parseModeWatchFeed({
    modes: [{ mode_id: "four-only", platform: "Four.meme", name: "没有官网", chain_id: 56, contract_addresses: [CORLA] }],
    alerts: [{ id: "no-url", platform: "Flap", name: "没有地址", change: "new_mode", chain_id: 56 }],
    sources: {},
  });
  assert.ok(bare);
  const quiet = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: bare }} />);
  assert.equal(quiet.includes("去官网看"), false);
  assert.equal(quiet.includes("flap.sh/launcher"), false);
  assert.equal(quiet.includes("four.meme/token"), false);
});

test("launcher index client stays on the official https endpoint", () => {
  const source = readFileSync(new URL("./flap-launcher-index.ts", import.meta.url), "utf8");
  assert.equal(source.includes("MODE_WATCH_ALLOW_PUBLIC_RPC"), false);
  assert.equal(source.includes("blxrbdn"), false);
  assert.equal(/https?:\/\/(?!flap\.sh)/.test(source), false);
});


test("project preview stays visible and distinguishes creation, participation and trading", () => {
  const feed = parseModeWatchFeed({
    modes: [
      { mode_id: "a", name: "4Gacha", platform: "Four.meme", stage: "CREATE_PAUSED",
        summary: "用交易积分抽奖。", participation_method: "交易积累积分" },
      { mode_id: "b", name: "募集", stage_label: "开放参与" },
      { mode_id: "c", name: "测试", chain_id: 97, stage_label: "已开盘" },
      { mode_id: "d", name: "模板", stage_label: "已上线" },
      { mode_id: "e", name: "缺状态" },
    ],
  });
  assert.ok(feed);
  const html = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed }} />);
  const summaries = Array.from(html.matchAll(/<summary[^>]*>(.*?)<\/summary>/gs), match => match[1] ?? "");
  assert.ok(summaries.some(card => card.includes("4Gacha") && card.includes("用交易积分抽奖") && card.includes("模板已登记，创建暂停") && card.includes("交易积累积分")));
  assert.ok(summaries.some(card => card.includes("开放参与不等于已开盘")));
  assert.ok(summaries.some(card => card.includes("测试不等于正式开放")));
  assert.ok(summaries.some(card => card.includes("尚未核实正式开盘")));
  assert.ok(summaries.some(card => card.includes("阶段待核实")));
});
