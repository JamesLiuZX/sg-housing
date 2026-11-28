import { boundsOf, frameOf, pointInPoly, solidSpans } from '../plan/geometry';
import type { Finish, Item, Plan, Pt } from '../plan/types';

/**
 * How a floor is drawn, from its finish and the room it is in. HDB hands a
 * new flat over with tiles in the kitchen, bathrooms and service yard; living
 * rooms and bedrooms are most often finished in polished porcelain and
 * timber-look vinyl. All of these are generic to HDB flats and none asserts
 * a particular renovation.
 *
 * - porcelain: polished porcelain, 600 mm square, fine grout. Mirrors the room.
 * - kitchen: the same 600 mm tile, semi-polished: a dimmer, softer reflection.
 * - planks: timber-look vinyl, 180 by 1220 mm, along the room's long side. A satin sheen.
 * - ceramic: matt ceramic, 300 mm square, wider grout. No reflection.
 * - screed: cement screed, as in a household shelter or a common corridor.
 */
export type FloorLook = 'porcelain' | 'kitchen' | 'planks' | 'ceramic' | 'screed';

export interface LookSpec {
  /** One seamless repeat of the pattern, mm: along u, then v. For planks, u runs along the boards. */
  period: [number, number];
  /** The pattern's canvas, pixels, for the period above. */
  px: [number, number];
  /** How strongly the floor mirrors the room at grazing angles, 0 (matt) to 1 (polished porcelain). */
  gloss: number;
  /** How fast a reflection blurs with the distance between the floor and what it reflects, radians of spread. */
  rough: number;
  /** Multiplies the painted colour: the kitchen's tile is the porcelain's, a little greyer. sRGB hex. */
  tint: number;
}

export const LOOKS: Record<FloorLook, LookSpec> = {
  porcelain: { period: [2400, 2400], px: [1024, 1024], gloss: 1, rough: 0.035, tint: 0xffffff },
  kitchen: { period: [2400, 2400], px: [1024, 1024], gloss: 0.45, rough: 0.1, tint: 0xeeeeee },
  planks: { period: [2440, 1440], px: [1280, 756], gloss: 0.28, rough: 0.16, tint: 0xffffff },
  ceramic: { period: [1200, 1200], px: [512, 512], gloss: 0, rough: 0, tint: 0xffffff },
  screed: { period: [3000, 3000], px: [512, 512], gloss: 0, rough: 0, tint: 0xffffff }
};

/** Tile and plank sizes, mm, as laid. */
export const TILE = 600;
export const SMALL_TILE = 300;
export const PLANK_W = 180;
export const PLANK_L = 1220;
/**
 * Where each of the eight rows of planks in one repeat has an end joint, as
 * a share of a board's length. The repeat is two boards long and eight rows
 * wide, so each row holds two boards of their own, and no two neighbouring
 * rows have end joints within 150 mm of each other, across the repeat's
 * edges too.
 */
export const PLANK_STAGGER = [0, 0.5, 0.25, 0.75, 0.125, 0.625, 0.375, 0.875] as const;
/** Boards in one row of the repeat. */
export const PLANK_RUN = 2;

const KITCHEN = /kitchen/i;

/** The look of a room's floor: its finish, with a kitchen's tiles drawn as 600 mm tile rather than the bathrooms' 300 mm. */
export function floorLook(finish: Finish, room?: { id: string; name: string }): FloorLook {
  switch (finish) {
    case 'porcelain':
      return 'porcelain';
    case 'vinyl':
      return 'planks';
    case 'cement':
      return 'screed';
    default:
      return room && (KITCHEN.test(room.id) || KITCHEN.test(room.name)) ? 'kitchen' : 'ceramic';
  }
}

/**
 * Texture coordinates for a point on the plan, in repeats of the look's
 * pattern. Tiles share one grid across the flat, started from the inner face
 * of its walls, so open-plan rooms in the same tile run on without a seam.
 * Planks run along the long side of their room, from its corner.
 */
export function floorUv(look: FloorLook, x: number, y: number, origin: Pt, alongY = false): [number, number] {
  const [pu, pv] = LOOKS[look].period;
  const dx = x - origin[0];
  const dy = y - origin[1];
  return alongY ? [dy / pu, dx / pv] : [dx / pu, dy / pv];
}

/** Whether a room's boards run down the plan (along y) rather than across it: along its longer side. */
export function planksAlongY(poly: Pt[]): boolean {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  return Math.max(...ys) - Math.min(...ys) > Math.max(...xs) - Math.min(...xs);
}

/** Deterministic noise, so a flat looks the same every time it is opened. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function rgb(hex: string, k: number, warm = 0): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number, w: number) => Math.max(0, Math.min(255, Math.round(v * k + w)));
  return `rgb(${f(n >> 16, warm)},${f((n >> 8) & 255, 0)},${f(n & 255, -warm)})`;
}

/** Draws `fn` at x, y and at its copies one repeat away on every side, so what crosses an edge comes back on the other. */
function wrapped(w: number, h: number, x: number, y: number, fn: (x: number, y: number) => void): void {
  for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) fn(x + dx, y + dy);
}

/** Soft, faint clouds over the whole repeat: the body of a tile or a screed, never a pattern of its own. */
function clouds(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number, count: number, size: [number, number], alpha: number, dark: string, light: string): void {
  for (let i = 0; i < count; i++) {
    const r = size[0] + rand() * (size[1] - size[0]);
    const x = rand() * w;
    const y = rand() * h;
    const c = rand() < 0.5 ? dark : light;
    wrapped(w, h, x, y, (cx, cy) => {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, `rgba(${c},${alpha})`);
      g.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    });
  }
}

/** A grid of square tiles, each its own faint shade. */
function tiles(ctx: CanvasRenderingContext2D, look: LookSpec, size: number, base: string, vary: number, rand: () => number): void {
  const n = Math.round(look.period[0] / size);
  const step = look.px[0] / n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = rgb(base, 1 - vary + rand() * vary * 2, (rand() - 0.5) * 1.6);
      ctx.fillRect(i * step, j * step, step, step);
    }
  }
}

/** Grout on a square grid. Each joint straddles a tile edge, so the repeat's own edges carry half a joint each and meet whole. */
function groutLines(ctx: CanvasRenderingContext2D, w: number, h: number, step: number, grout: string, groutPx: number): void {
  ctx.fillStyle = grout;
  for (let x = 0; x <= w + 0.5; x += step) ctx.fillRect(x - groutPx / 2, 0, groutPx, h);
  for (let y = 0; y <= h + 0.5; y += step) ctx.fillRect(0, y - groutPx / 2, w, groutPx);
}

/** Paints one seamless repeat of a look. */
function paint(look: FloorLook): HTMLCanvasElement {
  const spec = LOOKS[look];
  const [w, h] = spec.px;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = rng(look.length * 7919 + 17);
  const pxPerMm = w / spec.period[0];

  switch (look) {
    case 'porcelain':
    case 'kitchen': {
      // Pale warm grey, the colour of most polished porcelain laid in HDB flats; a faint cloud in the body.
      tiles(ctx, spec, TILE, '#e7e3dc', 0.012, rand);
      clouds(ctx, w, h, rand, 90, [40, 160], 0.035, '120,110,96', '255,252,246');
      groutLines(ctx, w, h, TILE * pxPerMm, 'rgba(150,140,126,0.55)', 2 * pxPerMm);
      break;
    }
    case 'ceramic': {
      // Light grey, matt, with the fine speckle of a glazed body and a wider joint than porcelain.
      tiles(ctx, spec, SMALL_TILE, '#d8dad6', 0.016, rand);
      for (let i = 0; i < 2600; i++) {
        ctx.fillStyle = rand() < 0.5 ? 'rgba(90,96,96,0.07)' : 'rgba(255,255,255,0.08)';
        const r = 0.6 + rand() * 1.2;
        ctx.fillRect(rand() * w, rand() * h, r, r);
      }
      groutLines(ctx, w, h, SMALL_TILE * pxPerMm, 'rgba(140,146,142,0.7)', 3 * pxPerMm);
      break;
    }
    case 'planks': {
      // Pale natural oak. Each board a shade of its own, long streaks of grain, a fine bevel at every joint.
      const rowPx = h / PLANK_STAGGER.length;
      const lenPx = w / PLANK_RUN;
      /** Draws across the repeat's side edge as well, so a board that runs off one side comes back on the other. */
      const across = (x: number, fn: (x: number) => void) => {
        fn(x);
        fn(x - w);
      };
      PLANK_STAGGER.forEach((s, row) => {
        const y = row * rowPx;
        for (let b = 0; b < PLANK_RUN; b++) {
          const x0 = (s + b) * lenPx;
          const k = 0.94 + rand() * 0.1;
          const warm = (rand() - 0.5) * 6;
          const grain = Array.from({ length: 14 }, () => ({
            dark: rand() < 0.55,
            a: 0.025 + rand() * 0.035,
            y: 2 + rand() * (rowPx - 4),
            x: rand() * lenPx * 0.3,
            len: lenPx * (0.35 + rand() * 0.6),
            t: 0.6 + rand() * 1.6
          }));
          const knot = rand() < 0.5 ? { x: rand() * lenPx, y: rowPx * (0.3 + rand() * 0.4), rx: 10 + rand() * 12, ry: 2 + rand() * 2 } : null;
          across(x0, (x) => {
            ctx.fillStyle = rgb('#dacbb4', k, warm);
            ctx.fillRect(x, y, lenPx, rowPx);
            for (const g of grain) {
              ctx.fillStyle = g.dark ? `rgba(110,78,44,${g.a})` : `rgba(255,244,226,${g.a + 0.01})`;
              ctx.fillRect(x + g.x, y + g.y, Math.min(g.len, lenPx - g.x), g.t);
            }
            if (knot) {
              ctx.fillStyle = 'rgba(100,70,40,0.06)';
              ctx.beginPath();
              ctx.ellipse(x + knot.x, y + knot.y, knot.rx, knot.ry, 0, 0, Math.PI * 2);
              ctx.fill();
            }
            // The end joint.
            ctx.fillStyle = 'rgba(80,56,32,0.24)';
            ctx.fillRect(x - 0.5, y, 1, rowPx);
          });
        }
      });
      // The long joints, darker on one side where the bevel faces away from the light; the repeat's top and bottom edges meet as one joint.
      for (let row = 0; row <= PLANK_STAGGER.length; row++) {
        const y = row * rowPx;
        ctx.fillStyle = 'rgba(80,56,32,0.2)';
        ctx.fillRect(0, y - 0.5, w, 1);
        ctx.fillStyle = 'rgba(255,246,230,0.12)';
        ctx.fillRect(0, y + 0.5, w, 1);
      }
      break;
    }
    case 'screed': {
      ctx.fillStyle = '#cfcbc3';
      ctx.fillRect(0, 0, w, h);
      clouds(ctx, w, h, rand, 120, [20, 90], 0.05, '90,84,76', '255,252,245');
      break;
    }
  }
  return canvas;
}

const painted = new Map<FloorLook, HTMLCanvasElement>();

/** One seamless repeat of a look, painted once per page and shared by every flat that uses it. */
export function lookCanvas(look: FloorLook): HTMLCanvasElement {
  // The kitchen's tile is the porcelain's, tinted by its material.
  const key = look === 'kitchen' ? 'porcelain' : look;
  let c = painted.get(key);
  if (!c) {
    c = paint(key);
    painted.set(key, c);
  }
  return c;
}

export interface FloorBake {
  /**
   * Contact shading, applied to sky light only, never to sunlight: red where
   * walls meet the floor, green where furniture does, so the furniture's can
   * come and go with the furniture. White is open floor.
   */
  ao: HTMLCanvasElement;
  /** Plan-space rectangle the canvas covers, mm. */
  minX: number;
  minY: number;
  sizeX: number;
  sizeY: number;
}

function footprint(it: Item): [number, number] {
  const w = it.w ?? 0;
  const d = it.d ?? 0;
  return it.face === 'E' || it.face === 'W' ? [d, w] : [w, d];
}

/** Blur a single-channel image in place with three box passes, which is close to a gaussian. */
export function blur(data: Float32Array, w: number, h: number, r: number): void {
  const tmp = new Float32Array(data.length);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += data[y * w + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        tmp[y * w + x] = acc / (2 * r + 1);
        acc += data[y * w + Math.min(w - 1, x + r + 1)] - data[y * w + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        data[y * w + x] = acc / (2 * r + 1);
        acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
  }
}

/** A grid in plan millimetres, for masks that are stamped and then blurred. */
class Mask {
  readonly data: Float32Array;
  readonly w: number;
  readonly h: number;
  constructor(
    readonly minX: number,
    readonly minY: number,
    sizeX: number,
    sizeY: number,
    readonly k: number
  ) {
    this.w = Math.ceil(sizeX * k);
    this.h = Math.ceil(sizeY * k);
    this.data = new Float32Array(this.w * this.h);
  }

  /** A rectangle centred on (cx, cy), turned to the unit direction (ux, uy). */
  stamp(cx: number, cy: number, ux: number, uy: number, halfU: number, halfV: number, weight: number): void {
    const { k, w, minX, minY } = this;
    const ext = Math.abs(ux) * halfU + Math.abs(uy) * halfV;
    const eyt = Math.abs(uy) * halfU + Math.abs(ux) * halfV;
    const x0 = Math.max(0, Math.floor((cx - ext - minX) * k));
    const x1 = Math.min(w - 1, Math.ceil((cx + ext - minX) * k));
    const y0 = Math.max(0, Math.floor((cy - eyt - minY) * k));
    const y1 = Math.min(this.h - 1, Math.ceil((cy + eyt - minY) * k));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const rx = (x + 0.5) / k + minX - cx;
        const ry = (y + 0.5) / k + minY - cy;
        const u = rx * ux + ry * uy;
        const v = -rx * uy + ry * ux;
        if (Math.abs(u) <= halfU && Math.abs(v) <= halfV) this.data[y * w + x] = Math.max(this.data[y * w + x], weight);
      }
    }
  }

  fillPoly(poly: Pt[]): void {
    for (let y = 0; y < this.h; y++) {
      const py = (y + 0.5) / this.k + this.minY;
      for (let x = 0; x < this.w; x++) if (pointInPoly((x + 0.5) / this.k + this.minX, py, poly)) this.data[y * this.w + x] = 1;
    }
  }
}

/** Walls as they meet the floor. */
function stampWalls(plan: Plan, m: Mask): void {
  for (const wall of plan.walls) {
    const f = frameOf(wall);
    const weight = wall.kind === 'parapet' ? 0.7 : 1;
    for (const [u0, u1] of solidSpans(plan, wall)) {
      const mid = (u0 + u1) / 2;
      m.stamp(wall.a[0] + f.dx * mid, wall.a[1] + f.dy * mid, f.dx, f.dy, (u1 - u0) / 2, wall.t / 2, weight);
    }
  }
}

/** Furniture as it meets the floor. */
function stampItems(plan: Plan, m: Mask): void {
  for (const it of plan.items) {
    if (!it.solid || it.kind === 'rug') continue;
    const [w, d] = footprint(it);
    // Lighter than a wall: most furniture stands on legs or a plinth and lets the sky under it.
    m.stamp(it.x, it.y, 1, 0, w / 2, d / 2, it.kind === 'plant' || it.kind === 'floorLamp' ? 0.32 : 0.5);
  }
}

/**
 * Soft shading where walls and furniture meet the floor, in one small grey
 * image over the whole plan. That shading is what makes the model read as an
 * object with weight, and it costs nothing to draw.
 *
 * With `over`, an earlier bake of the same flat, only the walls' shading is
 * made again, into that bake's own image, and the furniture's is kept: for
 * walls taken down or put back, which change neither the furniture nor the
 * flat's bounds. It costs about half a whole bake.
 */
export function bakeFloor(plan: Plan, over?: FloorBake): FloorBake {
  const b = boundsOf(plan);
  const pad = 400;
  const minX = b.minX - pad;
  const minY = b.minY - pad;
  const sizeX = b.maxX - b.minX + pad * 2;
  const sizeY = b.maxY - b.minY + pad * 2;

  // Two scales of contact shading: a tight line where things touch, and a wide soft dimming.
  const k = 0.05;
  const into = over && over.minX === minX && over.minY === minY && over.sizeX === sizeX && over.sizeY === sizeY ? over.ao : null;
  const contact = (stamp: (m: Mask) => void): Float32Array => {
    const tight = new Mask(minX, minY, sizeX, sizeY, k);
    stamp(tight);
    const wide = tight.data.slice();
    blur(tight.data, tight.w, tight.h, 1);
    blur(wide, tight.w, tight.h, 6);
    return tight.data.map((t, i) => Math.max(0, 1 - 0.36 * Math.min(1, t * 1.3) - 0.3 * Math.min(1, wide[i] * 1.2)));
  };
  const byWalls = contact((m) => stampWalls(plan, m));
  const byItems = into ? null : contact((m) => stampItems(plan, m));
  const ao = into ?? document.createElement('canvas');
  if (!into) {
    ao.width = Math.ceil(sizeX * k);
    ao.height = Math.ceil(sizeY * k);
  }
  const actx = ao.getContext('2d')!;
  const img = into ? actx.getImageData(0, 0, ao.width, ao.height) : actx.createImageData(ao.width, ao.height);
  for (let i = 0; i < byWalls.length; i++) {
    img.data[i * 4] = Math.round(255 * byWalls[i]);
    if (byItems) img.data[i * 4 + 1] = Math.round(255 * byItems[i]);
    img.data[i * 4 + 3] = 255;
  }
  actx.putImageData(img, 0, 0);

  return { ao, minX, minY, sizeX, sizeY };
}

/**
 * The model's footprint as seen by the table: red is a tight contact shadow
 * hugging the slab, green a wide blur for the shadow the sun throws.
 */
export function bakeGroundShadow(plan: Plan): { canvas: HTMLCanvasElement; minX: number; minY: number; sizeX: number; sizeY: number } {
  const b = boundsOf(plan);
  const pad = 6000;
  const minX = b.minX - pad;
  const minY = b.minY - pad;
  const sizeX = b.maxX - b.minX + pad * 2;
  const sizeY = b.maxY - b.minY + pad * 2;
  const m = new Mask(minX, minY, sizeX, sizeY, 0.02);
  m.fillPoly(plan.outline);
  for (const s of plan.slabs) m.stamp((s.rect[0] + s.rect[2]) / 2, (s.rect[1] + s.rect[3]) / 2, 1, 0, (s.rect[2] - s.rect[0]) / 2, (s.rect[3] - s.rect[1]) / 2, 1);
  const tight = m.data.slice();
  blur(tight, m.w, m.h, 2);
  blur(m.data, m.w, m.h, 11);
  const canvas = document.createElement('canvas');
  canvas.width = m.w;
  canvas.height = m.h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(m.w, m.h);
  for (let i = 0; i < m.data.length; i++) {
    img.data[i * 4] = Math.round(255 * Math.min(1, tight[i]));
    img.data[i * 4 + 1] = Math.round(255 * Math.min(1, m.data[i]));
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return { canvas, minX, minY, sizeX, sizeY };
}
