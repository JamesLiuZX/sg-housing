import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { packQuery } from '../../src/lib/ui/params';
import { escapeHtml, handlePage, metaContent, withTags } from './page';
import { previewTarget } from './route';

/** The page as written; the built one differs only in its script and style addresses. */
const TEMPLATE = readFileSync(join(process.cwd(), 'index.html'), 'utf8').replace('content="/preview.jpg"', 'content="./preview.jpg"');
const SITE = 'https://blk-sg.vercel.app';
const MANAGED = [
  'description',
  'og:title',
  'og:description',
  'og:image',
  'og:image:type',
  'og:image:width',
  'og:image:height',
  'og:image:alt',
  'twitter:title',
  'twitter:description',
  'twitter:image',
  'twitter:image:alt'
];

/** The page as a link opens it: through the middleware's rewrite when it names a flat, as Vercel routes it. */
async function open(path: string): Promise<{ res: Response; html: string }> {
  const req = new Request(`${SITE}${path}`);
  const to = previewTarget(req);
  const res = await handlePage(new Request(to ?? `${SITE}/api/page${new URL(req.url).search}`), {}, { html: TEMPLATE });
  return { res, html: await res.text() };
}

/** The page with the tags a preview writes taken out: what must never change. */
function untouched(html: string): string {
  return html
    .replace(/<title>[^<]*<\/title>/, '')
    .replace(/<meta\b[^>]*>/g, (tag) => (MANAGED.some((k) => tag.includes(`"${k}"`)) ? '' : tag))
    .replace(/\s+/g, ' ');
}

describe('/api/page: a flat’s link preview', () => {
  it('writes the flat into the title, description, og and twitter tags', async () => {
    const { res, html } = await open('/?postal=270019&storey=13&type=3&side=167&lens=sun&m=990');
    expect(res.status).toBe(200);
    expect(html).toContain('<title>Blk 19 Ghim Moh Rd · storey 13 · 3-room</title>');
    expect(metaContent(html, 'og:title')).toBe('Blk 19 Ghim Moh Rd · storey 13 · 3-room');
    expect(metaContent(html, 'twitter:title')).toBe('Blk 19 Ghim Moh Rd · storey 13 · 3-room');
    expect(metaContent(html, 'description')).toMatch(/^A true-to-scale model of a typical 3-room layout for this block/);
    expect(metaContent(html, 'og:description')).toBe(metaContent(html, 'description'));
    const image = `${SITE}/api/og?postal=270019&amp;storey=13&amp;side=167&amp;type=3`;
    expect(metaContent(html, 'og:image')).toBe(image);
    expect(metaContent(html, 'twitter:image')).toBe(image);
    expect(metaContent(html, 'og:image:type')).toBe('image/png');
    expect([metaContent(html, 'og:image:width'), metaContent(html, 'og:image:height')]).toEqual(['1200', '630']);
    // The rest of the page, scripts included, is the page as built.
    expect(untouched(html)).toBe(untouched(TEMPLATE));
  });

  it('is kept a day at the CDN and never by browsers', async () => {
    const { res } = await open('/?postal=270019&storey=13');
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
    expect(res.headers.get('cdn-cache-control')).toMatch(/^public, max-age=86400\b/);
  });

  it('gives a link to no HDB block the page’s own tags, with the picture’s address in full', async () => {
    for (const path of ['/?postal=999999&storey=3', '/?postal=018989']) {
      const { html } = await open(path);
      expect(html).toContain('<title>Blk · A showflat for every flat</title>');
      expect(metaContent(html, 'og:image')).toBe(`${SITE}/preview.jpg`);
      expect(metaContent(html, 'twitter:image')).toBe(`${SITE}/preview.jpg`);
      expect(metaContent(html, 'og:title')).toBe('Blk · A showflat for every flat');
    }
    // And so does the function asked directly with nothing at all.
    const res = await handlePage(new Request(`${SITE}/api/page`), {}, { html: TEMPLATE });
    expect(metaContent(await res.text(), 'og:image')).toBe(`${SITE}/preview.jpg`);
  });

  it('only reads', async () => {
    const post = await handlePage(new Request(`${SITE}/api/page?postal=270019`, { method: 'POST' }), {}, { html: TEMPLATE });
    expect(post.status).toBe(405);
    const head = await handlePage(new Request(`${SITE}/api/page?postal=270019`, { method: 'HEAD' }), {}, { html: TEMPLATE });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
  });
});

describe('/api/page against hostile links', () => {
  const PAYLOADS = [
    '"><script>alert(1)</script>',
    "'><img src=x onerror=alert(1)>",
    '</title><script>alert(1)</script>',
    '" onload="alert(1)',
    'javascript:alert(1)',
    '%22%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E',
    '&quot;&gt;&lt;script&gt;',
    '13<script>',
    '  <\u0000>',
    'x'.repeat(5000)
  ];
  // Every name the app reads from a link (src/lib/ui/params.ts), and some it does not.
  const NAMES = ['postal', 'storey', 'side', 'at', 'face', 'type', 'layout', 'mirror', 'lens', 'm', 'month', 'bare', 'wall', 'removed', 'walk', 'facing', 'skip', 'demo', 'title', 'og:title', 'description'];
  const clean = untouched(TEMPLATE);

  function assertInert(html: string, payload: string, where: string): void {
    // Nothing outside the preview's own tags changes...
    expect(untouched(html), where).toBe(clean);
    // ...the only script is the page's own...
    expect(html.match(/<script\b/gi)?.length ?? 0, where).toBe(TEMPLATE.match(/<script\b/gi)?.length ?? 0);
    // ...and every value written is plain words, figures and our own address.
    for (const key of MANAGED) {
      const v = metaContent(html, key);
      if (v !== null) expect(v, `${where} ${key}`).toMatch(/^[A-Za-z0-9 ·°.,:;()/?=&#'’–-]*$/);
    }
    const title = html.match(/<title>([^<]*)<\/title>/)![1];
    expect(title, where).toMatch(/^[A-Za-z0-9 ·°.,()'’-]*$/);
    if (payload.length > 3) expect(html.includes(payload), where).toBe(false);
  }

  it('puts nothing from the link into the page but what the app’s own reader makes of it', async () => {
    let checked = 0;
    for (const name of NAMES) {
      for (const payload of PAYLOADS) {
        const q = new URLSearchParams(name === 'postal' ? { postal: payload } : { postal: '270019', storey: '13', type: '3', [name]: payload });
        for (const path of [`/?${q}`, `/?${q.toString().replace(/%3C/g, '<').replace(/%3E/g, '>').replace(/%22/g, '"')}`]) {
          const { html } = await open(path);
          assertInert(html, payload, `${name}=${payload.slice(0, 40)}`);
          checked++;
        }
      }
    }
    expect(checked).toBe(NAMES.length * PAYLOADS.length * 2);
  });

  it('reads a hostile Telegram start parameter as nothing', async () => {
    for (const payload of PAYLOADS) {
      const packed = packQuery(`postal=270019&type=${payload}`);
      if (!packed) continue;
      const { html } = await open(`/?tgWebAppStartParam=${packed}`);
      assertInert(html, payload, `tgWebAppStartParam ${payload.slice(0, 30)}`);
    }
  });

  it('escapes whatever it writes, in case words ever carry a quote or a bracket', () => {
    expect(escapeHtml(`<a href="x">it's & more</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;it&#39;s &amp; more&lt;/a&gt;');
    const html = withTags(TEMPLATE, { 'og:title': '"><script>alert(1)</script>' }, '</title><script>');
    expect(html).not.toContain('<script>alert');
    expect(metaContent(html, 'og:title')).toBe('&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('<title>&lt;/title&gt;&lt;script&gt;</title>');
  });

  it('adds a tag the page lacks rather than dropping it', () => {
    const html = withTags('<html><head><title>x</title></head></html>', { 'og:image:alt': 'A plan' });
    expect(metaContent(html, 'og:image:alt')).toBe('A plan');
  });
});
