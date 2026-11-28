import { boundsOf, centroid, clearPoly, frameOf, openingsOf, pointInPoly, wallOnEdge, type WallFrame } from '../plan/geometry';
import type { Face, Item, Opening, Plan, Pt, Room, Wall } from '../plan/types';
import { Nav } from './nav';

/**
 * The fittings every HDB flat has, derived from the plan itself, so a layout
 * need not list them and every layout gets them alike.
 *
 * Always: a light on the ceiling wherever the plan's lights are (a fan with
 * its light in the living room, a flush light elsewhere, nothing extra where
 * a pendant hangs), and a light in any room the plan left without one; day
 * curtains drawn back at the windows of the rooms people live in; and one
 * standing fan, in a corner of the main bedroom.
 *
 * Where a layout leaves them out: an air-conditioner high on a wall of the
 * living room and of each bedroom, near the window and never over a door or
 * a window; a built-in wardrobe on the longest blank wall of each bedroom,
 * clear of the door's swing; a washing machine in the service yard; a shoe
 * cabinet inside the front door; a WC and a basin in a bathroom; a kitchen
 * counter, with its sink at the window, and a fridge.
 *
 * Each is placed by a rule and checked as the validator checks a layout:
 * inside its room, clear of every wall, door swing and doorway and of the
 * furniture already there. Where a rule finds no safe place, the fitting is
 * left out of that room rather than forced in.
 */

export type RoomKind = 'living' | 'dining' | 'bedroom' | 'study' | 'kitchen' | 'yard' | 'bath' | 'shelter' | 'hall' | 'other';

/** What a room is, from the words HDB's plans use for it. */
export function roomKind(room: Room): RoomKind {
  const s = `${room.id} ${room.name}`.toLowerCase();
  if (/shelter|\bhs\b|\bstore\b/.test(s)) return 'shelter';
  if (/bath|\bwc\b|toilet|shower/.test(s)) return 'bath';
  if (/kitchen/.test(s)) return 'kitchen';
  if (/yard|service|laundry/.test(s)) return 'yard';
  if (/living/.test(s)) return 'living';
  if (/dining/.test(s)) return 'dining';
  if (/bed|\bmbr\b|master/.test(s)) return 'bedroom';
  if (/study/.test(s)) return 'study';
  if (/hall|corridor|foyer|entrance|lobby|passage/.test(s)) return 'hall';
  return 'other';
}

type Poly = Pt[];

/** Overlap forgiven between things drawn touching, mm, as the validator forgives it. */
const TOUCH = 2;

/** Local axes of a piece on the plan: x across its front, z out of its front. */
const AXES: Record<Face, { ex: Pt; ez: Pt }> = {
  S: { ex: [1, 0], ez: [0, 1] },
  N: { ex: [-1, 0], ez: [0, -1] },
  E: { ex: [0, -1], ez: [1, 0] },
  W: { ex: [0, 1], ez: [-1, 0] }
};

/** Footprint sizes when an item leaves them out, mm, as the engine draws them. */
const SIZE: Record<string, [number, number]> = {
  sofa: [2200, 920],
  bed: [1520, 2000],
  sideTable: [450, 420],
  wardrobe: [1500, 600],
  desk: [1200, 600],
  diningSet: [1600, 850],
  tvConsole: [1800, 450],
  coffeeTable: [800, 800],
  plant: [420, 420],
  floorLamp: [380, 380],
  shoeCabinet: [1000, 350],
  shoeRack: [700, 300],
  counter: [2400, 600],
  fridge: [700, 700],
  washer: [600, 600],
  bookshelf: [1600, 320],
  wc: [400, 700],
  vanity: [700, 460],
  showerScreen: [1000, 24],
  rack: [1500, 450],
  chute: [600, 600],
  aircon: [880, 200],
  hsVent: [630, 30],
  standingFan: [400, 400]
};

/** What does not stand on the floor, and so takes no floor from anything else. */
const OFF_FLOOR = new Set(['rug', 'pendant', 'aircon', 'hsVent', 'compressor', 'dryingRack', 'curtain', 'ceilingFan', 'ceilingLight']);

/** How high each piece reaches, mm, with what stands on it or hangs over it. */
function topOf(it: Item, H: number): number {
  switch (it.kind) {
    case 'wardrobe':
      return H;
    case 'counter':
      return it.opts?.upper ? 2320 : 1200;
    case 'bookshelf':
      return 1950;
    case 'fridge':
    case 'rack':
      return 1800;
    case 'tvConsole':
      return 1650;
    case 'plant':
      return it.opts?.tall ? 1750 : 600;
    case 'floorLamp':
      return 1600;
    case 'standingFan':
      return 1320;
    case 'showerScreen':
      return 1980;
    case 'vanity':
      return 1750;
    case 'desk':
      return 1250;
    case 'bed':
      return 1120;
    case 'shoeCabinet':
      return 1200;
    case 'washer':
      return 1060;
    case 'sideTable':
      return 1000;
    case 'diningSet':
    case 'sofa':
    case 'wc':
      return 850;
    case 'curtain':
      return Number(it.opts?.top ?? 2480);
    default:
      return 900;
  }
}

function sizeOf(it: Item): [number, number] {
  const s = SIZE[it.kind] ?? [0, 0];
  return [it.w ?? s[0], it.d ?? s[1]];
}

function local(it: { x: number; y: number; face?: Face }, lx: number, lz: number): Pt {
  const { ex, ez } = AXES[it.face ?? 'S'];
  return [it.x + ex[0] * lx + ez[0] * lz, it.y + ex[1] * lx + ez[1] * lz];
}

function localRect(it: { x: number; y: number; face?: Face }, x0: number, x1: number, z0: number, z1: number): Poly {
  return [local(it, x0, z0), local(it, x1, z0), local(it, x1, z1), local(it, x0, z1)];
}

function circle(x: number, y: number, r: number, n = 12): Poly {
  const out: Poly = [];
  for (let i = 0; i < n; i++) out.push([x + r * Math.cos((i / n) * Math.PI * 2), y + r * Math.sin((i / n) * Math.PI * 2)]);
  return out;
}

/** The floor a piece takes, as convex shapes, as the validator reckons it. */
export function footprint(it: Item): Poly[] {
  const [w, d] = sizeOf(it);
  switch (it.kind) {
    case 'bed':
      return [localRect(it, -w / 2 - 55, w / 2 + 55, -d / 2 - 90, d / 2 + 25)];
    case 'desk':
      return it.opts?.vanity
        ? [localRect(it, -w / 2, w / 2, -d / 2, d / 2), localRect(it, -190, 190, d / 2, d / 2 + 350)]
        : [localRect(it, -w / 2, w / 2, -d / 2, d / 2), localRect(it, -200, 240, d / 2, d / 2 + 360)];
    case 'diningSet':
      return [localRect(it, -w / 2, w / 2, -d / 2 - 320, d / 2 + 320)];
    case 'coffeeTable':
    case 'plant':
    case 'floorLamp':
    case 'standingFan':
      return [circle(it.x, it.y, Math.max(w, d) / 2)];
    case 'showerScreen':
      return [localRect(it, -w / 2, w / 2, -12, 12)];
    case 'aircon':
    case 'hsVent':
      return [localRect(it, -w / 2, w / 2, 0, d)];
    default:
      return [localRect(it, -w / 2, w / 2, -d / 2, d / 2)];
  }
}

/**
 * The parts of a piece that stand up from the floor, each as a shape on the
 * floor with how high it reaches, mm: a desk is low but its lamp is not, a
 * bed is low but its headboard is not.
 */
function parts(it: Item, H: number): { shape: Poly; top: number }[] {
  const [w, d] = sizeOf(it);
  const body = localRect(it, -w / 2, w / 2, -d / 2, d / 2);
  const at = (lx: number, lz: number, r: number) => circle(...local(it, lx, lz), r, 10);
  switch (it.kind) {
    case 'desk': {
      if (it.opts?.vanity) return [{ shape: body, top: 860 }, { shape: localRect(it, -220, 220, -d / 2, -d / 2 + 40), top: 1370 }];
      const work = w >= 1200;
      return [
        { shape: body, top: 800 },
        { shape: at(w / 2 - (work ? 340 : 140), -d / 2 + 130, 90), top: 1250 },
        { shape: localRect(it, -w / 2 + 40, -w / 2 + 290, -d / 2, -d / 2 + 200), top: 1060 },
        ...(work ? [{ shape: at(w / 2 - 150, -d / 2 + 140, 160), top: 1060 }] : [])
      ];
    }
    case 'sideTable':
      return [{ shape: body, top: 480 }, { shape: at(-40, -30, 120), top: 1000 }];
    case 'bed': {
      const head = it.opts?.tone ? 980 : 1120;
      return [{ shape: localRect(it, -w / 2 - 55, w / 2 + 55, -d / 2 - 10, d / 2 + 25), top: 650 }, { shape: localRect(it, -w / 2 - 55, w / 2 + 55, -d / 2 - 90, -d / 2 - 10), top: head }];
    }
    case 'tvConsole':
      return [{ shape: body, top: 560 }, { shape: localRect(it, -630, 630, -d / 2, -d / 2 + 50), top: 1620 }];
    default:
      return footprint(it).map((shape) => ({ shape, top: topOf(it, H) }));
  }
}

/**
 * The floor a visitor can walk, on the grid the walk mode uses (nav.ts): the
 * rooms clear of walls, worked out once, with the furniture stamped on it as
 * Nav stamps it, so a candidate piece can be tried by stamping it alone.
 */
class Walk {
  private readonly cols: number;
  private readonly rows: number;
  private readonly cell: number;
  private readonly gx: number;
  private readonly gz: number;
  private readonly ox: number;
  private readonly oy: number;
  private readonly grid: Uint8Array;
  private readonly entry: number;
  /** For each room, its cells in the order the validator looks for a free spot: nearest its label first. */
  private readonly spots: number[][];

  constructor(private readonly plan: Plan) {
    const b = boundsOf(plan);
    this.ox = (b.minX + b.maxX) / 2;
    this.oy = (b.minY + b.maxY) / 2;
    const toWorld = (x: number, y: number): [number, number] => [(x - this.ox) / 1000, (y - this.oy) / 1000];
    const nav = new Nav({ ...plan, items: [] }, toWorld);
    this.cols = nav.cols;
    this.rows = nav.rows;
    this.cell = nav.cell;
    [this.gx, this.gz] = toWorld(b.minX - 300, b.minY - 300);
    this.grid = new Uint8Array(this.cols * this.rows);
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) this.grid[r * this.cols + c] = nav.isFree({ x: this.gx + (c + 0.5) * this.cell, z: this.gz + (r + 0.5) * this.cell }) ? 1 : 0;
    }
    for (const it of plan.items) this.stamp(this.grid, it);
    this.entry = this.cellAt(plan.entry.x, plan.entry.y);
    this.spots = plan.rooms.map((room) => {
      const [lx, ly] = room.label ?? centroid(room.poly);
      const xs = room.poly.map((p) => p[0]);
      const ys = room.poly.map((p) => p[1]);
      const found: { i: number; d: number }[] = [];
      for (let y = Math.min(...ys) + 50; y < Math.max(...ys); y += 100) {
        for (let x = Math.min(...xs) + 50; x < Math.max(...xs); x += 100) {
          if (pointInPoly(x, y, room.poly)) found.push({ i: this.cellAt(x, y), d: (x - lx) ** 2 + (y - ly) ** 2 });
        }
      }
      return found.sort((p, q) => p.d - q.d).map((f) => f.i);
    });
  }

  private cellAt(x: number, y: number): number {
    const c = Math.floor(((x - this.ox) / 1000 - this.gx) / this.cell);
    const r = Math.floor(((y - this.oy) / 1000 - this.gz) / this.cell);
    return c < 0 || r < 0 || c >= this.cols || r >= this.rows ? -1 : r * this.cols + c;
  }

  /** Blocks the cells a solid piece takes, as Nav does: its footprint, square to the plan, and a hand's width round it. */
  private stamp(grid: Uint8Array, it: Item): void {
    if (!it.solid || it.kind === 'rug') return;
    const turned = it.face === 'E' || it.face === 'W';
    const w = (turned ? it.d : it.w) ?? 0;
    const d = (turned ? it.w : it.d) ?? 0;
    const x0 = it.x - w / 2 - 110;
    const x1 = it.x + w / 2 + 110;
    const y0 = it.y - d / 2 - 110;
    const y1 = it.y + d / 2 + 110;
    for (let r = 0; r < this.rows; r++) {
      const y = (this.gz + (r + 0.5) * this.cell) * 1000 + this.oy;
      if (y <= y0 || y >= y1) continue;
      for (let c = 0; c < this.cols; c++) {
        const x = (this.gx + (c + 0.5) * this.cell) * 1000 + this.ox;
        if (x > x0 && x < x1) grid[r * this.cols + c] = 0;
      }
    }
  }

  add(it: Item): void {
    this.stamp(this.grid, it);
  }

  /** Whether every room could still be walked into from the entry with `extra` stood in place too. */
  allows(extra?: Item): boolean {
    const grid = extra ? this.grid.slice() : this.grid;
    if (extra) this.stamp(grid, extra);
    if (this.entry < 0 || !grid[this.entry]) return false;
    const seen = new Uint8Array(grid.length);
    const queue = [this.entry];
    seen[this.entry] = 1;
    const cols = this.cols;
    while (queue.length) {
      const i = queue.pop()!;
      const c = i % cols;
      for (const j of [c + 1 < cols ? i + 1 : -1, c > 0 ? i - 1 : -1, i + cols, i - cols]) {
        if (j < 0 || j >= grid.length || seen[j] || !grid[j]) continue;
        seen[j] = 1;
        queue.push(j);
      }
    }
    // As the validator asks it: the free spot nearest each room's label is one the entry reaches.
    return this.spots.every((cells) => {
      const spot = cells.find((i) => i >= 0 && grid[i]);
      return spot !== undefined && seen[spot] === 1;
    });
  }
}

/** Whether every room of a plan can be walked into from its entry, on the walk mode's grid. */
export function reachable(plan: Plan): boolean {
  return new Walk(plan).allows();
}

function range(p: Poly, ax: number, ay: number): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const [x, y] of p) {
    const s = x * ax + y * ay;
    lo = Math.min(lo, s);
    hi = Math.max(hi, s);
  }
  return [lo, hi];
}

/** How deeply two convex shapes overlap, mm: zero or less when apart. */
export function overlap(a: Poly, b: Poly): number {
  let least = Infinity;
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len < 1e-9) continue;
      const ax = -(q[1] - p[1]) / len;
      const ay = (q[0] - p[0]) / len;
      const [a0, a1] = range(a, ax, ay);
      const [b0, b1] = range(b, ax, ay);
      const o = Math.min(a1, b1) - Math.max(a0, b0);
      if (o <= 0) return o;
      least = Math.min(least, o);
    }
  }
  return least;
}

type Box = [number, number, number, number];

function boxOf(p: Poly): Box {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of p) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

/** Whether two boxes come within touching of each other: only then is it worth asking how far two shapes overlap. */
function near(a: Box, b: Box): boolean {
  return a[0] < b[2] - TOUCH && b[0] < a[2] - TOUCH && a[1] < b[3] - TOUCH && b[1] < a[3] - TOUCH;
}

function onWall(f: WallFrame, u: number, v: number): Pt {
  return [f.wall.a[0] + f.dx * u + f.nx * v, f.wall.a[1] + f.dy * u + f.ny * v];
}

/** A wall's body as built: its ends run on by half its thickness, so corners close. */
function wallBody(f: WallFrame): Poly {
  const h = f.wall.t / 2;
  const u0 = -h;
  const u1 = f.len + h;
  return [onWall(f, u0, -h), onWall(f, u1, -h), onWall(f, u1, h), onWall(f, u0, h)];
}

/** The floor a door sweeps and the room to pass it on its other side, as the validator reckons them; for a doorway, room to pass on both sides. */
function doorZones(o: Opening, f: WallFrame): Poly[] {
  const t = f.wall.t / 2;
  const rect = (side: number, depth: number): Poly => [onWall(f, o.at, side * t), onWall(f, o.at + o.w, side * t), onWall(f, o.at + o.w, side * (t + depth)), onWall(f, o.at, side * (t + depth))];
  if (o.type === 'open') return [rect(1, 600), rect(-1, 600)];
  const side = o.into ?? 1;
  const startHinge = (o.hinge ?? 'start') === 'start';
  const uh = startHinge ? o.at : o.at + o.w;
  const sweep = startHinge ? 1 : -1;
  const arc = (r: number, from: number, to: number, s: number): Pt[] => {
    const pts: Pt[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = ((from + ((to - from) * i) / 12) * Math.PI) / 180;
      pts.push(onWall(f, uh + sweep * Math.cos(a) * r, s * (t + Math.sin(a) * r)));
    }
    return pts;
  };
  const out: Poly[] = [];
  if (o.leaf === 'fold') out.push([onWall(f, uh, side * t), onWall(f, uh + sweep * o.w, side * t), ...arc(o.w / 2, 60, 90, side)]);
  else out.push([onWall(f, uh, side * t), ...arc(o.w, 0, 90, side)]);
  if (o.gate) out.push([onWall(f, uh, -side * t), ...arc(o.w, 0, 112, -side)]);
  else out.push(rect(-side, 400));
  return out;
}

/** One face of a wall as a room sees it: from a to b along `dir`, `inward` pointing into the room. */
interface WallFace {
  room: Room;
  wall: Wall;
  f: WallFrame;
  a: Pt;
  dir: Pt;
  inward: Pt;
  len: number;
  /** The way a piece set against this face looks. */
  face: Face;
  /** Stretches along the face, from a, that openings in the wall take, with each opening. */
  gaps: { s0: number; s1: number; o: Opening }[];
}

function faceToward(v: Pt): Face | null {
  if (v[0] > 0.999) return 'E';
  if (v[0] < -0.999) return 'W';
  if (v[1] > 0.999) return 'S';
  if (v[1] < -0.999) return 'N';
  return null;
}

/** Everything the rules ask of a plan, worked out once. */
class Site {
  readonly H: number;
  readonly frames = new Map<string, WallFrame>();
  readonly bodies: { id: string; body: Poly; box: Box }[] = [];
  readonly zones: { poly: Poly; box: Box }[] = [];
  readonly items: Item[];
  private shapes = new Map<Item, { poly: Poly; box: Box }[]>();
  private walk: Walk | null = null;

  constructor(readonly plan: Plan) {
    this.H = plan.height;
    for (const w of plan.walls) {
      const f = frameOf(w);
      this.frames.set(w.id, f);
      if (w.kind !== 'parapet') {
        const body = wallBody(f);
        this.bodies.push({ id: w.id, body, box: boxOf(body) });
      }
    }
    for (const o of plan.openings) {
      const f = this.frames.get(o.wall);
      if (f && o.type !== 'window') for (const poly of doorZones(o, f)) this.zones.push({ poly, box: boxOf(poly) });
    }
    this.items = [...plan.items];
  }

  shapesOf(it: Item): Poly[] {
    return this.boxed(it).map((s) => s.poly);
  }

  private boxed(it: Item): { poly: Poly; box: Box }[] {
    let s = this.shapes.get(it);
    if (!s) {
      s = footprint(it).map((poly) => ({ poly, box: boxOf(poly) }));
      this.shapes.set(it, s);
    }
    return s;
  }

  roomAt(x: number, y: number): Room | undefined {
    return this.plan.rooms.find((r) => pointInPoly(x, y, r.poly));
  }

  has(kind: string, room: Room): boolean {
    return this.items.some((it) => it.kind === kind && pointInPoly(it.x, it.y, room.poly));
  }

  /** The room-side faces of a room's walls that run square to the plan. */
  faces(room: Room): WallFace[] {
    const clear = clearPoly(this.plan, room);
    const n = room.poly.length;
    const out: WallFace[] = [];
    for (let i = 0; i < n; i++) {
      const wall = wallOnEdge(this.plan, room.poly[i], room.poly[(i + 1) % n]);
      if (!wall || wall.kind === 'parapet') continue;
      const a = clear[i];
      const b = clear[(i + 1) % n];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 300) continue;
      const dir: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      let inward: Pt = [-dir[1], dir[0]];
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      if (!pointInPoly(mx + inward[0] * 60, my + inward[1] * 60, room.poly)) inward = [dir[1], -dir[0]];
      const face = faceToward(inward);
      if (!face) continue;
      const f = this.frames.get(wall.id)!;
      const gaps = openingsOf(this.plan, wall.id)
        .map((o) => {
          const p0 = onWall(f, o.at, 0);
          const p1 = onWall(f, o.at + o.w, 0);
          const s0 = (p0[0] - a[0]) * dir[0] + (p0[1] - a[1]) * dir[1];
          const s1 = (p1[0] - a[0]) * dir[0] + (p1[1] - a[1]) * dir[1];
          return { s0: Math.min(s0, s1), s1: Math.max(s0, s1), o };
        })
        .filter((g) => g.s1 > 0 && g.s0 < len);
      out.push({ room, wall, f, a, dir, inward, len, face, gaps });
    }
    return out;
  }

  /** A point on a face: s along it from a, v out from it into the room. */
  at(face: WallFace, s: number, v: number): Pt {
    return [face.a[0] + face.dir[0] * s + face.inward[0] * v, face.a[1] + face.dir[1] * s + face.inward[1] * v];
  }

  /**
   * Whether a piece's footprint lies inside a room, clear of its walls, of
   * every door's swing and doorway, and of the furniture on the floor; and the
   * room it needs in front of it (`use`), to stand at it or open it, clear of
   * walls and furniture, though a doorway may share it.
   */
  clear(room: Room, shapes: Poly[], use: Poly[] = []): boolean {
    for (const s of [...shapes, ...use]) {
      const [cx, cy] = centroid(s);
      for (const [x, y] of s) if (!pointInPoly(x + Math.sign(cx - x), y + Math.sign(cy - y), room.poly)) return false;
      const box = boxOf(s);
      for (const b of this.bodies) if (near(box, b.box) && overlap(s, b.body) > TOUCH) return false;
      for (const it of this.items) {
        if (OFF_FLOOR.has(it.kind)) continue;
        for (const t of this.boxed(it)) if (near(box, t.box) && overlap(s, t.poly) > TOUCH) return false;
      }
    }
    for (const s of shapes) {
      const box = boxOf(s);
      for (const z of this.zones) if (near(box, z.box) && overlap(s, z.poly) > TOUCH) return false;
    }
    return true;
  }

  add(it: Item): Item {
    this.items.push(it);
    this.walk?.add(it);
    return it;
  }

  /** Whether a piece reaching `top` mm would run into something mounted high on a wall above `shape`. */
  underMounted(shape: Poly, top: number): boolean {
    return this.items.some((it) => (it.kind === 'aircon' || it.kind === 'hsVent') && top > (it.kind === 'aircon' ? 2200 : 2105) && overlap(footprint(it)[0], shape) > TOUCH);
  }

  /**
   * Adds the best of some candidate floor pieces that leaves every room still
   * reachable on foot, trying a few in order of score; none if none does.
   */
  addFirstWalkable(found: { it: Item; score: number }[], tries = 6): Item | null {
    const seen = new Set<string>();
    for (const { it } of [...found].sort((p, q) => q.score - p.score)) {
      const key = `${it.x},${it.y},${it.w},${it.face}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (seen.size > tries) break;
      this.walk ??= new Walk({ ...this.plan, items: this.items });
      if (this.walk.allows(it)) return this.add(it);
    }
    return null;
  }
}

/** Whether an opening is the flat's front door: a gate outside it, or a timber leaf in an outer wall. */
function frontDoor(site: Site): { o: Opening; f: WallFrame; inside: Pt } | null {
  const doors = site.plan.openings.filter((o) => o.type === 'door');
  const pick = doors.find((o) => o.gate) ?? doors.find((o) => o.leaf === 'timber');
  if (!pick) return null;
  const f = site.frames.get(pick.wall);
  if (!f) return null;
  const mid = pick.at + pick.w / 2;
  for (const s of [1, -1]) {
    const p = onWall(f, mid, s * (f.wall.t / 2 + 300));
    if (site.roomAt(p[0], p[1])) return { o: pick, f, inside: p };
  }
  return null;
}

/** The middle of a window on the room-side face of its wall, the way into the room, and the room. */
function windowIn(site: Site, o: Opening): { room: Room; at: Pt; inward: Pt; f: WallFrame } | null {
  const f = site.frames.get(o.wall);
  if (!f) return null;
  const mid = o.at + o.w / 2;
  for (const s of [1, -1]) {
    const probe = onWall(f, mid, s * (f.wall.t / 2 + 200));
    const room = (o.room ? site.plan.rooms.find((r) => r.id === o.room && pointInPoly(probe[0], probe[1], r.poly)) : undefined) ?? site.roomAt(probe[0], probe[1]);
    if (room) return { room, at: onWall(f, mid, s * (f.wall.t / 2)), inward: [f.nx * s, f.ny * s], f };
  }
  return null;
}

// ── Ceilings ───────────────────────────────────────────────────────────────

/** Distance from a point to the nearest face of a wall, mm. */
function toWalls(site: Site, p: Pt): number {
  let best = Infinity;
  for (const f of site.frames.values()) {
    if (f.wall.kind === 'parapet') continue;
    const rx = p[0] - f.wall.a[0];
    const ry = p[1] - f.wall.a[1];
    const u = Math.max(0, Math.min(f.len, rx * f.dx + ry * f.dy));
    const d = Math.hypot(rx - f.dx * u, ry - f.dy * u) - f.wall.t / 2;
    best = Math.min(best, d);
  }
  return best;
}

/** Where the lights hang: the plan's own, and one in the middle of any room it left without. */
export function lightsOf(plan: Plan): Pt[] {
  const lights = [...plan.lights];
  for (const room of plan.rooms) {
    if (lights.some(([x, y]) => pointInPoly(x, y, room.poly))) continue;
    const c = room.label ?? centroid(room.poly);
    if (pointInPoly(c[0], c[1], room.poly)) lights.push([Math.round(c[0]), Math.round(c[1])]);
  }
  return lights;
}

/** A fan with its light in the living room, a flush light everywhere else, nothing where a pendant hangs already. */
function ceilings(site: Site, lights: Pt[]): void {
  const fans = new Set<string>();
  for (const [x, y] of lights) {
    const room = site.roomAt(x, y);
    if (!room) continue;
    if (site.items.some((it) => (it.kind === 'pendant' || it.kind === 'ceilingFan' || it.kind === 'ceilingLight') && Math.hypot(it.x - x, it.y - y) < 450)) continue;
    const kind = roomKind(room);
    // A fan's blades sweep 0.67 m round it: it needs that and a hand's width from every wall.
    if (kind === 'living' && !fans.has(room.id) && !site.has('ceilingFan', room) && toWalls(site, [x, y]) > 800) {
      fans.add(room.id);
      site.add({ kind: 'ceilingFan', x, y });
      continue;
    }
    const size = kind === 'bath' || kind === 'yard' || kind === 'shelter' ? 280 : kind === 'hall' ? 300 : 380;
    site.add({ kind: 'ceilingLight', x, y, opts: { size } });
  }
}

// ── Curtains ───────────────────────────────────────────────────────────────

const CURTAINED = new Set<RoomKind>(['living', 'dining', 'bedroom', 'study', 'other']);

/**
 * Day curtains at each window of the rooms people live in, drawn back to
 * either side on a track above it. Each side stacks on the wall beside the
 * window as far as there is wall, and reaches the floor unless something
 * stands under it; then it stops a little below the sill, if what stands
 * there is lower than that, or that side is left bare.
 */
function curtains(site: Site): void {
  const H = site.H;
  for (const o of site.plan.openings) {
    if (o.type !== 'window') continue;
    const sill = o.sill ?? 0;
    if (sill >= 1400 || o.w < 500) continue;
    const win = windowIn(site, o);
    if (!win || !CURTAINED.has(roomKind(win.room))) continue;
    const face = faceToward(win.inward);
    if (!face) continue;
    const { ex } = AXES[face];
    const { f, room } = win;
    // Local +x of the curtain runs along the wall one way or the other.
    const along = Math.sign(ex[0] * f.dx + ex[1] * f.dy) || 1;
    const t = f.wall.t / 2;
    const others = openingsOf(site.plan, f.wall.id).filter((x) => x !== o);
    const top = Math.min((o.head ?? H) + 90, H - 40);
    const opts: Record<string, number> = { top };
    for (const side of [-1, 1] as const) {
      // The window's edge on this side, in the wall's own measure from a, and which way is outward.
      const out = side * along;
      const edge = out > 0 ? o.at + o.w : o.at;
      // How much wall there is beside the window, up to the corner or the next opening.
      let free = 0;
      for (let k = 10; k <= 500; k += 10) {
        const u = edge + out * k;
        const q = onWall(f, u, (win.inward[0] * f.nx + win.inward[1] * f.ny > 0 ? 1 : -1) * (t + 60));
        if (!pointInPoly(q[0], q[1], room.poly)) break;
        if (others.some((x) => u > x.at - 20 && u < x.at + x.w + 20)) break;
        if (site.bodies.some((b) => b.id !== f.wall.id && pointInPoly(q[0], q[1], b.body))) break;
        free = k;
      }
      const sw = Math.round(Math.min(300, Math.max(180, o.w * 0.14)));
      const flare = sw * 0.06;
      // Overlapping the glass a little, as drawn-back curtains do, or else clear of it on the wall beside.
      const most = Math.max(0, Math.min(sw, free - 20 - flare));
      let pick: { reach: number; hem: number } | null = null;
      for (const reach of [...new Set([Math.min(sw - 50, most), most])]) {
        if (reach < 0) continue;
        // The stack's floor, from the wall out, and how high what stands there reaches.
        const lx0 = side < 0 ? -o.w / 2 - reach - flare : o.w / 2 + reach - sw - flare;
        const stack = localRect({ x: win.at[0], y: win.at[1], face }, lx0, lx0 + sw + 2 * flare, 0, 140);
        if (site.items.some((it) => (it.kind === 'aircon' || it.kind === 'hsVent') && overlap(footprint(it)[0], stack) > TOUCH)) continue;
        let tallest = -1;
        for (const it of site.items) {
          if (OFF_FLOOR.has(it.kind)) continue;
          for (const p of parts(it, H)) if (overlap(p.shape, stack) > TOUCH) tallest = Math.max(tallest, p.top);
        }
        if (tallest < 0) {
          pick = { reach, hem: 15 };
          break;
        }
        // Over something low, a curtain stops just below the sill, or just above what is there.
        const hem = Math.max(sill - 60, tallest + 30);
        if (sill >= 700 && hem <= sill + 60) pick ??= { reach, hem };
      }
      if (!pick) continue;
      const key = side < 0 ? 'l' : 'r';
      opts[key] = sw;
      opts[`${key}Reach`] = Math.round(pick.reach);
      opts[`${key}Hem`] = Math.round(pick.hem);
    }
    if (!opts.l && !opts.r) continue;
    site.add({ kind: 'curtain', x: Math.round(win.at[0]), y: Math.round(win.at[1]), face, w: o.w, opts });
  }
}

// ── Walls ──────────────────────────────────────────────────────────────────

/** Stretches of a face free of openings, each held `margin` clear of them, as [s0, s1] from a. */
function blank(face: WallFace, margin: (o: Opening) => number | null): [number, number][] {
  const cuts = face.gaps
    .map((g) => {
      const m = margin(g.o);
      return m === null ? null : ([g.s0 - m, g.s1 + m] as [number, number]);
    })
    .filter((c): c is [number, number] => c !== null)
    .sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  let from = 0;
  for (const [a, b] of cuts) {
    if (a > from) out.push([from, Math.min(a, face.len)]);
    from = Math.max(from, b);
  }
  if (face.len > from) out.push([from, face.len]);
  return out.filter(([a, b]) => b - a > 1);
}

/**
 * An air-conditioner high on a wall of each living room and bedroom that
 * has none: as near its window as it can be, never over a door, a window or
 * a curtain's track, clear of the corners and of anything that stands as
 * tall as it hangs.
 */
function aircons(site: Site): void {
  const W = 880;
  const D = 200;
  for (const room of site.plan.rooms) {
    const kind = roomKind(room);
    if ((kind !== 'living' && kind !== 'bedroom') || site.has('aircon', room)) continue;
    const wins = site.plan.openings.filter((o) => o.type === 'window').map((o) => ({ o, w: windowIn(site, o) })).filter((x) => x.w?.room === room);
    const main = wins.sort((p, q) => q.o.w - p.o.w)[0]?.w?.at ?? centroid(room.poly);
    let best: { it: Item; score: number } | null = null;
    for (const face of site.faces(room)) {
      for (const [a, b] of blank(face, () => 150)) {
        for (let s = a + W / 2; s <= b - W / 2; s += 50) {
          if (s < W / 2 + 150 || s > face.len - W / 2 - 150) continue;
          const p = site.at(face, s, 0);
          const it: Item = { kind: 'aircon', x: Math.round(p[0]), y: Math.round(p[1]), face: face.face };
          const shape = footprint(it)[0];
          if (site.bodies.some((x) => x.id !== face.wall.id && overlap(shape, x.body) > TOUCH)) continue;
          if (site.items.some((o) => topOf(o, site.H) > 2150 && (o.kind === 'curtain' ? [curtainShape(o)] : site.shapesOf(o)).some((t) => overlap(shape, t) > TOUCH))) continue;
          const front = site.at(face, s, D + 300);
          if (!pointInPoly(front[0], front[1], room.poly)) continue;
          const score = Math.hypot(p[0] - main[0], p[1] - main[1]);
          if (!best || score < best.score) best = { it, score };
        }
      }
    }
    if (best) site.add(best.it);
  }
}

/** The wall a curtain takes, rail and stacks, from the face out. */
function curtainShape(it: Item): Poly {
  const w = it.w ?? 0;
  const l = Number(it.opts?.lReach ?? 0) + (it.opts?.l ? 30 : 0);
  const r = Number(it.opts?.rReach ?? 0) + (it.opts?.r ? 30 : 0);
  return localRect(it, -w / 2 - l, w / 2 + r, 0, 150);
}

/**
 * A built-in wardrobe in each bedroom that has none, as wide as the longest
 * blank wall allows up to 2.4 m: never in front of a window, clear of the
 * door's swing, of the furniture there, and with room in front to open it.
 */
function wardrobes(site: Site): void {
  const D = 600;
  for (const room of site.plan.rooms) {
    if (roomKind(room) !== 'bedroom' || site.has('wardrobe', room)) continue;
    // A bedroom furnished as something else, a study say, is left as its layout has it.
    const furnished = site.items.filter((it) => !OFF_FLOOR.has(it.kind) && pointInPoly(it.x, it.y, room.poly));
    if (furnished.length && !furnished.some((it) => it.kind === 'bed')) continue;
    const found: { it: Item; score: number }[] = [];
    for (const face of site.faces(room)) {
      for (const [a, b] of blank(face, (o) => (o.type === 'window' ? 0 : 100))) {
        const run = b - a;
        if (run < 900) continue;
        const widths = new Set([Math.min(2400, Math.floor(run / 50) * 50)]);
        for (let w = 2400; w >= 900; w -= 300) if (w <= run) widths.add(w);
        for (const w of widths) {
          for (const [s, flush] of [[a + w / 2, a < 1], [b - w / 2, b > face.len - 1], [(a + b) / 2, false]] as const) {
            const p = site.at(face, s, D / 2 + 1);
            const it: Item = { kind: 'wardrobe', x: Math.round(p[0]), y: Math.round(p[1]), face: face.face, w, d: D, solid: true };
            const use = localRect(it, -w / 2, w / 2, D / 2, D / 2 + 550);
            if (!site.clear(room, footprint(it), [use]) || site.underMounted(footprint(it)[0], site.H)) continue;
            found.push({ it, score: w + (flush ? 250 : 0) });
          }
        }
      }
    }
    site.addFirstWalkable(found);
  }
}

/** Candidates for a floor piece of w by d against every blank stretch of a room's walls, every 50 mm. */
function againstWalls(site: Site, room: Room, margin: (o: Opening) => number | null, w: number, d: number, make: (p: Pt, face: WallFace, s: number) => Item | null): Item[] {
  const out: Item[] = [];
  for (const face of site.faces(room)) {
    for (const [a, b] of blank(face, margin)) {
      for (let s = a + w / 2; s <= b - w / 2 + 0.5; s += 50) {
        const it = make(site.at(face, s, d / 2 + 1), face, s);
        if (it) out.push(it);
      }
    }
  }
  return out;
}

const round = (p: Pt): Pt => [Math.round(p[0]), Math.round(p[1])];

/** A front-loading washing machine in the service yard, or the kitchen if there is no yard, into a corner. */
function washers(site: Site): void {
  if (site.items.some((it) => it.kind === 'washer')) return;
  const room = site.plan.rooms.find((r) => roomKind(r) === 'yard') ?? site.plan.rooms.find((r) => roomKind(r) === 'kitchen');
  if (!room) return;
  const corners = clearPoly(site.plan, room);
  const found: { it: Item; score: number }[] = [];
  // It may stand under a window whose sill clears it, and goes into a corner.
  for (const it of againstWalls(site, room, (o) => (o.type === 'window' && (o.sill ?? 0) >= 850 ? null : 100), 600, 600, (p, face) => {
    const [x, y] = round(p);
    return { kind: 'washer', x, y, face: face.face, w: 600, d: 600, solid: true };
  })) {
    if (!site.clear(room, footprint(it), [localRect(it, -300, 300, 300, 750)]) || site.underMounted(footprint(it)[0], 1100)) continue;
    found.push({ it, score: -Math.min(...corners.map(([x, y]) => Math.hypot(it.x - x, it.y - y))) });
  }
  site.addFirstWalkable(found);
}

/** A shoe cabinet just inside the front door, clear of its swing, as near the door as it fits. */
function shoeCabinets(site: Site): void {
  if (site.items.some((it) => it.kind === 'shoeCabinet')) return;
  const door = frontDoor(site);
  const room = door && site.roomAt(door.inside[0], door.inside[1]);
  if (!door || !room) return;
  const found: { it: Item; score: number }[] = [];
  for (const w of [1000, 800, 600]) {
    for (const it of againstWalls(site, room, () => 100, w, 350, (p, face) => {
      const [x, y] = round(p);
      return { kind: 'shoeCabinet', x, y, face: face.face, w, d: 350, solid: true };
    })) {
      const far = Math.hypot(it.x - door.inside[0], it.y - door.inside[1]);
      if (far > 3200 || !site.clear(room, footprint(it), [localRect(it, -w / 2, w / 2, 175, 600)]) || site.underMounted(footprint(it)[0], 1200)) continue;
      found.push({ it, score: w / 2 - far });
    }
  }
  site.addFirstWalkable(found);
}

/** The middle of the doorway into a room, or its label where it has none. */
function doorOf(site: Site, room: Room): Pt {
  for (const o of site.plan.openings) {
    if (o.type === 'window') continue;
    const f = site.frames.get(o.wall);
    if (!f) continue;
    for (const s of [1, -1]) {
      const p = onWall(f, o.at + o.w / 2, s * (f.wall.t / 2 + 150));
      if (pointInPoly(p[0], p[1], room.poly)) return p;
    }
  }
  return room.label ?? centroid(room.poly);
}

/**
 * A WC and a basin in a bathroom that has neither: the WC against the wall
 * farthest from the door with room either side of it, the basin nearer the
 * door; and a shower screen across the far end when the room is long enough
 * to stand a shower in it.
 */
function bathrooms(site: Site): void {
  for (const room of site.plan.rooms) {
    // A bathroom whose layout lists its WC or its basin is fitted as the layout has it: in a 1970s flat the bath has a basin and the WC is a room of its own.
    if (roomKind(room) !== 'bath' || site.has('wc', room) || site.has('vanity', room)) continue;
    const door = doorOf(site, room);
    const wet = (o: Opening) => (o.type === 'window' && (o.sill ?? 0) >= 1200 ? null : 100);
    const wcs: { it: Item; score: number }[] = [];
    for (const it of againstWalls(site, room, wet, 760, 700, (p, face) => {
      const [x, y] = round(p);
      return { kind: 'wc', x, y, face: face.face, w: 400, d: 700, solid: true };
    })) {
      if (!site.clear(room, [localRect(it, -380, 380, -350, 350)], [localRect(it, -300, 300, 350, 750)])) continue;
      wcs.push({ it, score: Math.hypot(it.x - door[0], it.y - door[1]) });
    }
    const wc = site.addFirstWalkable(wcs);
    if (!wc) continue;
    const keep = localRect(wc, -380, 380, -350, 750);
    const basins: { it: Item; score: number }[] = [];
    for (const it of againstWalls(site, room, wet, 600, 460, (p, face) => {
      const [x, y] = round(p);
      return { kind: 'vanity', x, y, face: face.face, w: 600, d: 460, solid: true };
    })) {
      if (overlap(footprint(it)[0], keep) > TOUCH || !site.clear(room, footprint(it), [localRect(it, -300, 300, 230, 650)])) continue;
      basins.push({ it, score: -Math.hypot(it.x - door[0], it.y - door[1]) });
    }
    site.addFirstWalkable(basins);
  }
}

/**
 * A kitchen counter where a kitchen has none: along the longest blank run of
 * wall, 600 deep and up to 3 m long, its sink under the window if one looks
 * over it, the hob at the other end, wall cabinets where no window is; and a
 * fridge beside it, against a wall, with room to open it.
 */
function kitchens(site: Site): void {
  for (const room of site.plan.rooms) {
    if (roomKind(room) !== 'kitchen' || site.has('counter', room)) continue;
    const found: { it: Item; score: number }[] = [];
    for (const face of site.faces(room)) {
      const { ex } = AXES[face.face];
      const sign = Math.sign(face.dir[0] * ex[0] + face.dir[1] * ex[1]) || 1;
      for (const [a, b] of blank(face, (o) => (o.type === 'window' && (o.sill ?? 0) >= 900 ? null : 100))) {
        const run = Math.floor(Math.min(3000, b - a) / 50) * 50;
        if (run < 1500) continue;
        for (const s of [a + run / 2, b - run / 2]) {
          const p = round(site.at(face, s, 301));
          // Where along the counter a window looks over it, in the counter's own measure from its middle.
          const win = face.gaps.find((g) => g.o.type === 'window' && g.s1 > s - run / 2 + 350 && g.s0 < s + run / 2 - 350);
          const sink = Math.max(-run / 2 + 350, Math.min(run / 2 - 350, win ? ((win.s0 + win.s1) / 2 - s) * sign : -run / 2 + run * 0.3));
          const hob = sink < 0 ? run / 2 - 450 : -run / 2 + 450;
          const opts: Record<string, number | boolean> = { sink: Math.round((sink / run) * 1000) / 1000 };
          if (Math.abs(hob - sink) >= 750) opts.hob = Math.round(((hob + run / 2) / run) * 1000) / 1000;
          if (!win) opts.upper = true;
          const it: Item = { kind: 'counter', x: p[0], y: p[1], face: face.face, w: run, d: 600, solid: true, opts };
          if (!site.clear(room, footprint(it), [localRect(it, -run / 2, run / 2, 300, 1050)])) continue;
          // Wall cabinets cannot go under a vent or an air-conditioner; the counter alone can.
          if (opts.upper && site.underMounted(footprint(it)[0], 2320)) delete opts.upper;
          found.push({ it, score: run + (win ? 400 : 0) });
        }
      }
    }
    const counter = site.addFirstWalkable(found);
    if (!counter || site.has('fridge', room)) continue;
    const near = local(counter, 0, 0);
    const fridges: { it: Item; score: number }[] = [];
    for (const it of againstWalls(site, room, () => 100, 700, 700, (p, face) => {
      const [x, y] = round(p);
      return { kind: 'fridge', x, y, face: face.face, w: 700, d: 700, solid: true };
    })) {
      if (!site.clear(room, footprint(it), [localRect(it, -350, 350, 350, 1000)]) || site.underMounted(footprint(it)[0], 1800)) continue;
      fridges.push({ it, score: -Math.hypot(it.x - near[0], it.y - near[1]) });
    }
    site.addFirstWalkable(fridges);
  }
}

/** The floor taken by the stacks of a curtain that reach the floor. */
function curtainFloor(it: Item): Poly[] {
  const w = it.w ?? 0;
  const out: Poly[] = [];
  for (const [side, key] of [[-1, 'l'], [1, 'r']] as const) {
    const sw = Number(it.opts?.[key] ?? 0);
    if (!sw || Number(it.opts?.[`${key}Hem`] ?? 0) > 100) continue;
    const reach = Number(it.opts?.[`${key}Reach`] ?? 0);
    const x0 = side < 0 ? -w / 2 - reach : w / 2 + reach - sw;
    out.push(localRect(it, x0 - 20, x0 + sw + 20, 0, 160));
  }
  return out;
}

/**
 * The standing fan nearly every flat here has, whatever its air-conditioning:
 * one, in a corner of the main bedroom, or another bedroom, or the living
 * room, clear of the furniture, the doors and the curtains, facing the room.
 */
function standingFans(site: Site): void {
  if (site.items.some((it) => it.kind === 'standingFan')) return;
  const main = (r: Room) => (/main|master|\bmbr\b/i.test(`${r.id} ${r.name}`) ? 0 : 1);
  const rooms = [
    ...site.plan.rooms.filter((r) => roomKind(r) === 'bedroom').sort((a, b) => main(a) - main(b)),
    ...site.plan.rooms.filter((r) => roomKind(r) === 'living')
  ];
  const hangings = site.items.filter((it) => it.kind === 'curtain').flatMap(curtainFloor);
  for (const room of rooms) {
    const corners = clearPoly(site.plan, room);
    // Of the corners that are free, the one nearest a window, where a fan is usually set.
    const wins = site.plan.openings.filter((o) => o.type === 'window').map((o) => windowIn(site, o)).filter((w) => w?.room === room).map((w) => w!.at);
    const found: { it: Item; score: number }[] = [];
    for (const it of againstWalls(site, room, () => 100, 400, 400, (p, face) => {
      const [x, y] = round(p);
      return { kind: 'standingFan', x, y, face: face.face, w: 400, d: 400, solid: true };
    })) {
      const corner = Math.min(...corners.map(([x, y]) => Math.hypot(it.x - x, it.y - y)));
      if (corner > 650) continue;
      const shape = footprint(it)[0];
      if (!site.clear(room, [shape], [localRect(it, -200, 200, 200, 480)]) || hangings.some((h) => overlap(h, shape) > TOUCH)) continue;
      const light = wins.length ? Math.min(...wins.map(([x, y]) => Math.hypot(it.x - x, it.y - y))) : 0;
      found.push({ it, score: -corner - 0.1 * light });
    }
    if (site.addFirstWalkable(found)) return;
  }
}

/**
 * Derives the fittings the plan leaves out. Pure: the same plan always gets
 * the same fittings. A mirrored plan gets them by the same rules, which
 * mostly, though not always, puts them in the mirrored places.
 */
export function deriveFixtures(plan: Plan): Item[] {
  const site = new Site(plan);
  const before = site.items.length;
  // Floor pieces first, tallest and largest first; then what hangs on the walls clear of them; then the ceilings.
  kitchens(site);
  bathrooms(site);
  wardrobes(site);
  washers(site);
  shoeCabinets(site);
  curtains(site);
  standingFans(site);
  aircons(site);
  ceilings(site, lightsOf(plan));
  return site.items.slice(before);
}

/** The plan as it is built: its own items and the fittings derived from it, and a light in every room. */
export function withFixtures(plan: Plan): Plan {
  return { ...plan, items: [...plan.items, ...deriveFixtures(plan)], lights: lightsOf(plan) };
}
