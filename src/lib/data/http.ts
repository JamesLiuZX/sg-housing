/**
 * One way to ask an outside service for JSON. It never throws: every way a
 * request can go wrong (offline, blocked in the single-file preview, slow,
 * rate-limited, broken) comes back as a typed `Unavailable` or `Aborted`, so
 * the interface can say the right thing and nothing ends up as an unhandled
 * rejection.
 *
 * On a site with its own functions (Vercel: vercel.json's build sets
 * VITE_SITE_API), a request the gateway's table takes (gateway.ts) goes to
 * the site's /api/gov first, which keeps answers at the site's CDN so one
 * person's lookup serves the next, and adds an API key when the site has one.
 * Whenever the gateway is not there or cannot answer (local development, the
 * preview, a failed function, the gateway itself rate-limited), the same
 * request goes straight to the service, as it always has.
 */

import { DOWNLOAD_PREFIX, pollDownloadUrl, routeDataset, routeUpstream } from './gateway';
import type { Aborted, Service, Unavailable, UnavailableReason } from './types';

export type JsonOutcome =
  | { ok: true; status: number; body: unknown }
  | { ok: false; status: number | null; result: Unavailable | Aborted };

export interface Limiter {
  /** Resolves true when a request may start now, false if `signal` fired while waiting. */
  wait(signal?: AbortSignal): Promise<boolean>;
}

export interface GetJsonOptions {
  service: Service;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  /** Per attempt, including reading the body. */
  timeoutMs?: number;
  /** Extra attempts after a 429 or a 502/503/504. */
  retries?: number;
  limiter?: Limiter;
  /** Same-origin files (the block index) may use cookies and send a referrer like any page asset. */
  sameOrigin?: boolean;
}

const ABORTED: Aborted = { status: 'aborted' };

export function unavailable(service: Service, reason: UnavailableReason, detail?: string, retryAfterMs?: number): Unavailable {
  const u: Unavailable = { status: 'unavailable', service, reason };
  if (detail) u.detail = detail;
  if (retryAfterMs !== undefined) u.retryAfterMs = retryAfterMs;
  return u;
}

/** Waits `ms`, or less if `signal` fires. Resolves false when cut short. */
export function sleep(ms: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise((done) => {
    if (signal?.aborted) return done(false);
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      done(true);
    }, ms);
    const stop = (): void => {
      clearTimeout(timer);
      done(false);
    };
    signal?.addEventListener('abort', stop, { once: true });
  });
}

/** Retry-After is either seconds or an HTTP date. */
export function retryAfterMs(header: string | null, now = Date.now()): number | null {
  if (!header) return null;
  const s = Number(header);
  if (Number.isFinite(s) && s >= 0) return s * 1000;
  const t = Date.parse(header);
  return Number.isFinite(t) ? Math.max(0, t - now) : null;
}

/**
 * Keeps request starts under `max` per `windowMs`, queueing the rest. data.gov.sg
 * allows four datastore searches per ten seconds without a key; staying under
 * that is kinder than collecting 429s and retrying.
 */
export function createLimiter(max: number, windowMs: number): Limiter {
  const starts: number[] = [];
  let queue: Promise<unknown> = Promise.resolve();
  return {
    wait(signal) {
      const turn = queue.then(async () => {
        for (;;) {
          if (signal?.aborted) return false;
          const now = Date.now();
          while (starts.length && now - starts[0] >= windowMs) starts.shift();
          if (starts.length < max) {
            starts.push(now);
            return true;
          }
          if (!(await sleep(windowMs - (now - starts[0]) + 25, signal))) return false;
        }
      });
      queue = turn;
      return turn;
    }
  };
}

/** Polite waits after a 429 when the service does not say how long: data.gov.sg's window is ten seconds. */
const BACKOFF_MS = [3000, 7000];
/** Longer than this and we stop and tell the person rather than keep them waiting. */
const MAX_WAIT_MS = 15000;

const fail = (result: Unavailable | Aborted, status: number | null = null): JsonOutcome => ({ ok: false, status, result });

type Sent = { kind: 'answer'; res: Response; text: string } | { kind: 'aborted' } | { kind: 'timeout' } | { kind: 'network'; message: string };

/** One request, read to the end within `timeoutMs`. */
async function send(url: string, init: RequestInit, timeoutMs: number, signal?: AbortSignal): Promise<Sent> {
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctl.abort();
  }, timeoutMs);
  const forward = (): void => ctl.abort();
  signal?.addEventListener('abort', forward, { once: true });
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal });
    return { kind: 'answer', res, text: await res.text() };
  } catch (err) {
    if (signal?.aborted) return { kind: 'aborted' };
    if (timedOut) return { kind: 'timeout' };
    return { kind: 'network', message: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forward);
  }
}

/** An answer that is not to be retried, as a JSON outcome. */
function outcome(res: Response, text: string, service: Service): JsonOutcome {
  if (res.status === 401 || res.status === 403) return fail(unavailable(service, 'auth', `HTTP ${res.status}`), res.status);
  if (!res.ok) return fail(unavailable(service, 'server', `HTTP ${res.status}`), res.status);
  try {
    return { ok: true, status: res.status, body: JSON.parse(text) as unknown };
  } catch {
    return fail(unavailable(service, 'bad-response', 'not JSON'), res.status);
  }
}

/** The service itself, paced by the limiter and retried politely. */
async function direct(url: string, options: GetJsonOptions): Promise<JsonOutcome> {
  const { service, signal, timeoutMs = 12000, retries = 2 } = options;
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) return fail(ABORTED);
    if (options.limiter && !(await options.limiter.wait(signal))) return fail(ABORTED);

    const sent = await send(
      url,
      {
        headers: { accept: 'application/json', ...options.headers },
        // Nothing about the person or the page they are on goes to a third party.
        ...(options.sameOrigin ? {} : { credentials: 'omit' as const, referrerPolicy: 'no-referrer' as const })
      },
      timeoutMs,
      signal
    );
    if (sent.kind === 'aborted') return fail(ABORTED);
    if (sent.kind === 'timeout') return fail(unavailable(service, 'timeout', `no answer in ${timeoutMs} ms`));
    if (sent.kind === 'network') return fail(unavailable(service, 'network', sent.message));
    const { res, text } = sent;

    if (res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504) {
      const asked = retryAfterMs(res.headers.get('retry-after'));
      const wait = asked ?? (res.status === 429 ? (BACKOFF_MS[attempt] ?? BACKOFF_MS[BACKOFF_MS.length - 1]) : 1000) + Math.random() * 500;
      if (attempt < retries && wait <= MAX_WAIT_MS) {
        if (!(await sleep(wait, signal))) return fail(ABORTED);
        continue;
      }
      return res.status === 429
        ? fail(unavailable(service, 'rate-limited', 'too many requests', asked ?? undefined), 429)
        : fail(unavailable(service, 'server', `HTTP ${res.status}`), res.status);
    }
    return outcome(res, text, service);
  }
}

// ── The site's gateway ──────────────────────────────────────────────────────

/** The site's own functions, e.g. "/api"; null where there are none and every request goes straight to the service. */
let siteApi: string | null = cleanBase((import.meta.env?.VITE_SITE_API as string | undefined) ?? null);
/** Set once the gateway's address answers with something that is not the gateway: for the rest of the visit, go direct. */
let gatewayGone = false;
/** The gateway answers within this or the request goes direct: a slow function should not double the wait. */
const GATEWAY_TIMEOUT_MS = 8000;

function cleanBase(base: string | null): string | null {
  return base?.trim().replace(/\/+$/, '') || null;
}

/** Where the site's own functions are: "/api" on Vercel, null elsewhere. For tests, or a host that serves them elsewhere. */
export function configureSite(options: { api?: string | null }): void {
  siteApi = cleanBase(options.api ?? null);
  gatewayGone = false;
}

/** The site's own functions' address, e.g. "/api", or null when the site has none. */
export function siteApiBase(): string | null {
  return siteApi;
}

/**
 * The gateway's answer, or null to ask the service directly instead. Its
 * answer is used when it is the service's own (`x-blk-gateway: ok`), or an
 * error the service would give the browser just the same (a 400 or 404 to
 * the same question). Anything else goes direct: the gateway not reachable
 * or not the site's function at all, refusing, unable to reach the service,
 * rate-limited (the person's own connection has its own allowance), or
 * turned away with the site's key. Not paced by the limiter: data.gov.sg's
 * limit is per connection, and the gateway's answers mostly come from the CDN.
 */
async function viaGateway(query: string, options: GetJsonOptions): Promise<JsonOutcome | null> {
  const sent = await send(`${siteApi}/gov?${query}`, { headers: { accept: 'application/json' } }, Math.min(options.timeoutMs ?? 12000, GATEWAY_TIMEOUT_MS), options.signal);
  if (sent.kind === 'aborted') return fail(ABORTED);
  if (sent.kind !== 'answer') return null;
  const { res, text } = sent;
  const from = res.headers.get('x-blk-gateway');
  if (!from) {
    gatewayGone = true;
    return null;
  }
  if (from === 'ok' || (from === 'upstream' && (res.status === 400 || res.status === 404))) return outcome(res, text, options.service);
  return null;
}

export async function getJson(url: string, options: GetJsonOptions): Promise<JsonOutcome> {
  const routed = siteApi && !gatewayGone && !options.sameOrigin ? routeUpstream(url) : null;
  if (routed) {
    if (options.signal?.aborted) return fail(ABORTED);
    const via = await viaGateway(routed.query, options);
    if (via) return via;
  }
  return direct(url, options);
}

/**
 * A whole data.gov.sg dataset file (its id in gateway.ts's DATASETS), parsed:
 * through the site's gateway when there is one, else data.gov.sg's
 * poll-download link and then the file. data.gov.sg serves the files without
 * CORS headers, so in a browser only the gateway path can succeed; elsewhere
 * the direct path does.
 */
export async function getDataset(dataset: string, options: GetJsonOptions): Promise<JsonOutcome> {
  const routed = siteApi && !gatewayGone ? routeDataset(dataset) : null;
  if (routed) {
    if (options.signal?.aborted) return fail(ABORTED);
    const via = await viaGateway(routed.query, options);
    if (via) return via;
  }
  const poll = await direct(pollDownloadUrl(dataset), options);
  if (!poll.ok) return poll;
  const link = (poll.body as { data?: { url?: unknown } } | null)?.data?.url;
  if (typeof link !== 'string' || !link.startsWith(DOWNLOAD_PREFIX)) return fail(unavailable(options.service, 'bad-response', 'no download link'), poll.status);
  return direct(link, { ...options, limiter: undefined, retries: 0 });
}

/**
 * Resolves with `promise`, or with null as soon as `signal` fires. For sharing
 * one in-flight request between callers who may each give up on their own.
 */
export function untilAborted<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T | null> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.resolve(null);
  return new Promise((done) => {
    const stop = (): void => done(null);
    signal.addEventListener('abort', stop, { once: true });
    promise.then(
      (v) => {
        signal.removeEventListener('abort', stop);
        done(v);
      },
      () => {
        signal.removeEventListener('abort', stop);
        done(null);
      }
    );
  });
}
