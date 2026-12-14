// Snapshot reader: turns the sealed /input/snapshot.json text into typed protocols and answers the two
// questions the rest of the radar asks of every row: "does DefiLlama record a token for it?" and "is it a
// derivative product (versioned, wrapped, staked, bridged, exchange-branded) rather than a launch to come?".

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

const MS_PER_DAY = 86_400_000;

/** Category names DefiLlama uses for products that wrap, stake or bridge another asset (the house rule's own list). */
const DERIVATIVE_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGE_PREFIX = /^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)/i;
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Parse the snapshot text, refusing the shapes the radar cannot score rather than guessing at them. */
export function parseSnapshot(text: string): Snapshot {
  const raw: unknown = JSON.parse(text);
  if (!isRecord(raw)) throw new Error('snapshot: the file is not a JSON object');
  const list = raw.protocols;
  if (!Array.isArray(list)) throw new Error('snapshot: protocols is not an array');
  const protocols: Protocol[] = [];
  for (const entry of list) {
    if (!isRecord(entry)) continue;
    const slug = textOrNull(entry.slug);
    const name = textOrNull(entry.name);
    const tvl = numberOrNull(entry.tvl_usd);
    if (slug === null || name === null || tvl === null) continue;
    protocols.push({
      slug,
      name,
      category: textOrNull(entry.category),
      chains: Array.isArray(entry.chains) ? entry.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: tvl,
      change_7d: numberOrNull(entry.change_7d),
      mcap_usd: numberOrNull(entry.mcap_usd),
      listed_at: textOrNull(entry.listed_at),
      gecko_id: textOrNull(entry.gecko_id),
      symbol: textOrNull(entry.symbol),
    });
  }
  const watch = Array.isArray(raw.watchlist) ? raw.watchlist.filter((s): s is string => typeof s === 'string') : [];
  return {
    as_of: textOrNull(raw.as_of) ?? '1970-01-01',
    source: textOrNull(raw.source) ?? 'unknown source',
    floor_usd: numberOrNull(raw.floor_usd) ?? 50_000_000,
    protocols,
    watchlist: watch,
  };
}

/** True when DefiLlama's record carries no token for the protocol (both identifiers null). */
export function recordsNoToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/** True when a protocol trades a token we can read a market cap for: the peer set the value model learns from. */
export function isLivePeer(p: Protocol): boolean {
  return p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0;
}

/** Name or category says this is a wrapped, staked, bridged, exchange-branded or versioned product, not a launch to come. */
export function derivativeReason(p: Protocol): string | null {
  if (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) return `category ${p.category} is a wrapped, staked or bridged product`;
  if (WRAPPED_WORD.test(p.name)) return 'name says wrapped, staked or staking';
  if (EXCHANGE_PREFIX.test(p.name)) return 'name begins with an exchange brand';
  if (VERSION_SUFFIX.test(p.name)) return 'name ends in a version marker, so a parent likely carries the token';
  return null;
}

/** Whole days between two YYYY-MM-DD dates, null when either is missing or unreadable. */
export function daysBetween(from: string | null, to: string): number | null {
  if (from === null) return null;
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.round((b - a) / MS_PER_DAY));
}
