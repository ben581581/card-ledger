'use client';
import type { Card } from '../../lib/ledger';
import { UNICARD_PLANS, type UnicardPlan, unicardPlan, unicardPlanMeta } from '../../lib/unicard';
import { haptic } from './haptic';

/**
 * Plan switcher for E.Sun Unicard (簡單選 3% / 任意選 3.5% / UP選 4.5%).
 * Compact variant sits inline in Offers search results; default variant renders in detail sheets.
 */
export function UnicardPlanSwitch({
  card,
  compact = false,
  disabled = false,
  onChange,
}: {
  card: Card;
  compact?: boolean;
  disabled?: boolean;
  onChange: (plan: UnicardPlan) => void;
}) {
  const current = unicardPlan(card);
  const meta = unicardPlanMeta(current);

  const pick = (plan: UnicardPlan) => {
    if (disabled || plan === current) return;
    haptic();
    onChange(plan);
  };

  if (compact) {
    return (
      <div className="plan-strip" role="group" aria-label="Unicard 方案切換">
        <span className="plan-strip-label">Unicard 方案</span>
        <div className="plan-strip-pills">
          {UNICARD_PLANS.map(p => (
            <button
              key={p.id}
              type="button"
              className="chip"
              disabled={disabled}
              aria-pressed={current === p.id}
              onClick={() => pick(p.id)}
            >
              {p.label}
              <em className="num">{p.total}%</em>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="plan-box">
      <div className="form-label" style={{ marginTop: 0 }}>
        目前方案（未訂 UP選預設免費）
      </div>
      <div className="segmented" role="group" aria-label="Unicard 方案切換">
        {UNICARD_PLANS.map(p => (
          <button
            key={p.id}
            type="button"
            disabled={disabled}
            aria-pressed={current === p.id}
            onClick={() => pick(p.id)}
          >
            {p.label} <span className="num">{p.total}%</span>
          </button>
        ))}
      </div>
      <p className="caption" style={{ marginTop: 8 }}>
        {meta.summary}
      </p>
    </div>
  );
}
