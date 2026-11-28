import { beforeEach, describe, expect, it } from 'vitest';
import { ONEMAP, expiryOf, handleOneMap, resetOneMap, searchQuery } from './onemap';

const SITE = 'https://blk-sg.vercel.app';
const ENV = { ONEMAP_EMAIL: 'owner@example.test', ONEMAP_PASSWORD: 'Secret-pass-1' };
const T0 = Date.parse('2026-11-28T12:00:00Z');
const HIT = { found: 1, totalNumPages: 1, pageNum: 1, results: [{ SEARCHVAL: 'THE CLEMENT CANOPY', BLK_NO: '1', ROAD_NAME: 'CLEMENTI AVENUE 1', POSTAL: '129956', LATITUDE: '1.31', LONGITUDE: '103.76' }] };

interface Seen {
  url: string;
  method: string;
  auth: string | null;
  body: string | null;
}

function onemap(opts: { tokens?: string[]; life?: number; search?: (auth: string | null, n: number) => Response } = {}) {
  const seen: Seen[] = [];
  const tokens = [...(opts.tokens ?? ['token-aaaaaaaaaaaa', 'token-bbbbbbbbbbbb'])];
  let searches = 0;
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const auth = new Headers(init?.headers).get('authorization');
    seen.push({ url, method: init?.method ?? 'GET', auth, body: typeof init?.body === 'string' ? init.body : null });
    if (url === `${ONEMAP}/api/auth/post/getToken`) {
      const t = tokens.shift();
      return t ? new Response(JSON.stringify({ access_token: t, expiry_timestamp: String(Math.round((T0 + (opts.life ?? 3 * 86400e3)) / 1000)) })) : new Response('{"error":"bad"}', { status: 401 });
    }
    return opts.search ? opts.search(auth, ++searches) : new Response(JSON.stringify(HIT));
  }) as unknown as typeof globalThis.fetch;
  return { seen, fetch };
}

const search = (q = 'searchVal=CLEMENT%20CANOPY&returnGeom=Y&getAddrDetails=Y&pageNum=1') => new Request(`${SITE}/api/onemap?${q}`);

beforeEach(() => resetOneMap());

describe('/api/onemap', () => {
  it('answers 501 without an account, and the app carries on without it', async () => {
    const up = onemap();
    for (const env of [{}, { ONEMAP_EMAIL: 'a@b.test' }, { ONEMAP_PASSWORD: 'x' }]) {
      const probe = await handleOneMap(new Request(`${SITE}/api/onemap`), env, { fetch: up.fetch });
      expect(probe.status).toBe(501);
      expect(await probe.json()).toEqual({ configured: false });
      expect((await handleOneMap(search(), env, { fetch: up.fetch })).status).toBe(501);
    }
    expect(up.seen).toHaveLength(0);
  });

  it('says it is on when the deployment has an account, without asking OneMap', async () => {
    const up = onemap();
    const res = await handleOneMap(new Request(`${SITE}/api/onemap`), ENV, { fetch: up.fetch });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ configured: true });
    expect(up.seen).toHaveLength(0);
  });

  it("gets a token with the account, searches with it, and passes OneMap's answer on, kept nowhere", async () => {
    const up = onemap();
    const res = await handleOneMap(search(), ENV, { fetch: up.fetch, now: () => T0 });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual(HIT);
    expect(up.seen[0]).toMatchObject({ url: `${ONEMAP}/api/auth/post/getToken`, method: 'POST' });
    expect(JSON.parse(up.seen[0].body!)).toEqual({ email: ENV.ONEMAP_EMAIL, password: ENV.ONEMAP_PASSWORD });
    expect(up.seen[1]).toMatchObject({ url: `${ONEMAP}/api/common/elastic/search?searchVal=CLEMENT+CANOPY&returnGeom=Y&getAddrDetails=Y&pageNum=1`, auth: 'token-aaaaaaaaaaaa' });
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('cdn-cache-control')).toBe('no-store');
    // The token and the account never reach the browser.
    const everything = text + JSON.stringify(Object.fromEntries(res.headers));
    for (const secret of ['token-aaaaaaaaaaaa', ENV.ONEMAP_PASSWORD, ENV.ONEMAP_EMAIL]) expect(everything).not.toContain(secret);
  });

  it('keeps the token for later searches, and renews it an hour before it runs out', async () => {
    let now = T0;
    const up = onemap({ life: 3 * 3600e3 });
    const deps = { fetch: up.fetch, now: () => now };
    await handleOneMap(search(), ENV, deps);
    await handleOneMap(search(), ENV, deps);
    expect(up.seen.filter((s) => s.method === 'POST')).toHaveLength(1);
    now = T0 + 2 * 3600e3 + 1000;
    await handleOneMap(search(), ENV, deps);
    expect(up.seen.filter((s) => s.method === 'POST')).toHaveLength(2);
    expect(up.seen.at(-1)!.auth).toBe('token-bbbbbbbbbbbb');
  });

  it('gets a new token once when OneMap turns one away early', async () => {
    const up = onemap({ search: (auth) => (auth === 'token-aaaaaaaaaaaa' ? new Response('{"message":"Unauthorized"}', { status: 401 }) : new Response(JSON.stringify(HIT))) });
    const res = await handleOneMap(search(), ENV, { fetch: up.fetch, now: () => T0 });
    expect(res.status).toBe(200);
    expect(up.seen.map((s) => s.auth ?? s.method)).toEqual(['POST', 'token-aaaaaaaaaaaa', 'POST', 'token-bbbbbbbbbbbb']);
  });

  it('says so when the account is turned away, and never keeps that', async () => {
    const up = onemap({ tokens: [] });
    const res = await handleOneMap(search(), ENV, { fetch: up.fetch, now: () => T0 });
    expect(res.status).toBe(502);
    expect(res.headers.get('cdn-cache-control')).toBe('no-store');
  });

  it("passes only OneMap's search, with a query the app has already cleaned", async () => {
    const up = onemap();
    for (const q of [
      'searchVal=blk%20440a%20clementi',
      'searchVal=CLEMENT&url=https://evil.test',
      'searchVal=CLEMENT&searchVal=CANOPY',
      'searchVal=CLEMENT&pageNum=0',
      'searchVal=CLEMENT&returnGeom=yes',
      'returnGeom=Y',
      `searchVal=${encodeURIComponent('<script>')}`
    ]) {
      const res = await handleOneMap(search(q), ENV, { fetch: up.fetch });
      expect(res.status, q).toBe(400);
    }
    expect(up.seen).toHaveLength(0);
    expect(searchQuery(new URLSearchParams('searchVal=440A CLEMENTI AVE 3&pageNum=2'))).toBeInstanceOf(URLSearchParams);
    expect((await handleOneMap(new Request(`${SITE}/api/onemap`, { method: 'POST' }), ENV, { fetch: up.fetch })).status).toBe(405);
  });

  it("reads OneMap's expiry in seconds or milliseconds", () => {
    // 5 December 2026, a week after the test's clock.
    expect(expiryOf('1796428800', T0)).toBe(1796428800000);
    expect(expiryOf(1796428800000, T0)).toBe(1796428800000);
    expect(expiryOf('soon', T0)).toBeNull();
    expect(expiryOf(String(Math.round(T0 / 1000) - 10), T0)).toBeNull();
  });
});
