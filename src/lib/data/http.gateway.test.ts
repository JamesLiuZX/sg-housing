import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blocked, json, mockFetch, never } from './fetch.fixture';
import { DOWNLOAD_PREFIX, pollDownloadUrl } from './gateway';
import { configureSite, getDataset, getJson, siteApiBase } from './http';

const SITE = 'https://site.test/api';
const PROPERTY = 'd_17f5382f26140b1fdae0ba2ef6239d2f';
const DENGUE = 'd_dbfabf16158d1b0e1c420627c0819168';
const UPSTREAM = `https://data.gov.sg/api/action/datastore_search?resource_id=${PROPERTY}&limit=5`;
const VIA = `${SITE}/gov?ep=datastore&limit=5&resource_id=${PROPERTY}`;

const fromGateway = (tag: string, status = 200, body: unknown = { from: 'gateway' }) => json(body, status, { 'x-blk-gateway': tag });
const fromService = () => json({ from: 'service' });
const ask = () => getJson(UPSTREAM, { service: 'datagov', retries: 0 });

beforeEach(() => configureSite({ api: `${SITE}/` }));
afterEach(() => {
  vi.unstubAllGlobals();
  configureSite({ api: null });
});

describe('the site gateway, from the browser', () => {
  it('is off unless the site has functions', () => {
    configureSite({ api: null });
    expect(siteApiBase()).toBeNull();
    configureSite({ api: ' /api// ' });
    expect(siteApiBase()).toBe('/api');
  });

  it("asks the gateway first, in the table's spelling, and uses its answer", async () => {
    const calls = mockFetch((url) => (url.origin === 'https://site.test' ? fromGateway('ok') : fromService()));
    expect(await ask()).toEqual({ ok: true, status: 200, body: { from: 'gateway' } });
    expect(calls.map((c) => c.url.href)).toEqual([VIA]);
  });

  it('goes straight to the service with no site, for a request the table does not take, and for the site’s own files', async () => {
    const calls = mockFetch(fromService);
    configureSite({ api: null });
    await ask();
    configureSite({ api: SITE });
    await getJson('https://data.gov.sg/api/action/datastore_search?resource_id=d_0000000000000000000000000000000a', { service: 'datagov' });
    await getJson('https://site.test/blocks/12.json', { service: 'blocks', sameOrigin: true });
    expect(calls.map((c) => c.url.origin)).toEqual(['https://data.gov.sg', 'https://data.gov.sg', 'https://site.test']);
    expect(calls[2].url.pathname).toBe('/blocks/12.json');
  });

  for (const [what, answer] of [
    ['refuses', () => fromGateway('refused', 400)],
    ['is rate-limited', () => fromGateway('busy', 429)],
    ['cannot reach the service', () => fromGateway('unreachable', 502)],
    ['is turned away with the site’s key', () => fromGateway('upstream', 403)],
    ['is cut off', blocked]
  ] as const) {
    it(`asks the service itself when the gateway ${what}, and tries the gateway again next time`, async () => {
      const calls = mockFetch((url) => (url.origin === 'https://site.test' ? answer() : fromService()));
      expect(await ask()).toMatchObject({ ok: true, body: { from: 'service' } });
      await ask();
      expect(calls.map((c) => c.url.origin)).toEqual(['https://site.test', 'https://data.gov.sg', 'https://site.test', 'https://data.gov.sg']);
    });
  }

  it('takes a 404 from the service through the gateway as the answer it is', async () => {
    const calls = mockFetch((url) => (url.origin === 'https://site.test' ? fromGateway('upstream', 404, { error: 'no such' }) : fromService()));
    expect(await ask()).toMatchObject({ ok: false, status: 404, result: { reason: 'server' } });
    expect(calls).toHaveLength(1);
  });

  it('stops asking a gateway that is not the site’s function at all, for the rest of the visit', async () => {
    // A static host answers /api/gov with its page, not with the gateway.
    const calls = mockFetch((url) => (url.origin === 'https://site.test' ? new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }) : fromService()));
    expect(await ask()).toMatchObject({ ok: true, body: { from: 'service' } });
    expect(await ask()).toMatchObject({ ok: true, body: { from: 'service' } });
    expect(calls.map((c) => c.url.origin)).toEqual(['https://site.test', 'https://data.gov.sg', 'https://data.gov.sg']);
  });

  it('stops at once when the person gives up while the gateway is asked', async () => {
    const calls = mockFetch((url) => (url.origin === 'https://site.test' ? never() : fromService()));
    const ctl = new AbortController();
    const pending = getJson(UPSTREAM, { service: 'datagov', signal: ctl.signal });
    ctl.abort();
    expect(await pending).toMatchObject({ ok: false, result: { status: 'aborted' } });
    expect(calls).toHaveLength(1);
  });
});

describe('getDataset', () => {
  const file = `${DOWNLOAD_PREFIX}dataset/${DENGUE}/clusters.geojson?X-Amz-Signature=abc`;

  it('asks the gateway for the whole file', async () => {
    const calls = mockFetch(() => fromGateway('ok', 200, { type: 'FeatureCollection', features: [] }));
    expect(await getDataset(DENGUE, { service: 'datagov' })).toMatchObject({ ok: true, body: { type: 'FeatureCollection' } });
    expect(calls.map((c) => c.url.href)).toEqual([`${SITE}/gov?ep=dataset&id=${DENGUE}`]);
  });

  it("without a site, follows data.gov.sg's download link to its own bucket", async () => {
    configureSite({ api: null });
    const calls = mockFetch((url) => (url.href === pollDownloadUrl(DENGUE) ? json({ code: 0, data: { url: file } }) : json({ type: 'FeatureCollection', features: [] })));
    expect(await getDataset(DENGUE, { service: 'datagov' })).toMatchObject({ ok: true, body: { type: 'FeatureCollection' } });
    expect(calls.map((c) => c.url.href)).toEqual([pollDownloadUrl(DENGUE), file]);
  });

  it('follows no link outside that bucket', async () => {
    configureSite({ api: null });
    const calls = mockFetch(() => json({ code: 0, data: { url: 'https://evil.test/x.geojson' } }));
    expect(await getDataset(DENGUE, { service: 'datagov' })).toMatchObject({ ok: false, result: { reason: 'bad-response' } });
    expect(calls).toHaveLength(1);
  });
});
