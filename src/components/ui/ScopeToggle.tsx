'use client';

import React from 'react';

export interface ScopeToggleProps {
  /** true: Ortak (Aile), false: Kişisel */
  isShared: boolean;
  onChange: (isShared: boolean) => void;
  disabled?: boolean;
  label?: string;
  sharedDescription?: string;
  personalDescription?: string;
  compact?: boolean;
}

/**
 * Singularity Life OS — Standart Görsel Kapsam Anahtarı (Ortak / Kişisel)
 * Ortak/Kişisel ayrımı olan tüm formlarda tutarlı üst şerit seçici sağlar.
 */
export default function ScopeToggle({
  isShared,
  onChange,
  disabled = false,
  label = 'KAPSAM',
  sharedDescription = 'Aile üyeleriyle paylaşılır',
  personalDescription = 'Yalnızca siz görebilirsiniz',
  compact = false,
}: ScopeToggleProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? '4px' : '6px' }}>
      {label && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <span
            style={{
              fontSize: '10.5px',
              fontWeight: 800,
              letterSpacing: '0.04em',
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
            }}
          >
            {label}
          </span>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
            {isShared ? sharedDescription : personalDescription}
          </span>
        </div>
      )}

      <div
        role="radiogroup"
        aria-label={label || 'Kapsam seçimi'}
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '4px',
          padding: '3px',
          borderRadius: 'var(--radius-md)',
          border: '1px solid var(--border)',
          background: 'var(--surface-subtle)',
          opacity: disabled ? 0.6 : 1,
        }}
      >
        <button
          type="button"
          role="radio"
          aria-checked={isShared}
          disabled={disabled}
          onClick={() => onChange(true)}
          style={{
            padding: compact ? '6px 8px' : '8px 10px',
            borderRadius: 'calc(var(--radius-md) - 2px)',
            border: isShared ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid transparent',
            background: isShared ? 'rgba(16, 185, 129, 0.14)' : 'transparent',
            color: isShared ? '#059669' : 'var(--text-muted)',
            fontSize: compact ? '11.5px' : '12px',
            fontWeight: isShared ? 800 : 600,
            cursor: disabled ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s ease',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '5px',
          }}
        >
          <span>👨‍👩‍👧</span>
          <span>Ortak</span>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={!isShared}
          disabled={disabled}
          onClick={() => onChange(false)}
          style={{
            padding: compact ? '6px 8px' : '8px 10px',
            borderRadius: 'calc(var(--radius-md) - 2px)',
            border: !isShared ? '1px solid rgba(99, 102, 241, 0.35)' : '1px solid transparent',
            background: !isShared ? 'rgba(99, 102, 241, 0.14)' : 'transparent',
            color: !isShared ? 'var(--indigo)' : 'var(--text-muted)',
            fontSize: compact ? '11.5px' : '12px',
            fontWeight: !isShared ? 800 : 600,
            cursor: disabled ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s ease',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '5px',
          }}
        >
          <span>🔒</span>
          <span>Kişisel</span>
        </button>
      </div>
    </div>
  );
}
