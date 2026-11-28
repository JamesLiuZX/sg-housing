import { firstResales, MOP_YEARS, SOURCES as RULES } from '../sg/buying';
import { viewQuestion } from '../sg/outlook';
import { verdictFor } from '../sg/rules';
import { isCorridorAbove } from '../sg/shade';
import { clock } from '../sg/solar';
import { MONTHS_LONG } from '../ui/format';
import { monthYear, money, sqmText, storeyRange, threeOf, typeWords } from '../ui/place';
import { leaseEndWords, leaseOf, onStorey, thisMonth, typeSales, yearsMonths } from '../ui/sales';
import type { Session } from '../ui/session.svelte';
import { blockerName, duration } from '../ui/sunText';
import { compassWords, placeName, wallWhere } from './words';

/**
 * Questions for the agent, written from what Blk knows about the flat on
 * screen: which way it faces and what it looks at, its sun, its walls, the last sales of its type
 * on its storeys against the asking price, the lease, and whether the
 * listing's photos were edited. Short, courteous, in the buyer's voice, and
 * each figure in them says where it came from. They are questions: Blk does
 * not answer for the agent, and a model is not the flat.
 */

export interface Asked {
  id: 'facing' | 'view' | 'sun' | 'walls' | 'sales' | 'lease' | 'mop' | 'quota' | 'photos';
  text: string;
  /** Where a figure in the question comes from, when Blk did not work it out from geometry. */
  source?: { by: string; via?: string; href: string; asOf?: string; note?: string };
}

/**
 * The Minister for Trade and Industry's written reply in Parliament (25 Feb 2026) on AI-made images in
 * advertisements: CEA's Code of Ethics requires agents' marketing materials to represent the property accurately.
 */
const CEA_AI = 'https://www.meti.gov.sg/newsroom/written-reply-to-pqs-on-regulations-for-advertisements-that-make-false-claims-by-using-ai-generated-images/';

/** "Sep 2026" for a timestamp. */
function asOf(ms: number): string {
  return monthYear(new Date(ms).toISOString().slice(0, 7));
}

function lower(s: string): string {
  return s ? s[0].toLowerCase() + s.slice(1) : s;
}

/** A room as a sentence names it. */
function roomWords(name: string): string {
  const n = name.toLowerCase();
  if (n === 'living' || n === 'living room') return 'the living room';
  if (/^bedroom \d+$/.test(n)) return n;
  return `the ${n}`;
}

/** The storey range a storey's sales are published in, from the records: "storeys 25 to 27". */
function rangeWords(range: string): string {
  const g = storeyRange(range);
  return g ? `storeys ${g[0]} to ${g[1]}` : range.toLowerCase();
}

/**
 * The questions for the flat on screen, in the order a buyer would ask them.
 * `now` is when they are asked: the lease left and the month of a viewing
 * count from it.
 */
export function questionsFor(session: Session, now: Date = new Date()): Asked[] {
  const out: Asked[] = [];
  const plan = session.plan;
  const placed = session.placed;

  // ── Which way it faces ──
  const f = session.facing;
  const room = f.room === 'Living room' ? 'the living room' : roomWords(f.room);
  // The side is the one the person tapped on the block's real outline: the block's records do not say where a flat is.
  out.push({
    id: 'facing',
    text: placed ? `Which way does ${room} face? On the side of the block I picked, it looks ${compassWords(f.point)}.` : `Which way does ${room} face?`
  });

  // ── What it looks at (sg/outlook.ts) ──
  const view = viewQuestion(plan, session.outlook);
  if (view) out.push({ id: 'view', text: view });

  // ── Its sun, through the year ──
  const living = plan.rooms.find((r) => /living/i.test(r.name));
  const year = session.year;
  /** A room's sunniest month of the year: when, how long, and its first stretch of sun that day. */
  const sunniest = (id: string): { month: number; minutes: number; first: [number, number] } | null => {
    let best: { month: number; minutes: number; first: [number, number] } | null = null;
    for (let m = 0; m < year.length; m++) {
      const r = year[m].rooms.find((x) => x.room === id);
      if (r && r.minutes > 0 && r.spans.length && (!best || r.minutes > best.minutes)) best = { month: m, minutes: r.minutes, first: r.spans[0] };
    }
    return best;
  };
  // The living room, the room people ask about; else the first room the sun reaches at all.
  let sunny: { name: string; best: NonNullable<ReturnType<typeof sunniest>>; living: boolean } | null = null;
  for (const r of [...(living ? [living] : []), ...plan.rooms.filter((x) => x !== living)]) {
    const best = sunniest(r.id);
    if (best) {
      sunny = { name: roomWords(r.name), best, living: r === living };
      break;
    }
  }
  // The typical flat faces whichever way it was turned, so its sun says nothing about a real one.
  if (sunny && placed) {
    const { month, minutes, first } = sunny.best;
    const [a, b] = first;
    const part = (a + b) / 2 < 13 * 60 ? 'morning' : 'afternoon';
    const model = placed ? 'A sun model of the block' : 'A sun model of this layout';
    // The living room's windows all on the common corridor, and the corridor above keeping sun from them: the model counts it, and says so.
    const glass = living ? session.shade.windows.filter((w) => w.room === living.id) : [];
    const above =
      glass.length && glass.every((w) => w.roof)
        ? year.flatMap((d) => d.rooms.find((r) => r.room === living!.id)?.shaded ?? []).find((s) => isCorridorAbove(s.by))?.by
        : undefined;
    const counting = above ? `, counting ${blockerName(above)} ${glass.length > 1 ? 'its windows' : 'its window'} in this layout,` : '';
    let text = sunny.living
      ? `Does ${sunny.name} get the ${part} sun? ${model}${counting} has direct sun coming in from about ${clock(a)} in ${MONTHS_LONG[month]}, up to ${duration(minutes)} a day.`
      : `Which rooms get direct sun? ${model} has none in the living room${above ? `, under ${blockerName(above)} in this layout` : ''}, and ${sunny.name} getting it from about ${clock(a)} in ${MONTHS_LONG[month]}.`;
    // When to come, this month, to see the most of it.
    const peak = year[now.getMonth()]?.peak;
    if (peak) text += ` Could I view it at about ${clock(peak.minutes)}, when the most sun comes in this month?`;
    out.push({ id: 'sun', text });
  }

  // ── Its walls ──
  const general = 'Which walls are structural? Has any wall been hacked, moved or added, and if so, with an HDB permit?';
  const wall = session.lens === 'rules' ? session.wall : null;
  const verdict = wall ? verdictFor(wall) : null;
  const where = wall ? wallWhere(session, wall) : '';
  out.push({
    id: 'walls',
    text: wall && verdict && where ? `Can the wall ${where} come down? In a typical layout of this type it is a ${lower(verdict.title)}. ${general}` : general
  });

  // ── The last sales of its type on its storeys, against the asking price ──
  // From every sale on record since January 2017 (ui/sales.ts typeSales), as the block stage and the Sales sheet read them.
  const resales = session.resales;
  const type = session.option?.flatType ?? null;
  const asking = session.asking;
  if (placed && resales && type) {
    const fetched = session.place?.resales.status === 'ok' ? session.place.resales.fetchedAt : null;
    const source = { by: 'HDB', via: 'data.gov.sg', href: resales.source.url, asOf: fetched ? asOf(fetched) : undefined, note: 'resale prices' };
    const same = typeSales(resales, type).filter((s) => onStorey(s, session.storey));
    // "None" is said only when Blk holds the whole record: one search returns up to 500 sales (data/datagov.ts).
    const whole = resales.total <= typeSales(resales, null).length;
    const ask = asking ? `How does the asking price of ${money(asking)} compare?` : 'What is the asking price, and how was it set?';
    const set = asking ? `How was the asking price of ${money(asking)} set?` : 'What is the asking price based on?';
    if (same.length) {
      const sold = same.slice(0, 2).map((s) => `${money(s.price)} (${s.floorArea > 0 ? `${sqmText(s.floorArea)}, ` : ''}${monthYear(s.month)})`);
      const verb = same.length > 1 ? `The last ${typeWords(type)} flats sold in this block on ${rangeWords(same[0].storeyRange)} went for` : `The last ${typeWords(type)} flat sold in this block on ${rangeWords(same[0].storeyRange)} went for`;
      out.push({ id: 'sales', text: `${verb} ${sold.join(' and ')}. ${ask}`, source });
    } else if (whole) {
      // Since 2017 HDB publishes storeys in ranges of three: 1 to 3, 4 to 6, and so on.
      const [lo, hi] = threeOf(session.storey);
      out.push({ id: 'sales', text: `HDB's records show no ${typeWords(type)} flat sold in this block on storeys ${lo} to ${hi} since January 2017. ${set}`, source });
    } else {
      out.push({ id: 'sales', text: set });
    }
  } else if (asking) {
    out.push({ id: 'sales', text: `How was the asking price of ${money(asking)} set?` });
  }

  // ── The lease, counted as the Sales sheet and the shortlist count it (ui/sales.ts leaseOf), never from the year completed ──
  const lease = leaseOf(resales, thisMonth(now));
  if (placed && resales && lease) {
    const fetched = session.place?.resales.status === 'ok' ? session.place.resales.fetchedAt : null;
    out.push({
      id: 'lease',
      text: `HDB's resale records give the lease start as ${lease.start}: it ends in ${leaseEndWords(lease)}, which leaves ${yearsMonths(lease.left)}. Can you confirm?`,
      source: { by: 'HDB', via: 'data.gov.sg', href: resales.source.url, asOf: fetched ? asOf(fetched) : undefined, note: 'lease commencement and lease left in resale records' }
    });
  }

  // ── The minimum occupation period, for a block recent enough for it to matter (sg/buying.ts) ──
  const facts = session.facts;
  const first = placed && facts ? firstResales(facts.yearCompleted || null, typeSales(resales, null).map((s) => s.month), thisMonth(now)) : null;
  if (first && facts) {
    const read = session.place?.facts.status === 'ok' ? session.place.facts.fetchedAt : null;
    out.push({
      id: 'mop',
      text: `The block was completed in ${first.completed}. Has the seller lived in the flat for the ${MOP_YEARS}-year minimum occupation period? I understand HDB holds an option to purchase granted before it to be null and void.`,
      source: { by: 'HDB', via: 'data.gov.sg', href: facts.source.url, asOf: read ? asOf(read) : undefined, note: `year completed; the ${MOP_YEARS} years are in HDB’s resale terms, updated ${RULES.resaleTerms.updated}` }
    });
  }

  // ── The ethnic and SPR quotas, which only HDB can say (sg/buying.ts) ──
  if (placed) {
    out.push({
      id: 'quota',
      text: 'Have you checked this block’s ethnic and SPR quotas for my household? I understand HDB applies them as they stand on the day the resale application goes in.',
      source: { by: 'HDB', href: RULES.resaleTerms.url, asOf: `updated ${RULES.resaleTerms.updated}`, note: 'resale terms, clause 5.3' }
    });
  }

  // ── The photos ──
  out.push({
    id: 'photos',
    text: 'Have any of the listing photos been edited, decluttered or virtually staged? I understand CEA requires listings to represent the flat accurately.',
    source: { by: 'CEA', via: "MTI's reply in Parliament", href: CEA_AI, asOf: '25 Feb 2026', note: 'marketing materials must represent the property accurately' }
  });
  return out;
}

/** The whole message for the agent: a greeting that names the flat, the questions chosen, numbered, and thanks. */
export function letterFor(session: Session, questions: Asked[]): string {
  const place = placeName(session);
  const type = session.option ? typeWords(session.option.flatType) : session.plan.title;
  const hello = place
    ? `Hello, I am interested in the ${type} flat at ${place}, storey ${session.storey}. Before I view it, may I ask:`
    : `Hello, I am looking at a ${type} flat. Before I view it, may I ask:`;
  const list = questions.map((q, i) => `${i + 1}. ${q.text}`).join('\n');
  return `${hello}\n\n${list}\n\nThank you.`;
}
