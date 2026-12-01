// 掃描持有卡的官方權益頁，列出活動期間與明年以後的日期，用來找出延長、新增或結束的活動。
// 只讀網頁，不改任何資料。完整流程見 docs/maintenance.md。
//
//   node scripts/scan-offers.mjs                       掃 scripts/offer-sources.json 裡全部的卡
//   node scripts/scan-offers.mjs Unicard eco           只掃名稱含這些字的卡
//   node scripts/scan-offers.mjs Unicard --grep "加碼|登錄" [--width 400]
//                                                      印出符合關鍵字的前後文（讀細則用）
//
// 會一併掃帳本快照（work/ledger/ 最新一份，由 ledger.mjs pull 產生）裡該卡活動的 registration.url。
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';

const args = process.argv.slice(2);
const option = name => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const grep = option('--grep');
const width = Number(option('--width') || 260);
const wanted = args.filter((a, i) => !a.startsWith('--') && !['--grep', '--width'].includes(args[i - 1]));
const agent =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

const sources = JSON.parse(readFileSync('scripts/offer-sources.json', 'utf8'));
delete sources._說明;

// Registration links on the ledger's campaigns are official pages too; the newest snapshot supplies them.
const snapshots = existsSync('work/ledger')
  ? readdirSync('work/ledger')
      .filter(f => f.endsWith('.json'))
      .map(f => `work/ledger/${f}`)
      .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
  : [];
const ledger = snapshots[0] ? JSON.parse(readFileSync(snapshots[0], 'utf8')).data : null;
for (const card of ledger?.cards || []) {
  const pages = (sources[card.name] ||= []);
  for (const c of ledger.campaigns.filter(c => c.cardId === card.id)) {
    const url = c.registration?.url;
    if (url && !pages.some(p => (p.url || p) === url)) pages.push(url);
  }
}

async function read(url) {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': agent, 'Accept-Language': 'zh-TW,zh;q=0.9' },
      redirect: 'follow',
      signal: AbortSignal.timeout(25000),
    });
    return await response.text();
  } catch {
    // Some bank certificates fail Node's TLS checks but pass the system's: fall back to curl.
    return execFileSync('curl', ['-sL', '-m', '30', '-A', agent, '-H', 'Accept-Language: zh-TW', url], {
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
    });
  }
}

const visible = html =>
  html
    .replace(/<script[^]*?<\/script>|<style[^]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ');

const thisYear = Number(
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date()).slice(0, 4),
);
const period =
  /(?:活動期間|活動時間|消費期間|適用期間|登錄期間)\s*[：:]?\s*(\d{4}\s*\/\s*\d{1,2}\s*\/\s*\d{1,2}\s*[~～至–—-]\s*(?:\d{4}\s*\/\s*)?\d{1,2}\s*\/\s*\d{1,2})/g;

for (const [name, pages] of Object.entries(sources)) {
  if (wanted.length && !wanted.some(w => name.toLowerCase().includes(w.toLowerCase()))) continue;
  for (const page of pages) {
    const url = page.url || page;
    let text = '';
    try {
      text = visible(await read(url));
    } catch (error) {
      console.log(`\n## ${name}  ${url}\n  ✗ 讀不到：${error.message}`);
      continue;
    }
    console.log(`\n## ${name}  ${url}  (${text.length} 字)`);
    if (page.browser || text.length < 800) {
      console.log('  ⚠ 內容太少或由 JavaScript 產生：請用瀏覽器打開這頁，讀 document.body.innerText。');
      if (text.length < 800) continue;
    }
    if (grep) {
      let last = -Infinity;
      for (const m of text.matchAll(new RegExp(grep, 'g'))) {
        if (m.index - last < width) continue;
        last = m.index;
        console.log(`  …${text.slice(Math.max(0, m.index - 60), m.index + width)}…\n`);
      }
      continue;
    }
    const seen = new Set();
    for (const m of text.matchAll(period)) {
      const range = m[1].replace(/\s+/g, '');
      const title = text.slice(Math.max(0, m.index - 46), m.index).trim();
      const key = range + title.slice(-12);
      if (seen.has(key)) continue;
      seen.add(key);
      console.log(`  • ${range.padEnd(24)} ← ${title}`);
    }
    const future = [...new Set(text.match(/20\d{2}\/\d{1,2}\/\d{1,2}/g) || [])].filter(
      d => Number(d.slice(0, 4)) > thisYear,
    );
    if (future.length) console.log(`  明年以後的日期：${future.slice(0, 15).join(' ')}`);
  }
}
