'use client';

import React, { useState } from "react";
import { Badge, EmptyState } from "@ikun/ui";
import {
  EMPTY_COPY,
  alertPlatform,
  formatBeijing,
  matchesPlatformFilter,
  modePlatform,
  presentAlert,
  presentMode,
  sourceMatchesFilter,
  sourceStatusView,
  type FeedLoad,
  type FeedSource,
  type ModeAlert,
  type ModeCard,
  type PlatformFilter,
  type PublicCard,
} from "../../lib/mode-watch-feed";

const PLATFORM_FILTERS: ReadonlyArray<{ id: PlatformFilter; label: string }> = [
  { id: "all", label: "全部" },
  { id: "flap", label: "Flap" },
  { id: "four", label: "Four.meme" },
];

function WatchCard({ card, className }: { card: PublicCard; className: string }) {
  const stage = card.fields.find(field => field.label === "当前阶段")?.text;
  const discovered = card.fields.find(field => field.label === "发现时间")?.text;
  return <details className={className}>
    <summary className={className === "ff-card-wrap" ? "ff-card-summary" : undefined}>
      <strong className={className === "ff-card-wrap" ? "ff-card-title" : undefined}>{card.title}</strong>
      {card.needsConfirmation ? <Badge tone="warning">待确认</Badge> : null}
      {stage ? <Badge tone="info">{stage}</Badge> : null}
      {discovered ? <span className="ff-meta">发现时间 {discovered}</span> : null}
    </summary>
    <div className="ff-detail">
      {card.fields.length ? <dl className="ff-grid">{card.fields.map(field => <div className="ff-field" key={field.label}><dt>{field.label}</dt><dd>{field.href ? <a href={field.href} rel="noreferrer">{field.text}</a> : field.text}</dd></div>)}</dl> : null}
      {card.evidenceBody ? <details className="ff-evidence"><summary>原始证据</summary><p>{card.evidenceBody}</p></details> : null}
    </div>
  </details>;
}

function AlertCard({ alert }: { alert: ModeAlert }) {
  return <WatchCard card={presentAlert(alert)} className="ff-alert" />;
}

function ModePanel({ mode }: { mode: ModeCard }) {
  return <WatchCard card={presentMode(mode)} className="ff-card-wrap" />;
}

function SourceStatus({ sources, filter }: { sources: FeedSource[]; filter: PlatformFilter }) {
  return <details className="ff-sources" key={filter}>
    <summary>
      <h2>来源状态</h2>
      <span className="ff-meta">{sources.length ? `${sources.length} 个来源` : "当前没有来源"}</span>
    </summary>
    {sources.length ? <ul>{sources.map(source => {
      const view = sourceStatusView(source);
      return <li key={source.name}>
        <Badge tone={view.tone}>{view.label}</Badge>
        <strong>{source.name}</strong>
        {source.last_ok ? <span>最近成功 {formatBeijing(source.last_ok)}</span> : null}
        {source.current_error ? <span className="ff-error">{source.current_error}</span> : null}
      </li>;
    })}</ul> : <p className="ff-note">当前没有来源。</p>}
  </details>;
}

function PlatformFilterBar({ value, onChange }: { value: PlatformFilter; onChange: (next: PlatformFilter) => void }) {
  return <div className="ff-filters" role="group" aria-label="平台筛选">
    {PLATFORM_FILTERS.map(item => <button key={item.id} type="button" aria-pressed={value === item.id} onClick={() => onChange(item.id)}>{item.label}</button>)}
  </div>;
}

export function ModeWatchBoard({ load, filter: filterProp, toolbar }: { load: FeedLoad; filter?: PlatformFilter; toolbar?: React.ReactNode }) {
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
    <p className="ff-lead">先显示原始卡片。DeepSeek 初步分析写回同一条快照后，补在这张卡片上，不另建提醒。时间按北京时间显示。</p>
    <div className="ff-toolbar"><PlatformFilterBar value={filter} onChange={setLocalFilter} />{toolbar}</div>
    <div className="ff-meta">
      <Badge tone="info">最近更新 {formatBeijing(feed.updated_at)}</Badge>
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
