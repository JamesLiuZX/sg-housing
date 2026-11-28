/**
 * /api/onemap: OneMap's address search, for a deployment with a OneMap
 * account. Blk finds every HDB block on the device and needs none of this;
 * it lets a later feature also accept a place that is not an HDB block (a
 * parent's condominium, for the Proximity Housing Grant's distance).
 *
 * OneMap's search has needed a token since 28 November 2026. A token comes
 * from a registered account (POST /api/auth/post/getToken with its email and
 * password) and lasts three days; it is kept here, per warm instance, renewed
 * an hour before it runs out or as soon as OneMap turns it away, and never
 * sent to the browser.
 *
 *   GET /api/onemap                      { configured: true }, or 501 without an account
 *   GET /api/onemap?searchVal=...&...    OneMap's own answer, as its search gives it
 *
 * Only OneMap's search parameters pass, each checked: `searchVal` must already
 * be what the app's cleanQuery makes of a query (src/lib/data/onemap.ts).
 * Answers are never kept anywhere: what someone types is theirs, and a kept
 * answer would tell the next person it had been asked.
 *
 * Environment: ONEMAP_EMAIL and ONEMAP_PASSWORD, both, or the search is off.
 */

import { cleanQuery } from '../../src/lib/data/onemap';
import { NOT_KEPT, cacheHeaders, forMethod, json, onlyRead, parsed, readCapped, type Deps, type Env } from './respond';

export const ONEMAP = 'https://www.onemap.gov.sg';
const TOKEN_URL = `${ONEMAP}/api/auth/post/getToken`;
const SEARCH_URL = `${ONEMAP}/api/common/elastic/search`;
/** OneMap's tokens last three days; renew one this long before it runs out. */
const RENEW_BEFORE_MS = 60 * 60 * 1000;
const FALLBACK_LIFE_MS = 3 * 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 6000;
const MAX_BYTES = 1024 * 1024;

interface Token {
  value: string;
  /** Milliseconds since 1970. */
  expires: number;
  /** Whose: a change of account in the environment is a new token. */
  account: string;
}

let token: Token | null = null;
let fetching: Promise<Token | null> | null = null;

/** For tests: forget the token. */
export function resetOneMap(): void {
  token = null;
  fetching = null;
}

/** OneMap's expiry_timestamp (seconds, as text or a number) to milliseconds, or null. */
export function expiryOf(v: unknown, now: number): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d{9,13}$/.test(v.trim()) ? Number(v) : NaN;
  if (!Number.isFinite(n)) return null;
  const ms = n < 1e12 ? n * 1000 : n;
  return ms > now ? ms : null;
}

async function newToken(email: string, password: string, deps: Deps): Promise<Token | null> {
  const now = (deps.now ?? Date.now)();
  try {
    const res = await (deps.fetch ?? fetch)(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    const text = await readCapped(res, 64 * 1024);
    const body = text !== null ? (parsed(text)?.value as { access_token?: unknown; expiry_timestamp?: unknown } | undefined) : undefined;
    const value = typeof body?.access_token === 'string' && body.access_token.length > 10 ? body.access_token : null;
    if (!res.ok || !value) return null;
    return { value, expires: expiryOf(body?.expiry_timestamp, now) ?? now + FALLBACK_LIFE_MS, account: email };
  } catch {
    return null;
  }
}

/** A token good for the next hour at least, from the cache or OneMap; null when the account is turned away or OneMap does not answer. */
async function currentToken(email: string, password: string, deps: Deps, fresh = false): Promise<Token | null> {
  const now = (deps.now ?? Date.now)();
  if (!fresh && token && token.account === email && token.expires - RENEW_BEFORE_MS > now) return token;
  if (!fetching) {
    fetching = newToken(email, password, deps).finally(() => (fetching = null));
  }
  const got = await fetching;
  if (got) token = got;
  return got;
}

/** The search query OneMap is asked, checked; or why not. */
export function searchQuery(query: URLSearchParams): URLSearchParams | { refused: string } {
  const out = new URLSearchParams();
  for (const [name, value] of query) {
    if (out.has(name)) return { refused: `${name} twice` };
    if (name === 'searchVal') {
      if (cleanQuery(value) !== value) return { refused: 'searchVal is not a cleaned query' };
    } else if (name === 'returnGeom' || name === 'getAddrDetails') {
      if (value !== 'Y' && value !== 'N') return { refused: `${name} is Y or N` };
    } else if (name === 'pageNum') {
      if (!/^[1-9]\d{0,2}$/.test(value)) return { refused: 'pageNum is a page number' };
    } else {
      return { refused: `${name} is not a OneMap search parameter` };
    }
    out.set(name, value);
  }
  if (!out.has('searchVal')) return { refused: 'searchVal is needed' };
  return out;
}

export async function handleOneMap(request: Request, env: Env = {}, deps: Deps = {}): Promise<Response> {
  const wrong = onlyRead(request);
  if (wrong) return wrong;
  const email = env.ONEMAP_EMAIL?.trim();
  const password = env.ONEMAP_PASSWORD;
  // The answer to "is it on" changes only with a new deployment, so the CDN may keep it.
  if (!email || !password) return forMethod(request, json(501, { configured: false }, cacheHeaders(0, 3600)));
  const url = new URL(request.url);
  if (![...url.searchParams.keys()].length) return forMethod(request, json(200, { configured: true }, cacheHeaders(0, 3600)));

  const query = searchQuery(url.searchParams);
  if ('refused' in query) return forMethod(request, json(400, { error: query.refused }, NOT_KEPT));

  for (let attempt = 0; attempt < 2; attempt++) {
    const t = await currentToken(email, password, deps, attempt > 0);
    if (!t) return forMethod(request, json(502, { error: 'OneMap did not give a token for this account' }, NOT_KEPT));
    let res: Response;
    try {
      res = await (deps.fetch ?? fetch)(`${SEARCH_URL}?${query}`, { headers: { Authorization: t.value, accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      return forMethod(request, json(504, { error: 'OneMap did not answer in time' }, NOT_KEPT));
    }
    // Turned away: the token was withdrawn early. Get another and ask once more.
    if ((res.status === 401 || res.status === 403) && attempt === 0) {
      await res.body?.cancel().catch(() => {});
      token = null;
      continue;
    }
    const text = await readCapped(res, MAX_BYTES).catch(() => null);
    if (!res.ok || text === null || !parsed(text)) {
      return forMethod(request, json(res.status === 429 ? 429 : 502, { error: `OneMap answered ${res.status}` }, NOT_KEPT));
    }
    return forMethod(request, new Response(text, { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', ...NOT_KEPT } }));
  }
  return forMethod(request, json(502, { error: 'OneMap turned the token away' }, NOT_KEPT));
}
