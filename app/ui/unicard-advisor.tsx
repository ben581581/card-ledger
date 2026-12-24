'use client';
import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Sparkles } from 'lucide-react';
import { type Card, type Entry, type Ledger, daysBetween } from '../../lib/ledger';
import {
  UNICARD_PICK_LIMIT,
  UNICARD_PLANS,
  type UnicardPlan,
  analyzeUnicardMonth,
  unicardCapProgress,
} from '../../lib/unicard';
import { Meter } from './meter';
import { haptic } from './haptic';
import { daysText, money, shortDate, whole } from '../format';

const WAIVER_KEY = 'cardi.unicard.upFeeWaived';

function signedPoints(n: number) {
  if (n > 0) return `+${money(n)}`;
  if (n < 0) return `−${money(Math.abs(n))}`;
  return '0';
}

function monthEndCountdown(on: string, today: string): number | null {
  if (on.slice(0, 7) !== today.slice(0, 7)) return null;
  const [y, m] = on.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const left = daysBetween(today, lastDay) + 1;
  return left >= 1 && left <= 4 ? left : null;
}

/**
 * Shared monthly 百大 cap progress bar + month-end plan optimizer for E.Sun Unicard:
 * - Always displays the active plan's monthly bonus cap bar (簡單選 1,000 / 任意選 1,000 / UP選 5,000)
 * - Compares 簡單選 (2%), 任意選 (2.5% top 8 merchants), and UP選 (3.5% minus 149/199 pt fee)
 */
export function UnicardAdvisor({
  card,
  data,
  on,
  today,
  busy = false,
  onPlan,
  onEditEntry,
  onRecord,
}: {
  card: Card;
  data: Ledger;
  on: string;
  today: string;
  busy?: boolean;
  onPlan?: (plan: UnicardPlan) => void;
  onEditEntry?: (entry: Entry) => void;
  onRecord?: () => void;
}) {
  const [upFeeWaived, setUpFeeWaived] = useState(false);
  const [showMerchants, setShowMerchants] = useState<boolean | null>(null);
  const [showUnmatched, setShowUnmatched] = useState(false);

  useEffect(() => {
    try {
      setUpFeeWaived(window.localStorage.getItem(WAIVER_KEY) === '1');
    } catch {
      // Ignore storage access failures in private browsing.
    }
  }, []);

  const toggleWaived = () => {
    haptic();
    setUpFeeWaived(prev => {
      const next = !prev;
      try {
        window.localStorage.setItem(WAIVER_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage write failures.
      }
      return next;
    });
  };

  const cap = useMemo(() => unicardCapProgress(data, card, on), [data, card, on]);
  const analysis = useMemo(
    () => analyzeUnicardMonth(data, card, on, { upFeeWaived }),
    [data, card, on, upFeeWaived],
  );

  const monthNum = Number(analysis.month.split('-')[1]);
  const best = analysis.plans[analysis.bestPlan];
  const current = analysis.plans[analysis.currentPlan];
  const samePlan = analysis.bestPlan === analysis.currentPlan;
  const countdown = monthEndCountdown(on, today);
  const merchantsOpen = showMerchants ?? (analysis.bestPlan === 'pick' || analysis.currentPlan === 'pick');
  const full = cap.status === 'full';
  const viewedThisMonth = on.slice(0, 7) === today.slice(0, 7);
  const when = full
    ? `${shortDate(cap.resetsOn)} 重置`
    : viewedThisMonth
      ? daysText(cap.days)
      : `${monthNum} 月共用上限`;

  const switchTo = (plan: UnicardPlan) => {
    if (!onPlan || busy || plan === analysis.currentPlan) return;
    haptic();
    onPlan(plan);
  };

  return (
    <div className="uni-wrap" aria-label="Unicard 百大加碼額度與當月方案試算">
      {/* Primary cap progress bar — matches CARDI's CapRow design and stays visible even at NT$ 0 */}
      <div className={`cap uni-cap s-${cap.status}`}>
        <div className="cap-top">
          <div className="cap-main">
            <span className="cap-name">百大特店加碼（{cap.label}）</span>
            <span className="cap-sub">
              <span>
                加碼 {cap.bonusRate}%（總 {cap.totalRate}%）
              </span>
              <span className={viewedThisMonth && cap.days <= 5 && !full ? 'hot' : undefined}>
                {' · '}
                {when}
              </span>
            </span>
          </div>
          <div className="cap-val">
            {full ? (
              <span className="seal" aria-hidden="true">
                滿
              </span>
            ) : (
              <strong className="num">{whole(cap.spendRemaining)}</strong>
            )}
            <span>{full ? (cap.over > 0 ? `超刷 ${whole(cap.over)}` : '回饋已領滿') : '還能刷'}</span>
          </div>
        </div>
        <Meter value={cap.percent} done={full} />
        <span className="cap-used num" aria-hidden="true">
          {money(cap.value)} / {money(cap.cap)} 點
        </span>
      </div>

      {/* Month-end plan optimizer */}
      {analysis.entryCount === 0 ? (
        <div className="uni">
          <div className="uni-head">
            <span className="uni-kicker">{monthNum} 月方案試算</span>
            <span className="uni-current num">
              上限 {money(cap.cap)} 點（約 NT$ {whole(cap.spendLimit)}）
            </span>
          </div>
          <p className="uni-empty">
            {monthNum} 月尚無 Unicard 消費紀錄。記帳後會自動比對百大特店，月底幫你比較簡單選、任意選（前{' '}
            {UNICARD_PICK_LIMIT} 家）與 UP選（扣 {analysis.upFee} 點）的最佳解。
            {onRecord && (
              <>
                {' '}
                <button type="button" className="link" onClick={onRecord}>
                  記一筆
                </button>
              </>
            )}
          </p>
        </div>
      ) : (
        <div className="uni">
          <div className="uni-head">
            <span className="uni-kicker num">
              {monthNum} 月方案試算 · 百大 NT$ {money(analysis.hundredSpend)}
            </span>
            {countdown !== null ? (
              <span className="uni-urgent num">
                {countdown <= 1 ? '今天月底結算' : `剩 ${countdown} 天結算`}
              </span>
            ) : (
              <span className="uni-current num">{analysis.entryCount} 筆</span>
            )}
          </div>

          <div className="uni-hero">
            <div className="uni-verdict">
              <span className={`uni-verdict-label${samePlan ? ' ok' : ' act'}`}>
                <Sparkles size={12} />
                {samePlan ? `目前「${best.label}」已是本月最佳解` : `建議切為「${best.label}」`}
              </span>
              <div className="uni-verdict-fig">
                <strong className="serif num">{signedPoints(best.netBonus)}</strong>
                <span>點淨加碼</span>
              </div>
              <p className="uni-verdict-sub num">
                含一般 1% 約 {money(best.netTotal)} 點
                {!samePlan && analysis.gainOverCurrent > 0
                  ? ` · 比目前${current.label}多 ${money(analysis.gainOverCurrent)} 點`
                  : ''}
              </p>
            </div>

            <div className="uni-cta">
              {!samePlan && onPlan ? (
                <button
                  type="button"
                  className="uni-apply"
                  disabled={busy}
                  onClick={() => switchTo(analysis.bestPlan)}
                >
                  切到{best.label}
                </button>
              ) : (
                <span className="seal is-done" aria-label="已為最佳方案">
                  佳
                </span>
              )}
            </div>
          </div>

          <div className="uni-rows" role="list" aria-label="三方案淨回饋比較">
            {UNICARD_PLANS.map(meta => {
              const r = analysis.plans[meta.id];
              const isBest = analysis.bestPlan === meta.id;
              const isCurrent = analysis.currentPlan === meta.id;
              const dropped = Math.max(0, analysis.merchants.length - UNICARD_PICK_LIMIT);
              const sub =
                meta.id === 'simple'
                  ? `全百大 ${meta.bonus}% · 上限 ${money(meta.cap)}${r.capped ? '（已滿）' : ''}`
                  : meta.id === 'pick'
                    ? `前 ${Math.min(analysis.merchants.length, UNICARD_PICK_LIMIT)} 家 ${meta.bonus}%${dropped > 0 ? `（捨 ${dropped} 家）` : ''} · 上限 ${money(meta.cap)}${r.capped ? '（已滿）' : ''}`
                    : `全百大 ${meta.bonus}% · ${r.fee > 0 ? `扣 ${r.fee} 點` : '免月費'} · 上限 ${money(meta.cap)}${r.capped ? '（已滿）' : ''}`;
              return (
                <button
                  key={meta.id}
                  type="button"
                  role="listitem"
                  disabled={busy || !onPlan}
                  className={`uni-row${isBest ? ' is-best' : ''}${isCurrent ? ' is-current' : ''}`}
                  onClick={() => switchTo(meta.id)}
                  aria-current={isCurrent ? 'true' : undefined}
                  aria-label={`${meta.label}，淨加碼 ${signedPoints(r.netBonus)} 點${isBest ? '，最佳方案' : ''}${isCurrent ? '，目前方案' : ''}`}
                >
                  <div className="uni-row-main">
                    <span className="uni-row-title">
                      {meta.label}
                      {isBest && <em className="uni-badge uni-badge-best">最佳</em>}
                      {isCurrent && <em className="uni-badge uni-badge-now">目前</em>}
                    </span>
                    <span className="uni-row-sub num">{sub}</span>
                  </div>
                  <div className="uni-row-val num">
                    <strong className="serif">{signedPoints(r.netBonus)}</strong>
                    <small>{isBest ? '點淨賺' : `${signedPoints(r.diffFromBest)} 點`}</small>
                  </div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="uni-waive"
            role="switch"
            aria-checked={upFeeWaived}
            onClick={toggleWaived}
          >
            <span className={`uni-check${upFeeWaived ? ' on' : ''}`} aria-hidden="true">
              {upFeeWaived && <Check size={12} strokeWidth={3} />}
            </span>
            <span>UP選免點資格（上月刷 3 萬＋資產 30 萬）</span>
          </button>

          {analysis.upBreakEvenExtra !== null && !upFeeWaived && analysis.hundredSpend > 0 && (
            <div className="hint" style={{ marginTop: 10 }}>
              <span className="num">
                百大再刷約 NT$ {whole(analysis.upBreakEvenExtra)}，UP選淨回饋就會超過免費方案。
              </span>
            </div>
          )}

          {countdown !== null && (
            <div className="hint warn" style={{ marginTop: 10 }}>
              <span>
                {countdown <= 1 ? '今天月底結算' : `距離月底剩 ${countdown} 天`}，請在玉山 Wallet 確認方案為「
                {best.label}」
                {best.plan === 'pick' && analysis.merchants.length > 0 ? '並勾選下方推薦特店' : ''}。
              </span>
            </div>
          )}

          {analysis.merchants.length > 0 && (
            <div className="uni-fold">
              <button
                type="button"
                className="disclosure"
                aria-expanded={merchantsOpen}
                onClick={() => setShowMerchants(!merchantsOpen)}
              >
                <span>
                  任意選推薦特店 ·{' '}
                  <span className="num">
                    {Math.min(analysis.merchants.length, UNICARD_PICK_LIMIT)} / {UNICARD_PICK_LIMIT}
                  </span>
                  {analysis.merchants.length > UNICARD_PICK_LIMIT
                    ? `（共 ${analysis.merchants.length} 家）`
                    : ' 家'}
                </span>
                <ChevronDown size={14} />
              </button>
              {merchantsOpen && (
                <ol className="uni-merchants">
                  {analysis.merchants.map((m, i) => (
                    <li key={m.merchant} className={m.picked ? undefined : 'dropped'}>
                      <span className="uni-rank num">{String(i + 1).padStart(2, '0')}</span>
                      <span className="uni-m-name">
                        {m.merchant}
                        {m.noBase && <small>無基本1%</small>}
                        {!m.picked && <small>未選入</small>}
                      </span>
                      <span className="uni-m-amt num">
                        NT$ {money(m.amount)}
                        {m.count > 1 && <small> · {m.count}筆</small>}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          {analysis.unmatchedEntries.length > 0 && (
            <div className="uni-fold">
              <button
                type="button"
                className="disclosure"
                aria-expanded={showUnmatched}
                onClick={() => setShowUnmatched(v => !v)}
              >
                <span className="num">
                  未歸類為百大 · {analysis.unmatchedEntries.length} 筆（NT$ {money(analysis.unmatchedSpend)}）
                </span>
                <ChevronDown size={14} />
              </button>
              {showUnmatched && (
                <div className="uni-unmatched">
                  <p className="caption" style={{ margin: '0 0 6px' }}>
                    若屬於百大特店，點消費補上商家或支付名稱（例如 LINE Pay、蝦皮）即可重算。
                  </p>
                  {analysis.unmatchedEntries.map(e => (
                    <button
                      key={e.id}
                      type="button"
                      className="uni-unmatched-row"
                      onClick={() => onEditEntry?.(e)}
                    >
                      <span className="uni-unmatched-date num">{shortDate(e.date)}</span>
                      <span className="uni-unmatched-note">{e.note || '未填商家'}</span>
                      <span className="uni-unmatched-amt num">NT$ {money(e.amount)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <p className="caption" style={{ marginTop: 10 }}>
            依交易日試算日曆月百大加碼；實際依玉山月底方案與次月 10 日前請款為準。
          </p>
        </div>
      )}
    </div>
  );
}
