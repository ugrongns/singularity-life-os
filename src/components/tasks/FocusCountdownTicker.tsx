'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Pause } from 'lucide-react';
import { computeFocusCountdown, type TaskItem } from '@/lib/tasks-engine';

interface FocusCountdownTickerProps {
  task: TaskItem;
  variant?: 'pill' | 'inline' | 'banner';
  syncDocumentTitle?: boolean;
  focusSubmittingId?: string | null;
  onPauseFocus?: (taskId: string) => void;
  onCompleteFocus?: (taskId: string, completeTask: boolean) => void;
  compactPrimaryBtnStyle?: React.CSSProperties;
}

/**
 * 1 saniyelik Pomodoro geri sayım state'ini kök TasksClient / UnifiedPlanningHubClient
 * ağaçlarından izole eden yaprak zamanlayıcı bileşeni.
 */
export default function FocusCountdownTicker({
  task,
  variant = 'pill',
  syncDocumentTitle = false,
  focusSubmittingId = null,
  onPauseFocus,
  onCompleteFocus,
  compactPrimaryBtnStyle,
}: FocusCountdownTickerProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const baseDocTitleRef = useRef<string | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    const tickId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(tickId);
    };
  }, [task.id, task.focus_started_at, task.focus_planned_minutes]);

  const countdown = computeFocusCountdown(task, nowMs);
  const hasCountdown = Boolean(countdown);
  const formattedRemaining = countdown?.formattedRemaining ?? '';
  const isFinished = countdown?.isFinished ?? false;

  useEffect(() => {
    if (!syncDocumentTitle) return;
    if (hasCountdown) {
      if (baseDocTitleRef.current === null) {
        baseDocTitleRef.current = document.title;
      }
      const prefix = isFinished
        ? '✅ Süre Doldu!'
        : `⏱️ ${formattedRemaining}`;
      document.title = `${prefix} • ${task.title} | Singularity`;
    } else if (baseDocTitleRef.current !== null) {
      document.title = baseDocTitleRef.current;
      baseDocTitleRef.current = null;
    }
  }, [syncDocumentTitle, task.id, task.title, hasCountdown, formattedRemaining, isFinished]);

  useEffect(() => {
    if (!syncDocumentTitle) return;
    return () => {
      if (baseDocTitleRef.current !== null) {
        document.title = baseDocTitleRef.current;
        baseDocTitleRef.current = null;
      }
    };
  }, [syncDocumentTitle]);

  if (!countdown) return null;

  if (variant === 'inline') {
    return (
      <span className="tabular-nums">
        {countdown.isFinished ? 'Süre Doldu!' : countdown.formattedRemaining}
      </span>
    );
  }

  if (variant === 'pill') {
    return (
      <span
        className="tabular-nums"
        style={{
          fontSize: '12px',
          fontWeight: 900,
          padding: '2px 8px',
          borderRadius: '999px',
          backgroundColor: 'var(--surface)',
          color: countdown.isFinished ? '#F59E0B' : '#10B981',
          border: '1px solid var(--border)',
          flexShrink: 0
        }}
      >
        {countdown.isFinished ? 'Süre Doldu!' : countdown.formattedRemaining}
      </span>
    );
  }

  return (
    <div
      className="card"
      role="region"
      aria-label="Aktif odak seansı zamanlayıcısı"
      style={{
        background: countdown.isFinished
          ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.16), rgba(245, 158, 11, 0.12))'
          : 'linear-gradient(135deg, rgba(16, 185, 129, 0.12), rgba(59, 130, 246, 0.08))',
        border: '1px solid rgba(16, 185, 129, 0.45)',
        padding: '16px 18px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: '1 1 240px' }}>
          <div
            style={{
              minWidth: '82px',
              padding: '8px 12px',
              borderRadius: '10px',
              background: 'rgba(16, 185, 129, 0.18)',
              border: '1px solid rgba(16, 185, 129, 0.4)',
              color: '#10B981',
              fontSize: '20px',
              fontWeight: 900,
              textAlign: 'center',
              fontVariantNumeric: 'tabular-nums',
              letterSpacing: '0.5px'
            }}
          >
            {countdown.formattedRemaining}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '10px', fontWeight: 800, color: '#10B981', letterSpacing: '0.4px' }}>
              {countdown.isFinished
                ? `🎉 ${countdown.plannedMinutes} DK ODAK SEANSI TAMAMLANDI!`
                : `⏱️ ODAK SEANSI AKTİF (${countdown.plannedMinutes} DK POMODORO)`}
            </div>
            <div style={{ fontSize: '14px', fontWeight: 800, color: 'var(--text-main)', marginTop: '2px', wordBreak: 'break-word' }}>
              {task.title}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          {!countdown.isFinished && onPauseFocus && (
            <button
              type="button"
              disabled={focusSubmittingId !== null}
              onClick={() => onPauseFocus(task.id)}
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '7px 11px',
                minHeight: '36px',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                color: 'var(--text-main)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                cursor: 'pointer'
              }}
            >
              <Pause size={13} />
              <span>Duraklat</span>
            </button>
          )}

          {onCompleteFocus && (
            <>
              <button
                type="button"
                disabled={focusSubmittingId !== null}
                onClick={() => onCompleteFocus(task.id, false)}
                style={{
                  fontSize: '11px',
                  fontWeight: 800,
                  padding: '7px 11px',
                  minHeight: '36px',
                  borderRadius: '8px',
                  border: '1px solid rgba(59, 130, 246, 0.4)',
                  background: 'rgba(59, 130, 246, 0.12)',
                  color: '#3B82F6',
                  cursor: 'pointer'
                }}
              >
                💾 Seansı Kaydet
              </button>

              <button
                type="button"
                disabled={focusSubmittingId !== null}
                onClick={() => onCompleteFocus(task.id, true)}
                className="btn-primary"
                style={{
                  ...compactPrimaryBtnStyle,
                  fontSize: '11px',
                  padding: '7px 12px',
                  minHeight: '36px',
                  fontWeight: 800
                }}
              >
                ✅ Kaydet &amp; Görevi Tamamla
              </button>
            </>
          )}
        </div>
      </div>

      <div style={{ width: '100%', height: '6px', background: 'var(--surface-subtle)', borderRadius: '999px', overflow: 'hidden' }}>
        <div
          style={{
            width: `${countdown.progressPercent}%`,
            height: '100%',
            background: 'linear-gradient(90deg, #10B981, #3B82F6)',
            transition: 'width 0.4s ease'
          }}
        />
      </div>
    </div>
  );
}
