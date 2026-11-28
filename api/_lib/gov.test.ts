import { beforeEach, describe, expect, it } from 'vitest';
import { DATASTORE, DOWNLOAD_PREFIX, pollDownloadUrl } from '../../src/lib/data/gateway';
import { handleGov, resetGov } from './gov';

const PROPERTY = 'd_17f5382f26140b1fdae0ba2ef6239d2f';
const CEA = 'd_07c63be0f37e6e59c07a4ddc2fd87fcb';
const DENGUE = 'd_dbfabf16158d1b0e1c420627c0819168';
const FILTERS = encodeURIComponent('{"blk_no":"19","street":"GHIM MOH RD"}');
const FACTS = `ep=datastore&filters=${FILTERS}&limit=5&resource_id=${PROPERTY}`;
const UPSTREAM = `https://data.gov.sg/api/action/datastore_search?filters=${FILTERS}&limit=5&resource_id=${PROPERTY}`;

interface Seen {
  url: string;
  headers: Record<string, string>;
}

/** A fetch that answers from `route` and writes down what it was asked. */
function upstream(route: (url: string, n: number) => Response | Promise<Response>) {
  const seen: Seen[] = [];
  const fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    seen.push({ url, headers: Object.fromEntries(new Headers(init?.headers).entries()) });
    return route(url, seen.length);
  };
  return { seen, fetch: fetch as typeof globalThis.fetch };
}

const ok = (body: unknown = { success: true, result: { records: [{ blk_no: '19' }], total: 1 } }, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' }, ...init });
const get = (query: string, init?: RequestInit) => new Request(`https://blk.test/api/gov?${query}`, init);

beforeEach(() => resetGov());

describe('/api/gov', () => {
  it('asks the service the one question, and keeps the answer as long as the table says', async () => {
    const up = upstream(() => ok());
    const res = await handleGov(get(FACTS), {}, { fetch: up.fetch });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, result: { records: [{ blk_no: '19' }], total: 1 } });
    expect(up.seen.map((s) => s.url)).toEqual([UPSTREAM]);
    const { cdn, browser } = DATASTORE[PROPERTY];
    expect(Object.fromEntries(res.headers)).toMatchObject({
      'content-type': 'application/json; charset=utf-8',
      'x-blk-gateway': 'ok',
      'cache-control': `public, max-age=${browser}`,
      'cdn-cache-control': `public, max-age=${cdn}, stale-while-revalidate=${cdn / 2}`
    });
  });

  it("adds the site's key for data.gov.sg when the deployment has one, and only then", async () => {
    const up = upstream(() => ok());
    await handleGov(get(FACTS), {}, { fetch: up.fetch });
    resetGov();
    await handleGov(get(FACTS), { DATAGOV_API_KEY: ' key-123 ' }, { fetch: up.fetch });
    expect(up.seen[0].headers['x-api-key']).toBeUndefined();
    expect(up.seen[1].headers['x-api-key']).toBe('key-123');
  });

  it('asks without the key when data.gov.sg turns the key away', async () => {
    const up = upstream((_, n) => (n === 1 ? new Response('{}', { status: 403 }) : ok()));
    const res = await handleGov(get(FACTS), { DATAGOV_API_KEY: 'revoked' }, { fetch: up.fetch });
    expect(res.status).toBe(200);
    expect(up.seen.map((s) => s.headers['x-api-key'])).toEqual(['revoked', undefined]);
  });

  it("never keeps the agents' register, nor a datastore answer that did not succeed", async () => {
    const q = `ep=datastore&limit=6&q=${encodeURIComponent('{"salesperson_name":"tan"}')}&resource_id=${CEA}`;
    const cea = await handleGov(get(q), {}, { fetch: upstream(() => ok()).fetch });
    expect(cea.status).toBe(200);
    expect(cea.headers.get('cache-control')).toBe('no-store');
    expect(cea.headers.get('cdn-cache-control')).toBe('no-store');
    const failed = await handleGov(get(FACTS), {}, { fetch: upstream(() => ok({ success: false, error: { message: 'x' } })).fetch });
    expect(failed.status).toBe(200);
    expect(failed.headers.get('cdn-cache-control')).toBe('no-store');
  });

  it('keeps a real-time reading a minute at the CDN and not at all in the browser', async () => {
    const res = await handleGov(get('ep=two-hr-forecast'), {}, { fetch: upstream(() => ok({ code: 0, data: {} })).fetch });
    expect(res.headers.get('cdn-cache-control')).toBe('public, max-age=60, stale-while-revalidate=30');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('refuses what Blk does not ask, without asking anyone', async () => {
    const up = upstream(() => ok());
    for (const q of [
      '',
      'ep=proxy&url=https%3A%2F%2Fexample.com',
      `ep=datastore&resource_id=d_0000000000000000000000000000000a`,
      `ep=datastore&resource_id=${PROPERTY}&callback=x`,
      `ep=datastore&resource_id=${PROPERTY}&filters=${encodeURIComponent('{"blk_no":"<script>"}')}`
    ]) {
      const res = await handleGov(get(q), {}, { fetch: up.fetch });
      expect(res.status, q).toBe(400);
      expect(res.headers.get('x-blk-gateway')).toBe('refused');
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
      const res = await handleGov(get(FACTS, { method }), {}, { fetch: up.fetch });
      expect(res.status).toBe(405);
      expect(res.headers.get('allow')).toBe('GET, HEAD');
    }
    expect(up.seen).toHaveLength(0);
  });

  it('sends a question spelt another way to its usual spelling, so the CDN has one copy', async () => {
    const up = upstream(() => ok());
    const res = await handleGov(get(`resource_id=${PROPERTY}&limit=005&ep=datastore&filters=${encodeURIComponent('{"street":"GHIM MOH RD","blk_no":"19"}')}`), {}, { fetch: up.fetch });
    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe(`/api/gov?${FACTS}`);
    expect(up.seen).toHaveLength(0);
    // An apostrophe the browser escapes on the way is still the usual spelling.
    const name = `ep=datastore&limit=6&q=${encodeURIComponent('{"salesperson_name":"o\'neil"}').replace(/'/g, '%27')}&resource_id=${CEA}`;
    expect((await handleGov(get(name), {}, { fetch: up.fetch })).status).toBe(200);
  });

  it('answers HEAD with the headers alone', async () => {
    const res = await handleGov(get(FACTS, { method: 'HEAD' }), {}, { fetch: upstream(() => ok()).fetch });
    expect(res.status).toBe(200);
    expect(res.headers.get('x-blk-gateway')).toBe('ok');
    expect(await res.text()).toBe('');
  });

  it('lets a rate-limited service rest ten seconds, telling the browser to ask it directly meanwhile', async () => {
    let t = 1_000_000;
    const up = upstream((_, n) => (n === 1 ? new Response('{}', { status: 429 }) : ok()));
    const deps = { fetch: up.fetch, now: () => t };
    const first = await handleGov(get(FACTS), {}, deps);
    expect(first.status).toBe(429);
    expect(first.headers.get('x-blk-gateway')).toBe('busy');
    expect(first.headers.get('cache-control')).toBe('no-store');
    t += 5000;
    const resting = await handleGov(get(FACTS), {}, deps);
    expect(resting.status).toBe(429);
    expect(resting.headers.get('retry-after')).toBe('5');
    expect(up.seen).toHaveLength(1);
    t += 5001;
    expect((await handleGov(get(FACTS), {}, deps)).status).toBe(200);
    expect(up.seen).toHaveLength(2);
  });

  it('never keeps an error, and passes the service’s own 4xx through', async () => {
    const cases: [Response | (() => never), number, string][] = [
      [new Response('oops', { status: 500 }), 502, 'unreachable'],
      [new Response('<html>', { status: 200 }), 502, 'unreachable'],
      [new Response('{"error":"no such resource"}', { status: 404 }), 404, 'upstream'],
      [
        () => {
          throw new TypeError('fetch failed');
        },
        502,
        'unreachable'
      ]
    ];
    for (const [answer, status, tag] of cases) {
      resetGov();
      const res = await handleGov(get(FACTS), {}, { fetch: upstream(() => (typeof answer === 'function' ? answer() : answer.clone())).fetch });
      expect(res.status).toBe(status);
      expect(res.headers.get('x-blk-gateway')).toBe(tag);
      expect(res.headers.get('cdn-cache-control')).toBe('no-store');
      expect(res.headers.get('content-type')).toMatch(/json/);
    }
  });

  it('refuses an answer far larger than any Blk asks for', async () => {
    const res = await handleGov(get(FACTS), {}, { fetch: upstream(() => new Response('[]', { headers: { 'content-length': String(50 * 1024 * 1024) } })).fetch });
    expect(res.status).toBe(502);
  });

  it('asks the service once however many people ask the same thing at once', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const up = upstream(async () => {
      await gate;
      return ok();
    });
    const all = [1, 2, 3].map(() => handleGov(get(FACTS), {}, { fetch: up.fetch }));
    release();
    const answers = await Promise.all(all);
    expect(answers.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(up.seen).toHaveLength(1);
  });
});

describe('/api/gov for a whole dataset', () => {
  const file = `${DOWNLOAD_PREFIX}dataset/${DENGUE}/clusters.geojson?X-Amz-Signature=abc`;

  it("follows data.gov.sg's link to its own bucket, without the key", async () => {
    const up = upstream((url) => (url === pollDownloadUrl(DENGUE) ? ok({ code: 0, data: { url: file } }) : ok({ type: 'FeatureCollection', features: [] })));
    const res = await handleGov(get(`ep=dataset&id=${DENGUE}`), { DATAGOV_API_KEY: 'k' }, { fetch: up.fetch });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ type: 'FeatureCollection', features: [] });
    expect(up.seen.map((s) => s.url)).toEqual([pollDownloadUrl(DENGUE), file]);
    expect(up.seen[0].headers['x-api-key']).toBe('k');
    expect(up.seen[1].headers['x-api-key']).toBeUndefined();
    expect(res.headers.get('cdn-cache-control')).toMatch(/^public, max-age=\d+/);
  });

  it('follows no link anywhere else', async () => {
    for (const link of ['https://evil.test/x.geojson', `${DOWNLOAD_PREFIX}../../other-bucket/x`, 'https://s3.ap-southeast-1.amazonaws.com/blobs.data.gov.sg.evil/x', 42]) {
      resetGov();
      const up = upstream(() => ok({ code: 0, data: { url: link } }));
      const res = await handleGov(get(`ep=dataset&id=${DENGUE}`), {}, { fetch: up.fetch });
      expect(res.status, String(link)).toBe(502);
      expect(up.seen, String(link)).toHaveLength(1);
    }
  });
});
