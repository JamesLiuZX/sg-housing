import { describe, expect, it } from 'vitest';
import { polyArea } from '../geometry';
import { validatePlan } from '../validate';
import { pickTemplates, templateById, templates, type FlatFacts, type Template } from './index';

describe('template library', () => {
  it('has one entry per id, and each entry is the plan it names', () => {
    const ids = templates.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of templates) {
      expect(t.plan.id).toBe(t.id);
      expect(templateById(t.id)).toBe(t);
    }
  });

  for (const t of templates) {
    describe(t.id, () => {
      it('validates with nothing to report', () => {
        expect(validatePlan(t.plan)).toEqual([]);
      });

      it('claims an area range and lease range that contain the drawing itself', () => {
        const drawn = t.plan.rooms.reduce((s, r) => s + polyArea(r.poly), 0) / 1e6;
        expect(t.area[0]).toBeLessThanOrEqual(t.plan.areaSqm);
        expect(t.area[1]).toBeGreaterThanOrEqual(t.plan.areaSqm);
        expect(Math.abs(drawn - t.plan.areaSqm) / t.plan.areaSqm).toBeLessThanOrEqual(0.03);
        expect(t.lease[0]).toBeLessThanOrEqual(t.lease[1]);
      });
    });
  }
});

describe('pickTemplates', () => {
  const best = (...args: Parameters<typeof pickTemplates>) => pickTemplates(...args)[0];

  // Stand-ins for the older layouts drawn on other tracks, carrying the fields those layouts carry, so the picker
  // is tested the same before and after they join the library. Each borrows a plan of its type, at its own size.
  const like = (t: Template, id: string, areaSqm: number, rest: Partial<Template>): Template => ({ ...t, id, plan: { ...t.plan, areaSqm }, blurb: id, ...rest });
  const T3 = templateById('bto-3room-68')!;
  const T4 = templateById('bto-4room-93')!;
  const T5 = templateById('bto-5room-113')!;
  const OLDER: Template[] = [
    like(T3, 'fixture-3room-improved-corridor', 65, { models: ['Improved'], area: [59, 70], lease: [1968, 1988], form: 'slab' }),
    like(T3, 'fixture-3room-model-a-point', 69, { models: ['Model A'], area: [64, 70], lease: [2008, 2018], form: 'point' }),
    like(T4, 'fixture-4room-new-generation', 94, { models: ['New Generation'], area: [91, 99], lease: [1975, 1990], form: 'slab' }),
    like(T5, 'fixture-5room-improved', 120, { models: ['Improved'], area: [117, 128], lease: [1984, 1999], form: 'slab' })
  ];
  const library = [...templates, ...OLDER];

  it('gives a 4-room Model A of 87 m² leased in 2018 the BTO 4-room, as a good match', () => {
    const c = best({ flatType: '4 ROOM', model: 'Model A', areaSqm: 87, leaseStart: 2018 });
    expect(c.template.id).toBe('bto-4room-93');
    expect(c.fit).toBe('good');
    expect(c.confidence).toBeGreaterThan(0.9);
    expect(c.reason).toBe('Matches on flat type, model, floor area and lease start.');
  });

  it('says in one sentence what differs, set against what the layout was drawn for', () => {
    // The 1980s New Generation layout is offered first for a flat of 1990; the BTO layout further down still says what differs.
    const c = pickTemplates({ flatType: '4 ROOM', model: 'Model A', areaSqm: 104, leaseStart: 1990 }).find((x) => x.template.id === 'bto-4room-93')!;
    expect(c.template.id).toBe('bto-4room-93');
    expect(c.fit).toBe('loose');
    expect(c.confidence).toBeLessThan(0.1);
    expect(c.reason).toBe('Drawn for a 93 m² flat from 2001 to 2019; this one is 104 m² and from 1990.');
    const ng = best({ flatType: '4 ROOM', model: 'New Generation', areaSqm: 100, leaseStart: 1985 }, library);
    expect(ng.template.models).toEqual(['New Generation']);
    expect(ng.fit).toBe('close');
    expect(ng.reason).toBe('Drawn for a 94 m² flat; this one is 100 m².');
    expect(best({ flatType: '4 ROOM', model: 'Premium Apartment', areaSqm: 80, leaseStart: 2016, form: 'point' }, library).reason).toBe('Drawn for an 87 m² flat; this one is 80 m².');
    expect(best({ flatType: '4 ROOM', model: 'Simplified', areaSqm: 84, leaseStart: 1987 }, library).reason).toBe('Drawn for a 94 m² New Generation flat; this one is 84 m² and Simplified.');
  });

  it('calls a layout good only when type, model, area and lease all agree', () => {
    for (const c of pickTemplates({ flatType: '4 ROOM', model: 'Model A', areaSqm: 93 }, library)) expect(c.fit).not.toBe('good');
    const c = best({ flatType: '4 ROOM', model: 'Model A', areaSqm: 93 }, library);
    expect(c.template.id).toBe('bto-4room-93');
    expect(c.fit).toBe('close');
    expect(c.reason).toBe('Matches on flat type, model and floor area; the lease start would make the match surer.');
  });

  it('puts a layout that agrees on everything known before one that scores higher but differs', () => {
    const A: Template = { ...T4, id: 'any-block', area: [90, 96], lease: [2000, 2020] };
    const B: Template = { ...T4, id: 'point-only', area: [86, 89], lease: [2000, 2020], form: 'point' };
    const list = pickTemplates({ flatType: '4 ROOM', model: 'Model A', areaSqm: 89, leaseStart: 2010 }, [A, B]);
    expect(list.map((c) => [c.template.id, c.fit])).toEqual([
      ['point-only', 'good'],
      ['any-block', 'close']
    ]);
    expect(list[1].confidence).toBeGreaterThan(list[0].confidence);
  });

  it('tells a point block from a corridor block where the block says which', () => {
    const at = (form?: 'point' | 'slab') => best({ flatType: '3 ROOM', model: 'Model A', areaSqm: 68, leaseStart: 2013, form }, library);
    expect(at('point').template.form).toBe('point');
    expect(at('point').fit).toBe('good');
    expect(at('point').reason).toBe('Matches on flat type, model, floor area, lease start and kind of block.');
    expect(at('slab').template.id).toBe('bto-3room-68');
    expect(at(undefined).template.id).toBe('bto-3room-68');
    const pointInSlab = pickTemplates({ flatType: '3 ROOM', model: 'Model A', areaSqm: 68, leaseStart: 2013, form: 'slab' }, library).find((c) => c.template.form === 'point')!;
    expect(pointInSlab.fit).toBe('close');
    expect(pointInSlab.reason).toBe('Drawn for a flat in a point block; this one is in a corridor block.');
  });

  // The seven listings of S/listings whose flats Blk can draw, as their blocks' records describe them: flat type,
  // the usual model and area of that type in the block, the lease start, and the kind of block its footprint shows.
  // The other two are an executive maisonette and a jumbo flat, which have no layout (candidates.test.ts).
  const LISTINGS: [string, FlatFacts, (t: Template) => boolean][] = [
    ['525B Pasir Ris St 51, 13 storeys, 2014', { flatType: '4 ROOM', model: 'Model A', areaSqm: 93, leaseStart: 2015, form: 'point' }, (t) => t.id === 'bto-4room-93'],
    ['55 Havelock Rd, 36 storeys, 2011', { flatType: '3 ROOM', model: 'Model A', areaSqm: 69, leaseStart: 2013, form: 'point' }, (t) => t.form === 'point' && t.models.includes('Model A')],
    ['225 Serangoon Ave 4, 12 storeys, 1984', { flatType: '4 ROOM', model: 'New Generation', areaSqm: 94, leaseStart: 1985 }, (t) => t.models.includes('New Generation')],
    ['19 Ghim Moh Rd, 14 storeys, 1976', { flatType: '3 ROOM', model: 'Improved', areaSqm: 65, leaseStart: 1977, form: 'slab' }, (t) => t.models.includes('Improved') && t.form === 'slab'],
    ['326 Sembawang Cres, 15 storeys, 1997', { flatType: '5 ROOM', model: 'Improved', areaSqm: 122, leaseStart: 1999, form: 'slab' }, (t) => t.models.includes('Improved') && t.lease[1] < 2003],
    ['87 Dawson Rd, 47 storeys, 2015', { flatType: '4 ROOM', model: 'Premium Apartment', areaSqm: 87, leaseStart: 2016, form: 'point' }, (t) => t.id === 'point-4room-87'],
    ['422B Northshore Dr, 26 storeys, 2021', { flatType: '4 ROOM', model: 'Model A', areaSqm: 93, leaseStart: 2021 }, (t) => t.id === 'open-4room-93']
  ];
  for (const [where, facts, right] of LISTINGS) {
    it(`offers the right layout, as a good match, for the listing at ${where}`, () => {
      const c = best(facts, library);
      expect(right(c.template), `${c.template.id}: ${c.reason}`).toBe(true);
      expect(c.fit).toBe('good');
    });
  }

  it('offers the point-block 4-room for the same block without its balcony, saying so', () => {
    const c = best({ flatType: '4 ROOM', model: 'Premium Apartment', areaSqm: 83, leaseStart: 2016, form: 'point' }, library);
    expect(c.template.id).toBe('point-4room-87');
    expect(c.fit).toBe('good');
  });

  it('ranks an older layout first for an older flat, once the library has one', () => {
    // A stand-in for the late-1980s 4-room Model A, so the ranking can be tested before that drawing exists.
    const older: Template = {
      ...templates[0],
      id: 'a-4room-104',
      models: ['Model A', 'Improved'],
      area: [100, 110],
      lease: [1985, 1997],
      blurb: 'A 4-room Model A of the late 1980s.'
    };
    const library = [...templates, older];
    expect(best({ flatType: '4 ROOM', model: 'Model A', areaSqm: 104, leaseStart: 1990 }, library).template.id).toBe('a-4room-104');
    expect(best({ flatType: '4 ROOM', model: 'Model A', areaSqm: 87, leaseStart: 2018 }, library).template.id).toBe('bto-4room-93');
    // The floor area alone is enough to tell them apart, and the lease alone too.
    expect(best({ flatType: '4 ROOM', areaSqm: 105 }, library).template.id).toBe('a-4room-104');
    expect(best({ flatType: '4 ROOM', leaseStart: 2016 }, library).template.id).toBe('bto-4room-93');
    // All are offered, best first: the 1980s layout before the BTO one.
    expect(pickTemplates({ flatType: '4 ROOM', model: 'Model A', areaSqm: 104, leaseStart: 1990 }, library).map((c) => c.template.id).slice(0, 3)).toEqual(['a-4room-104', 'newgen-4room-94', 'bto-4room-93']);
  });

  it('matches current 3-room and 5-room flats to their layouts', () => {
    expect(best({ flatType: '3 ROOM', model: 'Model A', areaSqm: 68, leaseStart: 2016 }).template.id).toBe('bto-3room-68');
    expect(best({ flatType: '3 ROOM', model: 'Model A', areaSqm: 68, leaseStart: 2016 }).fit).toBe('good');
    expect(best({ flatType: '5 ROOM', model: 'Improved', areaSqm: 113, leaseStart: 2019 }).template.id).toBe('bto-5room-113');
    expect(best({ flatType: '5 ROOM', model: 'Improved', areaSqm: 113, leaseStart: 2019 }).fit).toBe('good');
  });

  it('reads flat types and models however they are written', () => {
    const c = best({ flatType: '4-room', model: 'MODEL A', areaSqm: 93, leaseStart: 2015 });
    expect(c.template.id).toBe('bto-4room-93');
    expect(c.fit).toBe('good');
  });

  it('asks for more when only the flat type is known', () => {
    const c = best({ flatType: '3 ROOM' }, library);
    expect(c.template.id).toBe('bto-3room-68');
    expect(c.fit).toBe('close');
    expect(c.reason).toBe('Matches on flat type; the model, floor area and lease start would make the match surer.');
  });

  it('offers a New Generation 3-room of 1980 the 1970s Improved layout as a close match, naming the difference', () => {
    const c = best({ flatType: '3 ROOM', model: 'New Generation', areaSqm: 67, leaseStart: 1980 }, library);
    expect(c.template.models).toEqual(['Improved']);
    expect(c.template.form).toBe('slab');
    expect(c.fit).toBe('close');
    expect(c.reason).toBe('Drawn for an Improved flat; this one is New Generation.');
  });

  it('offers the nearest size, marked loose, for a flat type the library does not have', () => {
    const list = pickTemplates({ flatType: 'EXECUTIVE', model: 'Apartment', areaSqm: 145, leaseStart: 1995 });
    expect(list[0].template.id).toBe('improved-5room-120');
    expect(list.every((c) => c.fit === 'loose' && c.confidence <= 0.2)).toBe(true);
    expect(list[0].reason).toContain('There is no executive layout yet.');
  });
});
