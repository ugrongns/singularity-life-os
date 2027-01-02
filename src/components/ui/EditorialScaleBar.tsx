'use client';

import { clampScalePercent } from '@/lib/editorial-scale';

export { clampScalePercent };

export type EditorialScaleTone = 'sage' | 'terracotta' | 'amber' | 'neutral' | 'blue';

export interface EditorialScaleBarProps {
  value: number;
  variant?: 'compact' | 'barometer';
  leftLabel?: string;
  rightLabel?: string;
  tone?: EditorialScaleTone;
  previousValue?: number | null;
  ariaLabel?: string;
}

const TONE_COLOR_MAP: Record<EditorialScaleTone, string> = {
  sage: 'var(--emerald)',
  terracotta: 'var(--rose)',
  amber: 'var(--amber)',
  blue: 'var(--blue)',
  neutral: 'var(--text-main)',
};

export default function EditorialScaleBar({
  value,
  variant = 'compact',
  leftLabel = 'DÜŞÜK',
  rightLabel = 'YÜKSEK',
  tone = 'neutral',
  previousValue = null,
  ariaLabel,
}: EditorialScaleBarProps) {
  const clamped = clampScalePercent(value);
  const clampedPrev =
    typeof previousValue === 'number' && Number.isFinite(previousValue)
      ? clampScalePercent(previousValue)
      : null;

  if (variant === 'barometer') {
    return (
      <div
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped)}
        aria-label={ariaLabel || 'Barometre ölçeği'}
        style={{ width: '100%', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}
      >
        <div style={{ position: 'relative', width: '100%', height: '14px', display: 'flex', alignItems: 'center' }}>
          <div
            className="editorial-scale-track"
            style={{
              width: '100%',
              height: '4px',
              borderRadius: '9999px',
              background:
                'linear-gradient(to right, var(--scale-rose) 0% 35%, var(--scale-taupe) 35% 68%, var(--scale-sage) 68% 100%)',
            }}
          />
          {clampedPrev !== null && (
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: `${clampedPrev}%`,
                top: '50%',
                transform: 'translate(-50%, -50%)',
                width: '7px',
                height: '7px',
                borderRadius: '50%',
                background: 'var(--surface-hero)',
                border: '1.5px solid var(--text-muted)',
              }}
            />
          )}
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: `${clamped}%`,
              top: '50%',
              transform: 'translate(-50%, -50%)',
              width: '1.5px',
              height: '14px',
              background: 'var(--text-main)',
              opacity: 0.75,
            }}
          />
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: `${clamped}%`,
              top: '50%',
              transform: 'translate(-50%, -50%)',
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: 'var(--text-main)',
              boxShadow: '0 0 0 2px var(--surface-hero)',
            }}
          />
        </div>
        <div
          className="tabular-nums"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '9.5px',
            fontWeight: 500,
            color: 'var(--text-subtle)',
            letterSpacing: '0.02em',
          }}
        >
          <span>0</span>
          <span>25</span>
          <span>50</span>
          <span>75</span>
          <span>100</span>
        </div>
      </div>
    );
  }

  const dotColor = TONE_COLOR_MAP[tone];

  return (
    <div
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-label={ariaLabel || `${leftLabel} - ${rightLabel} ölçeği`}
      style={{ width: '100%', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '5px' }}
    >
      <div style={{ position: 'relative', width: '100%', height: '10px', display: 'flex', alignItems: 'center' }}>
        <div
          className="editorial-scale-track"
          style={{
            width: '100%',
            height: '3px',
            borderRadius: '9999px',
            background:
              tone === 'terracotta'
                ? 'linear-gradient(to right, var(--border) 0% 60%, color-mix(in oklab, var(--scale-rose) 65%, var(--border)) 100%)'
                : tone === 'sage'
                  ? 'linear-gradient(to right, var(--border) 0% 60%, color-mix(in oklab, var(--scale-sage) 65%, var(--border)) 100%)'
                  : 'var(--border-strong)',
          }}
        />
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: `${clamped}%`,
            top: '50%',
            transform: 'translate(-50%, -50%)',
            width: '6px',
            height: '6px',
            borderRadius: '50%',
            background: dotColor,
            boxShadow: '0 0 0 1.5px var(--surface)',
          }}
        />
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '9px',
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.07em',
          color: 'var(--text-subtle)',
          lineHeight: 1,
        }}
      >
        <span>{leftLabel}</span>
        <span>{rightLabel}</span>
      </div>
    </div>
  );
}
