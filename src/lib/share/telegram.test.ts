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
  vi.resetModules();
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
