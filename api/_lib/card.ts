/**
 * The link-preview card for a flat, 1200 x 630: the paper ground, the BLK
 * mark, the block and street, the storey and flat type, and the block's real
 * footprint drawn as a plan, north up, among its neighbours, with the side
 * the living room is on marked in the sun's orange. A drawing from HDB's
 * survey, not a picture of anything; the standing line says so.
 *
 * Pure: plain element objects for @vercel/og (Satori), no React, no I/O.
 * The plan is one SVG, written here exactly, and placed as an image.
 */

import { facades } from '../../src/lib/data/facades';
import type { Block, Footprint, XY } from '../../src/lib/data/types';
import { sideOf } from '../../src/lib/ui/params';

/** The card's size, px, as og:image:width and height say. */
export const CARD_W = 1200;
export const CARD_H = 630;

/** The app's tokens (src/app.css), day theme: the card is always paper. */
export const PAPER = '#f1ede5';
export const INK = '#1e1f22';
const INK_2 = 'rgba(30, 31, 34, 0.68)';
const SUN = '#e07b39';
const SUN_INK = '#a84f14';

/** The plan's square on the card, px. */
export const PLAN = 500;

export interface CardInput {
  /** "Blk 19 Ghim Moh Rd". */
  name: string;
  storey: number | null;
  /** "3-room". */
  type: string | null;
  /** "SSE · 167°": the side the living room is on, when the link says. */
  facing: string | null;
  block: Block;
  /** Bearing of that side, and which one when two face alike (params.ts). */
  side: number | null;
  face: number | null;
  /** Where along that side the flat is, 0 to 1 from its left end seen from outside. */
  along: number | null;
}

// ── The plan ────────────────────────────────────────────────────────────────

export interface Plan {
  /** px per metre. */
  scale: number;
  /** The scale bar: metres and px. */
  bar: { metres: number; px: number };
  svg: string;
}

const r1 = (n: number): string => (Math.round(n * 10) / 10).toString();

/** A footprint as an SVG path in plan px: north up, the block's centroid at the middle. */
export function footprintPath(f: Footprint, scale: number, size = PLAN): string {
  const c = size / 2;
  const ring = (pts: XY[]) => `M${pts.map(([x, y]) => `${r1(c + x * scale)} ${r1(c - y * scale)}`).join('L')}Z`;
  return f.parts.map((p) => [p.outer, ...p.holes].map(ring).join('')).join('');
}

/** A round length for the scale bar near a fifth of the plan. */
function barMetres(scale: number): number {
  const want = (PLAN / 5) / scale;
  return [10, 20, 25, 50, 100, 200, 250, 500].reduce((best, m) => (Math.abs(m - want) < Math.abs(best - want) ? m : best), 50);
}

/**
 * How large to draw: the block's longer side at about 55% of the plan, so a
 * slab and a point block both read, with room around for the neighbours.
 */
export function planScale(f: Footprint): number {
  const span = Math.max(f.bounds.maxX - f.bounds.minX, f.bounds.maxY - f.bounds.minY, 10);
  return Math.min(8, (PLAN * 0.55) / span);
}

/** The side the link names, or null. */
function namedSide(input: CardInput) {
  if (input.side === null) return null;
  return sideOf(facades(input.block.footprint), input.side, input.face);
}

/** The site plan as one SVG document. */
export function planOf(input: CardInput): Plan {
  const { block } = input;
  const scale = planScale(block.footprint);
  const c = PLAN / 2;
  const half = c / scale;
  const near = block.neighbours.filter((n) => {
    const b = n.footprint.bounds;
    return b.maxX > -half && b.minX < half && b.maxY > -half && b.minY < half;
  });
  const others = near.map((n) => footprintPath(n.footprint, scale)).join('');
  const mine = footprintPath(block.footprint, scale);

  let marks = '';
  const side = namedSide(input);
  if (side) {
    // The side, drawn just outside the wall; the flat on it as a dot.
    const [ax, ay] = side.a;
    const [bx, by] = side.b;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    // Walking a to b the building is on the left, so outside is on the right: (dy, -dx).
    const off = 7 / scale;
    const ox = ((by - ay) / len) * off;
    const oy = (-(bx - ax) / len) * off;
    const p = (x: number, y: number) => `${r1(c + x * scale)} ${r1(c - y * scale)}`;
    const t = input.along ?? 0.5;
    const [dx, dy] = [ax + (bx - ax) * t + ox, ay + (by - ay) * t + oy];
    marks =
      `<path d="M${p(ax + ox, ay + oy)}L${p(bx + ox, by + oy)}" stroke="${SUN}" stroke-width="6" stroke-linecap="round" fill="none"/>` +
      `<circle cx="${r1(c + dx * scale)}" cy="${r1(c - dy * scale)}" r="11" fill="${SUN}" stroke="${PAPER}" stroke-width="4"/>`;
  }

  const metres = barMetres(scale);
  const px = metres * scale;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PLAN}" height="${PLAN}" viewBox="0 0 ${PLAN} ${PLAN}">` +
    `<defs><radialGradient id="fade" cx="50%" cy="50%" r="50%"><stop offset="55%" stop-color="#fff"/><stop offset="100%" stop-color="#000"/></radialGradient>` +
    `<mask id="edge"><rect width="${PLAN}" height="${PLAN}" fill="url(#fade)"/></mask></defs>` +
    `<g mask="url(#edge)"><path d="${others}" fill="none" stroke="${INK}" stroke-opacity="0.34" stroke-width="1.5" stroke-linejoin="round"/></g>` +
    `<path d="${mine}" fill="${INK}" fill-opacity="0.12" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round" fill-rule="evenodd"/>` +
    marks +
    `</svg>`;
  return { scale, bar: { metres, px }, svg };
}

// ── The card ────────────────────────────────────────────────────────────────

/** An element as Satori takes it. */
export interface El {
  type: string;
  props: { style?: Record<string, string | number>; children?: (El | string)[] | El | string; [k: string]: unknown };
}

/** An element; a lone child is passed bare and none is left out, as React does, since Satori counts any array as several children. */
const el = (type: string, style: Record<string, string | number>, ...children: (El | string)[]): El => ({
  type,
  props: children.length === 0 ? { style } : { style, children: children.length === 1 ? children[0] : children }
});

/** Text with its figures in the mono face, as the app sets them. Spaces are kept where runs meet (Satori trims them there). */
function withFigures(text: string, size: number, color: string): El {
  const runs = text
    .replace(/ /g, ' ')
    .split(/(\d[\d.,:°]*)/)
    .filter(Boolean);
  return el(
    'div',
    { display: 'flex', alignItems: 'baseline', fontSize: size, color },
    ...runs.map((run) => (/^\d/.test(run) ? el('span', { fontFamily: 'DM Mono', fontSize: size * 0.92 }, run) : el('span', { fontFamily: 'Instrument Sans', whiteSpace: 'pre' }, run)))
  );
}

/** The block's name sized to sit in at most three lines of the left column. */
export function nameSize(name: string): number {
  const n = name.length;
  return n <= 14 ? 112 : n <= 20 ? 96 : n <= 28 ? 84 : 68;
}

/** The whole card. */
export function cardElement(input: CardInput): El {
  const plan = planOf(input);
  const flat = [input.storey ? `Storey ${input.storey}` : null, input.type].filter(Boolean).join(' · ');
  const src = `data:image/svg+xml;base64,${Buffer.from(plan.svg).toString('base64')}`;

  const left = el(
    'div',
    { display: 'flex', flexDirection: 'column', width: 560, height: '100%', padding: '64px 0 54px 72px' },
    el('div', { fontFamily: 'Barlow Condensed', fontSize: 56, lineHeight: 1, letterSpacing: 1, color: INK }, 'BLK'),
    el(
      'div',
      { display: 'flex', flexDirection: 'column', marginTop: 'auto' },
      el('div', { fontFamily: 'Barlow Condensed', fontSize: nameSize(input.name), lineHeight: 0.94, color: INK, textTransform: 'uppercase' }, input.name),
      ...(flat ? [el('div', { display: 'flex', marginTop: 26 }, withFigures(flat, 40, INK))] : []),
      ...(input.facing ? [el('div', { display: 'flex', marginTop: 12 }, withFigures(`Living room faces ${input.facing}`, 30, INK_2))] : [])
    ),
    el('div', { display: 'flex', marginTop: 44, fontFamily: 'Instrument Sans', fontSize: 22, color: INK_2 }, 'Computer-generated model, not a photograph')
  );

  const right = el(
    'div',
    { display: 'flex', flexDirection: 'column', alignItems: 'center', width: 640, height: '100%', paddingTop: 40 },
    el(
      'div',
      { display: 'flex', position: 'relative', width: PLAN, height: PLAN },
      { type: 'img', props: { src, width: PLAN, height: PLAN, style: { position: 'absolute', left: 0, top: 0 } } },
      // North, as the default card marks it.
      el(
        'div',
        { position: 'absolute', right: 6, top: 0, display: 'flex', flexDirection: 'column', alignItems: 'center' },
        el('div', { fontFamily: 'Barlow Condensed', fontSize: 40, lineHeight: 1, color: SUN_INK }, 'N'),
        el('div', { width: 3, height: 34, marginTop: 4, backgroundColor: SUN_INK })
      ),
      // The scale bar.
      el(
        'div',
        { position: 'absolute', right: 6, bottom: 4, display: 'flex', flexDirection: 'column', alignItems: 'flex-end' },
        el('div', { width: Math.round(plan.bar.px), height: 8, borderLeft: `2px solid ${INK}`, borderRight: `2px solid ${INK}`, borderBottom: `2px solid ${INK}` }),
        el('div', { fontFamily: 'DM Mono', fontSize: 20, color: INK_2, marginTop: 6 }, `${plan.bar.metres} m`)
      )
    ),
    el('div', { display: 'flex', fontFamily: 'Instrument Sans', fontSize: 20, color: INK_2, marginTop: 18 }, 'Footprint: HDB Existing Building, data.gov.sg')
  );

  return el('div', { display: 'flex', width: '100%', height: '100%', backgroundColor: PAPER }, left, right);
}
