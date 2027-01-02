'use client';

import React from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Circle,
  Flame,
  Timer,
  Clock,
  Calendar,
  Repeat,
  Users,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Pause,
  Play,
  Edit2,
  Trash2
} from 'lucide-react';
import {
  TaskItem,
  PILLAR_CONFIGS,
  PRIORITY_CONFIGS,
  formatTaskScheduleLabel,
  formatFocusDurationSummary,
  formatPlannedDurationLabel,
  formatRecurrenceLabel,
  resolveCrossModuleFollowUp
} from '@/lib/tasks-engine';
import { getTodayTurkeyDate, shiftTurkeyDate, formatTurkishDisplayDate } from '@/lib/date-utils';
import FocusCountdownTicker from '@/components/tasks/FocusCountdownTicker';

export interface TaskCardItemProps {
  task: TaskItem;
  todayStr: string;
  missedPreviousCount?: number;
  isExpanded: boolean;
  habitsById: Map<string, { id: string; title: string; color?: string }>;
  reschedulingId: string | null;
  deleteActionLoading: boolean;
  schedulingTaskId: string | null;
  focusSubmittingId: string | null;
  focusDurationMinutes: number;
  renderLeftAccent: (color: string) => React.ReactNode;
  actionIconBtnStyle: (highlight?: boolean, color?: string) => React.CSSProperties;
  onToggleComplete: (taskId: string) => void;
  onToggleExpand: (taskId: string) => void;
  onToggleSubtask: (taskId: string, subtaskId: string) => void;
  onSkipOccurrence: (task: TaskItem) => void;
  onRescheduleTask: (taskId: string, targetDate: string) => void;
  onQuickScheduleToday: (task: TaskItem) => void;
  onStartFocus: (taskId: string, durationMinutes?: number) => void;
  onPauseFocus: (taskId: string) => void;
  onToggleMit: (taskId: string) => void;
  onViewTask?: (task: TaskItem) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (taskId: string) => void;
}

export default function TaskCardItem({
  task,
  todayStr,
  missedPreviousCount = 0,
  isExpanded,
  habitsById,
  reschedulingId,
  deleteActionLoading,
  schedulingTaskId,
  focusSubmittingId,
  focusDurationMinutes,
  renderLeftAccent,
  actionIconBtnStyle,
  onToggleComplete,
  onToggleExpand,
  onToggleSubtask,
  onSkipOccurrence,
  onRescheduleTask,
  onQuickScheduleToday,
  onStartFocus,
  onPauseFocus,
  onToggleMit,
  onViewTask,
  onEditTask,
  onDeleteTask
}: TaskCardItemProps) {
  const isDone = task.status === 'completed';
  const isInFocus = task.status === 'in_progress' && Boolean(task.focus_started_at);
  const focusSummary = formatFocusDurationSummary(task.focus_logged_minutes);
  const pillarCfg = PILLAR_CONFIGS[task.pillar] || PILLAR_CONFIGS.general;
  const priorityCfg = PRIORITY_CONFIGS[task.priority] || PRIORITY_CONFIGS.medium;

  const isRoutine = Boolean(task.recurrence && task.recurrence !== 'none');
  const isOverdue = Boolean(task.due_date && task.due_date < todayStr && !isDone);
  const isToday = task.due_date === todayStr;
  const scheduleLabel = formatTaskScheduleLabel(task, todayStr);
  const completedDayStr = isDone && task.completed_at
    ? getTodayTurkeyDate(new Date(task.completed_at))
    : null;
  const completedLabel = completedDayStr
    ? completedDayStr === todayStr
      ? 'Tamamlandı: Bugün'
      : `Tamamlandı: ${completedDayStr.slice(8, 10)}.${completedDayStr.slice(5, 7)}`
    : null;
  const repeatCount = (task as TaskItem & { completedRepeatCount?: number }).completedRepeatCount;

  return (
    <div
      className="card"
      style={{
        position: 'relative',
        overflow: 'hidden',
        padding: '12px 16px 12px 18px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        borderColor: isInFocus
          ? 'color-mix(in oklab, var(--emerald) 40%, transparent)'
          : isRoutine && !isDone
            ? 'color-mix(in oklab, var(--blue) 30%, transparent)'
            : undefined,
        background: isInFocus || isDone
          ? 'var(--surface-subtle)'
          : 'var(--surface)',
        opacity: isDone ? 0.75 : 1,
        transition: 'all 0.15s ease'
      }}
    >
      {renderLeftAccent(isDone ? 'var(--border)' : isInFocus ? 'var(--emerald)' : isRoutine ? 'var(--blue)' : pillarCfg.color)}
      {/* Üst Kısım: Checkbox + Başlık + Aksiyonlar */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', minWidth: '200px', flex: '1 1 200px' }}>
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
              margin: '-9px -4px -9px -9px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: isDone ? 'var(--emerald)' : 'var(--text-muted)',
              flexShrink: 0
            }}
            aria-label={isDone ? 'Görevi geri al' : 'Görevi tamamla'}
          >
            {isDone ? <CheckCircle2 size={22} color="var(--emerald)" /> : <Circle size={22} />}
          </button>

          <div
            style={{ minWidth: 0, flex: 1, cursor: onViewTask ? 'pointer' : 'default' }}
            onClick={
              onViewTask
                ? (e) => {
                    const target = e.target as HTMLElement;
                    if (target.closest('button, a')) return;
                    onViewTask(task);
                  }
                : undefined
            }
          >
            <div
              role={onViewTask ? 'button' : undefined}
              tabIndex={onViewTask ? 0 : undefined}
              aria-label={onViewTask ? `${task.title} detaylarını gör` : undefined}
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
              style={{
                fontSize: '14px',
                fontWeight: 800,
                color: isDone ? 'var(--text-muted)' : 'var(--text-main)',
                textDecoration: isDone ? 'line-through' : 'none',
                lineHeight: 1.4,
                wordBreak: 'break-word'
              }}
            >
              {task.title}
            </div>

            {task.description && (
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px', lineHeight: 1.4 }}>
                {task.description}
              </div>
            )}

            {/* Rozet Şeridi */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
              {/* Pillar */}
              <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', background: pillarCfg.bg, color: pillarCfg.color, fontWeight: 700 }}>
                {pillarCfg.icon} {pillarCfg.label}
              </span>

              {/* Öncelik */}
              <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', background: priorityCfg.bg, color: priorityCfg.color, fontWeight: 700 }}>
                {priorityCfg.badge} {priorityCfg.label}
              </span>

              {/* MIT Rozeti */}
              {task.is_mit === 1 && (
                <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', background: 'var(--amber-bg)', color: 'var(--amber)', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                  <Flame size={11} fill="var(--amber)" /> MIT Odak
                </span>
              )}

              {/* Aktif Odak / Toplam Pomodoro Rozeti */}
              {isInFocus && (
                <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', background: 'var(--emerald-bg)', color: 'var(--emerald)', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '3px', fontVariantNumeric: 'tabular-nums' }}>
                  <Timer size={10} /> Odakta • <FocusCountdownTicker task={task} variant="inline" />
                </span>
              )}
              {!isInFocus && task.status === 'in_progress' && (
                <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', background: 'var(--amber-bg)', color: 'var(--amber)', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                  <Timer size={10} /> Devam Ediyor
                </span>
              )}
              {task.focus_planned_minutes != null && Number(task.focus_planned_minutes) > 0 && !focusSummary && (
                <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', background: 'var(--blue-bg)', color: 'var(--blue)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                  <Clock size={10} /> {formatPlannedDurationLabel(task.focus_planned_minutes)}
                </span>
              )}
              {focusSummary && (
                <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', background: 'var(--surface-subtle)', color: 'var(--text-muted)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                  <Timer size={10} /> {task.focus_planned_minutes != null && Number(task.focus_planned_minutes) > 0
                    ? `${task.focus_logged_minutes ?? 0} / ${formatPlannedDurationLabel(task.focus_planned_minutes)} odak`
                    : focusSummary}
                </span>
              )}

              {/* Tamamlanma Tarihi (Tamamlananlar) veya Vade Tarihi & Saat */}
              {isDone && completedLabel ? (
                <span
                  style={{
                    fontSize: '10px',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    background: 'var(--emerald-bg)',
                    color: 'var(--emerald)',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px'
                  }}
                >
                  <CheckCircle2 size={10} />
                  {completedLabel}
                </span>
              ) : scheduleLabel && (
                <span
                  style={{
                    fontSize: '10px',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    background: isOverdue ? 'var(--rose-bg)' : isToday ? 'var(--amber-bg)' : 'var(--surface-subtle)',
                    color: isOverdue ? 'var(--rose)' : isToday ? 'var(--amber)' : 'var(--text-muted)',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px'
                  }}
                >
                  {task.due_date ? <Calendar size={10} /> : <Clock size={10} />}
                  {scheduleLabel}
                </span>
              )}

              {/* Tekrarlama */}
              {task.recurrence && task.recurrence !== 'none' && (
                <span style={{ fontSize: '10px', padding: '1px 7px', borderRadius: '4px', background: 'var(--blue-bg)', color: 'var(--blue)', border: '1px solid color-mix(in oklab, var(--blue) 30%, transparent)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                  <Repeat size={10} /> {formatRecurrenceLabel(task.recurrence, task.recurrence_rule_json)}
                  {task.recurrence_limit ? ` (${task.recurrence_count ?? 1}/${task.recurrence_limit})` : ''}
                  {!task.recurrence_limit && task.recurrence_end_date ? ` · Bitiş: ${formatTurkishDisplayDate(task.recurrence_end_date)}` : ''}
                </span>
              )}

              {/* Tamamlananlar sekmesinde tekilleştirilen rutin tekrar sayısı */}
              {isDone && repeatCount && repeatCount > 1 && (
                <span
                  title={`Bu rutin toplam ${repeatCount} kez tamamlandı`}
                  style={{
                    fontSize: '10px',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    background: 'var(--emerald-bg)',
                    color: 'var(--emerald)',
                    border: '1px solid color-mix(in oklab, var(--emerald) 30%, transparent)',
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '2px'
                  }}
                >
                  ✓ {repeatCount}x
                </span>
              )}

              {/* Başlangıç Tarihi (Uzun süren tek seferlik işler) */}
              {task.recurrence === 'none' && task.start_date && (
                <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', background: 'var(--surface-subtle)', color: 'var(--text-muted)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                  <Calendar size={10} /> Başlangıç: {formatTurkishDisplayDate(task.start_date)}
                </span>
              )}

              {/* Önceki günlerden tekilleştirilmiş günlük rutin bilgisi */}
              {missedPreviousCount > 0 && (
                <span
                  title="Bu günlük rutinin önceki günlerden tamamlanmamış kopyası bugünkü satırda tekilleştirildi"
                  style={{
                    fontSize: '10px',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    background: 'var(--amber-bg)',
                    color: 'var(--amber)',
                    border: '1px solid color-mix(in oklab, var(--amber) 30%, transparent)',
                    fontWeight: 700
                  }}
                >
                  ⚠️ {missedPreviousCount > 1 ? `${missedPreviousCount} önceki gün atlandı` : 'Dün atlandı'}
                </span>
              )}

              {/* Aile Paylaşımı / Üye */}
              {task.is_family_shared === 1 && (
                <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '4px', background: 'var(--rose-bg)', color: 'var(--rose)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                  <Users size={10} /> {task.assigned_member_name ? `${task.assigned_member_avatar || '👤'} ${task.assigned_member_name}` : 'Aile'}
                </span>
              )}

              {/* Bağlı Alışkanlık Rozeti */}
              {task.linked_habit_id && habitsById.get(task.linked_habit_id) && (
                <span
                  title="Bağlı alışkanlık: görev işaretlendiğinde otomatik senkronlanır"
                  style={{
                    fontSize: '10px',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    background: 'var(--emerald-bg)',
                    color: 'var(--emerald)',
                    border: '1px solid color-mix(in oklab, var(--emerald) 30%, transparent)',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px'
                  }}
                >
                  <Repeat size={10} /> {habitsById.get(task.linked_habit_id)?.title}
                </span>
              )}

              {/* Alt Görev Sayacı Rozeti */}
              {task.subtasks_progress && task.subtasks_progress.total > 0 && (
                <button
                  type="button"
                  onClick={() => onToggleExpand(task.id)}
                  style={{
                    border: '1px solid var(--border)',
                    background: 'var(--surface-subtle)',
                    color: task.subtasks_progress.percent === 100 ? 'var(--emerald)' : 'var(--text-main)',
                    fontSize: '10px',
                    fontWeight: 700,
                    padding: '1px 6px',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px'
                  }}
                >
                  <CheckSquare size={10} />
                  <span>{task.subtasks_progress.completed}/{task.subtasks_progress.total} Adım</span>
                  {isExpanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                </button>
              )}

              {/* Tamamlanmış Köprü Görevinde Kaynak Modüle Geri-Yazım Kısayolu */}
              {isDone && (() => {
                const followUp = resolveCrossModuleFollowUp(task);
                if (!followUp) return null;
                return (
                  <Link
                    href={followUp.href}
                    style={{
                      fontSize: '10px',
                      fontWeight: 800,
                      padding: '2px 7px',
                      borderRadius: '4px',
                      border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)',
                      background: 'var(--rose-bg)',
                      color: 'var(--rose)',
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '3px'
                    }}
                  >
                    <span>{followUp.label}</span>
                    <ArrowRight size={10} />
                  </Link>
                );
              })()}
            </div>
          </div>
        </div>

        {/* Sağ Aksiyon Butonları (Tek Aksiyon Grubu) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0, marginLeft: 'auto', flexWrap: 'wrap' }}>
          {/* Gecikmiş periyodik rutinde tek tıkla bu tekrarı atla */}
          {!isDone && isOverdue && isRoutine && (
            <button
              type="button"
              disabled={deleteActionLoading || reschedulingId !== null}
              onClick={() => onSkipOccurrence(task)}
              style={{
                ...actionIconBtnStyle(false, 'var(--blue)'),
                width: 'auto',
                padding: '0 8px',
                fontSize: '10px',
                fontWeight: 800,
                background: 'var(--blue-bg)',
                border: '1px solid color-mix(in oklab, var(--blue) 30%, transparent)'
              }}
              title="Önceki tekrarı atla ve sonraki periyoda geç"
            >
              ⏭ {task.recurrence === 'daily' ? 'Dünü Atla' : 'Tekrarı Atla'}
            </button>
          )}
          {/* Tek Tıkla Erteleme / Bugüne Al */}
          {!isDone && isOverdue && (
            <button
              type="button"
              disabled={reschedulingId !== null}
              onClick={() => onRescheduleTask(task.id, todayStr)}
              aria-label={`${task.title} görevini bugüne al`}
              style={{
                ...actionIconBtnStyle(false, 'var(--amber)'),
                width: 'auto',
                padding: '0 8px',
                fontSize: '10px',
                fontWeight: 800,
                background: 'var(--amber-bg)',
                border: '1px solid color-mix(in oklab, var(--amber) 30%, transparent)'
              }}
              title="Bugüne al"
            >
              ☀️ Bugüne Al
            </button>
          )}
          {!isDone && task.due_date !== shiftTurkeyDate(todayStr, 1) && (
            <button
              type="button"
              disabled={reschedulingId !== null}
              onClick={() => onRescheduleTask(task.id, shiftTurkeyDate(todayStr, 1))}
              aria-label={`${task.title} görevini yarına ertele`}
              style={{
                ...actionIconBtnStyle(false, isOverdue ? 'var(--blue)' : 'var(--text-muted)'),
                width: 'auto',
                padding: '0 8px',
                fontSize: '10px',
                fontWeight: 700,
                background: isOverdue ? 'var(--blue-bg)' : 'var(--surface-subtle)',
                border: isOverdue ? '1px solid color-mix(in oklab, var(--blue) 30%, transparent)' : '1px solid var(--border)'
              }}
              title="Yarına ertele"
            >
              {isOverdue ? '📅 Yarına Ertele' : '⏭ Yarına'}
            </button>
          )}

          {/* Tek Tıkla Saate Blokla / Zaten Bloklandı Durumu Butonu */}
          {!isDone && (() => {
            const scheduled = task.scheduled_time_block;
            const isAlreadyScheduled = Boolean(scheduled);
            return (
              <button
                type="button"
                disabled={schedulingTaskId === task.id}
                onClick={() => onQuickScheduleToday(task)}
                style={{
                  ...actionIconBtnStyle(false, isAlreadyScheduled ? 'var(--emerald)' : 'var(--indigo)'),
                  background: isAlreadyScheduled
                    ? 'var(--emerald-bg)'
                    : 'var(--indigo-bg)',
                  border: isAlreadyScheduled
                    ? '1px solid color-mix(in oklab, var(--emerald) 30%, transparent)'
                    : '1px solid color-mix(in oklab, var(--indigo) 30%, transparent)'
                }}
                title={
                  scheduled
                    ? `Zaman bloklamada: ${scheduled.date} ${scheduled.start_time}–${scheduled.end_time}`
                    : task.due_date
                      ? `${task.due_date} için zaman bloğuna yerleştir`
                      : 'Bugün zaman bloğuna yerleştir'
                }
                aria-label={
                  scheduled
                    ? `${task.title} zaten zaman bloklamada`
                    : `${task.title} görevini zaman bloğuna yerleştir`
                }
              >
                <Clock size={15} />
              </button>
            );
          })()}

          {/* Odaklan / Duraklat (Pomodoro) Butonu */}
          {!isDone && (
            <button
              type="button"
              disabled={focusSubmittingId !== null}
              onClick={() => (isInFocus ? onPauseFocus(task.id) : onStartFocus(task.id, task.focus_planned_minutes ?? focusDurationMinutes))}
              style={{
                ...actionIconBtnStyle(false, isInFocus ? 'var(--emerald)' : 'var(--text-muted)'),
                background: isInFocus ? 'var(--emerald-bg)' : 'var(--surface-subtle)',
                border: `1px solid ${isInFocus ? 'color-mix(in oklab, var(--emerald) 30%, transparent)' : 'var(--border)'}`
              }}
              title={isInFocus ? 'Odak sayacını duraklat' : `Odaklan (${task.focus_planned_minutes ?? focusDurationMinutes} dk)`}
              aria-label={isInFocus ? `${task.title} odağını duraklat` : `${task.title} için odak başlat`}
            >
              {isInFocus ? <Pause size={15} /> : <Play size={15} />}
            </button>
          )}

          {/* MIT Toggle Butonu */}
          {!isDone && (
            <button
              type="button"
              onClick={() => onToggleMit(task.id)}
              style={actionIconBtnStyle(task.is_mit === 1, task.is_mit === 1 ? 'var(--amber)' : 'var(--text-muted)')}
              title={task.is_mit === 1 ? 'Odak listesinden çıkar' : 'Günün odağına (MIT) al'}
              aria-label={task.is_mit === 1 ? 'Odak listesinden çıkar' : 'Günün odağına al'}
            >
              <Flame size={15} fill={task.is_mit === 1 ? 'var(--amber)' : 'none'} />
            </button>
          )}

          {/* Düzenle */}
          <button
            type="button"
            onClick={() => onEditTask(task)}
            style={actionIconBtnStyle(false, 'var(--text-muted)')}
            title="Görevi Düzenle"
            aria-label="Görevi Düzenle"
          >
            <Edit2 size={15} />
          </button>

          {/* Sil */}
          <button
            type="button"
            onClick={() => onDeleteTask(task.id)}
            style={actionIconBtnStyle(false, 'var(--rose)')}
            title={isRoutine ? 'Rutini Sil veya Bu Seferi Atla' : 'Görevi Sil'}
            aria-label={isRoutine ? 'Rutini Sil veya Bu Seferi Atla' : 'Görevi Sil'}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      {/* Açılır Alt Görevler (Micro-Checklist) */}
      {isExpanded && task.subtasks && task.subtasks.length > 0 && (
        <div
          style={{
            marginTop: '4px',
            padding: '10px 12px',
            background: 'var(--surface-subtle)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2px' }}>
            <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)' }}>
              ALT ADIMLAR ({task.subtasks_progress?.completed}/{task.subtasks_progress?.total})
            </span>
            <span style={{ fontSize: '10px', color: 'var(--emerald)', fontWeight: 700 }}>
              %{task.subtasks_progress?.percent} Tamamlandı
            </span>
          </div>

          {task.subtasks.map(st => {
            const linkedHabit = st.linked_habit_id ? habitsById.get(st.linked_habit_id) : undefined;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onToggleSubtask(task.id, st.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: 'pointer',
                  fontSize: '12px',
                  color: st.is_completed ? 'var(--text-muted)' : 'var(--text-main)',
                  textDecoration: st.is_completed ? 'line-through' : 'none',
                  padding: '6px 0',
                  minHeight: '36px',
                  width: '100%',
                  background: 'transparent',
                  border: 'none',
                  textAlign: 'left'
                }}
              >
                {st.is_completed ? (
                  <CheckCircle2 size={16} color="var(--emerald)" style={{ flexShrink: 0 }} />
                ) : (
                  <Circle size={16} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                )}
                <span>{st.title}</span>
                {linkedHabit && (
                  <span
                    style={{
                      marginLeft: 'auto',
                      fontSize: '10px',
                      fontWeight: 700,
                      padding: '1px 6px',
                      borderRadius: '999px',
                      background: 'var(--emerald-bg)',
                      color: 'var(--emerald)',
                      border: '1px solid color-mix(in oklab, var(--emerald) 30%, transparent)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '3px',
                      textDecoration: 'none',
                      flexShrink: 0
                    }}
                  >
                    <Repeat size={10} /> {linkedHabit.title}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
