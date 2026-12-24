import { type Campaign, type Card, type Entry, type Ledger, addDays, daysBetween, range } from './ledger';
import { normalizeChannel } from './channels';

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

export const UNICARD_PICK_LIMIT = 8;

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

/** UP選 subscription cost in e points (149 in 2026; 199 starting 2027-01; 0 when fee-waiver task is met). */
export function unicardUpFee(month: string, waived = false): number {
  if (waived) return 0;
  return month >= '2027-01' ? 199 : 149;
}

/** 台亞／福懋加油 and 英法德義實體 do not earn the 1% general base; they only receive the 百大 bonus. */
export const unicardLacksGeneralBase = (name: string) => /台亞|福懋|英法德義/.test(name);
const lacksGeneralBase = unicardLacksGeneralBase;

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

// ── Monthly plan optimizer ───────────────────────────────────────────────────

/**
 * Canonical 百大 merchant slot for 任意選 (8-merchant limit).
 * Branches, apps and sub-brands under the same E.Sun 百大 slot merge into one merchant.
 */
const CANONICAL_RULES: readonly [RegExp, string][] = [
  [/玉山wallet電子支付|twqr|台灣pay|台北捷運乘車碼/i, '玉山Wallet'],
  [/^momo|富昇旅行社/i, 'momo'],
  [/淘寶/i, '淘寶網'],
  [/coupang|酷澎/i, 'Coupang酷澎'],
  [/新光三越|skm|diamond\s*towers/i, '新光三越'],
  [/sogo|garden\s*city/i, '遠東SOGO'],
  [/big\s*city|遠東巨城/i, '遠東巨城'],
  [/遠東百貨|遠百|大遠百/i, '遠東百貨'],
  [/漢神/i, '漢神百貨'],
  [/微風/i, '微風百貨'],
  [/誠品/i, '誠品生活'],
  [/統一時代|dream\s*plaza/i, '統一時代百貨'],
  [/萬家福|樂家康|家樂福/i, '萬家福／樂家康'],
  [/中油/i, '台灣中油'],
  [/55688|台灣大車隊/i, '台灣大車隊 55688'],
  [/^[台臺]鐵$/i, '台鐵'],
  [/台塑石油|台亞|福懋/i, '台塑石油PAY'],
  [/^apple/i, 'Apple直營店'],
  [/小米/i, '小米台灣'],
  [/tesla|特斯拉/i, 'Tesla'],
  [/愛心捐款|基金會$|協會$/i, '愛心捐款'],
];

export function canonicalUnicardMerchant(channel: string): string {
  const trimmed = channel.trim();
  for (const [pattern, name] of CANONICAL_RULES) {
    if (pattern.test(trimmed)) return name;
  }
  return trimmed;
}

/**
 * Shorthand aliases for spending notes → normalized tokens present in Unicard's 百大 channels.
 * Unlike offer-search categories, these never expand a broad word like 「網購」 into a specific store.
 */
const MERCHANT_ALIASES: readonly { noteTerms: readonly string[]; channelMatcher: RegExp }[] = [
  { noteTerms: ['蝦皮', 'shopee'], channelMatcher: /蝦皮/ },
  { noteTerms: ['momo'], channelMatcher: /momo/ },
  { noteTerms: ['酷澎', 'coupang'], channelMatcher: /酷澎|coupang/ },
  { noteTerms: ['淘寶', 'taobao'], channelMatcher: /淘寶/ },
  { noteTerms: ['家樂福', 'carrefour', '萬家福', '樂家康'], channelMatcher: /萬家福|樂家康/ },
  { noteTerms: ['屈臣氏', 'watsons'], channelMatcher: /屈臣氏/ },
  { noteTerms: ['康是美', 'cosmed'], channelMatcher: /康是美/ },
  { noteTerms: ['uniqlo', '優衣庫'], channelMatcher: /uniqlo/ },
  { noteTerms: ['ubereats', '優食'], channelMatcher: /ubereats/ },
  { noteTerms: ['foodpanda', '熊貓'], channelMatcher: /foodpanda/ },
  { noteTerms: ['王品', '瘋pay'], channelMatcher: /王品/ },
  { noteTerms: ['linepay'], channelMatcher: /linepay/ },
  { noteTerms: ['街口', 'jkopay'], channelMatcher: /街口/ },
  { noteTerms: ['全支付', 'pxpay'], channelMatcher: /全支付/ },
  { noteTerms: ['悠遊付'], channelMatcher: /悠遊付/ },
  { noteTerms: ['全盈', '全盈pay', '全盈+pay'], channelMatcher: /全盈/ },
  { noteTerms: ['ipassmoney', '一卡通money'], channelMatcher: /ipassmoney/ },
  { noteTerms: ['icashpay'], channelMatcher: /icashpay/ },
  { noteTerms: ['支付寶', 'alipay'], channelMatcher: /支付寶/ },
  { noteTerms: ['玉山wallet', 'twqr', '台灣pay'], channelMatcher: /玉山wallet/ },
  { noteTerms: ['中油', '中油pay'], channelMatcher: /中油/ },
  { noteTerms: ['台亞'], channelMatcher: /台亞/ },
  { noteTerms: ['福懋'], channelMatcher: /福懋/ },
  { noteTerms: ['台塑石油', '台塑'], channelMatcher: /台塑石油/ },
  { noteTerms: ['55688', '台灣大車隊'], channelMatcher: /55688|台灣大車隊/ },
  { noteTerms: ['高鐵', 'thsr'], channelMatcher: /高鐵/ },
  { noteTerms: ['台鐵', '臺鐵'], channelMatcher: /[台臺]鐵/ },
  { noteTerms: ['新光三越', 'skm'], channelMatcher: /新光三越|skm/ },
  { noteTerms: ['sogo', '遠東sogo'], channelMatcher: /sogo/ },
  { noteTerms: ['遠百', '大遠百', '遠東百貨'], channelMatcher: /遠百|遠東百貨/ },
  { noteTerms: ['巨城', 'bigcity'], channelMatcher: /巨城/ },
  { noteTerms: ['微風'], channelMatcher: /微風/ },
  { noteTerms: ['漢神'], channelMatcher: /漢神/ },
  { noteTerms: ['誠品'], channelMatcher: /誠品/ },
  { noteTerms: ['三井', 'mitsui'], channelMatcher: /三井/ },
  { noteTerms: ['lalaport'], channelMatcher: /lalaport/ },
  { noteTerms: ['華泰', '華泰名品城'], channelMatcher: /華泰/ },
  { noteTerms: ['環球購物', 'globalmall'], channelMatcher: /環球購物|globalmall/ },
  { noteTerms: ['台北101'], channelMatcher: /台北101/ },
  { noteTerms: ['華航', '中華航空'], channelMatcher: /中華航空/ },
  { noteTerms: ['長榮', '長榮航空'], channelMatcher: /長榮航空/ },
  { noteTerms: ['虎航', '台灣虎航'], channelMatcher: /台灣虎航/ },
  { noteTerms: ['日航', '日本航空', 'jal'], channelMatcher: /日本航空/ },
  { noteTerms: ['樂桃'], channelMatcher: /樂桃/ },
  { noteTerms: ['酷航'], channelMatcher: /酷航/ },
  { noteTerms: ['tripcom'], channelMatcher: /tripcom/ },
  { noteTerms: ['booking'], channelMatcher: /booking/ },
  { noteTerms: ['agoda'], channelMatcher: /agoda/ },
  { noteTerms: ['klook'], channelMatcher: /klook/ },
  { noteTerms: ['kkday'], channelMatcher: /kkday/ },
  { noteTerms: ['雄獅'], channelMatcher: /雄獅/ },
  { noteTerms: ['可樂旅遊'], channelMatcher: /可樂旅遊/ },
  { noteTerms: ['東南旅遊'], channelMatcher: /東南旅遊/ },
  { noteTerms: ['apple', '蘋果直營'], channelMatcher: /apple/ },
  { noteTerms: ['小米', 'xiaomi'], channelMatcher: /小米/ },
  { noteTerms: ['威秀'], channelMatcher: /威秀/ },
  { noteTerms: ['國賓影城'], channelMatcher: /國賓影城/ },
  { noteTerms: ['秀泰影城'], channelMatcher: /秀泰影城/ },
  { noteTerms: ['錢櫃'], channelMatcher: /錢櫃/ },
  { noteTerms: ['好樂迪'], channelMatcher: /好樂迪/ },
  { noteTerms: ['tesla', '特斯拉'], channelMatcher: /tesla|特斯拉/ },
  // Overseas physical spending: match only 「*實體」 so 「東京拉麵」 never matches 「日本航空」.
  {
    noteTerms: ['日本', '東京', '大阪', '京都', '福岡', '沖繩', '北海道', '名古屋', '日幣', '日圓'],
    channelMatcher: /^日本實體$/,
  },
  { noteTerms: ['韓國', '首爾', '釜山', '濟州', '韓元', '韓幣', '韓圜'], channelMatcher: /^韓國實體$/ },
  { noteTerms: ['泰國', '曼谷', '清邁', '普吉', '泰銖'], channelMatcher: /^泰國實體$/ },
  { noteTerms: ['越南', '河內', '胡志明', '峴港'], channelMatcher: /^越南實體$/ },
  { noteTerms: ['新加坡'], channelMatcher: /^新加坡實體$/ },
  { noteTerms: ['馬來西亞', '吉隆坡'], channelMatcher: /^馬來西亞實體$/ },
  { noteTerms: ['菲律賓', '馬尼拉', '宿霧'], channelMatcher: /^菲律賓實體$/ },
  { noteTerms: ['中國', '上海', '北京', '深圳', '廣州'], channelMatcher: /^中國實體$/ },
  { noteTerms: ['香港'], channelMatcher: /^香港實體$/ },
  { noteTerms: ['澳門'], channelMatcher: /^澳門實體$/ },
  { noteTerms: ['美國', '紐約', '洛杉磯', '舊金山', '西雅圖'], channelMatcher: /^美國實體$/ },
  { noteTerms: ['加拿大', '溫哥華', '多倫多'], channelMatcher: /^加拿大實體$/ },
  { noteTerms: ['澳洲', '雪梨', '墨爾本'], channelMatcher: /^澳洲實體$/ },
  { noteTerms: ['紐西蘭', '奧克蘭'], channelMatcher: /^紐西蘭實體$/ },
  { noteTerms: ['英國', '倫敦'], channelMatcher: /^英國實體$/ },
  { noteTerms: ['法國', '巴黎'], channelMatcher: /^法國實體$/ },
  { noteTerms: ['德國', '柏林', '慕尼黑', '法蘭克福'], channelMatcher: /^德國實體$/ },
  { noteTerms: ['義大利', '羅馬', '米蘭', '威尼斯'], channelMatcher: /^義大利實體$/ },
];

export type UnicardMerchantMatch = {
  merchant: string;
  channel: string;
  category: string;
  noBase: boolean;
};

/**
 * Matches a single spending note to the most specific active Unicard 百大 channel.
 * Direct/longer channel matches beat shorter substrings (e.g. 「Uber Eats」 beats 「Uber」;
 * 「日本航空」 beats 「日本實體」).
 */
export function matchUnicardMerchant(
  note: string,
  activeHundredCampaigns: readonly Campaign[],
): UnicardMerchantMatch | null {
  const whole = normalizeChannel(note);
  if (!whole) return null;

  let best: { score: number; match: UnicardMerchantMatch } | null = null;
  const consider = (score: number, c: Campaign, channel: string) => {
    if (!best || score > best.score) {
      best = {
        score,
        match: {
          merchant: canonicalUnicardMerchant(channel),
          channel,
          category: c.name,
          noBase: lacksGeneralBase(c.name),
        },
      };
    }
  };

  for (const c of activeHundredCampaigns) {
    for (const channel of c.channels || []) {
      const norm = normalizeChannel(channel);
      if (!norm) continue;
      if (norm === whole) {
        consider(1000 + norm.length, c, channel);
        continue;
      }
      if (norm.length >= 2 && whole.includes(norm)) {
        consider(800 + norm.length, c, channel);
        continue;
      }
      if (whole.length >= 2 && norm.includes(whole)) {
        consider(600 + whole.length, c, channel);
        continue;
      }
      for (const alias of MERCHANT_ALIASES) {
        if (!alias.channelMatcher.test(norm)) continue;
        for (const term of alias.noteTerms) {
          if (whole === term || (term.length >= 2 && whole.includes(term))) {
            consider(400 + term.length, c, channel);
          }
        }
      }
    }
  }

  return best ? (best as { score: number; match: UnicardMerchantMatch }).match : null;
}

export type UnicardMerchantSummary = {
  merchant: string;
  category: string;
  amount: number;
  count: number;
  picked: boolean;
  noBase: boolean;
};

export type UnicardPlanResult = {
  plan: UnicardPlan;
  label: string;
  eligibleSpend: number;
  bonus: number;
  bonusUncapped: number;
  cap: number;
  fee: number;
  netBonus: number;
  netTotal: number;
  capped: boolean;
  spendRoom: number;
  diffFromBest: number;
};

export type UnicardMonthAnalysis = {
  month: string;
  entryCount: number;
  totalSpend: number;
  hundredSpend: number;
  unmatchedSpend: number;
  basePoints: number;
  merchants: UnicardMerchantSummary[];
  unmatchedEntries: Entry[];
  plans: Record<UnicardPlan, UnicardPlanResult>;
  bestPlan: UnicardPlan;
  currentPlan: UnicardPlan;
  gainOverCurrent: number;
  upFee: number;
  upBreakEvenExtra: number | null;
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const round1 = (n: number) => Math.round((n + Number.EPSILON) * 10) / 10;

const TIE_ORDER: Record<UnicardPlan, number> = { simple: 0, pick: 1, up: 2 };

/**
 * Analyzes one calendar month of Unicard spending to find the optimal plan
 * (簡單選 vs 任意選 top 8 merchants vs UP選 after subscription fee).
 */
export function analyzeUnicardMonth(
  data: Pick<Ledger, 'campaigns' | 'entries'>,
  card: Card,
  on: string,
  options: { upFeeWaived?: boolean } = {},
): UnicardMonthAnalysis {
  const month = on.slice(0, 7);
  const upFee = unicardUpFee(month, !!options.upFeeWaived);
  const hundredCampaigns = data.campaigns.filter(c => c.cardId === card.id && isUnicardHundredCampaign(c));
  const entries = data.entries
    .filter(e => e.cardId === card.id && e.date.slice(0, 7) === month)
    .sort((a, b) => b.date.localeCompare(a.date));

  const merchantMap = new Map<
    string,
    { merchant: string; category: string; cents: number; count: number; noBase: boolean }
  >();
  const unmatchedEntries: Entry[] = [];

  let totalCents = 0;
  let hundredCents = 0;
  let baseEligibleCents = 0;

  for (const e of entries) {
    const amtCents = Math.round(e.amount * 100);
    totalCents += amtCents;
    const activeOnDate = hundredCampaigns.filter(c => range(c, card, e.date).active);
    const hit = matchUnicardMerchant(e.note, activeOnDate);
    if (hit) {
      hundredCents += amtCents;
      if (!hit.noBase) baseEligibleCents += amtCents;
      const prev = merchantMap.get(hit.merchant);
      if (prev) {
        prev.cents += amtCents;
        prev.count += 1;
        prev.noBase = prev.noBase && hit.noBase;
      } else {
        merchantMap.set(hit.merchant, {
          merchant: hit.merchant,
          category: hit.category,
          cents: amtCents,
          count: 1,
          noBase: hit.noBase,
        });
      }
    } else {
      unmatchedEntries.push(e);
      baseEligibleCents += amtCents;
    }
  }

  const sortedMerchants = [...merchantMap.values()].sort(
    (a, b) => b.cents - a.cents || a.merchant.localeCompare(b.merchant, 'zh-Hant'),
  );
  const merchants: UnicardMerchantSummary[] = sortedMerchants.map((m, i) => ({
    merchant: m.merchant,
    category: m.category,
    amount: m.cents / 100,
    count: m.count,
    picked: i < UNICARD_PICK_LIMIT,
    noBase: m.noBase,
  }));

  const totalSpend = totalCents / 100;
  const hundredSpend = hundredCents / 100;
  const unmatchedSpend = (totalCents - hundredCents) / 100;
  const pickedSpend = sortedMerchants.slice(0, UNICARD_PICK_LIMIT).reduce((s, m) => s + m.cents, 0) / 100;
  const basePoints = round1(baseEligibleCents / 100 / 100);

  const buildResult = (plan: UnicardPlan, eligibleSpend: number, fee: number): UnicardPlanResult => {
    const meta = unicardPlanMeta(plan);
    const bonusUncapped = round1((eligibleSpend * meta.bonus) / 100);
    const bonus = round1(Math.min(bonusUncapped, meta.cap));
    const netBonus = round1(bonus - fee);
    const netTotal = round1(basePoints + netBonus);
    const capped = bonusUncapped >= meta.cap && meta.cap > 0;
    const spendRoom = capped ? 0 : Math.floor(((meta.cap - bonus) / meta.bonus) * 100);
    return {
      plan,
      label: meta.label,
      eligibleSpend,
      bonus,
      bonusUncapped,
      cap: meta.cap,
      fee,
      netBonus,
      netTotal,
      capped,
      spendRoom,
      diffFromBest: 0,
    };
  };

  const simple = buildResult('simple', hundredSpend, 0);
  const pick = buildResult('pick', pickedSpend, 0);
  const up = buildResult('up', hundredSpend, upFee);

  const all = [simple, pick, up];
  const winner = [...all].sort((a, b) => b.netBonus - a.netBonus || TIE_ORDER[a.plan] - TIE_ORDER[b.plan])[0];
  for (const r of all) {
    r.diffFromBest = round1(r.netBonus - winner.netBonus);
  }

  const plans: Record<UnicardPlan, UnicardPlanResult> = { simple, pick, up };
  const currentPlan = unicardPlan(card);
  const gainOverCurrent = round1(Math.max(0, winner.netBonus - plans[currentPlan].netBonus));

  // Compute how much extra 百大 spend (assumed on a top-8 merchant) is needed for UP選 to beat free plans.
  let upBreakEvenExtra: number | null = null;
  if (winner.plan !== 'up' && upFee > 0) {
    const upBeatsFree = (extra: number) => {
      const upNet = Math.min(((hundredSpend + extra) * 3.5) / 100, 5000) - upFee;
      const freeBest = Math.max(
        Math.min(((hundredSpend + extra) * 2) / 100, 1000),
        Math.min(((pickedSpend + extra) * 2.5) / 100, 1000),
      );
      return round2(upNet - freeBest) > 0;
    };
    const maxExtra = Math.ceil((5000 / 3.5) * 100);
    if (upBeatsFree(maxExtra)) {
      let lo = 1;
      let hi = maxExtra;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (upBeatsFree(mid)) hi = mid;
        else lo = mid + 1;
      }
      upBreakEvenExtra = lo;
    }
  }

  return {
    month,
    entryCount: entries.length,
    totalSpend,
    hundredSpend,
    unmatchedSpend,
    basePoints,
    merchants,
    unmatchedEntries,
    plans,
    bestPlan: winner.plan,
    currentPlan,
    gainOverCurrent,
    upFee,
    upBreakEvenExtra,
  };
}

export type UnicardCapStatus = {
  plan: UnicardPlan;
  label: string;
  bonusRate: number;
  totalRate: number;
  cap: number;
  start: string;
  end: string;
  resetsOn: string;
  spend: number;
  value: number;
  earned: number;
  remaining: number;
  over: number;
  percent: number;
  spendLimit: number;
  spendRemaining: number;
  status: 'open' | 'near' | 'full';
  days: number;
};

/**
 * Shared monthly 百大 bonus cap status for Unicard under its active plan:
 * - 簡單選: 2% bonus (3% total), cap 1,000 pts (~NT$ 50,000)
 * - 任意選: 2.5% bonus (3.5% total), cap 1,000 pts (~NT$ 40,000 across top 8 merchants)
 * - UP選: 3.5% bonus (4.5% total), cap 5,000 pts (~NT$ 142,857)
 */
export function unicardCapProgress(
  data: Pick<Ledger, 'campaigns' | 'entries'>,
  card: Card,
  on: string,
  excludeEntryId?: string,
): UnicardCapStatus {
  const [y, m] = on.split('-').map(Number);
  const start = `${y}-${String(m).padStart(2, '0')}-01`;
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const resetsOn = addDays(end, 1);
  const days = Math.max(0, daysBetween(on, end) + 1);

  const filtered = excludeEntryId
    ? { campaigns: data.campaigns, entries: data.entries.filter(e => e.id !== excludeEntryId) }
    : data;
  const analysis = analyzeUnicardMonth(filtered, card, on);
  const plan = analysis.currentPlan;
  const meta = unicardPlanMeta(plan);
  const res = analysis.plans[plan];

  const remaining = round1(Math.max(0, res.cap - res.bonus));
  const over =
    res.bonusUncapped > res.cap ? Math.floor(((res.bonusUncapped - res.cap) / meta.bonus) * 100) : 0;
  const percent = res.cap > 0 ? Math.min(100, Math.max(0, (res.bonusUncapped / res.cap) * 100)) : 0;
  const spendLimit = Math.floor((res.cap / meta.bonus) * 100);
  const spendRemaining = res.capped ? 0 : Math.floor(((res.cap - res.bonus) / meta.bonus) * 100);
  const status: UnicardCapStatus['status'] = remaining <= 0 ? 'full' : percent >= 80 ? 'near' : 'open';

  return {
    plan,
    label: meta.label,
    bonusRate: meta.bonus,
    totalRate: meta.total,
    cap: res.cap,
    start,
    end,
    resetsOn,
    spend: res.eligibleSpend,
    value: res.bonusUncapped,
    earned: res.bonus,
    remaining,
    over,
    percent,
    spendLimit,
    spendRemaining,
    status,
    days,
  };
}

export function unicardActiveHundredCampaigns(
  data: Pick<Ledger, 'campaigns'>,
  card: Card,
  on: string,
): Campaign[] {
  return data.campaigns.filter(
    c => c.cardId === card.id && isUnicardHundredCampaign(c) && range(c, card, on).active,
  );
}
