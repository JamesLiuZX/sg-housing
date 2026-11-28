import { render } from 'svelte/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lookupDemo } from '../../data/demo';
import { savedOf, setShortlistStorage, shortlist, type Saved } from '../../shortlist.svelte';
import { Session } from '../session.svelte';
import ShortlistSheet from './ShortlistSheet.svelte';

/** The bundled block's flat on a storey, saved as the shortlist keeps it. */
function savedFlat(storey: number): Saved {
  const s = new Session({ minutes: 990, month: 5 });
  s.arrive(lookupDemo(), { storey });
  s.chooseSide(s.sides.find((f) => Math.round(f.bearing) === 328)!, 0.5);
  s.stage = 'explore';
  return savedOf(s, { now: 1 })!;
}

/** A record that breaks whatever draws it, though its figures still sort: what a bug, or a store edited by hand, could leave. */
function damaged(s: Saved): Saved {
  const broken = (): never => {
    throw new Error('damaged record');
  };
  return Object.defineProperties({ ...s, key: `${s.key}&broken` }, { place: { get: broken }, flatType: { get: broken } });
}

/** The sheet as the server would write it; a boundary's failed part is written as nothing. */
function sheet(): string {
  return render(ShortlistSheet, { props: { session: new Session(), viewer: null }, transformError: (e) => e }).body;
}

beforeEach(() => setShortlistStorage(null));
afterEach(() => {
  shortlist.list = [];
  shortlist.last = null;
  setShortlistStorage(undefined);
});

describe('the shortlist sheet', () => {
  it('draws every saved flat in both lists', () => {
    shortlist.list = [savedFlat(25), savedFlat(10)];
    const html = sheet();
    expect(html.match(/<li class="flat/g)).toHaveLength(2);
    expect(html).toContain('Open Blk 440A, storey 25');
    expect(html).toContain('Open Blk 440A, storey 10');
  });

  it('keeps the other rows when one record is damaged: its own row draws nothing', () => {
    shortlist.list = [savedFlat(25), damaged(savedFlat(16)), savedFlat(10)];
    let html = '';
    expect(() => (html = sheet())).not.toThrow();
    expect(html).toContain('Open Blk 440A, storey 25');
    expect(html).toContain('Open Blk 440A, storey 10');
    expect(html).not.toContain('storey 16');
    // On the page its boundary then leaves it out of both lists altogether (leaveOut): the server has no second pass.
    expect(html.match(/Open Blk/g)).toHaveLength(2);
  });
});
