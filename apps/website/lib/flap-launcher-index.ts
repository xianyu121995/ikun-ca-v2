/** Fill Flap Pool Launch cards from the official flap.sh launcher index.
 * HTTPS GET only. No public RPC and no RPC fallback. No secrets.
 */

import {
  mergeProfiles,
  parseLauncherIndexPayload,
  profileFromIndex,
  type LauncherIndexItem,
  type LaunchProfile,
} from "./flap-launch-profile";
import { itemPlatform, type ModeAlert, type ModeCard, type ModeWatchFeed } from "./mode-watch-feed";

const INDEX_URL = "https://flap.sh/api/launcher-index";
const OK_TTL_MS = 60_000;
const FAIL_TTL_MS = 15_000;
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

type CacheEntry = { at: number; ok: true; items: LauncherIndexItem[]; nextCursor: string | null } | { at: number; ok: false };

export type IndexFetch = (input: string, init?: RequestInit) => Promise<Response>;

export interface EnrichOptions {
  fetch?: IndexFetch;
  now?: () => number;
  cache?: Map<string, CacheEntry>;
  timeoutMs?: number;
  pageLimit?: number;
}

const memory = new Map<string, CacheEntry>();

function isFlapCard(card: ModeCard | ModeAlert): boolean {
  const platform = itemPlatform(card);
  if (platform) return platform.toLowerCase() === "flap";
  return (card.first_source || "").toLowerCase().startsWith("flap");
}

function allowsBnb(chainId: string | number | null | undefined): boolean {
  if (chainId === null || chainId === undefined || chainId === "") return true;
  return String(chainId) === "56";
}

function incomplete(launch: LaunchProfile | null): boolean {
  if (!launch?.launcher || !launch.factory || !launch.created_at || !launch.summary_zh) return true;
  return !launch.title_zh && !launch.title_en && !launch.token_name;
}

function pathLauncher(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    const match = url.pathname.match(/\/launcher\/(0x[a-fA-F0-9]{40})\/?$/i);
    return match ? match[1]!.toLowerCase() : null;
  } catch {
    return null;
  }
}

function addressesOf(card: ModeCard | ModeAlert): string[] {
  const found = new Set<string>();
  const add = (value: string | null | undefined) => {
    if (!value) return;
    const text = value.trim();
    if (ADDRESS.test(text)) found.add(text.toLowerCase());
  };
  for (const addr of card.contract_addresses) add(addr);
  for (const addr of card.brief?.contract_addresses ?? []) add(addr);
  const fromUrl = pathLauncher(card.official_url) || pathLauncher(card.participation_url) || pathLauncher(card.brief?.first_evidence_url);
  if (fromUrl) found.add(fromUrl);
  return [...found];
}

function cardName(card: ModeCard | ModeAlert): string {
  return (card.brief?.name || card.name || "").trim();
}

function nameHits(item: LauncherIndexItem, name: string): boolean {
  const display = item.display;
  if (!display) return false;
  const wanted = name.toLowerCase();
  return [display.titleZh, display.titleEn, display.name, display.symbol]
    .some(value => value?.trim().toLowerCase() === wanted);
}

function indexUrl(params: Record<string, string>): string {
  const url = new URL(INDEX_URL);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  if (url.origin !== "https://flap.sh" || url.pathname !== "/api/launcher-index") {
    throw new Error("launcher index url");
  }
  return url.toString();
}

function validCursor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text || text.length > 80 || /[\u0000-\u001f\u007f\s#?&]/.test(text)) return null;
  return text;
}

async function load(url: string, options: EnrichOptions, deadline: number): Promise<{ items: LauncherIndexItem[]; nextCursor: string | null }> {
  const cache = options.cache ?? memory;
  const now = (options.now ?? Date.now)();
  const hit = cache.get(url);
  if (hit && now - hit.at < (hit.ok ? OK_TTL_MS : FAIL_TTL_MS)) {
    return hit.ok ? { items: hit.items, nextCursor: hit.nextCursor } : { items: [], nextCursor: null };
  }
  const remaining = Math.max(1, deadline - now);
  try {
    const response = await (options.fetch ?? fetch)(url, {
      method: "GET",
      redirect: "error",
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(Math.min(2500, remaining)),
      headers: { accept: "application/json" },
    });
    if (response.status === 404) {
      cache.set(url, { at: now, ok: true, items: [], nextCursor: null });
      return { items: [], nextCursor: null };
    }
    if (!response.ok) throw new Error(String(response.status));
    const text = await response.text();
    if (text.length > 1_000_000) throw new Error("large");
    const body = JSON.parse(text) as unknown;
    const items = parseLauncherIndexPayload(body);
    const row = body !== null && typeof body === "object" && !Array.isArray(body) ? body as { nextCursor?: unknown } : null;
    const nextCursor = validCursor(row?.nextCursor);
    cache.set(url, { at: now, ok: true, items, nextCursor });
    return { items, nextCursor };
  } catch {
    cache.set(url, { at: now, ok: false });
    return { items: [], nextCursor: null };
  }
}

async function pool(items: string[], worker: (item: string) => Promise<void>) {
  let cursor = 0;
  const size = Math.min(4, items.length);
  await Promise.all(Array.from({ length: size }, async () => {
    while (cursor < items.length) {
      const current = items[cursor];
      cursor += 1;
      if (current) await worker(current);
    }
  }));
}

function matchName(name: string, listed: Map<string, LauncherIndexItem>): LauncherIndexItem | null {
  if (name.length < 2) return null;
  const hits = [...listed.values()].filter(item => nameHits(item, name));
  return hits.length === 1 ? hits[0]! : null;
}

export async function enrichModeWatchFeed(feed: ModeWatchFeed, options: EnrichOptions = {}): Promise<ModeWatchFeed> {
  const targets = [...feed.modes, ...feed.alerts].filter(card => isFlapCard(card) && allowsBnb(card.chain_id) && incomplete(card.launch));
  if (!targets.length) return feed;
  const now = options.now ?? Date.now;
  const deadline = now() + (options.timeoutMs ?? 6000);
  const byLauncher = new Map<string, LauncherIndexItem>();
  try {
    const addresses = [...new Set(targets.flatMap(addressesOf))].slice(0, 12);
    await pool(addresses, async addr => {
      if (now() > deadline) return;
      const page = await load(indexUrl({ chain: "bnb", launcher: addr }), options, deadline);
      for (const item of page.items) byLauncher.set(item.launcher, item);
    });
    const listed = new Map<string, LauncherIndexItem>();
    const needsName = targets.some(card => !addressesOf(card).some(addr => byLauncher.has(addr)) && cardName(card).length >= 2);
    if (needsName) {
      let cursor: string | null = null;
      const pages = options.pageLimit ?? 3;
      for (let page = 0; page < pages && now() <= deadline; page += 1) {
        const params: Record<string, string> = { chain: "bnb", limit: "20" };
        if (cursor) params.cursor = cursor;
        const result = await load(indexUrl(params), options, deadline);
        for (const item of result.items) listed.set(item.launcher, item);
        const names = targets.map(cardName).filter(name => name.length >= 2);
        if (names.some(name => [...listed.values()].filter(item => nameHits(item, name)).length >= 2)) break;
        if (!result.nextCursor || result.nextCursor === cursor) break;
        cursor = result.nextCursor;
      }
    }
    const profiles = new Map<ModeCard | ModeAlert, LaunchProfile>();
    for (const card of targets) {
      const byAddress = addressesOf(card).map(addr => byLauncher.get(addr)).find((item): item is LauncherIndexItem => Boolean(item)) ?? null;
      const item = byAddress ?? matchName(cardName(card), listed);
      if (!item) continue;
      const launch = mergeProfiles(card.launch, profileFromIndex(item));
      if (launch) profiles.set(card, launch);
    }
    if (!profiles.size) return feed;
    const decorate = <T extends ModeCard | ModeAlert>(card: T): T => {
      const launch = profiles.get(card);
      return launch ? { ...card, launch } : card;
    };
    return { ...feed, modes: feed.modes.map(decorate), alerts: feed.alerts.map(decorate) };
  } catch {
    return feed;
  }
}
