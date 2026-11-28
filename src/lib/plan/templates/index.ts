import { hero4room } from '../hero4room';
import type { Plan } from '../types';
import { bto3room68 } from './bto3room68';
import { bto5room113 } from './bto5room113';
import { improved3room65 } from './improved3room65';
import { improved5room120 } from './improved5room120';
import { newgen4room94 } from './newgen4room94';
import { open4room93 } from './open4room93';
import { point3room69 } from './point3room69';
import { point4room87 } from './point4room87';

/**
 * The template library: original drawings of the layouts most HDB flats
 * follow, each tagged in the resale dataset's own words with what it stands
 * for, so an address lookup can find the closest typical layout and say
 * honestly how close it is.
 *
 * The models, areas and lease years come from the resale records (data.gov.sg)
 * of the last 24 months for flats of the same type and era: the middle 90% of
 * floor areas, and the lease years in which this design was being built.
 *
 * What the library stands for, in the resale records of December 2024 to
 * November 2026: 50,991 sales, a sale counting when a layout of its type lists
 * its model and its floor area and lease start fall within that layout's
 * ranges, whatever its block. The first three layouts stood for 34.8%. The
 * nine stand for 50.2%: 4-room 25.3%, 5-room 16.3%, 3-room 8.7% of all sales,
 * with the New Generation 4-room and the older 5-room Improved counted at the
 * ranges planned for them (91 to 99 m² leased 1975 to 1990; 117 to 128 m²
 * leased 1984 to 1999). The largest groups still without a layout of their own:
 *   4-room Model A leased 1984 to 2001, 96 to 111 m²          6,217  12.2%
 *   3-room New Generation, 1977 to 1985                        3,544   7.0%
 *   5-room Improved of 1979 to 2002 outside both 5-room ranges  1,906   3.7%
 *   executive apartments, 1986 to 2001                         1,594   3.1%
 *   2-room flats, every model                                  1,581   3.1%
 *   3-room Model A of the 1980s, 72 to 79 m²                   1,511   3.0%
 *   3-room Improved outside 63 to 70 m² or 1970 to 1980         1,353   2.7%
 *   4-room Simplified, 1985 to 1993                            1,336   2.6%
 *   executive maisonettes, on two floors                       1,244   2.4%
 */

/** `flat_type`, as the resale dataset writes it. */
export type FlatType = '2 ROOM' | '3 ROOM' | '4 ROOM' | '5 ROOM' | 'EXECUTIVE';

export interface Template {
  id: string;
  plan: Plan;
  flatType: FlatType;
  /** `flat_model` values, as the resale dataset writes them, that this layout stands for. */
  models: string[];
  /** Floor areas this layout stands for, m². */
  area: [number, number];
  /** Years of lease start this layout stands for. */
  lease: [number, number];
  /**
   * The kind of block the layout is drawn for, when that shapes it: `point`,
   * a tower whose flats open off a lift lobby; `slab`, a long block whose
   * flats open off a common corridor. Left out, the layout fits either.
   */
  form?: BlockForm;
  /** One plain sentence on what the layout is. */
  blurb: string;
}

export type BlockForm = 'point' | 'slab';

export const templates: Template[] = [
  {
    id: 'bto-4room-93',
    plan: hero4room,
    flatType: '4 ROOM',
    models: ['Model A', 'Premium Apartment', 'DBSS', 'Model A2', 'Type S1'],
    area: [86, 97],
    lease: [2001, 2019],
    blurb: 'A 4-room BTO flat of the 2000s and 2010s: three bedrooms on the main facade, household shelter by the door.'
  },
  {
    id: 'point-4room-87',
    plan: point4room87,
    flatType: '4 ROOM',
    models: ['Premium Apartment', 'Model A'],
    area: [83, 89],
    lease: [2008, 2021],
    form: 'point',
    blurb: 'A 4-room flat of the 2010s in a tall point block: no common corridor, a balcony off the living room, the kitchen and a store by the front door.'
  },
  {
    id: 'open-4room-93',
    plan: open4room93,
    flatType: '4 ROOM',
    models: ['Model A', 'Premium Apartment'],
    area: [90, 96],
    lease: [2020, 2026],
    blurb: 'A 4-room BTO flat of the 2020s: a kitchen open to the dining area, bedrooms 2 and 3 standing forward of the living room, household shelter by the front door.'
  },
  {
    id: 'bto-3room-68',
    plan: bto3room68,
    flatType: '3 ROOM',
    models: ['Model A', 'Premium Apartment', 'DBSS'],
    area: [62, 71],
    lease: [2003, 2026],
    blurb: 'A 3-room BTO flat of the current generation: two bedrooms, an open kitchen joined to the dining area, household shelter by the door.'
  },
  {
    // Resale records, Nov 2024 to Nov 2026: 2,800 3-room Improved flats sold; 1,434 of them (51%) were 63 to 70 m² with leases from 1970 to 1980.
    id: 'improved-3room-65',
    plan: improved3room65,
    flatType: '3 ROOM',
    models: ['Improved'],
    area: [63, 70],
    lease: [1970, 1980],
    form: 'slab',
    blurb: 'A 3-room Improved flat in a 1970s block with a common corridor: two bedrooms beside a long living room, a separate WC and bath off the kitchen, and a utility room at the back.'
  },
  {
    // Resale records, Nov 2024 to Nov 2026: 151 3-room Model A flats of 69 to 70 m² with leases from 2008 to 2016, most in point blocks such as Havelock Road's.
    id: 'point-3room-69',
    plan: point3room69,
    flatType: '3 ROOM',
    models: ['Model A'],
    area: [69, 70],
    lease: [2008, 2016],
    form: 'point',
    blurb: 'A 3-room flat in a point block of about 2011: two bedrooms on one facade, the main one with its own bath and WC, and a living and dining room that ends in a bay window.'
  },
  {
    id: 'bto-5room-113',
    plan: bto5room113,
    flatType: '5 ROOM',
    models: ['Improved', 'Premium Apartment', 'DBSS'],
    area: [105, 120],
    lease: [2003, 2026],
    blurb: 'A 5-room BTO flat of the current generation: three bedrooms, a large living and dining room with a study nook, household shelter off the hallway.'
  },
  {
    // Resale records, Dec 2024 to Nov 2026: 2,109 4-room New Generation flats sold; 1,981 of them (94%) were 91 to 99 m² with leases from 1975 to 1990.
    id: 'newgen-4room-94',
    plan: newgen4room94,
    flatType: '4 ROOM',
    models: ['New Generation'],
    area: [91, 99],
    lease: [1975, 1990],
    form: 'slab',
    blurb: 'A 4-room New Generation flat of a 1980s corridor block: the kitchen and dining room at the back with the refuse chute, two bath/WCs side by side, a store off the passage, and the main bedroom with a bay window and its own bath/WC.'
  },
  {
    // Resale records, Dec 2024 to Nov 2026: 8,852 5-room Improved flats sold; 889 were 117 to 128 m² with leases from 1998 to 2002, the years of the
    // first designs with a household shelter. The 2,883 of that size leased from 1984 to 1997 have a plain store and other arrangements: this layout
    // is offered to them as the closest, saying so.
    id: 'improved-5room-120',
    plan: improved5room120,
    flatType: '5 ROOM',
    models: ['Improved'],
    area: [117, 128],
    lease: [1998, 2002],
    form: 'slab',
    blurb: 'A 5-room Improved flat of a late-1990s corridor block: bedrooms 2 and 3 off a small lobby, an open study, the main bedroom with a dressing area to its bath/WC, and a household shelter beside the kitchen.'
  }
];

export function templateById(id: string): Template | undefined {
  return templates.find((t) => t.id === id);
}

// ── Choosing a layout for a flat ────────────────────────────────────────────

/** What is known about a flat, in the resale dataset's terms. Everything but the type may be missing. */
export interface FlatFacts {
  /** "4 ROOM". Case and hyphens do not matter. */
  flatType: string;
  /** "Model A", "Improved". */
  model?: string;
  areaSqm?: number;
  /** The year the lease began. */
  leaseStart?: number;
  /** The kind of block, where its footprint and height tell. */
  form?: BlockForm;
}

/**
 * How much to make of a match. `good`: the typical layout for this flat: its
 * type, model, floor area and lease start all agree, and the block is not of
 * the other kind. `close`: the closest typical layout, with a detail or two
 * that differ or are not known. `loose`: the nearest the library has, and the
 * flat is probably arranged differently.
 */
export type Fit = 'good' | 'close' | 'loose';

export interface Candidate {
  template: Template;
  /** 0 to 1, for ranking. */
  confidence: number;
  fit: Fit;
  /** One plain sentence: what matches, or what differs, for the interface to show as it is. */
  reason: string;
}

/** Weight given to a fact that is not known: neither a match nor a miss. */
const UNKNOWN = 0.85;
/** Weight given to a model the layout was not drawn for: types share their arrangement more than their model. */
const OTHER_MODEL = 0.6;
/** Weight given to a layout drawn for the other kind of block: a point block's flats and a corridor block's are arranged differently. */
const OTHER_FORM = 0.6;
/** Weight given, where the block's kind is known, to a layout drawn for any block: one drawn for that kind fits it better. */
const ANY_FORM = 0.95;
/** Square metres outside a layout's range at which a match drops to about a third. */
const AREA_SLACK = 4;
/** Years outside a layout's range at which a match drops to about a third. */
const LEASE_SLACK = 6;
/** The most a layout of another flat type can score. */
const OTHER_TYPE = 0.2;
/** A layout of the right type scoring under this is only a loose stand-in. */
const CLOSE = 0.4;

const RANK: Record<Fit, number> = { good: 0, close: 1, loose: 2 };
const FORM_WORDS: Record<BlockForm, string> = { point: 'a point block', slab: 'a corridor block' };

const norm = (s: string) => s.trim().toUpperCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');
const known = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n);
const outside = (v: number, [lo, hi]: [number, number]) => Math.max(0, lo - v, v - hi);
const falloff = (d: number, slack: number) => Math.exp(-((d / slack) ** 2));

/** "4 ROOM" as it reads in a sentence: "4-room". */
function typeWords(flatType: string): string {
  const n = norm(flatType).match(/^(\d) ROOM$/);
  return n ? `${n[1]}-room` : norm(flatType).toLowerCase();
}

function joinAnd(parts: string[]): string {
  if (parts.length < 2) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** "a" or "an", as the words after it are said: "an 87 m² flat", "an Improved flat", "a 113 m² flat". */
function article(next: string): string {
  return /^(8\d?|11|18)(?!\d)|^[aeiou]/i.test(next) ? 'an' : 'a';
}

/** How one layout's facts stand against one flat's. */
interface Against {
  model: 'same' | 'other' | 'unknown';
  /** Square metres outside the layout's range; null when the flat's area is not known. */
  areaOff: number | null;
  /** Years outside the layout's range; null when the flat's lease start is not known. */
  leaseOff: number | null;
  /** `any`: the layout is drawn for any block and the block's kind is known; `none`: neither is said. */
  form: 'same' | 'other' | 'unknown' | 'any' | 'none';
}

function sameType(t: Template, f: FlatFacts): Candidate {
  const k: Against = {
    model: !f.model ? 'unknown' : t.models.some((m) => norm(m) === norm(f.model!)) ? 'same' : 'other',
    areaOff: known(f.areaSqm) ? outside(f.areaSqm, t.area) : null,
    leaseOff: known(f.leaseStart) ? outside(f.leaseStart, t.lease) : null,
    form: !t.form ? (f.form ? 'any' : 'none') : !f.form ? 'unknown' : f.form === t.form ? 'same' : 'other'
  };
  let confidence = k.model === 'same' ? 1 : k.model === 'other' ? OTHER_MODEL : UNKNOWN;
  confidence *= k.areaOff === null ? UNKNOWN : falloff(k.areaOff, AREA_SLACK);
  confidence *= k.leaseOff === null ? UNKNOWN : falloff(k.leaseOff, LEASE_SLACK);
  // A layout drawn for one kind of block stands in fully only where the block is known to be that kind;
  // one drawn for any block gives way, where the kind is known, to one drawn for it.
  confidence *= k.form === 'unknown' ? UNKNOWN : k.form === 'other' ? OTHER_FORM : k.form === 'any' ? ANY_FORM : 1;
  const agree = k.model === 'same' && k.areaOff === 0 && k.leaseOff === 0 && k.form !== 'other';
  return { template: t, confidence, fit: agree ? 'good' : confidence >= CLOSE ? 'close' : 'loose', reason: reasonFor(t, f, k) };
}

/**
 * One sentence. Where something differs, what the layout was drawn for set
 * against what this flat is: "Drawn for a 94 m² flat; this one is 104 m²."
 * Where nothing known differs, what matches, and what would make it surer.
 */
function reasonFor(t: Template, f: FlatFacts, k: Against): string {
  const size = !!k.areaOff;
  const model = k.model === 'other';
  const era = !!k.leaseOff;
  const form = k.form === 'other' && !!t.form && !!f.form;
  if (size || model || era || form) {
    const words = [size ? `${t.plan.areaSqm} m²` : '', model ? t.models[0] : ''].filter(Boolean).join(' ');
    let drawn = words ? `${article(words)} ${words} flat` : 'a flat';
    if (era) drawn += ` from ${t.lease[0]} to ${t.lease[1]}`;
    if (form) drawn += ` in ${FORM_WORDS[t.form!]}`;
    const instead = [size ? `${f.areaSqm} m²` : '', model ? f.model! : '', era ? `from ${f.leaseStart}` : '', form ? `in ${FORM_WORDS[f.form!]}` : ''];
    return `Drawn for ${drawn}; this one is ${joinAnd(instead.filter(Boolean))}.`;
  }
  const matched = ['flat type'];
  const missing: string[] = [];
  (k.model === 'same' ? matched : missing).push('model');
  (k.areaOff === 0 ? matched : missing).push('floor area');
  (k.leaseOff === 0 ? matched : missing).push('lease start');
  if (k.form === 'same') matched.push('kind of block');
  return missing.length ? `Matches on ${joinAnd(matched)}; the ${joinAnd(missing)} would make the match surer.` : `Matches on ${joinAnd(matched)}.`;
}

function otherType(t: Template, f: FlatFacts): Candidate {
  // Nothing of this type yet: offer the nearest in size, and say plainly that it is a stand-in.
  const size = known(f.areaSqm) ? falloff(Math.abs(f.areaSqm - t.plan.areaSqm), 15) : 0.5;
  const confidence = OTHER_TYPE * size;
  const reason = `There is no ${typeWords(f.flatType)} layout yet. This ${typeWords(t.flatType)} layout of about ${t.plan.areaSqm} m² is the nearest we have, and your flat is probably arranged differently.`;
  return { template: t, confidence, fit: 'loose', reason };
}

/**
 * Layouts for a flat, best first. Layouts of the flat's own type are ranked
 * on model, floor area, lease start and the kind of block; layouts of other
 * types appear only when the library has none of its type, ranked by size.
 * Every candidate says why it was chosen, so the interface can call it "the
 * typical layout" or "the closest typical layout" as the fit allows.
 */
export function pickTemplates(facts: FlatFacts, library: Template[] = templates): Candidate[] {
  const own = library.filter((t) => norm(t.flatType) === norm(facts.flatType));
  const out = own.length ? own.map((t) => sameType(t, facts)) : library.map((t) => otherType(t, facts));
  const area = facts.areaSqm;
  // A layout that agrees on everything known comes first; then the stronger match, the nearer stated size, library order.
  return out
    .map((c, i) => ({ c, i, gap: known(area) ? Math.abs(area - c.template.plan.areaSqm) : 0 }))
    .sort((p, q) => RANK[p.c.fit] - RANK[q.c.fit] || q.c.confidence - p.c.confidence || p.gap - q.gap || p.i - q.i)
    .map((x) => x.c);
}
