'use client';
type Tone = 'open' | 'near' | 'full' | 'goal' | 'done' | 'ghost';

function toneOf(value: number, goal: boolean, done: boolean, ghost: boolean): Tone {
  if (ghost) return 'ghost';
  if (goal) return done ? 'done' : 'goal';
  return done ? 'full' : value >= 80 ? 'near' : 'open';
}

/** A hairline drawn like a pen stroke: one quiet colour, and a nib where it stops. */
export function Meter({
  value,
  goal = false,
  done = false,
  ghost = false,
  after,
  label,
}: {
  value: number;
  goal?: boolean;
  done?: boolean;
  ghost?: boolean;
  after?: number;
  label?: string;
}) {
  const v = Math.max(0, Math.min(100, value)) / 100;
  const tone = toneOf(value, goal, done, ghost);
  return (
    <div
      className={`meter t-${tone}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
    >
      {after !== undefined && (
        <i
          className="meter-after"
          aria-hidden="true"
          style={{ '--v': Math.max(0, Math.min(100, after)) / 100 } as React.CSSProperties}
        />
      )}
      <i className="meter-fill" style={{ '--v': v } as React.CSSProperties} />
    </div>
  );
}
