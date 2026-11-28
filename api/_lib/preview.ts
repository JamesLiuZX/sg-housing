/**
 * What a link preview says about a flat, from the link alone, in the app's
 * own words.
 *
 * A link is read exactly as the app reads it (readParams in
 * src/lib/ui/params.ts): anything that does not read cleanly is dropped, so
 * nothing from the address reaches a preview except a postal code, whole
 * numbers and names from fixed lists. The block's number and street come
 * from the bundled address list, never from the link.
 *
 * A preview claims only what the link and the address list say: the block,
 * the storey and flat type asked for, the side the living room is on, the
 * lens and the moment shown. The layout is typical, and it says so; the
 * card's picture is a drawing of the block's real footprint.
 */

import type { Address } from '../../src/lib/data/addresses';
import type { Lens } from '../../src/lib/engine/Viewer';
import { clock, compassPoint } from '../../src/lib/sg/solar';
import { compassWords } from '../../src/lib/share/words';
import { MONTHS_LONG } from '../../src/lib/ui/format';
import { DEFAULT_MONTH, readParams, writeParams } from '../../src/lib/ui/params';
import { roadName, typeWords } from '../../src/lib/ui/place';

/** The part of a link a preview depends on. */
export interface Asked {
  postal: string;
  storey: number | null;
  /** In the resale data's words: "3 ROOM". */
  type: string | null;
  /** Bearing of the side of the block the living room is on. */
  side: number | null;
  face: number | null;
  along: number | null;
  lens: Lens | null;
  minutes: number | null;
  month: number | null;
}

/** A link's query (with or without "?") as a preview reads it; null when it names no block. */
export function askedOf(search: string): Asked | null {
  const p = readParams(search);
  if (!p.postal) return null;
  return { postal: p.postal, storey: p.storey, type: p.type, side: p.side, face: p.face, along: p.along, lens: p.lens, minutes: p.minutes, month: p.month };
}

/**
 * The query the page function is asked with: the link's preview part, written
 * as the app writes links. Links that differ only in what a preview does not
 * show (the room walked into, walls taken down) share one, so the CDN keeps
 * one copy for them.
 */
export function pageQuery(a: Asked): string {
  return writeParams({ postal: a.postal, storey: a.storey, type: a.type, side: a.side, face: a.face, along: a.along, lens: a.lens, minutes: a.minutes, month: a.month });
}

/** The query of the card's picture: only what the picture draws. */
export function cardQuery(a: Asked): string {
  return writeParams({ postal: a.postal, storey: a.storey, type: a.type, side: a.side, face: a.face, along: a.along });
}

/** "Blk 19 Ghim Moh Rd", as the app names a block; "Blk 12, Singapore 510012" where the street is not known for certain. */
export function blockName(a: Address): string {
  return a.street ? `Blk ${a.blk} ${roadName(a.street)}` : `Blk ${a.blk}, Singapore ${a.postal}`;
}

/** "south-south-east (167°)". */
export function facingWords(bearing: number): string {
  const deg = ((Math.round(bearing) % 360) + 360) % 360;
  return `${compassWords(compassPoint(deg))} (${deg}°)`;
}

export interface PreviewWords {
  /** "Blk 19 Ghim Moh Rd · storey 13 · 3-room". */
  title: string;
  /** One sentence: what the link shows. */
  description: string;
  /** What the card's picture shows, for people who cannot see it. */
  alt: string;
}

/** The preview of a link to a flat or block in `address`. Pure. */
export function previewWords(a: Asked, address: Address): PreviewWords {
  const name = blockName(address);
  const type = a.type ? typeWords(a.type) : null;
  const title = [name, a.storey ? `storey ${a.storey}` : null, type].filter(Boolean).join(' · ');
  const layout = `a typical ${type ? `${type} ` : ''}layout for this block`;
  const facing = a.side !== null ? `its living room on the side that faces ${facingWords(a.side)}` : null;
  const month = MONTHS_LONG[a.month ?? DEFAULT_MONTH];

  let description: string;
  if (a.lens === 'sun') {
    const when = a.minutes !== null ? `at ${clock(a.minutes)} on 21 ${month}` : `through the day on 21 ${month}`;
    description = `A true-to-scale model of ${layout}${facing ? `, ${facing},` : ','} with the sun as it falls ${when}.`;
  } else if (a.lens === 'rules') {
    description = `A true-to-scale model of ${layout}, every wall marked with what HDB allows: which can go with a permit, and which cannot be hacked.`;
  } else if (a.lens || type) {
    description = `A true-to-scale model of ${layout}${facing ? `, ${facing}` : ''}.`;
  } else {
    description = `${name} in 3D among its neighbours on the street map, drawn from HDB's own records.`;
  }

  const marked = a.side !== null ? `, the side that faces ${facingWords(a.side)} marked` : '';
  const alt = `Plan of ${name}'s footprint as HDB surveyed it, north up, among its neighbours${marked}. A drawing, not a photograph.`;
  return { title, description, alt };
}
