/**
 * Routing Middleware's one job (middleware.js runs it before Vercel's cache
 * and before the static files): send a request for the app's page that
 * names a block (`/?postal=...`) to /api/page, which writes the page's
 * link-preview tags for that flat. Everything else is left alone.
 *
 * The request is rewritten, not redirected, so the address bar keeps the
 * whole link; /api/page is asked only the part a preview shows, written as
 * the app writes links, so every link to the same view shares one copy at
 * the CDN.
 */

import { askedOf, pageQuery } from './preview';

/** The paths that serve the app's page. */
const PAGE_PATHS = new Set(['/', '/index.html']);

/** Where to send `request` instead, or null to let it through untouched. */
export function previewTarget(request: Request): URL | null {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const url = new URL(request.url);
  if (!PAGE_PATHS.has(url.pathname)) return null;
  const asked = askedOf(url.search);
  if (!asked) return null;
  return new URL(`/api/page?${pageQuery(asked)}`, url);
}
