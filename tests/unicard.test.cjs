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

const { advise } = require('../lib/advise.ts');
const { applyCardPlans, effectiveCampaign, isUnicard, unicardPlan } = require('../lib/unicard.ts');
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
