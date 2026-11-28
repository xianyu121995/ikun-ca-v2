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
  last_updated_at: string | null;
  first_seen_at: string | null;
  first_source: string | null;
  first_evidence: unknown;
  brief: ModeBrief | null;
  rest: Record<string, unknown>;
}

export interface FeedSource {
  name: string;
  enabled: boolean | null;
  status: string | null;
  verified_live: boolean | null;
  last_ok: string | null;
  current_error: string | null;
  platform: string | null;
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

const ALERT_KNOWN = new Set([
  "id", "mode_id", "platform", "name", "brief", "change", "change_summary", "summary", "priority",
  "stage", "stage_label", "verification_status", "first_seen_at", "first_source", "first_evidence",
  "official_url", "participation_url", "chain_id", "contract_addresses", "source_time", "observed_at",
  "identified_at", "saved_at", "rules", "evidence",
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

const MODE_KNOWN = new Set([
  "mode_id", "merged_mode_ids", "platform", "name", "summary", "change_summary", "stage", "stage_label",
  "priority", "verification_status", "participation_method", "participation_requirements", "participation_cost",
  "participation_limit", "open_at", "close_at", "distribution_rules", "claim_rules", "unlock_rules", "sell_rules",
  "refund_rules", "chain_id", "contract_addresses", "abi_source", "participation_url", "official_url",
  "research_links", "pending_questions", "evidence_timeline", "last_updated_at", "first_seen_at", "first_source",
  "first_evidence", "brief",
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
    last_updated_at: asString(row.last_updated_at),
    first_seen_at: asString(row.first_seen_at),
    first_source: asString(row.first_source),
    first_evidence: row.first_evidence ?? null,
    brief: parseBrief(row.brief),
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
        platform: asString(row.platform),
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
      platform: asString(row.platform),
    };
  });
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

export function discoveryTime(value: { first_seen_at?: string | null } | null | undefined): string {
  return formatBeijing(value?.first_seen_at ?? null);
}

const ANNOUNCED_CHANGES = new Set(["unknown_mode", "stage_change"]);

/** Voice is only for a mode's first appearance or a real stage change. Rule and template config edits stay on the page. */
export function shouldAnnounceAlert(alert: Pick<ModeAlert, "change">): boolean {
  const change = (alert.change ?? "").trim().toLowerCase();
  return ANNOUNCED_CHANGES.has(change);
}

export function alertSpeechText(alert: ModeAlert): string | null {
  if (!shouldAnnounceAlert(alert)) return null;
  const name = (alert.brief?.name ?? alert.name ?? "").trim();
  const priority = (alert.priority ?? "").trim();
  const stage = (alert.brief?.stage_label ?? alert.stage_label ?? "").trim();
  if (!name && !priority && !stage) return null;
  return `${name || PENDING} ${priority || PENDING} · ${stage || PENDING}`;
}

export type PlatformFilter = "all" | "flap" | "four";

/** Bucket a feed platform string. Only exact Flap / Four.meme values match; everything else stays out of those filters. */
export function platformBucket(value: string | null | undefined): "flap" | "four" | "other" {
  const text = (value ?? "").trim().toLowerCase().replace(/[\s._-]+/g, "");
  if (text === "flap") return "flap";
  if (text === "fourmeme") return "four";
  return "other";
}

export function matchesPlatformFilter(platform: string | null | undefined, filter: PlatformFilter): boolean {
  if (filter === "all") return true;
  return platformBucket(platform) === filter;
}

export function alertPlatform(alert: Pick<ModeAlert, "platform" | "brief">): string | null {
  return alert.platform ?? alert.brief?.platform ?? null;
}

export function modePlatform(mode: Pick<ModeCard, "platform" | "brief">): string | null {
  return mode.platform ?? mode.brief?.platform ?? null;
}

export function sourceMatchesFilter(source: FeedSource, filter: PlatformFilter): boolean {
  if (filter === "all") return true;
  const fromField = platformBucket(source.platform);
  if (fromField !== "other") return fromField === filter;
  const name = source.name.trim().toLowerCase();
  if (filter === "flap") return /^flap(?:[^a-z]|$)/.test(name);
  return /^four(?:[^a-z]|$)/.test(name);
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
        if (shouldAnnounceAlert(alert)) fresh.push(alert);
      }
      return fresh;
    },
  };
}
