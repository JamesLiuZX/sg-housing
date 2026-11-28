/**
 * /api/gov: the site's gateway to the public data Blk reads.
 *
 * The browser can ask data.gov.sg itself, and does wherever this gateway is
 * missing. On a public site many people open at once, though, data.gov.sg's
 * allowance without a key (a few searches per ten seconds) runs out, and the
 * same block is looked up again and again. Here one person's lookup is kept
 * at the site's CDN for the next, for as long as the data allows, and an API
 * key is added when the deployment has one.
 *
 * It is not a proxy: it asks only the exact endpoints and datasets in the
 * table in src/lib/data/gateway.ts, with only the query parameters listed
 * there, each checked, and refuses everything else. The browser reads the
 * same table, so it only ever sends what this takes, spelt one way.
 *
 * Every answer says what it is in `x-blk-gateway`, which is how the browser
 * tells this function from anything else at the address:
 *   ok           the service's answer, passed through as it came
 *   upstream     the service answered with an error (status passed through)
 *   busy         the service is rate-limiting this gateway; ask it directly
 *   unreachable  the service did not answer in time, or not with JSON
 *   refused      not something Blk asks
 * Only `ok` answers are kept, each as long as its table row says.
 *
 * Environment: DATAGOV_API_KEY (optional), sent to data.gov.sg as x-api-key.
 */

import { DOWNLOAD_PREFIX, routeGateway, type Routed } from '../../src/lib/data/gateway';
import { NOT_KEPT, cacheHeaders, forMethod, json, onlyRead, parsed, readCapped, type Deps, type Env } from './respond';

/** The browser waits 8 s for this gateway; answer well within that, or say the service did not. */
const UPSTREAM_TIMEOUT_MS = 6500;
/** Larger than any answer Blk asks for (car park availability, the largest, is about 310 KB). */
const MAX_BYTES = 6 * 1024 * 1024;
/** data.gov.sg counts its allowance over ten seconds: after a 429, let it rest that long. */
const COOLDOWN_MS = 10_000;

type Fetched =
  | { kind: 'ok'; text: string; body: unknown }
  | { kind: 'upstream'; status: number; text: string | null; retryAfter: string | null }
  | { kind: 'unreachable'; status: 502 | 504; detail: string };

/** Per host: until when it asked to be left alone. Kept per warm instance, which is enough to stop a stampede. */
const resting = new Map<string, number>();
/** One upstream request per question at a time, however many people ask it at once. */
const inflight = new Map<string, Promise<Fetched>>();

/** For tests: forget the rests and requests in flight. */
export function resetGov(): void {
  resting.clear();
  inflight.clear();
}

const isDataGov = (u: URL): boolean => u.hostname === 'data.gov.sg' || u.hostname.endsWith('.data.gov.sg');

/** The query exactly as received, re-spelt the way gateway.ts spells a query, to compare with the canonical one. */
function received(query: URLSearchParams): string {
  return [...query].map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
}

async function ask(url: string, key: string | null, deps: Deps, signal: AbortSignal): Promise<Fetched> {
  const u = new URL(url);
  const headers: Record<string, string> = { accept: 'application/json' };
  // The key goes to data.gov.sg and nowhere else (not to the file bucket a dataset downloads from).
  if (key && isDataGov(u)) headers['x-api-key'] = key;
  const doFetch = deps.fetch ?? fetch;
  let res: Response;
  try {
    res = await doFetch(url, { headers, redirect: 'error', signal });
  } catch (err) {
    return signal.aborted ? { kind: 'unreachable', status: 504, detail: 'no answer in time' } : { kind: 'unreachable', status: 502, detail: err instanceof Error ? err.message : String(err) };
  }
  // A key data.gov.sg no longer takes should not stop the gateway: ask as everyone else does.
  if ((res.status === 401 || res.status === 403) && headers['x-api-key']) {
    await res.body?.cancel().catch(() => {});
    return ask(url, null, deps, signal);
  }
  let text: string | null;
  try {
    text = await readCapped(res, MAX_BYTES);
  } catch {
    return { kind: 'unreachable', status: signal.aborted ? 504 : 502, detail: 'answer cut short' };
  }
  if (!res.ok) return { kind: 'upstream', status: res.status, text, retryAfter: res.headers.get('retry-after') };
  if (text === null) return { kind: 'unreachable', status: 502, detail: 'answer too large' };
  const p = parsed(text);
  return p ? { kind: 'ok', text, body: p.value } : { kind: 'unreachable', status: 502, detail: 'not JSON' };
}

/** A whole dataset: data.gov.sg's poll-download answer names a file in its own bucket, which is then fetched. */
async function askDataset(route: Routed, key: string | null, deps: Deps, signal: AbortSignal): Promise<Fetched> {
  const poll = await ask(route.upstream, key, deps, signal);
  if (poll.kind !== 'ok') return poll;
  const link = (poll.body as { data?: { url?: unknown } } | null)?.data?.url;
  let file: URL | null = null;
  try {
    file = typeof link === 'string' ? new URL(link) : null;
  } catch {
    file = null;
  }
  // The link must be the bucket's own address, not merely start like it.
  if (!file || !file.href.startsWith(DOWNLOAD_PREFIX) || `${file.origin}${file.pathname}`.includes('..') || file.username || file.password) {
    return { kind: 'unreachable', status: 502, detail: 'no download link' };
  }
  return ask(file.href, null, deps, signal);
}

/** Whether a good answer may be kept: a datastore answer only when it says it succeeded. */
function keepable(route: Routed, body: unknown): boolean {
  if (route.ep !== 'datastore') return true;
  return (body as { success?: unknown } | null)?.success === true;
}

export async function handleGov(request: Request, env: Env = {}, deps: Deps = {}): Promise<Response> {
  const tag = (value: string) => ({ 'x-blk-gateway': value });
  const wrong = onlyRead(request, tag('refused'));
  if (wrong) return wrong;
  const url = new URL(request.url);
  const route = routeGateway(url.searchParams);
  if ('refused' in route) return forMethod(request, json(400, { error: route.refused }, { ...NOT_KEPT, ...tag('refused') }));

  // One question, one address: the same question spelt another way is sent to its usual spelling, which the CDN may already hold.
  if (received(url.searchParams) !== route.query) {
    return new Response(null, { status: 308, headers: { location: `${url.pathname}?${route.query}`, ...NOT_KEPT, ...tag('refused') } });
  }

  const now = deps.now ?? Date.now;
  const host = new URL(route.upstream).hostname;
  const restUntil = resting.get(host) ?? 0;
  if (restUntil > now()) {
    const wait = String(Math.ceil((restUntil - now()) / 1000));
    return forMethod(request, json(429, { error: 'the service is busy; ask it directly' }, { ...NOT_KEPT, 'retry-after': wait, ...tag('busy') }));
  }

  let pending = inflight.get(route.query);
  if (!pending) {
    const signal = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
    const key = env.DATAGOV_API_KEY?.trim() || null;
    pending = (route.ep === 'dataset' ? askDataset(route, key, deps, signal) : ask(route.upstream, key, deps, signal)).finally(() => inflight.delete(route.query));
    inflight.set(route.query, pending);
  }
  const got = await pending;

  if (got.kind === 'ok') {
    const kept = keepable(route, got.body) ? cacheHeaders(route.browser, route.cdn) : NOT_KEPT;
    return forMethod(request, new Response(got.text, { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', ...kept, ...tag('ok') } }));
  }
  if (got.kind === 'unreachable') return forMethod(request, json(got.status, { error: got.detail }, { ...NOT_KEPT, ...tag('unreachable') }));
  if (got.status === 429) {
    resting.set(host, now() + COOLDOWN_MS);
    return forMethod(request, json(429, { error: 'the service is busy; ask it directly' }, { ...NOT_KEPT, 'retry-after': got.retryAfter ?? '10', ...tag('busy') }));
  }
  if (got.status >= 500) return forMethod(request, json(502, { error: `the service answered ${got.status}` }, { ...NOT_KEPT, ...tag('unreachable') }));
  // A 4xx is the service's own answer to this question: passed through, JSON only, never kept.
  const body = got.text !== null && parsed(got.text) ? got.text : JSON.stringify({ error: `the service answered ${got.status}` });
  return forMethod(request, new Response(body, { status: got.status, headers: { 'content-type': 'application/json; charset=utf-8', ...NOT_KEPT, ...tag('upstream') } }));
}
