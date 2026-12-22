// 共用帳本維護工具：備份、檢視、用 patch 檔修改活動。完整流程見 docs/maintenance.md。
//
//   node scripts/ledger.mjs pull                       下載目前帳本到 work/ledger/，列出每張卡的活動
//   node scripts/ledger.mjs apply <patch.mjs>          試跑 patch：只列出會改什麼，不寫入
//   node scripts/ledger.mjs apply <patch.mjs> --write  真的寫入（寫入前一定先試跑）
//
//   --base http://localhost:5185   改對本機開發伺服器（寫到 work/local-ledger.json，不碰雲端）
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const option = name => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const base = (option('--base') || 'https://card-ledger-umber.vercel.app').replace(/\/$/, '');
const backups = 'work/ledger';
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date());

async function download() {
  const response = await fetch(`${base}/api/ledger`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`讀取帳本失敗：HTTP ${response.status}`);
  const snapshot = await response.json();
  mkdirSync(backups, { recursive: true });
  const host = new URL(base).hostname.replace(/[^a-z0-9]+/gi, '-');
  const file = `${backups}/${host}-rev${snapshot.revision}-${today}.json`;
  writeFileSync(file, JSON.stringify(snapshot, null, 1));
  return { ...snapshot, file };
}

const checkedOn = text => /核對：(\d{4}-\d{2}-\d{2})/.exec(text || '')?.[1] || '';

function summary(data) {
  for (const card of data.cards) {
    const own = data.campaigns.filter(c => c.cardId === card.id);
    console.log(
      `\n■ ${card.name}${card.lookupOnly ? '［只查詢］' : ''}  ${card.bank || ''} · ${card.closeDay} 日結帳 · ${own.length} 個活動`,
    );
    for (const c of own) {
      const money =
        c.kind === 'unlimited'
          ? `${c.rate}% 無上限`
          : c.kind === 'spend'
            ? `滿 ${c.target}`
            : `${c.rate}% 上限 ${c.target}`;
      const when = c.start || c.end ? `${c.start || '…'}～${c.end || '…'}` : '長期';
      const flags = [c.queryOnly ? '查詢' : '', c.registration?.type === 'required' ? '需登錄' : '']
        .filter(Boolean)
        .join('/');
      const checked = checkedOn(c.notes) || checkedOn(c.registration?.details);
      console.log(
        `  - ${c.name} | ${money} · ${c.period} | ${when}${flags ? ` | ${flags}` : ''}${checked ? ` | 核對 ${checked}` : ''}`,
      );
    }
  }
}

/** Helpers a patch file receives. Each one says what it did, so the dry run reads like a change list. */
function helpers(data, log) {
  const card = name => {
    const found = data.cards.find(c => c.name === name);
    if (!found)
      throw new Error(`找不到卡片「${name}」。帳本裡的卡：${data.cards.map(c => c.name).join('、')}`);
    return found;
  };
  const campaignsOf = cardName => data.campaigns.filter(c => c.cardId === card(cardName).id);
  const campaign = (cardName, name) => {
    const own = campaignsOf(cardName);
    const exact = own.filter(c => c.name === name);
    const hits = exact.length ? exact : own.filter(c => c.name.startsWith(name));
    if (hits.length !== 1)
      throw new Error(
        `「${cardName}」裡 ${hits.length ? '有多個' : '沒有'}活動符合「${name}」：${own.map(c => c.name).join('、')}`,
      );
    return hits[0];
  };
  return {
    today,
    card,
    campaignsOf,
    campaign,
    /** Adds a campaign unless one with the same name is already on the card, so a patch can run twice. */
    add(cardName, fields) {
      const owner = card(cardName);
      if (data.campaigns.some(c => c.cardId === owner.id && c.name === fields.name)) {
        log(`略過（已存在）${cardName}：${fields.name}`);
        return;
      }
      data.campaigns.push({
        id: randomUUID(),
        cardId: owner.id,
        kind: 'reward',
        period: 'month',
        target: 0,
        rate: 0,
        start: '',
        end: '',
        notes: '',
        ...fields,
      });
      log(`新增 ${cardName}：${fields.name}`);
    },
    /** fields can be an object or a function of the current campaign. */
    update(cardName, name, fields) {
      const c = campaign(cardName, name);
      Object.assign(c, typeof fields === 'function' ? fields(c) : fields);
    },
    /** Removing also detaches it from past entries. Prefer letting ended campaigns stay: they keep their history. */
    remove(cardName, name) {
      const c = campaign(cardName, name);
      const used = data.entries.filter(e => e.campaignIds.includes(c.id)).length;
      data.campaigns.splice(data.campaigns.indexOf(c), 1);
      for (const e of data.entries) e.campaignIds = e.campaignIds.filter(id => id !== c.id);
      log(`刪除 ${cardName}：${c.name}${used ? `（${used} 筆消費不再計入它）` : ''}`);
    },
    /** Moves every 「核對：YYYY-MM-DD」 on a card to the given day; only for cards actually checked against the bank. */
    checked(cardName, day = today) {
      let n = 0;
      for (const c of campaignsOf(cardName)) {
        const before = c.notes + (c.registration?.details || '');
        c.notes = c.notes.replace(/核對：\d{4}-\d{2}-\d{2}/g, `核對：${day}`);
        if (c.registration)
          c.registration.details = c.registration.details.replace(/核對：\d{4}-\d{2}-\d{2}/g, `核對：${day}`);
        if (before !== c.notes + (c.registration?.details || '')) n++;
      }
      log(`核對日 → ${day}：${cardName} ${n} 個活動`);
    },
    addCard(fields) {
      if (data.cards.some(c => c.name === fields.name)) {
        log(`略過（已存在）卡片：${fields.name}`);
        return;
      }
      data.cards.push({ id: randomUUID(), bank: '', closeDay: 15, color: '#3a3a3c', ...fields });
      log(`新增卡片：${fields.name}`);
    },
    updateCard(name, fields) {
      const target = card(name);
      Object.assign(target, typeof fields === 'function' ? fields(target) : fields);
    },
  };
}

// The same limits the API enforces (app/api/ledger/route.ts), checked first so a mistake is named, not a bare 400.
function validate(data) {
  const problems = [];
  const day = v =>
    v === '' ||
    (/^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v);
  const https = v => {
    try {
      const u = new URL(v);
      return u.protocol === 'https:' && !u.username && !u.password;
    } catch {
      return false;
    }
  };
  const ids = new Set();
  for (const card of data.cards) {
    const at = `卡片「${card.name}」`;
    if (ids.has(card.id)) problems.push(`${at} id 重複`);
    ids.add(card.id);
    if (!card.name?.trim() || card.name.length > 500) problems.push(`${at} 名稱空白或超過 500 字`);
    if (!Number.isInteger(card.closeDay) || card.closeDay < 1 || card.closeDay > 31)
      problems.push(`${at} 結帳日要是 1–31 的整數`);
    if (!/^#[0-9a-fA-F]{6}$/.test(card.color)) problems.push(`${at} color 要是 #RRGGBB`);
    if (card.plan !== undefined && (typeof card.plan !== 'string' || card.plan.length > 40))
      problems.push(`${at} plan 超過 40 字`);
  }
  for (const c of data.campaigns) {
    const owner = data.cards.find(card => card.id === c.cardId);
    const at = `活動「${owner?.name ?? '?'}：${c.name}」`;
    if (!owner) problems.push(`${at} 的 cardId 找不到卡片`);
    if (ids.has(c.id)) problems.push(`${at} id 重複`);
    ids.add(c.id);
    if (!c.name?.trim() || c.name.length > 500) problems.push(`${at} 名稱空白或超過 500 字`);
    if (!['reward', 'spend', 'unlimited'].includes(c.kind))
      problems.push(`${at} kind 只能是 reward／spend／unlimited`);
    if (!['month', 'bill', 'quarter', 'custom'].includes(c.period))
      problems.push(`${at} period 只能是 month／bill／quarter／custom`);
    if (!(c.target >= 0 && c.target <= 1e10)) problems.push(`${at} target 要 ≥ 0`);
    if (!(c.rate >= 0 && c.rate <= 100)) problems.push(`${at} rate 要在 0–100`);
    if (c.rateLabel !== undefined && (typeof c.rateLabel !== 'string' || c.rateLabel.trim().length > 80))
      problems.push(`${at} rateLabel 超過 80 字`);
    if (typeof c.notes !== 'string' || c.notes.length > 500)
      problems.push(`${at} notes 超過 500 字（現在 ${c.notes?.length}）`);
    if (!day(c.start) || !day(c.end)) problems.push(`${at} start／end 要是 YYYY-MM-DD 或空字串`);
    if (c.start && c.end && c.start > c.end) problems.push(`${at} start 晚於 end`);
    if (c.kind !== 'unlimited' && c.period === 'custom' && (!c.start || !c.end))
      problems.push(`${at} custom 週期要填 start 與 end`);
    if (c.channels && (c.channels.length > 100 || c.channels.some(ch => !ch.trim() || ch.length > 80)))
      problems.push(`${at} channels 最多 100 個、每個 1–80 字`);
    const r = c.registration;
    if (r) {
      if (!['required', 'setup', 'none', 'verify'].includes(r.type))
        problems.push(`${at} registration.type 只能是 required／setup／none／verify`);
      if (!r.label?.trim() || r.label.trim().length > 40)
        problems.push(`${at} registration.label 要 1–40 字（現在 ${r.label?.length}）`);
      if (typeof r.details !== 'string' || r.details.length > 350)
        problems.push(`${at} registration.details 超過 350 字（現在 ${r.details?.length}）`);
      if (r.url !== undefined && !https(r.url)) problems.push(`${at} registration.url 要是 https 網址`);
    }
  }
  return problems;
}

const fieldsChanged = (a, b) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    k => JSON.stringify(a[k]) !== JSON.stringify(b[k]),
  );

function describe(before, after) {
  const lines = [];
  const nameOf = (data, c) => `${data.cards.find(card => card.id === c.cardId)?.name ?? '?'}：${c.name}`;
  for (const c of after.campaigns) {
    const old = before.campaigns.find(x => x.id === c.id);
    if (!old) lines.push(`+ ${nameOf(after, c)}`);
    else {
      const keys = fieldsChanged(old, c);
      if (keys.length) lines.push(`~ ${nameOf(after, c)}（${keys.join('、')}）`);
    }
  }
  for (const c of before.campaigns)
    if (!after.campaigns.some(x => x.id === c.id)) lines.push(`- ${nameOf(before, c)}`);
  for (const card of after.cards) {
    const old = before.cards.find(x => x.id === card.id);
    if (!old) lines.push(`+ 卡片 ${card.name}`);
    else if (fieldsChanged(old, card).length)
      lines.push(`~ 卡片 ${card.name}（${fieldsChanged(old, card).join('、')}）`);
  }
  for (const card of before.cards)
    if (!after.cards.some(x => x.id === card.id)) lines.push(`- 卡片 ${card.name}`);
  if (before.entries.length !== after.entries.length)
    lines.push(`消費紀錄 ${before.entries.length} → ${after.entries.length} 筆`);
  return lines;
}

async function apply(file, write) {
  const { data, revision, file: backup } = await download();
  console.log(`帳本 ${base} 版本 ${revision}，已備份到 ${backup}`);
  const before = structuredClone(data);
  const notes = [];
  const patch = await import(pathToFileURL(resolve(file)).href);
  await patch.default(
    data,
    helpers(data, line => notes.push(line)),
  );
  if (notes.length) console.log(notes.map(line => `  ${line}`).join('\n'));
  const problems = validate(data);
  if (problems.length) {
    console.error(`\n有 ${problems.length} 個問題，未寫入：\n${problems.map(p => `  ✗ ${p}`).join('\n')}`);
    process.exitCode = 1;
    return;
  }
  const changes = describe(before, data);
  console.log(
    changes.length
      ? `\n變更 ${changes.length} 項：\n${changes.map(l => `  ${l}`).join('\n')}`
      : '\n沒有任何變更。',
  );
  if (!changes.length) return;
  if (!write) {
    console.log('\n這是試跑，沒有寫入。確認無誤後加上 --write。');
    return;
  }
  const response = await fetch(`${base}/api/ledger`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ data, revision }),
  });
  const body = await response.json().catch(() => ({}));
  if (response.status === 409) {
    console.error('\n寫入被拒：帳本剛被別人改過。重新執行同一個指令即可（會重新下載最新版再套用）。');
    process.exitCode = 1;
  } else if (!response.ok) {
    console.error(`\n寫入失敗：HTTP ${response.status} ${body.error || ''}`);
    process.exitCode = 1;
  } else console.log(`\n已寫入，帳本版本 ${revision} → ${body.revision}`);
}

const [command, file] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--base');
if (command === 'pull') {
  const { data, revision, file: saved } = await download();
  console.log(
    `帳本 ${base} 版本 ${revision}，${data.cards.length} 張卡、${data.campaigns.length} 個活動、${data.entries.length} 筆消費；存到 ${saved}`,
  );
  summary(data);
} else if (command === 'apply' && file) await apply(file, args.includes('--write'));
else {
  console.log('用法：node scripts/ledger.mjs pull | apply <patch.mjs> [--write] [--base URL]');
  process.exitCode = 1;
}
