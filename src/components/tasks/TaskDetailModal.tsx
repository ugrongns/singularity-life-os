'use client';

import React from 'react';
import Link from 'next/link';
import {
  X,
  CheckCircle2,
  Circle,
  Flame,
  Timer,
  Clock,
  Calendar,
  Repeat,
  Users,
  CheckSquare,
  ArrowRight,
  Pause,
  Play,
  Edit2,
  Trash2
} from 'lucide-react';
import ModalShell from '@/components/ui/ModalShell';
import FocusCountdownTicker from '@/components/tasks/FocusCountdownTicker';
import {
  TaskItem,
  PILLAR_CONFIGS,
  PRIORITY_CONFIGS,
  formatTaskScheduleLabel,
  formatFocusDurationSummary,
  formatPlannedDurationLabel,
  resolveCrossModuleFollowUp
} from '@/lib/tasks-engine';
import { getTodayTurkeyDate, formatTurkishDisplayDate } from '@/lib/date-utils';

export interface TaskDetailModalProps {
  task: TaskItem | null;
  todayStr: string;
  habitsById: Map<string, { id: string; title: string; color?: string }>;
  schedulingTaskId: string | null;
  focusSubmittingId: string | null;
  focusDurationMinutes: number;
  onClose: () => void;
  onToggleComplete: (taskId: string) => void;
  onToggleSubtask: (taskId: string, subtaskId: string) => void;
  onQuickScheduleToday: (task: TaskItem) => void;
  onStartFocus: (taskId: string, durationMinutes?: number) => void;
  onPauseFocus: (taskId: string) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (taskId: string) => void;
}

export default function TaskDetailModal({
  task,
  todayStr,
  habitsById,
  schedulingTaskId,
  focusSubmittingId,
  focusDurationMinutes,
  onClose,
  onToggleComplete,
  onToggleSubtask,
  onQuickScheduleToday,
  onStartFocus,
  onPauseFocus,
  onEditTask,
  onDeleteTask
}: TaskDetailModalProps) {
  if (!task) return null;

  const isDone = task.status === 'completed';
  const isInFocus = task.status === 'in_progress' && Boolean(task.focus_started_at);
  const isRoutine = Boolean(task.recurrence && task.recurrence !== 'none');
  const isOverdue = Boolean(task.due_date && task.due_date < todayStr && !isDone);
  const isToday = task.due_date === todayStr;

  const pillarCfg = PILLAR_CONFIGS[task.pillar] || PILLAR_CONFIGS.general;
  const priorityCfg = PRIORITY_CONFIGS[task.priority] || PRIORITY_CONFIGS.medium;
  const scheduleLabel = formatTaskScheduleLabel(task, todayStr);
  const focusSummary = formatFocusDurationSummary(task.focus_logged_minutes);
  const completedDayStr =
    isDone && task.completed_at ? getTodayTurkeyDate(new Date(task.completed_at)) : null;
  const completedLabel = completedDayStr
    ? completedDayStr === todayStr
      ? 'Tamamlandı: Bugün'
      : `Tamamlandı: ${formatTurkishDisplayDate(completedDayStr)}`
    : null;

  const subtasks = task.subtasks || [];
  const completedSubtasks = subtasks.filter((s) => s.is_completed).length;
  const subtaskPercent = subtasks.length > 0 ? Math.round((completedSubtasks / subtasks.length) * 100) : 0;
  const linkedHabit = task.linked_habit_id ? habitsById.get(task.linked_habit_id) : undefined;
  const followUp = isDone ? resolveCrossModuleFollowUp(task) : null;

  const statusText = isDone
    ? 'Tamamlandı'
    : isInFocus
      ? 'Aktif Odakta'
      : task.status === 'in_progress'
        ? 'Devam Ediyor'
        : isOverdue
          ? 'Gecikmiş Görev'
          : 'Planlı Görev';

  return (
    <ModalShell
      isOpen={Boolean(task)}
      onClose={onClose}
      ariaLabel="Görev Detayı"
      overlayStyle={{ zIndex: 9999 }}
      contentStyle={{
        maxWidth: '540px',
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        padding: '20px',
        gap: '14px'
      }}
    >
      <div className="sheet-handle" style={{ marginBottom: '-6px' }} />

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', minWidth: 0, flex: 1 }}>
          <div
            aria-hidden="true"
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              background: pillarCfg.bg,
              color: pillarCfg.color,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '18px',
              flexShrink: 0,
              marginTop: '1px'
            }}
          >
            {pillarCfg.icon}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2
              style={{
                fontSize: '16px',
                fontWeight: 800,
                margin: 0,
                color: isDone ? 'var(--text-muted)' : 'var(--text-main)',
                textDecoration: isDone ? 'line-through' : 'none',
                lineHeight: 1.35,
                wordBreak: 'break-word'
              }}
            >
              {task.title}
            </h2>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', fontWeight: 600 }}>
              {statusText}
              {isRoutine ? ' · Periyodik İş' : ''}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Kapat"
          style={{
            width: '32px',
            height: '32px',
            borderRadius: '8px',
            border: '1px solid var(--border)',
            background: 'var(--surface-subtle)',
            color: 'var(--text-muted)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0
          }}
        >
          <X size={16} />
        </button>
      </div>

      {/* Scrollable Content */}
      <div
        style={{
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          paddingRight: '2px'
        }}
      >
        {/* Meta Rozetleri */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
          <span
            style={{
              fontSize: '11px',
              padding: '3px 8px',
              borderRadius: '6px',
              background: pillarCfg.bg,
              color: pillarCfg.color,
              fontWeight: 700
            }}
          >
            {pillarCfg.icon} {pillarCfg.label}
          </span>

          <span
            style={{
              fontSize: '11px',
              padding: '3px 8px',
              borderRadius: '6px',
              background: priorityCfg.bg,
              color: priorityCfg.color,
              fontWeight: 700
            }}
          >
            {priorityCfg.badge} {priorityCfg.label}
          </span>

          {task.is_mit === 1 && (
            <span
              style={{
                fontSize: '11px',
                padding: '3px 8px',
                borderRadius: '6px',
                background: 'rgba(245, 158, 11, 0.15)',
                color: '#F59E0B',
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <Flame size={12} fill="#F59E0B" /> Günün Odağı (MIT)
            </span>
          )}

          {isInFocus && (
            <span
              style={{
                fontSize: '11px',
                padding: '3px 8px',
                borderRadius: '6px',
                background: 'var(--emerald-bg)',
                color: '#10B981',
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                fontVariantNumeric: 'tabular-nums'
              }}
            >
              <Timer size={12} /> Odakta • <FocusCountdownTicker task={task} variant="inline" />
            </span>
          )}

          {task.focus_planned_minutes != null && Number(task.focus_planned_minutes) > 0 && (
            <span
              style={{
                fontSize: '11px',
                padding: '3px 8px',
                borderRadius: '6px',
                background: 'rgba(59, 130, 246, 0.12)',
                color: '#3B82F6',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <Clock size={12} /> Tahmini: {formatPlannedDurationLabel(task.focus_planned_minutes)}
            </span>
          )}

          {focusSummary && (
            <span
              style={{
                fontSize: '11px',
                padding: '3px 8px',
                borderRadius: '6px',
                background: 'var(--surface-subtle)',
                color: 'var(--text-muted)',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <Timer size={12} /> {focusSummary}
            </span>
          )}

          {isDone && completedLabel ? (
            <span
              style={{
                fontSize: '11px',
                padding: '3px 8px',
                borderRadius: '6px',
                background: 'rgba(16, 185, 129, 0.14)',
                color: 'var(--emerald)',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <CheckCircle2 size={12} />
              {completedLabel}
            </span>
          ) : (
            scheduleLabel && (
              <span
                style={{
                  fontSize: '11px',
                  padding: '3px 8px',
                  borderRadius: '6px',
                  background: isOverdue
                    ? 'var(--rose-bg)'
                    : isToday
                      ? 'var(--amber-bg)'
                      : 'var(--surface-subtle)',
                  color: isOverdue
                    ? 'var(--rose)'
                    : isToday
                      ? 'var(--amber)'
                      : 'var(--text-muted)',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                {task.due_date ? <Calendar size={12} /> : <Clock size={12} />}
                {scheduleLabel}
              </span>
            )
          )}

          {task.start_date && (
            <span
              style={{
                fontSize: '11px',
                padding: '3px 8px',
                borderRadius: '6px',
                background: 'var(--surface-subtle)',
                color: 'var(--text-muted)',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <Calendar size={12} /> Başlangıç: {formatTurkishDisplayDate(task.start_date)}
            </span>
          )}

          {isRoutine && (
            <span
              style={{
                fontSize: '11px',
                padding: '3px 8px',
                borderRadius: '6px',
                background: 'rgba(6, 182, 212, 0.14)',
                color: '#06B6D4',
                border: '1px solid rgba(6, 182, 212, 0.3)',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <Repeat size={12} />{' '}
              {task.recurrence === 'daily'
                ? 'Günlük Rutin'
                : task.recurrence === 'weekly'
                  ? 'Haftalık Rutin'
                  : 'Aylık Rutin'}
              {task.recurrence_limit ? ` (${task.recurrence_count ?? 1}/${task.recurrence_limit})` : ''}
              {!task.recurrence_limit && task.recurrence_end_date
                ? ` · Bitiş: ${formatTurkishDisplayDate(task.recurrence_end_date)}`
                : ''}
            </span>
          )}

          {task.is_family_shared === 1 && (
            <span
              style={{
                fontSize: '11px',
                padding: '3px 8px',
                borderRadius: '6px',
                background: 'rgba(236, 72, 153, 0.12)',
                color: '#EC4899',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <Users size={12} />{' '}
              {task.assigned_member_name
                ? `${task.assigned_member_avatar || '👤'} ${task.assigned_member_name}`
                : 'Ortak (Tüm Aile)'}
            </span>
          )}

          {linkedHabit && (
            <span
              style={{
                fontSize: '11px',
                padding: '3px 8px',
                borderRadius: '6px',
                background: 'rgba(16, 185, 129, 0.12)',
                color: '#059669',
                border: '1px solid rgba(16, 185, 129, 0.25)',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <Repeat size={12} /> Alışkanlık: {linkedHabit.title}
            </span>
          )}
        </div>

        {/* Açıklama / Notlar */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '0.03em' }}>
            AÇIKLAMA / NOTLAR
          </div>
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              fontSize: '13px',
              lineHeight: 1.55,
              color: task.description?.trim() ? 'var(--text-main)' : 'var(--text-muted)',
              fontStyle: task.description?.trim() ? 'normal' : 'italic',
              whiteSpace: 'pre-line',
              wordBreak: 'break-word'
            }}
          >
            {task.description?.trim() ? task.description.trim() : 'Bu görev için açıklama eklenmemiş.'}
          </div>
        </div>

        {/* Alt Görevler (Checklist) */}
        {subtasks.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 800,
                  color: 'var(--text-muted)',
                  letterSpacing: '0.03em',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px'
                }}
              >
                <CheckSquare size={13} />
                ALT GÖREVLER ({completedSubtasks}/{subtasks.length})
              </span>
              <span style={{ fontSize: '11px', fontWeight: 800, color: subtaskPercent === 100 ? '#10B981' : 'var(--text-muted)' }}>
                %{subtaskPercent}
              </span>
            </div>

            <div style={{ width: '100%', height: '5px', background: 'var(--surface-subtle)', borderRadius: '999px', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${subtaskPercent}%`,
                  height: '100%',
                  background: '#10B981',
                  transition: 'width 0.2s ease'
                }}
              />
            </div>

            <div
              style={{
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border)',
                background: 'var(--surface-subtle)',
                padding: '6px 10px',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px'
              }}
            >
              {subtasks.map((st) => {
                const subHabit = st.linked_habit_id ? habitsById.get(st.linked_habit_id) : undefined;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onToggleSubtask(task.id, st.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      width: '100%',
                      minHeight: '38px',
                      padding: '6px 4px',
                      background: 'transparent',
                      border: 'none',
                      borderRadius: '6px',
                      textAlign: 'left',
                      cursor: 'pointer',
                      fontSize: '13px',
                      color: st.is_completed ? 'var(--text-muted)' : 'var(--text-main)',
                      textDecoration: st.is_completed ? 'line-through' : 'none'
                    }}
                  >
                    {st.is_completed ? (
                      <CheckCircle2 size={17} color="#10B981" style={{ flexShrink: 0 }} />
                    ) : (
                      <Circle size={17} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                    )}
                    <span style={{ flex: 1, wordBreak: 'break-word' }}>{st.title}</span>
                    {subHabit && (
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 700,
                          padding: '1px 6px',
                          borderRadius: '999px',
                          background: 'rgba(16, 185, 129, 0.12)',
                          color: '#059669',
                          border: '1px solid rgba(16, 185, 129, 0.25)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '3px',
                          flexShrink: 0
                        }}
                      >
                        <Repeat size={10} /> {subHabit.title}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Tamamlanmış Köprü Görevinde Kaynak Modül Bağlantısı */}
        {followUp && (
          <Link
            href={followUp.href}
            style={{
              fontSize: '12px',
              fontWeight: 800,
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid rgba(236, 72, 153, 0.35)',
              background: 'rgba(236, 72, 153, 0.1)',
              color: '#EC4899',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '6px'
            }}
          >
            <span>{followUp.label}</span>
            <ArrowRight size={14} />
          </Link>
        )}
      </div>

      {/* Footer Hızlı Aksiyonlar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          paddingTop: '12px',
          borderTop: '1px solid var(--border)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => onToggleComplete(task.id)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '8px 12px',
              minHeight: '38px',
              borderRadius: '8px',
              border: `1px solid ${isDone ? 'var(--border)' : 'rgba(16, 185, 129, 0.45)'}`,
              background: isDone ? 'var(--surface-subtle)' : 'rgba(16, 185, 129, 0.12)',
              color: isDone ? 'var(--text-main)' : '#10B981',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            {isDone ? <Circle size={14} /> : <CheckCircle2 size={14} />}
            <span>{isDone ? 'Geri Al' : 'Tamamla'}</span>
          </button>

          {!isDone && (
            <button
              type="button"
              disabled={schedulingTaskId === task.id}
              onClick={() => onQuickScheduleToday(task)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '8px 12px',
                minHeight: '38px',
                borderRadius: '8px',
                border: '1px solid rgba(99, 102, 241, 0.35)',
                background: 'rgba(99, 102, 241, 0.1)',
                color: '#6366F1',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                opacity: schedulingTaskId === task.id ? 0.6 : 1
              }}
            >
              <Clock size={14} />
              <span>{schedulingTaskId === task.id ? 'Bloklanıyor...' : 'Zaman Blokla'}</span>
            </button>
          )}

          {!isDone && (
            <button
              type="button"
              disabled={focusSubmittingId !== null}
              onClick={() =>
                isInFocus
                  ? onPauseFocus(task.id)
                  : onStartFocus(task.id, task.focus_planned_minutes ?? focusDurationMinutes)
              }
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '8px 12px',
                minHeight: '38px',
                borderRadius: '8px',
                border: `1px solid ${isInFocus ? 'rgba(16, 185, 129, 0.45)' : 'var(--border)'}`,
                background: isInFocus ? 'rgba(16, 185, 129, 0.15)' : 'var(--surface-subtle)',
                color: isInFocus ? '#10B981' : 'var(--text-main)',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                opacity: focusSubmittingId !== null ? 0.6 : 1
              }}
            >
              {isInFocus ? <Pause size={14} /> : <Play size={14} />}
              <span>{isInFocus ? 'Duraklat' : 'Odaklan'}</span>
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginLeft: 'auto' }}>
          <button
            type="button"
            onClick={() => {
              onClose();
              onDeleteTask(task.id);
            }}
            aria-label={isRoutine ? 'Rutini sil veya bu seferi atla' : 'Görevi sil'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
              padding: '8px 10px',
              minHeight: '38px',
              borderRadius: '8px',
              border: '1px solid rgba(244, 63, 94, 0.35)',
              background: 'rgba(244, 63, 94, 0.08)',
              color: 'var(--rose)',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            <Trash2 size={14} />
            <span>Sil</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onEditTask(task);
            }}
            className="btn-primary"
            style={{
              width: 'auto',
              marginTop: 0,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              minHeight: '38px',
              fontSize: '12px',
              fontWeight: 800
            }}
          >
            <Edit2 size={14} />
            <span>Düzenle</span>
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
