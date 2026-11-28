/**
 * The page for a link to a flat: the app's own index.html with its title,
 * description and link-preview tags written for that flat, so a link pasted
 * into WhatsApp, Telegram or iMessage shows "Blk 19 Ghim Moh Rd · storey 13 ·
 * 3-room", one true sentence, and a card drawn from the block's footprint
 * (/api/og). The app itself is unchanged: the same scripts load and read the
 * whole link from the address bar.
 *
 * Routing Middleware (middleware.js, core in route.ts) sends here only a
 * request for the page with a readable postal code, already reduced to what
 * a preview shows; it is read again here, the same way, since a request can
 * come straight to this address. A link to no HDB block gets the page as it
 * is. Answers are kept at the site's CDN by that reduced address, for this
 * deployment.
 */

import { addressBook } from './assets';
import { CARD_H, CARD_W } from './card';
import { askedOf, cardQuery, previewWords } from './preview';
import { cacheHeaders, forMethod, onlyRead, type Deps, type Env } from './respond';

export interface PageDeps extends Deps {
  /** The built index.html. scripts/build-server.mjs puts dist/index.html into the bundle. */
  html: string;
}

/** Everything that goes into an attribute or the title, made inert. */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const META = /<meta\b[^>]*>/gi;
const ATTR = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*"([^"]*)"/g;

/** The meta tag's own name: its `property` or `name`. */
function metaKey(tag: string): string | null {
  for (const [, attr, value] of tag.matchAll(ATTR)) if (attr.toLowerCase() === 'property' || attr.toLowerCase() === 'name') return value;
  return null;
}

/**
 * `html` with each named meta tag's content set (or the tag added before
 * </head> when the page has none), and its <title> set when `title` is
 * given. Values are escaped here; nothing else in the page is touched.
 */
export function withTags(html: string, tags: Record<string, string>, title?: string): string {
  const left = new Map(Object.entries(tags));
  let out = html.replace(META, (tag) => {
    const key = metaKey(tag);
    if (key === null || !left.has(key)) return tag;
    const value = left.get(key)!;
    left.delete(key);
    const attr = key.startsWith('og:') ? 'property' : 'name';
    return `<meta ${attr}="${escapeHtml(key)}" content="${escapeHtml(value)}" />`;
  });
  if (left.size) {
    const added = [...left].map(([key, value]) => `<meta ${key.startsWith('og:') ? 'property' : 'name'}="${escapeHtml(key)}" content="${escapeHtml(value)}" />`).join('\n    ');
    out = out.replace(/<\/head>/i, `  ${added}\n  </head>`);
  }
  if (title !== undefined) out = out.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(title)}</title>`);
  return out;
}

/** The value of a meta tag in `html`, or null. */
export function metaContent(html: string, key: string): string | null {
  for (const [tag] of html.matchAll(META)) {
    if (metaKey(tag) !== key) continue;
    for (const [, attr, value] of tag.matchAll(ATTR)) if (attr.toLowerCase() === 'content') return value;
  }
  return null;
}

/** The page's own preview picture with the site's address in front, as chat apps want it. */
function absoluteDefaults(html: string, origin: string | null): string {
  if (!origin) return html;
  const tags: Record<string, string> = {};
  for (const key of ['og:image', 'twitter:image']) {
    const v = metaContent(html, key);
    if (v && !/^https?:\/\//i.test(v)) tags[key] = new URL(v.replace(/&amp;/g, '&'), `${origin}/`).href;
  }
  return Object.keys(tags).length ? withTags(html, tags) : html;
}

/** The request's own origin when it is a plain host, which is what the card's address is built on. */
function originOf(url: URL): string | null {
  return /^https?:$/.test(url.protocol) && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(url.host) ? url.origin : null;
}

/** A day at the CDN for a flat's page (it changes only with a new deployment), a few minutes when the address list could not be read. */
const KEPT = cacheHeaders(0, 86400);
const BRIEFLY = cacheHeaders(0, 300);

export async function handlePage(request: Request, _env: Env, deps: PageDeps): Promise<Response> {
  const wrong = onlyRead(request);
  if (wrong) return wrong;
  const url = new URL(request.url);
  const origin = originOf(url);
  let html = absoluteDefaults(deps.html, origin);
  let kept = KEPT;

  const asked = askedOf(url.search);
  if (asked) {
    const book = await addressBook(origin, deps);
    const address = book?.byPostal.get(asked.postal) ?? null;
    if (!book) kept = BRIEFLY;
    if (address) {
      const words = previewWords(asked, address);
      const image = origin ? `${origin}/api/og?${cardQuery(asked)}` : null;
      html = withTags(
        html,
        {
          description: words.description,
          'og:title': words.title,
          'og:description': words.description,
          'twitter:title': words.title,
          'twitter:description': words.description,
          ...(image
            ? {
                'og:image': image,
                'og:image:type': 'image/png',
                'og:image:width': String(CARD_W),
                'og:image:height': String(CARD_H),
                'og:image:alt': words.alt,
                'twitter:image': image,
                'twitter:image:alt': words.alt
              }
            : {})
        },
        words.title
      );
    }
  }
  // The page itself is never kept by browsers (its scripts change with each deployment); the CDN keeps it per deployment.
  const res = new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', ...kept, 'cache-control': 'public, max-age=0, must-revalidate' } });
  return forMethod(request, res);
}
