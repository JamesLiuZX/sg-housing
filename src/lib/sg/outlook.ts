import type { XY } from '../data/types';
import { frameOf, pointInPoly } from '../plan/geometry';
import type { Opening, Plan, Room } from '../plan/types';
import { NEAR, entry, floorHeight, type Building, type ShadeScene } from './shade';
import { compassPoint } from './solar';

/**
 * What each window of a flat looks at, and which way each faces.
 *
 * Two of the first things anyone here asks of a flat, after the afternoon
 * sun: is it facing another block, and which way does it face. Listings
 * answer "unblocked view" and "good facing", with nothing to check them
 * against. Blk has the flat's block as HDB surveyed it, the HDB buildings
 * round it with their storeys, the storey and side the flat is on, and the
 * layout's windows and door, so it can state both as facts:
 *
 *   const view = outlookOf(scene, plan, storey);   // scene: sg/shade.ts shadeScene
 *   view.windows[0].ahead.stop                     // what straight out meets: building, metres, how far above eye level
 *   findingsOf(view.windows[0], plan, view)        // "Looks at Blk 440C, 51 m away: 40 storeys, 15 above this one."
 *
 * A window is looked out of from eye level, EYE above the flat's floor,
 * along level lines of sight straight out and up to FAN degrees either side,
 * one every STEP. Each line meets the buildings the shade is worked out from
 * (shade.ts): the HDB buildings within REACH of the block and in its postal
 * sector, at the heights the model draws them, and the flat's own block. A
 * building that rises above eye level stops the line; one lower than eye
 * level is looked over. Nothing else is counted: trees, buildings that are
 * not HDB's, and anything across a sector boundary. So an open line is open
 * "among the blocks Blk has", never "unblocked".
 *
 * The flat's own block is counted as shade.ts counts it: within NEAR of the
 * flat's plan the typical layout stands in for the real facade, so the block
 * there is the flat itself. A line that is still inside the block's
 * footprint once it leaves that zone runs back into the block, where the
 * typical layout and the real one part: what it looks onto there is not
 * known, and is said so. A line that leaves the block and meets it again
 * meets the block's own wing.
 *
 * A neighbour whose storeys are not on HDB's record stands at the model's
 * estimate, and every answer that rests on it is marked `guess`.
 */

const DEG = Math.PI / 180;

/** Eyes of a person standing at the window, metres above the floor. */
export const EYE = 1.5;
/** Lines of sight are drawn up to this many degrees either side of straight out. */
export const FAN = 30;
/** Degrees between lines of sight. */
export const STEP = 1;
/** Metres: the block index lists the HDB buildings within this distance of the block (data/blocks.ts, its default radius). */
export const REACH = 150;
/** Metres: a building with floors at the flat's height this near can see in, and the findings say how near. */
export const CLOSE = 60;
/** Within this many degrees, the building in front is said to fill the view (of the 2 × FAN drawn). */
const FILLS = 54;
/** And its top stands at least this many degrees above eye level: no sky over it through the window. */
const FILLS_UP = 20;
/** Over this many degrees of the view, it takes up most of it. */
const MOST = 36;

// ── Lines of sight ─────────────────────────────────────────────────────────

/** Where a line of sight meets a building. */
export interface Meet {
  b: Building;
  /** Metres from the window to the building's footprint along the line. */
  at: number;
  /** How far its top stands above eye level, metres; zero or less when the line passes over it. */
  rise: number;
}

/** One level line of sight from a window. */
export interface Sightline {
  /** Degrees off straight out, negative to the left and positive to the right of a person looking out. */
  off: number;
  /** Compass bearing it runs on, degrees. */
  bearing: number;
  /** The first building along it that rises above eye level within REACH: what the eye meets. Null when it meets none. */
  stop: Meet | null;
  /** The buildings it passes over before that, lower than eye level, nearest first. */
  over: Meet[];
  /** It runs back into the flat's own block, where the typical layout may not match the real one: what it meets is not known. */
  inside: boolean;
  /** The answer would change with a neighbour's estimated height. */
  guess: boolean;
}

/** A building as one window sees it, across the whole fan of lines. */
export interface Seen {
  b: Building;
  /** Degrees of the view it takes up above eye level. */
  wide: number;
  /** Nearest point of it within the view, metres. */
  near: number;
  /** Its top, metres above eye level. */
  rise: number;
  /** Highest its top stands above eye level as the window sees it, degrees. */
  up: number;
  /** Mostly to the left (-1), ahead (0) or to the right (1) of straight out. */
  side: -1 | 0 | 1;
  /** The lowest storey of the flat's block from which the eye clears it; null when no storey of the block does. */
  clears: number | null;
}

/** What one window looks at. */
export interface WindowOutlook {
  /** The opening's id in the plan. */
  id: string;
  room: string;
  /** Compass bearing straight out, degrees. */
  bearing: number;
  /** Where the window is: metres east and north of the block's centroid. */
  at: XY;
  /** Eye level at the window, metres above the ground. */
  eye: number;
  /** Lines of sight, left to right: -FAN to FAN degrees off straight out. */
  lines: Sightline[];
  /** Straight out. */
  ahead: Sightline;
  /** The buildings above eye level, the one taking up the most of the view first. */
  seen: Seen[];
  /** Degrees of the view (of 2 × FAN) with no building above eye level among those Blk has. */
  open: number;
  /** Degrees of the view that run back into the block. */
  inside: number;
  /** Opens onto the common corridor or access balcony (onCorridor). */
  corridor: boolean;
  /** Some of the answer rests on a neighbour's estimated height. */
  guess: boolean;
}

export interface Outlook {
  storey: number;
  /** Floor of the flat, metres above the ground. */
  floor: number;
  /** The flat's own block, as the scene has it. */
  own: Building;
  windows: WindowOutlook[];
}

/** Lines are left to right; the one in the middle is straight out. */
const OFFS = Array.from({ length: (2 * FAN) / STEP + 1 }, (_, i) => -FAN + i * STEP);
const MID = FAN / STEP;

function sightline(scene: ShadeScene, p: readonly [number, number, number], bearing: number, off: number): Sightline {
  const az = (bearing + off) * DEG;
  const ux = Math.sin(az);
  const uy = Math.cos(az);
  const out: Sightline = { off, bearing: (((bearing + off) % 360) + 360) % 360, stop: null, over: [], inside: false, guess: false };
  const hits: Meet[] = [];
  for (const ob of scene.obstacles) {
    // The quick test: a line that misses the circle round the footprint, or meets it only past REACH, misses the building.
    const dx = ob.cx - p[0];
    const dy = ob.cy - p[1];
    const along = dx * ux + dy * uy;
    if (along < -ob.r || along - ob.r > REACH) continue;
    if (dx * dx + dy * dy - along * along > ob.r * ob.r) continue;
    const t0 = ob.b.own ? scene.exit(p, ux, uy) : 0;
    const t = entry(ob, p[0], p[1], ux, uy, t0);
    if (ob.b.own && t === t0) {
      out.inside = true;
      return out;
    }
    if (t <= REACH) hits.push({ b: ob.b, at: t, rise: ob.b.top - p[2] });
  }
  hits.sort((a, b) => a.at - b.at);
  for (const h of hits) {
    if (h.rise > 0) {
      out.stop = h;
      break;
    }
    out.over.push(h);
  }
  out.guess = (!!out.stop && !out.stop.b.known) || out.over.some((m) => !m.b.known);
  return out;
}

/** The lowest storey, of a block of `storeys`, from which a person at the window sees over a top `top` metres up; null when none does. */
export function clearsFrom(top: number, storeys: number): number | null {
  for (let s = 2; s <= storeys; s++) if (floorHeight(s) + EYE > top) return s;
  return null;
}

/**
 * What each window of a placed flat looks at, from `storey`. `scene` is the
 * flat in its block (shade.ts shadeScene); a scene with nothing placed round
 * the flat (openScene, the typical flat) has nothing to look at, and gives null.
 */
export function outlookOf(scene: ShadeScene, plan: Plan, storey: number): Outlook | null {
  const own = scene.buildings.find((b) => b.own);
  if (!scene.placed || !own) return null;
  const floor = floorHeight(storey);
  const eye = floor + EYE;
  const windows: WindowOutlook[] = [];
  for (const w of scene.windows) {
    if (!w.points.length) continue;
    const e = w.points.reduce((t, q) => t + q[0], 0) / w.points.length;
    const n = w.points.reduce((t, q) => t + q[1], 0) / w.points.length;
    const p = [e, n, eye] as const;
    const lines = OFFS.map((off) => sightline(scene, p, w.aspect.bearing, off));
    const per = new Map<string, { b: Building; lines: Sightline[] }>();
    for (const l of lines) {
      if (!l.stop) continue;
      const k = l.stop.b.postal;
      const s = per.get(k) ?? { b: l.stop.b, lines: [] };
      s.lines.push(l);
      per.set(k, s);
    }
    const share = (count: number) => (count / lines.length) * 2 * FAN;
    const seen: Seen[] = [...per.values()]
      .map(({ b, lines: ls }): Seen => {
        const near = Math.min(...ls.map((l) => l.stop!.at));
        const rise = ls[0].stop!.rise;
        const mean = ls.reduce((t, l) => t + l.off, 0) / ls.length;
        return {
          b,
          wide: share(ls.length),
          near,
          rise,
          up: Math.max(...ls.map((l) => Math.atan2(l.stop!.rise, l.stop!.at))) / DEG,
          side: Math.abs(mean) <= FAN / 3 ? 0 : mean < 0 ? -1 : 1,
          clears: clearsFrom(b.top, own.storeys)
        };
      })
      .sort((a, b) => b.wide - a.wide || a.near - b.near);
    windows.push({
      id: w.id,
      room: w.room,
      bearing: w.aspect.bearing,
      at: [e, n],
      eye,
      lines,
      ahead: lines[MID],
      seen,
      open: share(lines.filter((l) => !l.stop && !l.inside).length),
      inside: share(lines.filter((l) => l.inside).length),
      corridor: onCorridor(plan, plan.openings.find((o) => o.id === w.id)),
      guess: lines.some((l) => l.guess)
    });
  }
  return { storey, floor, own, windows };
}

// ── The common corridor ────────────────────────────────────────────────────

/** Points across a window, as shares of its width, and how far beyond the wall's outer face they are tested, mm. */
const ACROSS = [0.1, 0.3, 0.5, 0.7, 0.9];
const BEYOND = 300;

/** The floor outside the flat that neighbours walk along: the plan's common corridor or access balcony (plan/types.ts Slab). */
function corridorSlab(id: string): boolean {
  return /corridor|access/i.test(id);
}

/**
 * Whether a window opens onto the common corridor or access balcony that
 * neighbours walk along: most of the ground just outside its glass is the
 * corridor the plan draws. Older corridor flats have bedroom and living room
 * windows on it; a flat off a lift lobby has none.
 */
export function onCorridor(plan: Plan, o: Opening | undefined): boolean {
  if (!o || o.type !== 'window') return false;
  const wall = plan.walls.find((w) => w.id === o.wall);
  const slabs = plan.slabs.filter((s) => corridorSlab(s.id));
  if (!wall || !slabs.length) return false;
  const f = frameOf(wall);
  // Outward is whichever side of the wall is not the room the window lights (solar.ts windowAspects).
  const room = plan.rooms.find((r) => r.id === o.room);
  const mid = o.at + o.w / 2;
  const mx = wall.a[0] + f.dx * mid;
  const my = wall.a[1] + f.dy * mid;
  const inward = room && pointInPoly(mx + f.nx * 400, my + f.ny * 400, room.poly) ? 1 : -1;
  const reach = wall.t / 2 + BEYOND;
  let on = 0;
  for (const u of ACROSS) {
    const a = o.at + o.w * u;
    const x = wall.a[0] + f.dx * a - f.nx * inward * reach;
    const y = wall.a[1] + f.dy * a - f.ny * inward * reach;
    if (slabs.some(({ rect: [x0, y0, x1, y1] }) => x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && y >= Math.min(y0, y1) && y <= Math.max(y0, y1))) on++;
  }
  return on / ACROSS.length >= 0.5;
}

/** The ids of the windows that open onto the common corridor, in the plan's order. */
export function corridorWindows(plan: Plan): string[] {
  return plan.openings.filter((o) => onCorridor(plan, o)).map((o) => o.id);
}

// ── Facing ─────────────────────────────────────────────────────────────────

/** A compass bearing as it is shown: whole degrees and the point of the compass. */
export interface Bearing {
  deg: number;
  /** "NNW". */
  point: string;
}

export function bearingOf(deg: number): Bearing {
  const d = ((Math.round(deg) % 360) + 360) % 360;
  return { deg: d, point: compassPoint(d) };
}

/** Which way a plan direction (x right, y down) looks, with plan-up at compass bearing `north`. */
function compass(north: number, ox: number, oy: number): number {
  return (north + Math.atan2(ox, -oy) / DEG + 360) % 360;
}

/** The rooms a person looks out of, in the order they are asked about: living, bedrooms and study, kitchen and dining. */
export function lookedOut(room: Room): number {
  const n = room.name;
  if (/living/i.test(n)) return 0;
  if (/bed|study/i.test(n)) return 1;
  if (/kitchen|dining/i.test(n)) return 2;
  return -1;
}

export interface RoomFacing {
  room: string;
  /** The room's windows, by the way they look out: its widest window's first, each bearing once. */
  faces: Bearing[];
}

/** Which way the windows of each room a person looks out of face, with plan-up at compass bearing `north`: living room first. */
export function roomFacings(plan: Plan, north: number): RoomFacing[] {
  const out: RoomFacing[] = [];
  const rooms = plan.rooms.filter((r) => lookedOut(r) >= 0).sort((a, b) => lookedOut(a) - lookedOut(b));
  for (const room of rooms) {
    const glass = plan.openings.filter((o) => o.type === 'window' && o.room === room.id).sort((a, b) => b.w - a.w);
    const faces: Bearing[] = [];
    for (const o of glass) {
      const wall = plan.walls.find((w) => w.id === o.wall);
      if (!wall) continue;
      const f = frameOf(wall);
      const mid = o.at + o.w / 2;
      const px = wall.a[0] + f.dx * mid;
      const py = wall.a[1] + f.dy * mid;
      const inward = pointInPoly(px + f.nx * 400, py + f.ny * 400, room.poly) ? 1 : -1;
      const b = bearingOf(compass(north, -f.nx * inward, -f.ny * inward));
      if (!faces.some((x) => x.deg === b.deg)) faces.push(b);
    }
    if (faces.length) out.push({ room: room.id, faces });
  }
  return out;
}

/** The main door, by the two ways it is said: the way a person faces walking out of it, and walking in. */
export interface DoorFacing {
  out: Bearing;
  in: Bearing;
}

/** The flat's main door: the door with the gate, else the door called the main one. */
function mainDoor(plan: Plan): Opening | null {
  return plan.openings.find((o) => o.type === 'door' && o.gate) ?? plan.openings.find((o) => o.type === 'door' && /main|front|entr/i.test(o.id)) ?? null;
}

/** Which way the main door faces, with plan-up at compass bearing `north`; null when the plan marks no main door. */
export function doorFacing(plan: Plan, north: number): DoorFacing | null {
  const door = mainDoor(plan);
  const wall = door && plan.walls.find((w) => w.id === door.wall);
  if (!door || !wall) return null;
  const f = frameOf(wall);
  const mid = door.at + door.w / 2;
  const px = wall.a[0] + f.dx * mid;
  const py = wall.a[1] + f.dy * mid;
  // Out is the side of the wall away from the flat.
  const left = pointInPoly(px + f.nx * 400, py + f.ny * 400, plan.outline);
  const s = left ? -1 : 1;
  const out = compass(north, f.nx * s, f.ny * s);
  return { out: bearingOf(out), in: bearingOf(out + 180) };
}

// ── In words ───────────────────────────────────────────────────────────────

/** "WNW" as it is said: "west-north-west". */
const SAID: Record<string, string> = {
  N: 'north',
  NNE: 'north-north-east',
  NE: 'north-east',
  ENE: 'east-north-east',
  E: 'east',
  ESE: 'east-south-east',
  SE: 'south-east',
  SSE: 'south-south-east',
  S: 'south',
  SSW: 'south-south-west',
  SW: 'south-west',
  WSW: 'west-south-west',
  W: 'west',
  WNW: 'west-north-west',
  NW: 'north-west',
  NNW: 'north-north-west'
};

/**
 * A finding as the screen sets it: each figure held on the line with its
 * unit ("51 m", "40 storeys") and a block's number with "Blk", so a narrow
 * line never breaks between them. Text that leaves the app stays plain.
 */
export function unbroken(s: string): string {
  return s.replace(/(\d) (?=(?:m|storeys?|decks?|floors?)\b)/g, '$1 ').replace(/\bBlk (?=\w)/g, 'Blk ');
}

/** "NNW, 328°"; with `spoken`, "north-north-west (328°)". */
export function bearingWords(b: Bearing, spoken = false): string {
  return spoken ? `${SAID[b.point] ?? b.point} (${b.deg}°)` : `${b.point}, ${b.deg}°`;
}

function capital(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** A room as a sentence names it: "the living room", "bedroom 2", "the master bedroom". */
export function roomWords(name: string): string {
  // WC stays an abbreviation in a sentence: "the WC", "the bath/WC 2".
  const n = name.toLowerCase().replace(/\bwc\b/g, 'WC');
  if (/^living( room)?$/.test(n)) return 'the living room';
  if (n === 'living/dining') return 'the living and dining room';
  if (n === 'kitchen/dining') return 'the kitchen and dining room';
  if (/^bedroom \d+$/.test(n)) return n;
  return `the ${n}`;
}

/** "Bedroom 2's", "The living room's". */
function whose(name: string): string {
  return `${capital(roomWords(name))}'s`;
}

/** "The living room's window", or "One of the living room's windows" when the room has more than one. */
function windowWords(plan: Plan, room: string, name: string): string {
  const glass = plan.openings.filter((o) => o.type === 'window' && o.room === room).length;
  return glass > 1 ? `One of ${roomWords(name)}'s windows` : `${whose(name)} window`;
}

/** A building as a finding names it: "Blk 440C", "the car park at Blk 440", "the block's own wing". */
export function buildingWords(b: Building): string {
  if (b.own) return "the block's own wing";
  if (b.kind === 'carpark') return `the car park at Blk ${b.blk}`;
  return `Blk ${b.blk}`;
}

/** Metres as a finding gives them: whole metres, never less than 1. */
export function metres(m: number): number {
  return Math.max(1, Math.round(m));
}

/**
 * Nearer than this to the window, metres, a neighbour stands against the
 * block: the typical layout's facade there may sit a metre or two from the
 * real one (shade.ts NEAR), so a distance would be false precision.
 */
export const AGAINST = NEAR;

/** "51 m away", or "right outside, against the block" when it is nearer than AGAINST. */
function away(m: number): string {
  return m < AGAINST ? 'right outside, against the block' : `${metres(m)} m away`;
}

/**
 * "40 storeys", "3 decks", saying so when the storeys are the model's
 * estimate: "12 storeys (height estimated)", or inside brackets already,
 * "12 storeys, height estimated".
 */
function heightWords(b: Building, bracketed = false): string {
  const n = b.storeys;
  const unit = b.kind === 'carpark' ? (n === 1 ? 'deck' : 'decks') : n === 1 ? 'storey' : 'storeys';
  return `${n} ${unit}${b.known ? '' : bracketed ? ', height estimated' : ' (height estimated)'}`;
}

/** How a building's height compares with the flat's storey, for a building that rises above eye level. */
function againstWords(b: Building, storey: number): string {
  if (b.own || b.kind === 'carpark') return '';
  const above = b.storeys - storey;
  if (above > 0) return `, ${above} above this one`;
  return ', as high as this one';
}

/** The tallest of the buildings a line passes over. */
function tallest(over: readonly Meet[]): Meet | null {
  return over.reduce<Meet | null>((t, m) => (!t || m.b.top > t.b.top ? m : t), null);
}

/** What one window's findings come to, in plain words. */
export interface Findings {
  /** One short line, for the walk pin: "Looks at Blk 440C, 51 m away". */
  short: string;
  /** What straight out meets, and how much of the view it takes up. */
  ahead: string;
  /** How much of the view is open, and from which storey up the view would clear what is in front. Empty when there is nothing to add. */
  spread: string;
  /** How near flats at this height are, when something with floors at this height stands within CLOSE. Empty otherwise. */
  privacy: string;
  /** When the window opens onto the common corridor: "Bedroom 2's window opens onto the common corridor." Empty otherwise. */
  corridor: string;
}

/** "Blk 441B, 110 m away, takes up a third of the view, on the right." */
function takesUp(s: Seen): string {
  const where = s.side < 0 ? ', on the left' : s.side > 0 ? ', on the right' : '';
  const off = s.near < AGAINST ? 'against the block' : `${metres(s.near)} m away`;
  return `${capital(buildingWords(s.b))}, ${off}, takes up ${share(s.wide)} of the view${where}.`;
}

/** "a third", "half", from a share of the view. */
function share(deg: number): string {
  const f = deg / (2 * FAN);
  if (f >= 0.95) return 'all';
  if (f >= 0.7) return 'most';
  if (f >= 0.6) return 'two thirds';
  if (f >= 0.45) return 'half';
  if (f >= 0.3) return 'a third';
  if (f >= 0.2) return 'a quarter';
  return 'a little';
}

/**
 * The plain findings for one window of the outlook, as a buyer would want
 * them: what stands in front and how far, how tall against this storey,
 * how much sky, how near people at the same height are, and the corridor.
 */
export function findingsOf(w: WindowOutlook, plan: Plan, view: Outlook): Findings {
  const room = plan.rooms.find((r) => r.id === w.room);
  const name = room?.name ?? w.room;
  const corridor = w.corridor ? `${windowWords(plan, w.room, name)} opens onto the common corridor.` : '';
  const a = w.ahead;
  const main = w.seen[0] ?? null;

  let short: string;
  let ahead: string;
  let spread = '';
  if (a.inside) {
    short = 'Looks back into the block';
    ahead = `It looks back into Blk ${view.own.blk}. What is there (a corridor, an air well, another flat) depends on the real layout, which Blk does not have.`;
  } else if (a.stop) {
    const b = a.stop.b;
    const s = w.seen.find((x) => x.b.postal === b.postal)!;
    if (b.own) {
      short = `Faces the block's own wing, ${away(s.near)}`;
      ahead = `It faces the block's own wing, ${away(s.near)}.`;
    } else {
      short = s.near < AGAINST ? `Looks at ${buildingWords(b)}, right outside` : `Looks at ${buildingWords(b)}, ${metres(s.near)} m away`;
      const how = b.kind === 'carpark' ? `: ${heightWords(b)}, its top above eye level` : `: ${heightWords(b)}${againstWords(b, view.storey)}`;
      ahead = `It looks at ${buildingWords(b)}, ${away(s.near)}${how}.`;
    }
    const fills = s.wide >= FILLS && s.up >= FILLS_UP;
    if (fills) ahead += ' It fills the view.';
    else if (s.wide >= MOST) ahead += ' It takes up most of the view.';
    const parts: string[] = [];
    if (!b.own) parts.push(s.clears === null ? `No storey of Blk ${view.own.blk} sees over it.` : `From storey ${s.clears} up, the view clears it.`);
    if (main && main.b.postal !== b.postal) parts.push(takesUp(main));
    if (!fills && w.open >= STEP) parts.push(`Open sky across ${share(w.open)} of the view among the blocks Blk has.`);
    spread = parts.join(' ');
  } else {
    const top = tallest(a.over);
    const over = top ? `, over ${top.b.own ? "the block's own roof" : `the roof of ${buildingWords(top.b)}`} (${heightWords(top.b, true)})` : '';
    short = `Open for ${REACH} m among the blocks Blk has`;
    ahead = `Open for at least ${REACH} m among the blocks Blk has${over}.`;
    if (main) spread = takesUp(main);
  }

  // People at the same height, near enough to see in: the distance, for the person to judge.
  let privacy = '';
  const near = a.inside ? null : (w.seen.filter((s) => s.near <= CLOSE).sort((x, y) => x.near - y.near)[0] ?? null);
  if (near) {
    const b = near.b;
    const what = b.own ? 'flats' : b.kind === 'carpark' ? 'decks' : b.kind === 'residential' ? 'flats' : 'floors';
    const who = `${capital(buildingWords(b))}${b.known ? '' : ' (height estimated)'}`;
    privacy = `${who} has ${what} at this height, ${away(near.near)}.`;
  }

  if (w.corridor) short = 'Opens onto the common corridor';
  return { short, ahead, spread, privacy, corridor };
}

/** A window's outlook for a room: its widest window looked out of. */
export function roomOutlook(view: Outlook, plan: Plan, room: string): WindowOutlook | null {
  const widest = plan.openings.filter((o) => o.type === 'window' && o.room === room).sort((a, b) => b.w - a.w);
  for (const o of widest) {
    const w = view.windows.find((x) => x.id === o.id);
    if (w) return w;
  }
  return null;
}

/**
 * How far a window sees straight out, in whole metres: to the nearest wall,
 * within the view, of the building in front, or REACH when nothing in front
 * rises above eye level among the blocks Blk has; null when the window looks
 * back into the block.
 */
export function aheadDistance(w: WindowOutlook): number | null {
  if (w.ahead.inside) return null;
  const b = w.ahead.stop?.b;
  if (!b) return REACH;
  return metres(w.seen.find((s) => s.b.postal === b.postal)?.near ?? w.ahead.stop!.at);
}

/** A room's outlook in brief, as the shortlist keeps it beside the flat. */
export interface Brief {
  /** Its widest window's finding in one short line: "Looks at Blk 440C, 51 m away". */
  line: string;
  /** How far it sees straight out (aheadDistance): metres, REACH when open, null when it looks back into the block. */
  m: number | null;
  /** Some of it rests on a neighbour's estimated height. */
  guess: boolean;
}

/** A room's outlook in brief; null for the typical flat (no outlook) or a room with no window. */
export function briefOf(view: Outlook | null, plan: Plan, room: string | null): Brief | null {
  const w = view && room ? roomOutlook(view, plan, room) : null;
  return w && view ? { line: findingsOf(w, plan, view).short, m: aheadDistance(w), guess: w.guess } : null;
}

/**
 * One question for the agent about the view, in the buyer's voice (for
 * share/questions.ts): what the living room's window looks at, and whether
 * that holds for the unit. "The living room looks at Blk 440C, about 51 m
 * away. Is that the view from this unit?" A window on the common corridor is
 * asked about as that. For the typical flat (`view` null) only what its
 * layout knows is said. Null when the flat has no room to look out of.
 */
export function viewQuestion(plan: Plan, view: Outlook | null): string | null {
  const main = roomFacings(plan, 0)[0];
  const room = main && plan.rooms.find((r) => r.id === main.room);
  if (!room) return null;
  const said = roomWords(room.name);
  const w = view ? roomOutlook(view, plan, room.id) : null;
  const widest = plan.openings.filter((o) => o.type === 'window' && o.room === room.id).sort((a, b) => b.w - a.w)[0];
  if (w ? w.corridor : onCorridor(plan, widest)) {
    const which = windowWords(plan, room.id, room.name);
    return `In this layout ${which[0].toLowerCase()}${which.slice(1)} opens onto the common corridor. Is that so in this unit?`;
  }
  if (!w) return `What does ${said} look out on? Is there a block in front, and how near?`;
  if (w.ahead.inside) return `What does ${said} look out on?`;
  const stop = w.ahead.stop;
  if (!stop) return `A model of the block shows no HDB block above eye level in front of ${said} within ${REACH} m. What does it look out on?`;
  const near = w.seen.find((s) => s.b.postal === stop.b.postal)?.near ?? stop.at;
  const off = near < AGAINST ? 'right outside' : `about ${metres(near)} m away`;
  // What stands in front is the model's reading of the block's footprints, so the letter says whose reading it is.
  return `In a model of the block, ${said} ${stop.b.own ? 'faces' : 'looks at'} ${buildingWords(stop.b)}, ${off}. Is that the view from this unit?`;
}
