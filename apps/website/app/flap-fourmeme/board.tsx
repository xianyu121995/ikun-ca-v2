'use client';

import React, { useState } from "react";
import { Badge, EmptyState, Panel } from "@ikun/ui";
import {
  EMPTY_COPY,
  PENDING,
  alertPlatform,
  discoveryTime,
  formatBeijing,
  matchesPlatformFilter,
  modePlatform,
  safeHref,
  sourceMatchesFilter,
  sourceStatusView,
  textOrPending,
  type FeedLoad,
  type FeedSource,
  type ModeAlert,
  type ModeBrief,
  type ModeCard,
  type PlatformFilter,
} from "../../lib/mode-watch-feed";

const PLATFORM_FILTERS: ReadonlyArray<{ id: PlatformFilter; label: string }> = [
  { id: "all", label: "全部" },
  { id: "flap", label: "Flap" },
  { id: "four", label: "Four.meme" },
];

function Field({ label, value, time = false }: { label: string; value: unknown; time?: boolean }) {
  const href = safeHref(value);
  let content: React.ReactNode = PENDING;
  if (time) content = formatBeijing(value);
  else if (href) content = <a href={href} rel="noreferrer">{href}</a>;
  else if (Array.isArray(value)) content = value.length ? <ul>{value.map((item, index) => <li key={index}><ValueView value={item} /></li>)}</ul> : PENDING;
  else if (value && typeof value === "object") content = <ValueView value={value} />;
  else content = textOrPending(value);
  return <div className="ff-field"><dt>{label}</dt><dd>{content}</dd></div>;
}

function ValueView({ value }: { value: unknown }) {
  if (value === null || value === undefined || value === "") return <>{PENDING}</>;
  const href = safeHref(value);
  if (href) return <a href={href} rel="noreferrer">{href}</a>;
  if (Array.isArray(value)) {
    if (!value.length) return <>{PENDING}</>;
    return <ul>{value.map((item, index) => <li key={index}><ValueView value={item} /></li>)}</ul>;
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (!entries.length) return <>{PENDING}</>;
    return <dl className="ff-grid">{entries.map(([key, item]) => <Field key={key} label={key} value={item} time={looksLikeTime(key, item)} />)}</dl>;
  }
  if (typeof value === "boolean" || typeof value === "number") return <>{String(value)}</>;
  return <>{textOrPending(value)}</>;
}

function looksLikeTime(key: string, value: unknown): boolean {
  if (typeof value !== "string" || !value.trim()) return false;
  return /(_at|time)$/i.test(key) && Number.isFinite(Date.parse(value));
}

function BriefBlock({ brief }: { brief: ModeBrief | null }) {
  if (!brief) return <p className="ff-note">提醒内容{PENDING}</p>;
  return <dl className="ff-grid">
    <Field label="平台" value={brief.platform} />
    <Field label="名称" value={brief.name} />
    <Field label="机制" value={brief.mechanism} />
    <Field label="首次发现时间" value={brief.first_seen_at} time />
    <Field label="首个来源" value={brief.first_source} />
    <Field label="最早证据" value={brief.first_evidence_url} />
    <Field label="阶段" value={brief.stage_label} />
    <Field label="阶段键" value={brief.stage} />
    <Field label="核实状态" value={brief.verification_status} />
    <Field label="已知地址" value={brief.contract_addresses} />
  </dl>;
}

function AlertDetails({ alert }: { alert: ModeAlert }) {
  return <dl className="ff-grid">
    <Field label="提醒 ID" value={alert.id} />
    <Field label="玩法 ID" value={alert.mode_id} />
    <Field label="平台" value={alert.platform} />
    <Field label="名称" value={alert.name} />
    <Field label="优先级" value={alert.priority} />
    <Field label="阶段" value={alert.stage_label} />
    <Field label="阶段键" value={alert.stage} />
    <Field label="核实状态" value={alert.verification_status} />
    <Field label="变化类型" value={alert.change} />
    <Field label="变化说明" value={alert.change_summary} />
    <Field label="简介" value={alert.summary} />
    <Field label="首次发现时间" value={alert.first_seen_at} time />
    <Field label="首个来源" value={alert.first_source} />
    <Field label="来源时间" value={alert.source_time} time />
    <Field label="观察到的时间" value={alert.observed_at} time />
    <Field label="识别时间" value={alert.identified_at} time />
    <Field label="落库时间" value={alert.saved_at} time />
    <Field label="链" value={alert.chain_id} />
    <Field label="合约地址" value={alert.contract_addresses} />
    <Field label="规则标签" value={alert.rules} />
    <Field label="参与入口" value={alert.participation_url} />
    <Field label="官方证据" value={alert.official_url} />
    <Field label="最早证据" value={alert.first_evidence} />
    <Field label="证据" value={alert.evidence} />
  </dl>;
}

function ModeDetails({ mode }: { mode: ModeCard }) {
  return <dl className="ff-grid">
    <Field label="玩法 ID" value={mode.mode_id} />
    <Field label="已合并旧 ID" value={mode.merged_mode_ids} />
    <Field label="平台" value={mode.platform} />
    <Field label="名称" value={mode.name} />
    <Field label="简介" value={mode.summary} />
    <Field label="最近变化" value={mode.change_summary} />
    <Field label="阶段" value={mode.stage_label} />
    <Field label="阶段键" value={mode.stage} />
    <Field label="优先级" value={mode.priority} />
    <Field label="核实状态" value={mode.verification_status} />
    <Field label="首次发现时间" value={mode.first_seen_at} time />
    <Field label="首个来源" value={mode.first_source} />
    <Field label="最早证据" value={mode.first_evidence} />
    <Field label="参与方式" value={mode.participation_method} />
    <Field label="参与资格" value={mode.participation_requirements} />
    <Field label="参与成本" value={mode.participation_cost} />
    <Field label="参与上限" value={mode.participation_limit} />
    <Field label="开放时间" value={mode.open_at} time />
    <Field label="结束时间" value={mode.close_at} time />
    <Field label="分配规则" value={mode.distribution_rules} />
    <Field label="领取规则" value={mode.claim_rules} />
    <Field label="解锁规则" value={mode.unlock_rules} />
    <Field label="卖出规则" value={mode.sell_rules} />
    <Field label="退款规则" value={mode.refund_rules} />
    <Field label="链" value={mode.chain_id} />
    <Field label="合约地址" value={mode.contract_addresses} />
    <Field label="ABI 来源" value={mode.abi_source} />
    <Field label="参与入口" value={mode.participation_url} />
    <Field label="官方证据" value={mode.official_url} />
    <Field label="调研出处" value={mode.research_links} />
    <Field label="待核实问题" value={mode.pending_questions} />
    <Field label="最后更新" value={mode.last_updated_at} time />
    <Field label="证据时间线" value={mode.evidence_timeline} />
  </dl>;
}

function ExtraFields({ rest }: { rest: Record<string, unknown> }) {
  const entries = Object.entries(rest);
  if (!entries.length) return null;
  return <section>
    <h3>其它字段</h3>
    <dl className="ff-grid">{entries.map(([key, value]) => <Field key={key} label={key} value={value} time={looksLikeTime(key, value)} />)}</dl>
  </section>;
}

function AlertCard({ alert }: { alert: ModeAlert }) {
  const title = textOrPending(alert.brief?.name || alert.name || alert.change_summary || alert.summary);
  return <details className="ff-alert">
    <summary>
      <strong>{title}</strong>
      <span className="ff-meta">{textOrPending(alert.priority)} · {textOrPending(alert.stage_label)} · 首次发现 {discoveryTime(alert.brief?.first_seen_at ? { first_seen_at: alert.brief.first_seen_at } : alert)}</span>
    </summary>
    <div className="ff-detail">
      <h3>首报摘要</h3>
      <BriefBlock brief={alert.brief} />
      <h3>提醒详情</h3>
      <AlertDetails alert={alert} />
      <ExtraFields rest={alert.rest} />
    </div>
  </details>;
}

function ModePanel({ mode }: { mode: ModeCard }) {
  return <details className="ff-card-wrap">
    <summary className="ff-card-summary">
      <span className="ff-card-title">{textOrPending(mode.name)}</span>
      <Badge tone="info">{textOrPending(mode.stage_label)}</Badge>
      <span className="ff-meta">首次发现 {discoveryTime(mode)}</span>
    </summary>
    <Panel className="ff-card" title={textOrPending(mode.name)} description={textOrPending(mode.summary)} actions={<Badge tone="info">{textOrPending(mode.stage_label)}</Badge>}>
      <div className="ff-meta">
        <span>平台：{textOrPending(mode.platform)}</span>
        <span>优先级：{textOrPending(mode.priority)}</span>
        <span>核实：{textOrPending(mode.verification_status)}</span>
        <span>首次发现：{discoveryTime(mode)}</span>
        <span>更新：{formatBeijing(mode.last_updated_at)}</span>
      </div>
      <div className="ff-detail">
        <ModeDetails mode={mode} />
        {mode.brief && <section><h3>首报摘要</h3><BriefBlock brief={mode.brief} /></section>}
        <ExtraFields rest={mode.rest} />
      </div>
    </Panel>
  </details>;
}

function SourceStatus({ sources, filter }: { sources: FeedSource[]; filter: PlatformFilter }) {
  return <details className="ff-sources" key={filter}>
    <summary>
      <h2>来源状态</h2>
      <span className="ff-meta">{sources.length ? `${sources.length} 个来源` : filter === "all" ? `来源状态${PENDING}` : "当前筛选下没有来源"}</span>
    </summary>
    {sources.length ? <ul>{sources.map(source => {
      const view = sourceStatusView(source);
      return <li key={source.name}>
        <Badge tone={view.tone}>{view.label}</Badge>
        <strong>{source.name}</strong>
        <span>最近成功 {formatBeijing(source.last_ok)}</span>
        {source.current_error ? <span className="ff-error">{source.current_error}</span> : null}
      </li>;
    })}</ul> : <p className="ff-note">{filter === "all" ? `来源状态${PENDING}` : "当前筛选下没有来源。"}</p>}
  </details>;
}

function PlatformFilterBar({ value, onChange }: { value: PlatformFilter; onChange: (next: PlatformFilter) => void }) {
  return <div className="ff-filters" role="group" aria-label="平台筛选">
    {PLATFORM_FILTERS.map(item => <button key={item.id} type="button" aria-pressed={value === item.id} onClick={() => onChange(item.id)}>{item.label}</button>)}
  </div>;
}

export function ModeWatchBoard({ load, filter: filterProp }: { load: FeedLoad; filter?: PlatformFilter }) {
  const [localFilter, setLocalFilter] = useState<PlatformFilter>("all");
  const filter = filterProp ?? localFilter;
  if (!load.ok) {
    return <div className="ff-board">
      <h1 className="ff-title">FLAP/FOURMEME监控</h1>
      <EmptyState title="还没有可展示的监控快照" description={EMPTY_COPY[load.reason]} />
    </div>;
  }
  const { feed } = load;
  const alerts = feed.alerts.filter(alert => matchesPlatformFilter(alertPlatform(alert), filter));
  const modes = feed.modes.filter(mode => matchesPlatformFilter(modePlatform(mode), filter));
  const sources = feed.sources.filter(source => sourceMatchesFilter(source, filter));
  return <div className="ff-board">
    <h1 className="ff-title">FLAP/FOURMEME监控</h1>
    <p className="ff-lead">同一玩法只保留一张卡片。点开提醒或玩法可查看全部已有字段。阶段以快照里的中文标签为准，缺字段显示「待核实」，不会自行补全。时间按北京时间显示。</p>
    <PlatformFilterBar value={filter} onChange={setLocalFilter} />
    <div className="ff-meta">
      <Badge tone="info">最近更新 {formatBeijing(feed.updated_at)}</Badge>
      <span>engine_release {textOrPending(feed.engine_release)}</span>
    </div>
    <section className="ff-alerts">
      <h2>提醒</h2>
      {alerts.length ? alerts.map((alert, index) => <AlertCard key={alert.id || `alert-${index}`} alert={alert} />) : <p className="ff-note">{filter === "all" ? "当前没有提醒。" : "当前筛选下没有提醒。"}</p>}
    </section>
    <section className="ff-modes">
      <h2>玩法卡片</h2>
      {modes.length ? modes.map(mode => <ModePanel key={mode.mode_id} mode={mode} />) : filter === "all"
        ? <EmptyState title="还没有玩法卡片" description="监控完成首次底账后，有依据的新玩法会出现在这里。" />
        : <p className="ff-note">当前筛选下没有玩法卡片。</p>}
    </section>
    <SourceStatus sources={sources} filter={filter} />
  </div>;
}
