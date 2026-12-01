// 複製這個檔案，改名成 YYYY-MM-DD-要做的事.mjs，再：
//   node scripts/ledger.mjs apply scripts/patches/<檔名>.mjs           試跑
//   node scripts/ledger.mjs apply scripts/patches/<檔名>.mjs --write   寫入
// 寫成可以重跑：add 遇到同名活動會略過，update 是直接覆寫欄位。欄位意義見 docs/maintenance.md。

/** @param {import('../../lib/ledger').Ledger} data @param {any} h */
export default function patch(data, h) {
  const URL = 'https://（官方活動頁）';

  // 延長日期、改回饋率或上限：卡名要完全相同，活動名可只寫開頭。
  // h.update('Ubear', '通路加碼', { end: '2027-02-28' });

  // 新增活動。持有且要追蹤額度的用 reward／spend；只想在優惠頁查得到的加 queryOnly: true。
  // h.add('Unicard（UP選）', {
  //   name: '國內餐飲｜月滿5,000加碼3%',
  //   kind: 'reward', period: 'month', rate: 3, target: 300,
  //   rateLabel: '月滿5,000加碼3%・月限300',
  //   start: '2026-11-01', end: '2026-12-31',
  //   queryOnly: true,
  //   channels: ['國內餐飲', '餐廳'],
  //   notes: `條件、排除與上限的重點。 核對：${h.today}。`,
  //   registration: { type: 'required', label: '每月月底前領取', url: URL, details: `怎麼登錄、名額。 核對：${h.today}。` },
  // });

  // 已逐項核對過官網的卡，把它所有「核對：日期」改成今天。
  // h.checked('Richart');

  // 少用 remove：結束的活動留著，首頁會自動收進「非當期活動」，過去的消費紀錄也還在。
  // h.remove('CUBE', '秋日遊');
}
