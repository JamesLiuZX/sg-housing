import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cacheClear } from './cache';
import { configureCea, lookupAgent } from './cea';
import { blockFacts, blockHeights, blockResales, configureDataGov, townPrices, townRent } from './datagov';
import { datastore, mockFetch } from './fetch.fixture';
import { DATASETS, DATASTORE, ENDPOINTS, pollDownloadUrl, routeDataset, routeGateway, routeUpstream, type Routed } from './gateway';

const BASE = 'https://data.gov.sg/api/action/datastore_search';
const PROPERTY = 'd_17f5382f26140b1fdae0ba2ef6239d2f';
const RESALE = 'd_8b84c4ee58e3cfc0ece0d773c8ca6abc';
const CEA = 'd_07c63be0f37e6e59c07a4ddc2fd87fcb';
const RENT = 'd_23000a00c52996c55106084ed0339566';

const gw = (query: string) => routeGateway(new URLSearchParams(query));
const refused = (query: string) => expect(gw(query)).toHaveProperty('refused');
const store = (params: Record<string, string>) => `${BASE}?${new URLSearchParams(params)}`;

/** The pairs of a query, values that are JSON read as JSON, so two spellings of one question compare equal. */
function meaning(url: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of new URL(url).searchParams) {
    try {
      out[k] = /^[[{]/.test(v) ? JSON.parse(v) : v;
    } catch {
      out[k] = v;
    }
  }
  return out;
}

describe('the gateway table', () => {
  it('names a check for every parameter an endpoint requires', () => {
    for (const e of Object.values(ENDPOINTS)) for (const name of e.required ?? []) expect(e.params[name]).toBeTypeOf('function');
  });

  it('keeps records for hours, real-time readings for a minute, and the agents register never', () => {
    expect(DATASTORE[PROPERTY].cdn).toBeGreaterThanOrEqual(3600);
    expect(DATASTORE[RESALE].cdn).toBeGreaterThanOrEqual(3600);
    expect(DATASTORE[RENT].cdn).toBeGreaterThanOrEqual(3600);
    expect(DATASTORE[CEA]).toMatchObject({ cdn: 0, browser: 0 });
    for (const ep of ['carpark-availability', 'two-hr-forecast', 'psi']) {
      expect(ENDPOINTS[ep].cdn).toBeGreaterThan(0);
      expect(ENDPOINTS[ep].cdn).toBeLessThanOrEqual(60);
      expect(ENDPOINTS[ep].browser).toBe(0);
    }
    for (const d of Object.values(DATASETS)) expect(d.cdn).toBeGreaterThan(0);
  });
});

describe('every request the data layer makes goes through the gateway unchanged in meaning', () => {
  beforeEach(() => {
    cacheClear();
    configureDataGov({ ratePer10s: 100 });
    configureCea({ ratePer10s: 100 });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    configureDataGov({});
    configureCea({});
  });

  it('block facts, resales, neighbours heights and agent checks', async () => {
    // Nothing matches, so each lookup also makes its second, looser search.
    const calls = mockFetch(() => datastore([]));
    await blockFacts('440A', 'Clementi Ave 3');
    await blockResales('19', 'Ghim Moh Rd');
    await blockHeights([
      { postal: '121440', blk: '440A', street: 'CLEMENTI AVE 3' },
      { postal: '121441', blk: '440B', street: 'Clementi Avenue 3' }
    ]);
    await lookupAgent('R012345A');
    await lookupAgent("Tan Ah Kow O'Neil");
    // The town's prices and rents (sg-money): a town, a flat type and lists of months or quarters.
    await townPrices('KALLANG/WHAMPOA', '3 ROOM', ['2025-12', '2026-01', '2026-11']);
    await townRent('QUEENSTOWN', '3 ROOM', ['2026-Q2', '2026-Q3']);
    expect(calls.length).toBeGreaterThanOrEqual(9);
    for (const { url } of calls) {
      const r = routeUpstream(url.href);
      expect(r, url.href).not.toBeNull();
      // The gateway reads its own query back as the same request: what the browser sends is what the function asks.
      expect(gw(r!.query)).toEqual(r);
      // And it asks the service the same question the browser would have.
      expect(meaning(r!.upstream)).toEqual(meaning(url.href));
      expect(r!.upstream.startsWith(`${BASE}?`)).toBe(true);
    }
  });
});

describe('routeUpstream (the browser)', () => {
  it('spells one question one way, whatever order and spacing it came in', () => {
    const a = routeUpstream(store({ resource_id: PROPERTY, filters: '{"blk_no":"440A","street":"CLEMENTI AVE 3"}', limit: '5' }));
    const b = routeUpstream(store({ limit: '05', filters: '{"street": "CLEMENTI AVE 3", "blk_no": "440A"}', resource_id: PROPERTY }));
    expect(a).not.toBeNull();
    expect(b).toEqual(a);
    expect(a!.query).toBe(`ep=datastore&filters=${encodeURIComponent('{"blk_no":"440A","street":"CLEMENTI AVE 3"}')}&limit=5&resource_id=${PROPERTY}`);
  });

  it('keeps each answer as long as its resource allows', () => {
    expect(routeUpstream(store({ resource_id: PROPERTY }))).toMatchObject({ cdn: DATASTORE[PROPERTY].cdn, browser: DATASTORE[PROPERTY].browser });
    expect(routeUpstream(store({ resource_id: CEA, q: '{"salesperson_name":"tan"}' }))).toMatchObject({ cdn: 0, browser: 0 });
  });

  it('routes the real-time readings, with or without a moment', () => {
    expect(routeUpstream('https://api.data.gov.sg/v1/transport/carpark-availability')).toMatchObject({ ep: 'carpark-availability', query: 'ep=carpark-availability', cdn: 60 });
    expect(routeUpstream('https://api-open.data.gov.sg/v2/real-time/api/two-hr-forecast?date=2026-11-28T15:40:00')).toMatchObject({
      ep: 'two-hr-forecast',
      upstream: 'https://api-open.data.gov.sg/v2/real-time/api/two-hr-forecast?date=2026-11-28T15%3A40%3A00'
    });
    expect(routeUpstream('https://api-open.data.gov.sg/v2/real-time/api/psi')).toMatchObject({ ep: 'psi' });
  });

  it('leaves everything else to go direct', () => {
    for (const url of [
      'not a url',
      'http://data.gov.sg/api/action/datastore_search?resource_id=' + PROPERTY,
      'https://user:pw@data.gov.sg/api/action/datastore_search?resource_id=' + PROPERTY,
      'https://data.gov.sg:8443/api/action/datastore_search?resource_id=' + PROPERTY,
      'https://data.gov.sg/api/action/datastore_search?resource_id=' + PROPERTY + '#x',
      'https://data.gov.sg/api/action/datastore_search/?resource_id=' + PROPERTY,
      'https://data.gov.sg/api/action/package_show?id=' + PROPERTY,
      'https://data.gov.sg.evil.test/api/action/datastore_search?resource_id=' + PROPERTY,
      'https://www.onemap.gov.sg/api/common/elastic/search?searchVal=121440',
      // A resource Blk does not read, and a parameter Blk does not send.
      store({ resource_id: 'd_0000000000000000000000000000000a' }),
      store({ resource_id: PROPERTY, callback: 'x' }),
      `${BASE}?resource_id=${PROPERTY}&resource_id=${RESALE}`
    ]) {
      expect(routeUpstream(url), url).toBeNull();
    }
  });
});

describe('routeGateway (the function)', () => {
  it('takes exactly the table', () => {
    expect(gw(`ep=datastore&resource_id=${PROPERTY}&limit=1`)).toMatchObject({ ep: 'datastore', upstream: `${BASE}?limit=1&resource_id=${PROPERTY}` });
    expect(gw('ep=psi')).toMatchObject({ upstream: 'https://api-open.data.gov.sg/v2/real-time/api/psi' });
    const dengue = Object.keys(DATASETS)[0];
    expect(gw(`ep=dataset&id=${dengue}`)).toEqual(routeDataset(dengue));
    expect(routeDataset(dengue)).toMatchObject({ upstream: pollDownloadUrl(dengue) });
    expect(pollDownloadUrl(dengue)).toBe(`https://api-open.data.gov.sg/v1/public/api/datasets/${dengue}/poll-download`);
  });

  it('refuses anything not in it', () => {
    refused('');
    refused('ep=datastore&ep=psi');
    refused('ep=proxy&url=https://example.com');
    refused('ep=__proto__');
    refused('ep=constructor');
    refused('ep=datastore');
    refused(`ep=datastore&resource_id=d_0000000000000000000000000000000a`);
    refused(`ep=datastore&resource_id=${PROPERTY}&url=https://example.com`);
    refused(`ep=datastore&resource_id=${PROPERTY}&limit=1&limit=2`);
    refused('ep=psi&date=yesterday');
    refused('ep=psi&date=2026-11-28T15:40:00Z');
    refused('ep=dataset');
    refused('ep=dataset&id=d_0000000000000000000000000000000a');
    refused(`ep=dataset&id=${Object.keys(DATASETS)[0]}&url=x`);
    refused('ep=dataset&id=toString');
  });

  it('checks every number', () => {
    for (const bad of ['', '-1', '1e3', '0x10', '1.5', ' 1', '10001', '9999999999']) refused(`ep=datastore&resource_id=${PROPERTY}&limit=${encodeURIComponent(bad)}`);
    expect(gw(`ep=datastore&resource_id=${PROPERTY}&limit=0010`)).toMatchObject({ query: `ep=datastore&limit=10&resource_id=${PROPERTY}` });
  });

  it('checks every filter: plain column names, plain values, nothing nested, nothing long', () => {
    const f = (filters: unknown) => `ep=datastore&resource_id=${PROPERTY}&filters=${encodeURIComponent(typeof filters === 'string' ? filters : JSON.stringify(filters))}`;
    expect(gw(f({ blk_no: ['440A', '440B'], street: ["ST. GEORGE'S RD", "C'WEALTH CRES"] }))).not.toHaveProperty('refused');
    refused(f('not json'));
    refused(f([1, 2]));
    refused(f({}));
    refused(f({ 'blk_no;drop': '1' }));
    refused(f({ BLK_NO: '1' }));
    refused(f({ blk_no: { $gt: '' } }));
    refused(f({ blk_no: [['1']] }));
    refused(f({ blk_no: [] }));
    refused(f({ blk_no: '<script>alert(1)</script>' }));
    refused(f({ blk_no: 'a"b' }));
    refused(f({ blk_no: 'x'.repeat(121) }));
    refused(f({ blk_no: Array.from({ length: 201 }, (_, i) => String(i)) }));
    refused(f({ blk_no: true }));
    refused(f({ blk_no: null }));
  });

  it('checks the column lists and the sort', () => {
    const q = (k: string, v: string) => `ep=datastore&resource_id=${RESALE}&${k}=${encodeURIComponent(v)}`;
    expect(gw(q('fields', 'month,town,flat_type'))).not.toHaveProperty('refused');
    expect(gw(q('sort', 'month desc'))).not.toHaveProperty('refused');
    refused(q('fields', 'month;town'));
    refused(q('fields', 'month, town'));
    refused(q('sort', 'month desc; drop table'));
    refused(q('sort', 'random()'));
  });
});

describe('a routed request', () => {
  it('says how long it may be kept', () => {
    const r = routeUpstream(store({ resource_id: RESALE, filters: '{"block":"19"}' })) as Routed;
    expect(r).toMatchObject({ cdn: DATASTORE[RESALE].cdn, browser: DATASTORE[RESALE].browser });
  });
});
