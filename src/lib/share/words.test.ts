import { describe, expect, it } from 'vitest';
import { lookupDemo } from '../data/demo';
import { templates } from '../plan/templates';
import { verdictFor, wallPlace } from '../sg/rules';
import { Session } from '../ui/session.svelte';
import { telegramUrl, whatsappUrl, withoutLink } from './send';
import { captionFor, compassWords, messageFor, placeName, rangesHeld, sunDayWords, wallWords } from './words';

const URL_ = 'https://blk.example/?postal=121440';

/** The demo flat on its north-north-west side, 25th storey, 4:30 pm on 21 June. */
function demoFlat(): Session {
  const s = new Session({ minutes: 990, month: 5 });
  s.arrive(lookupDemo(), { storey: 25 });
  s.chooseSide(s.sides.find((f) => Math.round(f.bearing) === 328)!, 0.5);
  s.stage = 'explore';
  return s;
}

describe('the message that goes with the link', () => {
  it('in the Sun lens, says the day for the living room in plain words, and the block that shades it', () => {
    const s = demoFlat();
    s.lens = 'sun';
    expect(messageFor(s, URL_)).toBe(
      `Blk 440A Clementi Ave 3, storey 25, 3-room. In a typical layout of this flat type, in June the living room gets direct afternoon sun 1:20 – 4:25 pm, then Blk 440B shades it. See it: ${URL_}`
    );
  });

  it('follows the storey: lower down, the block across takes the sun sooner', () => {
    const s = demoFlat();
    s.lens = 'sun';
    s.setStorey(3);
    expect(sunDayWords(s)).toBe('In June the living room gets direct afternoon sun 1:20 – 3:40 pm, then Blk 440B shades it.');
  });

  it('says so when no sun comes in that month', () => {
    const s = demoFlat();
    s.setMonth(11);
    expect(sunDayWords(s)).toBe('In December no direct sun comes into any room.');
  });

  it('in the Rules lens, gives the chosen wall its verdict, in the Rules lens own words, and the standing caveat', () => {
    const s = demoFlat();
    s.lens = 'rules';
    const wall = s.plan.walls.find((w) => w.id === 'p-beds')!;
    s.wall = wall;
    const v = verdictFor(wall)!;
    expect(wallPlace(s.plan, wall)).toBe('Between Master bedroom and Bedroom 2');
    // The rooms as a sentence names them; the answer as the Rules lens words it.
    const said = `${v.title} between the master bedroom and bedroom 2: ${v.chip.replace(/^./, (c) => c.toLowerCase())}.`;
    expect(wallWords(s, wall)).toBe(said);
    const m = messageFor(s, URL_);
    expect(m).toContain(said);
    expect(m).toContain('(Typical for this flat type; the HDB floor plan and permit decide.)');
    // A structural wall is said to stay.
    const solid = s.plan.walls.find((w) => w.kind === 'structural')!;
    expect(wallWords(s, solid)).toMatch(/^Structural wall.*: cannot be hacked/i);
    // A parapet is not a wall of the flat, and has no verdict.
    expect(wallWords(s, s.plan.walls.find((w) => w.kind === 'parapet')!)).toBeNull();
  });

  it('keeps the Rules panel’s conditions: gas walled off from a bedroom, and less certain in an older flat', () => {
    // wallWords reads the plan, the block's year and the layout's era, as the Rules panel does.
    const flat = (id: string, yearCompleted: number | null) => {
      const t = templates.find((x) => x.id === id)!;
      return { plan: t.plan, template: t, facts: yearCompleted ? { yearCompleted } : null } as unknown as Session;
    };
    const kitchenSide = (s: Session) =>
      s.plan.walls.filter((w) => verdictFor(w, s.plan)?.answer === 'Conditions apply' && w.kind === 'partition' && !w.wet);
    const newer = flat('improved-3room-65', 2017);
    const gasWalls = kitchenSide(newer);
    expect(gasWalls.map((w) => w.id)).toContain('p-bed1-e');
    for (const w of gasWalls) expect(wallWords(newer, w)).toMatch(/: can come down, with an HDB permit, if gas stays walled off\.$/);
    expect(kitchenSide(flat('newgen-4room-94', 2017)).map((w) => w.id)).toContain('p-mbr-w');
    // Blk 19 Ghim Moh Rd was completed in 1976: the same wall, said as less certain.
    const older = flat('improved-3room-65', 1976);
    expect(wallWords(older, older.plan.walls.find((w) => w.id === 'p-bed1-e')!)).toMatch(/if gas stays walled off\. Less certain in an older flat\.$/);
  });

  it('in the Rules lens with no wall chosen, says what the colours mean', () => {
    const s = demoFlat();
    s.lens = 'rules';
    expect(messageFor(s, URL_)).toContain('Every wall is marked with what HDB allows');
  });

  it('in the Space lens, names the layout as typical and the way it faces in words', () => {
    const s = demoFlat();
    expect(messageFor(s, URL_)).toBe(
      `Blk 440A Clementi Ave 3, storey 25, 3-room. Typical layout of 68 m², furnished. The living room faces north-north-west (328°). See it: ${URL_}`
    );
    s.furnished = false;
    expect(messageFor(s, URL_)).toContain('bare, as HDB hands it over');
  });

  it('for the typical flat, says what it is and, for the sun, which way it was turned', () => {
    const s = new Session({ minutes: 990, month: 5, bearing: 295 });
    s.stage = 'explore';
    expect(messageFor(s, URL_)).toBe(`A typical 4-room BTO flat, 93 m². Furnished. The living room faces west-north-west (295°). See it: ${URL_}`);
    s.lens = 'sun';
    expect(messageFor(s, URL_)).toMatch(/^A typical 4-room BTO flat, 93 m²; the living room faces west-north-west \(\d+°\)\. In June the living room gets direct afternoon sun /);
  });

  it('keeps each time range on one line, and nothing else changed', () => {
    expect(rangesHeld('sun 1:40 – 4:25 pm, then')).toBe('sun 1:40 – 4:25 pm, then');
    expect(rangesHeld('11:20 am – 1:05 pm and 3:10 – 5:00 pm.')).toBe('11:20 am – 1:05 pm and 3:10 – 5:00 pm.');
    // A time on its own, and words, are left as they are.
    expect(rangesHeld('From about 1:40 pm in June – up to 3 h a day.')).toBe('From about 1:40 pm in June – up to 3 h a day.');
    const s = demoFlat();
    s.lens = 'sun';
    const m = messageFor(s, URL_);
    expect(m).toContain('1:20 – 4:25 pm');
    // Read back as a person reads it, the message is the sun lens's sentence, word for word.
    expect(m.replace(/ /g, ' ')).toContain(sunDayWords(s).slice(3));
  });

  it('reaches WhatsApp and Telegram exactly as written, no-break spaces and all', () => {
    const s = demoFlat();
    s.lens = 'sun';
    const m = messageFor(s, URL_);
    expect(new URL(whatsappUrl(m)).searchParams.get('text')).toBe(m);
    const tg = new URL(telegramUrl(URL_, withoutLink(m, URL_)));
    expect(tg.searchParams.get('url')).toBe(URL_);
    expect(tg.searchParams.get('text')).toBe(m.slice(0, m.indexOf(' See it:')));
    expect(tg.searchParams.get('text')).toContain('1:20 – 4:25 pm');
    // The no-break space travels as its own character, never as a plain space or a "+".
    expect(whatsappUrl(m)).toContain('1%3A20%C2%A0%E2%80%93%C2%A04%3A25%C2%A0pm');
  });

  it('always ends with the link, so a chat can unfurl it', () => {
    const s = demoFlat();
    for (const lens of ['space', 'sun', 'rules'] as const) {
      s.lens = lens;
      expect(messageFor(s, URL_).endsWith(` See it: ${URL_}`)).toBe(true);
    }
  });
});

describe('the caption under the picture', () => {
  it('names the block and street, the storey, type and area, with the figures marked', () => {
    const c = captionFor(demoFlat());
    expect(c.title).toBe('Blk 440A Clementi Ave 3');
    expect(c.flat.map((r) => r.text).join('')).toBe('Storey 25 · 3-room · 69 m²');
    expect(c.flat.filter((r) => r.mono).map((r) => r.text)).toEqual(['25', '69 m²']);
    expect(c.note).toBe("Typical layout, not this flat's own floor plan.");
  });

  it('in the Sun lens, says the moment the picture shows, and what the sun does then', () => {
    const s = demoFlat();
    s.lens = 'sun';
    expect(captionFor(s).line).toBe(`4:30 pm, 21 June. ${s.summary}`);
  });

  it('in the Rules lens with a wall chosen, carries the caveat as its note', () => {
    const s = demoFlat();
    s.lens = 'rules';
    s.wall = s.plan.walls.find((w) => w.id === 'p-beds')!;
    expect(captionFor(s).note).toBe('Typical for this flat type. Your HDB floor plan and permit decide.');
  });

  it('for the typical flat, says it is typical twice over: in its name and its note', () => {
    const s = new Session({ minutes: 990 });
    s.stage = 'explore';
    const c = captionFor(s);
    expect(c.title).toBe('Typical 4-room BTO flat');
    expect(c.note).toBe("Typical layout, not a real flat's floor plan.");
    expect(placeName(s)).toBeNull();
  });
});

describe('words', () => {
  it('says compass points as they are spoken', () => {
    expect(compassWords('NNW')).toBe('north-north-west');
    expect(compassWords('E')).toBe('east');
    expect(compassWords('?')).toBe('?');
  });
});
