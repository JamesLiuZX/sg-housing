/**
 * What the site's functions share: the environment they read, the outside
 * calls they may make (a `fetch` that tests replace), and how an answer is
 * marked for caching.
 *
 * Each function is a plain module with a `(request, env, deps) => Response`
 * core under api/_lib/, tested by vitest with a stubbed fetch. The files
 * Vercel runs (api/*.js, middleware.js) are one-line shims over the bundle
 * that scripts/build-server.mjs makes of these cores; see that script for why.
 */

/** The deployment's environment variables (process.env on Vercel). Only the names each function documents are read. */
export type Env = Readonly<Record<string, string | undefined>>;

export interface Deps {
  /** Defaults to the global fetch. */
  fetch?: typeof fetch;
  /** Milliseconds since 1970; defaults to Date.now. */
  now?: () => number;
}

/**
 * Cache headers for a good answer kept `browser` seconds by browsers and
 * `cdn` seconds by the site's CDN, which may then serve it a while longer
 * (half as long again) while it fetches a fresh one. 0 means never kept.
 * The CDN reads CDN-Cache-Control and ignores Cache-Control; browsers do the
 * opposite. Cache keys are per deployment and include the query string.
 */
export function cacheHeaders(browser: number, cdn: number): Record<string, string> {
  return {
    'cache-control': browser > 0 ? `public, max-age=${Math.round(browser)}` : 'no-store',
    'cdn-cache-control': cdn > 0 ? `public, max-age=${Math.round(cdn)}, stale-while-revalidate=${Math.round(cdn / 2)}` : 'no-store'
  };
}

/** Headers for an answer nobody keeps: errors, refusals, anything personal. */
export const NOT_KEPT: Readonly<Record<string, string>> = Object.freeze(cacheHeaders(0, 0));

/** A JSON answer. */
export function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });
}

/** The same answer for HEAD, without its body. */
export function forMethod(request: Request, res: Response): Response {
  return request.method === 'HEAD' ? new Response(null, { status: res.status, headers: res.headers }) : res;
}

/** Answers 405 to anything but GET and HEAD, or null to go on. These functions only read. */
export function onlyRead(request: Request, headers: Record<string, string> = {}): Response | null {
  if (request.method === 'GET' || request.method === 'HEAD') return null;
  return json(405, { error: 'only GET and HEAD' }, { ...NOT_KEPT, allow: 'GET, HEAD', ...headers });
}

/**
 * A response body as text, or null when it is longer than `max` bytes (by
 * its Content-Length, then by what arrived). Nothing upstream is hostile,
 * but a function's memory is small and an answer that large is not one Blk
 * asked for.
 */
export async function readCapped(res: Response, max: number): Promise<string | null> {
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) {
    await res.body?.cancel().catch(() => {});
    return null;
  }
  const buf = await res.arrayBuffer();
  return buf.byteLength > max ? null : new TextDecoder().decode(buf);
}

/** Text that parses as JSON, else null. */
export function parsed(text: string): { value: unknown } | null {
  try {
    return { value: JSON.parse(text) as unknown };
  } catch {
    return null;
  }
}
