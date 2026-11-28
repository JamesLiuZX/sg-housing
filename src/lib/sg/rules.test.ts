import { describe, expect, it } from 'vitest';
import { clearAreaSqm } from '../plan/geometry';
import { hero4room } from '../plan/hero4room';
import { templateById } from '../plan/templates';
import type { Plan, Wall } from '../plan/types';
import {
  CAVEAT,
  RULES,
  SOURCES,
  TOPICS,
  bathNote,
  bathYears,
  canTry,
  findRules,
  flatAge,
  isOlder,
  joinedNames,
  joinedSpace,
  legendFor,
  ruleById,
  rulesFor,
  verdictFor,
  wallLength,
  wallPlace
} from './rules';

const wall = (plan: Plan, id: string): Wall => {
  const w = plan.walls.find((x) => x.id === id);
  if (!w) throw new Error(`no wall ${id} in ${plan.id}`);
  return w;
};
const plan = (id: string): Plan => {
  const t = templateById(id);
  if (!t) throw new Error(`no layout ${id}`);
  return t.plan;
};

const NEW = flatAge(2017, [2001, 2019], 2026);
const RECENT = flatAge(2025, null, 2026);
const ENDING = flatAge(2023, null, 2026);
const OLD = flatAge(1984, [1975, 1990], 2026);
const TYPICAL_OLD = flatAge(null, [1975, 1990], 2026);
const UNKNOWN = flatAge(null, null, 2026);

describe('rule cards', () => {
  it('give every card an answer of three words or fewer, from the four answers', () => {
    for (const r of RULES) {
      expect(['Not allowed', 'Permit needed', 'No permit needed', 'Conditions apply']).toContain(r.answer);
      expect(r.answer.split(' ').length).toBeLessThanOrEqual(3);
    }
  });

  it('give every card a sentence, conditions, a topic and at least one HDB source with the date it was read', () => {
    expect(RULES.length).toBeGreaterThanOrEqual(12);
    expect(new Set(RULES.map((r) => r.id)).size).toBe(RULES.length);
    for (const r of RULES) {
      expect(r.what).toMatch(/^[A-Z].+\.$/);
      expect(r.conditions.length).toBeGreaterThan(0);
      for (const c of r.conditions) expect(c).toMatch(/^[A-Z0-9].+[.:]$/);
      expect(TOPICS).toContain(r.topic);
      expect(r.sources.length).toBeGreaterThan(0);
      for (const s of r.sources) {
        expect(s.url).toMatch(/^https:\/\/www\.(hdb|mynicehome)\.gov\.sg\//);
        expect(s.read).toBe('28 Nov 2026');
      }
      // The main source is HDB's own renovation pages.
      expect(r.sources[0].url).toMatch(/^https:\/\/www\.hdb\.gov\.sg\//);
    }
  });

  it('cover the works people ask about most', () => {
    for (const id of ['partition', 'structural', 'shelter', 'new-wall', 'bath-tiles', 'bath-bigger', 'floors', 'windows', 'doors', 'aircon', 'electrical', 'plumbing', 'contractor', 'hours']) {
      expect(ruleById(id), id).toBeDefined();
    }
  });

  it('say no marketing words and no exclamation marks', () => {
    const all = RULES.flatMap((r) => [r.title, r.what, ...r.conditions]).join(' ');
    expect(all).not.toMatch(/!|simply|seamless|easily/i);
  });

  it('keep the facts as HDB states them', () => {
    expect(ruleById('floors')!.conditions.join(' ')).toContain('50 mm');
    expect(ruleById('bath-bigger')!.what).toContain('600 mm');
    expect(ruleById('bath-bigger')!.what).toContain('0.6 m²');
    expect(ruleById('hours')!.what).toContain('9am to 6pm');
    expect(ruleById('hours')!.what).toContain('9am to 5pm');
    expect(ruleById('contractor')!.conditions.join(' ')).toContain('S$5,000');
    expect(ruleById('shelter')!.conditions.join(' ')).toContain('1996');
  });
});

describe('rule cards say no more than their pages', () => {
  it('put HDB’s ban on replacing full-height windows first, then how a barrier is replaced where HDB allows it', () => {
    const w = ruleById('windows')!.conditions;
    expect(w[0]).toBe('Full-height, three-quarter and bay windows may not be replaced; HDB may allow it where a damaged frame has to be replaced whole.');
    expect(w[1]).toMatch(/^Where HDB allows it, the safety barrier/);
  });

  it('give the shelter, air-con pipe and DIY lines in the pages’ own strength', () => {
    expect(ruleById('shelter')!.conditions).toContain('HDB has built one into every flat since 1996.');
    expect(rulesFor(flatAge(1976)).find((r) => r.id === 'shelter')!.conditions[0]).toBe('This block was completed in 1976, before 1996: its flats may have none.');
    expect(ruleById('aircon')!.conditions.join(' ')).toContain('a tiled precast facade panel takes one 50 by 50 mm opening at most');
    expect(ruleById('aircon')!.conditions.join(' ')).not.toMatch(/never through concrete/);
    expect(ruleById('hours')!.conditions).toContain('HDB asks for no DIY drilling or hammering between 10.30pm and 7am.');
  });
});

describe('rule cards for a flat of a known age', () => {
  it('need no permit for air-conditioning in a block completed from 1994', () => {
    const aircon = rulesFor(NEW).find((r) => r.id === 'aircon')!;
    expect(aircon.answer).toBe('No permit needed');
    expect(aircon.what).toContain('2017');
  });

  it('put conditions on air-conditioning in a block completed before 1994', () => {
    const aircon = rulesFor(OLD).find((r) => r.id === 'aircon')!;
    expect(aircon.answer).toBe('Conditions apply');
    expect(aircon.tone).toBe('wet');
    expect(aircon.what).toContain('1984');
  });

  it('leave the cards as written when the year is not known', () => {
    expect(rulesFor(UNKNOWN)).toEqual([...RULES]);
    expect(rulesFor(TYPICAL_OLD)).toEqual([...RULES]);
  });

  it('say when the wiring is past its 25 years', () => {
    expect(rulesFor(OLD).find((r) => r.id === 'electrical')!.conditions.at(-1)).toContain('1984');
    expect(rulesFor(NEW).find((r) => r.id === 'electrical')!.conditions).toEqual(ruleById('electrical')!.conditions);
  });

  it('say a block before 1991 may have asbestos, and one before 1996 has no shelter', () => {
    expect(rulesFor(OLD).find((r) => r.id === 'ceiling')!.conditions.at(-1)).toContain('1984');
    expect(rulesFor(OLD).find((r) => r.id === 'shelter')!.conditions[0]).toContain('1984');
    expect(rulesFor(NEW).find((r) => r.id === 'shelter')!.conditions).toEqual(ruleById('shelter')!.conditions);
  });

  it('put the bathroom’s 3 years first on both bathroom cards', () => {
    for (const id of ['bath-tiles', 'bath-bigger']) expect(rulesFor(RECENT).find((r) => r.id === id)!.conditions[0]).toContain('until 2028');
  });
});

describe('the bathroom’s first 3 years', () => {
  it('run from the block’s completion', () => {
    expect(bathYears(RECENT)).toBe('within');
    expect(bathYears(ENDING)).toBe('ending');
    expect(bathYears(NEW)).toBe('over');
    expect(bathYears(UNKNOWN)).toBe('unknown');
  });

  it('are said for this flat', () => {
    expect(bathNote(RECENT)).toBe('Completed 2025: until 2028, the bathroom tiles HDB laid stay, and the bathroom cannot be enlarged.');
    expect(bathNote(ENDING)).toContain('end during 2026');
    expect(bathNote(NEW)).toBe('Completed 2017: the bathroom’s first 3 years are over.');
    expect(bathNote(UNKNOWN)).toContain('In a new flat');
  });
});

describe('older flats', () => {
  it('are blocks completed before 1996, or layouts of that era when the year is not known', () => {
    expect(isOlder(OLD)).toBe(true);
    expect(isOlder(TYPICAL_OLD)).toBe(true);
    expect(isOlder(NEW)).toBe(false);
    expect(isOlder(UNKNOWN)).toBe(false);
    // A known year outranks the layout's era.
    expect(isOlder(flatAge(2005, [1975, 1990], 2026))).toBe(false);
  });
});

describe('a wall’s verdict', () => {
  it('leaves parapets out', () => {
    expect(verdictFor(wall(hero4room, 'corridor-parapet'), hero4room, NEW)).toBeNull();
  });

  it('does not allow an external wall to be hacked, and offers no try', () => {
    const v = verdictFor(wall(hero4room, 'facade'), hero4room, NEW)!;
    expect(v).toMatchObject({ tone: 'no', title: 'External wall', answer: 'Not allowed', canTry: false, certain: true });
    expect(v.stays).toBeTruthy();
    expect(v.rule.id).toBe('structural');
  });

  it('does not allow a structural wall to be hacked', () => {
    const v = verdictFor(wall(hero4room, 's-living'), hero4room, NEW)!;
    expect(v).toMatchObject({ tone: 'no', title: 'Structural wall', answer: 'Not allowed', canTry: false });
    expect(v.notes).toEqual([]);
  });

  it('adds the bathroom rule to a solid wall on a bathroom', () => {
    const v = verdictFor(wall(hero4room, 's-bath'), hero4room, RECENT)!;
    expect(v.answer).toBe('Not allowed');
    expect(v.notes[0]).toContain('until 2028');
  });

  it('does not allow a shelter wall to be hacked', () => {
    const v = verdictFor(wall(hero4room, 'hs-w'), hero4room, NEW)!;
    expect(v).toMatchObject({ tone: 'shelter', title: 'Household shelter wall', answer: 'Not allowed', canTry: false });
    expect(v.rule.id).toBe('shelter');
    expect(v.notes).toEqual([]);
  });

  it('says a shelter drawn in a block completed before 1996 may not be there', () => {
    const v = verdictFor(wall(hero4room, 'hs-w'), hero4room, OLD)!;
    expect(v.notes[0]).toContain('1984');
  });

  it('lets a partition come down with a permit, and offers to try it', () => {
    const v = verdictFor(wall(hero4room, 'p-kitchen-e'), hero4room, NEW)!;
    expect(v).toMatchObject({ tone: 'yes', title: 'Partition wall', answer: 'Permit needed', canTry: true, stays: null, certain: true });
    expect(v.rule.id).toBe('partition');
    expect(v.notes).toEqual([]);
  });

  it('puts conditions on a bathroom wall, which moves out 600 mm at most and is not tried', () => {
    const v = verdictFor(wall(hero4room, 'p-bath-n'), hero4room, NEW)!;
    expect(v).toMatchObject({ tone: 'wet', title: 'Bathroom wall', answer: 'Conditions apply', canTry: false });
    expect(v.stays).toContain('600 mm');
    expect(v.rule.id).toBe('bath-bigger');
    expect(v.notes[0]).toContain('over');
  });

  it('is less certain for a wall of an older flat, and says so', () => {
    const p = plan('newgen-4room-94');
    const v = verdictFor(wall(p, 'p-beds'), p, OLD)!;
    expect(v.answer).toBe('Permit needed');
    expect(v.certain).toBe(false);
    expect(v.notes.at(-1)).toContain('Less certain');
    expect(verdictFor(wall(p, 'p-beds'), p, TYPICAL_OLD)!.certain).toBe(false);
    // Structural walls of an older flat are the cautious reading, and say so too.
    expect(verdictFor(wall(p, 's-mbr-s'), p, OLD)!.certain).toBe(false);
  });

  it('puts the gas rule on a wall between a kitchen and a bedroom', () => {
    const p = plan('improved-3room-65');
    const v = verdictFor(wall(p, 'p-bed1-e'), p, OLD)!;
    expect(v.answer).toBe('Conditions apply');
    expect(v.why).toContain('gas');
    expect(v.canTry).toBe(true);
    // Two bedrooms either side of a wall are no matter for gas.
    expect(verdictFor(wall(hero4room, 'p-beds'), hero4room, NEW)!.why).not.toContain('gas');
  });

  it('gives a bathroom wall in a block still in its first 3 years that as its reason', () => {
    const v = verdictFor(wall(hero4room, 'p-bath-n'), hero4room, RECENT)!;
    expect(v.why).toContain('until 2028');
    expect(v.notes).toEqual([]);
  });

  it('works without a plan or an age', () => {
    expect(verdictFor(wall(hero4room, 'p-beds'))!.answer).toBe('Permit needed');
  });

  it('agrees with canTry on every wall of every layout', () => {
    for (const id of ['bto-4room-93', 'point-4room-87', 'improved-3room-65', 'newgen-4room-94', 'bto-5room-113']) {
      const p = plan(id);
      for (const w of p.walls) {
        const v = verdictFor(w, p, NEW);
        if (v) expect(v.canTry, `${id} ${w.id}`).toBe(canTry(w));
        else expect(w.kind).toBe('parapet');
      }
    }
  });

  it('keeps the standing caveat', () => {
    expect(CAVEAT).toBe('Typical for this flat type. Your HDB floor plan and permit decide.');
  });
});

describe('the key', () => {
  it('shows the shelter where the flat has one', () => {
    const l = legendFor(hero4room, NEW);
    expect(l.keys.map((k) => k.tone)).toEqual(['no', 'shelter', 'yes', 'wet']);
    expect(l.note).toBeNull();
  });

  it('leaves the shelter out of an older flat and says what is known: the block came before 1996, so its flats may have none', () => {
    const l = legendFor(plan('newgen-4room-94'), OLD);
    expect(l.keys.map((k) => k.tone)).toEqual(['no', 'yes', 'wet']);
    expect(l.note).toBe('This block was completed in 1984, before HDB began building a household shelter into every flat in 1996, so its flats may have none.');
    // Blk 19 Ghim Moh Rd, completed in 1976.
    expect(legendFor(plan('improved-3room-65'), flatAge(1976, null, 2026)).note).toBe(
      'This block was completed in 1976, before HDB began building a household shelter into every flat in 1996, so its flats may have none.'
    );
  });

  it('with no year to go on, says the layout has none and what HDB says, and nothing about the flat', () => {
    const l = legendFor(plan('newgen-4room-94'), TYPICAL_OLD);
    expect(l.note).toBe('This layout has no household shelter. HDB has built one into every flat since 1996.');
    expect(l.note).not.toMatch(/may have|has one\b/);
  });

  it('says a newer flat shown with an older layout has a shelter all the same', () => {
    expect(legendFor(plan('improved-3room-65'), flatAge(2004, null, 2026)).note).toContain('2004');
  });
});

describe('finding a rule', () => {
  it('finds the card for a word people use', () => {
    expect(findRules(RULES, 'aircon')[0].id).toBe('aircon');
    expect(findRules(RULES, 'air con')[0].id).toBe('aircon');
    expect(findRules(RULES, 'bomb shelter')[0].id).toBe('shelter');
    expect(findRules(RULES, 'grilles')[0].id).toBe('doors');
    expect(findRules(RULES, 'digital lock')[0].id).toBe('doors');
    expect(findRules(RULES, 'DRC')[0].id).toBe('contractor');
    expect(findRules(RULES, 'sunday')[0].id).toBe('hours');
  });

  it('reads a question', () => {
    expect(findRules(RULES, 'Can I hack the kitchen wall?')[0].id).toBe('partition');
    expect(findRules(RULES, 'can i change my toilet tiles')[0].id).toBe('bath-tiles');
    expect(findRules(RULES, 'vinyl flooring')[0].id).toBe('floors');
  });

  it('matches the start of a word', () => {
    expect(findRules(RULES, 'tile').map((r) => r.id)).toContain('floors');
    expect(findRules(RULES, 'win')[0].id).toBe('windows');
  });

  it('gives everything back for an empty query, and nothing for nonsense', () => {
    expect(findRules(RULES, '  ')).toEqual([...RULES]);
    expect(findRules(RULES, 'zzzqx')).toEqual([]);
  });
});

describe('where a wall is', () => {
  it('names the rooms on each side', () => {
    expect(wallPlace(hero4room, wall(hero4room, 'p-beds'))).toBe('Between Bedroom 2 and Bedroom 3');
    expect(wallPlace(hero4room, wall(hero4room, 'p-kitchen-e'))).toBe('Between Kitchen and Dining');
  });

  it('gives its length on the centreline', () => {
    expect(wallLength(wall(hero4room, 'p-kitchen-e'))).toBe('3.6 m');
  });
});

describe('what taking walls down joins', () => {
  it('is nothing while the wall stands', () => {
    expect(joinedSpace(hero4room, [], wall(hero4room, 'p-kitchen-e'))).toBeNull();
  });

  it('makes the rooms either side one space, with the wall’s strip of floor', () => {
    const j = joinedSpace(hero4room, ['p-kitchen-e'], wall(hero4room, 'p-kitchen-e'))!;
    // In the order the wall was introduced: "Between Kitchen and Dining".
    expect(joinedNames(j)).toBe('Kitchen and Dining');
    const kitchen = clearAreaSqm(hero4room, hero4room.rooms.find((r) => r.id === 'kitchen')!);
    const dining = clearAreaSqm(hero4room, hero4room.rooms.find((r) => r.id === 'dining')!);
    // The two clear floors, and the 3.6 m by 100 mm strip where the wall stood.
    expect(j.areaSqm).toBeCloseTo(kitchen + dining + 0.36, 1);
  });

  it('finds the wall by id, as the interface hands it a reactive copy', () => {
    const copy = { ...wall(hero4room, 'p-kitchen-e') };
    expect(joinedSpace(hero4room, ['p-kitchen-e'], copy)?.rooms.length).toBe(2);
  });

  it('joins rooms across every wall that is down', () => {
    const j = joinedSpace(hero4room, ['p-beds', 'p-bed3-s'], wall(hero4room, 'p-beds'))!;
    expect(j.rooms).toContain('Bedroom 2');
    expect(j.rooms).toContain('Bedroom 3');
    expect(j.rooms).toContain('Hallway');
    const two = joinedSpace(hero4room, ['p-beds'], wall(hero4room, 'p-beds'))!;
    expect(j.areaSqm).toBeGreaterThan(two.areaSqm);
  });
});

describe('sources', () => {
  it('are HDB’s pages, and MyNiceHome’s', () => {
    expect(SOURCES.building.url).toBe('https://www.hdb.gov.sg/managing-my-home/renovation-and-maintenance/renovation/renovation-guidelines/building-works');
    expect(SOURCES.mynicehome.url).toBe('https://www.mynicehome.gov.sg/get-settled-in/hdb-renovation-guide/');
  });
});
