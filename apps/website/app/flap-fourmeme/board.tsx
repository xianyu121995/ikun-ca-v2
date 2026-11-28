'use client';

import React, { useState } from "react";
import { Badge, EmptyState } from "@ikun/ui";
import {
  EMPTY_COPY,
  PENDING,
  PLATFORM_FILTERS,
  changeHighlight,
  chineseStage,
  discoveryTime,
  evidenceLink,
  formatBeijing,
  isDefaultAlert,
  isPendingClue,
  itemPlatform,
  matchesPlatformFilter,
  matchesSourceFilter,
  officialIntro,
  safeHref,
  sourceStatusSummary,
  sourceStatusView,
  type AiAnalysis,
  type FeedLoad,
  type FeedSource,
  type ModeAlert,
  type ModeCard,
  type PlatformFilter,
} from "../../lib/mode-watch-feed";

function shown(value: string | null | undefined): string | null {
  const text = value?.replace(/\s+/g, " ").trim();
  return text ? text : null;
}

function Field({ label, text, href }: { label: string; text: string; href?: string | null }) {
  return <div className="ff-field"><dt>{label}</dt><dd>{href ? <a href={href} rel="noreferrer">{text}</a> : text}</dd></div>;
}

function timed(value: { first_seen_at?: string | null } | null | undefined): string | null {
  const text = discoveryTime(value);
  return text === PENDING ? null : text;
}

function AnalysisFields({ analysis }: { analysis: AiAnalysis | null }) {
  if (!analysis) return null;
  const intro = shown(analysis.intro);
  const innovation = shown(analysis.innovation);
  const participation = shown(analysis.participation);
  if (!intro && !innovation && !participation) return null;
  return <>
    {intro ? <Field label="AI 玩法简介" text={intro} /> : null}
    {innovation ? <Field label="AI 核心创新分析" text={innovation} /> : null}
    {participation ? <Field label="AI 参与方式分析" text={participation} /> : null}
  </>;
}

function AlertCard({ alert }: { alert: ModeAlert }) {
  const name = shown(alert.brief?.name) || shown(alert.name) || shown(changeHighlight(alert)) || "未命名提醒";
  const stage = chineseStage(alert.brief?.stage_label ?? alert.stage_label);
  const platform = shown(itemPlatform(alert));
  const found = timed(alert.brief?.first_seen_at ? alert.brief : alert);
  const source = shown(alert.brief?.first_source) || shown(alert.first_source);
  const link = evidenceLink(alert);
  const href = safeHref(link);
  const highlight = shown(changeHighlight(alert));
  const analysisReady = Boolean(shown(alert.ai_analysis?.intro) || shown(alert.ai_analysis?.innovation) || shown(alert.ai_analysis?.participation));
  const intro = analysisReady ? null : shown(officialIntro(alert));
  return <details className="ff-alert">
    <summary>
      <strong>{name}</strong>
      {isPendingClue(alert) ? <Badge tone="warning">待确认</Badge> : null}
      {stage ? <Badge tone="info">{stage}</Badge> : null}
    </summary>
    <div className="ff-detail">
      <dl className="ff-grid">
        {platform ? <Field label="所属平台" text={platform} /> : null}
        {found ? <Field label="发现时间" text={found} /> : null}
        {highlight ? <Field label="本次发现" text={highlight} /> : null}
        {source ? <Field label="发现来源" text={source} /> : null}
        {href ? <Field label="证据" text={href} href={href} /> : null}
        {intro ? <Field label="简介" text={intro} /> : null}
        <AnalysisFields analysis={alert.ai_analysis} />
      </dl>
    </div>
  </details>;
}

function ModePanel({ mode }: { mode: ModeCard }) {
  const name = shown(mode.brief?.name) || shown(mode.name) || "未命名玩法";
  const stage = chineseStage(mode.brief?.stage_label ?? mode.stage_label);
  const found = timed(mode);
  const platform = shown(itemPlatform(mode));
  const source = shown(mode.brief?.first_source) || shown(mode.first_source);
  const href = safeHref(mode.brief?.first_evidence_url) || safeHref(mode.official_url);
  const summary = shown(mode.summary);
  return <details className="ff-card-wrap">
    <summary className="ff-card-summary">
      <span className="ff-card-title">{name}</span>
      {stage ? <Badge tone="info">{stage}</Badge> : null}
      {found ? <span className="ff-meta">首次发现 {found}</span> : null}
    </summary>
    <div className="ff-detail">
      <dl className="ff-grid">
        {platform ? <Field label="所属平台" text={platform} /> : null}
        {found ? <Field label="发现时间" text={found} /> : null}
        {source ? <Field label="发现来源" text={source} /> : null}
        {href ? <Field label="证据" text={href} href={href} /> : null}
        {summary ? <Field label="简介" text={summary} /> : null}
        <AnalysisFields analysis={mode.ai_analysis} />
      </dl>
    </div>
  </details>;
}

function SourceStatus({ sources }: { sources: FeedSource[] }) {
  return <details className="ff-sources-panel">
    <summary>
      <h2>来源状态</h2>
      <span className="ff-meta">{sourceStatusSummary(sources)}</span>
    </summary>
    {sources.length ? <ul>{sources.map(source => {
      const view = sourceStatusView(source);
      const lastOk = source.last_ok ? formatBeijing(source.last_ok) : null;
      return <li key={source.name}>
        <Badge tone={view.tone}>{view.label}</Badge>
        <strong>{source.name}</strong>
        {lastOk && lastOk !== PENDING ? <span>最近成功 {lastOk}</span> : null}
        {source.current_error ? <span className="ff-error">{source.current_error}</span> : null}
      </li>;
    })}</ul> : <p className="ff-note">当前没有来源。</p>}
  </details>;
}

function PlatformFilterBar({ value, onChange }: { value: PlatformFilter; onChange: (next: PlatformFilter) => void }) {
  return <div className="ff-filters" role="group" aria-label="按平台筛选">
    {PLATFORM_FILTERS.map(item => <button key={item.value} type="button" aria-pressed={value === item.value} onClick={() => onChange(item.value)}>{item.label}</button>)}
  </div>;
}

export function ModeWatchBoard({ load, platformFilter, onPlatformFilterChange }: {
  load: FeedLoad;
  platformFilter?: PlatformFilter;
  onPlatformFilterChange?: (next: PlatformFilter) => void;
}) {
  const [localFilter, setLocalFilter] = useState<PlatformFilter>("all");
  const filter = platformFilter ?? localFilter;
  const setFilter = (next: PlatformFilter) => {
    onPlatformFilterChange?.(next);
    if (platformFilter === undefined) setLocalFilter(next);
  };
  if (!load.ok) {
    return <div className="ff-board">
      <h1 className="ff-title">FLAP/FOURMEME监控</h1>
      <EmptyState title="还没有可展示的监控快照" description={EMPTY_COPY[load.reason]} />
    </div>;
  }
  const { feed } = load;
  const alerts = feed.alerts.filter(alert => isDefaultAlert(alert) && matchesPlatformFilter(alert, filter));
  const modes = feed.modes.filter(mode => matchesPlatformFilter(mode, filter));
  const sources = feed.sources.filter(source => matchesSourceFilter(source, filter));
  const updated = formatBeijing(feed.updated_at);
  return <div className="ff-board">
    <h1 className="ff-title">FLAP/FOURMEME监控</h1>
    <p className="ff-lead">先显示原始卡片。分析写回同一条提醒后，补在这张卡片上。时间按北京时间显示。</p>
    <PlatformFilterBar value={filter} onChange={setFilter} />
    <div className="ff-meta">
      {updated !== PENDING ? <Badge tone="info">最近更新 {updated}</Badge> : null}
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
    <SourceStatus sources={sources} />
  </div>;
}
