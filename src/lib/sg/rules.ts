import { clearAreaSqm, frameOf, pointInPoly } from '../plan/geometry';
import type { Plan, Room, Wall, WallKind } from '../plan/types';

/**
 * What HDB's renovation rules say: about each wall of a flat, and about the
 * works people ask about most. The single source of truth for the Rules lens,
 * its panel, its pin and the rule sheet.
 *
 * Written by hand from HDB's own pages (and MyNiceHome, HDB's guide for new
 * owners), read on the date each source carries, and kept as data so a
 * correction never touches interface code. Blk describes the rule and points
 * to the page. It approves nothing: the flat's own HDB floor plan and HDB's
 * permit decide, which is why the caveat goes with every verdict.
 */

/** Matches the colours the engine paints walls in the Rules lens. */
export type Tone = 'no' | 'shelter' | 'yes' | 'wet';

/** The short answer, in three words or fewer. */
export type Answer = 'Not allowed' | 'Permit needed' | 'No permit needed' | 'Conditions apply';

export interface Source {
  /** Who publishes the page, and the page's own title: "HDB, Renovation Guidelines for Building Works". */
  by: string;
  url: string;
  /** The day the page this copy was written from was read. */
  read: string;
}

export type Topic = 'Walls' | 'Bathrooms' | 'Finishes and fittings' | 'Before you start';
export const TOPICS: readonly Topic[] = ['Walls', 'Bathrooms', 'Finishes and fittings', 'Before you start'];

/** One of the works people ask about: what HDB allows, on what conditions, and where it is written. */
export interface Rule {
  id: string;
  /** The work, as a person would ask about it. */
  title: string;
  topic: Topic;
  answer: Answer;
  tone: Tone;
  /** One plain sentence: what HDB allows, and why. */
  what: string;
  /** The conditions, as short points. */
  conditions: string[];
  /** Where it is written, the main page first. */
  sources: Source[];
  /** Words a person might search with, besides the title's. */
  keys: string[];
}

export const CAVEAT = 'Typical for this flat type. Your HDB floor plan and permit decide.';
/** What it takes to do a work that needs a permit, in one line. */
export const FOR_REAL = 'For real: an HDB permit and a contractor on HDB’s list.';
/** The flat's own floor plan, which settles which walls are structural. */
export const FLOOR_PLAN = 'A copy of the flat’s floor plan is S$5 from HDB, online or at a branch.';

/** When every source below was read. */
export const READ = '28 Nov 2026';

const RENOVATION = 'https://www.hdb.gov.sg/managing-my-home/renovation-and-maintenance/renovation';
const page = (title: string, path: string): Source => ({ by: `HDB, ${title}`, url: `${RENOVATION}/${path}`, read: READ });

export const SOURCES = {
  building: page('Renovation Guidelines for Building Works', 'renovation-guidelines/building-works'),
  windows: page('Renovation Guidelines for Window Works', 'renovation-guidelines/window-works'),
  electrical: page('Renovation Guidelines for Electrical Works', 'renovation-guidelines/electrical-works'),
  aircon: page('Renovation Guidelines for Air Conditioner Installation Works', 'renovation-guidelines/air-conditioner-installation-works'),
  plumbing: page('Renovation Guidelines for Water and Sanitary Plumbing Works and Gas Works', 'renovation-guidelines/water-and-sanitary-plumbing-works-and-gas-works'),
  important: page('Important Information on Renovations', 'important-information-on-renovations'),
  permit: page('Application for a Renovation Permit', 'application-for-a-renovation-permit'),
  contractors: page('Looking for Renovation Contractors', 'looking-for-renovation-contractors'),
  shelter: {
    by: 'HDB, Fixing Household Shelter Door Issues in HDB Flats',
    url: 'https://www.hdb.gov.sg/managing-my-home/renovation-and-maintenance/home-maintenance/home-care-guide/household-shelter',
    read: READ
  },
  mynicehome: { by: 'MyNiceHome (HDB), How to Renovate Your HDB Flat', url: 'https://www.mynicehome.gov.sg/get-settled-in/hdb-renovation-guide/', read: READ }
} satisfies Record<string, Source>;

// ── Years that change the answer ────────────────────────────────────────────

/** HDB has built a household shelter into every flat since this year (HDB's household shelter page). */
export const SHELTERS_FROM = 1996;
/** Blocks completed from 1 January of this year have the 40-amp main switch (air-conditioner and electrical pages). */
export const HIGHER_LOAD_FROM = 1994;
/** Years from the block's completion before a bathroom's tiles may be replaced or the bathroom enlarged. */
export const BATH_YEARS = 3;
/** Buildings constructed before this year may have asbestos (building works page). */
export const ASBESTOS_BEFORE = 1991;
/** HDB's estimate of the life of PVC wiring, years (electrical page). */
export const WIRING_YEARS = 25;

/** What is known of a flat's age. */
export interface FlatAge {
  /** The year HDB completed the block, from HDB Property Information; null when not known. */
  completed: number | null;
  /** The lease years the typical layout on show stands for; null when there is none. */
  era: [number, number] | null;
  /** This year. */
  year: number;
}

export function flatAge(completed?: number | null, era?: readonly [number, number] | null, year = new Date().getFullYear()): FlatAge {
  return { completed: completed && completed > 1900 ? completed : null, era: era ? [era[0], era[1]] : null, year };
}

/**
 * An older flat: a block completed before shelters were built in, or, when
 * the year is not known, a layout of that era. Its walls are read from one
 * HDB plan of the type and owners since may have changed them, so what Blk
 * says about a wall is less certain there.
 */
export function isOlder(age: FlatAge): boolean {
  if (age.completed !== null) return age.completed < SHELTERS_FROM;
  return age.era !== null && age.era[1] < SHELTERS_FROM;
}

/** Where a block stands in its first 3 years, for the bathroom rule. */
export function bathYears(age: FlatAge): 'within' | 'ending' | 'over' | 'unknown' {
  if (age.completed === null) return 'unknown';
  const end = age.completed + BATH_YEARS;
  return age.year < end ? 'within' : age.year === end ? 'ending' : 'over';
}

/** The bathroom rule for this flat, in one sentence. */
export function bathNote(age: FlatAge): string {
  const c = age.completed;
  switch (bathYears(age)) {
    case 'within':
      return `Completed ${c}: until ${c! + BATH_YEARS}, the bathroom tiles HDB laid stay, and the bathroom cannot be enlarged.`;
    case 'ending':
      return `Completed ${c}: the bathroom’s first 3 years end during ${c! + BATH_YEARS}; HDB has the exact date.`;
    case 'over':
      return `Completed ${c}: the bathroom’s first 3 years are over.`;
    default:
      return 'In a new flat, the bathroom tiles HDB laid stay for the block’s first 3 years.';
  }
}

export const OLDER_NOTE = 'Less certain in an older flat.';
export const OLDER_IN_FULL =
  'Less certain: in an older flat the walls are read from one HDB plan of its type, and owners since may have changed them. The flat’s own HDB floor plan shows which walls are structural.';

// ── The rule cards ──────────────────────────────────────────────────────────

const TONE: Record<Answer, Tone> = { 'Not allowed': 'no', 'Permit needed': 'yes', 'No permit needed': 'yes', 'Conditions apply': 'wet' };

function card(r: Omit<Rule, 'tone'> & { tone?: Tone }): Rule {
  return { ...r, tone: r.tone ?? TONE[r.answer] };
}

/** The works people ask about most, as HDB's pages give them. `rulesFor` adjusts a few for a flat's age. */
export const RULES: readonly Rule[] = [
  card({
    id: 'partition',
    title: 'Taking down a partition wall',
    topic: 'Walls',
    answer: 'Permit needed',
    what: 'A wall that does not hold the block up can be hacked, in part or in full, once HDB has approved it: the approval is HDB’s check that the structure is not touched.',
    conditions: [
      'Your contractor applies for the permit, with a plan of the works.',
      'Only up to the underside of the beam or slab above: no concrete is touched.',
      'Block and brick walls come down from the top; drywall and Ferrolite panels whole, joint to joint.',
      'If steel bars turn up, work stops and HDB is told at once.',
      'A wall of non-structural concrete needs a Professional Engineer to supervise.',
      'Hacking is weekday work, 9am to 5pm, done within 3 days in a row.'
    ],
    sources: [SOURCES.building, SOURCES.important],
    keys: ['hack', 'hacking', 'demolish', 'knock down', 'remove', 'take down', 'open', 'open concept', 'open kitchen', 'combine', 'merge', 'bigger room', 'partition', 'hollow block', 'drywall', 'ferrolite', 'kitchen wall', 'bedroom wall']
  }),
  card({
    id: 'structural',
    title: 'Structural and external walls',
    topic: 'Walls',
    answer: 'Not allowed',
    what: 'Reinforced concrete walls, columns, beams and slabs hold the block up, so hacking or removing them is not allowed.',
    conditions: [
      'The flat’s HDB floor plan shows which walls these are.',
      'No new doorway or opening through them; for air-conditioner pipes, a precast facade panel takes one 50 by 50 mm opening at most.',
      'Screws and plugs in them at most 6 mm across and 40 mm deep.',
      'External walls keep the block’s face: no works that change the facade.',
      'A wall shared with the next flat may be opened only where it is not structural, with a permit, and must be built back before the flat changes hands.'
    ],
    sources: [SOURCES.important, SOURCES.building],
    keys: ['structural', 'load bearing', 'load-bearing', 'rc', 'reinforced concrete', 'concrete', 'column', 'beam', 'external wall', 'party wall', 'facade', 'hack', 'hacking', 'demolish']
  }),
  card({
    id: 'shelter',
    title: 'Household shelter',
    topic: 'Walls',
    answer: 'Not allowed',
    tone: 'shelter',
    what: 'The shelter’s walls, floor, ceiling and steel door are strengthened to protect the household in a war emergency, so none of them may be hacked or altered.',
    conditions: [
      'No tiles, plaster or stone finish on the inside walls; paint, clear of the door notice, bolts and seal.',
      'Shelves and fittings on removable screws in non-metallic plugs only, at most 50 mm deep.',
      'Whatever is fixed inside comes out within 48 hours of being told to.',
      'The door and ventilation openings are never altered; at least a quarter of the openings stays uncovered.',
      'Floor tiles in wet cement mortar, one layer, at most 50 mm with the screed.',
      'HDB has built one into every flat since 1996.'
    ],
    sources: [SOURCES.building, SOURCES.shelter, SOURCES.mynicehome],
    keys: ['shelter', 'bomb shelter', 'household shelter', 'hs', 'bunker', 'store room', 'storeroom', 'storage', 'steel door', 'scdf']
  }),
  card({
    id: 'new-wall',
    title: 'Building a new wall',
    topic: 'Walls',
    answer: 'No permit needed',
    what: 'A partition of 63 mm hollow block, 80 mm glass block or gypsum board can go up without a permit, if the rooms it makes keep light, air and a direct way out.',
    conditions: [
      'A room to live in needs daylight and fresh air from a window.',
      'From a bedroom door to the main door, the way out must not pass through another room.',
      'One layer of block only, with a concrete lintel over any opening in it.',
      'Screws into gypsum at most 6 mm across and 40 mm deep.',
      'No plywood or plastic partitions.',
      'A room with gas pipes or a gas cooker cannot be made into a bedroom.'
    ],
    sources: [SOURCES.building, SOURCES.important, SOURCES.plumbing],
    keys: ['new wall', 'build', 'add room', 'extra room', 'divide', 'partition', 'glass block', 'gypsum', 'hollow block', 'study']
  }),
  card({
    id: 'doorway',
    title: 'Moving a doorway',
    topic: 'Walls',
    answer: 'Permit needed',
    what: 'Moving a door to a new place in a wall needs a permit, and a new doorway may never be cut through a concrete wall.',
    conditions: [
      'Never through reinforced concrete.',
      'Swapping a door for a sliding or folding one, or taking a door off, needs no permit while the concrete above it stays.',
      'Replacing an internal door with another needs no permit.'
    ],
    sources: [SOURCES.building],
    keys: ['door', 'doorway', 'move door', 'shift door', 'sliding door', 'folding door', 'bedroom door', 'kitchen door', 'entrance']
  }),
  card({
    id: 'bath-tiles',
    title: 'Bathroom tiles in a new flat',
    topic: 'Bathrooms',
    answer: 'Conditions apply',
    what: 'For 3 years from the block’s completion, the bathroom tiles HDB laid cannot be removed, because the waterproofing under them keeps water from the flat below.',
    conditions: [
      'Meanwhile, new tiles can be laid over the old with adhesive: one layer, at most 13 mm thick.',
      'The floor trap stays as it is.',
      'After the 3 years, replacing the tiles needs a permit.',
      'A new floor goes on waterproofing screed and a membrane turned up 150 mm at the walls, then a water test.',
      'Floor finish and screed at most 50 mm thick; wall finish and plaster at most 25 mm.'
    ],
    sources: [SOURCES.important, SOURCES.building, SOURCES.mynicehome],
    keys: ['bathroom', 'toilet', 'wc', 'tiles', 'retile', 'overlay', 'waterproofing', '3 years', 'three years', 'bto', 'new flat', 'wet area']
  }),
  card({
    id: 'bath-bigger',
    title: 'Making a bathroom bigger',
    topic: 'Bathrooms',
    answer: 'Permit needed',
    what: 'After the block’s first 3 years, a bathroom can be extended by up to 600 mm, adding at most 0.6 m², with a permit.',
    conditions: [
      'Only as a dry area, for a basin or shelves.',
      'Not in the block’s first 3 years.',
      'The gas riser and its branch pipe must not end up inside it.',
      'Not to fit a long bath.',
      'Taking a bathroom wall away altogether is not among the works HDB’s guidelines provide for: ask HDB first.'
    ],
    sources: [SOURCES.building, SOURCES.plumbing, SOURCES.important],
    keys: ['bathroom', 'toilet', 'enlarge', 'bigger', 'extend', 'extension', 'bathroom wall', 'toilet wall', 'basin', 'vanity']
  }),
  card({
    id: 'floors',
    title: 'Replacing floor tiles',
    topic: 'Finishes and fittings',
    answer: 'Permit needed',
    what: 'Hacking up the floor to lay a new one needs a permit; vinyl or carpet, or new tiles glued over the old, do not.',
    conditions: [
      'Finish and screed together at most 50 mm thick: no raising the floor with concrete.',
      'Tiles glued over the old: over one existing layer only, at most 13 mm with the adhesive.',
      'Laminate, timber or bamboo boards over an existing floor: no screed, no hacking, no raised platform.',
      'Pre-packed screed in dry rooms; waterproofing screed in the kitchen and open balcony.',
      'No gas pipes buried in the screed.'
    ],
    sources: [SOURCES.building, SOURCES.important],
    keys: ['floor', 'flooring', 'tiles', 'tile', 'vinyl', 'spc', 'parquet', 'laminate', 'timber', 'marble', 'homogeneous', 'screed', 'hacking floor', 'overlay']
  }),
  card({
    id: 'windows',
    title: 'Windows',
    topic: 'Finishes and fittings',
    answer: 'Permit needed',
    what: 'Installing or replacing a window needs a permit, and only a BCA-approved window contractor listed with HDB may do the work.',
    // HDB's window page heads its section on these windows "strictly not allowed", then sets out how a barrier is replaced.
    conditions: [
      'Full-height, three-quarter and bay windows may not be replaced; HDB may allow it where a damaged frame has to be replaced whole.',
      'Where HDB allows it, the safety barrier built into the window is replaced to one of BCA’s standard designs, or to a Professional Engineer’s design approved by BCA.',
      'Casement leaves 500 to 700 mm wide; sliding panels 500 to 1,200 mm.',
      'In flats handed over from 1 July 2007, new windows keep the colour, proportions and type of HDB’s.',
      'The open balcony of a flat handed over from 1 July 2007, or of a DBSS flat, may not be closed in.',
      'Window works are finished within 2 weeks of the permit.',
      'Window film reflects no more than 20% of daylight.'
    ],
    sources: [SOURCES.windows, SOURCES.important],
    keys: ['window', 'windows', 'casement', 'sliding window', 'bay window', 'balcony', 'glass', 'film', 'tint']
  }),
  card({
    id: 'doors',
    title: 'Main door, gate and grilles',
    topic: 'Finishes and fittings',
    answer: 'Conditions apply',
    what: 'A main door facing a staircase or lift lobby is on the fire escape route: replacing it needs a permit and a half-hour fire-rated door that closes itself.',
    conditions: [
      'That door carries its accreditation label, and a home smoke alarm is fitted.',
      'A digital lock on it must be certified to SS 332 or EN 1634-1.',
      'Any other main door, and internal doors, can be replaced without a permit.',
      'A new gate keeps HDB’s width, number of leaves and swing, and does not block the corridor.',
      'Flats handed over before 1 July 2007: grilles of any design, fixed inside, never out from the facade. From then on, grilles at the yard or balcony need a permit and an HDB design.',
      'Safety railings HDB provided stay.'
    ],
    sources: [SOURCES.building, SOURCES.windows, SOURCES.important],
    keys: ['main door', 'front door', 'door', 'gate', 'grille', 'grilles', 'grill', 'invisible grille', 'digital lock', 'lock', 'fire door', 'fire rated', 'railing']
  }),
  card({
    id: 'aircon',
    title: 'Air-conditioners',
    topic: 'Finishes and fittings',
    answer: 'No permit needed',
    what: 'A flat with a 40-amp main switch needs no HDB permit for air-conditioning: every block completed from 1 January 1994 has one, and older blocks upgraded under MUP or HIP.',
    conditions: [
      'Installed by a BCA-trained air-conditioner installer.',
      'Condensing units never along the common corridor; an air-con ledge holds nothing else and is not enclosed.',
      'No pipe embedded in a concrete slab, column or beam; a tiled precast facade panel takes one 50 by 50 mm opening at most for it; the condensate drains to a floor trap in the flat.',
      'In a 40-amp flat, at most 2 split condensing units, 110 kg per wall panel.',
      'An installation report goes to the HDB Branch within 14 days.',
      'Blocks completed before 1994 and not upgraded: a new power point or isolator for it needs an electrical permit.'
    ],
    sources: [SOURCES.aircon, SOURCES.important, SOURCES.mynicehome],
    keys: ['aircon', 'air con', 'air-con', 'air conditioner', 'air conditioning', 'ac', 'ledge', 'condenser', 'compressor', 'split unit', 'cooling', 'main switch', '40 amp']
  }),
  card({
    id: 'electrical',
    title: 'Electrical points and wiring',
    topic: 'Finishes and fittings',
    answer: 'No permit needed',
    what: 'Most electrical work needs no HDB permit, but an EMA-licensed electrical worker must do it and have it tested by SP Services.',
    conditions: [
      'Blocks completed before 1994 and not upgraded: a new 15 A power point or 20 A isolator needs a permit.',
      'No wiring buried in concrete, plaster or finishes.',
      'Exhaust fans only in bathrooms, and no power points inside them.',
      'Ceiling fans at most 6 kg, with the blades at least 2.4 m above the floor.',
      'PVC wiring lasts about 25 years; HDB advises replacing it after that.'
    ],
    sources: [SOURCES.electrical],
    keys: ['electrical', 'electric', 'power point', 'socket', 'plug', 'wiring', 'rewire', 'rewiring', 'lights', 'lighting', 'fan', 'ceiling fan', 'switch', 'isolator', 'water heater', 'oven', 'induction']
  }),
  card({
    id: 'plumbing',
    title: 'Sinks, toilets, pipes and gas',
    topic: 'Finishes and fittings',
    answer: 'No permit needed',
    what: 'These need no HDB permit, but water work must be done by a PUB-licensed plumber, and gas work by City Energy or a licensed gas service worker.',
    conditions: [
      'The floor slab is never hacked, and vent pipes stay.',
      'The gas riser and its pipe up to the meter are never touched.',
      'No gas pipe or gas cooker in a room used for sleeping: a kitchen with gas keeps a full-height wall and door between it and a bedroom.',
      'Boxed-in pipes keep a removable panel: 600 by 600 mm for water; ventilated, 600 mm wide and full height for the gas riser.',
      'Baths and shower trays keep the void under them, with weep holes; a bath also has an inspection opening.'
    ],
    sources: [SOURCES.plumbing, SOURCES.permit],
    keys: ['sink', 'basin', 'toilet bowl', 'wc', 'pipes', 'pipe', 'plumbing', 'plumber', 'shower', 'bathtub', 'bath', 'water heater', 'gas', 'gas pipe', 'stove', 'hob', 'cooker', 'kitchen', 'city energy']
  }),
  card({
    id: 'ceiling',
    title: 'False ceilings',
    topic: 'Finishes and fittings',
    answer: 'No permit needed',
    what: 'False ceilings, cornices and pelmets need no permit, if they are non-combustible and leave the headroom HDB sets.',
    conditions: [
      'At least 2.4 m clear above the finished floor, except in bathrooms; pelmets at least 2.1 m.',
      'No gas pipe inside them.',
      'Fixings into the slab at most 6 mm across and 40 mm deep.',
      'You take them down and put them back when the ceiling above needs inspection or repair.',
      'Plastering the ceiling itself is not allowed.',
      'Blocks built before 1991 may have asbestos, most often under pitched roofs: read NEA’s advice first.'
    ],
    sources: [SOURCES.building, SOURCES.important],
    keys: ['ceiling', 'false ceiling', 'cornice', 'pelmet', 'cove', 'cove light', 'downlight', 'plaster', 'asbestos']
  }),
  card({
    id: 'contractor',
    title: 'Who may do the work',
    topic: 'Before you start',
    answer: 'Conditions apply',
    what: 'All renovation, even work that needs no permit, must be done by a contractor from HDB’s Directory of Renovation Contractors, who also applies for any permit on your behalf.',
    conditions: [
      'Find one with HDB’s e-service; being listed is not HDB’s guarantee of quality.',
      'Not engaging a listed contractor, or breaking the guidelines, can mean a fine of up to S$5,000.',
      'You sign the contractor’s acknowledgement form, and HDB sends you an SMS when the application arrives.',
      'Windows need a BCA-approved window contractor; water work a PUB-licensed plumber; wiring an EMA-licensed electrical worker.',
      'Work done without a permit, or against the guidelines, may have to be removed at your cost.'
    ],
    sources: [SOURCES.important, SOURCES.contractors, SOURCES.permit],
    keys: ['contractor', 'drc', 'directory', 'interior designer', 'id', 'renovation contractor', 'fine', 'permit', 'application', 'apply', 'licensed', 'who']
  }),
  card({
    id: 'hours',
    title: 'Renovation hours',
    topic: 'Before you start',
    answer: 'Conditions apply',
    what: 'Renovation is allowed 9am to 6pm, Monday to Saturday; noisy work such as hacking walls or tiles only 9am to 5pm on weekdays.',
    conditions: [
      'None on Sundays or public holidays.',
      'No noisy work on Saturdays, or on the eves of New Year’s Day, Chinese New Year, Hari Raya Puasa, Deepavali and Christmas Day.',
      'Neighbours within 2 units are told in writing at least 5 days before.',
      'Hacking walls or floors takes no more than 3 days in a row, with at most 2 power tools at once.',
      'Everything is done within 1 month of the permit, or 3 months in a newly completed block.',
      'HDB asks for no DIY drilling or hammering between 10.30pm and 7am.'
    ],
    sources: [SOURCES.important, SOURCES.mynicehome],
    keys: ['hours', 'time', 'when', 'noise', 'noisy', 'weekend', 'saturday', 'sunday', 'public holiday', 'neighbours', 'notice', 'how long', 'drilling']
  })
];

export function ruleById(id: string): Rule | undefined {
  return RULES.find((r) => r.id === id);
}

/** The rule cards as they stand for this flat: where its year changes an answer, or adds a fact worth saying. */
export function rulesFor(age: FlatAge): Rule[] {
  const c = age.completed;
  return RULES.map((r) => {
    if (c === null) return r;
    if (r.id === 'aircon' && c < HIGHER_LOAD_FROM) {
      return {
        ...r,
        answer: 'Conditions apply',
        tone: TONE['Conditions apply'],
        what: `This block was completed in ${c}, before 1994: unless it was upgraded under MUP or HIP, a new power point or isolator for air-conditioning needs an electrical permit.`
      };
    }
    if (r.id === 'aircon') return { ...r, what: `This block was completed in ${c}, so its flats have the 40-amp main switch: no HDB permit is needed for air-conditioning.` };
    if (r.id === 'electrical' && age.year - c > WIRING_YEARS) {
      return { ...r, conditions: [...r.conditions, `This block was completed in ${c}: unless rewired since, its wiring is past the ${WIRING_YEARS} years HDB gives PVC cables.`] };
    }
    if (r.id === 'ceiling' && c < ASBESTOS_BEFORE) return { ...r, conditions: [...r.conditions, `This block was completed in ${c}, before 1991.`] };
    if (r.id === 'bath-tiles' || r.id === 'bath-bigger') return { ...r, conditions: [bathNote(age), ...r.conditions] };
    // HDB says only that every flat since 1996 has one, so an older block's flats may have none: no more than that.
    if (r.id === 'shelter' && c < SHELTERS_FROM) return { ...r, conditions: [`This block was completed in ${c}, before 1996: its flats may have none.`, ...r.conditions] };
    return r;
  });
}

// ── Finding a rule ──────────────────────────────────────────────────────────

const STOP = new Set(
  'a an and are be can could do does for from get have how i if in into is it its may me might my need needed of on or should the this to we what when where which will with would you your allowed allow'.split(' ')
);

/** Words of a query worth matching: lower case, without punctuation or the small words of a question. */
function words(q: string): string[] {
  return q
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w));
}

/**
 * The cards that answer a query, best first: "aircon", "hack kitchen wall",
 * "can I change my tiles". A word counts most in a title, then among the
 * card's search words, then anywhere in its text, and its start is enough
 * ("tile" finds "tiles"). An empty query gives every card back in order.
 */
export function findRules(rules: readonly Rule[], query: string): Rule[] {
  const want = words(query);
  if (!want.length) return [...rules];
  const scored = rules.map((r, i) => {
    const title = words(r.title);
    const keys = r.keys.flatMap(words);
    const body = words(`${r.what} ${r.conditions.join(' ')}`);
    const hit = (pool: string[], w: string) => pool.some((p) => p === w || (w.length >= 3 && p.startsWith(w)));
    let score = 0;
    for (const w of want) score += hit(title, w) ? 4 : hit(keys, w) ? 3 : hit(body, w) ? 1 : 0;
    return { r, i, score };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((s) => s.r);
}

// ── A wall's verdict ────────────────────────────────────────────────────────

export interface WallVerdict {
  tone: Tone;
  /** The kind of wall, in the words used on an HDB floor plan. */
  title: string;
  answer: Answer;
  /** The answer as a phrase for a sentence: "Can come down, with an HDB permit". */
  chip: string;
  /** One plain sentence: why, for this wall. */
  why: string;
  /** The rule in full. */
  rule: Rule;
  /** Whether "Try it" may take this wall down in the model. */
  canTry: boolean;
  /** Where it cannot be tried, why not, in a few words: shown in place of the control. */
  stays: string | null;
  /** What is particular to this flat: its age, its bathroom, its kitchen. Plain sentences, the most important first. */
  notes: string[];
  /** False where the verdict is less certain: an older flat. */
  certain: boolean;
}

const BEDROOM = /\bbed|bedroom/i;
const KITCHEN = /kitchen/i;

/**
 * What HDB allows for a wall, or null for what is not a wall of the flat
 * (a parapet). With the plan, a wall between a kitchen and a bedroom carries
 * the gas rule; with the flat's age, the bathroom rule and the older flat's
 * uncertainty are said for this flat.
 */
export function verdictFor(wall: Wall, plan?: Plan, age: FlatAge = flatAge()): WallVerdict | null {
  if (wall.kind === 'parapet') return null;
  const older = isOlder(age);
  const notes: string[] = [];
  const certain = !older;

  if (wall.kind === 'shelter') {
    if (age.completed !== null && age.completed < SHELTERS_FROM) {
      notes.push(`HDB built shelters into flats from 1996; this block was completed in ${age.completed}, so the flat may have none.`);
    }
    return {
      tone: 'shelter',
      title: 'Household shelter wall',
      answer: 'Not allowed',
      chip: 'Cannot be hacked or altered',
      why: 'Strengthened to protect the household in a war emergency: it cannot be hacked or altered.',
      rule: ruleById('shelter')!,
      canTry: false,
      stays: 'Stays: it is the shelter',
      notes,
      certain: true
    };
  }

  if (wall.kind === 'external' || wall.kind === 'structural') {
    if (wall.wet) notes.push(bathNote(age));
    if (older) notes.push(OLDER_IN_FULL);
    return {
      tone: 'no',
      title: wall.kind === 'external' ? 'External wall' : 'Structural wall',
      answer: 'Not allowed',
      chip: 'Cannot be hacked',
      why:
        wall.kind === 'external'
          ? 'Part of the block’s concrete frame and its face: it cannot be hacked.'
          : 'Reinforced concrete that carries the block: hacking it is not allowed.',
      rule: ruleById('structural')!,
      canTry: false,
      stays: 'Stays: it holds the block up',
      notes,
      certain
    };
  }

  // A partition. Where one fact about this flat decides the answer, it is the reason given; the rest are notes.
  if (wall.wet) {
    const within = bathYears(age) === 'within';
    if (!within) notes.push(bathNote(age));
    if (older) notes.push(OLDER_IN_FULL);
    return {
      tone: 'wet',
      title: 'Bathroom wall',
      answer: 'Conditions apply',
      chip: 'Can move out 600 mm at most, with an HDB permit',
      why: within
        ? bathNote(age)
        : 'After the block’s first 3 years, a bathroom may be extended by 600 mm at most, and only as a dry area.',
      rule: ruleById('bath-bigger')!,
      canTry: false,
      stays: 'Moves out 600 mm at most',
      notes,
      certain
    };
  }

  const [left, right] = plan ? roomsBeside(plan, wall) : [[], []];
  const has = (side: Room[], re: RegExp) => side.some((r) => re.test(r.name));
  const gas = (has(left, KITCHEN) && has(right, BEDROOM)) || (has(left, BEDROOM) && has(right, KITCHEN));
  if (older) notes.push(OLDER_IN_FULL);
  return {
    tone: 'yes',
    title: 'Partition wall',
    answer: gas ? 'Conditions apply' : 'Permit needed',
    chip: gas ? 'Can come down, with an HDB permit, if gas stays walled off' : 'Can come down, with an HDB permit',
    why: gas
      ? 'Non-structural, but a kitchen with gas keeps a full-height wall and door between it and a bedroom.'
      : 'Non-structural: it can come down, in part or in full, once HDB approves it.',
    rule: ruleById('partition')!,
    canTry: true,
    stays: null,
    notes,
    certain
  };
}

/** Whether "Try it" may take this wall down: a partition that does not bound a bathroom. */
export function canTry(wall: Wall): boolean {
  return wall.kind === 'partition' && !wall.wet;
}

/** What a pin on a plain partition says in walk mode: the short answer, as a caption on the wall itself. */
export const PIN_PARTITION = { text: 'This wall can usually go', sub: 'with an HDB permit' } as const;

// ── The key ─────────────────────────────────────────────────────────────────

export interface LegendKey {
  tone: Tone;
  label: string;
}

/** The key shown under the model. One entry per colour the engine uses. */
export const LEGEND: readonly LegendKey[] = [
  { tone: 'no', label: 'Cannot be hacked' },
  { tone: 'shelter', label: 'Household shelter' },
  { tone: 'yes', label: 'Can go, with a permit' },
  { tone: 'wet', label: 'Bathroom wall' }
];

const KIND_TONE: Record<Exclude<WallKind, 'parapet'>, Tone> = { external: 'no', structural: 'no', shelter: 'shelter', partition: 'yes' };

/**
 * The key for this flat: only the colours its walls are painted in, and,
 * when the layout has no household shelter, a line saying what that means
 * for the flat. HDB's page says only that it has built one into every flat
 * since 1996: so a block completed since has one, a block completed before
 * may not, and with no year the line says no more than HDB does.
 */
export function legendFor(plan: Plan, age: FlatAge = flatAge()): { keys: LegendKey[]; note: string | null } {
  const tones = new Set(plan.walls.filter((w) => w.kind !== 'parapet').map((w) => (w.kind === 'partition' && w.wet ? 'wet' : KIND_TONE[w.kind as Exclude<WallKind, 'parapet'>])));
  const keys = LEGEND.filter((k) => tones.has(k.tone));
  if (tones.has('shelter')) return { keys, note: null };
  const c = age.completed;
  return {
    keys,
    note:
      c === null
        ? `This layout has no household shelter. HDB has built one into every flat since ${SHELTERS_FROM}.`
        : c >= SHELTERS_FROM
          ? `This layout has no household shelter; a flat in a block completed in ${c} has one.`
          : `This block was completed in ${c}, before HDB began building a household shelter into every flat in ${SHELTERS_FROM}, so its flats may have none.`
  };
}

// ── Where a wall is, and what taking it down joins ──────────────────────────

/** Rooms on each side of a wall, nearest its middle first. */
function roomsBeside(plan: Plan, wall: Wall): [Room[], Room[]] {
  const f = frameOf(wall);
  const sides: [Room[], Room[]] = [[], []];
  const reach = wall.t / 2 + 250;
  for (const k of [0.5, 0.12, 0.88]) {
    const px = wall.a[0] + f.dx * f.len * k;
    const py = wall.a[1] + f.dy * f.len * k;
    ([1, -1] as const).forEach((sign, i) => {
      const room = plan.rooms.find((r) => pointInPoly(px + f.nx * reach * sign, py + f.ny * reach * sign, r.poly));
      if (room && !sides[i].includes(room)) sides[i].push(room);
    });
  }
  return sides;
}

function list(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Where a wall is, in terms of the rooms it touches: "Between Bedroom 2 and Bedroom 3". */
export function wallPlace(plan: Plan, wall: Wall): string {
  const [left, right] = roomsBeside(plan, wall).map((s) => s.map((r) => r.name));
  if (left.length === 1 && right.length === 1 && left[0] !== right[0]) return `Between ${left[0]} and ${right[0]}`;
  const all = [...left, ...right.filter((n) => !left.includes(n))];
  if (!all.length) return '';
  return all.length > 3 ? `Along ${all.length} rooms` : `Along ${list(all)}`;
}

/** Length of a wall on its centreline, for the label: "3.2 m". */
export function wallLength(wall: Wall): string {
  return `${(frameOf(wall).len / 1000).toFixed(1)} m`;
}

export interface Joined {
  /** The rooms that are now one space, biggest first. */
  rooms: string[];
  /** Its floor, wall to wall, m²: the rooms' clear floors and the strips where the walls stood. */
  areaSqm: number;
}

/**
 * The space a wall's rooms make with the walls in `removed` taken down: every
 * room reached across a removed wall, and its floor area. Null when the wall
 * is standing, or no two rooms meet across it.
 */
export function joinedSpace(plan: Plan, removed: readonly string[], wall: Wall): Joined | null {
  if (!removed.includes(wall.id)) return null;
  const parent = new Map<Room, Room>(plan.rooms.map((r) => [r, r]));
  const root = (r: Room): Room => {
    let x = r;
    while (parent.get(x) !== x) x = parent.get(x)!;
    return x;
  };
  const down = plan.walls.filter((w) => removed.includes(w.id));
  // By id: the wall given may be a reactive copy of the plan's own.
  const sides = new Map(down.map((w) => [w.id, roomsBeside(plan, w).flat()]));
  for (const rooms of sides.values()) for (const r of rooms.slice(1)) parent.set(root(r), root(rooms[0]));
  const mine = sides.get(wall.id) ?? [];
  if (new Set(mine).size < 2) return null;
  const top = root(mine[0]);
  const rooms = plan.rooms.filter((r) => root(r) === top);
  if (rooms.length < 2) return null;
  const strips = down.filter((w) => (sides.get(w.id) ?? []).every((r) => root(r) === top)).reduce((s, w) => s + (frameOf(w).len * w.t) / 1e6, 0);
  const areas = new Map(rooms.map((r) => [r, clearAreaSqm(plan, r)]));
  const area = [...areas.values()].reduce((s, a) => s + a, 0) + strips;
  // The wall's own rooms first, in the order wallPlace names them, then the rest biggest first.
  const own = [...new Set(mine)];
  const rest = rooms.filter((r) => !own.includes(r)).sort((a, b) => areas.get(b)! - areas.get(a)!);
  return { rooms: [...own, ...rest].map((r) => r.name), areaSqm: Math.round(area * 10) / 10 };
}

/** "Kitchen and Dining" for a joined space. */
export function joinedNames(j: Joined): string {
  return list(j.rooms);
}
