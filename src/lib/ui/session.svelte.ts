import { Spring, prefersReducedMotion } from 'svelte/motion';
import { facadeFacing, facades, knownNeighbourHeights, type Block, type BlockFacts, type BlockLookup, type Facade, type ResaleSummary } from '../data';
import { storeyFor, type Storey } from '../arrive/paste';
import type { Lens } from '../engine/Viewer';
import { northForFacing } from '../plan/facing';
import { mirror } from '../plan/mirror';
import { templateById, templates, type Candidate, type Template } from '../plan/templates';
import type { Plan, Wall } from '../plan/types';
import { outlookOf, type Outlook } from '../sg/outlook';
import { openScene, roomsAt, shadeScene, shutWindows, sunDay, sunYear, windowsAt, type DaySun, type RoomDay, type ShadeScene } from '../sg/shade';
import { dayPath, sunAt, sunTimes, type SunDate } from '../sg/solar';
import { T0, T1 } from './arc';
import { keptLayout, layoutFor } from './candidates';
import { sideOf } from './params';
import { flatOptions, ok, salesAt, storeysAtLeast, storeysOf, threeOf, typesOnRecord, usualOption, usualStorey, type FlatOption } from './place';
import { facingOf, sunSummary } from './sunText';

/**
 * landing   the poster over the line-drawn plan, with the address search
 * opening   walls are rising; nothing can be pressed yet
 * block     the real block, to choose a storey, a side and a flat type
 * entering  the camera is pushing in from the block to the flat
 * leaving   and back out to the block
 * explore   the dollhouse, with the lens dial
 * walk      first person, inside the flat
 */
export type Stage = 'landing' | 'opening' | 'block' | 'entering' | 'leaving' | 'explore' | 'walk';

/** What can open in the sheet. One at a time. */
export type SheetName = 'share' | 'sales' | 'nearby' | 'year' | 'rule' | 'shortlist' | 'method' | 'view';

export interface SessionInit {
  lens?: Lens | null;
  minutes?: number | null;
  month?: number | null;
  bearing?: number | null;
  furnished?: boolean;
}

/** What a link asks for on arrival at a block. Anything left out gets a sensible first choice. */
export interface Arrival {
  storey?: number | null;
  /** Bearing of the side the living room faces. */
  side?: number | null;
  /** Which side, by its place in `sides`, when another faces the same way; used only if it faces `side` (params.ts sideOf). */
  face?: number | null;
  /** Where along the side the flat is, 0 to 1. */
  along?: number | null;
  /** "4 ROOM". */
  type?: string | null;
  /** The typical layout a link was made with, kept when it is one of the type chosen, so the flat sent is the flat seen. */
  layout?: string | null;
  mirrored?: boolean;
  /** The storey as a listing gives it ("11 to 15", "high floor"), placed in the block once its height is known; `storey` wins. */
  listed?: Storey | null;
  /** The asking price a listing gave, S$: `asking` from here. Left out, an arrival clears the last flat's. */
  asking?: number | null;
}

const YEAR = new Date().getFullYear();
/** Play sweeps the whole chart in this many seconds. */
const SWEEP_SECONDS = 14;
/** The typical flat: what the poster draws and the "walk a typical 4-room" path opens. */
const TYPICAL: Template = templateById('bto-4room-93') ?? templates[0];
/**
 * A block whose height is not on record is drawn at least this tall (and as
 * tall as its resales and any storey asked for show it to be), and its
 * height is not stated.
 */
export const STOREYS_UNKNOWN = 12;

/** An asking price, and the flat it was given for: its type and the storeys it is on. */
interface Asked {
  price: number;
  type: string | null;
  storeys: [number, number];
}

/** The storeys a listing puts its flat on, as a range in a block of `storeys`, the void deck below `lowest`. */
function listedStoreys(s: Storey, storeys: number, lowest: number): [number, number] {
  switch (s.kind) {
    case 'exact':
      return threeOf(s.storey);
    case 'range':
      return [s.from, s.to];
    case 'above':
      return [s.from + 1, Math.max(s.from + 1, storeys)];
    case 'band': {
      if (s.band === 'top') return [storeys, storeys];
      const third = (storeys - lowest + 1) / 3;
      const k = s.band === 'low' ? 0 : s.band === 'mid' ? 1 : 2;
      return [Math.round(lowest + k * third), Math.max(Math.round(lowest + k * third), Math.round(lowest + (k + 1) * third) - 1)];
    }
  }
}

/** The highest storey a listing names, to draw a block of unknown height at least that tall; 0 when it names none. */
function listedTop(s: Storey): number {
  return s.kind === 'exact' ? s.storey : s.kind === 'range' ? s.to : s.kind === 'above' ? s.from + 1 : 0;
}

/** A light spring for a tap that sends the sun across the sky, a firm one for a finger that is holding it. */
const GLIDE = { stiffness: 0.12, damping: 0.75 };
const HELD = { stiffness: 0.3, damping: 0.8 };

/**
 * Everything the interface knows, in one place. Components read it and call its
 * methods; App.svelte mirrors it into the engine. Nothing here touches the DOM
 * or the viewer, so the whole file is ordinary type-checked TypeScript.
 */
export class Session {
  stage = $state<Stage>('landing');
  lens = $state<Lens>('space');
  /** 0 to 11. The day is always the 21st, which makes June and December the solstices. */
  month = $state(5);
  /** Compass bearing that the top of the plan faces, degrees. */
  bearing = $state(0);
  furnished = $state(true);
  /** The asking price given (typed, or read from pasted listing text), and the flat it is for. See `asking`. */
  #asked = $state.raw<Asked | null>(null);
  /** The youngest buyer's age, if given in the Sales sheet, for the lease against 95. Kept for the visit and every flat in it; never saved, never sent. */
  buyerAge = $state<number | null>(null);
  /** The postal code of the parents' or children's home, as typed in the Sales sheet, for the grant's 4 km. Kept for the visit only; looked up as a search is. */
  kinPostal = $state('');
  /** The sheet that is open, if any. Set it to open one; null closes it. See Sheets.svelte. */
  sheet = $state<SheetName | null>(null);
  /** The wall chosen in the Rules lens. Set by the engine's `wall` hook. */
  wall = $state<Wall | null>(null);
  /** Walls taken down in the Rules lens to try the flat without them, by id, in the order they went. Set by the engine's `removed` hook. */
  removed = $state.raw<string[]>([]);
  playing = $state(false);
  /** True once the sky is dark enough that the interface has switched to light on ink. */
  night = $state(false);
  /** What the block stands on: OneMap's map, or the plain paper table. Kept for every block shown. */
  ground = $state<'map' | 'paper'>('map');
  /** True while OneMap's map is in the scene, from the engine's `map` hook; its attribution shows while it is. */
  mapShown = $state(false);

  // ── The place, when the flat came from an address ──

  /** Everything looked up about the block. Null for the typical flat. */
  place = $state.raw<BlockLookup | null>(null);
  /**
   * Storeys of the block's neighbours where known, by postal code: from the
   * bundled snapshot or the device at once, the rest as data.gov.sg answers.
   * One left out is drawn at a typical height.
   */
  neighbourStoreys = $state.raw<Record<string, number>>({});
  storey = $state(1);
  /** The side of the block the living room faces, and where along it the flat sits, 0 to 1. */
  #side = $state.raw<Facade | null>(null);
  along = $state(0.5);
  /** The flat type chosen, and the typical layout standing in for it. */
  option = $state.raw<FlatOption | null>(null);
  candidate = $state.raw<Candidate | null>(null);
  /** Why no layout stands in for the chosen type, when Blk cannot draw it: then there is no way in. */
  missing = $state<string | null>(null);
  /** A flat type a link, a listing or typed text asked for that HDB's records do not list in this block; the usual type is chosen instead. */
  absent = $state<string | null>(null);
  /** The highest storey a link or a listing asked for at this block: one whose height is not on record is drawn at least that tall. */
  #reach = $state(0);

  /**
   * The asking price the person gave, S$, for the flat on screen: a price is
   * for one flat, so it stands only while the flat type and the storeys it
   * was given for are chosen, and comes back with them. Setting it (typed in
   * the Sales sheet) gives it for the flat on screen; null takes it away.
   */
  get asking(): number | null {
    const a = this.#asked;
    if (!a) return null;
    if (a.type && this.option && this.option.flatType !== a.type) return null;
    return this.storey >= a.storeys[0] && this.storey <= a.storeys[1] ? a.price : null;
  }
  set asking(price: number | null) {
    this.#asked = price === null ? null : { price, type: this.option?.flatType ?? null, storeys: threeOf(this.storey) };
  }

  /** The side tapped, kept while a type with no layout is chosen but not offered, so nothing can be entered. */
  get facade(): Facade | null {
    return this.missing ? null : this.#side;
  }
  mirrored = $state(false);

  readonly block: Block | null = $derived(ok(this.place?.block));
  readonly facts: BlockFacts | null = $derived(ok(this.place?.facts));
  readonly resales: ResaleSummary | null = $derived(ok(this.place?.resales));
  /** The block's height as HDB's property record gives it; null when it does not, and the block is drawn a stand-in height instead. */
  readonly storeysKnown = $derived(storeysOf(this.place));
  /**
   * The height drawn: the record's; else a stand-in at least as tall as the
   * block's resales show and as any storey a link or listing asked for, so a
   * link's storey is never cut down to fit the stand-in.
   */
  readonly storeys = $derived(this.storeysKnown ?? Math.max(STOREYS_UNKNOWN, storeysAtLeast(this.place) ?? 0, this.#reach));
  /** The sides of the block a person would point at. */
  readonly sides: Facade[] = $derived(this.block ? facades(this.block.footprint) : []);
  readonly options: FlatOption[] = $derived(flatOptions(this.place));
  /** Recent resales on the chosen storey's range, newest first. */
  readonly sales = $derived(salesAt(this.resales, this.storey));

  /**
   * A flat placed on a side of a real block faces the way that side does, so
   * it cannot be turned; only the typical flat has a compass.
   */
  readonly placed = $derived(!!this.place && !!this.facade);

  readonly template: Template = $derived(this.candidate?.template ?? TYPICAL);
  readonly plan: Plan = $derived(this.mirrored ? mirror(this.template.plan) : this.template.plan);

  #clock: Spring<number>;
  #raf = 0;
  #last = 0;

  constructor(init: SessionInit = {}) {
    this.bearing = init.bearing ?? TYPICAL.plan.north;
    this.month = init.month ?? 5;
    this.lens = init.lens ?? 'space';
    this.furnished = init.furnished ?? true;
    // Half past four in June: the afternoon sun is well into the west-facing rooms.
    this.#clock = new Spring(init.minutes ?? 16 * 60 + 30, GLIDE);
  }

  /**
   * Minutes of the day, eased. Knob, readout and the light in the scene all read
   * this one value, so they move together and the sun has a little weight.
   */
  get minutes(): number {
    return this.#clock.current;
  }

  /** The minutes of the day the sun is on its way to: where `minutes` settles. */
  get aim(): number {
    return this.#clock.target;
  }

  readonly date: SunDate = $derived({ year: YEAR, month: this.month, day: 21 });
  readonly path = $derived(dayPath(this.date));
  readonly times = $derived(sunTimes(this.date));
  readonly sun = $derived(sunAt(this.date, this.minutes));

  /**
   * The flat's windows and what stands round them (sg/shade.ts): its block and
   * the neighbours at the heights the model draws them, once the flat is on a
   * side of a real block. The typical flat has nothing round it, so no shade
   * from other blocks is counted for it.
   */
  readonly shade: ShadeScene = $derived.by(() => {
    const block = this.block;
    const facade = this.facade;
    if (!block || !facade) return openScene(this.plan, this.bearing);
    // What the neighbours are decides their parapets, as in the model; new heights bring new records.
    void this.neighbourStoreys;
    const kinds = Object.fromEntries(knownNeighbourHeights(block).found.map((h) => [h.postal, h.kind]));
    return shadeScene({
      block,
      storeys: this.storeys,
      storeysKnown: this.storeysKnown !== null,
      neighbourStoreys: this.neighbourStoreys,
      neighbourKinds: kinds,
      plan: this.plan,
      bearing: this.bearing,
      storey: this.storey,
      facade,
      along: this.along
    });
  });
  /** The chosen day, room by room and for the whole flat, with the neighbours' shade counted. */
  readonly day: DaySun = $derived(sunDay(this.shade, this.date));
  /** Each windowed room's hours of direct sun on the chosen day. */
  readonly roomSun: Map<string, RoomDay> = $derived(new Map(this.day.rooms.map((r) => [r.room, r])));
  /** The 21st of every month, for "Through the year". Worked out the first time something reads it. */
  readonly year: DaySun[] = $derived(sunYear(this.shade, YEAR));

  /** Each window and each room this minute. */
  readonly windows = $derived(windowsAt(this.shade, this.sun));
  readonly rooms = $derived(roomsAt(this.windows));
  /** Rooms lit this minute, as a stable string so readers only wake when the set changes. */
  readonly litKey = $derived(
    this.rooms
      .filter((r) => r.sun)
      .map((r) => r.room)
      .sort()
      .join(',')
  );
  readonly lit = $derived(this.litKey ? this.litKey.split(',') : []);
  /** Windows a building keeps the sun off this minute, for the model (Viewer.setShade), as a stable string. */
  readonly shutKey = $derived(shutWindows(this.windows).sort().join(','));
  readonly summary = $derived.by(() => sunSummary(this.plan, this.rooms, this.day, this.sun, this.minutes, this.times.rise));
  readonly facing = $derived.by(() => facingOf(this.plan, this.bearing));
  /** What each window looks at from this storey (sg/outlook.ts). Null for the typical flat, which stands in no block. */
  readonly outlook: Outlook | null = $derived(outlookOf(this.shade, this.plan, this.storey));

  // ── Choosing a flat in a block ──

  /** Arrives at a block, with what a link asked for or the likeliest first choices. */
  arrive(lookup: BlockLookup, want: Arrival = {}): void {
    // A block whose height is not on record is drawn tall enough for the storey asked for, so the link's storey stands.
    this.#reach = Math.max(want.storey ?? 0, want.listed ? listedTop(want.listed) : 0);
    this.place = lookup;
    this.neighbourStoreys = this.block ? knownNeighbourHeights(this.block).storeys : {};
    this.setStorey(want.storey ?? (want.listed ? storeyFor(want.listed, this.storeys, this.lowest) : usualStorey(lookup, this.storeys)));
    const options = this.options;
    // A type HDB's records do not list here is not taken on trust: the usual type stands, and the chooser says why.
    // Only when the records did not load is the type asked for kept, since nothing says it is not there.
    const listed = want.type ? options.find((o) => o.flatType === want.type) : undefined;
    const absent = want.type && !listed && typesOnRecord(lookup) ? want.type : null;
    const asked = listed ?? (want.type && !absent ? { flatType: want.type } : null);
    this.mirrored = !!want.mirrored;
    this.#side = want.side != null ? sideOf(this.sides, want.side, want.face) : null;
    this.along = Math.min(1, Math.max(0, want.along ?? 0.5));
    this.chooseFlat(asked ?? usualOption(lookup, options));
    this.absent = absent;
    // A listing's price is for the flat it lists: its type and its storeys. Left out, an arrival clears the last flat's.
    this.#asked =
      want.asking && !absent
        ? { price: want.asking, type: this.option?.flatType ?? null, storeys: want.listed && want.storey == null ? listedStoreys(want.listed, this.storeys, this.lowest) : threeOf(this.storey) }
        : null;
    // The layout a link was made with stands only where it may: the library's pick here, or one that fits this flat well.
    const kept = want.layout && this.option && want.layout !== this.candidate?.template.id ? keptLayout(want.layout, this.option, lookup) : null;
    if (kept) {
      this.candidate = kept;
      this.orient();
    }
  }

  /**
   * The same block with its records asked for again (a "Try again"): the
   * storey, side, type and layout stay; the height drawn follows the record
   * once it loads; and on the block stage a type now on record brings its
   * usual model and size, so its layout is chosen as an arrival would.
   */
  refresh(lookup: BlockLookup): void {
    if (!this.place || lookup.hit !== this.place.hit) return;
    this.place = lookup;
    this.setStorey(this.storey);
    const was = this.option;
    if (this.stage !== 'block' || !was) return;
    const now = this.options.find((o) => o.flatType === was.flatType);
    if (now && (now.model !== was.model || now.areaSqm !== was.areaSqm)) this.chooseFlat(now);
  }

  /** Back to the typical flat and the poster. */
  leave(): void {
    this.place = null;
    this.neighbourStoreys = {};
    this.option = null;
    this.candidate = null;
    this.missing = null;
    this.absent = null;
    this.#reach = 0;
    this.#asked = null;
    this.#side = null;
    this.mirrored = false;
    this.bearing = TYPICAL.plan.north;
    this.wall = null;
    this.removed = [];
  }

  /** The lowest storey with flats: storey 1 is the void deck. */
  get lowest(): number {
    return Math.min(2, this.storeys);
  }

  setStorey(n: number): void {
    this.storey = Math.min(this.storeys, Math.max(this.lowest, Math.round(n)));
  }

  chooseSide(facade: Facade | null, along = 0.5): void {
    this.#side = facade;
    this.along = Math.min(1, Math.max(0, along));
    this.orient();
  }

  chooseFlat(option: FlatOption): void {
    this.option = option;
    this.absent = null;
    const layout = layoutFor(option, this.place);
    this.candidate = layout.candidate;
    this.missing = layout.missing;
    this.orient();
  }

  setMirrored(on: boolean): void {
    this.mirrored = on;
    this.orient();
  }

  /** With a side chosen, the flat turns so its living room window looks out of it. */
  orient(): void {
    if (this.facade) this.bearing = northForFacing(this.plan, this.facade.bearing);
  }

  // ── The sun ──

  /** Moves the sun to a time of day. `held` is true while a finger is on the knob. */
  scrub(minutes: number, held = false): void {
    this.stop();
    const m = Math.round(Math.min(T1, Math.max(T0, minutes)));
    Object.assign(this.#clock, held ? HELD : GLIDE);
    void this.#clock.set(m, { instant: prefersReducedMotion.current });
  }

  /**
   * Steps the sun by `delta` minutes, landing on that step's grid, so arrow
   * keys read 4:30, 4:40, 4:50 even after a drag left the sun at 4:33.
   */
  nudge(delta: number): void {
    const step = Math.abs(delta);
    if (!step) return;
    const t = this.#clock.target;
    const next = delta > 0 ? Math.floor(t / step + 1e-6) * step + step : Math.ceil(t / step - 1e-6) * step - step;
    this.scrub(next);
  }

  setMonth(month: number): void {
    this.month = ((Math.round(month) % 12) + 12) % 12;
  }

  /** Turns the typical flat. Takes the bearing of the top of the plan. A placed flat keeps the side it was given. */
  turn(bearing: number): void {
    if (this.placed) return;
    this.bearing = ((Math.round(bearing) % 360) + 360) % 360;
  }

  togglePlay(): void {
    if (this.playing) return this.stop();
    this.playing = true;
    // Pressed at the end of the day, play starts the day again.
    if (this.#clock.target >= T1 - 1) void this.#clock.set(T0, { instant: true });
    this.#last = performance.now();
    this.#raf = requestAnimationFrame(this.#sweep);
  }

  stop(): void {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.#raf);
  }

  #sweep = (now: number): void => {
    // Time-based, so a slow device plays the same day in the same time with fewer frames.
    const dt = Math.min(0.25, (now - this.#last) / 1000);
    this.#last = now;
    const next = this.#clock.current + (dt * (T1 - T0)) / SWEEP_SECONDS;
    if (next >= T1) {
      void this.#clock.set(T1, { instant: true });
      this.playing = false;
      return;
    }
    void this.#clock.set(next, { instant: true });
    this.#raf = requestAnimationFrame(this.#sweep);
  };
}
