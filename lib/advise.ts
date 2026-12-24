import { type Campaign, type Card, type Entry, type Ledger, progress, range, tracksProgress } from './ledger';
import { channelMatcher, generalScope, isOverseas, normalizeChannel, scopeApplies } from './channels';
import { indexEntriesByCampaign } from './entry-index';
import {
  effectiveCampaign,
  isUnicard,
  isUnicardHundredCampaign,
  unicardCapProgress,
  unicardLacksGeneralBase,
} from './unicard';

export type Part = {
  c: Campaign;
  rate: number;
  room: number | null;
  gain: number | null;
  full: boolean;
  specific: boolean;
};

export type Advice = {
  card: Card;
  /** Effective rate at this merchant, after caps that are already used up. */
  rate: number;
  /** NT$ this purchase should earn; null until an amount is known. */
  gain: number | null;
  parts: Part[];
  /** Offers that apply here but cannot be added up: conditional, threshold or query-only. */
  extras: Campaign[];
  /** Whether a merchant-specific offer applies, rather than the card's everyday rate. */
  specific: boolean;
  /** How much more can be spent before the tightest cap in play runs out. */
  room: number | null;
  label: string;
};

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * What one card earns at one merchant.
 * Flat rates on a card are alternatives (switchable plans), so only the best one counts.
 * Capped offers are add-ons, so they stack until each cap runs out.
 */
export function adviseCard(
  card: Card,
  data: Pick<Ledger, 'campaigns'> & { entries?: Entry[] },
  query: string,
  amount: number | null,
  on: string,
  index: Map<string, Entry[]>,
): Advice | null {
  const matches = channelMatcher(query);
  const flat: Part[] = [];
  const capped: Part[] = [];
  const extras: Campaign[] = [];
  let unicardMatch: { c: Campaign; noBase: boolean; specific: boolean } | null = null;
  for (const raw of data.campaigns) {
    if (raw.cardId !== card.id) continue;
    const c = effectiveCampaign(raw, card);
    if (!range(c, card, on).active) continue;
    const scope = generalScope(c.channels);
    const specific = !!query.trim() && scope === null && (c.channels || []).some(matches);
    if (!specific && !scopeApplies(scope, query)) continue;
    const unverifiable = card.lookupOnly && c.kind === 'reward' && c.registration?.type === 'required';
    if (c.kind === 'spend' || c.queryOnly || c.rate <= 0 || unverifiable) {
      if (specific) extras.push(c);
      continue;
    }
    if (isUnicard(card) && isUnicardHundredCampaign(raw)) {
      const noBase = unicardLacksGeneralBase(raw.name);
      if (!unicardMatch || (unicardMatch.noBase && !noBase) || (specific && !unicardMatch.specific)) {
        unicardMatch = { c, noBase, specific };
      }
      continue;
    }
    if (c.kind === 'unlimited') {
      flat.push({
        c,
        rate: c.rate,
        room: null,
        gain: amount === null ? null : (amount * c.rate) / 100,
        full: false,
        specific,
      });
      continue;
    }
    const tracked = !card.lookupOnly && tracksProgress(c);
    const remaining = tracked ? progress(c, card, index.get(c.id) || [], on).remaining : c.target;
    const room = Math.floor((remaining / c.rate) * 100 * 100) / 100;
    capped.push({
      c,
      rate: c.rate,
      room,
      gain: amount === null ? null : Math.min((amount * c.rate) / 100, remaining),
      full: remaining <= 0,
      specific,
    });
  }
  if (unicardMatch) {
    const cap = unicardCapProgress({ campaigns: data.campaigns, entries: data.entries || [] }, card, on);
    const remaining = card.lookupOnly ? cap.cap : cap.remaining;
    const room = card.lookupOnly ? cap.spendLimit : cap.spendRemaining;
    const bonusFull = remaining <= 0;
    capped.push({
      c: { ...unicardMatch.c, target: cap.cap },
      rate: cap.bonusRate,
      room,
      gain: amount === null ? null : Math.min((amount * cap.bonusRate) / 100, remaining),
      full: bonusFull,
      specific: unicardMatch.specific,
    });
    if (!unicardMatch.noBase) {
      flat.push({
        c: {
          ...unicardMatch.c,
          name: bonusFull ? `${unicardMatch.c.name}（加碼已滿）` : unicardMatch.c.name,
          rate: 1,
          rateLabel: '',
        },
        rate: 1,
        room: null,
        gain: amount === null ? null : (amount * 1) / 100,
        full: false,
        specific: false,
      });
    }
  }
  const best = flat.reduce<Part | null>(
    (top, part) =>
      !top || part.rate > top.rate || (part.rate === top.rate && part.specific && !top.specific) ? part : top,
    null,
  );
  const parts = [...(best ? [best] : []), ...capped].sort(
    (a, b) => Number(b.specific) - Number(a.specific) || b.rate - a.rate,
  );
  if (!parts.length && !extras.length) return null;
  const open = parts.filter(part => !part.full);
  const gain = amount === null ? null : round(parts.reduce((sum, part) => sum + (part.gain ?? 0), 0));
  const rate = amount
    ? round(((gain ?? 0) / amount) * 100)
    : round(open.reduce((sum, part) => sum + part.rate, 0));
  const rooms = open.filter(part => part.room !== null && part.specific).map(part => part.room!);
  const lead = open.find(part => part.specific) || open[0] || parts[0];
  return {
    card,
    rate,
    gain,
    parts,
    extras,
    specific: parts.some(part => part.specific) || extras.length > 0,
    room: rooms.length ? Math.min(...rooms) : null,
    label: lead ? lead.c.rateLabel?.trim() || '' : '',
  };
}

export type AdviceState = 'live' | 'spent' | 'conditional';

/**
 * Why a card pays what it does here.
 * spent: every capped offer that applies is used up this period.
 * conditional: the only offers here need a registration or threshold this ledger cannot check.
 */
export function adviceState(a: Advice): AdviceState {
  if (!a.parts.length) return 'conditional';
  return a.parts.every(part => part.full) ? 'spent' : 'live';
}

/** What one purchase earns on a card: its everyday/plan rate, plus the capped offers it counts towards. */
export function purchaseGain(advice: Advice | null, effects: Impact[], amount: number) {
  const effectIds = new Set(effects.map(e => e.c.id));
  const fromAdvice = (advice?.parts || [])
    .filter(part => part.c.kind === 'unlimited' && !effectIds.has(part.c.id))
    .reduce((sum, part) => sum + (part.gain ?? (part.full ? 0 : (amount * part.rate) / 100)), 0);
  const capped = effects.reduce(
    (sum, e) => sum + (e.c.kind === 'reward' ? ((amount - e.lost) * e.c.rate) / 100 : 0),
    0,
  );
  return round(fromAdvice + capped);
}

/** Cards ranked by what this purchase would actually earn right now. */
export function advise(
  data: Ledger,
  query: string,
  amount: number | null,
  on: string,
  index = indexEntriesByCampaign(data.entries),
): Advice[] {
  const results = data.cards
    .map(card => adviseCard(card, data, query, amount, on, index))
    .filter((item): item is Advice => !!item);
  return results.sort(
    (a, b) =>
      (b.gain ?? b.rate) - (a.gain ?? a.rate) ||
      b.rate - a.rate ||
      Number(b.specific) - Number(a.specific) ||
      (b.room ?? Infinity) - (a.room ?? Infinity),
  );
}

/** `guess` is the one merchant offer an unrecognised purchase was put towards, if any. */
export type Suggestion = { ids: string[]; matched: boolean; guess?: string };

/** Offers only for spending abroad, such as 「日本實體」: an unknown merchant is never assumed to be one. */
const abroadOnly = (c: Campaign) => !!c.channels?.length && c.channels.every(isOverseas);
/** Offers reached by paying a certain way, which any merchant may take. */
const paidAnyhow = (c: Campaign) =>
  (c.channels || []).some(channel => /pay|支付|綁卡/.test(normalizeChannel(channel)));

/**
 * Which tracked campaigns a purchase counts towards.
 * A recognised merchant picks its own offers. A purchase counts towards one merchant offer at
 * most, so an unknown note picks the likeliest one: never an offer only for spending abroad
 * (a note naming the place is recognised instead), then one reached by paying with a phone,
 * then the one with the most merchants. Offers for ordinary spending count either way.
 */
export function suggestCampaigns(
  data: Pick<Ledger, 'cards' | 'campaigns'>,
  cardId: string,
  note: string,
  date: string,
): Suggestion {
  const card = data.cards.find(item => item.id === cardId);
  if (!card || !date) return { ids: [], matched: false };
  const live = data.campaigns.filter(
    c => c.cardId === cardId && tracksProgress(c) && range(c, card, date).active,
  );
  const everyday = live.filter(c => scopeApplies(generalScope(c.channels), note));
  const matches = note.trim() ? channelMatcher(note) : null;
  const hits = matches
    ? live.filter(c => generalScope(c.channels) === null && (c.channels || []).some(matches))
    : [];
  if (hits.length) return { ids: [...new Set([...hits, ...everyday].map(c => c.id))], matched: true };
  const guess = live
    .filter(c => c.kind === 'reward' && generalScope(c.channels) === null && !abroadOnly(c))
    .sort(
      (a, b) =>
        Number(paidAnyhow(b)) - Number(paidAnyhow(a)) ||
        (b.channels?.length || 0) - (a.channels?.length || 0) ||
        b.rate - a.rate,
    )[0];
  return guess
    ? { ids: [...new Set([...everyday, guess].map(c => c.id))], matched: false, guess: guess.id }
    : { ids: everyday.map(c => c.id), matched: false };
}

export type Impact = { c: Campaign; before: number; after: number; spendLeft: number | null; lost: number };

/** What logging this purchase does to each campaign it counts towards. */
export function impact(
  data: Pick<Ledger, 'campaigns'>,
  card: Card,
  ids: string[],
  amount: number,
  date: string,
  index: Map<string, Entry[]>,
  editing?: string,
): Impact[] {
  const rows: Impact[] = [];
  for (const c of data.campaigns) {
    if (!ids.includes(c.id) || c.cardId !== card.id) continue;
    const entries = (index.get(c.id) || []).filter(entry => entry.id !== editing);
    const before = progress(c, card, entries, date);
    const next = progress(
      c,
      card,
      [
        ...entries,
        { id: 'next', cardId: card.id, date, amount, note: '', campaignIds: [c.id], reward: null },
      ],
      date,
    );
    const lost =
      c.kind === 'reward' && c.rate > 0 ? Math.max(0, amount - (before.spendRemaining ?? amount)) : 0;
    rows.push({
      c,
      before: before.percent,
      after: next.percent,
      spendLeft: next.spendRemaining,
      lost: round(lost),
    });
  }
  return rows;
}
