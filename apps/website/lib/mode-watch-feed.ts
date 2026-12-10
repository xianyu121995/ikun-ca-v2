import { flapLauncherPage, parseStoredLaunch, UNCONFIRMED, type LaunchProfile } from "./flap-launch-profile";

export const PENDING = "待核实";

export type FeedLoadReason = "unconfigured" | "missing" | "invalid";
export type FeedLoad = { ok: true; feed: ModeWatchFeed } | { ok: false; reason: FeedLoadReason };

export interface ModeBrief {
  platform: string | null;
  name: string | null;
  mechanism: string | null;
  first_seen_at: string | null;
  first_source: string | null;
  first_evidence_url: string | null;
  stage: string | null;
  stage_label: string | null;
  verification_status: string | null;
  contract_addresses: string[];
}


export interface AiAnalysis {
  status: string | null;
  intro: string | null;
  innovation: string | null;
  participation: string | null;
  change_judgment: string | null;
  stage: string | null;
  reason: string | null;
  updated_at: string | null;
}

export interface ModeAlert {
  id: string | null;
  mode_id: string | null;
  platform: string | null;
  name: string | null;
  brief: ModeBrief | null;
  change: string | null;
  change_summary: string | null;
  summary: string | null;
  priority: string | null;
  stage: string | null;
  stage_label: string | null;
  verification_status: string | null;
  first_seen_at: string | null;
  first_source: string | null;
  first_evidence: unknown;
  official_url: string | null;
  participation_url: string | null;
  chain_id: string | number | null;
  contract_addresses: string[];
  source_time: string | null;
  observed_at: string | null;
  identified_at: string | null;
  saved_at: string | null;
  rules: string[];
  evidence: unknown[];
  material: boolean | null;
  ai_analysis: AiAnalysis | null;
  launch: LaunchProfile | null;
  rest: Record<string, unknown>;
}

export interface ModeCard {
  mode_id: string;
  merged_mode_ids: string[];
  platform: string | null;
  name: string | null;
  summary: string | null;
  change_summary: string | null;
  stage: string | null;
  stage_label: string | null;
  priority: string | null;
  verification_status: string | null;
  participation_method: string | null;
  participation_requirements: string | null;
  participation_cost: string | null;
  participation_limit: string | null;
  open_at: string | null;
  close_at: string | null;
  distribution_rules: string | null;
  claim_rules: string | null;
  unlock_rules: string | null;
  sell_rules: string | null;
  refund_rules: string | null;
  chain_id: string | number | null;
  contract_addresses: string[];
  abi_source: string | null;
  participation_url: string | null;
  official_url: string | null;
  research_links: string[];
  pending_questions: string[];
  evidence_timeline: Array<{ observed_at: string | null; source: string | null; url: string | null; description: string | null; reverted?: boolean }>;
  history_available?: boolean;
  last_updated_at: string | null;
  first_seen_at: string | null;
  first_source: string | null;
  first_evidence: unknown;
  source_time: string | null;
  brief: ModeBrief | null;
  ai_analysis: AiAnalysis | null;
  launch: LaunchProfile | null;
  rest: Record<string, unknown>;
}

export interface FeedSource {
  name: string;
  enabled: boolean | null;
  status: string | null;
  verified_live: boolean | null;
  last_ok: string | null;
  current_error: string | null;
}

export interface ModeWatchFeed {
  version: number | null;
  engine_version: number | null;
  engine_release: string | null;
  updated_at: string | null;
  modes: ModeCard[];
  alerts: ModeAlert[];
  sources: FeedSource[];
}

export const EMPTY_COPY: Record<FeedLoadReason, string> = {
  unconfigured: "网站还没有配置监控快照路径。",
  missing: "监控服务还没有写出可供读取的快照。",
  invalid: "快照文件存在，但内容无法读取。",
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function asString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function asBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(item => asString(item)).filter((item): item is string => item !== null);
}

export function textOrPending(value: unknown): string {
  const text = asString(value);
  if (text === null) return PENDING;
  const trimmed = text.trim();
  return trimmed ? trimmed : PENDING;
}

export function formatBeijing(value: unknown): string {
  const text = asString(value);
  if (text === null || !text.trim()) return PENDING;
  const ms = Date.parse(text);
  if (!Number.isFinite(ms)) return PENDING;
  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(new Date(ms));
  const pick = (type: string) => parts.find(part => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")} ${pick("hour")}:${pick("minute")}:${pick("second")} 北京时间`;
}

export function safeHref(value: unknown): string | null {
  const text = asString(value)?.trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    if (url.protocol === "http:" || url.protocol === "https:") return url.toString();
  } catch {
    return null;
  }
  return null;
}

function httpsPage(value: unknown): string | null {
  const href = safeHref(value);
  if (!href) return null;
  const url = new URL(href);
  if (url.protocol !== "https:" || url.username || url.password) return null;
  return url.toString();
}

function chainIsBsc(ids: Array<string | number | null | undefined>): boolean {
  const present = ids.filter(id => id !== null && id !== undefined && id !== "");
  return present.length > 0 && present.every(id => String(id) === "56");
}

const FLAP_LAUNCHER_PATH = /^\/launcher\/(0x[a-fA-F0-9]{40})\/?$/i;

/** BSC flap.sh `/launcher/{address}` pages soft-404 unless `chain` is set.
 *  A stored link that already names a chain (`bnb`, `bnb-testnet`, …) is kept.
 *  Other hosts and paths, including flap.sh `/apps/…`, are not launcher pages.
 */
function bareBscFlapLauncher(href: string): string | null {
  const url = new URL(href);
  if (url.hostname !== "flap.sh") return null;
  const match = url.pathname.match(FLAP_LAUNCHER_PATH);
  if (!match?.[1] || url.searchParams.get("chain")) return null;
  return flapLauncherPage(match[1].toLowerCase());
}

/** Page a person can open for this card.
 *  A feed https official_url is used as stored.
 *  A BSC card whose official_url is a flap.sh launcher path with no `chain`
 *  is rewritten to the documented `?chain=bnb&lang=zh` page, because that
 *  bare path is a Next.js soft 404.
 *  With no feed URL, a BSC Flap launcher links to its documented launch page.
 *  Anything else is omitted.
 */
export function officialSiteHref(item: {
  official_url?: string | null;
  platform?: string | null;
  chain_id?: string | number | null;
  brief?: { platform?: string | null } | null;
  launch?: Pick<LaunchProfile, "launcher" | "chain_id"> | null;
} | null | undefined): string | null {
  if (!item) return null;
  const listed = httpsPage(item.official_url);
  if (listed) {
    if (chainIsBsc([item.chain_id, item.launch?.chain_id])) {
      const fixed = bareBscFlapLauncher(listed);
      if (fixed) return fixed;
    }
    return listed;
  }
  const platform = (item.brief?.platform || item.platform || "").trim().toLowerCase();
  if (platform && platform !== "flap") return null;
  if (!chainIsBsc([item.chain_id, item.launch?.chain_id])) return null;
  return flapLauncherPage(item.launch?.launcher);
}

export type SourceStatusView = { label: "未启用" | "失败" | "部分成功" | "正常" | "待核实"; tone: "neutral" | "danger" | "warning" | "success" };

export function sourceStatusView(source: Pick<FeedSource, "enabled" | "status">): SourceStatusView {
  const status = (source.status || "").trim().toLowerCase();
  if (source.enabled === false || status === "disabled" || status === "migrated") {
    return { label: "未启用", tone: "neutral" };
  }
  if (status === "error" || status === "failed") return { label: "失败", tone: "danger" };
  if (status === "partial") return { label: "部分成功", tone: "warning" };
  if (status === "ok") return { label: "正常", tone: "success" };
  return { label: "待核实", tone: "warning" };
}

function parseBrief(value: unknown): ModeBrief | null {
  const row = asRecord(value);
  if (!row) return null;
  return {
    platform: asString(row.platform),
    name: asString(row.name),
    mechanism: asString(row.mechanism),
    first_seen_at: asString(row.first_seen_at),
    first_source: asString(row.first_source),
    first_evidence_url: asString(row.first_evidence_url),
    stage: asString(row.stage),
    stage_label: asString(row.stage_label),
    verification_status: asString(row.verification_status),
    contract_addresses: asStringList(row.contract_addresses),
  };
}

function asChainId(value: unknown): string | number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : asString(value);
}


function parseAiAnalysis(value: unknown): AiAnalysis | null {
  const row = asRecord(value);
  if (!row) return null;
  return {
    status: asString(row.status),
    intro: asString(row.intro),
    innovation: asString(row.innovation),
    participation: asString(row.participation),
    change_judgment: asString(row.change_judgment),
    stage: asString(row.stage),
    reason: asString(row.reason),
    updated_at: asString(row.updated_at),
  };
}

const ALERT_KNOWN = new Set([
  "id", "mode_id", "platform", "name", "brief", "change", "change_summary", "summary", "priority",
  "stage", "stage_label", "verification_status", "first_seen_at", "first_source", "first_evidence",
  "official_url", "participation_url", "chain_id", "contract_addresses", "source_time", "observed_at",
  "identified_at", "saved_at", "rules", "evidence", "material", "ai_analysis", "launch",
]);

function leftover(row: Record<string, unknown>, known: Set<string>): Record<string, unknown> {
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (!known.has(key)) rest[key] = value;
  }
  return rest;
}

function parseAlert(value: unknown): ModeAlert | null {
  const row = asRecord(value);
  if (!row) return null;
  return {
    id: asString(row.id),
    mode_id: asString(row.mode_id),
    platform: asString(row.platform),
    name: asString(row.name),
    brief: parseBrief(row.brief),
    change: asString(row.change),
    change_summary: asString(row.change_summary),
    summary: asString(row.summary),
    priority: asString(row.priority),
    stage: asString(row.stage),
    stage_label: asString(row.stage_label),
    verification_status: asString(row.verification_status),
    first_seen_at: asString(row.first_seen_at),
    first_source: asString(row.first_source),
    first_evidence: row.first_evidence ?? null,
    official_url: asString(row.official_url),
    participation_url: asString(row.participation_url),
    chain_id: asChainId(row.chain_id),
    contract_addresses: asStringList(row.contract_addresses),
    source_time: asString(row.source_time),
    observed_at: asString(row.observed_at),
    identified_at: asString(row.identified_at),
    saved_at: asString(row.saved_at),
    rules: asStringList(row.rules),
    evidence: Array.isArray(row.evidence) ? row.evidence : [],
    material: typeof row.material === "boolean" ? row.material : null,
    ai_analysis: parseAiAnalysis(row.ai_analysis),
    launch: parseStoredLaunch(row.launch),
    rest: leftover(row, ALERT_KNOWN),
  };
}

function parseEvidence(value: unknown) {
  const row = asRecord(value);
  if (!row) return null;
  return {
    observed_at: asString(row.observed_at),
    source: asString(row.source),
    url: asString(row.url),
    description: asString(row.description),
    reverted: asBoolean(row.reverted) === true || asString(row.status)?.toLowerCase() === "reverted",
  };
}

export type ModeWatchHistory = Pick<ModeCard, "mode_id" | "evidence_timeline" | "research_links" | "pending_questions">;

export function parseModeWatchHistory(value: unknown, modeId: string): ModeWatchHistory | null {
  const row = asRecord(value);
  if (!row || row.mode_id !== modeId || !Array.isArray(row.evidence_timeline)) return null;
  return {
    mode_id: modeId,
    evidence_timeline: row.evidence_timeline.map(parseEvidence).filter((item): item is NonNullable<typeof item> => item !== null),
    research_links: asStringList(row.research_links),
    pending_questions: asStringList(row.pending_questions),
  };
}

const MODE_KNOWN = new Set([
  "mode_id", "merged_mode_ids", "platform", "name", "summary", "change_summary", "stage", "stage_label",
  "priority", "verification_status", "participation_method", "participation_requirements", "participation_cost",
  "participation_limit", "open_at", "close_at", "distribution_rules", "claim_rules", "unlock_rules", "sell_rules",
  "refund_rules", "chain_id", "contract_addresses", "abi_source", "participation_url", "official_url",
  "research_links", "pending_questions", "evidence_timeline", "history_available", "last_updated_at", "first_seen_at", "first_source",
  "first_evidence", "source_time", "brief", "ai_analysis", "launch",
]);

function parseMode(value: unknown): ModeCard | null {
  const row = asRecord(value);
  if (!row) return null;
  const modeId = asString(row.mode_id)?.trim();
  if (!modeId) return null;
  return {
    mode_id: modeId,
    merged_mode_ids: asStringList(row.merged_mode_ids),
    platform: asString(row.platform),
    name: asString(row.name),
    summary: asString(row.summary),
    change_summary: asString(row.change_summary),
    stage: asString(row.stage),
    stage_label: asString(row.stage_label),
    priority: asString(row.priority),
    verification_status: asString(row.verification_status),
    participation_method: asString(row.participation_method),
    participation_requirements: asString(row.participation_requirements),
    participation_cost: asString(row.participation_cost),
    participation_limit: asString(row.participation_limit),
    open_at: asString(row.open_at),
    close_at: asString(row.close_at),
    distribution_rules: asString(row.distribution_rules),
    claim_rules: asString(row.claim_rules),
    unlock_rules: asString(row.unlock_rules),
    sell_rules: asString(row.sell_rules),
    refund_rules: asString(row.refund_rules),
    chain_id: typeof row.chain_id === "number" && Number.isFinite(row.chain_id) ? row.chain_id : asString(row.chain_id),
    contract_addresses: asStringList(row.contract_addresses),
    abi_source: asString(row.abi_source),
    participation_url: asString(row.participation_url),
    official_url: asString(row.official_url),
    research_links: asStringList(row.research_links),
    pending_questions: asStringList(row.pending_questions),
    evidence_timeline: Array.isArray(row.evidence_timeline) ? row.evidence_timeline.map(parseEvidence).filter((item): item is NonNullable<typeof item> => item !== null) : [],
    ...(row.history_available === true ? { history_available: true } : {}),
    last_updated_at: asString(row.last_updated_at),
    first_seen_at: asString(row.first_seen_at),
    first_source: asString(row.first_source),
    first_evidence: row.first_evidence ?? null,
    source_time: asString(row.source_time),
    brief: parseBrief(row.brief),
    ai_analysis: parseAiAnalysis(row.ai_analysis),
    launch: parseStoredLaunch(row.launch),
    rest: leftover(row, MODE_KNOWN),
  };
}

function parseSources(value: unknown): FeedSource[] {
  if (Array.isArray(value)) {
    return value.map((item, index) => {
      const row = asRecord(item);
      if (!row) return null;
      return {
        name: asString(row.name) || asString(row.id) || `source-${index + 1}`,
        enabled: asBoolean(row.enabled),
        status: asString(row.status),
        verified_live: asBoolean(row.verified_live),
        last_ok: asString(row.last_ok),
        current_error: asString(row.current_error) || asString(row.error),
      };
    }).filter((item): item is FeedSource => item !== null);
  }
  const record = asRecord(value);
  if (!record) return [];
  return Object.entries(record).map(([name, item]) => {
    const row = asRecord(item) || {};
    return {
      name,
      enabled: asBoolean(row.enabled),
      status: asString(row.status),
      verified_live: asBoolean(row.verified_live),
      last_ok: asString(row.last_ok),
      current_error: asString(row.current_error) || asString(row.error),
    };
  });
}


const STATUS_ORDER = ["正常", "部分成功", "失败", "未启用", "待核实"] as const;

export function sourceStatusSummary(sources: Array<Pick<FeedSource, "enabled" | "status">>): string {
  if (!sources.length) return `来源状态${PENDING}`;
  const counts = new Map<string, number>();
  for (const source of sources) {
    const label = sourceStatusView(source).label;
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  const parts = STATUS_ORDER.filter(label => counts.get(label)).map(label => `${label} ${counts.get(label)}`);
  for (const [label, count] of counts) {
    if (!STATUS_ORDER.includes(label as (typeof STATUS_ORDER)[number])) parts.push(`${label} ${count}`);
  }
  return `共 ${sources.length} 项：${parts.join("，")}`;
}


export function parseModeWatchFeed(value: unknown): ModeWatchFeed | null {
  const row = asRecord(value);
  if (!row) return null;
  const modes = Array.isArray(row.modes) ? row.modes.map(parseMode).filter((item): item is ModeCard => item !== null) : [];
  // One card per mode_id; keep the first occurrence, which matches the feed contract.
  const seen = new Set<string>();
  const uniqueModes: ModeCard[] = [];
  for (const mode of modes) {
    if (seen.has(mode.mode_id)) continue;
    seen.add(mode.mode_id);
    uniqueModes.push(mode);
  }
  return {
    version: typeof row.version === "number" && Number.isFinite(row.version) ? row.version : null,
    engine_version: typeof row.engine_version === "number" && Number.isFinite(row.engine_version) ? row.engine_version : null,
    engine_release: asString(row.engine_release),
    updated_at: asString(row.updated_at),
    modes: uniqueModes,
    alerts: Array.isArray(row.alerts) ? row.alerts.map(parseAlert).filter((item): item is ModeAlert => item !== null) : [],
    sources: parseSources(row.sources),
  };
}

export function discoveryTime(value: { source_time?: string | null; launch?: { created_at?: string | null } | null } | null | undefined): string {
  const recorded = asString(value?.source_time)?.trim();
  if (recorded) return formatBeijing(recorded);
  const indexed = asString(value?.launch?.created_at)?.trim();
  if (indexed) {
    const formatted = formatBeijing(indexed);
    if (formatted !== PENDING) return formatted;
  }
  return UNCONFIRMED;
}

export function cardSeenTime(
  alert?: { source_time?: string | null; launch?: { created_at?: string | null } | null } | null,
  mode?: { source_time?: string | null; launch?: { created_at?: string | null } | null } | null,
): string {
  if (alert) return discoveryTime(alert);
  return discoveryTime(mode);
}

export function pushTime(
  alert?: { first_seen_at?: string | null; brief?: { first_seen_at?: string | null } | null } | null,
  mode?: { first_seen_at?: string | null } | null,
): string {
  if (alert) return formatBeijing(alert.brief?.first_seen_at || alert.first_seen_at);
  return formatBeijing(mode?.first_seen_at ?? null);
}

export type PlatformFilter = "all" | "Flap" | "Four.meme";

export const PLATFORM_FILTERS: ReadonlyArray<{ value: PlatformFilter; label: string }> = [
  { value: "all", label: "全部" },
  { value: "Flap", label: "Flap" },
  { value: "Four.meme", label: "Four.meme" },
];

function firstPresent(...values: Array<string | null | undefined>): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

export function itemPlatform(item: { platform?: string | null; brief?: { platform?: string | null } | null }): string | null {
  return firstPresent(item.brief?.platform, item.platform);
}

export function matchesPlatformFilter(item: { platform?: string | null; brief?: { platform?: string | null } | null }, filter: PlatformFilter): boolean {
  if (filter === "all") return true;
  const platform = itemPlatform(item);
  return platform !== null && platform.toLowerCase() === filter.toLowerCase();
}

const FLAP_ALERT_GROUP_LABELS = {
  vault: "金库与模板",
  fundraising: "募资与发射",
  curve: "内盘玩法",
  apps: "Flap Apps",
  configuration: "平台配置",
  otherFlap: "其他 Flap 动态",
} as const;

export type FlapAlertGroupId = keyof typeof FLAP_ALERT_GROUP_LABELS;

const FOUR_ALERT_GROUP_LABELS = {
  templates: "发射模板",
  openFour: "OpenFour",
  classic: "经典发射与升级",
  official: "官方动态",
  otherFour: "其他 Four.meme 动态",
} as const;

export type FourAlertGroupId = keyof typeof FOUR_ALERT_GROUP_LABELS;

export interface AlertCategory<Id extends string> {
  id: Id;
  label: string;
  alerts: readonly ModeAlert[];
}

function flapAlertGroup(alert: ModeAlert): FlapAlertGroupId {
  const source = (firstPresent(alert.first_source, alert.brief?.first_source) || "").toLowerCase();
  if (/^flap-(?:pool-quotes|site|upgrades)(?:-|$)/.test(source)) return "configuration";
  if (/^flap-vault(?:-|$)/.test(source)) return "vault";
  if (/^flap-(?:launcher-index|pool)(?:-|$)/.test(source)) return "fundraising";
  if (/^flap-curve(?:-|$)/.test(source)) return "curve";
  if (/^flap-apps?(?:-|$)/.test(source)) return "apps";
  if (alert.launch?.launcher) return "fundraising";

  const href = safeHref(evidenceLink(alert));
  if (href) {
    const { hostname, pathname } = new URL(href);
    if (hostname === "flap.sh" || hostname === "abc.flap.sh" || hostname === "docs.flap.sh") {
      if (/(?:^|\/)castore(?:\/|$)/i.test(pathname)) return "vault";
      if (/(?:^|\/)(?:launcher|prelaunch|pool-launch)(?:\/|$)/i.test(pathname)) return "fundraising";
      if (/^\/apps(?:\/|$)|\/flap-apps(?:\/|$)/i.test(pathname)) return "apps";
      if (/(?:^|\/)bonding-curve(?:\/|$)/i.test(pathname)) return "curve";
    }
  }
  return "otherFlap";
}

function fourAlertGroup(alert: ModeAlert): FourAlertGroupId {
  const proofSource = asString(asRecord(alert.first_evidence)?.source);
  const source = firstPresent(alert.first_source, alert.brief?.first_source, proofSource)?.toLowerCase() ?? "";
  if (/^four-(?:templates|create)(?:-|$)/.test(source)) return "templates";
  if (source.startsWith("openfour-") || source === "github:four-meme-community/openfour-docs") return "openFour";
  if (/^four-classic(?:-|$)/.test(source)) return "classic";
  if (/^four-(?:announcements|docs)(?:-|$)|^x-(?:four|openfour)/.test(source)
      || source === "github:four-meme-community/fourmeme-docs") return "official";

  const href = safeHref(evidenceLink(alert));
  if (href) {
    const { hostname, pathname } = new URL(href);
    if (hostname === "four.meme" || hostname === "www.four.meme") {
      if (/^\/(?:meme-api\/v1\/public\/token_template|(?:en\/)?create-token)(?:\/|$)/i.test(pathname)) return "templates";
      if (/^\/(?:en\/)?announcement(?:\/|$)/i.test(pathname)) return "official";
    }
    if (hostname === "openfour.dev" || hostname === "www.openfour.dev"
        || (hostname === "github.com" && /^\/four-meme-community\/openfour-docs(?:\/|$)/i.test(pathname))) return "openFour";
    if (hostname === "four-meme.gitbook.io"
        || (hostname === "github.com" && /^\/four-meme-community\/fourmeme-docs(?:\/|$)/i.test(pathname))) return "official";
  }
  return "otherFour";
}

function alertPushTimestamp(alert: ModeAlert): number {
  return Date.parse(alert.brief?.first_seen_at || alert.first_seen_at || "") || 0;
}

function groupAlerts<Id extends string>(
  alerts: readonly ModeAlert[],
  labels: Readonly<Record<Id, string>>,
  classify: (alert: ModeAlert) => Id,
  fallback: Id,
): AlertCategory<Id>[] {
  const groups = new Map<Id, ModeAlert[]>();
  for (const alert of alerts) {
    const id = classify(alert);
    const group = groups.get(id);
    if (group) group.push(alert);
    else groups.set(id, [alert]);
  }

  return (Object.keys(labels) as Id[]).flatMap(id => {
    const members = groups.get(id) ?? [];
    if (id === fallback && members.length === 0) return [];
    members.sort((left, right) => alertPushTimestamp(right) - alertPushTimestamp(left));
    return [{ id, label: labels[id], alerts: members }];
  });
}

export function groupFlapAlerts(alerts: readonly ModeAlert[]) {
  return groupAlerts(alerts, FLAP_ALERT_GROUP_LABELS, flapAlertGroup, "otherFlap");
}

export function groupFourAlerts(alerts: readonly ModeAlert[]) {
  return groupAlerts(alerts, FOUR_ALERT_GROUP_LABELS, fourAlertGroup, "otherFour");
}

// Live sources have no platform field. Attribute only by source names already seen on the feed; unattributed names stay in 全部.
export function matchesSourceFilter(source: { name: string }, filter: PlatformFilter): boolean {
  if (filter === "all") return true;
  const name = source.name.trim().toLowerCase();
  if (filter === "Flap") {
    return name.startsWith("flap-") || name.startsWith("github:flap-sh/") || name.startsWith("x-flap");
  }
  if (filter === "Four.meme") {
    return name.startsWith("four-") || name.startsWith("github:four-meme-community/") || name.startsWith("openfour-") || name.startsWith("x-four") || name.startsWith("x-openfour");
  }
  return false;
}

const FIRST_SEEN_CHANGES = new Set(["unknown_mode", "new_mode"]);
const ORDINARY_PARAM_RE = /raisedAmount|saleAmount|totalSupply|createFee|decimals|symbolAddress/;
const MECHANISM_RE = /isRwa|tradeTax|buyTax|sellTax|taxRate|eligibility|allocation|refund|schema|RWA|税率|准入|模块|发射机制|参与方式|分配规则|退款规则|白名单准入/;

export const CHAIN_NAMES: Record<string, string> = {
  "1": "Ethereum",
  "56": "BSC",
  "97": "BSC 测试网",
  "143": "Monad",
  "196": "X Layer",
  "8453": "Base",
  "4663": "Robinhood",
  "46630": "Robinhood 测试网",
  "6714": "Anubis",
};

function changeKey(alert: { change?: string | null }): string {
  return (alert.change || "").trim().toLowerCase();
}

function lookupText(alert: ModeAlert): string {
  return `${alert.change_summary || ""} ${alert.summary || ""}`;
}

export function isOrdinaryParamAlert(alert: ModeAlert): boolean {
  if (changeKey(alert) !== "new_rule") return false;
  if (alert.material === true) return false;
  if (alert.material === false) return true;
  const text = lookupText(alert);
  if (MECHANISM_RE.test(text)) return false;
  return ORDINARY_PARAM_RE.test(text) || /template_config/.test(text);
}

export function isDefaultAlert(alert: ModeAlert): boolean {
  const change = changeKey(alert);
  if (FIRST_SEEN_CHANGES.has(change) || change === "stage_change") return true;
  if (change === "new_rule") return !isOrdinaryParamAlert(alert);
  return false;
}

export function isSpeakableAlert(alert: ModeAlert): boolean {
  return isDefaultAlert(alert);
}

export function chineseStage(value: string | null | undefined): string | null {
  const text = firstPresent(value);
  if (!text) return null;
  if (!/[\u4e00-\u9fff]/.test(text) && /^[a-z][a-z0-9_]*$/i.test(text)) return null;
  return text;
}

export function officialIntro(alert: { summary?: string | null; brief?: { mechanism?: string | null } | null; name?: string | null }): string | null {
  const mechanism = firstPresent(alert.brief?.mechanism);
  const summary = firstPresent(alert.summary);
  const pick = [mechanism, summary].filter((item): item is string => Boolean(item));
  for (const item of pick) {
    if (/^[^。]{0,20}涉及[^。]{1,40}。$/.test(item)) continue;
    return item;
  }
  return pick[0] || null;
}

export function changeHighlight(alert: ModeAlert): string | null {
  const change = changeKey(alert);
  const summary = firstPresent(alert.change_summary);
  if (summary && !/[{}\[\]]/.test(summary) && !/template_config/.test(summary)) {
    return summary.replace(/^业务规则字段发生变化。\s*/, "") || summary;
  }
  if (FIRST_SEEN_CHANGES.has(change)) return change === "unknown_mode" ? "发现待确认新玩法" : "发现新玩法";
  if (change === "stage_change") {
    const stage = chineseStage(alert.brief?.stage_label ?? alert.stage_label);
    return stage ? `阶段变为${stage}` : "阶段发生变化";
  }
  return null;
}

export function networkName(chainId: string | number | null | undefined): string | null {
  if (chainId === null || chainId === undefined || chainId === "") return null;
  return CHAIN_NAMES[String(chainId)] || null;
}

export function evidenceLink(alert: ModeAlert): string | null {
  const fromProof = alert.first_evidence && typeof alert.first_evidence === "object" && "url" in (alert.first_evidence as object)
    ? asString((alert.first_evidence as { url?: unknown }).url)
    : null;
  return firstPresent(alert.official_url, alert.brief?.first_evidence_url, fromProof, alert.participation_url && null);
}

export function isPendingClue(alert: { change?: string | null; verification_status?: string | null; brief?: { verification_status?: string | null } | null }): boolean {
  const change = changeKey(alert);
  const status = (alert.brief?.verification_status || alert.verification_status || "").trim().toLowerCase();
  return change === "unknown_mode" || status === "pending" || status === "unconfirmed";
}

export function alertSpeechText(alert: ModeAlert): string | null {
  if (!isSpeakableAlert(alert)) return null;
  const name = firstPresent(alert.brief?.name, alert.name);
  if (!name) return null;
  const stage = chineseStage(alert.brief?.stage_label ?? alert.stage_label);
  const text = stage ? `${name} · ${stage}` : name;
  return text.replace(/\s+/g, " ").trim() || null;
}

export function createAlertVoiceGate() {
  const seen = new Set<string>();
  let ready = false;
  return {
    ingest(alerts: ModeAlert[]): ModeAlert[] {
      const rows = alerts.filter(alert => alert.id);
      if (!ready) {
        for (const alert of rows) seen.add(alert.id as string);
        ready = true;
        return [];
      }
      const fresh: ModeAlert[] = [];
      for (const alert of rows) {
        const id = alert.id as string;
        if (seen.has(id)) continue;
        seen.add(id);
        fresh.push(alert);
      }
      return fresh;
    },
  };
}
