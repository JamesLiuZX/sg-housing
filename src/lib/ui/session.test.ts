import { describe, expect, it } from 'vitest';
import { lookupDemo } from '../data/demo';
import type { BlockLookup } from '../data/types';
import { Session, STOREYS_UNKNOWN } from './session.svelte';

/** The demo block as it would be with HDB's property record unavailable. */
function noRecord(resales = true): BlockLookup {
  const d = lookupDemo();
  return {
    ...d,
    facts: { status: 'unavailable', service: 'datagov', reason: 'timeout' },
    resales: resales ? d.resales : { status: 'unavailable', service: 'datagov', reason: 'timeout' }
  };
}

describe('a block whose height is not on record', () => {
  it("never cuts a link's storey down to the stand-in height", () => {
    const s = new Session();
    s.arrive(noRecord(false), { storey: 40, type: '4 ROOM' });
    expect(s.storeysKnown).toBeNull();
    expect(s.storey).toBe(40);
    expect(s.storeys).toBeGreaterThanOrEqual(40);
  });

  it('stands at least as tall as its resales show, from the bottom of the highest range, not its top', () => {
    const s = new Session();
    s.arrive(noRecord(true));
    // The demo's resales reach the 28 TO 30 range: at least 28 storeys, not 30.
    expect(s.storeys).toBe(28);
    // With nothing at all on record, the stand-in.
    const bare = new Session();
    bare.arrive(noRecord(false));
    expect(bare.storeys).toBe(STOREYS_UNKNOWN);
  });

  it('takes the record when it loads on a second try, keeping the storey', () => {
    const s = new Session();
    s.stage = 'block';
    s.arrive(noRecord(false), { storey: 25 });
    const d = lookupDemo();
    s.refresh({ ...s.place!, facts: d.facts, resales: d.resales });
    expect(s.storeysKnown).toBe(30);
    expect(s.storeys).toBe(30);
    expect(s.storey).toBe(25);
  });
});

describe('an asking price', () => {
  it('stays with the flat it was given for, and comes back with it', () => {
    const s = new Session();
    s.arrive(lookupDemo(), { listed: { kind: 'range', from: 11, to: 15 }, type: '4 ROOM', asking: 828000 });
    expect(s.option?.flatType).toBe('4 ROOM');
    expect(s.asking).toBe(828000);
    // Another type: not this listing's flat.
    s.chooseFlat(s.options.find((o) => o.flatType === '3 ROOM')!);
    expect(s.asking).toBeNull();
    s.chooseFlat(s.options.find((o) => o.flatType === '4 ROOM')!);
    expect(s.asking).toBe(828000);
    // Within the listed storeys it stands; below them it does not.
    s.setStorey(15);
    expect(s.asking).toBe(828000);
    s.setStorey(2);
    expect(s.asking).toBeNull();
  });

  it('typed in, is for the flat on screen and its range of three storeys', () => {
    const s = new Session();
    s.arrive(lookupDemo(), { storey: 25, type: '3 ROOM' });
    s.asking = 900000;
    expect(s.asking).toBe(900000);
    s.setStorey(27);
    expect(s.asking).toBe(900000);
    s.setStorey(28);
    expect(s.asking).toBeNull();
    // A new arrival with no price clears it.
    s.arrive(lookupDemo(), { storey: 25, type: '3 ROOM' });
    expect(s.asking).toBeNull();
  });
});

describe('a flat type the block does not have', () => {
  it('is not taken on trust when the records list the block’s types', () => {
    const s = new Session();
    s.arrive(lookupDemo(), { storey: 8, type: '5 ROOM' });
    expect(s.options.some((o) => o.flatType === '5 ROOM')).toBe(false);
    expect(s.option?.flatType).not.toBe('5 ROOM');
    expect(s.absent).toBe('5 ROOM');
    // Choosing a type clears the note.
    s.chooseFlat(s.options[0]);
    expect(s.absent).toBeNull();
  });

  it('is kept when the records did not load, since nothing says it is not there', () => {
    const s = new Session();
    const d = lookupDemo();
    s.arrive({ ...d, facts: { status: 'unavailable', service: 'datagov', reason: 'network' }, resales: { status: 'unavailable', service: 'datagov', reason: 'network' } }, { type: '5 ROOM' });
    expect(s.option?.flatType).toBe('5 ROOM');
    expect(s.absent).toBeNull();
  });
});

describe('the layout a link names', () => {
  it('stands when it is the one the library picks for the block', () => {
    const s = new Session();
    s.arrive(lookupDemo(), { storey: 25, type: '3 ROOM', layout: 'bto-3room-68' });
    expect(s.candidate?.template.id).toBe('bto-3room-68');
  });

  it('is not kept when it does not fit the block, so no plan of another era is called typical', () => {
    const s = new Session();
    s.arrive(lookupDemo(), { storey: 25, type: '3 ROOM', layout: 'improved-3room-65' });
    expect(s.candidate?.template.id).not.toBe('improved-3room-65');
  });
});

describe('the sales of a storey', () => {
  it('are not kept on the session: each sheet reads them from every sale on record (ui/sales.ts), never the 30 newest alone', () => {
    const s = new Session();
    s.arrive(lookupDemo(), { storey: 25, type: '3 ROOM' });
    // The session's old `sales` read only the newest 30 sales, which is how the agent letter once missed older ones.
    expect('sales' in s).toBe(false);
    expect(s.resales?.sales?.length).toBeGreaterThan(0);
  });
});
