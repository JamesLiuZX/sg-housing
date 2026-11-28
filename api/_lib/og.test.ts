import { beforeEach, describe, expect, it } from 'vitest';
import { locateBlock } from '../../src/lib/data/blocks';
import type { Footprint } from '../../src/lib/data/types';
import { readPublic, resetAssets, sectorOf } from './assets';
import { CARD_H, CARD_W, PLAN, cardElement, footprintPath, nameSize, planOf, planScale, type CardInput, type El } from './card';
import { cardPng, handleOg } from './og';

const SITE = 'https://blk-sg.vercel.app';

async function input(postal: string, over: Partial<CardInput> = {}): Promise<CardInput> {
  const sector = await sectorOf(postal.slice(0, 2), null);
  const block = locateBlock(sector!, postal, 200)!;
  return { name: 'Blk 19 Ghim Moh Rd', storey: 13, type: '3-room', facing: 'SSE · 167°', block, side: 167, face: null, along: null, ...over };
}

/** Width and height from a PNG's header. */
function pngSize(png: Uint8Array): [number, number] {
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return [v.getUint32(16), v.getUint32(20)];
}

beforeEach(() => resetAssets());

describe('the card’s drawing', () => {
  const square: Footprint = {
    parts: [{ outer: [[-10, -10], [10, -10], [10, 10], [-10, 10]], holes: [] }],
    area: 400,
    bounds: { minX: -10, minY: -10, maxX: 10, maxY: 10 }
  };

  it('draws north up, the block’s centroid in the middle', () => {
    // North (+y) is up the page (smaller y in the picture), east (+x) is right.
    expect(footprintPath(square, 2, 100)).toBe('M30 70L70 70L70 30L30 30Z');
  });

  it('draws the block large enough to read and leaves room round it', () => {
    expect(planScale(square)).toBe(8);
    const slab: Footprint = { ...square, bounds: { minX: -65, minY: -21, maxX: 66, maxY: 24 } };
    expect(planScale(slab) * 131).toBeCloseTo(PLAN * 0.55, 5);
  });

  it('marks the side the living room is on only when the link names one, with a scale bar in round metres', async () => {
    const marked = planOf(await input('270019'));
    expect(marked.svg).toContain('stroke="#e07b39"');
    expect(marked.svg).toContain('<circle');
    expect([10, 20, 25, 50, 100]).toContain(marked.bar.metres);
    expect(marked.bar.px).toBeCloseTo(marked.bar.metres * marked.scale, 5);
    const plain = planOf(await input('270019', { side: null }));
    expect(plain.svg).not.toContain('#e07b39');
    // The drawing holds numbers and our own colours only: nothing from a link can reach it.
    expect(marked.svg.replace(/<[^>]+>/g, '')).toBe('');
    expect(marked.svg).toMatch(/^<svg [^]*<\/svg>$/);
  });

  it('sizes the block’s name to fit the column', () => {
    expect(nameSize('Blk 19 Ghim Moh Rd')).toBe(96);
    expect(nameSize('Blk 9 Bt Batok St 11')).toBe(96);
    expect(nameSize('Blk 440A Clementi Ave 3')).toBe(84);
    expect(nameSize('Blk 172A Edgefield Plains, Singapore 821172')).toBe(68);
  });

  it('is built the way Satori needs: several children only under display flex, a lone child bare', async () => {
    const walk = (e: El | string): void => {
      if (typeof e === 'string') return;
      const kids = e.props.children;
      if (Array.isArray(kids)) {
        expect(kids.length).toBeGreaterThan(1);
        expect(e.props.style?.display, JSON.stringify(e.props.style)).toBe('flex');
        kids.forEach(walk);
      } else if (kids !== undefined) walk(kids as El | string);
    };
    walk(cardElement(await input('270019')));
  });
});

describe('/api/og', () => {
  it('draws a 1200 x 630 PNG for a flat', async () => {
    const png = await cardPng('?postal=270019&storey=13&type=3&side=167', null);
    expect(png).not.toBeNull();
    expect([...png!.slice(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(pngSize(png!)).toEqual([CARD_W, CARD_H]);
  }, 30000);

  it('answers with the picture, kept until the next deployment', async () => {
    const res = await handleOg(new Request(`${SITE}/api/og?postal=121440&storey=25&type=4&side=295`));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('cache-control')).toBe('public, max-age=86400');
    expect(res.headers.get('cdn-cache-control')).toMatch(/^public, max-age=604800\b/);
    expect(pngSize(new Uint8Array(await res.arrayBuffer()))).toEqual([CARD_W, CARD_H]);
  }, 30000);

  it('sends anything it cannot draw to the standing picture', async () => {
    for (const q of ['', '?postal=999999', '?postal=%3Cscript%3E', '?demo=1']) {
      const res = await handleOg(new Request(`${SITE}/api/og${q}`));
      expect(res.status, q).toBe(302);
      expect(res.headers.get('location')).toBe('/preview.jpg');
      expect(res.headers.get('cdn-cache-control')).toBe('no-store');
    }
    expect((await handleOg(new Request(`${SITE}/api/og?postal=270019`, { method: 'DELETE' }))).status).toBe(405);
  });
});

describe('the site’s data files, for the functions', () => {
  it('reads them beside the function, and from the deployment when they are not there', async () => {
    expect(await readPublic('blocks/addresses.json', null)).toMatchObject({ v: 1 });
    let asked = '';
    const fetch = (async (url: string) => {
      asked = url;
      return new Response(JSON.stringify({ v: 1, sector: '00' }), { headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof globalThis.fetch;
    // Sector 00 has no HDB blocks, so no file beside the function: the deployment is asked.
    expect(await readPublic('blocks/00.json', SITE, { fetch })).toEqual({ v: 1, sector: '00' });
    expect(asked).toBe(`${SITE}/blocks/00.json`);
    expect(await readPublic('blocks/00.json', null)).toBeNull();
  });

  it('reads nothing but those files', async () => {
    for (const path of ['../package.json', 'blocks/../../package.json', 'blocks/manifest.json', '/etc/passwd', 'blocks/27.json?x=1']) expect(await readPublic(path, SITE), path).toBeNull();
  });
});
