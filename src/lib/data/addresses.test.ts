import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blkToken, codeLetters, joinStreets, packAddresses, parseCsv } from '../../../scripts/build-blocks.mjs';
import buildScript from '../../../scripts/build-blocks.mjs?raw';
import realAddresses from '../../../public/blocks/addresses.json?raw';
import realSector12 from '../../../public/blocks/12.json?raw';
import { addressOfPostal, bookOf, compareBlk, compareStreet, decodeAddresses, isAddressFile, loadAddresses, type AddressFile } from './addresses';
import { configureBlocks, locateBlock, prepareSector } from './blocks';
import { blocked, json, mockFetch } from './fetch.fixture';
import { HDB_STREETS } from './hdb-streets.fixture';
import type { Shard } from './shard';

const FILE = JSON.parse(realAddresses) as AddressFile;
const LIST = decodeAddresses(FILE)!;
const BASE = 'https://index.test/blocks/';

describe('the address list format', () => {
  const blocks = [
    { postal: '121440', blk: '440A', lat: 1.315931, lng: 103.764183 },
    { postal: '122440', blk: '440B', lat: 1.316241, lng: 103.763552 },
    { postal: '120441', blk: '441', lat: 1.3171, lng: 103.7638 },
    { postal: '518685', blk: '41', lat: 1.3801, lng: 103.9401 },
    { postal: '270019', blk: '19', lat: 1.311438, lng: 103.788299 },
    { postal: '050001', blk: '1', lat: 1.2798, lng: 103.8424 }
  ];
  const streets = new Map([
    ['121440', 'CLEMENTI AVE 3'],
    ['122440', 'CLEMENTI AVE 3'],
    ['120441', "C'WEALTH AVE WEST"],
    ['270019', 'GHIM MOH RD'],
    ['050001', "ST. GEORGE'S RD"]
  ]);

  it('round-trips: what the build packs is exactly what the app reads', () => {
    const packed = packAddresses(blocks, streets);
    expect(isAddressFile(packed)).toBe(true);
    const back = decodeAddresses(packed)!;
    expect(back.map((a) => a.postal)).toEqual(['050001', '120441', '121440', '122440', '270019', '518685']);
    for (const b of blocks) {
      const a = back.find((x) => x.postal === b.postal)!;
      expect(a).toMatchObject({ blk: b.blk, street: streets.get(b.postal) ?? '' });
      expect(Math.abs(a.lat - b.lat)).toBeLessThanOrEqual(0.000005);
      expect(Math.abs(a.lng - b.lng)).toBeLessThanOrEqual(0.000005);
    }
    expect(packed.streets).toEqual(["C'WEALTH AVE WEST", 'CLEMENTI AVE 3', 'GHIM MOH RD', "ST. GEORGE'S RD"]);
  });

  it('writes a block number as one character when the postal code carries it, else in full', () => {
    expect(blkToken('440A', '121440')).toBe('A');
    expect(blkToken('19', '270019')).toBe('.');
    expect(blkToken('1', '050001')).toBe('.');
    expect(blkToken('41', '518685')).toBe('(41)');
    expect(blkToken('07', '120007')).toBe('(07)');
    expect(() => blkToken('12/14', '120012')).toThrow();
  });

  it('refuses anything malformed rather than guess', () => {
    const good = packAddresses(blocks, streets);
    expect(decodeAddresses({ ...good, blocks: 5 })).toBeNull();
    expect(decodeAddresses({ ...good, blk: good.blk.replace('(41)', '(41') })).toBeNull();
    expect(decodeAddresses({ ...good, at: good.at + '!' })).toBeNull();
    expect(decodeAddresses({ ...good, streets: good.streets.slice(0, 1) })).toBeNull();
    expect(isAddressFile({ ...good, v: 2 })).toBe(false);
    expect(isAddressFile('<html>')).toBe(false);
  });

  it('orders blocks and streets as HDB counts', () => {
    expect(['10B', '100', '9', '10', '10A', '11'].sort(compareBlk)).toEqual(['9', '10', '10A', '10B', '11', '100']);
    expect(['ANG MO KIO AVE 10', 'ANG MO KIO AVE 2', 'ANG MO KIO AVE 1', 'ANG MO KIO ST 11'].sort(compareStreet)).toEqual([
      'ANG MO KIO AVE 1',
      'ANG MO KIO AVE 2',
      'ANG MO KIO AVE 10',
      'ANG MO KIO ST 11'
    ]);
  });
});

describe('the address list in public/blocks', () => {
  const byPostal = new Map(LIST.map((a) => [a.postal, a]));

  it('holds every block of the index, a street for all but 116, in postal-code order', () => {
    expect(LIST).toHaveLength(13509);
    expect(LIST.filter((a) => !a.street)).toHaveLength(116);
    expect(LIST.map((a) => a.postal)).toEqual([...LIST.map((a) => a.postal)].sort());
  });

  it('agrees with every address known from elsewhere: the demo, the nine listings and OneMap answers saved before 28 Nov 2026', () => {
    const known: [string, string, string][] = [
      ['121440', '440A', 'CLEMENTI AVE 3'],
      ['122440', '440B', 'CLEMENTI AVE 3'],
      ['120440', '440', 'CLEMENTI AVE 3'],
      ['120441', '441', "C'WEALTH AVE WEST"],
      // The nine listings in the brief, as OneMap and HDB gave them.
      ['512525', '525B', 'PASIR RIS ST 51'],
      ['161055', '55', 'HAVELOCK RD'],
      ['550225', '225', 'SERANGOON AVE 4'],
      ['270019', '19', 'GHIM MOH RD'],
      ['750326', '326', 'SEMBAWANG CRES'],
      ['310254', '254', 'KIM KEAT AVE'],
      ['141087', '87', 'DAWSON RD'],
      ['822422', '422B', 'NORTHSHORE DR'],
      ['560418', '418', 'ANG MO KIO AVE 10'],
      // OneMap's answers for streets HDB spells awkwardly (Nov 2026).
      ['140100', '100', "C'WEALTH CRES"],
      ['320001', '1', "ST. GEORGE'S RD"],
      ['380011', '11', 'UPP BOON KENG RD'],
      ['560178', '178', 'ANG MO KIO AVE 4'],
      ['650417', '417', 'BT BATOK WEST AVE 4']
    ];
    for (const [postal, blk, street] of known) expect(byPostal.get(postal), postal).toMatchObject({ blk, street });
  });

  it('spells every street exactly as HDB Property Information does', () => {
    const hdb = new Set(HDB_STREETS);
    expect(FILE.streets.filter((s) => !hdb.has(s))).toEqual([]);
  });

  it("puts every block where loadBlock does: the footprint's centroid, to the metre", () => {
    const sector = prepareSector(JSON.parse(realSector12) as Shard);
    let worst = 0;
    for (const row of sector.rows) {
      const block = locateBlock(sector, row.postal, 0)!;
      const a = byPostal.get(row.postal)!;
      worst = Math.max(worst, Math.abs(a.lat - block.lat), Math.abs(a.lng - block.lng));
    }
    expect(sector.rows.length).toBeGreaterThan(200);
    expect(worst).toBeLessThanOrEqual(0.000006);
  });
});

describe('loadAddresses and addressOfPostal', () => {
  let base = 0;
  beforeEach(() => configureBlocks({ baseUrl: `https://index${++base}.test/blocks/` }));
  afterEach(() => {
    vi.unstubAllGlobals();
    configureBlocks({ baseUrl: null });
  });
  const serve = (body: () => Response = () => new Response(realAddresses, { status: 200 })) => mockFetch((url) => (url.pathname.endsWith('/addresses.json') ? body() : json({}, 404)));

  it('fetches the list once a visit, however many ask at once', async () => {
    const calls = serve();
    const [a, b] = await Promise.all([loadAddresses(), addressOfPostal('121440')]);
    expect(a.status).toBe('ok');
    expect(b).toMatchObject({ status: 'ok', data: { blk: '440A', road: 'CLEMENTI AVE 3', postal: '121440' } });
    await addressOfPostal('122440');
    expect(calls).toHaveLength(1);
  });

  it('says not found for a postal code with no HDB block, a block with no known street, or no postal code at all', async () => {
    serve();
    expect(await addressOfPostal('238839')).toEqual({ status: 'not-found' });
    expect(await addressOfPostal('518685')).toEqual({ status: 'not-found' });
    expect(await addressOfPostal('Clementi')).toEqual({ status: 'not-found' });
  });

  it('fails soft when the network is blocked, and tries again next time', async () => {
    mockFetch(blocked);
    expect(await addressOfPostal('121440')).toMatchObject({ status: 'unavailable', service: 'blocks', reason: 'network' });
    serve();
    expect(await addressOfPostal('121440')).toMatchObject({ status: 'ok' });
  });

  it('asks for nothing from a page opened from disk, and fails soft as a refused request does', async () => {
    // The single-file build opened as a file: the list beside it is a file: address, which a browser will not fetch.
    vi.stubGlobal('location', new URL('file:///Users/someone/Downloads/blk/index.html'));
    configureBlocks({ baseUrl: null });
    const calls = serve();
    expect(await loadAddresses()).toMatchObject({ status: 'unavailable', service: 'blocks', reason: 'network' });
    // Not kept: asked again, it answers the same, still without a request.
    expect(await addressOfPostal('121440')).toMatchObject({ status: 'unavailable', service: 'blocks', reason: 'network' });
    expect(calls).toHaveLength(0);
  });

  it('says a page that is not the list (a dev server, a captive portal) is a bad response', async () => {
    serve(() => new Response('<!doctype html><p>Sign in to the Wi-Fi', { status: 200 }));
    expect(await loadAddresses()).toMatchObject({ status: 'unavailable', service: 'blocks', reason: 'bad-response' });
    serve(() => json({ v: 1, blocks: 1, streets: [], postal: '!', blk: '.', street: '0', at: '00' }));
    expect(await loadAddresses()).toMatchObject({ status: 'unavailable', reason: 'bad-response' });
  });

  it('stops waiting when its signal fires', async () => {
    mockFetch(() => new Promise<Response>(() => {}));
    const ctl = new AbortController();
    const pending = addressOfPostal('121440', { signal: ctl.signal });
    ctl.abort();
    expect(await pending).toEqual({ status: 'aborted' });
  });
});

describe('joining street names to postal codes (scripts/build-blocks.mjs)', () => {
  it('reads data.gov.sg CSV: quotes, doubled quotes, CRLF and a byte-order mark', () => {
    const rows = parseCsv('﻿blk_no,street,note\r\n1,BEACH RD,"a, b"\r\n"2","ST. GEORGE\'S RD","say ""hi"""\r\n');
    expect(rows).toEqual([
      { blk_no: '1', street: 'BEACH RD', note: 'a, b' },
      { blk_no: '2', street: "ST. GEORGE'S RD", note: 'say "hi"' }
    ]);
  });

  it.each([
    ['CLEMENTI AVE 3', 'CLA'],
    ['JLN BT MERAH', 'BUM'],
    ['HAIG RD', 'HAI'],
    ['BOON TIONG RD', 'BOT'],
    ['EUNOS RD 5', 'EUR'],
    ['LOR 1A TOA PAYOH', 'TOP'],
    ['LOR AH SOO', 'AHS'],
    ["ST. GEORGE'S RD", 'STG'],
    ["C'WEALTH AVE WEST", 'COW'],
    ['KG ARANG RD', 'ARA'],
    ['WOODLANDS IND PK E3', 'WOE'],
    ['QUEENSWAY', 'QUE'],
    ['CHOA CHU KANG NTH 6', 'CHN']
  ])('reads the street code letters of %s as %s', (street, letters) => {
    expect(codeLetters(street)).toBe(letters);
  });

  it('gives every HDB street three letters', () => {
    expect(HDB_STREETS.filter((s) => !/^[A-Z0-9]{3}$/.test(codeLetters(s)))).toEqual([]);
  });

  const row = (blk_no: string, street: string) => ({ blk_no, street });
  const block = (postal: string, blk: string, code: string) => ({ postal, blk, code });

  it("takes the street whose blocks are the code's, and leaves out what is not certain", () => {
    const rows = [
      ...['1', '2', '3', '4'].map((b) => row(b, 'CHIN SWEE RD')),
      ...['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].map((b) => row(b, 'CHAI CHEE ST')),
      ...['10', '11', '12'].map((b) => row(b, 'TAMPINES ST 11')),
      ...['10', '11', '13'].map((b) => row(b, 'TAMPINES ST 12'))
    ];
    const blocks = [
      // Same letters (CHS), but only Chin Swee Rd's blocks are exactly these.
      ...['1', '2', '3', '4'].map((b, i) => block(`16000${i + 1}`, b, 'CHS11A')),
      // Tampines St 11 or 12? Both share two of three numbers with it: not certain, no street.
      ...['10', '11'].map((b, i) => block(`52101${i}`, b, 'TAS01A')),
      // No HDB street has these letters: houses, not flats.
      block('518685', '41', 'PAT06T')
    ];
    const { streets, report } = joinStreets(blocks, rows);
    expect(['160001', '160002', '160003', '160004'].map((p) => streets.get(p))).toEqual(Array(4).fill('CHIN SWEE RD'));
    expect(streets.has('521010')).toBe(false);
    expect(streets.has('518685')).toBe(false);
    expect(report.exact).toBe(1);
    expect(report.unmatched.map((u) => u.code).sort()).toEqual(['PAT06T', 'TAS01A']);
  });

  it("keeps a code's street for a block HDB's list lacks, and says so", () => {
    const rows = ['50', '52', '53', '54', '55', '56', '57', '58', '59', '60'].map((b) => row(b, "C'WEALTH DR"));
    const blocks = [...['50', '52', '53', '54', '55', '56', '57', '58', '59', '60'].map((b) => block(`14${b.padStart(4, '0')}`, b, 'COD00B')), block('140063', '63', 'COD00B')];
    const { streets, report } = joinStreets(blocks, rows);
    expect(streets.get('140063')).toBe("C'WEALTH DR");
    expect(report.fromCode).toEqual([{ postal: '140063', blk: '63', street: "C'WEALTH DR" }]);
    expect(report.close).toHaveLength(1);
  });

  it('gives no street where one address would be in two places', () => {
    // Two street codes, each with four of one street's five numbers: both lose it.
    const five = ['1', '2', '3', '4', '5'].map((b) => row(b, 'CLEMENTI AVE 3'));
    const one = joinStreets(
      [...['1', '2', '3', '4'].map((b) => block(`12000${b}`, b, 'CLA01A')), ...['2', '3', '4', '5'].map((b) => block(`12100${b}`, b, 'CLA02B'))],
      five
    );
    expect(one.streets.size).toBe(0);
    expect(one.report.doubled).toEqual([{ street: 'CLEMENTI AVE 3', codes: ['CLA01A', 'CLA02B'] }]);
    // One code, the same block number at two postal codes: neither gets the street.
    const two = joinStreets([block('120001', '1', 'CLA01A'), block('121001', '1', 'CLA01A'), block('120002', '2', 'CLA01A')], [row('1', 'CLEMENTI AVE 3'), row('2', 'CLEMENTI AVE 3')]);
    expect([...two.streets.keys()]).toEqual(['120002']);
    expect(two.report.clashes).toEqual([{ address: '1 CLEMENTI AVE 3', postals: ['120001', '121001'] }]);
  });
});

describe('the build script and this module agree on the file', () => {
  it('describes the format this module reads', () => {
    expect(buildScript).toContain('Address list (version 1), public/blocks/addresses.json');
    expect(FILE.v).toBe(1);
    expect(bookOf(LIST).byPostal.size).toBe(13509);
  });
});
