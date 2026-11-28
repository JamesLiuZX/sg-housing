import { afterEach, describe, expect, it, vi } from 'vitest';
import { packQuery, readParams } from '../ui/params';

/** The module reads its setting and its surroundings when it loads, so each case loads it afresh. */
async function load(app?: string) {
  vi.resetModules();
  if (app !== undefined) vi.stubEnv('VITE_TELEGRAM_APP', app);
  return import('./telegram');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** A page at `hash`: framed by a parent, or with Telegram's app proxy injected, or a plain browser tab. */
function page(hash: string, how: 'plain' | 'framed' | 'proxy', stored: Map<string, string> = new Map()) {
  const win: Record<string, unknown> = {};
  win.parent = how === 'framed' ? {} : win;
  if (how === 'proxy') win.TelegramWebviewProxy = { postEvent: () => {} };
  vi.stubGlobal('window', win);
  vi.stubGlobal('location', { hash, search: '' });
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) });
  return stored;
}

describe('telling Telegram from a link', () => {
  const launch = '#tgWebAppVersion=8.0&tgWebAppPlatform=ios&tgWebAppData=user%3D%7B%22id%22%3A1%7D%26hash%3Dabc';

  it('keeps a browser tab a plain page, whatever its address carries, and keeps nothing of who the person is', async () => {
    const stored = page(launch, 'plain');
    expect((await load('')).inTelegram).toBe(false);
    expect([...stored.values()].join(' ')).not.toMatch(/tgWebAppData|hash=|id/);
  });

  it('is a Mini App when Telegram frames it or injects its proxy, and remembers only the client and its version', async () => {
    const stored = page(launch, 'framed');
    const t = await load('');
    expect(t.inTelegram).toBe(true);
    expect(t.atLeast('7.0')).toBe(true);
    expect([...stored.values()]).toEqual(['tgWebAppVersion=8.0&tgWebAppPlatform=ios']);
    // A later load in Telegram's app, the address now plain: the proxy says Telegram, the tab remembers the version.
    page('', 'proxy', stored);
    expect((await load('')).atLeast('8.0')).toBe(true);
    // The same remembered tab, left for a plain browser page: not Telegram.
    page('', 'plain', stored);
    expect((await load('')).inTelegram).toBe(false);
  });
});

describe('outside Telegram', () => {
  it('does nothing at all', async () => {
    const t = await load('');
    expect(t.inTelegram).toBe(false);
    expect(() => t.postEvent('web_app_ready')).not.toThrow();
    expect(() => t.setTelegramBack(() => {})).not.toThrow();
  });

  it('has no Mini App link until the owner names the bot', async () => {
    const t = await load('');
    expect(t.miniAppLink('postal=121440&lens=sun')).toBeNull();
  });
});

describe('with a bot', () => {
  it("links a flat into the bot's Mini App, the query packed into startapp", async () => {
    const t = await load('BlkFlatBot/flat');
    const q = 'postal=121440&storey=25&side=328&type=3&layout=bto-3room-68&lens=sun&m=990';
    const link = t.miniAppLink(q)!;
    expect(link).toBe(`https://t.me/BlkFlatBot/flat?startapp=${packQuery(q)}`);
    // Telegram hands startapp to the app as tgWebAppStartParam, which reads back as the same flat.
    const startapp = new URL(link).searchParams.get('startapp')!;
    expect(readParams(`?tgWebAppStartParam=${startapp}`)).toEqual(readParams(`?${q}`));
    // The poster needs no parameter.
    expect(t.miniAppLink('')).toBe('https://t.me/BlkFlatBot/flat');
  });

  it('refuses a name that is not a bot and app, and a flat too long for Telegram', async () => {
    for (const bad of ['BlkFlatBot', 'https://t.me/BlkFlatBot/flat', 'Blk Bot/flat', 'ab/cd']) {
      const t = await load(bad);
      expect(t.miniAppLink('postal=121440'), bad).toBeNull();
    }
    const t = await load('BlkFlatBot/flat');
    expect(t.miniAppLink(`removed=${'w'.repeat(400)}`)).toBeNull();
  });
});
