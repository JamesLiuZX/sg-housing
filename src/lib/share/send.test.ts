import { describe, expect, it } from 'vitest';
import { canSharePicture, telegramUrl, whatsappUrl, withoutLink } from './send';

const LINK = 'https://blk.example/?postal=121440&storey=25&side=328&type=3&layout=bto-3room-68&lens=sun&m=990';
const MESSAGE = `Blk 440A Clementi Ave 3, storey 25, 3-room. In June the living room gets direct afternoon sun 1:20 – 4:25 pm, then Blk 440B shades it. See it: ${LINK}`;

describe('share links', () => {
  it('opens WhatsApp with the whole message written, link and all', () => {
    const u = new URL(whatsappUrl(MESSAGE));
    expect(u.origin + u.pathname).toBe('https://wa.me/');
    expect(u.searchParams.get('text')).toBe(MESSAGE);
  });

  it('opens Telegram with the link and the message, which Telegram sets under it', () => {
    const u = new URL(telegramUrl(LINK, withoutLink(MESSAGE, LINK)));
    expect(u.origin + u.pathname).toBe('https://t.me/share/url');
    expect(u.searchParams.get('url')).toBe(LINK);
    expect(u.searchParams.get('text')).toBe(
      'Blk 440A Clementi Ave 3, storey 25, 3-room. In June the living room gets direct afternoon sun 1:20 – 4:25 pm, then Blk 440B shades it.'
    );
  });

  it('leaves a message alone that does not end with its link', () => {
    expect(withoutLink('Hello.', LINK)).toBe('Hello.');
  });

  it('offers the picture to the share sheet only where there is one', () => {
    expect(canSharePicture(null)).toBe(false);
  });
});
