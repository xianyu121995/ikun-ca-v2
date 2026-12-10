import React from "react";
import { Badge, EmptyState, Panel } from "@ikun/ui";
import {
  chainLabel,
  describeLaunch,
  splitZhSentences,
  type LaunchView,
} from "../../lib/flap-launch-profile";
import {
  EMPTY_COPY,
  PENDING,
  changeHighlight,
  chineseStage,
  cardSeenTime,
  evidenceLink,
  formatBeijing,
  groupFlapAlerts,
  groupFourAlerts,
  isDefaultAlert,
  isPendingClue,
  officialIntro,
  officialSiteHref,
  pushTime,
  safeHref,
  PLATFORM_FILTERS,
  matchesPlatformFilter,
  matchesSourceFilter,
  sourceStatusSummary,
  sourceStatusView,
  type AlertCategory,
  type FeedLoad,
  type FlapAlertGroupId,
  type FourAlertGroupId,
  type ModeAlert,
  type ModeCard,
  type PlatformFilter,
} from "../../lib/mode-watch-feed";
import { LaunchSections } from "./launch-card";
import { ModeHistory } from "./mode-history";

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

function formatLaunchTime(value: string | null): string | null {
  const text = formatBeijing(value);
  return text === PENDING ? null : text;
}

function launchView(alert?: ModeAlert, mode?: ModeCard): LaunchView | null {
  const profile = alert?.launch ?? mode?.launch;
  if (!profile) return null;
  return describeLaunch(profile, alert?.rules ?? [], formatLaunchTime);
}

function chainShort(chainId: string | number | null | undefined): string | null {
  if (String(chainId ?? "") === "56") return "BSC";
  const label = chainLabel(chainId);
  return label ? label.split(" (")[0] ?? null : null;
}

function timeMeta(alert?: ModeAlert, mode?: ModeCard): string {
  return `发现 ${cardSeenTime(alert, mode)} · 推送 ${pushTime(alert, mode)}`;
}

function OfficialSiteLink({ item }: { item: ModeAlert | ModeCard }) {
  const href = officialSiteHref(item);
  if (!href) return null;
  return <a
    className="ff-site"
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    onClickCapture={event => {
      event.preventDefault();
      event.stopPropagation();
      window.open(href, "_blank", "noopener,noreferrer");
    }}
  >去官网看</a>;
}

function CoreDetails({ alert, mode }: { alert?: ModeAlert; mode?: ModeCard }) {
  const name = presentText(alert?.brief?.name || alert?.name || mode?.name);
  const platform = presentText(alert?.brief?.platform || alert?.platform || mode?.platform);
  const stage = chineseStage(alert?.brief?.stage_label || alert?.stage_label || mode?.stage_label);
  const analysis = alert?.ai_analysis || mode?.ai_analysis;
  const aiReady = analysis?.status === "ok";
  const intro = officialIntro(alert || mode || {});
  const view = launchView(alert, mode);
  const bullets = view ? [] : splitZhSentences(intro);
  const showIntro = Boolean(intro) && !bullets.length;
  const highlight = alert ? changeHighlight(alert) : presentText(mode?.change_summary);
  const source = presentText(alert?.first_source || alert?.brief?.first_source || mode?.first_source);
  const link = alert ? evidenceLink(alert) : presentText(mode?.official_url);
  const chain = view ? null : chainLabel(alert?.chain_id ?? mode?.chain_id);
  if (view) return <LaunchSections view={view} />;
  return <>
    <dl className="ff-grid">
      <PresentField label="玩法名称" value={name} />
      <PresentField label="所属平台" value={platform} />
      <div className="ff-field"><dt>发现时间</dt><dd>{cardSeenTime(alert, mode)}</dd></div>
      <div className="ff-field"><dt>推送时间</dt><dd>{pushTime(alert, mode)}</dd></div>
      <PresentField label="当前阶段" value={stage} />
      <PresentField label="链" value={chain} />
      {aiReady ? <>
        <PresentField label="AI 玩法简介" value={analysis?.intro} />
        <PresentField label="AI 核心创新分析" value={analysis?.innovation} />
        <PresentField label="AI 参与方式分析" value={analysis?.participation} />
      </> : <>
        <PresentField label="玩法介绍" value={showIntro ? intro : null} />
        <PresentField label="本次发现" value={highlight && highlight !== intro ? highlight : (alert ? highlight : null)} />
      </>}
      <PresentField label="发现来源" value={source} />
      <PresentField label="原始证据" value={link} />
    </dl>
    {view ? <LaunchSections view={view} /> : bullets.length ? <div className="ff-launch"><h3>规则说明</h3><ul className="ff-rules">{bullets.map(line => <li key={line}>{line}</li>)}</ul></div> : null}
  </>;
}

function briefLine(...values: unknown[]): string | null {
  for (const value of values) {
    const line = presentText(value)?.replace(/\s+/gu, " ");
    if (!line || /^(?:待确认|暂无|未知|null|tba|n\/a)[。.]?$/iu.test(line)) continue;
    return line.length > 125 ? `${line.slice(0, 124)}…` : line;
  }
  return null;
}

function stageBrief(stage: string | null, rawStage: string | null, pending: boolean, chainId: unknown, openAt?: string | null) {
  if (String(chainId) === "97" || /测试网|测试中|测试阶段/u.test(stage || "")) {
    return { label: "测试中", next: "等主网公告或正式项目；测试不等于正式开放。" };
  }
  if (pending) return { label: "阶段待核实", next: "先核对官方说明或链上记录。" };
  if (rawStage?.toUpperCase() === "CREATE_PAUSED" || /创建暂停|暂停创建/u.test(stage || "")) {
    return { label: "模板已登记，创建暂停", next: "等创建解禁或官方公布正式首发项目。" };
  }
  if (!stage) return { label: "阶段待核实", next: "先核对官方说明或链上记录。" };
  if (/^(已结束|已取消|已退款|募集失败|认购结束)$/u.test(stage)) {
    return { label: stage, next: "本阶段已结束；后续安排以官方公告为准。" };
  }
  if (/^(开放参与|认购中|募集中|开放认购|初售中)$/u.test(stage)) {
    return { label: stage, next: "先核对资格、价格和额度；开放参与不等于已开盘。" };
  }
  if (/^(已开盘|可交易|交易已开放)$/u.test(stage)) {
    return { label: stage, next: "核对正式代币与交易池，再决定是否参与。" };
  }
  if (stage === "已上线") return { label: "已上线 · 尚未核实正式开盘", next: "先确认正式项目和开盘状态。" };
  if (/未开盘|未开放|待开盘|预告/u.test(stage)) {
    return { label: stage, next: openAt ? `已记录开放时间：${openAt}。是否开放以现场为准。` : "等官方公布开放时间或正式开盘条件。" };
  }
  return { label: stage, next: "核对官方详情；仅凭这一状态不能判断可否交易。" };
}

function ProjectAtGlance({ item, pending }: { item: ModeAlert | ModeCard; pending: boolean }) {
  const analysis = item.ai_analysis?.status === "ok" ? item.ai_analysis : null;
  const mode = "participation_method" in item ? item : null;
  const alert = "rules" in item ? item : null;
  const view = launchView(alert ?? undefined, mode ?? undefined);
  const rawStage = item.stage || item.brief?.stage || null;
  const status = stageBrief(chineseStage(item.stage_label || item.brief?.stage_label || rawStage), rawStage, pending, item.chain_id ?? item.launch?.chain_id, mode ? formatLaunchTime(mode.open_at) : null);
  const intro = briefLine(analysis?.intro, item.launch?.summary_zh, officialIntro(item));
  const novelty = briefLine(analysis?.innovation, alert ? changeHighlight(alert) : mode?.change_summary);
  const participation = briefLine(
    [mode?.participation_method, mode?.participation_cost].map(value => briefLine(value)).filter(Boolean).join("；"),
    view?.core.find(rule => rule.label === "认购")?.text,
    analysis?.participation,
  );
  return <span className="ff-at-glance">
    <span><b>做什么：</b>{intro || "玩法还没核实，先看来源。"}</span>
    {novelty && novelty !== intro ? <span><b>新在哪：</b>{novelty}</span> : null}
    <span><b>到哪一步：</b>{status.label}</span>
    {participation ? <span><b>怎么参与：</b>{participation}</span> : null}
    <span><b>下一步：</b>{status.next}</span>
  </span>;
}

function AlertCard({ alert }: { alert: ModeAlert }) {
  const title = presentText(alert.brief?.name || alert.name) || "未命名玩法";
  const platform = presentText(alert.brief?.platform || alert.platform);
  const pending = isPendingClue(alert);
  const launched = Boolean(alert.launch);
  const where = [platform, chainShort(alert.chain_id ?? alert.launch?.chain_id)].filter(Boolean).join(" · ");
  return <details className="ff-alert">
    <summary>
      <strong>{title}</strong>
      {pending ? <Badge tone="warning">待确认</Badge> : null}
      <span className="ff-meta">{where}</span>
      <OfficialSiteLink item={alert} />
      <span className={launched ? "ff-times" : "ff-meta"}>{launched ? `发现时间 ${cardSeenTime(alert)} · 推送时间 ${pushTime(alert)}` : timeMeta(alert)}</span>
      <ProjectAtGlance item={alert} pending={pending} />
    </summary>
    <div className="ff-detail">
      <CoreDetails alert={alert} />
    </div>
  </details>;
}

function ModePanel({ mode }: { mode: ModeCard }) {
  const pending = isPendingClue({ verification_status: mode.verification_status });
  const view = launchView(undefined, mode);
  const launched = Boolean(mode.launch);
  const where = [presentText(mode.platform), chainShort(mode.chain_id ?? mode.launch?.chain_id)].filter(Boolean).join(" · ");
  return <details className="ff-card-wrap">
    <summary className="ff-card-summary">
      <span className="ff-card-title">{presentText(mode.name) || "未命名玩法"}</span>
      {pending ? <Badge tone="warning">待确认</Badge> : null}
      {where ? <span className="ff-meta">{where}</span> : null}
      <OfficialSiteLink item={mode} />
      <span className={launched ? "ff-times" : "ff-meta"}>{launched ? `发现时间 ${cardSeenTime(undefined, mode)} · 推送时间 ${pushTime(undefined, mode)}` : timeMeta(undefined, mode)}</span>
      <ProjectAtGlance item={mode} pending={pending} />
    </summary>
    <Panel className="ff-card" title={launched ? undefined : presentText(mode.name) || "未命名玩法"} description={launched ? undefined : officialIntro(mode) || undefined}>
      <CoreDetails mode={mode} />
      {(mode.history_available || mode.evidence_timeline.length > 0) && <ModeHistory modeId={mode.mode_id} />}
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

function AlertList({ alerts }: { alerts: readonly ModeAlert[] }) {
  return <div className="ff-alert-list">
    {alerts.map((alert, index) => <AlertCard key={alert.id || `alert-${index}`} alert={alert} />)}
  </div>;
}

function CategorizedAlerts<Id extends string>({ platform, categories, value, onChange }: {
  platform: Exclude<PlatformFilter, "all">;
  categories: readonly AlertCategory<Id>[];
  value?: Id;
  onChange?: (value: Id) => void;
}) {
  const selected = categories.find(category => category.id === value)
    ?? categories.find(category => category.alerts.length > 0)
    ?? categories[0];

  return <div className="ff-category-alerts">
    <div className="ff-filter ff-alert-categories" role="group" aria-label={`${platform} 提醒分类`}>
      {categories.map(category => <button
        key={category.id}
        type="button"
        aria-pressed={category.id === selected.id}
        onClick={() => onChange?.(category.id)}
      >{category.label}<span className="ff-alert-count">{category.alerts.length}</span></button>)}
    </div>
    {selected.alerts.length ? <AlertList key={selected.id} alerts={selected.alerts} /> : <p className="ff-note">这个板块暂无提醒。</p>}
  </div>;
}

export function ModeWatchBoard({
  load,
  platformFilter = "all",
  onPlatformFilterChange,
  flapAlertGroup,
  onFlapAlertGroupChange,
  fourAlertGroup,
  onFourAlertGroupChange,
}: {
  load: FeedLoad;
  platformFilter?: PlatformFilter;
  onPlatformFilterChange?: (value: PlatformFilter) => void;
  flapAlertGroup?: FlapAlertGroupId;
  onFlapAlertGroupChange?: (value: FlapAlertGroupId) => void;
  fourAlertGroup?: FourAlertGroupId;
  onFourAlertGroupChange?: (value: FourAlertGroupId) => void;
}) {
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
    <p className="ff-lead">先看项目做什么、到了哪一步、怎么参与。展开卡片查看完整规则和来源。</p>
    <div className="ff-meta">
      <Badge tone="info">最近更新 {formatBeijing(feed.updated_at)}</Badge>
      
    </div>
    <PlatformFilterBar value={platformFilter} onChange={onPlatformFilterChange} />
    <section className="ff-alerts">
      <h2>提醒</h2>
      {platformFilter === "Flap" && <CategorizedAlerts key="Flap" platform="Flap" categories={groupFlapAlerts(alerts)} value={flapAlertGroup} onChange={onFlapAlertGroupChange} />}
      {platformFilter === "Four.meme" && <CategorizedAlerts key="Four.meme" platform="Four.meme" categories={groupFourAlerts(alerts)} value={fourAlertGroup} onChange={onFourAlertGroupChange} />}
      {platformFilter === "all" && (alerts.length ? <AlertList alerts={alerts} /> : <p className="ff-note">{feed.alerts.length ? "当前筛选下没有提醒。" : "当前没有提醒。"}</p>)}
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
