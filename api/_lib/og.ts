/**
 * /api/og: the picture in a flat's link preview, drawn here from the block's
 * footprint (card.ts) with @vercel/og: 1200 x 630 PNG. No browser, no
 * screenshot, no photograph.
 *
 * Asked with the card part of a flat's link (preview.ts, cardQuery), read
 * the way the app reads links. A block that is not in the address list or
 * the block index, or a drawing that fails, is sent to the site's standing
 * picture, /preview.jpg, instead.
 *
 * The three typefaces are bundled beside this file in api/_lib/fonts as WOFF
 * (Satori reads TTF, OTF and WOFF, not WOFF2), with their SIL Open Font
 * Licences.
 */

import { ImageResponse } from '@vercel/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { locateBlock } from '../../src/lib/data/blocks';
import { facingWords, typeWords } from '../../src/lib/ui/place';
import { addressBook, sectorOf } from './assets';
import { CARD_H, CARD_W, cardElement, type CardInput } from './card';
import { askedOf, blockName } from './preview';
import { NOT_KEPT, cacheHeaders, forMethod, onlyRead, type Deps, type Env } from './respond';

/** Neighbours drawn round the block: as far as the plan's corners reach for the largest blocks. */
const NEAR_M = 200;

type Weight = 400 | 500 | 700;
const FONT_FILES: { file: string; name: string; weight: Weight }[] = [
  { file: 'barlow-condensed-latin-700-normal.woff', name: 'Barlow Condensed', weight: 700 },
  { file: 'instrument-sans-latin-500-normal.woff', name: 'Instrument Sans', weight: 500 },
  { file: 'dm-mono-latin-400-normal.woff', name: 'DM Mono', weight: 400 }
];

interface Font {
  name: string;
  data: ArrayBuffer;
  weight: Weight;
  style: 'normal';
}

let fonts: Promise<Font[]> | null = null;

/** The card's typefaces, read once per warm instance. Empty when they cannot be read: the card is then set in @vercel/og's own face. */
function loadFonts(): Promise<Font[]> {
  fonts ??= Promise.all(
    FONT_FILES.map(async (f) => {
      const buf = await readFile(join(process.cwd(), 'api', '_lib', 'fonts', f.file));
      return { name: f.name, data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, weight: f.weight, style: 'normal' as const };
    })
  ).catch(() => {
    fonts = null;
    return [];
  });
  return fonts;
}

/** The card for a link, as PNG bytes, or null when there is no block to draw. */
export async function cardPng(search: string, origin: string | null, deps: Deps = {}): Promise<Uint8Array | null> {
  const asked = askedOf(search);
  if (!asked) return null;
  const [book, sector] = await Promise.all([addressBook(origin, deps), sectorOf(asked.postal.slice(0, 2), origin, deps)]);
  const address = book?.byPostal.get(asked.postal);
  const block = sector ? locateBlock(sector, asked.postal, NEAR_M) : null;
  if (!address || !block) return null;
  const facing = asked.side !== null ? facingWords(asked.side) : null;
  const input: CardInput = {
    name: blockName(address),
    storey: asked.storey,
    type: asked.type ? typeWords(asked.type) : null,
    facing: facing ? `${facing.point} · ${facing.deg}°` : null,
    block,
    side: asked.side,
    face: asked.face,
    along: asked.along
  };
  const image = new ImageResponse(cardElement(input) as unknown as ConstructorParameters<typeof ImageResponse>[0], {
    width: CARD_W,
    height: CARD_H,
    fonts: await loadFonts()
  });
  return new Uint8Array(await image.arrayBuffer());
}

export async function handleOg(request: Request, _env: Env = {}, deps: Deps = {}): Promise<Response> {
  const wrong = onlyRead(request);
  if (wrong) return wrong;
  const url = new URL(request.url);
  const origin = /^[a-z0-9.-]+(:\d{1,5})?$/i.test(url.host) ? url.origin : null;
  let png: Uint8Array | null = null;
  try {
    png = await cardPng(url.search, origin, deps);
  } catch {
    png = null;
  }
  if (!png) return new Response(null, { status: 302, headers: { location: '/preview.jpg', ...NOT_KEPT } });
  // The same link draws the same card until the next deployment.
  const res = new Response(png as BodyInit, { status: 200, headers: { 'content-type': 'image/png', ...cacheHeaders(86400, 7 * 86400) } });
  return forMethod(request, res);
}
