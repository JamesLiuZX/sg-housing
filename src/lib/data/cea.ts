/**
 * Is this property agent registered? CEA's register of salespersons, as the
 * Council for Estate Agencies publishes it on data.gov.sg ("CEA Salesperson
 * Information", refreshed several times a day, CORS open, no key): name,
 * registration number, registration dates, and the agency with its licence.
 *
 * A registration number is looked up exactly; a name by data.gov.sg's
 * full-text search on the name alone, then ranked here. Only what was typed
 * is sent, to data.gov.sg, and nothing is kept: no cache, no storage.
 *
 * The register confirms a registration, not a person. Scammers use real
 * agents' names and numbers, so CEA advises checking the phone number one was
 * given in its own public register; the interface says so beside every
 * answer, with the link.
 */

import { dataGovLimiter } from './datagov';
import { createLimiter, getJson, type Limiter } from './http';
import type { DataSource, Result } from './types';

export const CEA_RESOURCE = 'd_07c63be0f37e6e59c07a4ddc2fd87fcb';

export const CEA_SOURCE: DataSource = Object.freeze({
  name: 'CEA Salesperson Information',
  url: `https://data.gov.sg/datasets/${CEA_RESOURCE}/view`
});

/** CEA's own public register, which can also search by phone number. */
export const CEA_REGISTER = 'https://eservices.cea.gov.sg/aceas/public-register/';

/** CEA's page on checking an agent, with its advice to search by phone number. */
export const CEA_CHECK_ADVICE = 'https://www.cea.gov.sg/consumers/engaging-a-property-agent/check-if-your-property-agent-is-registered/';

/** CEA's public register opened on one registration number, or on its search page. */
export function registerLink(registration?: string | null): string {
  if (!registration || !REG.test(registration)) return CEA_REGISTER;
  return `${CEA_REGISTER}sales/1?page=1&pageSize=10&sortAscFlag=true&sort=name&registrationNumber=${registration}`;
}

/** One salesperson as the register has them. */
export interface Salesperson {
  /** As registered, e.g. "SAMPLE TAN AH KOW". */
  name: string;
  /** "R900001A"; some begin with P. */
  registration: string;
  /** ISO dates, "2011-01-01"; empty if the register does not say. */
  start: string;
  end: string;
  /** The estate agency, as registered, and its licence number ("L9000001A"). */
  agency: string;
  licence: string;
}

/** What a person typed, read: a registration number, a name, a phone number (not in this list), or nothing usable. */
export type AgentQuery =
  | { kind: 'number'; registration: string }
  | { kind: 'name'; words: string }
  | { kind: 'phone'; digits: string }
  | { kind: 'empty' }
  | { kind: 'unclear' };

export interface AgentFound {
  query: AgentQuery;
  /** Best match first: at most MOST_SHOWN. */
  people: Salesperson[];
  /** How many in the register match, which may be more than are shown. */
  total: number;
  /** When the register was asked, ms since epoch. */
  checkedAt: number;
}

/** A letter, six digits and a letter: R012345A. */
const REG = /^[A-Z]\d{6}[A-Z]$/;
/** Names are letters and the marks names use: "WANG SOON YEE, LARRY", "S/O", "(MOHD)", "O'CONNOR", "ANNE-MARIE". */
const NAME = /^[A-Z][A-Z .,'’()/@-]*$/;
/** More would be a list to scroll, not an answer. */
export const MOST_SHOWN = 6;
/** Names are searched in the first this-many matches, ranked here, because data.gov.sg returns them in record order. */
const NAME_POOL = 60;

/** Reads what was typed into the box: a registration number however it was spaced, a name, or a Singapore phone number. */
export function readAgentQuery(input: string): AgentQuery {
  const t = input.normalize('NFKC').trim().toUpperCase();
  if (!t) return { kind: 'empty' };
  const packed = t.replace(/[\s.-]+/g, '');
  if (REG.test(packed)) return { kind: 'number', registration: packed };
  const digits = t.replace(/[\s+()-]+/g, '');
  if (/^(65)?[3689]\d{7}$/.test(digits)) return { kind: 'phone', digits: digits.slice(-8) };
  const words = t.replace(/\s+/g, ' ');
  if (NAME.test(words) && words.replace(/[^A-Z]/g, '').length >= 2) return { kind: 'name', words };
  return { kind: 'unclear' };
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

/** "2026-12-31" or "31/12/2026" (the dataset's notes give both) to ISO; empty if neither. */
export function isoDate(v: unknown): string {
  const s = text(v);
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
}

/** One record of the register; null if it has no registration number. Exported for tests. */
export function toSalesperson(r: Record<string, unknown>): Salesperson | null {
  const registration = text(r.registration_no).toUpperCase();
  if (!registration) return null;
  return {
    name: text(r.salesperson_name),
    registration,
    start: isoDate(r.registration_start_date),
    end: isoDate(r.registration_end_date),
    agency: text(r.estate_agent_name),
    licence: text(r.estate_agent_license_no).toUpperCase()
  };
}

/** Whether a registration is in force on `now`'s date (Singapore time), from its dates. */
export function isCurrent(p: Salesperson, now: Date = new Date()): boolean {
  const today = new Date(now.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  return !!p.end && p.end >= today && (!p.start || p.start <= today);
}

/** "31 Dec 2026". */
export function dateWords(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${Number(m[3])} ${months[Number(m[2]) - 1]} ${m[1]}`;
}

/**
 * How well a registered name answers what was typed: every word typed found
 * as a whole word of the name scores most, as the start of one less; the
 * words in the order typed, a little more. Ties keep the register's order.
 */
export function nameScore(name: string, words: string): number {
  const have = name.toUpperCase().split(/[^A-Z]+/).filter(Boolean);
  const want = words.toUpperCase().split(/[^A-Z]+/).filter(Boolean);
  let score = 0;
  let last = -1;
  for (const w of want) {
    const whole = have.indexOf(w);
    const start = whole >= 0 ? whole : have.findIndex((h) => h.startsWith(w));
    if (start < 0) continue;
    score += whole >= 0 ? 3 : 1;
    if (start > last) score += 0.5;
    last = start;
  }
  return score;
}

export interface CeaConfig {
  /** Replaces https://data.gov.sg, e.g. with a proxy that adds an API key. */
  baseUrl?: string | null;
  /** Searches to allow per ten seconds. Default 4, data.gov.sg's limit without a key. */
  ratePer10s?: number;
}

let config: CeaConfig = {};
/** Its own pace only when one is set; otherwise every data.gov.sg search keeps one pace (datagov.ts), so the host never sees twice its limit. */
let limiter: Limiter | null = null;

export function configureCea(next: CeaConfig): void {
  config = { ...next };
  limiter = next.ratePer10s ? createLimiter(Math.max(1, next.ratePer10s), 10000) : null;
}

/**
 * Looks an agent up. Resolves to the people found (an empty list when no one
 * in the register matches), `not-found` only for input that cannot be looked
 * up here (nothing, a phone number, or neither name nor number), or
 * `unavailable` when data.gov.sg could not be asked. Never rejects.
 */
export async function lookupAgent(input: string, options: { signal?: AbortSignal } = {}): Promise<Result<AgentFound>> {
  const query = readAgentQuery(input);
  if (query.kind !== 'number' && query.kind !== 'name') return { status: 'not-found' };
  const params = new URLSearchParams({ resource_id: CEA_RESOURCE });
  if (query.kind === 'number') {
    params.set('filters', JSON.stringify({ registration_no: query.registration }));
    params.set('limit', String(MOST_SHOWN));
  } else {
    // Full-text search on the name alone: every word typed must be in it.
    params.set('q', JSON.stringify({ salesperson_name: query.words.toLowerCase() }));
    params.set('limit', String(NAME_POOL));
  }
  const r = await getJson(`${config.baseUrl ?? 'https://data.gov.sg'}/api/action/datastore_search?${params}`, {
    service: 'datagov',
    signal: options.signal,
    limiter: limiter ?? dataGovLimiter(),
    retries: 1
  });
  if (!r.ok) return r.result;
  const body = r.body as { success?: unknown; result?: { records?: unknown; total?: unknown } } | null;
  const records = body?.result?.records;
  if (body?.success !== true || !Array.isArray(records)) {
    return { status: 'unavailable', service: 'datagov', reason: 'bad-response', detail: 'unexpected datastore answer' };
  }
  let people = records
    .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
    .map(toSalesperson)
    .filter((p): p is Salesperson => !!p);
  if (query.kind === 'number') people = people.filter((p) => p.registration === query.registration);
  else people = people.map((p, i) => ({ p, i, s: nameScore(p.name, query.words) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.p);
  const total = typeof body.result?.total === 'number' ? body.result.total : people.length;
  return {
    status: 'ok',
    data: { query, people: people.slice(0, MOST_SHOWN), total: query.kind === 'number' ? people.length : Math.max(total, people.length), checkedAt: Date.now() },
    fetchedAt: Date.now()
  };
}
