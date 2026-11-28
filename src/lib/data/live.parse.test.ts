import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from './fetch.fixture';
import { configureSite } from './http';
import {
  CARPARK_FEED,
  clearLive,
  dengueAt,
  DENGUE_REACH,
  forecastAt,
  loadDengue,
  loadForecast,
  loadLots,
  lotsNow,
  parseClusters,
  parseForecast,
  parseLots,
  READING_FRESH_MS,
  sgClock,
  sgDay,
  sgNow,
  sgTime,
  weatherWords
} from './live';
import { CARPARK_ANSWER, DENGUE_ANSWER, FORECAST_ANSWER } from './live.fixture';
import { localFrame } from './shard';

afterEach(() => {
  vi.unstubAllGlobals();
  clearLive();
  configureSite({ api: null });
});

const SGT = (t: string) => Date.parse(`${t}+08:00`);
const SITE = 'https://site.test/api';

describe('Singapore time', () => {
  it('reads a time with no zone as Singapore’s, and one with a zone as it says', () => {
    expect(sgTime('2026-11-28T23:11:38')).toBe(Date.UTC(2026, 10, 28, 15, 11, 38));
    expect(sgTime('2026-11-28T23:12:36+08:00')).toBe(Date.UTC(2026, 10, 28, 15, 12, 36));
    expect(sgTime('2026-11-28T15:12:36Z')).toBe(Date.UTC(2026, 10, 28, 15, 12, 36));
    expect(sgTime('soon')).toBeNaN();
  });

  it('shows a moment as Singapore’s clocks do, whatever the device’s zone', () => {
    expect(sgClock(SGT('2026-11-28T23:11:38'))).toBe('11:11 pm');
    expect(sgClock(SGT('2026-11-29T00:05:00'))).toBe('12:05 am');
    expect(sgClock(SGT('2026-11-28T12:00:00'))).toBe('12:00 pm');
    expect(sgDay(SGT('2026-11-25T14:15:07'))).toBe('25 Nov 2026');
    // 15:13 UTC on 28 November is 11:13 pm there; 16:30 UTC on 31 December is already January.
    expect(sgNow(Date.UTC(2026, 10, 28, 15, 13))).toEqual({ minutes: 23 * 60 + 13, month: 10 });
    expect(sgNow(Date.UTC(2026, 11, 31, 16, 30))).toEqual({ minutes: 30, month: 0 });
  });
});

describe('free lots in HDB’s car parks', () => {
  const feed = parseLots(CARPARK_ANSWER)!;

  it('are read from the feed as data.gov.sg gives it, car park by car park', () => {
    expect(feed.at).toBe(SGT('2026-11-28T23:12:36'));
    expect(feed.readings.size).toBe(6);
    expect(feed.readings.get('GM3')).toEqual({ code: 'GM3', cars: { total: 56, free: 34 }, motorcycles: null, heavy: null, at: SGT('2026-11-28T23:11:29') });
    expect(feed.readings.get('C17')).toMatchObject({ cars: { total: 46, free: 0 }, motorcycles: { total: 20, free: 20 }, heavy: { total: 1, free: 0 } });
  });

  it('are said as now only while the car park’s own report is under fifteen minutes old', () => {
    expect(lotsNow(feed, 'GM3', feed.at)).toEqual({ state: 'fresh', lots: { total: 56, free: 34 }, at: SGT('2026-11-28T23:11:29') });
    const at = SGT('2026-11-28T23:11:29');
    expect(lotsNow(feed, 'GM3', at + READING_FRESH_MS).state).toBe('fresh');
    expect(lotsNow(feed, 'GM3', at + READING_FRESH_MS + 1000)).toEqual({ state: 'stale', at });
    // WGL last reported on 1 November 2025, a year before the feed was read.
    expect(lotsNow(feed, 'WGL', feed.at)).toEqual({ state: 'stale', at: SGT('2025-11-01T13:45:00') });
    expect(lotsNow(feed, 'NOPE', feed.at)).toEqual({ state: 'none' });
    expect(lotsNow(null, 'GM3', feed.at)).toEqual({ state: 'none' });
  });

  it('leave out what is not a count, and never more free than there are', () => {
    const odd = parseLots({
      items: [
        {
          timestamp: '2026-11-28T23:12:36+08:00',
          carpark_data: [
            { carpark_number: 'A', update_datetime: '2026-11-28T23:11:00', carpark_info: [{ lot_type: 'C', total_lots: '10', lots_available: 'n/a' }] },
            { carpark_number: 'B', update_datetime: '2026-11-28T23:11:00', carpark_info: [{ lot_type: 'C', total_lots: '10', lots_available: '12' }] },
            { carpark_number: 'C', update_datetime: 'whenever', carpark_info: [] },
            { carpark_number: 'D', update_datetime: '2026-11-28T23:11:00', carpark_info: [{ lot_type: 'C', total_lots: '0', lots_available: '0' }] }
          ]
        }
      ]
    })!;
    expect(odd.readings.get('A')?.cars).toBeNull();
    expect(odd.readings.get('B')?.cars).toEqual({ total: 10, free: 10 });
    expect(odd.readings.has('C')).toBe(false);
    expect(lotsNow(odd, 'D', odd.at)).toEqual({ state: 'none' });
    expect(parseLots({ items: [] })).toBeNull();
    expect(parseLots('<html>')).toBeNull();
  });

  it('are asked for at most once a minute, and an answer is never kept longer', async () => {
    const calls = mockFetch(() => new Response(JSON.stringify(CARPARK_ANSWER), { status: 200 }));
    const [a, b] = await Promise.all([loadLots(), loadLots()]);
    expect(a.status).toBe('ok');
    expect(b).toEqual(a);
    expect((await loadLots(undefined, Date.now() + 30_000)).status).toBe('ok');
    expect(calls).toHaveLength(1);
    expect(calls[0].url.href).toBe(CARPARK_FEED);
    await loadLots(undefined, Date.now() + 61_000);
    expect(calls).toHaveLength(2);
  });

  it('fail soft when the feed cannot be had', async () => {
    mockFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    expect((await loadLots()).status).toBe('unavailable');
    mockFetch(() => new Response('{"items":[]}', { status: 200 }));
    expect(await loadLots()).toMatchObject({ status: 'unavailable', reason: 'bad-response' });
  });
});

describe('NEA’s two-hour forecast', () => {
  const feed = parseForecast(FORECAST_ANSWER)!;

  it('is read area by area, with the two hours it is for', () => {
    expect(feed.areas).toHaveLength(47);
    expect(feed.from).toBe(SGT('2026-11-28T23:00:00'));
    expect(feed.to).toBe(SGT('2026-11-29T01:00:00'));
    expect(feed.issued).toBe(SGT('2026-11-28T23:06:31'));
    expect(feed.areas.find((a) => a.name === 'Clementi')).toEqual({ name: 'Clementi', lat: 1.315, lng: 103.76, forecast: 'Cloudy' });
  });

  it('is given for the area whose point NEA puts nearest the block', () => {
    const now = SGT('2026-11-28T23:15:00');
    expect(forecastAt(feed, { lat: 1.31593, lng: 103.76404 }, now)?.name).toBe('Clementi');
    // Blk 19 Ghim Moh Road is in Queenstown, but NEA's nearest point is Bukit Timah's, 1.5 km off: the chip names the area it gives.
    expect(forecastAt(feed, { lat: 1.31144, lng: 103.7883 }, now)?.name).toBe('Bukit Timah');
  });

  it('is not given once its two hours are over', () => {
    expect(forecastAt(feed, { lat: 1.31593, lng: 103.76404 }, SGT('2026-11-29T01:00:01'))).toBeNull();
    expect(forecastAt(null, { lat: 1.31593, lng: 103.76404 }, SGT('2026-11-28T23:15:00'))).toBeNull();
  });

  it('is said as a sentence starts, without NEA’s day and night marks', () => {
    expect(weatherWords('Thundery Showers')).toBe('Thundery showers');
    expect(weatherWords('Partly Cloudy (Night)')).toBe('Partly cloudy');
    expect(weatherWords('Fair (Day)')).toBe('Fair');
    expect(parseForecast({ data: { items: [] } })).toBeNull();
  });

  it('goes by way of the site’s gateway when there is one, and straight to NEA when it is not there', async () => {
    configureSite({ api: SITE });
    // A 404 from something that is not the site's function: the gateway is not there.
    const calls = mockFetch((url) => (url.origin === 'https://site.test' ? new Response('not found', { status: 404 }) : new Response(JSON.stringify(FORECAST_ANSWER), { status: 200 })));
    expect((await loadForecast()).status).toBe('ok');
    expect(calls.map((c) => c.url.href)).toEqual(['https://site.test/api/gov?ep=two-hr-forecast', 'https://api-open.data.gov.sg/v2/real-time/api/two-hr-forecast']);
  });
});

describe('NEA’s dengue clusters', () => {
  const clusters = parseClusters(DENGUE_ANSWER)!;

  it('are read with NEA’s own words, case counts and dates', () => {
    expect(clusters.map((c) => [c.locality, c.cases])).toEqual([
      ['Lentor Gdns / Munshi Abdullah Ave / Tagore Ave / Tung Po Ave / Yio Chu Kang Dr', 35],
      ['Ang Mo Kio Ave 9 (Blk 620, 625, 627)', 3],
      ['Mayflower Ter, Way', 3]
    ]);
    expect(clusters[0].updated).toBe(SGT('2026-11-24T15:24:43'));
    expect(parseClusters({ type: 'FeatureCollection' })).toBeNull();
  });

  it('say when the block stands inside one', () => {
    const here = dengueAt(clusters, { lat: 1.381703, lng: 103.841426 });
    expect(here.inside?.locality).toBe('Ang Mo Kio Ave 9 (Blk 620, 625, 627)');
    expect(here.nearest).toBeNull();
    expect(here.count).toBe(3);
    expect(here.latest).toBe(SGT('2026-11-25T14:15:07'));
  });

  it('give the nearest, measured to its edge, and which way it lies', () => {
    // 500 m due north of the Mayflower cluster's northernmost corner, and further from the other two.
    const [lat, lng] = localFrame(1.3736639585649784, 103.84043248987885).toLatLng(0, 500);
    const here = dengueAt([clusters[2]], { lat, lng });
    expect(here.inside).toBeNull();
    expect(here.nearest?.cluster.locality).toBe('Mayflower Ter, Way');
    expect(here.nearest!.distance).toBeGreaterThan(440);
    expect(here.nearest!.distance).toBeLessThanOrEqual(500.5);
    expect(here.nearest!.bearing).toBeGreaterThan(135);
    expect(here.nearest!.bearing).toBeLessThan(225);
  });

  it('say none is near when the nearest is further than 2 km', () => {
    const tuas = dengueAt(clusters, { lat: 1.32, lng: 103.64 });
    expect(DENGUE_REACH).toBe(2000);
    expect(tuas).toMatchObject({ inside: null, nearest: null, count: 3 });
  });

  it('do not count a hole in an outline as inside it', () => {
    const frame = localFrame(1.3, 103.8);
    const square = (s: number) => [[-s, -s], [s, -s], [s, s], [-s, s], [-s, -s]].map(([e, n]) => frame.toLatLng(e, n).reverse());
    const ring = { type: 'Feature', properties: { LOCALITY: 'Ring', CASE_SIZE: 4 }, geometry: { type: 'Polygon', coordinates: [square(300), square(100)] } };
    const [c] = parseClusters({ features: [ring] })!;
    expect(dengueAt([c], { lat: 1.3, lng: 103.8 }).inside).toBeNull();
    expect(dengueAt([c], { lat: 1.3, lng: 103.8 }).nearest!.distance).toBeCloseTo(100, 0);
    const [lat, lng] = frame.toLatLng(200, 0);
    expect(dengueAt([c], { lat, lng }).inside?.locality).toBe('Ring');
  });

  it('come through the site’s gateway, and say they cannot be read where there is none and the file has no CORS', async () => {
    configureSite({ api: SITE });
    const calls = mockFetch(() => new Response(JSON.stringify(DENGUE_ANSWER), { status: 200, headers: { 'x-blk-gateway': 'ok' } }));
    const r = await loadDengue();
    expect(r.status).toBe('ok');
    expect(calls.map((c) => c.url.href)).toEqual(['https://site.test/api/gov?ep=dataset&id=d_dbfabf16158d1b0e1c420627c0819168']);
    clearLive();
    configureSite({ api: null });
    // Straight to data.gov.sg: the download link, then the file, which a browser refuses without CORS headers.
    mockFetch((url) =>
      url.pathname.endsWith('/poll-download')
        ? new Response(JSON.stringify({ code: 0, data: { url: 'https://s3.ap-southeast-1.amazonaws.com/blobs.data.gov.sg/d_dbfabf16158d1b0e1c420627c0819168.geojson?X-Amz=1' } }), { status: 201 })
        : Promise.reject(new TypeError('Failed to fetch'))
    );
    expect(await loadDengue()).toMatchObject({ status: 'unavailable', reason: 'network' });
  });
});
