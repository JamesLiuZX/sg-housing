import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CEA_REGISTER, CEA_RESOURCE, configureCea, dateWords, isCurrent, isoDate, lookupAgent, nameScore, readAgentQuery, registerLink, toSalesperson, type Salesperson } from './cea';
import { blocked, datastore, json, mockFetch } from './fetch.fixture';

/** Made-up records in the register's own shape. No real person's details are kept here. */
const ONE = {
  _id: 1,
  salesperson_name: 'SAMPLE TAN AH KOW (ALAN)',
  registration_no: 'R900001A',
  registration_start_date: '2015-02-16',
  registration_end_date: '2026-12-31',
  estate_agent_name: 'EXAMPLE REALTY PTE. LTD.',
  estate_agent_license_no: 'L3999901A'
};
const TWO = { ...ONE, _id: 2, salesperson_name: 'SAMPLE LIM TAN SIEW (JOY)', registration_no: 'R900002B', registration_end_date: '2029-12-31' };
const THREE = { ...ONE, _id: 3, salesperson_name: 'SAMPLE ALAN TAN', registration_no: 'P900003C', registration_end_date: '2024-12-31' };

// Fixtures answer at once; the app's pace (four searches in ten seconds) is for the real service.
beforeEach(() => configureCea({ ratePer10s: 1000 }));
afterEach(() => {
  vi.unstubAllGlobals();
  configureCea({});
});

describe('reading what was typed', () => {
  it('reads a registration number however it is spaced or cased', () => {
    for (const t of ['R900001A', 'r900001a', ' R 900001 A ', 'R-900001-A', 'r900001a\n']) expect(readAgentQuery(t)).toEqual({ kind: 'number', registration: 'R900001A' });
    expect(readAgentQuery('P900003C')).toEqual({ kind: 'number', registration: 'P900003C' });
  });

  it('reads a name, with the marks names use', () => {
    expect(readAgentQuery('  tan  ah kow ')).toEqual({ kind: 'name', words: 'TAN AH KOW' });
    expect(readAgentQuery("Mohamed s/o Ibrahim (Mohd)")).toEqual({ kind: 'name', words: 'MOHAMED S/O IBRAHIM (MOHD)' });
    expect(readAgentQuery("Anne-Marie O'Connor")).toEqual({ kind: 'name', words: "ANNE-MARIE O'CONNOR" });
  });

  it('knows a Singapore phone number when it sees one: the register on data.gov.sg has none', () => {
    expect(readAgentQuery('9123 4567')).toEqual({ kind: 'phone', digits: '91234567' });
    expect(readAgentQuery('+65 8123-4567')).toEqual({ kind: 'phone', digits: '81234567' });
  });

  it('turns away what is neither', () => {
    expect(readAgentQuery('')).toEqual({ kind: 'empty' });
    expect(readAgentQuery('   ')).toEqual({ kind: 'empty' });
    expect(readAgentQuery('R12345A')).toEqual({ kind: 'unclear' });
    expect(readAgentQuery('x')).toEqual({ kind: 'unclear' });
    expect(readAgentQuery('<script>')).toEqual({ kind: 'unclear' });
    expect(readAgentQuery('agent 007')).toEqual({ kind: 'unclear' });
  });
});

describe('reading the register', () => {
  it('reads a record, dates in either of the forms the dataset gives', () => {
    expect(toSalesperson(ONE)).toEqual<Salesperson>({
      name: 'SAMPLE TAN AH KOW (ALAN)',
      registration: 'R900001A',
      start: '2015-02-16',
      end: '2026-12-31',
      agency: 'EXAMPLE REALTY PTE. LTD.',
      licence: 'L3999901A'
    });
    expect(isoDate('31/12/2026')).toBe('2026-12-31');
    expect(isoDate('2026-12-31T00:00:00')).toBe('2026-12-31');
    expect(isoDate('soon')).toBe('');
    expect(toSalesperson({ salesperson_name: 'NO NUMBER' })).toBeNull();
  });

  it('says a registration is in force through its last day, in Singapore time', () => {
    const p = toSalesperson(ONE)!;
    expect(isCurrent(p, new Date('2026-11-28T10:00:00+08:00'))).toBe(true);
    expect(isCurrent(p, new Date('2026-12-31T23:30:00+08:00'))).toBe(true);
    // 4 pm in London on 31 December is already 1 January in Singapore.
    expect(isCurrent(p, new Date('2026-12-31T16:30:00Z'))).toBe(false);
    expect(isCurrent(toSalesperson(THREE)!, new Date('2026-11-28T10:00:00+08:00'))).toBe(false);
    expect(isCurrent({ ...p, start: '2027-01-05' }, new Date('2026-11-28T10:00:00+08:00'))).toBe(false);
    expect(isCurrent({ ...p, end: '' }, new Date('2026-11-28T10:00:00+08:00'))).toBe(false);
  });

  it('writes dates as people do', () => {
    expect(dateWords('2026-12-31')).toBe('31 Dec 2026');
    expect(dateWords('2011-01-01')).toBe('1 Jan 2011');
  });

  it('ranks names by the words typed, whole words first, in the order typed', () => {
    expect(nameScore('SAMPLE TAN AH KOW (ALAN)', 'TAN AH KOW')).toBeGreaterThan(nameScore('SAMPLE LIM TAN SIEW (JOY)', 'TAN AH KOW'));
    expect(nameScore('SAMPLE ALAN TAN', 'ALAN TAN')).toBeGreaterThan(nameScore('SAMPLE TAN AH KOW (ALAN)', 'ALAN TAN'));
    expect(nameScore('SAMPLE TAN AH KOW (ALAN)', 'KO')).toBe(1.5);
    expect(nameScore('SAMPLE TAN', 'LEE')).toBe(0);
  });

  it("links to CEA's own register, on the number when there is one", () => {
    expect(registerLink('R900001A')).toBe(`${CEA_REGISTER}sales/1?page=1&pageSize=10&sortAscFlag=true&sort=name&registrationNumber=R900001A`);
    expect(registerLink(null)).toBe(CEA_REGISTER);
    expect(registerLink('not a number')).toBe(CEA_REGISTER);
  });
});

describe('looking an agent up', () => {
  it('asks for a registration number exactly, and only that number comes back', async () => {
    const calls = mockFetch(() => datastore([ONE, { ...TWO, registration_no: 'R900001AX' }], 2));
    const r = await lookupAgent(' r900001a ');
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.data.people.map((p) => p.registration)).toEqual(['R900001A']);
    expect(r.data.total).toBe(1);
    const url = calls[0].url;
    expect(url.origin + url.pathname).toBe('https://data.gov.sg/api/action/datastore_search');
    expect(url.searchParams.get('resource_id')).toBe(CEA_RESOURCE);
    expect(JSON.parse(url.searchParams.get('filters')!)).toEqual({ registration_no: 'R900001A' });
    // Nothing about the person or the page goes with it.
    expect(calls[0].init?.credentials).toBe('omit');
    expect(calls[0].init?.referrerPolicy).toBe('no-referrer');
  });

  it('finds no one, and says so, for a number not in the register', async () => {
    mockFetch(() => datastore([], 0));
    const r = await lookupAgent('R900009Z');
    expect(r).toMatchObject({ status: 'ok', data: { people: [], total: 0 } });
  });

  it('searches names in the name alone, and puts the best match first', async () => {
    const calls = mockFetch(() => datastore([TWO, THREE, ONE], 3545));
    const r = await lookupAgent('Tan Ah Kow');
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(JSON.parse(calls[0].url.searchParams.get('q')!)).toEqual({ salesperson_name: 'tan ah kow' });
    expect(calls[0].url.searchParams.get('filters')).toBeNull();
    expect(r.data.people[0].registration).toBe('R900001A');
    expect(r.data.total).toBe(3545);
  });

  it('asks nothing for what cannot be looked up', async () => {
    const calls = mockFetch(() => datastore([]));
    for (const t of ['', '9123 4567', 'agent 007']) expect(await lookupAgent(t)).toEqual({ status: 'not-found' });
    expect(calls).toHaveLength(0);
  });

  it('keeps nothing: the same question is asked again', async () => {
    const calls = mockFetch(() => datastore([ONE]));
    await lookupAgent('R900001A');
    await lookupAgent('R900001A');
    expect(calls).toHaveLength(2);
  });

  it('says data.gov.sg could not be asked, offline or blocked', async () => {
    mockFetch(blocked);
    expect(await lookupAgent('R900001A')).toMatchObject({ status: 'unavailable', service: 'datagov', reason: 'network' });
  });

  it('says so when data.gov.sg answers with something else', async () => {
    mockFetch(() => json({ success: false, error: { __type: 'Validation Error' } }));
    expect(await lookupAgent('R900001A')).toMatchObject({ status: 'unavailable', reason: 'bad-response' });
    mockFetch(() => json({ message: 'down' }, 500));
    expect(await lookupAgent('R900001A')).toMatchObject({ status: 'unavailable', reason: 'server' });
  });

  it('stops when the person gives up', async () => {
    mockFetch(() => new Promise<Response>(() => {}));
    const ctl = new AbortController();
    const p = lookupAgent('R900001A', { signal: ctl.signal });
    ctl.abort();
    expect(await p).toEqual({ status: 'aborted' });
  });
});

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

/**
 * Against the real register on data.gov.sg (BLK_LIVE=1 npx vitest run src/lib/data/cea.test.ts):
 * takes the first record there is, then finds it again by its number and by its name. Three requests.
 */
describe.skipIf(env.BLK_LIVE !== '1')('the live register', () => {
  it('finds a registered salesperson by number and by name, and no one for a made-up number', { timeout: 60000 }, async () => {
    const first = await fetch(`https://data.gov.sg/api/action/datastore_search?resource_id=${CEA_RESOURCE}&limit=1`);
    const body = (await first.json()) as { result: { records: Record<string, unknown>[]; total: number } };
    const someone = toSalesperson(body.result.records[0])!;
    expect(someone.registration).toMatch(/^[A-Z]\d{6}[A-Z]$/);
    expect(body.result.total).toBeGreaterThan(30000);

    await new Promise((done) => setTimeout(done, 3000));
    const byNumber = await lookupAgent(someone.registration);
    expect(byNumber.status).toBe('ok');
    if (byNumber.status === 'ok') {
      expect(byNumber.data.people).toEqual([someone]);
      // The dataset lists registrations in force.
      expect(isCurrent(byNumber.data.people[0])).toBe(true);
    }

    await new Promise((done) => setTimeout(done, 3000));
    const byName = await lookupAgent(someone.name);
    expect(byName.status).toBe('ok');
    if (byName.status === 'ok') expect(byName.data.people.map((p) => p.registration)).toContain(someone.registration);

    await new Promise((done) => setTimeout(done, 3000));
    expect(await lookupAgent('Z000000Z')).toMatchObject({ status: 'ok', data: { people: [], total: 0 } });
  });
});
