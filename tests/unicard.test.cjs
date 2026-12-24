const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const previous = require.extensions['.ts'];
require.extensions['.ts'] = (module, path) =>
  module._compile(
    ts.transpileModule(fs.readFileSync(path, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    path,
  );

const { advise, purchaseGain } = require('../lib/advise.ts');
const {
  analyzeUnicardMonth,
  applyCardPlans,
  canonicalUnicardMerchant,
  effectiveCampaign,
  isUnicard,
  matchUnicardMerchant,
  unicardCapProgress,
  unicardPlan,
  unicardUpFee,
} = require('../lib/unicard.ts');
require.extensions['.ts'] = previous;

const on = '2027-01-15';

const sampleLedger = plan => ({
  cards: [
    {
      id: 'uni',
      name: 'Unicard',
      bank: '玉山銀行',
      closeDay: 15,
      color: '#2563eb',
      lookupOnly: true,
      ...(plan ? { plan } : {}),
    },
    {
      id: 'richart',
      name: 'Richart',
      bank: '台新銀行',
      closeDay: 15,
      color: '#2563eb',
      lookupOnly: true,
    },
  ],
  campaigns: [
    {
      id: 'u-ecom',
      cardId: 'uni',
      name: '百大｜電商平台',
      kind: 'unlimited',
      period: 'month',
      target: 0,
      rate: 3,
      rateLabel: '3%・簡單選',
      start: '2026-07-01',
      end: '2027-06-30',
      notes: '',
      channels: ['蝦皮購物', 'momo購物網'],
      registration: { type: 'setup', label: 'old', details: '' },
    },
    {
      id: 'u-eu',
      cardId: 'uni',
      name: '百大｜英法德義實體（無基本1%）',
      kind: 'unlimited',
      period: 'month',
      target: 0,
      rate: 2,
      start: '2026-07-01',
      end: '2027-06-30',
      notes: '',
      channels: ['法國實體'],
    },
    {
      id: 'u-bonus',
      cardId: 'uni',
      name: '台灣中油直營站｜月滿3,000登錄加碼3%',
      kind: 'reward',
      period: 'month',
      target: 100,
      rate: 3,
      queryOnly: true,
      start: '2027-01-01',
      end: '2027-06-30',
      notes: '',
      channels: ['中油'],
    },
    {
      id: 'r-digi',
      cardId: 'richart',
      name: '數趣刷',
      kind: 'unlimited',
      period: 'month',
      target: 0,
      rate: 3.3,
      start: '2026-07-01',
      end: '2027-12-31',
      notes: '',
      channels: ['蝦皮'],
    },
  ],
  entries: [],
});

test('Unicard defaults to the free simple plan (3%), never paid UP選', () => {
  const data = sampleLedger(undefined);
  assert.equal(isUnicard(data.cards[0]), true);
  assert.equal(unicardPlan(data.cards[0]), 'simple');

  const ranked = advise(data, '蝦皮', 1000, on);
  assert.equal(ranked[0].card.id, 'richart');
  assert.equal(ranked[0].rate, 3.3);
  assert.equal(ranked[1].card.id, 'uni');
  assert.equal(ranked[1].rate, 3);
  assert.equal(ranked[1].gain, 30);
});

test('switching Unicard to 任意選 (3.5%) or UP選 (4.5%) re-ranks offers dynamically', () => {
  const pickRanked = advise(sampleLedger('pick'), '蝦皮', 1000, on);
  assert.equal(pickRanked[0].card.id, 'uni');
  assert.equal(pickRanked[0].rate, 3.5);
  assert.equal(pickRanked[0].gain, 35);

  const upRanked = advise(sampleLedger('up'), '蝦皮', 1000, on);
  assert.equal(upRanked[0].card.id, 'uni');
  assert.equal(upRanked[0].rate, 4.5);
  assert.equal(upRanked[0].gain, 45);
});

test('no-base categories (英法德義 / 台亞福懋) adjust to 2% / 2.5% / 3.5% without touching non-百大 offers', () => {
  for (const [plan, expected] of [
    ['simple', 2],
    ['pick', 2.5],
    ['up', 3.5],
  ]) {
    const projected = applyCardPlans(sampleLedger(plan));
    const eu = projected.campaigns.find(c => c.id === 'u-eu');
    const bonus = projected.campaigns.find(c => c.id === 'u-bonus');
    assert.equal(eu.rate, expected);
    assert.equal(bonus.rate, 3);
  }
});

test('legacy UP選｜ campaign names also obey the card plan', () => {
  const card = { name: 'Unicard（UP選）', plan: 'simple' };
  const c = effectiveCampaign(
    {
      id: 'x',
      cardId: 'u',
      name: 'UP選｜電商平台',
      kind: 'unlimited',
      period: 'month',
      target: 0,
      rate: 4.5,
      start: '',
      end: '',
      notes: '',
    },
    card,
  );
  assert.equal(c.rate, 3);
  assert.equal(c.rateLabel, '3%・簡單選');
});

const fullHundredLedger = (entries, plan = 'simple') => ({
  cards: [
    {
      id: 'uni',
      name: 'Unicard',
      bank: '玉山銀行',
      closeDay: 15,
      color: '#2563eb',
      lookupOnly: false,
      plan,
    },
    {
      id: 'other',
      name: 'Sports',
      bank: '永豐',
      closeDay: 20,
      color: '#111111',
    },
  ],
  campaigns: [
    {
      id: 'pay-2026',
      cardId: 'uni',
      name: '百大｜行動支付',
      kind: 'unlimited',
      period: 'month',
      target: 0,
      rate: 3,
      start: '2026-07-01',
      end: '2026-12-31',
      notes: '',
      channels: ['LINE Pay', '街口支付', '全支付', '玉山Wallet電子支付', 'TWQR（玉山Wallet電子支付）'],
    },
    {
      id: 'pay-2027',
      cardId: 'uni',
      name: '百大｜行動支付（2027）',
      kind: 'unlimited',
      period: 'month',
      target: 0,
      rate: 3,
      start: '2027-01-01',
      end: '2027-06-30',
      notes: '',
      channels: ['LINE Pay', '全支付', '玉山Wallet電子支付'],
    },
    {
      id: 'ecom',
      cardId: 'uni',
      name: '百大｜電商平台',
      kind: 'unlimited',
      period: 'month',
      target: 0,
      rate: 3,
      start: '2026-07-01',
      end: '2027-06-30',
      notes: '',
      channels: ['momo購物網', 'momo APP', '蝦皮購物', '淘寶網', 'Coupang酷澎'],
    },
    {
      id: 'dept',
      cardId: 'uni',
      name: '百大｜國內百貨',
      kind: 'unlimited',
      period: 'month',
      target: 0,
      rate: 3,
      start: '2026-07-01',
      end: '2027-06-30',
      notes: '',
      channels: [
        '新光三越百貨',
        '新光三越台北信義新天地',
        'skm pay',
        '遠東SOGO',
        '誠品生活',
        '微風百貨',
        '三井OUTLET',
        'LaLaport',
      ],
    },
    {
      id: 'life-2026',
      cardId: 'uni',
      name: '百大｜生活採買',
      kind: 'unlimited',
      period: 'month',
      target: 0,
      rate: 3,
      start: '2026-07-01',
      end: '2026-12-31',
      notes: '',
      channels: ['萬家福', '屈臣氏', '康是美', 'UNIQLO', 'NET'],
    },
    {
      id: 'life-2027',
      cardId: 'uni',
      name: '百大｜生活採買（2027）',
      kind: 'unlimited',
      period: 'month',
      target: 0,
      rate: 3,
      start: '2027-01-01',
      end: '2027-06-30',
      notes: '',
      channels: ['萬家福', '康是美', 'UNIQLO', 'NET', '美廉社'],
    },
    {
      id: 'dining',
      cardId: 'uni',
      name: '百大｜餐飲美食',
      kind: 'unlimited',
      period: 'month',
      target: 0,
      rate: 3,
      start: '2026-07-01',
      end: '2027-06-30',
      notes: '',
      channels: ['Uber Eats', 'foodpanda', '王品瘋Pay'],
    },
    {
      id: 'trans',
      cardId: 'uni',
      name: '百大｜加油交通',
      kind: 'unlimited',
      period: 'month',
      target: 0,
      rate: 3,
      start: '2026-07-01',
      end: '2027-06-30',
      notes: '',
      channels: ['台灣中油直營店', '高鐵', '台鐵', 'Uber'],
    },
    {
      id: 'nobase-gas',
      cardId: 'uni',
      name: '百大｜台亞／福懋加油（無基本1%）',
      kind: 'unlimited',
      period: 'month',
      target: 0,
      rate: 2,
      start: '2026-07-01',
      end: '2027-06-30',
      notes: '',
      channels: ['台亞加油站（台塑石油PAY）', '福懋加油站（台塑石油PAY）'],
    },
    {
      id: 'travel',
      cardId: 'uni',
      name: '百大｜航空旅遊',
      kind: 'unlimited',
      period: 'month',
      target: 0,
      rate: 3,
      start: '2026-07-01',
      end: '2027-06-30',
      notes: '',
      channels: ['日本航空', 'Agoda', 'Klook'],
    },
    {
      id: 'overseas',
      cardId: 'uni',
      name: '百大｜國外實體',
      kind: 'unlimited',
      period: 'month',
      target: 0,
      rate: 3,
      start: '2026-07-01',
      end: '2027-06-30',
      notes: '',
      channels: ['日本實體', '韓國實體'],
    },
    {
      id: 'eu',
      cardId: 'uni',
      name: '百大｜英法德義實體（無基本1%）',
      kind: 'unlimited',
      period: 'month',
      target: 0,
      rate: 2,
      start: '2026-07-01',
      end: '2027-06-30',
      notes: '',
      channels: ['英國實體', '法國實體'],
    },
  ],
  entries,
});

test('merchant matching distinguishes specific stores and canonicalizes branches', () => {
  const data = fullHundredLedger([]);
  const active = data.campaigns.filter(c => c.start <= '2027-01-15' && c.end >= '2027-01-15');

  assert.equal(matchUnicardMerchant('Uber Eats 午餐', active)?.merchant, 'Uber Eats');
  assert.equal(matchUnicardMerchant('Uber 計程車', active)?.merchant, 'Uber');
  assert.equal(matchUnicardMerchant('日本航空 機票', active)?.merchant, '日本航空');
  assert.equal(matchUnicardMerchant('東京拉麵', active)?.merchant, '日本實體');
  assert.equal(matchUnicardMerchant('新光三越台北信義新天地', active)?.merchant, '新光三越');
  assert.equal(matchUnicardMerchant('skm pay', active)?.merchant, '新光三越');
  assert.equal(matchUnicardMerchant('Momo 買咖啡豆', active)?.merchant, 'momo');
  assert.equal(matchUnicardMerchant('家樂福採買', active)?.merchant, '萬家福／樂家康');
  assert.equal(matchUnicardMerchant('三井 outlet', active)?.merchant, '三井OUTLET');
  assert.equal(matchUnicardMerchant('LaLaport', active)?.merchant, 'LaLaport');
  assert.equal(matchUnicardMerchant('網購', active), null);
  assert.equal(canonicalUnicardMerchant('momo電視購物'), 'momo');
});

test('moderate spend within 8 merchants recommends 任意選 and calculates UP break-even', () => {
  const data = fullHundredLedger([
    {
      id: '1',
      cardId: 'uni',
      date: '2027-01-05',
      amount: 5000,
      note: '蝦皮購物',
      campaignIds: [],
      reward: null,
    },
    {
      id: '2',
      cardId: 'uni',
      date: '2027-01-10',
      amount: 3000,
      note: 'LINE Pay 聚餐',
      campaignIds: [],
      reward: null,
    },
    {
      id: '3',
      cardId: 'uni',
      date: '2027-01-12',
      amount: 2000,
      note: 'momo APP',
      campaignIds: [],
      reward: null,
    },
    // Different card & different month must be ignored.
    {
      id: '4',
      cardId: 'other',
      date: '2027-01-12',
      amount: 90000,
      note: '蝦皮',
      campaignIds: [],
      reward: null,
    },
    {
      id: '5',
      cardId: 'uni',
      date: '2026-12-28',
      amount: 50000,
      note: '蝦皮',
      campaignIds: [],
      reward: null,
    },
  ]);
  const res = analyzeUnicardMonth(data, data.cards[0], '2027-01-25');
  assert.equal(res.entryCount, 3);
  assert.equal(res.hundredSpend, 10000);
  assert.equal(res.upFee, 199);
  assert.equal(res.bestPlan, 'pick');
  assert.equal(res.plans.simple.netBonus, 200);
  assert.equal(res.plans.pick.netBonus, 250);
  assert.equal(res.plans.up.netBonus, 151); // 350 - 199
  assert.equal(res.gainOverCurrent, 50);
  assert.equal(res.upBreakEvenExtra, 9901);
});

test('high spend or waived UP fee recommends UP選, respecting 1,000 vs 5,000 cap', () => {
  const data = fullHundredLedger([
    {
      id: '1',
      cardId: 'uni',
      date: '2027-01-05',
      amount: 45000,
      note: '蝦皮',
      campaignIds: [],
      reward: null,
    },
  ]);
  const paid = analyzeUnicardMonth(data, data.cards[0], '2027-01-20');
  assert.equal(paid.bestPlan, 'up');
  assert.equal(paid.plans.pick.bonus, 1000);
  assert.equal(paid.plans.pick.capped, true);
  assert.equal(paid.plans.up.netBonus, 1376); // 1575 - 199
  assert.equal(paid.upBreakEvenExtra, null);

  const small = fullHundredLedger([
    { id: '1', cardId: 'uni', date: '2027-01-05', amount: 1000, note: '蝦皮', campaignIds: [], reward: null },
  ]);
  const waived = analyzeUnicardMonth(small, small.cards[0], '2027-01-20', { upFeeWaived: true });
  assert.equal(waived.bestPlan, 'up');
  assert.equal(waived.plans.up.fee, 0);
  assert.equal(waived.plans.up.netBonus, 35);
});

test('spread across >8 merchants drops 9th+ for 任意選 and prefers 簡單選 on tie', () => {
  const names = [
    '蝦皮',
    'momo',
    'LINE Pay',
    '全支付',
    'Uber Eats',
    'foodpanda',
    '高鐵',
    '台鐵',
    '康是美',
    'UNIQLO',
  ];
  const entries = names.map((note, i) => ({
    id: String(i),
    cardId: 'uni',
    date: '2027-01-15',
    amount: 500,
    note,
    campaignIds: [],
    reward: null,
  }));
  const data = fullHundredLedger(entries);
  const res = analyzeUnicardMonth(data, data.cards[0], '2027-01-20');
  // 10 merchants * 500 = 5,000 -> simple = 100, pick (top 8 = 4,000) = 100 -> tie prefers simple!
  assert.equal(res.merchants.length, 10);
  assert.equal(res.merchants.filter(m => m.picked).length, 8);
  assert.equal(res.plans.simple.netBonus, 100);
  assert.equal(res.plans.pick.netBonus, 100);
  assert.equal(res.bestPlan, 'simple');
});

test('2026 vs 2027 merchant changes and fee difference apply automatically by entry date', () => {
  assert.equal(unicardUpFee('2026-12'), 149);
  assert.equal(unicardUpFee('2027-01'), 199);

  const entries = [
    {
      id: '1',
      cardId: 'uni',
      date: '2026-12-10',
      amount: 2000,
      note: '屈臣氏',
      campaignIds: [],
      reward: null,
    },
    {
      id: '2',
      cardId: 'uni',
      date: '2026-12-12',
      amount: 2000,
      note: '街口支付',
      campaignIds: [],
      reward: null,
    },
    {
      id: '3',
      cardId: 'uni',
      date: '2027-01-10',
      amount: 2000,
      note: '屈臣氏',
      campaignIds: [],
      reward: null,
    },
    {
      id: '4',
      cardId: 'uni',
      date: '2027-01-12',
      amount: 2000,
      note: '街口支付',
      campaignIds: [],
      reward: null,
    },
  ];
  const data = fullHundredLedger(entries);

  const dec = analyzeUnicardMonth(data, data.cards[0], '2026-12-24');
  assert.equal(dec.upFee, 149);
  assert.equal(dec.hundredSpend, 4000);
  assert.equal(dec.unmatchedEntries.length, 0);

  const jan = analyzeUnicardMonth(data, data.cards[0], '2027-01-24');
  assert.equal(jan.upFee, 199);
  assert.equal(jan.hundredSpend, 0);
  assert.equal(jan.unmatchedEntries.length, 2);
});

test('no-base categories (台亞 / 法國實體) earn bonus without the 1% general base', () => {
  const data = fullHundredLedger([
    {
      id: '1',
      cardId: 'uni',
      date: '2027-01-10',
      amount: 1000,
      note: '台亞加油',
      campaignIds: [],
      reward: null,
    },
    {
      id: '2',
      cardId: 'uni',
      date: '2027-01-11',
      amount: 2000,
      note: '巴黎藥妝',
      campaignIds: [],
      reward: null,
    },
    {
      id: '3',
      cardId: 'uni',
      date: '2027-01-12',
      amount: 1000,
      note: '一般雜支',
      campaignIds: [],
      reward: null,
    },
  ]);
  const res = analyzeUnicardMonth(data, data.cards[0], '2027-01-20');
  assert.equal(res.hundredSpend, 3000);
  assert.equal(res.unmatchedSpend, 1000);
  // Only the NT$ 1,000 general entry earns the 1% base = 10 pts.
  assert.equal(res.basePoints, 10);
  assert.equal(res.plans.pick.bonus, 75);
  assert.equal(res.plans.pick.netTotal, 85);
});

test('unicardCapProgress tracks shared monthly cap room by active plan even at zero spend', () => {
  const emptySimple = fullHundredLedger([], 'simple');
  const s = unicardCapProgress(emptySimple, emptySimple.cards[0], '2027-01-10');
  assert.equal(s.cap, 1000);
  assert.equal(s.spendLimit, 50000);
  assert.equal(s.spendRemaining, 50000);
  assert.equal(s.percent, 0);
  assert.equal(s.status, 'open');

  const emptyPick = fullHundredLedger([], 'pick');
  const p = unicardCapProgress(emptyPick, emptyPick.cards[0], '2027-01-10');
  assert.equal(p.cap, 1000);
  assert.equal(p.spendLimit, 40000);
  assert.equal(p.spendRemaining, 40000);

  const emptyUp = fullHundredLedger([], 'up');
  const u = unicardCapProgress(emptyUp, emptyUp.cards[0], '2027-01-10');
  assert.equal(u.cap, 5000);
  assert.equal(u.spendLimit, 142857);
  assert.equal(u.spendRemaining, 142857);

  // Near cap (85%) and full cap (110%)
  const nearLedger = fullHundredLedger(
    [
      {
        id: '1',
        cardId: 'uni',
        date: '2027-01-05',
        amount: 34000,
        note: '蝦皮',
        campaignIds: [],
        reward: null,
      },
    ],
    'pick',
  );
  const near = unicardCapProgress(nearLedger, nearLedger.cards[0], '2027-01-10');
  assert.equal(near.earned, 850);
  assert.equal(near.remaining, 150);
  assert.equal(near.spendRemaining, 6000);
  assert.equal(near.percent, 85);
  assert.equal(near.status, 'near');
  // Excluding the edited entry restores full room.
  const excluded = unicardCapProgress(nearLedger, nearLedger.cards[0], '2027-01-10', '1');
  assert.equal(excluded.spendRemaining, 40000);

  const fullLedger = fullHundredLedger(
    [
      {
        id: '1',
        cardId: 'uni',
        date: '2027-01-05',
        amount: 44000,
        note: '蝦皮',
        campaignIds: [],
        reward: null,
      },
    ],
    'pick',
  );
  const full = unicardCapProgress(fullLedger, fullLedger.cards[0], '2027-01-10');
  assert.equal(full.earned, 1000);
  assert.equal(full.remaining, 0);
  assert.equal(full.spendRemaining, 0);
  assert.equal(full.over, 4000);
  assert.equal(full.status, 'full');
});

test('advise enforces Unicard monthly bonus cap and drops to 1% general base once full', () => {
  // Partial cap remaining: 34,000 already spent under 任意選 -> 6,000 room (150 bonus pts left).
  const data = fullHundredLedger(
    [
      {
        id: '1',
        cardId: 'uni',
        date: '2027-01-05',
        amount: 34000,
        note: '蝦皮',
        campaignIds: [],
        reward: null,
      },
    ],
    'pick',
  );
  const [advice] = advise(data, 'momo', 10000, '2027-01-15');
  assert.equal(advice.room, 6000);
  // 10,000 * 1% base (100) + min(10,000 * 2.5%, 150) = 250.
  assert.equal(advice.gain, 250);
  assert.equal(advice.rate, 2.5);
  assert.equal(purchaseGain(advice, [], 10000), 250);

  // Completely full cap: 40,000 spent under 任意選 -> bonus 0, falls back to 1% base on standard 百大.
  const cappedData = fullHundredLedger(
    [
      {
        id: '1',
        cardId: 'uni',
        date: '2027-01-05',
        amount: 40000,
        note: '蝦皮',
        campaignIds: [],
        reward: null,
      },
    ],
    'pick',
  );
  const [cappedStd] = advise(cappedData, 'momo', 1000, '2027-01-15');
  assert.equal(cappedStd.gain, 10);
  assert.equal(cappedStd.rate, 1);

  // No-base category (法國實體) drops to 0% when cap is full.
  const [cappedEu] = advise(cappedData, '法國實體', 1000, '2027-01-15');
  assert.equal(cappedEu.gain, 0);
  assert.equal(cappedEu.rate, 0);
});
