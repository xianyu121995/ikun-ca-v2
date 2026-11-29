/** Structured Flap Pool Launch fields for the monitor card.
 * 推送时间 is the official launcher createdAt. 发现时间 stays first_seen_at.
 * Chain reads (predicted token, IdentityGate, fee, refund, progress) stay empty
 * unless a snapshot already recorded them. This module never calls RPC.
 */

export const UNCONFIRMED = "待确认";

export const CHAIN_GAP_NOTE = "官方 Launcher 索引没有这些数字，详情页要读链上。这里不调用公开 RPC，所以标成待确认。";

const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const ZERO = "0x0000000000000000000000000000000000000000";
const DECIMAL = /^\d+(?:\.\d{1,8})?$/;
const PACKAGE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,48}\/[0-9A-Za-z._-]{1,32}$/;
const WEI = /^\d{1,40}$/;
const MIN_UNIX = 1_500_000_000;
const MAX_UNIX = 4_102_444_800;

const CHAIN_NAMES: Record<number, string> = {
  1: "Ethereum",
  56: "BSC Mainnet",
  97: "BSC 测试网",
  143: "Monad",
  196: "X Layer",
  8453: "Base",
};

export interface LaunchProfile {
  chain_id: number | null;
  title_zh: string | null;
  title_en: string | null;
  token_name: string | null;
  token_symbol: string | null;
  package_name: string | null;
  launcher: string | null;
  factory: string | null;
  creator: string | null;
  quote_token: string | null;
  target_raise: string | null;
  pool_token_ratio_bps: number | null;
  summary_zh: string | null;
  created_at: string | null;
  official_url: string | null;
  predicted_token: string | null;
  predicted_deployed: boolean | null;
  identity_gate: string | null;
  fee_contract: string | null;
  fee_wei: string | null;
  fee_native: string | null;
  refund_at: string | null;
  progress: string | null;
  progress_as_of: string | null;
}

export interface LauncherIndexItem {
  launcher: string;
  factory: string;
  creator: string | null;
  createdAt: string;
  display: {
    name: string | null;
    symbol: string | null;
    quoteToken: string | null;
    targetRaise: string | null;
    poolTokenRatioBps: number | null;
    titleZh: string | null;
    titleEn: string | null;
    summaryZh: string | null;
  } | null;
}

export interface LaunchRow {
  label: string;
  value: string;
  href?: string;
  mono?: boolean;
}

export interface CoreRule {
  label: string;
  text: string;
}

export interface LaunchView {
  basics: LaunchRow[];
  play: LaunchRow[];
  intro: string | null;
  core: CoreRule[];
  chainNote: string;
  chain: LaunchRow[];
  summaryHint: string | null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

function address(value: unknown): string | null {
  if (typeof value !== "string" || !ADDRESS.test(value.trim())) return null;
  return value.trim().toLowerCase();
}

function chainId(value: unknown): number | null {
  const id = typeof value === "number" && Number.isSafeInteger(value)
    ? value
    : typeof value === "string" && /^\d{1,6}$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return id;
}

function unixToIso(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) return null;
  if (value < MIN_UNIX || value > MAX_UNIX) return null;
  return new Date(value * 1000).toISOString();
}

function isoTime(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || ms < MIN_UNIX * 1000 || ms > MAX_UNIX * 1000) return null;
  return new Date(ms).toISOString();
}

function decimal(value: unknown): string | null {
  const raw = text(value, 40);
  if (!raw || !DECIMAL.test(raw) || raw.split(".")[0]!.length > 12) return null;
  return raw;
}

function bps(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 10_000) return null;
  return value;
}

function flag(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function packageName(value: unknown): string | null {
  const raw = text(value, 80);
  return raw && PACKAGE.test(raw) ? raw : null;
}

function wei(value: unknown): string | null {
  const raw = text(value, 40);
  return raw && WEI.test(raw) ? raw : null;
}

function localized(value: unknown, max: number): { zh: string | null; en: string | null } | null {
  const row = asRecord(value);
  if (!row) return null;
  return { zh: text(row.zh, max), en: text(row.en, max) };
}

function emptyProfile(): LaunchProfile {
  return {
    chain_id: null,
    title_zh: null,
    title_en: null,
    token_name: null,
    token_symbol: null,
    package_name: null,
    launcher: null,
    factory: null,
    creator: null,
    quote_token: null,
    target_raise: null,
    pool_token_ratio_bps: null,
    summary_zh: null,
    created_at: null,
    official_url: null,
    predicted_token: null,
    predicted_deployed: null,
    identity_gate: null,
    fee_contract: null,
    fee_wei: null,
    fee_native: null,
    refund_at: null,
    progress: null,
    progress_as_of: null,
  };
}

export function chainLabel(chainIdValue: string | number | null | undefined): string | null {
  const id = chainId(chainIdValue);
  if (id === null) return null;
  const name = CHAIN_NAMES[id];
  return name ? `${name} (chainId: ${id})` : `chainId: ${id}`;
}

export function parseLauncherIndexPayload(value: unknown): LauncherIndexItem[] {
  if (Array.isArray(value)) return value.map(parseIndexItem).filter((item): item is LauncherIndexItem => item !== null);
  const row = asRecord(value);
  if (!row) return [];
  if (Array.isArray(row.items)) return row.items.map(parseIndexItem).filter((item): item is LauncherIndexItem => item !== null);
  const one = parseIndexItem(row);
  return one ? [one] : [];
}

function parseIndexItem(value: unknown): LauncherIndexItem | null {
  const row = asRecord(value);
  if (!row) return null;
  const launcher = address(row.launcher);
  const factory = address(row.factory);
  const createdAt = unixToIso(row.createdAt);
  if (!launcher || !factory || !createdAt) return null;
  const display = asRecord(row.display);
  const title = display ? localized(display.title, 120) : null;
  const summary = display ? localized(display.summary, 8000) : null;
  return {
    launcher,
    factory,
    creator: address(row.creator),
    createdAt,
    display: display ? {
      name: text(display.name, 80),
      symbol: text(display.symbol, 40),
      quoteToken: address(display.quoteToken),
      targetRaise: decimal(display.targetRaise),
      poolTokenRatioBps: bps(display.poolTokenRatioBps),
      titleZh: title?.zh ?? null,
      titleEn: title?.en ?? null,
      summaryZh: summary?.zh ?? null,
    } : null,
  };
}

export function profileFromIndex(item: LauncherIndexItem): LaunchProfile {
  return {
    ...emptyProfile(),
    chain_id: 56,
    title_zh: item.display?.titleZh ?? null,
    title_en: item.display?.titleEn ?? null,
    token_name: item.display?.name ?? null,
    token_symbol: item.display?.symbol ?? null,
    launcher: item.launcher,
    factory: item.factory,
    creator: item.creator,
    quote_token: item.display?.quoteToken ?? null,
    target_raise: item.display?.targetRaise ?? null,
    pool_token_ratio_bps: item.display?.poolTokenRatioBps ?? null,
    summary_zh: item.display?.summaryZh ?? null,
    created_at: item.createdAt,
    official_url: launcherHref(item.launcher) ?? null,
  };
}

export function parseStoredLaunch(value: unknown): LaunchProfile | null {
  const row = asRecord(value);
  if (!row) return null;
  const profile: LaunchProfile = {
    chain_id: chainId(row.chain_id),
    title_zh: text(row.title_zh, 120),
    title_en: text(row.title_en, 120),
    token_name: text(row.token_name, 80),
    token_symbol: text(row.token_symbol, 40),
    package_name: packageName(row.package_name),
    launcher: address(row.launcher),
    factory: address(row.factory),
    creator: address(row.creator),
    quote_token: address(row.quote_token),
    target_raise: decimal(row.target_raise),
    pool_token_ratio_bps: bps(row.pool_token_ratio_bps),
    summary_zh: text(row.summary_zh, 8000),
    created_at: isoTime(row.created_at),
    official_url: launcherHref(address(row.launcher)),
    predicted_token: address(row.predicted_token),
    predicted_deployed: flag(row.predicted_deployed),
    identity_gate: address(row.identity_gate),
    fee_contract: address(row.fee_contract),
    fee_wei: wei(row.fee_wei),
    fee_native: decimal(row.fee_native),
    refund_at: isoTime(row.refund_at),
    progress: text(row.progress, 240),
    progress_as_of: isoTime(row.progress_as_of),
  };
  return Object.values(profile).some(item => item !== null) ? profile : null;
}

const PROFILE_KEYS = Object.keys(emptyProfile()) as Array<keyof LaunchProfile>;

export function mergeProfiles(primary: LaunchProfile | null, extra: LaunchProfile | null): LaunchProfile | null {
  if (!primary) return extra;
  if (!extra) return primary;
  const out: LaunchProfile = { ...primary };
  for (const key of PROFILE_KEYS) {
    if (out[key] === null) {
      const incoming = extra[key];
      if (incoming !== null) Object.assign(out, { [key]: incoming });
    }
  }
  return out;
}

export function splitZhSentences(value: string | null | undefined): string[] {
  if (!value) return [];
  const parts = value.split("。").map(item => item.trim()).filter(Boolean);
  if (parts.length < 2) return [];
  return parts.slice(0, 30).map(item => item.endsWith("。") ? item : `${item}。`);
}

export function sharePrice(summary: string | null): string | null {
  const match = summary?.match(/每份\s*([0-9]+(?:\.[0-9]+)?)\s*BNB/u);
  return match ? `${match[1]} BNB` : null;
}

export function shareCount(summary: string | null): string | null {
  const match = summary?.match(/([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)\s*份开盘/u);
  return match?.[1] ?? null;
}

function decimalDigits(value: string): string | null {
  const match = value.trim().match(/^([0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)/);
  if (!match) return null;
  const digits = match[1]!.replace(/,/g, "");
  return DECIMAL.test(digits) ? digits : null;
}

function scale(value: string): bigint | null {
  const digits = decimalDigits(value);
  if (!digits) return null;
  const [whole, frac = ""] = digits.split(".");
  return BigInt(`${whole}${frac.padEnd(8, "0")}`);
}

export function raiseMatches(price: string, count: string, target: string): boolean {
  const left = scale(price);
  const lots = decimalDigits(count);
  const right = scale(target);
  if (left === null || right === null || !lots || lots.includes(".")) return false;
  return left * BigInt(lots) === right;
}

/** Flap launcher cards format poolTokenRatioBps with percent style of bps/10000.
 *  714 is 7.14% of supply allocated to the pool, not 714% and not the rules' 50% sale split.
 */
export function ratioLabel(value: number | null): string | null {
  if (value === null || !Number.isInteger(value) || value < 0 || value > 10_000) return null;
  return new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 2 }).format(value / 10_000);
}

export function targetLabel(target: string | null, quote: string | null): string | null {
  if (!target) return null;
  if (!quote || quote === ZERO) return `${target} BNB`;
  return `${target}（报价代币 ${quote}）`;
}

function launcherHref(launcher: string | null): string | null {
  if (!launcher || !ADDRESS.test(launcher)) return null;
  return `https://flap.sh/launcher/${launcher.toLowerCase()}?chain=bnb&lang=zh`;
}

function projectLine(profile: LaunchProfile): string {
  const zh = profile.title_zh || profile.token_name;
  const en = profile.title_en && profile.title_en !== zh ? profile.title_en : null;
  const name = [zh, en].filter((item): item is string => Boolean(item)).join(" / ");
  if (!name) return UNCONFIRMED;
  const pkg = profile.package_name ? ` ${profile.package_name}` : "";
  return `${name} (Flap Pool Launch${pkg})`;
}

function nativeFromWei(value: string | null): string | null {
  if (!value || !WEI.test(value)) return null;
  const weiValue = BigInt(value);
  const base = 10n ** 18n;
  const whole = weiValue / base;
  const frac = (weiValue % base).toString().padStart(18, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole.toString();
}

function feeLine(profile: LaunchProfile): string | null {
  if (!profile.fee_contract) return null;
  const native = profile.fee_native || nativeFromWei(profile.fee_wei);
  if (profile.fee_wei && native) return `${profile.fee_contract}（当前 getFee() = ${profile.fee_wei} wei = ${native} BNB）`;
  return profile.fee_contract;
}

function predictedLine(profile: LaunchProfile): string | null {
  if (!profile.predicted_token) return null;
  if (profile.predicted_deployed === false) return `${profile.predicted_token}（未部署）`;
  if (profile.predicted_deployed === true) return `${profile.predicted_token}（已部署）`;
  return profile.predicted_token;
}

function filled(label: string, value: string | null, extra?: { href?: string; mono?: boolean }): LaunchRow {
  const present = value?.trim() ? value : null;
  return {
    label,
    value: present ?? UNCONFIRMED,
    href: present ? extra?.href : undefined,
    mono: Boolean(present && extra?.mono),
  };
}

function sourceText(summary: string | null, extraRules: string[]): string {
  return [summary, ...extraRules].map(item => item?.trim()).filter((item): item is string => Boolean(item)).join("。");
}

function oneShortSentence(value: string | null | undefined): string | null {
  const sentence = value?.split(/[。！？]/u)[0]?.trim();
  if (!sentence || sentence.length > 42) return null;
  return `${sentence}。`;
}

/** One sentence from a short AI intro, otherwise the mechanisms the official rules actually name. */
export function playIntro(summary: string | null, aiIntro?: string | null): string | null {
  const fromAi = oneShortSentence(aiIntro);
  if (fromAi) return fromAi;
  const text = summary ?? "";
  const parts: string[] = [];
  if (/Agent ID/u.test(text)) parts.push("Agent ID 准入");
  if (/邀请/u.test(text)) parts.push("邀请奖励");
  if (/释放当时储备|释放[^。]{0,8}储备/u.test(text)) parts.push("储备释放");
  if (/回购/u.test(text)) parts.push(/自动回购/u.test(text) ? "自动回购" : "回购");
  if (parts.length >= 2) {
    const last = parts[parts.length - 1];
    return `结合 ${parts.slice(0, -1).join("、")}及${last}的募资发射模式。`;
  }
  if (parts.length === 1) return `结合${parts[0]}的募资发射模式。`;
  return oneShortSentence(summary);
}

export function coreRules(summary: string | null, profile: LaunchProfile, extraRules: string[] = []): CoreRule[] {
  const text = sourceText(summary, extraRules);
  const rules: CoreRule[] = [];
  const price = text.match(/每份\s*([0-9]+(?:\.[0-9]+)?)\s*BNB/u);
  const nativeTarget = !profile.quote_token || profile.quote_token === ZERO ? profile.target_raise : null;
  if (price && nativeTarget) rules.push({ label: "认购", text: `每份${price[1]} BNB，目标募集${nativeTarget} BNB。` });
  else if (price) rules.push({ label: "认购", text: `每份${price[1]} BNB。` });
  else if (nativeTarget) rules.push({ label: "认购", text: `目标募集${nativeTarget} BNB。` });
  const baseQuota = text.match(/Agent ID\s*基础\s*(\d+)\s*份/u);
  const inviteQuota = text.match(/邀请增加\s*(\d+)\s*份/u);
  if (baseQuota && inviteQuota) {
    rules.push({ label: "资格", text: `Agent ID 基础额度${baseQuota[1]}份，成功邀请一名首次参与者增加${inviteQuota[1]}份。` });
  } else if (baseQuota) {
    rules.push({ label: "资格", text: `Agent ID 基础额度${baseQuota[1]}份。` });
  }
  const split = text.match(/(\d+%)\s*加池[、，]\s*(\d+%)\s*销毁储备[、，]\s*(\d+%)\s*运营/u);
  if (split) rules.push({ label: "分配", text: `${split[1]}加池、${split[2]}销毁储备、${split[3]}运营。` });
  const tax = text.match(/买卖税各\s*([0-9]+(?:\.[0-9]+)?)\s*%/u);
  if (tax) rules.push({ label: "交易", text: /回购/u.test(text) ? `买卖税${tax[1]}%，用于回购。` : `买卖税${tax[1]}%。` });
  const refund = text.match(/到期未开盘退[^。]{1,40}。/u);
  if (refund) rules.push({ label: "退款", text: refund[0] });
  return rules.slice(0, 6);
}

export function describeLaunch(
  profile: LaunchProfile,
  extraRules: string[],
  formatTime: (value: string | null) => string | null,
  aiIntro?: string | null,
): LaunchView {
  const price = sharePrice(profile.summary_zh);
  const count = shareCount(profile.summary_zh);
  const target = targetLabel(profile.target_raise, profile.quote_token);
  const ratio = ratioLabel(profile.pool_token_ratio_bps);
  const href = profile.chain_id === 56 ? launcherHref(profile.launcher) ?? undefined : undefined;
  const basics: LaunchRow[] = [
    filled("链", chainLabel(profile.chain_id)),
    filled("项目", projectLine(profile) === UNCONFIRMED ? null : projectLine(profile)),
    filled("合约包", profile.package_name),
    filled("认购目标合约 (Launcher)", profile.launcher, { href, mono: true }),
    filled("工厂合约", profile.factory, { mono: true }),
  ];
  if (profile.creator) basics.push(filled("创建地址", profile.creator, { mono: true }));
  const play: LaunchRow[] = [];
  if (price) play.push({ label: "每份价格", value: price });
  if (count) play.push({ label: "开盘份数", value: count });
  if (target) play.push({ label: "目标募集", value: target });
  if (ratio) play.push({ label: "代币入池比例", value: ratio });
  const refundAt = formatTime(profile.refund_at);
  const refundUnix = profile.refund_at ? Date.parse(profile.refund_at) : NaN;
  const progressAt = formatTime(profile.progress_as_of);
  return {
    basics,
    play,
    intro: playIntro(profile.summary_zh, aiIntro),
    core: coreRules(profile.summary_zh, profile, extraRules),
    chainNote: CHAIN_GAP_NOTE,
    chain: [
      filled("预计开盘代币 CA", predictedLine(profile), { mono: Boolean(profile.predicted_token) }),
      filled("IdentityGate (Agent ID 校验)", profile.identity_gate, { mono: true }),
      filled("Trigger 服务费合约", feeLine(profile), { mono: Boolean(profile.fee_contract && !profile.fee_wei) }),
      filled("截止退款时间", refundAt && Number.isFinite(refundUnix) ? `${Math.floor(refundUnix / 1000)}（${refundAt}）` : null),
      filled("当前进度", profile.progress ? (progressAt ? `截至 ${progressAt}：${profile.progress}` : profile.progress) : null),
    ],
    summaryHint: null,
  };
}

