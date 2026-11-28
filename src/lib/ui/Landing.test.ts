import { render } from 'svelte/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lookupDemo } from '../data/demo';
import { savedOf, setShortlistStorage, shortlist, type Saved } from '../shortlist.svelte';
import Landing from './Landing.svelte';
import { Session } from './session.svelte';

/** The bundled block's flat, saved as the shortlist keeps it. */
function savedFlat(): Saved {
  const s = new Session({ minutes: 990, month: 5 });
  s.arrive(lookupDemo(), { storey: 25 });
  s.chooseSide(s.sides.find((f) => Math.round(f.bearing) === 328)!, 0.5);
  s.stage = 'explore';
  return savedOf(s, { now: 1 })!;
}

/** A record that breaks whatever reads it: what a bug, or a store edited by hand, could leave. */
function damaged(s: Saved): Saved {
  return Object.defineProperties({ ...s, key: `${s.key}&broken` }, { place: { get: () => { throw new Error('damaged record'); } }, flatType: { get: () => { throw new Error('damaged record'); } } });
}

/** The poster as the server would write it; a boundary's failed part is written as nothing. */
function poster(): string {
  const props = { session: new Session(), leaving: false, wide: false, finding: null, trouble: null, onstart: () => {}, ondemo: () => {}, onpick: () => {} };
  return render(Landing, { props, transformError: (e) => e }).body;
}

beforeEach(() => {
  setShortlistStorage(null);
  shortlist.load();
});
afterEach(() => {
  shortlist.list = [];
  shortlist.last = null;
  setShortlistStorage(undefined);
});

describe('the poster, for someone coming back', () => {
  it('offers the last flat and the shortlist', () => {
    const s = savedFlat();
    shortlist.last = s;
    shortlist.list = [s];
    const html = poster();
    expect(html).toContain('Back to Blk 440A');
    expect(html).toContain('Your shortlist');
    expect(html).toContain('Try Blk 440A Clementi Ave 3');
  });

  it('stands when the last flat’s record is damaged: that way in is left out, and the rest are there', () => {
    const s = savedFlat();
    shortlist.last = damaged(s);
    shortlist.list = [s];
    let html = '';
    expect(() => (html = poster())).not.toThrow();
    expect(html).not.toContain('Back to Blk');
    expect(html).toContain('Your shortlist');
    expect(html).toContain('Try Blk 440A Clementi Ave 3');
    expect(html).toContain('A showflat for every flat.');
  });
});
