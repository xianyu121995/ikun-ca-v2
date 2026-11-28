import React from "react";
import { Badge, EmptyState, Panel } from "@ikun/ui";
import {
  EMPTY_COPY,
  PENDING,
  changeHighlight,
  chineseStage,
  discoveryTime,
  evidenceLink,
  formatBeijing,
  isDefaultAlert,
  isPendingClue,
  officialIntro,
  safeHref,
  PLATFORM_FILTERS,
  matchesPlatformFilter,
  matchesSourceFilter,
  sourceStatusSummary,
  sourceStatusView,
  type FeedLoad,
  type ModeAlert,
  type ModeCard,
  type PlatformFilter,
} from "../../lib/mode-watch-feed";

function presentText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") {
    const text = value.trim();
    return text && text !== PENDING ? text : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function PresentField({ label, value, time = false }: { label: string; value: unknown; time?: boolean }) {
  if (time) {
    const text = formatBeijing(value);
    if (!text || text === PENDING) return null;
    return <div className="ff-field"><dt>{label}</dt><dd>{text}</dd></div>;
  }
  const href = safeHref(value);
  if (href) {
    return <div className="ff-field"><dt>{label}</dt><dd><a href={href} rel="noreferrer">{href}</a></dd></div>;
  }
  if (Array.isArray(value)) {
    const items = value.map(item => presentText(item)).filter((item): item is string => Boolean(item));
    if (!items.length) return null;
    return <div className="ff-field"><dt>{label}</dt><dd><ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul></dd></div>;
  }
  const text = presentText(value);
  if (!text) return null;
  return <div className="ff-field"><dt>{label}</dt><dd>{text}</dd></div>;
}

function CoreDetails({ alert, mode }: { alert?: ModeAlert; mode?: ModeCard }) {
  const name = presentText(alert?.brief?.name || alert?.name || mode?.name);
  const platform = presentText(alert?.brief?.platform || alert?.platform || mode?.platform);
  const stage = chineseStage(alert?.brief?.stage_label || alert?.stage_label || mode?.stage_label);
  const analysis = alert?.ai_analysis || mode?.ai_analysis;
  const aiReady = analysis?.status === "ok";
  const intro = officialIntro(alert || mode || {});
  const highlight = alert ? changeHighlight(alert) : presentText(mode?.change_summary);
  const source = presentText(alert?.first_source || alert?.brief?.first_source || mode?.first_source);
  const link = alert ? evidenceLink(alert) : presentText(mode?.official_url);
  return <>
    <dl className="ff-grid">
      <PresentField label="玩法名称" value={name} />
      <PresentField label="所属平台" value={platform} />
      <PresentField label="发现时间" value={discoveryTime((alert?.brief?.first_seen_at ? { first_seen_at: alert.brief.first_seen_at } : alert) || mode)} />
      <PresentField label="当前阶段" value={stage} />
      {aiReady ? <>
        <PresentField label="AI 玩法简介" value={analysis?.intro} />
        <PresentField label="AI 核心创新分析" value={analysis?.innovation} />
        <PresentField label="AI 参与方式分析" value={analysis?.participation} />
      </> : <>
        <PresentField label="玩法介绍" value={intro} />
        <PresentField label="本次发现" value={highlight && highlight !== intro ? highlight : (alert ? highlight : null)} />
        <PresentField label="发现来源" value={source} />
        <PresentField label="原始证据" value={link} />
      </>}
    </dl>
  </>;
}

function AlertCard({ alert }: { alert: ModeAlert }) {
  const title = presentText(alert.brief?.name || alert.name) || "未命名玩法";
  const platform = presentText(alert.brief?.platform || alert.platform);
  const stage = chineseStage(alert.brief?.stage_label || alert.stage_label);
  const pending = isPendingClue(alert);
  return <details className="ff-alert">
    <summary>
      <strong>{title}</strong>
      {pending ? <Badge tone="warning">待确认</Badge> : null}
      <span className="ff-meta">{[platform, stage].filter(Boolean).join(" · ")} · 首次发现 {discoveryTime(alert.brief?.first_seen_at ? { first_seen_at: alert.brief.first_seen_at } : alert)}</span>
    </summary>
    <div className="ff-detail">
      <CoreDetails alert={alert} />
    </div>
  </details>;
}

function ModePanel({ mode }: { mode: ModeCard }) {
  const pending = isPendingClue({ verification_status: mode.verification_status });
  return <details className="ff-card-wrap">
    <summary className="ff-card-summary">
      <span className="ff-card-title">{presentText(mode.name) || "未命名玩法"}</span>
      {pending ? <Badge tone="warning">待确认</Badge> : null}
      {mode.stage_label && chineseStage(mode.stage_label) ? <Badge tone="info">{chineseStage(mode.stage_label)}</Badge> : null}
      <span className="ff-meta">首次发现 {discoveryTime(mode)}</span>
    </summary>
    <Panel className="ff-card" title={presentText(mode.name) || "未命名玩法"} description={officialIntro(mode) || undefined}>
      <CoreDetails mode={mode} />
    </Panel>
  </details>;
}

function PlatformFilterBar({ value, onChange }: { value: PlatformFilter; onChange?: (value: PlatformFilter) => void }) {
  return <div className="ff-filter" role="tablist" aria-label="按平台筛选">
    {PLATFORM_FILTERS.map(item => {
      const active = item.value === value;
      return <button
        key={item.value}
        type="button"
        role="tab"
        aria-selected={active}
        className={active ? "is-active" : undefined}
        onClick={() => onChange?.(item.value)}
      >{item.label}</button>;
    })}
  </div>;
}

export function ModeWatchBoard({ load, platformFilter = "all", onPlatformFilterChange }: { load: FeedLoad; platformFilter?: PlatformFilter; onPlatformFilterChange?: (value: PlatformFilter) => void }) {
  if (!load.ok) {
    return <div className="ff-board">
      <h1 className="ff-title">FLAP/FOURMEME监控</h1>
      <EmptyState title="还没有可展示的监控快照" description={EMPTY_COPY[load.reason]} />
    </div>;
  }
  const { feed } = load;
  const alerts = feed.alerts.filter(alert => isDefaultAlert(alert) && matchesPlatformFilter(alert, platformFilter));
  const modes = feed.modes.filter(mode => matchesPlatformFilter(mode, platformFilter));
  const sources = feed.sources.filter(source => matchesSourceFilter(source, platformFilter));
  return <div className="ff-board">
    <h1 className="ff-title">FLAP/FOURMEME监控</h1>
    <p className="ff-lead">同一玩法只保留一张卡片。发现后先展示原始提醒：名称、平台、发现时间、阶段、简介和本次发现内容。AI 初步分析在后台完成后补到同一张卡片上，不会挡住首报，也不会新开一张卡。时间按北京时间显示。信息不完整的有效线索仍会首报，并在标题旁标注「待确认」。</p>
    <div className="ff-meta">
      <Badge tone="info">最近更新 {formatBeijing(feed.updated_at)}</Badge>
      
    </div>
    <PlatformFilterBar value={platformFilter} onChange={onPlatformFilterChange} />
    <section className="ff-alerts">
      <h2>提醒</h2>
      {alerts.length ? alerts.map((alert, index) => <AlertCard key={alert.id || `alert-${index}`} alert={alert} />) : <p className="ff-note">{feed.alerts.length ? "当前筛选下没有提醒。" : "当前没有提醒。"}</p>}
    </section>
    <section className="ff-modes">
      <h2>玩法卡片</h2>
      {modes.length ? modes.map(mode => <ModePanel key={mode.mode_id} mode={mode} />) : feed.modes.length ? <p className="ff-note">当前筛选下没有玩法卡片。</p> : <EmptyState title="还没有玩法卡片" description="监控完成首次底账后，有依据的新玩法会出现在这里。" />}
    </section>
    <section className="ff-sources">
      <details className="ff-sources-panel">
        <summary>
          <h2>来源状态</h2>
          <span className="ff-sources-count">{sourceStatusSummary(sources)}</span>
        </summary>
        {sources.length ? <ul>{sources.map(source => {
          const view = sourceStatusView(source);
          return <li key={source.name}>
            <Badge tone={view.tone}>{view.label}</Badge>
            <strong>{source.name}</strong>
            <span>最近成功 {formatBeijing(source.last_ok)}</span>
            {source.current_error ? <span className="ff-error">{source.current_error}</span> : null}
          </li>;
        })}</ul> : <p className="ff-note">{feed.sources.length ? "当前筛选下没有对应来源。" : `来源状态${PENDING}`}</p>}
      </details>
    </section>
  </div>;
}
