import type { TownPrices, TownRent } from '../data';
import { kmWords, MOP_LONG_YEARS, MOP_YEARS, PHG_KM, phgSide, quarterWords, SOURCES, type Cover, type FirstResales, type ReadSource } from '../sg/buying';
import { titleCase, typeWords } from './place';
import { monthLong, yearsMonths } from './sales';

/**
 * What the Sales sheet says about buying here: the lease against the
 * youngest buyer's age, the grant's 4 km, the first resales of a recent
 * block, and the town's prices and rents. Sentences only, from sg/buying.ts's
 * rules and the data layer's figures, kept out of the components so they can
 * be tested. Each rule is said in its source's terms and carries the source.
 */

/** A sentence and where it comes from: only ever pages Blk read. */
export interface Said {
  text: string;
  sources: ReadSource[];
}

/** The lease against the youngest buyer's age: how far it lasts them, and what CPF Board says follows. */
export function coverWords(c: Cover): { lasts: string; rule: Said } {
  if (c.case === 'under-20') {
    return {
      lasts: `The lease has ${yearsMonths(c.left)} left.`,
      rule: { text: 'CPF Board: a pro-rated amount of CPF savings can be used when the property has a remaining lease of at least 20 years.', sources: [SOURCES.cpf95] }
    };
  }
  const lasts = `It lasts a buyer aged ${c.age} today to about ${c.toAge}`;
  switch (c.case) {
    case 'price':
      return {
        lasts: `${lasts}, past 95.`,
        rule: {
          text: 'CPF Board: when the remaining lease can last the youngest owner until 95, the CPF savings that can be used are capped at the lower of the purchase price and the valuation price at the time of purchase.',
          sources: [SOURCES.cpfUse]
        }
      };
    case 'pro-rated':
      return {
        lasts: `${lasts}, short of 95.`,
        rule: {
          text: 'CPF Board: when the remaining lease cannot last the youngest buyer until 95, each owner can use their Ordinary Account savings only up to a percentage of the lower of the purchase price and the valuation price, pro-rated by the youngest owner’s age and the lease left.',
          sources: [SOURCES.cpfUse, SOURCES.cpf95]
        }
      };
    case 'close':
      return {
        lasts: `${lasts}: too near 95 to say from an age in years.`,
        rule: {
          // Nothing Blk read says what the calculator asks for, so the sentence says only what it is for.
          text: 'CPF Board pro-rates CPF use when the lease cannot last the youngest buyer until 95. Its housing usage calculator works out how much can be used.',
          sources: [SOURCES.cpfUse, SOURCES.cpfCalculator]
        }
      };
  }
}

/**
 * HDB's side of the same test, in the words of HDB's own page (sg/buying.ts
 * SOURCES.hdbLoan quotes the sentence): the limit, the lease and the age, and
 * nothing about how much a given buyer would be lent.
 */
export const LOAN: Said = {
  text: 'HDB pro-rates its housing loan limit from 75% when the remaining lease does not cover the youngest applicant to the age of 95.',
  sources: [SOURCES.hdbLoan]
};

/** Where another home (`name`, "Blk 19 Ghim Moh Rd") falls against the grant's 4 km, in one sentence. */
export function phgWords(km: number, name: string, same = false): string {
  if (same) return `${name} is this block: within ${PHG_KM} km.`;
  const d = `${name} is ${kmWords(km)} in a straight line from this block`;
  switch (phgSide(km)) {
    case 'inside':
      return `${d}: inside the grant’s ${PHG_KM} km.`;
    case 'outside':
      return `${d}: outside the grant’s ${PHG_KM} km.`;
    case 'line':
      return `${d}: too near the ${PHG_KM} km line for Blk’s measure to say which side.`;
  }
}

/** A recent block's first resales, as the minimum occupation period sets them, and the record beside it. */
export function firstResalesWords(f: FirstResales): { rule: string; record: string } {
  return {
    rule:
      `Completed in ${f.completed}. A flat bought from HDB can be sold on the open market once its owners have lived in it for ${MOP_YEARS} years ` +
      `(${MOP_LONG_YEARS} for Plus and Prime flats), so resales here could begin from about ${f.from}.`,
    record: !f.first
      ? 'The resale record has none here yet.'
      : Number(f.first.slice(0, 4)) < f.from
        ? // Some flats are resold sooner (HDB's terms set other periods for some schemes); the record does not say which.
          `The record’s first resale here was in ${monthLong(f.first)}, earlier than that; the record does not say why.`
        : `The record’s first resale here was in ${monthLong(f.first)}.`
  };
}

/** What buying a resale flat commits its buyers to (HDB's resale terms). */
export const OWN_MOP = `A resale flat’s buyers must live in it for ${MOP_YEARS} years from the resale’s completion before selling it on the open market or renting out the whole flat.`;

/** The town's median resale price of a flat type, as a figure's line. */
export function townPriceWords(t: TownPrices): string {
  const type = typeWords(t.flatType);
  const town = titleCase(t.town);
  const when = `from ${monthLong(t.from)} to ${monthLong(t.to)}`;
  if (!t.count || t.median === null) return `No ${type} flat in ${town} was resold ${when}.`;
  return `The median of the ${t.count} ${type} ${t.count === 1 ? 'resale' : 'resales'} in ${town} registered ${when}.`;
}

/** HDB's median rent for a flat type in the town, as a figure's line. */
export function rentWords(r: TownRent): string {
  const type = typeWords(r.flatType);
  const town = titleCase(r.town);
  if (r.rent === null || !r.quarter) {
    return r.latest ? `HDB published no median rent for ${type} flats in ${town} in the quarters to ${quarterWords(r.latest)}.` : `HDB’s rent records gave nothing for ${type} flats in ${town}.`;
  }
  return `HDB’s median monthly rent for ${type} flats in ${town}, ${quarterWords(r.quarter)}.`;
}
