'use client';

import React from 'react';
import { Flame, Timer, Plus, CheckCircle2, Circle, Pause, Play } from 'lucide-react';
import {
  TaskItem,
  PILLAR_CONFIGS,
  ALLOWED_FOCUS_DURATIONS,
  formatFocusDurationSummary,
  formatPlannedDurationLabel
} from '@/lib/tasks-engine';
import FocusCountdownTicker from '@/components/tasks/FocusCountdownTicker';

export interface MitHeroSectionProps {
  todayStr: string;
  todayMitTasks: TaskItem[];
  completedMitCount: number;
  mitTargetCount: number;
  mitPercent: number;
  mitSlots: number[];
  focusDurationMinutes: number;
  focusSubmittingId: string | null;
  compactPrimaryBtnStyle: React.CSSProperties;
  onSelectFocusDuration: (mins: number) => void;
  onOpenNewTaskModal: () => void;
  onOpenSlotModal: () => void;
  onToggleComplete: (taskId: string) => void;
  onToggleMit: (taskId: string) => void;
  onViewTask?: (task: TaskItem) => void;
  onStartFocus: (taskId: string, durationMinutes?: number) => void;
  onPauseFocus: (taskId: string) => void;
}

export default function MitHeroSection({
  todayMitTasks,
  completedMitCount,
  mitTargetCount,
  mitPercent,
  mitSlots,
  focusDurationMinutes,
  focusSubmittingId,
  compactPrimaryBtnStyle,
  onSelectFocusDuration,
  onOpenNewTaskModal,
  onOpenSlotModal,
  onToggleComplete,
  onToggleMit,
  onViewTask,
  onStartFocus,
  onPauseFocus
}: MitHeroSectionProps) {
  return (
    <div
      className="card"
      style={{
        background: 'var(--surface-hero)',
        border: '1px solid var(--border)',
        boxShadow: 'none',
        padding: '18px 20px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', minWidth: 0, flex: '1 1 240px' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              background: 'var(--amber-bg)',
              color: 'var(--amber)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <Flame size={20} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', rowGap: '4px' }}>
              <h2 style={{ fontSize: '15px', fontWeight: 900, margin: 0, lineHeight: 1.3, color: 'var(--text-main)' }}>
                Günün 3 Odak Görevi (MIT)
              </h2>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 800,
                  padding: '2px 8px',
                  borderRadius: '999px',
                  background: completedMitCount >= mitTargetCount ? 'var(--emerald-bg)' : 'var(--amber-bg)',
                  color: completedMitCount >= mitTargetCount ? 'var(--emerald)' : 'var(--amber)',
                  border: completedMitCount >= mitTargetCount
                    ? '1px solid color-mix(in oklab, var(--emerald) 30%, transparent)'
                    : '1px solid color-mix(in oklab, var(--amber) 30%, transparent)',
                  whiteSpace: 'nowrap',
                  flexShrink: 0
                }}
              >
                {completedMitCount} / {mitTargetCount} Tamamlandı
              </span>
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Anti-Overwhelm: Gün bitmeden kesinlikle tamamlanması gereken en kritik 3 iş.
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {/* Pomodoro Süre Seçici */}
          <div
            role="group"
            aria-label="Odak süresi seçimi"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '3px',
              padding: '3px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: 'var(--surface-subtle)'
            }}
          >
            <Timer size={13} style={{ marginLeft: '5px', marginRight: '2px', color: 'var(--emerald)' }} />
            {ALLOWED_FOCUS_DURATIONS.map(mins => {
              const isSelected = focusDurationMinutes === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => onSelectFocusDuration(mins)}
                  style={{
                    fontSize: '10px',
                    fontWeight: 800,
                    padding: '4px 7px',
                    borderRadius: '6px',
                    border: 'none',
                    background: isSelected ? 'var(--primary)' : 'transparent',
                    color: isSelected ? 'var(--primary-contrast)' : 'var(--text-muted)',
                    boxShadow: 'none',
                    cursor: 'pointer'
                  }}
                >
                  {mins}dk
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenNewTaskModal}
            className="btn-primary"
            style={{
              ...compactPrimaryBtnStyle,
              padding: '9px 14px',
              fontSize: '12px',
              fontWeight: 800
            }}
          >
            <Plus size={16} strokeWidth={2.4} />
            <span>Yeni Görev Ekle</span>
          </button>
        </div>
      </div>

      {/* MIT İlerleme Çubuğu */}
      <div style={{ width: '100%', height: '6px', background: 'var(--border)', borderRadius: '3px', overflow: 'hidden' }}>
        <div
          style={{
            width: `${mitPercent}%`,
            height: '100%',
            background: 'var(--emerald)',
            transition: 'width 0.3s ease'
          }}
        />
      </div>

      {/* 3'lü MIT Spotları */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '8px'
        }}
      >
        {mitSlots.map(slotIdx => {
          const task = todayMitTasks[slotIdx];
          if (!task) {
            return (
              <div
                key={slotIdx}
                onClick={onOpenSlotModal}
                style={{
                  border: '1px dashed var(--border)',
                  borderRadius: '10px',
                  padding: '8px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  minHeight: '42px',
                  background: 'transparent',
                  transition: 'all 0.15s ease'
                }}
              >
                <Plus size={15} />
                <span style={{ fontSize: '12px', fontWeight: 700 }}>{slotIdx + 1}. Odak Görevini Belirle</span>
              </div>
            );
          }

          const isDone = task.status === 'completed';
          const isInFocus = task.status === 'in_progress' && Boolean(task.focus_started_at);
          const focusSummary = formatFocusDurationSummary(task.focus_logged_minutes);
          const pillarCfg = PILLAR_CONFIGS[task.pillar] || PILLAR_CONFIGS.general;

          return (
            <div
              key={task.id}
              style={{
                background: isInFocus || isDone ? 'var(--surface-subtle)' : 'var(--surface)',
                border: `1px solid ${
                  isInFocus
                    ? 'color-mix(in oklab, var(--emerald) 40%, transparent)'
                    : isDone
                      ? 'color-mix(in oklab, var(--emerald) 25%, transparent)'
                      : 'var(--border)'
                }`,
                borderRadius: 'var(--radius-md)',
                padding: '12px 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                boxShadow: 'none'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', minWidth: 0 }}>
                  <button
                    type="button"
                    onClick={() => onToggleComplete(task.id)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      padding: 0,
                      width: '44px',
                      height: '44px',
                      margin: '-10px -6px -10px -10px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      color: isDone ? 'var(--emerald)' : 'var(--text-muted)'
                    }}
                    aria-label={isDone ? 'Görevi geri al' : 'Görevi tamamla'}
                  >
                    {isDone ? <CheckCircle2 size={20} color="var(--emerald)" /> : <Circle size={20} />}
                  </button>
                  <div
                    style={{ minWidth: 0, flex: 1, cursor: onViewTask ? 'pointer' : 'default' }}
                    role={onViewTask ? 'button' : undefined}
                    tabIndex={onViewTask ? 0 : undefined}
                    aria-label={onViewTask ? `${task.title} detaylarını gör` : undefined}
                    onClick={onViewTask ? () => onViewTask(task) : undefined}
                    onKeyDown={
                      onViewTask
                        ? (e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onViewTask(task);
                            }
                          }
                        : undefined
                    }
                  >
                    <div
                      style={{
                        fontSize: '13px',
                        fontWeight: 800,
                        color: isDone ? 'var(--text-muted)' : 'var(--text-main)',
                        textDecoration: isDone ? 'line-through' : 'none',
                        wordBreak: 'break-word'
                      }}
                    >
                      {task.title}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', background: pillarCfg.bg, color: pillarCfg.color, fontWeight: 700 }}>
                        {pillarCfg.icon} {pillarCfg.label}
                      </span>
                      {isInFocus && (
                        <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', background: 'var(--emerald-bg)', color: 'var(--emerald)', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                          ⏱️ <FocusCountdownTicker task={task} variant="inline" />
                        </span>
                      )}
                      {task.due_time?.trim() && (
                        <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', background: 'var(--amber-bg)', color: 'var(--amber)', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                          🕐 {task.due_time.trim()}
                        </span>
                      )}
                      {task.focus_planned_minutes != null && Number(task.focus_planned_minutes) > 0 && !focusSummary && (
                        <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', background: 'var(--blue-bg)', color: 'var(--blue)', fontWeight: 700 }}>
                          ⏳ {formatPlannedDurationLabel(task.focus_planned_minutes)}
                        </span>
                      )}
                      {focusSummary && (
                        <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', background: 'var(--surface-subtle)', color: 'var(--text-muted)', fontWeight: 700 }}>
                          {task.focus_planned_minutes != null && Number(task.focus_planned_minutes) > 0
                            ? `${task.focus_logged_minutes ?? 0} / ${formatPlannedDurationLabel(task.focus_planned_minutes)} odak`
                            : focusSummary}
                        </span>
                      )}
                      {task.subtasks_progress && task.subtasks_progress.total > 0 && (
                        <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>
                          {task.subtasks_progress.completed}/{task.subtasks_progress.total} Adım
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '2px', flexShrink: 0 }}>
                  {!isDone && (
                    <button
                      type="button"
                      disabled={focusSubmittingId !== null}
                      onClick={() => (isInFocus ? onPauseFocus(task.id) : onStartFocus(task.id, task.focus_planned_minutes ?? focusDurationMinutes))}
                      style={{
                        background: isInFocus ? 'var(--emerald-bg)' : 'transparent',
                        border: isInFocus ? '1px solid color-mix(in oklab, var(--emerald) 30%, transparent)' : 'none',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        color: isInFocus ? 'var(--emerald)' : 'var(--text-muted)',
                        minWidth: '44px',
                        minHeight: '44px',
                        margin: '-8px 0 0 0',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                      }}
                      title={isInFocus ? 'Odak sayacını duraklat' : `${task.focus_planned_minutes ?? focusDurationMinutes} dk odak başlat`}
                      aria-label={isInFocus ? `${task.title} odağını duraklat` : `${task.title} için ${focusDurationMinutes} dk odak başlat`}
                    >
                      {isInFocus ? <Pause size={15} /> : <Play size={15} />}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleMit(task.id)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--amber)',
                      minWidth: '44px',
                      minHeight: '44px',
                      margin: '-8px -8px 0 0',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}
                    title="Odak listesinden çıkar"
                    aria-label="Odak listesinden çıkar"
                  >
                    <Flame size={16} fill="var(--amber)" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
