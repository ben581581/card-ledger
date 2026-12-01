// 2026-11-22 的權益更新：核對 9 張卡的官網，新增玉山 Unicard 4 個與 eco 永續卡 1 個活動，
// 並把已核對的卡的核對日改成當天。已套用到帳本 rev 119；重跑只會顯示「略過（已存在）」。
const DAY = '2026-11-22';
const UNICARD = 'https://www.esunbank.com/zh-tw/personal/credit-card/intro/bank-card/unicard';
const ECO = 'https://www.dbs.com.tw/personal-zh/cards/dbs_eco/index.html';

export default function patch(data, h) {
  for (const name of ['Richart', 'CUBE', 'Unicard（UP選）', 'J卡', 'eco永續卡']) h.checked(name, DAY);

  h.add('Unicard（UP選）', {
    name: '國內餐飲｜月滿5,000加碼3%',
    kind: 'reward',
    period: 'month',
    rate: 3,
    target: 300,
    queryOnly: true,
    rateLabel: '月滿5,000加碼3%・月限300',
    start: '2026-11-01',
    end: '2026-12-31',
    channels: ['國內餐飲', '餐廳'],
    notes: `玉山Unicard「揪你一起呷飽飽」：領取優惠後，當月國內餐飲（MCC 5811～5814）累計滿5,000元，加碼3%玉山e point，每歸戶每月上限300點；正卡領取後附卡同享。小額支付平台收費餐廳（如麥當勞、肯德基）、菸酒、酒吧、KTV、酒店、飯店、百貨、商場（如大全聯）、外送平台及第三方支付（如LINE Pay）不加碼。與UP選回饋分開計算，未滿5,000元不回饋。 核對：${DAY}。`,
    registration: {
      type: 'required',
      label: '每月月底前領取',
      url: UNICARD,
      details: `玉山Wallet「我的>玉山Unicard-我的方案」領取專屬優惠；須於參加當月最後一天前領取，開放至2026/12/31 23:59。 核對：${DAY}。`,
    },
  });
  h.add('Unicard（UP選）', {
    name: '週三玉山日｜全聯單筆滿千送100點',
    kind: 'reward',
    period: 'month',
    rate: 10,
    target: 100,
    queryOnly: true,
    rateLabel: '每週三單筆滿千送100點',
    start: '2026-09-01',
    end: '2026-12-31',
    channels: ['全聯福利中心（全支付／PX Pay）', '大全聯（全支付／PX Pay）'],
    notes: `每週三於全聯福利中心／大全聯實體門市，以Unicard綁定全支付或PX Pay單筆滿1,000元，回饋100點玉山e point；每歸戶每個週三上限100點（不是每月100點，此處以單筆最多100點估算）。PX GO!線上購、箱購、小時達、全電商、分批取及外送不適用。需先領取優惠，正卡領取後附卡同享。 核對：${DAY}。`,
    registration: {
      type: 'required',
      label: '需先領取優惠',
      url: UNICARD,
      details: `玉山Wallet「我的>玉山Unicard-我的方案」領取，開放至2026/12/31 23:59；領一次即適用活動期間每週三。 核對：${DAY}。`,
    },
  });
  h.add('Unicard（UP選）', {
    name: 'U-POWER｜月滿3筆加碼3%',
    kind: 'reward',
    period: 'month',
    rate: 3,
    target: 300,
    queryOnly: true,
    rateLabel: '月滿3筆加碼3%・月限300',
    start: '2026-10-01',
    end: '2026-12-31',
    channels: ['U-POWER', 'U-POWER超高速充電站', '電動車充電'],
    notes: `領取優惠後，Unicard於U-POWER當月消費滿3筆，加碼3%玉山e point，每歸戶每月上限300點；正卡領取後附卡同享。限實體卡或Apple Pay／Google Pay／Samsung Pay，透過LINE Pay、街口、悠遊付、全盈+PAY、全支付等第三方支付不認列。 核對：${DAY}。`,
    registration: {
      type: 'required',
      label: '需先領取優惠',
      url: UNICARD,
      details: `玉山Wallet「我的>玉山Unicard-我的方案」領取，開放至2026/12/31 23:59。 核對：${DAY}。`,
    },
  });
  h.add('Unicard（UP選）', {
    name: '台灣中油直營站｜月滿3,000登錄加碼3%',
    kind: 'reward',
    period: 'month',
    rate: 3,
    target: 100,
    queryOnly: true,
    rateLabel: '月滿3,000加碼3%・月限100',
    start: '2026-10-01',
    end: '2026-12-31',
    channels: ['台灣中油直營站', '中油', '加油站'],
    notes: `當月於台灣中油直營站加油累計滿3,000元並登錄，加碼3%玉山e point，每歸戶每月上限100點，正附卡合併；搭UP選加油交通4.5%最高合計7.5%。限實體卡或Apple Pay／Google Pay／Samsung Pay／中油Pay，LINE Pay、街口、悠遊付、橘子支付、全盈+PAY、全支付、Pi拍錢包等不適用；加盟站不算。 核對：${DAY}。`,
    registration: {
      type: 'required',
      label: '每月23日12:00登錄',
      url: UNICARD,
      details: `每月23日12:00至月底於玉山官網活動頁或玉山Wallet登錄，每月限量20,000名，額滿即止，每月需重新登錄（11月：11/23–11/30；12月：12/23–12/31）。 核對：${DAY}。`,
    },
  });
  h.add('eco永續卡', {
    name: 'eco消費｜Tesla／Gogoro／社企加碼9%',
    kind: 'reward',
    period: 'bill',
    rate: 9,
    target: 500,
    queryOnly: true,
    rateLabel: '加碼9%・合計10%・每期限500',
    start: '2026-07-01',
    end: '2026-12-31',
    channels: [
      'Tesla充電',
      '台灣特斯拉',
      'Gogoro電池資費',
      'GogoroNetwork',
      '鮮乳坊',
      '茶籽堂',
      '馳綠',
      '綠藤生機',
      'greenvines',
      '直接跟農夫買',
      '禾乃川',
      '甘樂文創',
      '玩轉學校',
      '艾瑪絲',
      '銀色大門',
      '多扶假期',
      '淨毒五郎',
      'nextdoorfresh',
      '藍鵲茶',
      '覺亞',
      'EVOPURE+',
    ],
    notes: `綁本卡於Tesla／Gogoro App全額繳Tesla充電資費、Gogoro（含PBGN）電池資費，或星展基金會支持的社會企業及中小企業消費，加碼9%現金積點，合基本1%共10%；每期帳單加碼上限500點。帳單明細須顯示官方列舉的商店名稱才算。分期、轉帳匯款、電子票證及第三方支付（街口、LINE Pay等）不適用。不需登錄。 核對：${DAY}。`,
    registration: {
      type: 'none',
      label: '不需登錄',
      url: ECO,
      details: `直接刷卡即可；以帳單明細商店名稱認定，名單以星展官網為準。 核對：${DAY}。`,
    },
  });
}
