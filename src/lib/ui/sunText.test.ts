import { describe, expect, it } from 'vitest';
import { lookupDemo } from '../data/demo';
import { facades } from '../data/facades';
import { knownNeighbourHeights } from '../data/neighbours';
import { northForFacing } from '../plan/facing';
import { templateById } from '../plan/templates';
import { openScene, roomsAt, shadeScene, sunDay, sunYear, windowsAt, type ShadeScene } from '../sg/shade';
import { sunAt, sunTimes } from '../sg/solar';
import { layoutFor } from './candidates';
import { flatOptions, usualOption } from './place';
import { Session } from './session.svelte';
import { blockerName, buildingName, corridorCounted, duration, monthRanges, sunSummary, windowedRooms, yearFindings } from './sunText';

const june = { year: 2026, month: 5, day: 21 };
const look = lookupDemo();
const block = look.block.data;
const plan = layoutFor(usualOption(look, flatOptions(look)), look).candidate!.template.plan;
const side = facades(block.footprint).reduce((a, b) => (Math.abs(b.bearing - 328) < Math.abs(a.bearing - 328) ? b : a));

function demo(storey: number, neighbourStoreys = knownNeighbourHeights(block).storeys): ShadeScene {
  return shadeScene({
    block,
    storeys: 30,
    storeysKnown: true,
    neighbourStoreys,
    neighbourKinds: Object.fromEntries(knownNeighbourHeights(block).found.map((h) => [h.postal, h.kind])),
    plan,
    bearing: northForFacing(plan, side.bearing),
    storey,
    facade: side,
    along: 0.5
  });
}

function say(scene: ShadeScene, minutes: number, date = june): string {
  const sun = sunAt(date, minutes);
  return sunSummary(plan, roomsAt(windowsAt(scene, sun)), sunDay(scene, date), sun, minutes, sunTimes(date).rise);
}

describe('the sun sentence, true to the blocks round the flat', () => {
  it('names the rooms in sun and the block that will take it', () => {
    expect(say(demo(25), 14 * 60)).toBe('Direct sun now in the living room and both bedrooms. Blk 440B shades the living room from 4:25 pm.');
  });

  it('says which block shades the rooms, and when they had sun', () => {
    expect(say(demo(25), 17 * 60)).toBe('Blk 440B shades the living room and both bedrooms now.');
    // Lower down, the car park against this side of the block shades it first; several rooms at once get one sentence.
    const s = demo(3);
    expect(say(s, 16 * 60 + 30)).toMatch(/^The car park at Blk 440 shades the living room and both bedrooms now\.$/);
  });

  it('says when the sun comes, and that the sun is down', () => {
    expect(say(demo(25), 11 * 60)).toBe('No direct sun in any room right now. The living room gets it from 1:20 pm.');
    expect(say(demo(25), 6 * 60)).toMatch(/^The sun is down\. Sunrise is at 7:\d\d am\.$/);
    // After dark, when viewings happen, it says what the day was.
    expect(say(demo(25), 21 * 60)).toBe('The sun has set. The living room had direct sun 1:20 – 4:25 pm, then Blk 440B shaded it.');
  });

  it('says so when a height is estimated', () => {
    // Without the snapshot's heights, 440B stands as tall as its sibling 440A (30 storeys) and is marked estimated.
    const s = demo(25, {});
    expect(s.buildings.find((b) => b.blk === '440B')).toMatchObject({ storeys: 30, known: false });
    expect(say(s, 17 * 60 + 30)).toContain('(height estimated)');
  });

  it('names buildings as a person would', () => {
    const s = demo(25);
    expect(buildingName(s.buildings.find((b) => b.blk === '440B')!)).toBe('Blk 440B');
    expect(buildingName(s.buildings.find((b) => b.blk === '440')!)).toBe('the car park at Blk 440');
    expect(buildingName(s.buildings[0])).toBe('Blk 440A itself');
  });

  it('for the typical flat, speaks of the sun alone', () => {
    const hero = templateById('bto-4room-93')!.plan;
    const scene = openScene(hero, northForFacing(hero, 295));
    const sun = sunAt(june, 17 * 60);
    const text = sunSummary(hero, roomsAt(windowsAt(scene, sun)), sunDay(scene, june), sun, 17 * 60, sunTimes(june).rise);
    expect(text).toMatch(/^Direct sun (now )?in the living room/);
    expect(text).not.toMatch(/Blk|shades/);
  });

  it('never runs a room’s number into the time: "bedroom 2 from 4:10 to 7:05 pm"', () => {
    const plan = templateById('improved-3room-65')!.plan;
    const scene = openScene(plan, northForFacing(plan, 295));
    const sun = sunAt(june, 17 * 60 + 30);
    const text = sunSummary(plan, roomsAt(windowsAt(scene, sun)), sunDay(scene, june), sun, 17 * 60 + 30, sunTimes(june).rise);
    expect(text).toBe('Direct sun in the living room and bedroom 2 from 4:10 to 7:05 pm.');
  });

  it('names the corridor above, where the windows open onto the common corridor', () => {
    // The 3-room Improved layout's living room and bedroom 2 look onto its corridor, here turned to face east.
    const plan = templateById('improved-3room-65')!.plan;
    const scene = openScene(plan, northForFacing(plan, 90));
    const at = (minutes: number) => {
      const sun = sunAt(june, minutes);
      return sunSummary(plan, roomsAt(windowsAt(scene, sun)), sunDay(scene, june), sun, minutes, sunTimes(june).rise);
    };
    expect(at(8 * 60)).toBe('Direct sun in the living room and bedroom 2 from 7:10 to 9:50 am. The corridor above shades them after that.');
    expect(at(10 * 60 + 30)).toBe('The corridor above shades the living room and bedroom 2 now.');
    expect(at(21 * 60)).toBe('The sun has set. The living room had direct sun 7:10 – 9:50 am, then the corridor above shaded it.');
    // A height to estimate is a building's: the corridor above is the layout's own.
    expect(at(10 * 60 + 30)).not.toContain('estimated');
  });

  it('names what stops the sun as a person would', () => {
    expect(blockerName({ above: 'corridor' })).toBe('the corridor above');
    expect(blockerName({ above: 'access balcony' })).toBe('the access balcony above');
    expect(blockerName({ above: 'roof' })).toBe('the roof above');
    expect(blockerName(demo(25).buildings[0])).toBe('Blk 440A itself');
  });

  it('on the top storey, names the roof over the corridor, never a corridor above it', () => {
    // The 3-room Improved layout on the demo block's 30th and top storey, its corridor side to the south-south-east.
    const corridorPlan = templateById('improved-3room-65')!.plan;
    const sse = facades(block.footprint).reduce((a, b) => (Math.abs(b.bearing - 151) < Math.abs(a.bearing - 151) ? b : a));
    const at = (storey: number) =>
      shadeScene({ block, storeys: 30, storeysKnown: true, neighbourStoreys: {}, plan: corridorPlan, bearing: northForFacing(corridorPlan, sse.bearing), storey, facade: sse, along: 0.5 });
    const december = { year: 2026, month: 11, day: 21 };
    const noon = (scene: ShadeScene) => {
      const sun = sunAt(december, 12 * 60);
      return sunSummary(corridorPlan, roomsAt(windowsAt(scene, sun)), sunDay(scene, december), sun, 12 * 60, sunTimes(december).rise);
    };
    expect(noon(at(30))).toBe('The roof above shades the living room and bedroom 2 now.');
    expect(noon(at(29))).toBe('The corridor above shades the living room and bedroom 2 now.');
    expect(corridorCounted(at(30))).toBe('the roof over the common corridor, over the windows that open onto the common corridor in this layout, taken to run the length of this side of the block');
    expect(yearFindings(corridorPlan, at(30), sunYear(at(30), 2026), 'living', 5).shade).toMatch(/^In this layout its window opens onto the common corridor, and the roof above shades it /);
  });
});

describe('through the year', () => {
  it('says durations and months as a person would', () => {
    expect(duration(190)).toBe('3 h 10 min');
    expect(duration(120)).toBe('2 h');
    expect(duration(42)).toBe('40 min');
    expect(monthRanges([3, 4, 5, 6, 7])).toBe('April to August');
    expect(monthRanges([10, 11, 0])).toBe('November to January');
    expect(monthRanges([2, 8])).toBe('March and September');
    expect(monthRanges([1, 2, 3, 8, 9])).toBe('February to April and September to October');
    expect(monthRanges([...Array(12).keys()])).toBe('all year');
  });

  it('finds the season, the shade and the time to view, for the demo flat on the 25th storey', () => {
    const scene = demo(25);
    const year = sunYear(scene, 2026);
    const f = yearFindings(plan, scene, year, 'living', 10);
    expect(f.season).toMatch(/^The living room faces NNW: afternoon sun February to October, up to 3 h (\d+ min )?a day in [A-Z][a-z]+\.$/);
    // The earliest 440B takes it is in June, as the panel says for that month (4:25 pm on its 5-minute day; this year is drawn every 10).
    expect(f.shade).toMatch(/^Blk 440B shades it from 4:[23]\d pm at the earliest, April to August: up to 2 h( \d+ min)? a day in June\. Blk 440A itself shades it too\.$/);
    // In November the sun reaches no room of this flat; its worst is in the middle of the year, in the afternoon.
    expect(f.viewing).toMatch(/^Viewing this month: no direct sun comes in; daylight is strongest at (12|1):\d\d pm\. Its worst sun is in (April|May|June|July|August), at [1-5]:\d\d pm\.$/);
    expect(f.worst!.minutes).toBeGreaterThan(13 * 60);
    // In June it names a time this month, and daylight with no sun in the rooms near midday.
    const june = yearFindings(plan, scene, year, 'living', 5);
    expect(june.viewing).toMatch(/^Viewing this month: its worst sun is at [2-5]:\d\d pm; daylight with no sun in the rooms is at (11:\d\d am|12:\d\d pm|1:\d\d pm)\.$/);
    expect(june.worst!.month).toBe(5);
  });

  it('says, first, when the corridor above shades a room whose window opens onto it, in this layout', () => {
    const plan = templateById('improved-3room-65')!.plan;
    const scene = openScene(plan, northForFacing(plan, 90));
    const f = yearFindings(plan, scene, sunYear(scene, 2026), 'living', 5);
    expect(f.season).toMatch(/^The living room faces E: morning sun all year, up to 2 h( \d+ min)? a day in [A-Z][a-z]+\.$/);
    expect(f.shade).toMatch(
      /^In this layout its window opens onto the common corridor, and the corridor above shades it all year: up to 1 h( \d+ min)? a day in [A-Z][a-z]+\. Shade from other blocks is not counted: this typical flat stands on its own\.$/
    );
    // A room with no window on the corridor says nothing of it.
    expect(yearFindings(plan, scene, sunYear(scene, 2026), 'bed1', 5).shade).toBe('Shade from other blocks is not counted: this typical flat stands on its own.');
  });

  it('says what of the corridor is counted', () => {
    const plan = templateById('improved-3room-65')!.plan;
    expect(corridorCounted(openScene(plan, 0))).toBe(
      'the corridor of the storey above, over the windows that open onto the common corridor in this layout, as far as the layout draws it'
    );
    // In a block it runs on along the side the flat is on; the demo flat's layout has no window on a corridor.
    expect(corridorCounted(demo(25))).toBe('');
  });

  it('says so when nothing round the flat is counted', () => {
    const hero = templateById('bto-4room-93')!.plan;
    const scene = openScene(hero, northForFacing(hero, 295));
    const f = yearFindings(hero, scene, sunYear(scene, 2026), 'living', 5);
    expect(f.shade).toBe('Shade from other blocks is not counted: this typical flat stands on its own.');
    expect(f.season).toMatch(/^The living room faces WNW: afternoon sun/);
    expect(windowedRooms(hero, scene)[0].id).toBe('living');
  });
});

describe('the session carries the shade', () => {
  it('for the demo flat on its NNW side, on the 25th storey, at five in June', () => {
    const session = new Session({ minutes: 17 * 60, month: 5 });
    session.arrive(lookupDemo(), { storey: 25 });
    session.chooseSide(session.sides.find((f) => Math.round(f.bearing) === 328)!, 0.5);
    expect(session.placed).toBe(true);
    expect(session.shade.placed).toBe(true);
    const living = session.roomSun.get('living')!;
    expect(living.shaded[0].by).toMatchObject({ blk: '440B' });
    expect(session.lit).toEqual([]);
    expect(session.summary).toBe('Blk 440B shades the living room and both bedrooms now.');
    // The model shuts the windows 440B shades.
    const shut = session.shutKey.split(',');
    const front = session.shade.windows.filter((w) => ['living', 'mbr', 'bed2'].includes(w.room)).map((w) => w.id);
    for (const id of front) expect(shut).toContain(id);
    // The year: twelve days, the 21st of each month.
    expect(session.year.map((d) => d.date.month)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('for the typical flat, counts no shade', () => {
    const session = new Session({ minutes: 17 * 60, month: 5 });
    expect(session.shade.placed).toBe(false);
    expect(session.shutKey).toBe('');
    for (const r of session.roomSun.values()) expect(r.shaded).toEqual([]);
  });
});
