import React from "react";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ModeWatchBoard } from "../app/flap-fourmeme/board.tsx";
import {
  EMPTY_COPY,
  PENDING,
  formatBeijing,
  parseModeWatchFeed,
  sourceStatusView,
  textOrPending,
  alertPlatform,
  alertSpeechText,
  flapVoiceEnabled,
  createAlertVoiceGate,
  discoveryTime,
  matchesPlatformFilter,
  platformBucket,
} from "./mode-watch-feed.ts";
import { readModeWatchFeed } from "./mode-watch-feed-server.ts";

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

test("board renders the public fields and keeps internal fields off the page", () => {
  const parsed = parseModeWatchFeed(FEED);
  assert.ok(parsed);
  assert.equal(parsed.modes[0]?.priority, "P0");
  assert.equal(parsed.modes[0]?.stage, "open");
  assert.equal(parsed.alerts[0]?.id, "alert-1");
  const html = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: parsed }} />);
  assert.match(html, /FLAP\/FOURMEME监控/);
  assert.match(html, /未启用/);
  assert.match(html, /失败/);
  assert.match(html, /部分成功/);
  assert.match(html, /平台/);
  assert.match(html, /当前阶段/);
  assert.match(html, /开放参与/);
  assert.match(html, /原始简介/);
  assert.match(html, /有依据的简介/);
  assert.match(html, /分析稍后补上/);
  assert.match(html, /示例玩法/);
  assert.match(html, /2026-11-28 16:00:00 北京时间/);
  assert.equal(html.includes("合约地址"), false);
  assert.equal(html.includes("发现来源"), false);
  assert.equal(html.includes("原始证据"), false);
  assert.equal(html.includes("重复卡片不应出现"), false);
  assert.equal(html.includes("P0"), false);
  assert.equal(html.includes("alert-1"), false);
  assert.equal(html.includes("mode-a"), false);
  assert.equal(html.includes(">open<"), false);
  assert.equal(html.includes("待核实"), false);
  assert.equal(html.includes("首报摘要"), false);
  assert.equal(html.includes("参与方式"), false);
});

test("board explains a missing snapshot without inventing modes", () => {
  const html = renderToStaticMarkup(<ModeWatchBoard load={{ ok: false, reason: "missing" }} />);
  assert.match(html, /FLAP\/FOURMEME监控/);
  assert.match(html, new RegExp(EMPTY_COPY.missing));
});

test("discovery time uses first_seen_at in Beijing time and stays 待核实 when missing", () => {
  const parsed = parseModeWatchFeed(FEED);
  assert.ok(parsed);
  assert.equal(discoveryTime(parsed.modes[0]), "2026-11-28 16:00:00 北京时间");
  assert.equal(discoveryTime(parsed.alerts[0]?.brief), "2026-11-28 15:00:00 北京时间");
  assert.equal(discoveryTime({ first_seen_at: null }), PENDING);
});

test("alert speech is the short line only for a first appearance or a real stage change", () => {
  const parsed = parseModeWatchFeed(FEED);
  assert.ok(parsed);
  const base = parsed.alerts[0]!;
  assert.equal(base.change, "new_mode");
  assert.equal(alertSpeechText(base), "示例玩法 · 开放参与");
  assert.equal(alertSpeechText(base)!.includes("P0"), false);
  const royalty = {
    ...base,
    name: "不用这个名称",
    priority: "P1",
    change: "stage_change",
    change_summary: "不要朗读变化说明",
    summary: "不要朗读简介",
    first_seen_at: "2026-11-28T07:00:00.000Z",
    brief: { ...base.brief!, name: "Royalty", mechanism: "不要朗读机制", stage_label: "已上线", first_seen_at: "2026-11-28T07:00:00.000Z" },
  };
  assert.equal(alertSpeechText(royalty), "Royalty · 已上线");
  assert.equal(alertSpeechText({ ...royalty, change: "unknown_mode" }), "Royalty · 已上线");
  assert.equal(alertSpeechText({ ...royalty, brief: null, name: "Royalty", stage_label: "已上线" }), "Royalty · 已上线");
  assert.equal(alertSpeechText(royalty)!.includes("P1"), false);
  const configChange = {
    ...royalty,
    id: "6b507b9d36e600f81d5a51cc8d91a606",
    change: "new_rule",
    rest: { raisedAmount: 1 },
  };
  assert.equal(alertSpeechText(configChange), null);
  assert.equal(alertSpeechText({ ...royalty, change: "rule_update" }), null);
  assert.equal(alertSpeechText({ ...royalty, change: null }), null);
  assert.equal(alertSpeechText(royalty)!.includes("发现时间"), false);
  assert.equal(alertSpeechText(royalty)!.includes("2026"), false);
  assert.equal(alertSpeechText(royalty)!.includes("不要朗读"), false);
  assert.equal(alertSpeechText(royalty)!.includes("raisedAmount"), false);
  assert.equal(alertSpeechText(royalty)!.includes("分析稍后补上"), false);
  assert.equal(alertSpeechText({ ...royalty, name: null, priority: null, stage_label: null, brief: null }), null);
});

test("voice gate baselines the first snapshot and only returns later new alert ids", () => {
  const parsed = parseModeWatchFeed(FEED);
  assert.ok(parsed);
  const gate = createAlertVoiceGate();
  assert.deepEqual(gate.ingest(parsed.alerts).map(item => item.id), []);
  assert.deepEqual(gate.ingest(parsed.alerts).map(item => item.id), []);
  const extra = { ...parsed.alerts[0]!, id: "alert-2", change: "unknown_mode", name: "后出现的提醒" };
  const rule = { ...parsed.alerts[0]!, id: "6b507b9d36e600f81d5a51cc8d91a606", change: "new_rule", rest: { raisedAmount: 1 } };
  const fresh = gate.ingest([parsed.alerts[0]!, extra, rule]);
  assert.deepEqual(fresh.map(item => item.id), ["alert-2"]);
  assert.deepEqual(gate.ingest([extra, rule]).map(item => item.id), []);
  const stage = { ...parsed.alerts[0]!, id: "alert-3", change: "stage_change" };
  assert.deepEqual(gate.ingest([stage, rule]).map(item => item.id), ["alert-3"]);
});

test("board details expose discovery time and hide empty or internal fields", () => {
  const parsed = parseModeWatchFeed({
    ...FEED,
    alerts: [{
      id: "6b507b9d36e600f81d5a51cc8d91a606",
      mode_id: "mode-royalty",
      platform: "Four.meme",
      name: "Royalty",
      priority: "P1",
      stage: "live",
      stage_label: "已上线",
      verification_status: "unverified",
      change: "new_rule",
      change_summary: '{"raisedAmount": 1.2, "block_hash": "abc"...',
      summary: "Official royalty pool for creators.",
      summary_zh: "创作者分成池。",
      first_seen_at: "2026-11-28T07:00:00.000Z",
      first_source: "four-http",
      source_time: "2026-11-28T06:00:00.000Z",
      observed_at: "2026-11-28T07:30:00.000Z",
      identified_at: "2026-11-28T07:31:00.000Z",
      saved_at: "2026-11-28T07:32:00.000Z",
      chain_id: 56,
      contract_addresses: ["0x1111111111111111111111111111111111111111"],
      participation_url: "https://four.meme/royalty",
      official_url: "https://four.meme/evidence",
      rules: ["template"],
      signal: "internal-signal",
      block_hash: "0xabc",
      network: "BSC",
      raisedAmount: 1.2,
      evidence: [{ url: "https://four.meme/evidence", description: "官方页面写明分成规则。" }],
    }],
  });
  assert.ok(parsed);
  assert.equal(parsed.alerts[0]?.id, "6b507b9d36e600f81d5a51cc8d91a606");
  assert.equal(parsed.alerts[0]?.priority, "P1");
  assert.equal(parsed.alerts[0]?.chain_id, 56);
  assert.equal(parsed.alerts[0]?.change, "new_rule");
  const html = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: parsed }} />);
  assert.match(html, /Royalty/);
  assert.match(html, /待确认/);
  assert.match(html, /平台/);
  assert.match(html, /Four\.meme/);
  assert.match(html, /发现时间/);
  assert.match(html, /2026-11-28 15:00:00 北京时间/);
  assert.match(html, /当前阶段/);
  assert.match(html, /已上线/);
  assert.match(html, /原始简介/);
  assert.match(html, /创作者分成池。/);
  assert.match(html, /分析稍后补上/);
  assert.equal(html.includes("Official royalty pool"), false);
  assert.equal(html.includes("AI 玩法简介"), false);
  assert.equal(html.includes("本次变化"), false);
  assert.equal(html.includes("募集金额"), false);
  assert.equal(html.includes("合约地址"), false);
  assert.equal(html.includes("0x1111111111111111111111111111111111111111"), false);
  assert.equal(html.includes("原始证据"), false);
  assert.equal(html.includes("6b507b9d36e600f81d5a51cc8d91a606"), false);
  assert.equal(html.includes("mode-royalty"), false);
  assert.equal(html.includes("P1"), false);
  assert.equal(html.includes(">live<"), false);
  assert.equal(html.includes("unverified"), false);
  assert.equal(html.includes("new_rule"), false);
  assert.equal(html.includes("block_hash"), false);
  assert.equal(html.includes(">56<"), false);
  assert.equal(html.includes("internal-signal"), false);
  assert.equal(html.includes("15:30:00"), false);
  assert.equal(html.includes("15:31:00"), false);
  assert.equal(html.includes("15:32:00"), false);
  assert.equal(html.includes("template"), false);
  assert.equal(html.includes("首报摘要"), false);
  assert.equal(html.includes("待核实"), false);
  assert.equal(html.includes('{"raisedAmount"'), false);
  assert.match(html, /<details class="ff-alert">/);
});

test("alerts and mode cards come before a collapsed source list", () => {
  const parsed = parseModeWatchFeed(FEED);
  assert.ok(parsed);
  const html = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: parsed }} />);
  const alertsAt = html.indexOf(">提醒<");
  const modesAt = html.indexOf(">玩法卡片<");
  const sourcesAt = html.indexOf(">来源状态<");
  assert.ok(alertsAt >= 0 && modesAt > alertsAt && sourcesAt > modesAt);
  assert.match(html, /<details class="ff-sources">/);
  assert.doesNotMatch(html, /<details class="ff-sources"[^>]*\sopen(?:=|"|\s|>)/);
  assert.match(html, /<details class="ff-alert">/);
  assert.match(html, /<details class="ff-card-wrap">/);
  const css = readFileSync(new URL("../app/flap-fourmeme/flap-fourmeme.css", import.meta.url), "utf8");
  const detailsRule = css.match(/\.ff-page \.ff-alert, \.ff-page \.ff-card-wrap, \.ff-page \.ff-sources \{[^}]+\}/)?.[0] ?? "";
  assert.match(detailsRule, /display:\s*block/);
  assert.doesNotMatch(detailsRule, /display:\s*flex/);
});

test("platform filter separates Flap and Four.meme without opening the source list", () => {
  const parsed = parseModeWatchFeed({
    ...FEED,
    alerts: [
      { id: "flap-alert", platform: "Flap", name: "Flap玩法", priority: "P1", stage_label: "已上线" },
      { id: "four-alert", platform: "Four.meme", name: "Four玩法", priority: "P2", stage_label: "预热" },
      { id: "unknown-alert", name: "没有平台", priority: "P0", stage_label: "观察" },
    ],
    modes: [
      { mode_id: "flap-mode", platform: "flap", name: "Flap卡片", first_seen_at: "2026-11-28T08:00:00.000Z" },
      { mode_id: "four-mode", platform: "FOUR.MEME", name: "Four卡片" },
    ],
    sources: {
      "flap-apps": { enabled: true, status: "ok", last_ok: "2026-11-28T16:00:00.000Z" },
      "four-http": { enabled: true, status: "ok", last_ok: "2026-11-28T16:00:00.000Z" },
      "github": { enabled: true, status: "ok", platform: "Four.meme" },
    },
  });
  assert.ok(parsed);
  assert.equal(platformBucket("Flap"), "flap");
  assert.equal(platformBucket("Four.meme"), "four");
  assert.equal(platformBucket("four-http"), "other");
  assert.equal(matchesPlatformFilter(null, "flap"), false);
  assert.equal(matchesPlatformFilter(null, "all"), true);
  const all = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: parsed }} />);
  const filterAt = all.indexOf("平台筛选");
  const alertsAt = all.indexOf(">提醒<");
  assert.ok(filterAt >= 0 && filterAt < alertsAt);
  assert.match(all, /aria-pressed="true"/);
  assert.match(all, />全部</);
  assert.match(all, />Flap</);
  assert.match(all, />Four\.meme</);
  assert.match(all, /Flap玩法/);
  assert.match(all, /Four玩法/);
  assert.match(all, /没有平台/);
  const onlyFlap = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: parsed }} filter="flap" />);
  assert.match(onlyFlap, /Flap玩法/);
  assert.match(onlyFlap, /Flap卡片/);
  assert.equal(onlyFlap.includes("Four玩法"), false);
  assert.equal(onlyFlap.includes("Four卡片"), false);
  assert.equal(onlyFlap.includes("没有平台"), false);
  assert.match(onlyFlap, /flap-apps/);
  assert.equal(onlyFlap.includes("four-http"), false);
  assert.equal(onlyFlap.includes(">github<"), false);
  assert.match(onlyFlap, /<details class="ff-sources">/);
  assert.doesNotMatch(onlyFlap, /<details class="ff-sources"[^>]*\sopen(?:=|"|\s|>)/);
  const onlyFour = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: parsed }} filter="four" />);
  assert.match(onlyFour, /Four玩法/);
  assert.match(onlyFour, /Four卡片/);
  assert.equal(onlyFour.includes("Flap玩法"), false);
  assert.match(onlyFour, /four-http/);
  assert.match(onlyFour, />github</);
  assert.equal(onlyFour.includes("flap-apps"), false);
  assert.match(onlyFour, /预热/);
  assert.equal(onlyFour.includes("P2"), false);
  assert.equal(onlyFour.includes("待核实"), false);
  const gate = createAlertVoiceGate();
  assert.deepEqual(gate.ingest(parsed.alerts).map(item => item.id), []);
  const flapAlerts = parsed.alerts.filter(alert => matchesPlatformFilter(alertPlatform(alert), "flap"));
  const fourAlerts = parsed.alerts.filter(alert => matchesPlatformFilter(alertPlatform(alert), "four"));
  assert.deepEqual(gate.ingest(flapAlerts).map(item => item.id), []);
  assert.deepEqual(gate.ingest(fourAlerts).map(item => item.id), []);
  assert.deepEqual(gate.ingest(parsed.alerts).map(item => item.id), []);
});

test("DeepSeek notes fill the same card later and never expose a key", () => {
  const secret = "sk-test-secret-value";
  const base = {
    id: "alert-royalty",
    mode_id: "mode-royalty",
    platform: "Four.meme",
    name: "Royalty",
    stage_label: "已上线",
    first_seen_at: "2026-11-28T07:00:00.000Z",
    summary: "官方原文简介",
    api_key: secret,
    analysis: { api_key: secret, summary: null },
  };
  const early = parseModeWatchFeed({ ...FEED, alerts: [base], modes: [{ ...FEED.modes[0], mode_id: "mode-royalty", name: "Royalty", api_key: secret }] });
  assert.ok(early);
  assert.equal(JSON.stringify(early).includes(secret), false);
  const earlyHtml = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: early }} />);
  assert.equal((earlyHtml.match(/alert-royalty/g) ?? []).length, 0);
  assert.equal((earlyHtml.match(/<details class="ff-alert">/g) ?? []).length, 1);
  assert.match(earlyHtml, /原始简介/);
  assert.match(earlyHtml, /官方原文简介/);
  assert.match(earlyHtml, /分析稍后补上/);
  const filled = { summary: "分成池按交易额返还创作者。", innovation: "把版税写进发行规则。", participation: "持有代币即可参与。" };
  const later = parseModeWatchFeed({
    ...FEED,
    alerts: [{ ...base, analysis: filled }],
    modes: [{ mode_id: "mode-royalty", platform: "Four.meme", name: "Royalty", stage_label: "已上线", summary: "官方原文简介", analysis: filled }],
  });
  assert.ok(later);
  assert.equal(later.alerts[0]?.id, early.alerts[0]?.id);
  const laterHtml = renderToStaticMarkup(<ModeWatchBoard load={{ ok: true, feed: later }} />);
  assert.equal((laterHtml.match(/<details class="ff-alert">/g) ?? []).length, 1);
  assert.match(laterHtml, /AI 玩法简介/);
  assert.match(laterHtml, /分成池按交易额返还创作者。/);
  assert.match(laterHtml, /AI 核心创新分析/);
  assert.match(laterHtml, /把版税写进发行规则。/);
  assert.match(laterHtml, /AI 参与方式分析/);
  assert.match(laterHtml, /持有代币即可参与。/);
  assert.equal(laterHtml.includes("分析稍后补上"), false);
  assert.equal(laterHtml.includes("官方原文简介"), false);
  assert.equal(laterHtml.includes(secret), false);
  const gate = createAlertVoiceGate();
  assert.deepEqual(gate.ingest(early.alerts).map(item => item.id), []);
  assert.deepEqual(gate.ingest(later.alerts).map(item => item.id), []);
});

test("flap page voice is on until this page has a saved off choice", () => {
  assert.equal(flapVoiceEnabled(null), true);
  assert.equal(flapVoiceEnabled("on"), true);
  assert.equal(flapVoiceEnabled("unset"), true);
  assert.equal(flapVoiceEnabled("off"), false);
});

test("logged-in readers are admitted to the flap page and feed", () => {
  const source = readFileSync(new URL("../../../modules/auth/src/server.ts", import.meta.url), "utf8");
  assert.match(source, /\/\^\\\/flap-fourmeme\$\//);
  assert.match(source, /\/\^\\\/api\\\/v1\\\/mode-watch\\\/feed\$\//);
  const login = readFileSync(new URL("../components/auth/forms.tsx", import.meta.url), "utf8");
  assert.match(login, /flap-fourmeme/);
  assert.match(login, /不开放公开注册/);
});
