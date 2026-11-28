import { afterEach, describe, expect, it, vi } from 'vitest';
import { cacheClear } from './cache';
import { json, mockFetch } from './fetch.fixture';
import { configureSite } from './http';
import { askSite, configureOneMap, forgetSiteOneMap, oneMapConfigured, searchOneMap } from './onemap';

const HIT = { found: 1, results: [{ BLK_NO: '1', ROAD_NAME: 'CLEMENTI AVENUE 1', BUILDING: 'THE CLEMENT CANOPY', POSTAL: '129956', LATITUDE: '1.31', LONGITUDE: '103.76', ADDRESS: '1 CLEMENTI AVENUE 1' }] };

afterEach(() => {
  vi.unstubAllGlobals();
  configureSite({ api: null });
  configureOneMap({});
  forgetSiteOneMap();
  cacheClear();
});

describe("OneMap through the site's own account", () => {
  it('stays off, asking nothing, where the site has no functions', async () => {
    const calls = mockFetch(() => json({ configured: true }));
    expect(oneMapConfigured()).toBe(false);
    expect(await askSite()).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('asks the site once, and stays off when it has no account (501)', async () => {
    configureSite({ api: 'https://site.test/api' });
    const calls = mockFetch(() => json({ configured: false }, 501));
    expect(oneMapConfigured()).toBe(false);
    expect(await askSite()).toBe(false);
    expect(oneMapConfigured()).toBe(false);
    expect(calls.map((c) => c.url.href)).toEqual(['https://site.test/api/onemap']);
  });

  it('turns OneMap on through the site when it has one, and searches there with no token in the browser', async () => {
    configureSite({ api: 'https://site.test/api' });
    const calls = mockFetch((url) => (url.pathname === '/api/onemap' && !url.search ? json({ configured: true }) : json(HIT)));
    expect(oneMapConfigured()).toBe(false);
    expect(await askSite()).toBe(true);
    expect(oneMapConfigured()).toBe(true);
    const r = await searchOneMap('The Clement Canopy');
    expect(r.status).toBe('ok');
    const asked = calls.at(-1)!;
    expect(asked.url.href).toBe('https://site.test/api/onemap?searchVal=THE+CLEMENT+CANOPY&returnGeom=Y&getAddrDetails=Y&pageNum=1');
    expect(new Headers(asked.init?.headers).get('authorization')).toBeNull();
  });

  it('leaves a token or proxy configured by hand as it is', async () => {
    configureSite({ api: 'https://site.test/api' });
    configureOneMap({ baseUrl: 'https://proxy.example' });
    mockFetch(() => json({ configured: true }));
    expect(await askSite()).toBe(true);
    const calls = mockFetch(() => json(HIT));
    await searchOneMap('The Clement Canopy');
    expect(calls[0].url.origin).toBe('https://proxy.example');
  });
});
