import type { Campaign, Card, Ledger } from './ledger';

export type UnicardPlan = 'simple' | 'pick' | 'up';

export type UnicardPlanMeta = {
  id: UnicardPlan;
  label: string;
  /** Bonus % on top of 1% base (also the total % for categories without the 1% base). */
  bonus: number;
  /** Total % on standard 百大 merchants (1% base + bonus). */
  total: number;
  /** Monthly bonus cap in e points across all 百大 categories. */
  cap: number;
  summary: string;
};

export const UNICARD_PLANS: readonly UnicardPlanMeta[] = [
  {
    id: 'simple',
    label: '簡單選',
    bonus: 2,
    total: 3,
    cap: 1000,
    summary: '免費免切換，全百大最高 3%（月加碼上限 1,000 點，約刷 5 萬）',
  },
  {
    id: 'pick',
    label: '任意選',
    bonus: 2.5,
    total: 3.5,
    cap: 1000,
    summary: '免費任選 8 家最高 3.5%（每月可換 30 次，月加碼上限 1,000 點，約刷 4 萬）',
  },
  {
    id: 'up',
    label: 'UP選',
    bonus: 3.5,
    total: 4.5,
    cap: 5000,
    summary: '全百大最高 4.5%（月加碼上限 5,000 點；2027 起月費 199 點，或上月刷 3 萬＋資產 30 萬免點）',
  },
];

const BY_ID = new Map<UnicardPlan, UnicardPlanMeta>(UNICARD_PLANS.map(p => [p.id, p]));

export function isUnicard(card: Pick<Card, 'name' | 'catalogId'>): boolean {
  return card.catalogId === 'esun-unicard' || /unicard/i.test(card.name);
}

/** Never defaults to the paid UP選 tier; falls back to the free 簡單選 tier. */
export function unicardPlan(card: Pick<Card, 'plan'>): UnicardPlan {
  if (card.plan === 'simple' || card.plan === 'pick' || card.plan === 'up') return card.plan;
  return 'simple';
}

export function unicardPlanMeta(plan: UnicardPlan): UnicardPlanMeta {
  return BY_ID.get(plan) || UNICARD_PLANS[0];
}

export function isUnicardHundredCampaign(c: Pick<Campaign, 'kind' | 'name'>): boolean {
  return c.kind === 'unlimited' && /^(?:百大|UP選)｜/.test(c.name);
}

/** 台亞／福懋加油 and 英法德義實體 do not earn the 1% general base; they only receive the 百大 bonus. */
const lacksGeneralBase = (name: string) => /台亞|福懋|英法德義/.test(name);

const REGISTRATION_LABEL: Record<UnicardPlan, string> = {
  simple: '簡單選免月費・月加碼限1,000',
  pick: '任意選免月費・任選8家',
  up: 'UP選月費199點・月加碼限5,000',
};

/** Returns a campaign adjusted to the card's active Unicard plan; untouched for other cards/offers. */
export function effectiveCampaign(c: Campaign, card: Pick<Card, 'name' | 'catalogId' | 'plan'>): Campaign {
  if (!isUnicard(card) || !isUnicardHundredCampaign(c)) return c;
  const meta = unicardPlanMeta(unicardPlan(card));
  const noBase = lacksGeneralBase(c.name);
  const rate = noBase ? meta.bonus : meta.total;
  const rateLabel = noBase ? `${rate}%・${meta.label}（無基本1%）` : `${rate}%・${meta.label}`;
  return {
    ...c,
    rate,
    rateLabel,
    ...(c.registration ? { registration: { ...c.registration, label: REGISTRATION_LABEL[meta.id] } } : {}),
  };
}

/** Projects a ledger so Unicard 百大 campaigns reflect the card's selected plan. */
export function applyCardPlans(data: Ledger): Ledger {
  const unicards = new Map(data.cards.filter(isUnicard).map(c => [c.id, c]));
  if (!unicards.size) return data;
  return {
    ...data,
    campaigns: data.campaigns.map(c => {
      const card = unicards.get(c.cardId);
      return card ? effectiveCampaign(c, card) : c;
    }),
  };
}
