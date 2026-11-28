import { loadBlock, type AddressHit, type Block, type BlockLookup, type Footprint, type Result, type XY } from '../data';
import { pickTemplates, templates, type BlockForm, type Candidate, type Template } from '../plan/templates';
import { ok, titleCase, typeWords, type FlatOption } from './place';

/**
 * Which of the addresses OneMap finds are HDB blocks, settled before any is
 * offered, so a condo, a house or an office is never listed only to be
 * turned away once picked. The block index answers: one static file per
 * postal sector, fetched once a visit. Nothing here asks OneMap or
 * data.gov.sg anything.
 */

/** Asks the block index about a postal code: loadBlock, or a stand-in in tests. */
export type BlockCheck = (postal: string, options: { signal?: AbortSignal; radius?: number }) => Promise<Result<Block>>;

export interface Candidates {
  /** HDB blocks, in OneMap's order, and any address the index could not be asked about, so a pick can say why it fails. */
  blocks: AddressHit[];
  /** Addresses the index has no HDB block at: condos, landed homes, shops and offices. */
  others: AddressHit[];
}

/** Sorts addresses into HDB blocks and the rest. Null when `signal` fires first. */
export async function hdbCandidates(hits: AddressHit[], { signal, check = loadBlock }: { signal?: AbortSignal; check?: BlockCheck } = {}): Promise<Candidates | null> {
  // No neighbours are needed to answer "is this a block", so none are worked out.
  const found = await Promise.all(hits.map((h) => (h.postal ? check(h.postal, { signal, radius: 0 }) : null)));
  if (signal?.aborted || found.some((r) => r?.status === 'aborted')) return null;
  const out: Candidates = { blocks: [], others: [] };
  hits.forEach((h, i) => {
    const r = found[i];
    // With no postal code there is nothing to look up, and a not-found is the index saying "no HDB block here".
    (r && r.status !== 'not-found' ? out.blocks : out.others).push(h);
  });
  return out;
}

/**
 * What to call a place that is not a block: its building's name, else its
 * address with the road in full, since HDB's street abbreviations are for
 * HDB's addresses. "The Clement Canopy", "12 Jalan Bunga Rampai".
 */
export function placeName(hit: AddressHit): string {
  return hit.building ? titleCase(hit.building) : `${hit.blk} ${titleCase(hit.road)}`;
}

// ── Which layout stands in for a flat ───────────────────────────────────────

/** The sides of the smallest rectangle round a ring, metres, longer first, tried a degree at a time. */
function boxOf(ring: XY[]): [number, number] {
  let best: [number, number] = [0, 0];
  let least = Infinity;
  for (let d = 0; d < 90; d++) {
    const c = Math.cos((d * Math.PI) / 180);
    const s = Math.sin((d * Math.PI) / 180);
    let u0 = Infinity;
    let u1 = -Infinity;
    let v0 = Infinity;
    let v1 = -Infinity;
    for (const [x, y] of ring) {
      const u = x * c + y * s;
      const v = y * c - x * s;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    if ((u1 - u0) * (v1 - v0) < least) {
      least = (u1 - u0) * (v1 - v0);
      best = [Math.max(u1 - u0, v1 - v0), Math.min(u1 - u0, v1 - v0)];
    }
  }
  return best;
}

/**
 * How a block's flats are reached, where its shape and height say so. A point
 * block is a tower with its flats round a lift lobby: about as long as it is
 * wide, under 1,100 m² on plan and ten storeys or more. A corridor block is
 * long and thin, at least twice as long as it is deep. A block between the two,
 * or a big compact cluster of the kind built lately, is left unsaid.
 */
export function blockForm(footprint: Footprint, storeys?: number | null): BlockForm | undefined {
  const ring = footprint.parts[0]?.outer;
  if (!ring || ring.length < 3) return undefined;
  const [long, short] = boxOf(ring);
  if (!(short > 0)) return undefined;
  if (long / short >= 2) return 'slab';
  if (long / short <= 1.5 && footprint.area <= 1100 && (storeys ?? 10) >= 10) return 'point';
  return undefined;
}

const norm = (s: string) => s.trim().toUpperCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');

function joinAnd(parts: string[]): string {
  return parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/**
 * Why Blk cannot draw a flat of this type and model yet, and what drawing it
 * would take, as a sentence to follow "Blk has no layout for this flat type
 * yet". Null when the library has a layout of its type and the model is one
 * a single-storey layout can stand for.
 */
export function noLayout(flatType: string, model?: string, library: Template[] = templates): string | null {
  const m = (model ?? '').toLowerCase();
  const twoFloors = /maisonette/.test(m) ? 'A maisonette' : /loft/.test(m) ? 'A loft flat' : /terrace/.test(m) ? 'A terrace flat' : null;
  if (twoFloors) return `${twoFloors} is on two floors joined by a stair inside it; drawing one needs a model of both floors.`;
  if (/adjoin/.test(m)) return 'A jumbo flat is two flats joined into one, each pair in its own way; drawing one needs its own floor plan.';
  if (/3gen|multi/.test(m) || /MULTI/.test(norm(flatType))) return 'A multi-generation flat is laid out for three generations under one roof; drawing one needs a layout of its own.';
  const types = [...new Set(library.map((t) => norm(t.flatType)))].sort();
  if (types.includes(norm(flatType))) return null;
  const words = typeWords(flatType).toLowerCase();
  return `Only ${joinAnd(types.map((t) => typeWords(t).toLowerCase()))} flats are drawn so far; ${/^[aeiou8]/.test(words) ? 'an' : 'a'} ${words} flat needs a layout of its own, drawn from a real one's dimensions.`;
}

/** The layout standing in for a flat type in a block, or why there is none. */
export type Layout = { candidate: Candidate; missing: null } | { candidate: null; missing: string };

/**
 * The typical layout for a flat type in a block, chosen on everything its
 * records give: the type's usual model and floor area there, the year the
 * lease began (else the year the block was completed), and the kind of block
 * its footprint and height show. A type or model Blk cannot draw gets no
 * stand-in, only the reason.
 */
export function layoutFor(option: FlatOption, lookup: BlockLookup | null, library: Template[] = templates): Layout {
  const missing = noLayout(option.flatType, option.model, library);
  if (missing) return { candidate: null, missing };
  const [best] = rankedLayouts(option, lookup, library);
  return { candidate: best, missing: null };
}

/** Every layout in the library for a flat type in a block, best first, each with its own fit, on the facts layoutFor uses. */
export function rankedLayouts(option: FlatOption, lookup: BlockLookup | null, library: Template[] = templates): Candidate[] {
  const facts = ok(lookup?.facts);
  const block = ok(lookup?.block);
  const leaseStart = ok(lookup?.resales)?.leaseStart ?? (facts?.yearCompleted || undefined);
  const form = block ? blockForm(block.footprint, facts?.storeys || null) : undefined;
  return pickTemplates({ flatType: option.flatType, model: option.model, areaSqm: option.areaSqm, leaseStart, form }, library);
}

/**
 * The layout a link names, if it may stand in for this flat type in this
 * block: the library's own pick for it, or a layout that fits it well (one of
 * this type drawn for its model, size and era). Anything else is not kept, so
 * a link cannot dress a flat in a plan it cannot have and call it typical.
 */
export function keptLayout(id: string, option: FlatOption, lookup: BlockLookup | null, library: Template[] = templates): Candidate | null {
  if (noLayout(option.flatType, option.model, library)) return null;
  const ranked = rankedLayouts(option, lookup, library);
  const at = ranked.findIndex((c) => c.template.id === id);
  return at === 0 || (at > 0 && ranked[at].fit === 'good') ? ranked[at] : null;
}
