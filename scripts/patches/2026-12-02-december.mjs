// 2026-12-02 的權益更新：核對 9 張持有卡的官網。各卡 2027 年權益都還沒公布，現行活動期間與官網一致；
// 新增玉山 2 個旅遊滿額活動與永豐 JCB 國內滿額禮（都只查詢），並更新永豐日韓第四季的登錄狀態。
// CUBE 12 月的「JCB冬日遊」限 CUBE JCB 卡，帳本的 CUBE 是 Visa 卡面，所以沒有加入。
const DAY = '2026-12-02';
const JCB = 'https://bank.sinopac.com/sinopacBT/personal/credit-card/introduction/bankcard/cashcardJCB.html';
const WINTER = 'https://event.esunbank.com.tw/credit/travel/index.html';
const AUTUMN = 'https://event.esunbank.com.tw/credit/travel-campaign/index.html';

export default function patch(data, h) {
  for (const name of [
    'JCB現金',
    'Sports',
    'Ubear',
    '傳說對決聯名卡',
    'Richart',
    'CUBE',
    'Unicard（UP選）',
    'J卡',
    'eco永續卡',
  ])
    h.checked(name, DAY);

  h.update('JCB現金', '日韓第四季', c => ({
    registration: {
      ...c.registration,
      label: '每季需登錄・Q4 已額滿',
      details: `第四季 10/2 10:00 開放，限 5,000 名，當天 17:49 已額滿；每季重新登錄。日韓泰實體季累積滿 20,000 元，額外 5% 季上限 1,000 元，正附卡合計。此帳簿原有滿額門檻與回饋設定已保留；成功與否請到官方登錄頁確認。 核對：${DAY}。`,
    },
  }));

  h.add('JCB現金', {
    name: '國內一般消費｜帳單滿10,000送50',
    kind: 'spend',
    period: 'bill',
    rate: 0.5,
    target: 10000,
    queryOnly: true,
    rateLabel: '帳單滿10,000送50元刷卡金',
    start: '2026-10-01',
    end: '2027-03-31',
    channels: ['國內一般消費'],
    notes: `當期帳單現金回饋JCB卡新增國內一般消費滿10,000元，且已設定電子／行動帳單與永豐（或京城）帳戶自動扣繳，次期帳單加碼50元刷卡金（約0.5%）。全聯、大全聯、超商、繳稅費等非一般消費不計。新舊卡友皆可參加，不需登錄。 核對：${DAY}。`,
    registration: {
      type: 'setup',
      label: '免登錄・需電子帳單及自扣',
      url: JCB,
      details: `結帳日前完成電子／行動帳單與永豐／京城帳戶自扣（與特選通路 3% 的條件相同），當期國內一般消費滿 10,000 元即自動回饋。 核對：${DAY}。`,
    },
  });

  h.add('Ubear', {
    name: '冬日旅行季｜海外實體滿5萬加碼',
    kind: 'spend',
    period: 'custom',
    rate: 0.5,
    target: 50000,
    queryOnly: true,
    rateLabel: '滿5萬加碼0.5～1.5%・上限3,000點',
    start: '2026-12-01',
    end: '2027-02-28',
    channels: ['日本實體', '韓國實體', '香港實體', '泰國實體', '越南實體', '新加坡實體'],
    notes: `活動一：日本、韓國、香港、泰國、越南、新加坡實體商店（面對面、外幣交易）累積5萬～99,999元加碼0.5%、10萬～159,999元0.8%、16萬以上1.5%玉山e point，上限3,000點。活動二：美、加、紐、澳、英累積8萬起0.5%～1.5%，上限7,000點，需另登錄。全玉山信用卡適用（星宇聯名卡除外），正附卡合併；網路交易不算。2027/3/15前請款，4/10起回饋。 核對：${DAY}。`,
    registration: {
      type: 'required',
      label: '2027/2/28前登錄',
      url: WINTER,
      details: `活動一、活動二需分別登錄，2027/2/28 前由正卡人完成即可，未寫名額限制。e point 於 2027/4/10 起回饋。 核對：${DAY}。`,
    },
  });

  h.add('Ubear', {
    name: '秋楓冬雪｜旅遊通路滿3萬送500點',
    kind: 'spend',
    period: 'custom',
    rate: 1.6,
    target: 30000,
    queryOnly: true,
    rateLabel: '滿3萬送500點・5萬1,000・9萬2,000',
    start: '2026-10-01',
    end: '2026-12-31',
    channels: [
      '雄獅旅遊',
      '易遊網',
      '可樂旅遊',
      '東南旅遊',
      '五福旅遊',
      '鳳凰旅遊',
      'ezfly易飛旅遊',
      '喜鴻假期',
      '長汎假期',
      '山富旅遊',
      '燦星旅遊',
      'Club Med',
      '星宇航空',
      '中華航空',
      '長榮航空',
      '立榮航空',
      '華信航空',
      '台灣虎航',
      'Klook',
      'KKday',
      'AsiaYo',
      'Trip.com',
      'Agoda',
      'Expedia',
      'Hotels.com',
    ],
    notes: `10/1～12/31於指定40家旅行社、航空與旅遊平台以新臺幣刷玉山信用卡，累積滿3萬送500點、5萬送1,000點、9萬送2,000點玉山e point（擇優一份）；累積滿20萬另可登錄加碼2,000元好禮即享券（限量660名）。外幣結帳及LINE Pay、街口等第三方支付不算（玉山Wallet除外）。全玉山卡共同累積，2027/2/25起回饋。 核對：${DAY}。`,
    registration: {
      type: 'required',
      label: '12/23 17:00 最後一次登錄',
      url: AUTUMN,
      details: `滿額禮在 10/23、11/23、12/23 17:00 開放登錄，每月限量 1,600 名，任一月登錄成功即累積整段期間；加碼禮 12/30 15:00 開放，總量 660 名。 核對：${DAY}。`,
    },
  });
}
