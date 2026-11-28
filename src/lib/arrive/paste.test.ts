import { describe, expect, it } from 'vitest';
import realAddresses from '../../../public/blocks/addresses.json?raw';
import { bookOf, decodeAddresses, type AddressFile } from '../data/addresses';
import { askingWords, flatWords, isListing, placeListing, readFlat, readListing, readPrice, readStorey, storeyFor, storeyWords, typeLabel, type Listing, type Place } from './paste';

const FILE = JSON.parse(realAddresses) as AddressFile;
const BOOK = bookOf(decodeAddresses(FILE)!, FILE.built ?? null, FILE.streets);

const place = (text: string): Place => placeListing(readListing(text), BOOK);
/** "525B PASIR RIS ST 51 512525" for a block, "PASIR RIS ST 51 (street)" for a street, "none". */
function where(text: string): string {
  const p = place(text);
  return p.kind === 'block' ? `${p.address.blk} ${p.address.street} ${p.address.postal}` : p.kind === 'street' ? `${p.street} (street)` : 'none';
}
const facts = (l: Listing) => ({
  storey: l.storey ? storeyWords(l.storey) : null,
  type: l.flatType ? typeLabel(l.flatType, l.model, l.typeSaid) : null,
  sqm: l.areaSqm,
  asking: l.asking
});

/*
 * Nine listings in the shapes each portal prints them. The blocks are real;
 * the listing ids and unit numbers are invented, so no link here opens a real
 * listing and nothing points at a person.
 */
const NINE: { name: string; url: string; text: string; at: string; want: ReturnType<typeof facts> }[] = [
  {
    name: '01 Ohmyhome, Pasir Ris',
    url: 'https://ohmyhome.com/en-sg/listing/pasir-ris-street-51/0123456789abcdef0123456789abcdef/',
    text: '3 Bed HDB for Sale in Pasir Ris Street 51 - 93sqm\nBlk 525B Pasir Ris Street 51\n4-Room · Model A\nFloor level: 11 - 15\nS$828,000\n3 bed · 2 bath · Corner unit',
    at: '525B PASIR RIS ST 51 512525',
    want: { storey: 'storeys 11 to 15', type: '4-room Model A', sqm: 93, asking: 828000 }
  },
  {
    name: '02 HDB Flat Portal, Havelock',
    url: 'https://homes.hdb.gov.sg/home/resale/24567801',
    text: 'Rare High Floor 3A HDB @ Havelock with Greenery View\n55 HAVELOCK RD\n3-Room\n69 sqm\n11 to 15\n$788,000\nRemaining lease 85 years 6 months',
    at: '55 HAVELOCK RD 161055',
    want: { storey: 'storeys 11 to 15', type: '3-room Model A', sqm: 69, asking: 788000 }
  },
  {
    name: '03 EdgeProp, Serangoon',
    url: 'https://www.edgeprop.sg/listing/hdb/4ng-new-generation/225-serangoon-avenue-4/m_9000001',
    text: '225 SERANGOON AVENUE 4\n4-Room New Generation · 94 sqm (1,012 sqft)\nStorey 06\nS$ 599,000\n99 Yrs From 01/03/1985',
    at: '225 SERANGOON AVE 4 550225',
    want: { storey: '#06', type: '4-room New Generation', sqm: 94, asking: 599000 }
  },
  {
    name: '04 HDB Flat Portal, Ghim Moh',
    url: 'https://homes.hdb.gov.sg/home/resale/24567802',
    text: 'High Floor with Mountain View\n19 GHIM MOH RD\n3-Room\n65 sqm\n11 to 15\n$448,000',
    at: '19 GHIM MOH RD 270019',
    want: { storey: 'storeys 11 to 15', type: '3-room', sqm: 65, asking: 448000 }
  },
  {
    name: '05 EdgeProp, Sembawang',
    url: 'https://www.edgeprop.sg/listing/hdb/5i/326-sembawang-crescent/m_9000002',
    text: '326 SEMBAWANG CRESCENT\n5I · 120 sqm\nMid Floor\nS$ 680,000\n4 bedrooms · 3 bathrooms',
    at: '326 SEMBAWANG CRES 750326',
    want: { storey: 'mid floor', type: '5-room Improved', sqm: 120, asking: 680000 }
  },
  {
    name: '06 EdgeProp, Kim Keat',
    url: 'https://www.edgeprop.sg/listing/hdb/em-exec-maisonette/254-kim-keat-avenue/m_9000003',
    text: '254 KIM KEAT AVENUE\nEM (Exec Maisonette) · 146 sqm\nHigh Floor\nS$ 1,135,000',
    at: '254 KIM KEAT AVE 310254',
    want: { storey: 'high floor', type: 'Executive maisonette', sqm: 146, asking: 1135000 }
  },
  {
    name: '07 HDB Flat Portal, Dawson',
    url: 'https://homes.hdb.gov.sg/home/resale/24567803',
    text: 'Rare High Floor Corner unit\n87 DAWSON RD\n4-Room\n87 sqm\nFloor level: More than 30\n$1,188,888',
    at: '87 DAWSON RD 141087',
    want: { storey: 'above storey 30', type: '4-room', sqm: 87, asking: 1188888 }
  },
  {
    name: '08 HDB Flat Portal, Punggol',
    url: 'https://homes.hdb.gov.sg/home/resale/24567804',
    text: 'High floor and nice layout\n422B NORTHSHORE DR\n4-Room\n93 sqm\n6 to 10\n$820,000',
    at: '422B NORTHSHORE DR 822422',
    want: { storey: 'storeys 6 to 10', type: '4-room', sqm: 93, asking: 820000 }
  },
  {
    name: '09 EdgeProp, Ang Mo Kio',
    url: 'https://www.edgeprop.sg/listing/hdb/jumbo/418-ang-mo-kio-avenue-10/m_9000004',
    text: '418 ANG MO KIO AVENUE 10\nJumbo · 176 sqm\nStorey 10\nS$ 1,299,000\nNorth-South facing, ~$200k renovation in 2019',
    at: '418 ANG MO KIO AVE 10 560418',
    want: { storey: '#10', type: 'Jumbo (two flats joined)', sqm: 176, asking: 1299000 }
  }
];

describe('the nine listings', () => {
  it.each(NINE)('$name: the text gives the block and every fact', ({ text, at, want }) => {
    const l = readListing(text);
    expect(facts(l)).toEqual(want);
    expect(where(text)).toBe(at);
  });

  it.each(NINE)('$name: the text and the link together read the same', ({ url, text, at, want }) => {
    const l = readListing(`${text}\n${url}`);
    expect(facts(l)).toEqual(want);
    expect(where(`${text}\n${url}`)).toBe(at);
  });

  it('reads the address from the links that carry one, and says which do not', () => {
    const byLink = Object.fromEntries(NINE.map((n) => [n.name.slice(0, 2), { at: where(n.url), link: readListing(n.url).link }]));
    // EdgeProp puts block and street in the path, and the flat type before them.
    expect(byLink['03'].at).toBe('225 SERANGOON AVE 4 550225');
    expect(byLink['05'].at).toBe('326 SEMBAWANG CRES 750326');
    expect(byLink['06'].at).toBe('254 KIM KEAT AVE 310254');
    expect(byLink['09'].at).toBe('418 ANG MO KIO AVE 10 560418');
    expect(facts(readListing(NINE[2].url)).type).toBe('4-room New Generation');
    expect(facts(readListing(NINE[4].url)).type).toBe('5-room Improved');
    expect(facts(readListing(NINE[5].url)).type).toBe('Executive maisonette');
    expect(facts(readListing(NINE[8].url)).type).toBe('Jumbo (two flats joined)');
    // Ohmyhome names the street and not the block: the person picks the block.
    expect(byLink['01'].at).toBe('PASIR RIS ST 51 (street)');
    expect(byLink['01'].link).toMatchObject({ portal: 'ohmyhome', site: 'Ohmyhome', addressed: true });
    // The HDB Flat Portal's links are a number: nothing to read, and the interface asks for the block and street.
    for (const n of ['02', '04', '07', '08']) {
      expect(byLink[n].at).toBe('none');
      expect(byLink[n].link).toMatchObject({ portal: 'hdb', site: 'the HDB Flat Portal', addressed: false });
    }
  });

  it('reads each headline for what it says, and nothing it does not', () => {
    expect(facts(readListing('3 Bed HDB for Sale in Pasir Ris Street 51 - 93sqm'))).toEqual({ storey: null, type: null, sqm: 93, asking: null });
    expect(where('3 Bed HDB for Sale in Pasir Ris Street 51 - 93sqm')).toBe('PASIR RIS ST 51 (street)');
    expect(facts(readListing('Rare High Floor 3A HDB @ Havelock with Greenery View'))).toEqual({ storey: 'high floor', type: '3-room Model A', sqm: null, asking: null });
    // "@ Havelock" is a hint, not an address: no street is guessed from part of a name.
    expect(where('Rare High Floor 3A HDB @ Havelock with Greenery View')).toBe('none');
    expect(facts(readListing('High Floor with Mountain View'))).toEqual({ storey: 'high floor', type: null, sqm: null, asking: null });
    expect(where('High Floor with Mountain View')).toBe('none');
  });
});

/*
 * The test set itself, where it is on this machine (it is kept outside the
 * repository: the portals' pages are copyright). Run with
 * BLK_LISTINGS=/path/to/listings/index.json npx vitest run src/lib/arrive
 */
const LISTINGS = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.BLK_LISTINGS;
type Fs = { existsSync(path: string): boolean; readFileSync(path: string, encoding: string): string };
const FS = 'node:fs';
const fs: Fs | null = LISTINGS ? await import(/* @vite-ignore */ FS) : null;
describe.runIf(!!LISTINGS && !!fs?.existsSync(LISTINGS))('the test set’s own record of the nine', () => {
  type Row = { dir: string; source_url: string; headline: string; block: string; street: string; flat_type: string; floor_area_sqm: number; floor_level_as_stated: string; asking_price_sgd: number; official: { onemap: { postal: string } } };
  const rows = (LISTINGS && fs ? JSON.parse(fs.readFileSync(LISTINGS, 'utf8')) : []) as Row[];

  it('has nine', () => expect(rows.length).toBe(9));

  it.each(rows.map((r) => [r.dir, r] as const))('%s: block, street, type, area, storey and price read back', (_, r) => {
    const text = [r.headline, `${r.block} ${r.street}`, r.flat_type, `${r.floor_area_sqm} sqm`, `S$${r.asking_price_sgd.toLocaleString('en-SG')}`].join('\n');
    const l = readListing(text);
    expect(where(text)).toMatch(new RegExp(` ${r.official.onemap.postal}$`));
    expect(l.areaSqm).toBe(r.floor_area_sqm);
    expect(l.asking).toBe(r.asking_price_sgd);
    expect(l.flatType).toBe(r.flat_type === 'Jumbo' ? 'EXECUTIVE' : /exec/i.test(r.flat_type) ? 'EXECUTIVE' : `${/\d/.exec(r.flat_type)![0]} ROOM`);
    // The storey as the portal states it, typed into the facts.
    expect(readStorey(r.floor_level_as_stated.replace(/\(.*\)/, '')), r.floor_level_as_stated).not.toBeNull();
  });
});

describe('messy listings as people forward them', () => {
  it('reads an agent’s WhatsApp blast, and none of the agent', () => {
    const text = `🏠 *FOR SALE* 🏠
📍 Blk 525B Pasir Ris St 51 (Costa Ris)
✨ 4 Room Model A | 93 sqm | 1,001 sqft
🏢 High Floor (11-15)
💰 Asking $828K (nego) · COV $20k
✅ Corner unit, renovated ~$60k in 2020
🚇 5 mins walk to Pasir Ris MRT
📞 Call/WhatsApp Jane 9123 4567 · CEA R012345A`;
    const l = readListing(text);
    expect(facts(l)).toEqual({ storey: 'storeys 11 to 15', type: '4-room Model A', sqm: 93, asking: 828000 });
    expect(where(text)).toBe('525B PASIR RIS ST 51 512525');
    // The agent's numbers are taken out, so none is read as a block number or a postal code.
    expect(l.pieces.join(' ')).not.toMatch(/9123|4567|R012345A/);
  });

  it('reads a portal’s share text with its link', () => {
    const text = 'Check out this HDB for sale at 418 Ang Mo Kio Avenue 10 on PropertyGuru! S$1.299M https://www.propertyguru.com.sg/listing/hdb-for-sale-418-ang-mo-kio-avenue-10-24567890';
    const l = readListing(text);
    expect(l.link).toMatchObject({ portal: 'propertyguru', site: 'PropertyGuru', addressed: true });
    expect(l.asking).toBe(1299000);
    expect(where(text)).toBe('418 ANG MO KIO AVE 10 560418');
  });

  it.each([
    ['https://www.99.co/singapore/sale/property/422b-northshore-drive-hdb-Bq3LmN7xYz', '422B NORTHSHORE DR 822422'],
    ['https://www.srx.com.sg/listings/105234567/for-sale-254-kim-keat-avenue', '254 KIM KEAT AVE 310254'],
    ['www.propertyguru.com.sg/listing/hdb-for-sale-blk-87-dawson-road-25003456', '87 DAWSON RD 141087'],
    ['edgeprop.sg/listing/hdb/3a-model-a/55-havelock-road/m_2299999', '55 HAVELOCK RD 161055']
  ])('reads the block in the link %s', (url, at) => {
    expect(where(url)).toBe(at);
    expect(readListing(url).link?.addressed).toBe(true);
  });

  it.each([
    ['Blk 418 AMK Ave 10, #10-123', '418 ANG MO KIO AVE 10 560418', '#10'],
    ['blk418 ang mo kio ave10 #10-123', '418 ANG MO KIO AVE 10 560418', '#10'],
    ['BLOCK 525B PASIR RIS STREET 51 SINGAPORE 512525', '525B PASIR RIS ST 51 512525', null],
    ['525b pasir ris st 51', '525B PASIR RIS ST 51 512525', null],
    ['Pasir Ris St 51 Blk 525B, 12th floor', '525B PASIR RIS ST 51 512525', '#12'],
    ['19 Ghim Moh Road #11-123', '19 GHIM MOH RD 270019', '#11'],
    ['S(141087)', '87 DAWSON RD 141087', null],
    ['87 Dawson Rd, level 38', '87 DAWSON RD 141087', '#38'],
    ['Blk 326 Sembawang Cresent (mid floor)', '326 SEMBAWANG CRES 750326', 'mid floor']
  ])('reads %j as the block %s', (text, at, storey) => {
    const l = readListing(text);
    expect(where(text)).toBe(at);
    expect(l.storey ? storeyWords(l.storey) : null).toBe(storey);
  });

  it('takes a postal code over an address that disagrees, since it names one block on its own', () => {
    expect(where('Blk 525B Pasir Ris St 51, Singapore 141087')).toBe('87 DAWSON RD 141087');
  });

  it('finds no block in text that names none', () => {
    for (const text of ['Lovely 4-room, high floor, $650k, near MRT', 'Executive Condominium at Punggol, 1,200 sqft', '9123 4567', '']) {
      expect(where(text), text).toBe('none');
    }
  });
});

describe('the asking price', () => {
  it.each([
    ['S$828,000', 828000],
    ['$828,000 (nego)', 828000],
    ['SGD 828,000', 828000],
    ['SGD828k', 828000],
    ['828k nego', 828000],
    ['$828K', 828000],
    ['$1.188M', 1188000],
    ['1.2 mil', 1200000],
    ['$1,188,888', 1188888],
    ['Asking: 828,000', 828000],
    ['Price 650000', 650000],
    ['Asking price: $828,000', 828000]
  ])('reads %j as %d', (text, value) => {
    expect(readPrice(text)).toBe(value);
  });

  it.each([
    ['$750 psf'],
    ['COV $20k'],
    ['~$200k renovation'],
    ['renovated at $60,000'],
    ['valuation $800k'],
    ['$2,300/month'],
    ['93 sqm'],
    ['1,001 sqft'],
    ['300m to MRT'],
    ['$45'],
    ['$5,000,000']
  ])('finds no asking price in %j', (text) => {
    expect(readPrice(text)).toBeNull();
  });

  it('prefers the sum said to be the asking price', () => {
    expect(readPrice('Valued at $790k by HDB. Asking $828k.')).toBe(828000);
    expect(readPrice('Spent $100k on reno, selling at $680,000')).toBe(680000);
  });
});

describe('the floor area', () => {
  it.each([
    ['93sqm', 93],
    ['93 sq m', 93],
    ['93 m²', 93],
    ['93㎡', 93],
    ['93 square metres', 93],
    ['Floor area: 92.5 sqm', 92.5],
    ['1,001 sqft', 93],
    ['1001 sq ft', 93],
    ['1894 sqft', 176]
  ])('reads %j as %d m²', (text, sqm) => {
    expect(Math.round(readListing(text).areaSqm! * 2) / 2).toBe(sqm);
  });

  it('gives m² over sq ft when a listing gives both, and says when it converted', () => {
    expect(readListing('94 sqm (1,012 sqft)')).toMatchObject({ areaSqm: 94, sqft: null });
    expect(readListing('1,012 sqft')).toMatchObject({ areaSqm: 94, sqft: 1012 });
  });

  it.each(['$750 psf', '5 sqm storeroom', '9,999 sqft'])('finds no floor area in %j', (text) => {
    expect(readListing(text).areaSqm).toBeNull();
  });
});

describe('the storey', () => {
  it.each([
    ['#12-345', '#12'],
    ['# 05-12', '#05'],
    ['unit 12-345', '#12'],
    ['storey 06', '#06'],
    ['Level 12', '#12'],
    ['12th floor', '#12'],
    ['11 to 15', 'storeys 11 to 15'],
    ['06 TO 10', 'storeys 6 to 10'],
    ['Floor level: 11 - 15', 'storeys 11 to 15'],
    ['11th to 15th floor', 'storeys 11 to 15'],
    ['Storeys 01 to 05', 'storeys 1 to 5'],
    ['More than 30 storeys', 'above storey 30'],
    ['Floor level\nMore than 30', 'above storey 30'],
    ['30 and above floor', 'above storey 30'],
    ['High floor', 'high floor'],
    ['very high-floor unit', 'high floor'],
    ['mid floor', 'mid floor'],
    ['Low Floor', 'low floor'],
    ['top floor', 'top floor'],
    ['High Floor (11-15)', 'storeys 11 to 15'],
    ['High floor, #14-22', '#14']
  ])('reads %j as %s', (text, words) => {
    const s = readListing(text).storey;
    expect(s && storeyWords(s)).toBe(words);
  });

  it.each(['5 to 10 mins walk', 'high floor 4-room', '3 bedroom', 'more than 30 years', 'TOP 2014', '2-storey maisonette', 'Floor area 93 sqm', '9am to 5pm'])(
    'reads no storey from %j unless it is there',
    (text) => {
      const s = readListing(text).storey;
      expect(s?.kind === 'band' ? 'band' : (s ?? null)).toBe(text.startsWith('high') ? 'band' : null);
    }
  );

  it('reads a bare "N to M" only when it is a range HDB publishes', () => {
    expect(readListing('Blk 225 Serangoon Ave 4. 4-room New Gen. Viewing Sat 2 to 4. Call 9123 4567').storey).toBeNull();
    expect(readListing('Blk 225 Serangoon Ave 4, 4-room. Near 3 to 4 schools. $599k').storey).toBeNull();
    expect(readListing('Blk 225 Serangoon Ave 4, 4-room. 16 to 18. $599k').storey).toEqual({ kind: 'range', from: 16, to: 18 });
    expect(readListing('Blk 225 Serangoon Ave 4, 4-room. 06 to 10. $599k').storey).toEqual({ kind: 'range', from: 6, to: 10 });
    // Beside a storey word, any range is the storey, a full stop after it included; a decimal is not a storey.
    expect(readListing('Blk 225 Serangoon Ave 4, 4-room. Floor 2 to 4.').storey).toEqual({ kind: 'range', from: 2, to: 4 });
    expect(readListing('Blk 225 Serangoon Ave 4. Floor 12.').storey).toEqual({ kind: 'exact', storey: 12 });
    expect(readListing('Blk 225 Serangoon Ave 4. Storey 12, 4-room').storey).toEqual({ kind: 'exact', storey: 12 });
    expect(readListing('Floor 4.5 m ceiling').storey).toBeNull();
  });

  it('reads a long run of white space at once, however it is pasted', () => {
    const t0 = performance.now();
    expect(readStorey(`FLOOR${' '.repeat(4000)}X`)).toBeNull();
    readListing(`Blk 225 Serangoon Ave 4\n4-room New Generation, 94 sqm\nAsking $599,000\nFloor level${'\n'.repeat(4000)}-`);
    readListing(`Floor ${' \t'.repeat(2000)}: ${' '.repeat(2000)}# 12`);
    expect(performance.now() - t0).toBeLessThan(50);
    expect(readStorey(`Floor ${' '.repeat(50)}: ${' '.repeat(50)}# 12`)).toEqual({ kind: 'exact', storey: 12 });
  });

  it('reads a storey typed into the facts', () => {
    expect(readStorey('12')).toEqual({ kind: 'exact', storey: 12 });
    expect(readStorey('11 to 15')).toEqual({ kind: 'range', from: 11, to: 15 });
    expect(readStorey('11-15')).toEqual({ kind: 'range', from: 11, to: 15 });
    expect(readStorey('more than 30')).toEqual({ kind: 'above', from: 30 });
    expect(readStorey('high')).toEqual({ kind: 'band', band: 'high' });
    expect(readStorey('#08-123')).toEqual({ kind: 'exact', storey: 8 });
    expect(readStorey('99')).toBeNull();
    expect(readStorey('15 to 11')).toBeNull();
  });

  it('starts a block at the storey given, the middle of a range, or the middle of a band', () => {
    expect(storeyFor({ kind: 'exact', storey: 12 }, 30)).toBe(12);
    expect(storeyFor({ kind: 'exact', storey: 40 }, 30)).toBe(30);
    expect(storeyFor({ kind: 'exact', storey: 1 }, 30)).toBe(2);
    expect(storeyFor({ kind: 'range', from: 11, to: 15 }, 13)).toBe(13);
    expect(storeyFor({ kind: 'range', from: 11, to: 15 }, 30)).toBe(13);
    expect(storeyFor({ kind: 'above', from: 30 }, 47)).toBe(39);
    expect(storeyFor({ kind: 'above', from: 30 }, 25)).toBe(25);
    expect(storeyFor({ kind: 'band', band: 'top' }, 13)).toBe(13);
    // Storeys 2 to 13: a third is four storeys; high is 10 to 13, mid 6 to 9, low 2 to 5.
    expect(storeyFor({ kind: 'band', band: 'high' }, 13)).toBe(12);
    expect(storeyFor({ kind: 'band', band: 'mid' }, 13)).toBe(8);
    expect(storeyFor({ kind: 'band', band: 'low' }, 13)).toBe(4);
  });
});

describe('the flat type', () => {
  it.each([
    ['4-room', '4-room'],
    ['4 Room Model A', '4-room Model A'],
    ['4rm', '4-room'],
    ['four-room flat', '4-room'],
    ['HDB 3-Room (Model A)', '3-room Model A'],
    ['3A HDB', '3-room Model A'],
    ['4NG for sale', '4-room New Generation'],
    ['5I, corner', '5-room Improved'],
    ['4S HDB', '4-room Simplified'],
    ['4-room, Premium Apartment', '4-room Premium Apartment'],
    ['5-room DBSS', '5-room DBSS'],
    ['Executive Maisonette', 'Executive maisonette'],
    ['Exec Apt', 'Executive apartment'],
    ['EA', 'Executive apartment'],
    ['EM', 'Executive maisonette'],
    ['Jumbo flat', 'Jumbo (two flats joined)'],
    ['3Gen flat', 'Multi-generation'],
    ['Multi-Generation', 'Multi-generation']
  ])('reads %j as %s', (text, label) => {
    const l = readListing(text);
    expect(l.flatType && typeLabel(l.flatType, l.model, l.typeSaid)).toBe(label);
  });

  it.each(['3 bedroom', '3 bed 2 bath', '3BR', 'Blk 4A Eunos Cres', '#04-123A', 'Executive Condominium', '4 storeys'])('reads no flat type from %j', (text) => {
    expect(readListing(text).flatType).toBeNull();
  });

  it('gives the resale data’s words for the arrival', () => {
    expect(readListing('4-room')).toMatchObject({ flatType: '4 ROOM', model: null });
    expect(readListing('EM')).toMatchObject({ flatType: 'EXECUTIVE', model: 'Maisonette' });
    expect(readListing('Jumbo')).toMatchObject({ flatType: 'EXECUTIVE', model: 'Adjoined flat', typeSaid: 'Jumbo' });
  });
});

describe('the facts as the person corrects them', () => {
  it('reads a flat typed into the facts', () => {
    expect(readFlat('4-room Model A, 93 sqm')).toEqual({ flatType: '4 ROOM', model: 'Model A', typeSaid: null, areaSqm: 93, sqft: null });
    expect(readFlat('5I 120')).toMatchObject({ flatType: '5 ROOM', model: 'Improved', areaSqm: 120 });
    expect(readFlat('EM')).toMatchObject({ flatType: 'EXECUTIVE', model: 'Maisonette', areaSqm: null });
    expect(readFlat('93')).toMatchObject({ flatType: null, areaSqm: 93 });
    expect(readFlat('nice')).toBeNull();
  });

  it('says the flat and the price as a listing would', () => {
    expect(flatWords({ flatType: '4 ROOM', model: 'Model A', typeSaid: null, areaSqm: 93, sqft: null })).toBe('4-room Model A · 93 m²');
    expect(flatWords({ flatType: null, model: null, typeSaid: null, areaSqm: 94, sqft: 1012 })).toBe('1,012 sq ft (94 m²)');
    expect(flatWords({ flatType: null, model: null, typeSaid: null, areaSqm: null, sqft: null })).toBeNull();
    expect(askingWords(828000)).toBe('S$828,000');
    expect(askingWords(1188888)).toBe('S$1,188,888');
  });
});

describe('what counts as a listing', () => {
  it('is an address alone when nothing else is given', () => {
    expect(isListing(readListing('440A Clementi Ave 3'))).toBe(false);
    expect(isListing(readListing('121440'))).toBe(false);
  });

  it('is a listing with a link or any fact', () => {
    expect(isListing(readListing('https://homes.hdb.gov.sg/home/resale/24567801'))).toBe(true);
    expect(isListing(readListing('440A Clementi Ave 3 #25-123'))).toBe(true);
    expect(isListing(readListing('440A Clementi Ave 3, 4-room, $900k'))).toBe(true);
  });

  it('never throws, whatever is pasted', () => {
    for (const text of ['', ' ', '\u0000\u0001', '🏠'.repeat(500), 'x'.repeat(10000), 'http://', 'https://%', '$$$', '#-#-#', 'S$', '((((']) {
      expect(() => placeListing(readListing(text), BOOK)).not.toThrow();
    }
  });
});
