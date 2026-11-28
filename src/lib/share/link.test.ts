import { describe, expect, it } from 'vitest';
import { lookupDemo } from '../data/demo';
import { readParams } from '../ui/params';
import { Session } from '../ui/session.svelte';
import { linkParams, linkQuery, linkUrl } from './link.svelte';

/**
 * Opens a link the way App.svelte does: the session from the link, then the
 * place with what the link asked for, landing on the flat when the link names
 * a lens and a side. The bundled demo block stands in for every postal code.
 */
function open(query: string): Session {
  const params = readParams(`?${query}`);
  const session = new Session({ lens: params.lens, minutes: params.minutes, month: params.month, bearing: params.facing, furnished: !params.bare });
  if (params.postal || params.demo) {
    session.arrive(lookupDemo(), {
      storey: params.storey,
      side: params.side,
      face: params.face,
      along: params.along,
      type: params.type,
      layout: params.layout,
      mirrored: params.mirror
    });
    session.stage = params.skip && session.facade ? 'explore' : 'block';
  } else {
    session.stage = params.skip ? 'explore' : 'landing';
  }
  const wall = params.wall ? session.plan.walls.find((w) => w.id === params.wall) : null;
  if (wall) session.wall = wall;
  if (params.walk) session.stage = 'walk';
  return session;
}

/** The demo flat on its north-north-west side, 25th storey: the flat the brief's example names. */
function demoFlat(): Session {
  const s = new Session({ minutes: 990, month: 5 });
  s.arrive(lookupDemo(), { storey: 25 });
  s.chooseSide(s.sides.find((f) => Math.round(f.bearing) === 328)!, 0.5);
  s.stage = 'explore';
  return s;
}

describe('the link for the view on screen', () => {
  it('is the bare address on the poster', () => {
    const s = new Session();
    expect(linkQuery(s)).toBe('');
  });

  it('is nothing while the camera travels between two stages', () => {
    const s = demoFlat();
    for (const stage of ['opening', 'entering', 'leaving'] as const) {
      s.stage = stage;
      expect(linkParams(s)).toBeNull();
      expect(linkQuery(s)).toBeNull();
    }
  });

  it('names the typical flat by the way it is turned', () => {
    const s = new Session({ minutes: 990, bearing: 40 });
    s.stage = 'explore';
    expect(linkQuery(s)).toBe('lens=space&m=990&facing=40');
    s.lens = 'sun';
    s.setMonth(11);
    s.furnished = false;
    expect(linkQuery(s)).toBe('lens=sun&m=990&month=11&bare=1&facing=40');
  });

  it('names the block, storey and flat on the block stage, and lands there', () => {
    const s = new Session({ minutes: 1035 });
    s.arrive(lookupDemo(), { storey: 25 });
    s.stage = 'block';
    expect(linkQuery(s)).toBe('postal=121440&storey=25&type=3&layout=bto-3room-68&m=1035');
    s.chooseSide(s.sides.find((f) => Math.round(f.bearing) === 328)!, 0.4);
    s.chooseFlat(s.options.find((o) => o.flatType === '4 ROOM')!);
    s.setMirrored(true);
    expect(linkQuery(s)).toBe(`postal=121440&storey=25&side=328&at=40&type=4&layout=${s.candidate!.template.id}&mirror=1&m=1035`);
  });

  it('adds the lens in the flat, so the link lands on the finished model', () => {
    const s = demoFlat();
    s.lens = 'sun';
    expect(linkQuery(s)).toBe('postal=121440&storey=25&side=328&type=3&layout=bto-3room-68&lens=sun&m=990');
  });

  it('names the wall chosen in the Rules lens, and only there', () => {
    const s = demoFlat();
    s.wall = s.plan.walls.find((w) => w.id === 'p-beds')!;
    expect(linkParams(s)?.wall).toBeUndefined();
    s.lens = 'rules';
    expect(linkQuery(s)).toBe('postal=121440&storey=25&side=328&type=3&layout=bto-3room-68&lens=rules&m=990&wall=p-beds');
  });

  it('names the room when walking, and the front door until there is one', () => {
    const s = demoFlat();
    s.stage = 'walk';
    expect(linkParams(s)?.walk).toBe('1');
    expect(linkParams(s, 'living')?.walk).toBe('living');
    expect(linkQuery(s, 'mbr')).toBe('postal=121440&storey=25&side=328&type=3&layout=bto-3room-68&lens=space&m=990&walk=mbr');
  });

  it('carries the walls taken down, in every lens and on a walk, but not on the block stage', () => {
    const s = demoFlat();
    s.lens = 'rules';
    s.removed = ['p-beds', 'p-kitchen-n'];
    expect(linkParams(s)?.removed).toEqual(['p-beds', 'p-kitchen-n']);
    expect(linkQuery(s)).toContain('&removed=p-beds,p-kitchen-n');
    s.lens = 'space';
    expect(linkQuery(s)).toContain('&removed=p-beds,p-kitchen-n');
    s.stage = 'walk';
    expect(linkQuery(s, 'living')).toContain('&removed=p-beds,p-kitchen-n&walk=living');
    s.stage = 'block';
    expect(linkQuery(s)).not.toContain('removed');
  });
});

describe('a link opens on the view it was made from', () => {
  const made: [string, (s: Session) => void][] = [
    ['the demo flat in the Sun lens', (s) => (s.lens = 'sun')],
    [
      'a 4-room, mirrored, to one side, in December, bare',
      (s) => {
        s.chooseFlat(s.options.find((o) => o.flatType === '4 ROOM')!);
        s.chooseSide(s.facade, 0.25);
        s.setMirrored(true);
        s.setMonth(11);
        s.scrub(1015);
        s.furnished = false;
        s.lens = 'sun';
      }
    ],
    [
      'a wall in the Rules lens',
      (s) => {
        s.lens = 'rules';
        s.wall = s.plan.walls.find((w) => w.id === 'p-kitchen-n')!;
      }
    ],
    ['the master bedroom, walking', (s) => (s.stage = 'walk')]
  ];

  for (const [name, change] of made) {
    it(name, () => {
      const s = demoFlat();
      change(s);
      const room = s.stage === 'walk' ? 'mbr' : null;
      const q = linkQuery(s, room)!;
      const o = open(q);
      expect(o.stage).toBe(s.stage);
      expect(o.place?.hit.postal).toBe('121440');
      expect(o.storey).toBe(s.storey);
      // Outside an effect a session's sides are worked out afresh on every read, so they are compared by value.
      expect(o.facade).toEqual(s.facade);
      expect(o.along).toBeCloseTo(s.along, 2);
      expect(o.option?.flatType).toBe(s.option?.flatType);
      expect(o.candidate?.template.id).toBe(s.candidate?.template.id);
      expect(o.mirrored).toBe(s.mirrored);
      expect(o.bearing).toBeCloseTo(s.bearing, 6);
      expect(o.lens).toBe(s.lens);
      expect(Math.round(o.minutes)).toBe(Math.round(s.minutes));
      expect(o.month).toBe(s.month);
      expect(o.furnished).toBe(s.furnished);
      expect(o.wall?.id).toBe(s.wall && s.lens === 'rules' ? s.wall.id : undefined);
      // The same view writes the same link.
      expect(linkQuery(o, room)).toBe(q);
    });
  }

  it('the typical flat, turned', () => {
    const s = new Session({ minutes: 700, month: 2, bearing: 135 });
    s.stage = 'explore';
    s.lens = 'rules';
    const q = linkQuery(s)!;
    const o = open(q);
    expect(o.place).toBeNull();
    expect([o.stage, o.lens, o.bearing, o.month, Math.round(o.minutes)]).toEqual(['explore', 'rules', 135, 2, 700]);
    expect(linkQuery(o)).toBe(q);
  });

  it('a block-stage link lands on the block stage, side and all', () => {
    const s = demoFlat();
    s.stage = 'block';
    const o = open(linkQuery(s)!);
    expect(o.stage).toBe('block');
    expect(o.facade?.bearing).toBe(s.facade?.bearing);
  });

  it('a layout the library no longer has gives way to the one it would pick', () => {
    const o = open('postal=121440&storey=25&side=328&type=3&layout=gone-3room-1&lens=sun&m=990');
    expect(o.candidate?.template.id).toBe('bto-3room-68');
  });
});

describe('the address to send', () => {
  it('is this page with the view in its query, and nothing in its hash', () => {
    const base = 'https://example.github.io/blk/?postal=1#tgWebAppData=abc';
    expect(linkUrl('postal=121440&lens=sun', base)).toBe('https://example.github.io/blk/?postal=121440&lens=sun');
    expect(linkUrl('', base)).toBe('https://example.github.io/blk/');
  });
});
