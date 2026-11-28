import type { Resale } from '../data/types';
import { viewQuestion } from '../sg/outlook';
import { verdictFor } from '../sg/rules';
import { clock } from '../sg/solar';
import { MONTHS_LONG } from '../ui/format';
import { monthYear, money, storeyRange, storeyTag, typeWords } from '../ui/place';
import type { Session } from '../ui/session.svelte';
import { duration } from '../ui/sunText';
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
  id: 'facing' | 'view' | 'sun' | 'walls' | 'sales' | 'lease' | 'photos';
  text: string;
  /** Where a figure in the question comes from, when Blk did not work it out from geometry. */
  source?: { by: string; via?: string; href: string; asOf?: string; note?: string };
}

/** CEA's statement that agents must say when listing photos were enhanced or generated (research brief, section 6). */
const CEA_AI = 'https://www.singaporelawwatch.sg/Headlines/property-agents-must-use-ai-in-responsible-way-that-does-not-mislead-consumers-forum';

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

/**
 * Whole years of lease left at `now`. The newest sale publishes what was left
 * then ("90 years 11 months" in September 2026); counted on from it. With no
 * sale that says, the lease is taken to have begun at the start of its year,
 * which can only overstate it by months.
 */
export function leaseLeft(sales: readonly Resale[], start: number, now: Date): number {
  const months = (y: number, m: number) => y * 12 + m;
  const at = months(now.getFullYear(), now.getMonth());
  for (const s of sales) {
    const left = s.remainingLease.match(/(\d+)\s*years?(?:\s*(\d+)\s*months?)?/i);
    const when = s.month.match(/^(\d{4})-(\d{2})/);
    if (!left || !when) continue;
    const then = months(Number(when[1]), Number(when[2]) - 1);
    return Math.floor((Number(left[1]) * 12 + Number(left[2] ?? 0) - (at - then)) / 12);
  }
  return Math.floor((months(start + 99, 0) - at) / 12);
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
  out.push({
    id: 'facing',
    text: placed ? `Which way does ${room} face? By the block's plan it looks ${compassWords(f.point)}.` : `Which way does ${room} face?`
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
    let text = sunny.living
      ? `Does ${sunny.name} get the ${part} sun? ${model} has direct sun coming in from about ${clock(a)} in ${MONTHS_LONG[month]}, up to ${duration(minutes)} a day.`
      : `Which rooms get direct sun? ${model} has none in the living room, and ${sunny.name} getting it from about ${clock(a)} in ${MONTHS_LONG[month]}.`;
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
  const resales = session.resales;
  const type = session.option?.flatType ?? null;
  const asking = session.asking;
  if (placed && resales && type) {
    const fetched = session.place?.resales.status === 'ok' ? session.place.resales.fetchedAt : null;
    const source = { by: 'HDB', via: 'data.gov.sg', href: resales.source.url, asOf: fetched ? asOf(fetched) : undefined, note: 'resale prices' };
    const same = session.sales.filter((s) => s.flatType === type);
    const ask = asking ? `How does the asking price of ${money(asking)} compare?` : 'What is the asking price, and how was it set?';
    if (same.length) {
      const sold = same.slice(0, 2).map((s) => `${money(s.price)} (${monthYear(s.month)})`);
      const verb = same.length > 1 ? `The last ${typeWords(type)} flats sold in this block on ${rangeWords(same[0].storeyRange)} went for` : `The last ${typeWords(type)} flat sold in this block on ${rangeWords(same[0].storeyRange)} went for`;
      out.push({ id: 'sales', text: `${verb} ${sold.join(' and ')}. ${ask}`, source });
    } else {
      const g = storeyTag(session.storey);
      out.push({
        id: 'sales',
        text: `HDB's records show no ${typeWords(type)} flat sold in this block around ${g} since 2017. ${asking ? `How was the asking price of ${money(asking)} set?` : 'What is the asking price based on?'}`,
        source
      });
    }
  } else if (asking) {
    out.push({ id: 'sales', text: `How was the asking price of ${money(asking)} set?` });
  }

  // ── The lease ──
  const lease = resales?.leaseStart ?? (session.facts?.yearCompleted || null);
  if (placed && lease) {
    const left = leaseLeft(resales?.recent ?? [], lease, now);
    const href = resales?.leaseStart ? resales.source.url : (session.facts?.source.url ?? '');
    out.push({
      id: 'lease',
      text: `HDB's records give the lease start as ${lease}, which leaves about ${left} of its 99 years. Can you confirm?`,
      source: href ? { by: 'HDB', via: 'data.gov.sg', href, note: resales?.leaseStart ? 'lease commencement in resale records' : 'year completed' } : undefined
    });
  }

  // ── The photos ──
  out.push({
    id: 'photos',
    text: 'Have any of the listing photos been edited, decluttered or virtually staged? I understand CEA asks agents to say so.',
    source: { by: 'CEA', via: 'Singapore Law Watch', href: CEA_AI, asOf: 'Dec 2025', note: 'AI-enhanced images must be disclosed' }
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
