import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import realAddresses from '../../../public/blocks/addresses.json?raw';
import { bookOf, decodeAddresses, type AddressFile } from './addresses';
import { configureBlocks } from './blocks';
import { blocked, json, mockFetch, type Call } from './fetch.fixture';
import { lookupDemo } from './demo';
import { configureOneMap } from './onemap';
import { findBlocks, oneEditApart, readQuery, searchAddress } from './search';
import { HDB_ABBREVIATIONS } from './street';

const FILE = JSON.parse(realAddresses) as AddressFile;
const LIST = decodeAddresses(FILE)!;
const BOOK = bookOf(LIST, FILE.built ?? null, FILE.streets);
const BASE = 'https://index.test/blocks/';

/** The postal codes found for what someone typed, best first. */
function find(typed: string): string[] {
  const q = readQuery(typed);
  return q ? findBlocks(BOOK, q).map((a) => a.postal) : [];
}
const top = (typed: string): string | undefined => find(typed)[0];
const at = (postal: string) => BOOK.byPostal.get(postal)!;

describe('readQuery', () => {
  it.each([
    ['440A Clementi Ave 3', ['440A', 'CLEMENTI', 'AVE', '3']],
    ['blk 440a clementi avenue 3', ['440A', 'CLEMENTI', 'AVE', '3']],
    ['Block 440 A, Clementi Avenue 3, Singapore', ['440A', 'CLEMENTI', 'AVE', '3']],
    ['BLK440A CLEMENTI AVE3', ['440A', 'CLEMENTI', 'AVE', '3']],
    ['Blk 440A Clementi Ave 3 #12-345', ['440A', 'CLEMENTI', 'AVE', '3']],
    ["1 Saint George's Road", ['1', 'ST', 'GEORGES', 'RD']],
    ['100 Commonwealth Crescent', ['100', 'CWEALTH', 'CRES']],
    ['100 C’wealth Cres', ['100', 'CWEALTH', 'CRES']],
    ['Bkt Batok St 21 blk 201', ['BT', 'BATOK', 'ST', '21', '201']],
    ['Lorong 1 Toa Payoh', ['LOR', '1', 'TOA', 'PAYOH']]
  ])('reads %j as %j', (typed, words) => {
    expect(readQuery(typed)?.words).toEqual(words);
  });

  it('takes a postal code from anywhere in the text', () => {
    for (const typed of ['121440', 'Singapore 121440', 'S(121440)', 'S121440', '440A Clementi Avenue 3 Singapore 121440', 'Blk 440A #12-34 S121440']) {
      expect(readQuery(typed)?.postal, typed).toBe('121440');
    }
  });

  it('marks the block that follows "Blk"', () => {
    const q = readQuery('bishan st 22 blk 201')!;
    expect(q.words[q.marked]).toBe('201');
  });

  it.each(['', '   ', '!!!', '#', 'a', 'blk', 'Singapore', '#12-345', 'Blk #12-34'])('finds nothing to search in %j', (typed) => {
    expect(readQuery(typed)).toBeNull();
  });
});

describe('oneEditApart', () => {
  it.each([
    ['CLEMNTI', 'CLEMENTI', true],
    ['CLEMENTTI', 'CLEMENTI', true],
    ['CLEMANTI', 'CLEMENTI', true],
    ['CLEMETNI', 'CLEMENTI', true],
    ['CLEMENTI', 'CLEMENTI', false],
    ['CLMNTI', 'CLEMENTI', false],
    ['WEST', 'EAST', false]
  ])('%s and %s: %s', (a, b, want) => {
    expect(oneEditApart(a, b)).toBe(want);
  });
});

describe('the address list', () => {
  it('has every block and the streets measured when it was built', () => {
    expect(LIST).toHaveLength(13509);
    expect(LIST.filter((a) => a.street)).toHaveLength(13393);
    expect(BOOK.streets).toHaveLength(656);
  });
});

describe('findBlocks: what people type', () => {
  it.each([
    ['440A Clementi Ave 3', '121440'],
    ['blk 440a clementi avenue 3', '121440'],
    ['clementi ave 3 440A', '121440'],
    ['121440', '121440'],
    ['19 Ghim Moh Road', '270019'],
    ['Blk 87 Dawson Rd', '141087'],
    ['87 DAWSON ROAD', '141087'],
    ['Blk 440A Clementi Ave 3 #12-345', '121440'],
    ['440A Clementi Avenue 3 Singapore 121440', '121440'],
    ['225 Serangoon Avenue 4', '550225'],
    ['525B Pasir Ris Street 51', '512525'],
    ['422B Northshore Drive', '822422'],
    ['418 Ang Mo Kio Avenue 10', '560418'],
    ['326 Sembawang Crescent', '750326'],
    ['254 Kim Keat Avenue', '310254'],
    ['55 Havelock Road', '161055'],
    ['440B Clementi Ave 3', '122440'],
    ['441 Commonwealth Avenue West', '120441'],
    ["1 St. George's Road", '320001'],
    ['100 Commonwealth Crescent', '140100'],
    ['11 Upper Boon Keng Road', '380011'],
    ['Blk 1 Woodlands Industrial Park E3', '757780']
  ])('finds %j at %s first', (typed, postal) => {
    expect(top(typed)).toBe(postal);
  });

  it('reads "bishan st 23 blk 201" as Blk 201 on Bishan St 23, and finds no Blk 201 on Bishan St 22, where there is none', () => {
    expect(at(top('bishan st 23 blk 201')!)).toMatchObject({ blk: '201', street: 'BISHAN ST 23' });
    expect(at(top('bishan st 22 blk 232')!)).toMatchObject({ blk: '232', street: 'BISHAN ST 22' });
    expect(find('bishan st 22 blk 201')).toEqual([]);
  });

  it('lists a street\'s blocks in block order when no block is given', () => {
    const found = find('Clementi Avenue 3').map(at);
    const street = BOOK.onStreet.get('CLEMENTI AVE 3')!;
    expect(found.map((a) => a.postal)).toEqual(street.map((a) => a.postal));
    expect(found.map((a) => a.blk).slice(0, 8)).toEqual(['426', '427', '428', '429', '430', '431', '431A', '432']);
    expect(found.every((a) => a.street === 'CLEMENTI AVE 3')).toBe(true);
  });

  it('narrows as the block number is typed', () => {
    expect(find('clementi ave 3 440').map((a) => at(a).blk)).toEqual(['440', '440A', '440B', '440C']);
    const started = BOOK.onStreet.get('CLEMENTI AVE 3')!.filter((a) => a.blk.startsWith('44')).map((a) => a.blk);
    expect(find('clementi ave 3 44').map((a) => at(a).blk)).toEqual(started);
    // A number typed before the street is taken as given: no other block stands in for it.
    expect(find('44 clementi ave 3')).toEqual([]);
  });

  it('finds the block while the street is still being typed', () => {
    expect(find('440A clementi av')).toContain('121440');
    expect(top('440A clementi ave')).toBe('121440');
  });

  it('lists every block with a number when only the number is given', () => {
    const found = find('Blk 440A').map(at);
    expect(found.map((a) => a.postal)).toContain('121440');
    expect(found.every((a) => a.blk === '440A')).toBe(true);
  });

  it('lists the blocks whose postal code starts with four or five digits', () => {
    const found = find('12144');
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((p) => p.startsWith('12144'))).toBe(true);
    expect(found).toEqual([...found].sort());
  });

  it('forgives one wrong letter in a street word, ranked below the exact', () => {
    expect(top('440A Clemnti Ave 3')).toBe('121440');
    expect(top('19 Ghim Moh Raod')).toBe(top('19 Ghim Moh Road'));
    expect(top('Blk 87 Dawsom Rd')).toBe('141087');
    // A word one letter from two streets' words stands for neither: WAST is WEST and EAST.
    expect(find('Jurong Wast St 41')).toEqual([]);
    // Numbers are never guessed.
    expect(find('440A Clementi Ave 33')).toEqual([]);
  });

  it('never lets a mistyped longer street turn into a shorter one', () => {
    // Blk 441 is on C'wealth Ave West; C'wealth Ave also exists, and has no business answering this.
    expect(find("441 C'wealth Ave Wst").map(at).some((a) => a.street === "C'WEALTH AVE")).toBe(false);
  });

  it('reads initials the way people write them: AMK, CCK, BB', () => {
    expect(top('418 AMK Ave 10')).toBe('560418');
    expect(top('Blk 418 amk avenue 10')).toBe('560418');
    const cck = BOOK.onStreet.get('CHOA CHU KANG AVE 4')![0];
    expect(top(`${cck.blk} CCK Ave 4`)).toBe(cck.postal);
    const bb = BOOK.onStreet.get('BT BATOK ST 21')![0];
    expect(top(`BB St 21 blk ${bb.blk}`)).toBe(bb.postal);
    // "AMK" alone lists Ang Mo Kio's streets, while the rest is being typed.
    expect(find('AMK').slice(0, 50).every((p) => at(p).street.startsWith('ANG MO KIO'))).toBe(true);
  });

  it('never reads a street type as initials: no HDB block is on Orchard Road or Raffles Place', () => {
    // RD once read as R(IVERVALE) D(R), and PL as P(INE) L(ANE), or as the start of PLANTATION.
    for (const typed of ['Orchard Road', 'orchard rd', 'Tanglin Road', 'Bukit Timah Road', 'Holland Road', 'Road', 'Raffles Place']) expect(find(typed)).toEqual([]);
    expect(top('AMK Ave 10')).toBe(BOOK.onStreet.get('ANG MO KIO AVE 10')![0].postal);
    expect(find('Ghim Moh Road').map(at).every((a) => a.street === 'GHIM MOH RD')).toBe(true);
    expect(top('19 Ghim Moh Road')).toBe('270019');
  });

  it('keeps a result whose text carries an estate name, below exact ones', () => {
    expect(top('Blk 525B Pasir Ris St 51 Costa Ris')).toBe('512525');
  });

  it('finds nothing for addresses that are not HDB blocks', () => {
    for (const typed of ['10 Clementi Road', '1 Marina Boulevard', '8 Sentosa Gateway', 'The Clement Canopy', '238839', '9999 Clementi Ave 3']) {
      expect(find(typed), typed).toEqual([]);
    }
  });
});

describe('findBlocks over every address in the list', () => {
  const SPELLED = Object.fromEntries(Object.entries(HDB_ABBREVIATIONS).map(([full, short]) => [short, full]));
  const inFull = (street: string) =>
    street
      .split(' ')
      .map((w, i) => (i === 0 && w === 'ST.' ? 'SAINT' : (SPELLED[w] ?? w)))
      .join(' ');

  it('puts every block first for its own block and street, as HDB writes them', () => {
    const wrong = LIST.filter((a) => a.street && top(`${a.blk} ${a.street}`) !== a.postal).map((a) => `${a.blk} ${a.street}`);
    expect(wrong).toEqual([]);
  });

  it('puts every block first for its own block and street spelled in full, street first', () => {
    const wrong = LIST.filter((a) => a.street && top(`${inFull(a.street)} blk ${a.blk}`) !== a.postal).map((a) => `${inFull(a.street)} blk ${a.blk}`);
    expect(wrong).toEqual([]);
  });

  it('puts every block first, alone, for its own postal code', () => {
    const wrong = LIST.filter((a) => {
      const f = find(a.postal);
      return f.length !== 1 || f[0] !== a.postal;
    }).map((a) => a.postal);
    expect(wrong).toEqual([]);
  });
});

/** Serves the real address list as a static host does. */
function serve(): Call[] {
  return mockFetch((url) => (url.href === `${BASE}addresses.json` ? new Response(realAddresses, { status: 200 }) : json({ found: 0, results: [] })));
}

describe('searchAddress', () => {
  beforeEach(() => {
    configureBlocks({ baseUrl: BASE });
    configureOneMap({});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    configureBlocks({ baseUrl: null });
  });

  it('answers from the device: one file, fetched once, and nothing sent anywhere else', async () => {
    const calls = serve();
    const r = await searchAddress('440A Clementi Ave 3');
    expect(r).toMatchObject({ status: 'ok', data: { query: '440A CLEMENTI AVE 3', total: 1, hdb: true } });
    if (r.status !== 'ok') return;
    expect(r.data.hits[0]).toMatchObject({ blk: '440A', road: 'CLEMENTI AVE 3', building: '', postal: '121440', address: '440A CLEMENTI AVE 3 SINGAPORE 121440' });
    await searchAddress('Clementi Avenue 3');
    await searchAddress('121440');
    expect(calls.map((c) => c.url.href)).toEqual([`${BASE}addresses.json`]);
  });

  it('gives a hit its footprint centroid as its position, to the metre', async () => {
    serve();
    const r = await searchAddress('121440');
    if (r.status !== 'ok') throw new Error(r.status);
    const { lat, lng } = lookupDemo().block.data;
    // 0.00001 degrees is 1.1 m.
    expect(Math.abs(r.data.hits[0].lat - lat)).toBeLessThanOrEqual(0.000006);
    expect(Math.abs(r.data.hits[0].lng - lng)).toBeLessThanOrEqual(0.000006);
  });

  it('pages ten at a time and says how many match', async () => {
    serve();
    const one = await searchAddress('Clementi Avenue 3');
    const two = await searchAddress('Clementi Avenue 3', { page: 2 });
    if (one.status !== 'ok' || two.status !== 'ok') throw new Error('no answer');
    expect(one.data.hits).toHaveLength(10);
    expect(one.data.total).toBe(BOOK.onStreet.get('CLEMENTI AVE 3')!.length);
    expect(two.data.hits[0].postal).not.toBe(one.data.hits[0].postal);
  });

  it('says not found, empty and aborted as the interface expects', async () => {
    serve();
    expect(await searchAddress('10 Clementi Road')).toEqual({ status: 'not-found' });
    expect(await searchAddress('  #12-34 ')).toEqual({ status: 'empty' });
    const ctl = new AbortController();
    ctl.abort();
    expect(await searchAddress('440A Clementi Ave 3', { signal: ctl.signal })).toEqual({ status: 'aborted' });
  });

  it('never asks OneMap unless it is configured, and asks it only for what the list does not answer', async () => {
    const calls = serve();
    await searchAddress('The Clement Canopy');
    expect(calls.some((c) => c.url.hostname === 'www.onemap.gov.sg')).toBe(false);
    configureOneMap({ baseUrl: 'https://proxy.example' });
    await searchAddress('440A Clementi Ave 3');
    expect(calls.some((c) => c.url.hostname === 'proxy.example')).toBe(false);
    await searchAddress('The Clement Canopy');
    expect(calls.filter((c) => c.url.hostname === 'proxy.example')).toHaveLength(1);
  });

  it('with the network blocked, finds the bundled block by its exact address and says the list is unavailable for the rest', async () => {
    // A base nothing has loaded from yet: the list already loaded above stays loaded for the visit.
    configureBlocks({ baseUrl: 'https://offline.test/blocks/' });
    mockFetch(blocked);
    for (const typed of ['121440', '440A Clementi Ave 3', 'blk 440a clementi avenue 3']) {
      expect(await searchAddress(typed), typed).toMatchObject({ status: 'ok', data: { total: 1, hits: [{ postal: '121440', blk: '440A', road: 'CLEMENTI AVE 3' }] } });
    }
    // A street's other blocks are not bundled, so a street search does not pretend to list them.
    expect(await searchAddress('Clementi Ave 3')).toMatchObject({ status: 'unavailable', service: 'blocks', reason: 'network' });
    expect(await searchAddress('19 Ghim Moh Road')).toMatchObject({ status: 'unavailable', service: 'blocks' });
  });
});
