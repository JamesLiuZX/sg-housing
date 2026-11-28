import { describe, expect, it } from 'vitest';
import { packQuery } from '../../src/lib/ui/params';
import { askedOf, blockName, cardQuery, facingWords, pageQuery, previewWords } from './preview';
import { previewTarget } from './route';

const SITE = 'https://blk-sg.vercel.app';
const target = (path: string, init?: RequestInit) => previewTarget(new Request(`${SITE}${path}`, init))?.href ?? null;

describe('Routing Middleware: which requests get a flat’s page', () => {
  it('sends a link to a flat to /api/page, with only what a preview shows, spelt as the app spells links', () => {
    expect(target('/?postal=270019&storey=13&type=3&side=167&lens=sun&m=990&walk=living&removed=a,b&bare=1')).toBe(
      `${SITE}/api/page?postal=270019&storey=13&side=167&type=3&lens=sun&m=990`
    );
    expect(target('/index.html?type=3-room&postal=S270019')).toBe(`${SITE}/api/page?postal=270019&type=3`);
    // Two links to the same view share one page, so the CDN keeps one copy.
    expect(target('/?m=990&lens=sun&postal=270019')).toBe(target('/?postal=270019&lens=sun&m=990&walk=1'));
  });

  it('reads a Telegram Mini App link the way the app does', () => {
    const packed = packQuery('postal=121440&storey=25&type=4');
    expect(target(`/?tgWebAppStartParam=${packed}`)).toBe(`${SITE}/api/page?postal=121440&storey=25&type=4`);
  });

  it('leaves everything else alone', () => {
    for (const path of ['/', '/?demo=1', '/?postal=hello', '/?postal=1234', '/?postal=//evil.example', '/assets/index.js?postal=270019', '/api/gov?postal=270019', '/blocks/27.json', '/preview.jpg']) {
      expect(target(path), path).toBeNull();
    }
    expect(target('/?postal=270019', { method: 'POST' })).toBeNull();
  });

  it('never leaves the site', () => {
    for (const path of ['/?postal=270019&storey=13', '/?postal=270019&type=%2F%2Fevil.example']) expect(new URL(target(path)!).origin).toBe(SITE);
  });
});

describe('preview words', () => {
  const address = { postal: '270019', blk: '19', street: 'GHIM MOH RD', lat: 1.31, lng: 103.78 };

  it('names the block as the app does, and says when its street is not known', () => {
    expect(blockName(address)).toBe('Blk 19 Ghim Moh Rd');
    expect(blockName({ ...address, street: '' })).toBe('Blk 19, Singapore 270019');
    expect(blockName({ ...address, blk: '440A', street: 'CLEMENTI AVE 3' })).toBe('Blk 440A Clementi Ave 3');
  });

  it('gives the title the brief asks for, leaving out what the link does not say', () => {
    expect(previewWords(askedOf('postal=270019&storey=13&type=3')!, address).title).toBe('Blk 19 Ghim Moh Rd · storey 13 · 3-room');
    expect(previewWords(askedOf('postal=270019&type=e')!, address).title).toBe('Blk 19 Ghim Moh Rd · Executive');
    expect(previewWords(askedOf('postal=270019')!, address).title).toBe('Blk 19 Ghim Moh Rd');
  });

  it('says one true sentence for each lens, and calls the layout typical', () => {
    const say = (q: string) => previewWords(askedOf(q)!, address).description;
    expect(say('postal=270019&storey=13&type=3&side=167&lens=sun&m=990')).toBe(
      'A true-to-scale model of a typical 3-room layout for this block, its living room on the side that faces south-south-east (167°), with the sun as it falls at 4:30 pm on 21 June.'
    );
    expect(say('postal=270019&type=3&lens=sun&month=11')).toBe('A true-to-scale model of a typical 3-room layout for this block, with the sun as it falls through the day on 21 December.');
    expect(say('postal=270019&type=4&lens=rules')).toBe(
      'A true-to-scale model of a typical 4-room layout for this block, every wall marked with what HDB allows: which can go with a permit, and which cannot be hacked.'
    );
    expect(say('postal=270019&type=4&side=40&lens=space')).toBe('A true-to-scale model of a typical 4-room layout for this block, its living room on the side that faces north-east (40°).');
    expect(say('postal=270019')).toBe("Blk 19 Ghim Moh Rd in 3D among its neighbours on the street map, drawn from HDB's own records.");
    for (const q of ['postal=270019&lens=sun', 'postal=270019&type=3', 'postal=270019&lens=rules']) {
      const s = say(q);
      expect(s, q).toMatch(/^[A-Z].*\.$/);
      expect(s.split(/\. /)).toHaveLength(1);
    }
  });

  it('describes the card’s picture for people who cannot see it', () => {
    expect(previewWords(askedOf('postal=270019&side=167')!, address).alt).toBe(
      "Plan of Blk 19 Ghim Moh Rd's footprint as HDB surveyed it, north up, among its neighbours, the side that faces south-south-east (167°) marked. A drawing, not a photograph."
    );
  });

  it('turns bearings into words the app uses', () => {
    expect(facingWords(0)).toBe('north (0°)');
    expect(facingWords(359.6)).toBe('north (0°)');
    expect(facingWords(295)).toBe('west-north-west (295°)');
  });

  it('asks the card only for what it draws', () => {
    const a = askedOf('postal=270019&storey=13&type=3&side=167&at=40&face=2&lens=sun&m=990&month=0')!;
    expect(cardQuery(a)).toBe('postal=270019&storey=13&side=167&at=40&face=2&type=3');
    expect(pageQuery(a)).toBe('postal=270019&storey=13&side=167&at=40&face=2&type=3&lens=sun&m=990&month=0');
  });
});
