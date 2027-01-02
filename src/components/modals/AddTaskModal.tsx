'use client';

import React, { useState, useEffect, useRef } from 'react';
import ModalShell from '@/components/ui/ModalShell';
import ScopeToggle from '@/components/ui/ScopeToggle';
import {
  X,
  Plus,
  Trash2,
  Flame,
  AlertCircle
} from 'lucide-react';
import {
  TaskItem,
  TaskPillar,
  TaskPriority,
  TaskRecurrence,
  TaskRecurrenceRule,
  Subtask,
  PILLAR_CONFIGS,
  PRIORITY_CONFIGS,
  TASK_DURATION_PRESETS,
  ISO_WEEKDAY_LABELS,
  formatPlannedDurationLabel,
  formatRecurrenceLabel,
  parseOptionalPlannedMinutes,
  parseRecurrenceRule
} from '@/lib/tasks-engine';
import { getTodayTurkeyDate } from '@/lib/date-utils';

interface HabitOption {
  id: string;
  title: string;
  color?: string;
}

interface AddTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (msg?: string, data?: { task_id?: string; follow_up_action?: import('@/lib/tasks-engine').CrossModuleFollowUp | null; [key: string]: unknown }) => void;
  members?: Array<{ id: string; name: string; avatar: string }>;
  habits?: HabitOption[];
  initialData?: Partial<TaskItem> | null;
}

export default function AddTaskModal({
  isOpen,
  onClose,
  onSuccess,
  members = [],
  habits: externalHabits,
  initialData = null
}: AddTaskModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [pillar, setPillar] = useState<TaskPillar>('general');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [isMit, setIsMit] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [plannedMinutes, setPlannedMinutes] = useState('');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('none');
  const [recurrenceInterval, setRecurrenceInterval] = useState('2');
  const [recurrenceDaysOfWeek, setRecurrenceDaysOfWeek] = useState<number[]>([]);
  const [monthlyMode, setMonthlyMode] = useState<'day_of_month' | 'last_day' | 'nth_weekday'>('day_of_month');
  const [monthlyNthWeek, setMonthlyNthWeek] = useState<1 | 2 | 3 | 4 | -1>(1);
  const [monthlyWeekday, setMonthlyWeekday] = useState<number>(1);
  const [recurrenceEndMode, setRecurrenceEndMode] = useState<'forever' | 'count' | 'date'>('forever');
  const [recurrenceLimit, setRecurrenceLimit] = useState('');
  const [recurrenceEndDate, setRecurrenceEndDate] = useState('');
  const [isFamilyShared, setIsFamilyShared] = useState(false);
  const [assignedMemberId, setAssignedMemberId] = useState('');
  const [linkedHabitId, setLinkedHabitId] = useState('');
  const [fetchedHabits, setFetchedHabits] = useState<HabitOption[]>([]);

  // Alt görevler
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newSubtaskHabitId, setNewSubtaskHabitId] = useState('');

  const availableHabits = externalHabits ?? fetchedHabits;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const membersRef = useRef(members);
  membersRef.current = members;

  useEffect(() => {
    if (isOpen) {
      if (initialData) {
        setTitle(initialData.title || '');
        setDescription(initialData.description || '');
        setPillar((initialData.pillar as TaskPillar) || 'general');
        setPriority((initialData.priority as TaskPriority) || 'medium');
        setIsMit(Boolean(initialData.is_mit));
        setStartDate(initialData.start_date || '');
        setDueDate(initialData.due_date || '');
        setDueTime(initialData.due_time || '');
        setPlannedMinutes(
          initialData.focus_planned_minutes != null && Number(initialData.focus_planned_minutes) > 0
            ? String(initialData.focus_planned_minutes)
            : ''
        );
        const initRec = (initialData.recurrence as TaskRecurrence) || 'none';
        const initRule = parseRecurrenceRule(initialData.recurrence_rule_json);
        setRecurrence(initRec);
        setRecurrenceInterval(String(initRule?.interval ?? (initRec === 'interval_days' ? 2 : 1)));
        setRecurrenceDaysOfWeek(initRule?.days_of_week ?? []);
        setMonthlyMode(initRule?.monthly_mode ?? 'day_of_month');
        setMonthlyNthWeek(initRule?.nth_week ?? 1);
        setMonthlyWeekday(initRule?.weekday ?? 1);
        if (initialData.recurrence_limit) {
          setRecurrenceEndMode('count');
          setRecurrenceLimit(String(initialData.recurrence_limit));
          setRecurrenceEndDate('');
        } else if (initialData.recurrence_end_date) {
          setRecurrenceEndMode('date');
          setRecurrenceEndDate(initialData.recurrence_end_date);
          setRecurrenceLimit('');
        } else {
          setRecurrenceEndMode('forever');
          setRecurrenceLimit('');
          setRecurrenceEndDate('');
        }
        setIsFamilyShared(Boolean(initialData.is_family_shared));
        const rawMemberId = initialData.assigned_member_id || '';
        const isActiveMember = !rawMemberId || membersRef.current.some(m => m.id === rawMemberId);
        // Yeni görev taslaklarında (ör. rutin somutlaştırma) pasif/silinmiş üye atamasını temizle;
        // mevcut görevi düzenlerken tarihsel atamayı koru ki dropdown gerçek durumu göstersin.
        setAssignedMemberId(!initialData.id && !isActiveMember ? '' : rawMemberId);
        setLinkedHabitId(initialData.linked_habit_id || '');
        setSubtasks(initialData.subtasks || []);
      } else {
        // Sıfırdan ekleme
        setTitle('');
        setDescription('');
        setPillar('general');
        setPriority('medium');
        setIsMit(false);
        setStartDate('');
        setDueDate(getTodayTurkeyDate()); // Bugün (Europe/Istanbul)
        setDueTime('');
        setPlannedMinutes('');
        setRecurrence('none');
        setRecurrenceInterval('2');
        setRecurrenceDaysOfWeek([]);
        setMonthlyMode('day_of_month');
        setMonthlyNthWeek(1);
        setMonthlyWeekday(1);
        setRecurrenceEndMode('forever');
        setRecurrenceLimit('');
        setRecurrenceEndDate('');
        setIsFamilyShared(false);
        setAssignedMemberId('');
        setLinkedHabitId('');
        setSubtasks([]);
      }
      setNewSubtaskTitle('');
      setNewSubtaskHabitId('');
      setError(null);
    }
  }, [isOpen, initialData]);

  useEffect(() => {
    if (!isOpen || externalHabits !== undefined) return;
    let cancelled = false;
    fetch('/api/habits')
      .then((res) => res.json())
      .then((json) => {
        if (cancelled || !json?.success) return;
        const list = ((json.data?.habits || []) as Array<{ id: string; title: string; color?: string; is_archived?: number }>)
          .filter((h) => h.is_archived !== 1)
          .map((h) => ({ id: h.id, title: h.title, color: h.color }));
        setFetchedHabits(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, externalHabits]);

  if (!isOpen) return null;

  const handleAddSubtask = () => {
    if (!newSubtaskTitle.trim()) return;
    const item: Subtask = {
      id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: newSubtaskTitle.trim(),
      is_completed: false,
      ...(newSubtaskHabitId ? { linked_habit_id: newSubtaskHabitId } : {})
    };
    setSubtasks([...subtasks, item]);
    setNewSubtaskTitle('');
    setNewSubtaskHabitId('');
  };

  const handleUpdateSubtaskHabit = (id: string, habitId: string) => {
    setSubtasks(
      subtasks.map((s) => {
        if (s.id !== id) return s;
        if (!habitId) {
          return { id: s.id, title: s.title, is_completed: s.is_completed };
        }
        return { ...s, linked_habit_id: habitId };
      })
    );
  };

  const handleRemoveSubtask = (id: string) => {
    setSubtasks(subtasks.filter(s => s.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Lütfen görev başlığını girin.');
      return;
    }

    if (recurrence === 'none' && startDate && dueDate && startDate > dueDate) {
      setError('Başlangıç tarihi, vade / bitiş tarihinden sonra olamaz.');
      return;
    }

    if (recurrence !== 'none' && recurrenceEndMode === 'date' && dueDate && recurrenceEndDate && dueDate > recurrenceEndDate) {
      setError('Rutin bitiş tarihi, ilk görev tarihinden önce olamaz.');
      return;
    }

    const parsedDuration = parseOptionalPlannedMinutes(plannedMinutes);
    if (!parsedDuration.valid) {
      setError('Tahmini görev süresi 5 ile 480 dakika arasında bir tam sayı olmalıdır.');
      return;
    }

    let builtRecurrenceRule: TaskRecurrenceRule | null = null;
    if (recurrence === 'interval_days') {
      const iv = Number(recurrenceInterval);
      if (!Number.isInteger(iv) || iv < 2 || iv > 365) {
        setError('Gün aralığı 2 ile 365 arasında bir tam sayı olmalıdır.');
        return;
      }
      builtRecurrenceRule = { interval: iv };
    } else if (recurrence === 'weekly' || recurrence === 'biweekly') {
      const rule: TaskRecurrenceRule = {};
      if (recurrence === 'weekly') {
        const iv = Number(recurrenceInterval);
        if (Number.isInteger(iv) && iv > 1 && iv <= 52) {
          rule.interval = iv;
        }
      }
      if (recurrenceDaysOfWeek.length > 0) {
        rule.days_of_week = [...recurrenceDaysOfWeek].sort((a, b) => a - b);
      }
      if (Object.keys(rule).length > 0) {
        builtRecurrenceRule = rule;
      }
    } else if (recurrence === 'monthly' || recurrence === 'quarterly') {
      if (monthlyMode === 'last_day') {
        builtRecurrenceRule = { monthly_mode: 'last_day' };
      } else if (monthlyMode === 'nth_weekday') {
        builtRecurrenceRule = {
          monthly_mode: 'nth_weekday',
          nth_week: monthlyNthWeek,
          weekday: monthlyWeekday
        };
      }
    }

    setLoading(true);
    setError(null);

    const trimmedDraftSubtask = newSubtaskTitle.trim();
        const finalSubtasks: Subtask[] = trimmedDraftSubtask
      ? [
          ...subtasks,
          {
            id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            title: trimmedDraftSubtask,
            is_completed: false,
            ...(newSubtaskHabitId ? { linked_habit_id: newSubtaskHabitId } : {})
          }
        ]
      : subtasks;
    if (trimmedDraftSubtask) {
      setSubtasks(finalSubtasks);
      setNewSubtaskTitle('');
      setNewSubtaskHabitId('');
    }

    try {
      const isEditing = Boolean(initialData?.id);
      const payload: Record<string, unknown> = {
        action: isEditing ? 'update' : 'create',
        title: title.trim(),
        description: description.trim() || null,
        pillar,
        priority,
        is_mit: isMit ? 1 : 0,
        start_date: recurrence === 'none' ? (startDate || null) : null,
        due_date: dueDate || null,
        due_time: dueTime || null,
        focus_planned_minutes: parsedDuration.minutes,
        recurrence,
        recurrence_rule: builtRecurrenceRule,
        recurrence_end_date: recurrence !== 'none' && recurrenceEndMode === 'date' ? (recurrenceEndDate || null) : null,
        recurrence_limit: recurrence !== 'none' && recurrenceEndMode === 'count' && recurrenceLimit ? Number(recurrenceLimit) : null,
        is_family_shared: isFamilyShared ? 1 : 0,
        assigned_member_id: isFamilyShared && assignedMemberId ? assignedMemberId : null,
        linked_habit_id: linkedHabitId || null,
        subtasks: finalSubtasks
      };

      if (isEditing) {
        payload.task_id = initialData?.id;
      } else {
        if (initialData?.source_module) {
          payload.source_module = initialData.source_module;
        }
        if (initialData?.source_ref_id) {
          payload.source_ref_id = initialData.source_ref_id;
        }
      }

      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const json = await res.json();
      if (!json.success) {
        setError(json.error || 'İşlem başarısız.');
        return;
      }

      onSuccess(json.message || (isEditing ? 'Görev güncellendi.' : 'Yeni görev eklendi! 🎯'), json.data);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error && err.message ? err.message : 'Bağlantı hatası.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel={initialData?.id ? 'Görevi Düzenle' : 'Yeni Görev Oluştur'}
      overlayStyle={{ zIndex: 9999 }}
      contentStyle={{
        maxWidth: '540px',
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        padding: '20px'
      }}
    >
        <div className="sheet-handle" />

        {/* Modal Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '20px' }}>🎯</span>
            <div>
              <h2 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                {initialData?.id ? 'Görevi Düzenle' : 'Yeni Görev & Odak Belirle'}
              </h2>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                Görev oluşturun, alt adımlara bölün ve günün odağına alın.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="modal-close-btn"
            style={{ width: '32px', height: '32px', minWidth: '32px', minHeight: '32px' }}
          >
            <X size={16} />
          </button>
        </div>

        {error && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--rose-bg)',
              color: 'var(--rose)',
              fontSize: '12px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              marginBottom: '12px'
            }}
          >
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
        )}

        <form autoComplete="off" onSubmit={handleSubmit} style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', flex: 1, paddingRight: '4px' }}>
          {/* Başlık */}
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '4px' }}>
              GÖREV BAŞLIĞI *
            </label>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Görev başlığı"
              required
              autoFocus
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border)',
                background: 'var(--surface-subtle)',
                color: 'var(--text-main)',
                fontSize: '13px',
                fontWeight: 600
              }}
            />
          </div>

          {/* Açıklama / Notlar */}
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '4px' }}>
              AÇIKLAMA / NOTLAR
            </label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="İlgili detaylar, linkler veya hatırlatmalar..."
              rows={2}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border)',
                background: 'var(--surface-subtle)',
                color: 'var(--text-main)',
                fontSize: '12px',
                resize: 'none'
              }}
            />
          </div>

          {/* Yaşam Sütunu (Pillars) */}
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '6px' }}>
              YAŞAM SÜTUNU (PILLAR)
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {(Object.keys(PILLAR_CONFIGS) as TaskPillar[]).map(pKey => {
                const cfg = PILLAR_CONFIGS[pKey];
                const isSelected = pillar === pKey;
                return (
                  <button
                    key={pKey}
                    type="button"
                    onClick={() => setPillar(pKey)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 'var(--radius-md)',
                      border: `1px solid ${isSelected ? cfg.color : 'var(--border)'}`,
                      background: isSelected ? cfg.bg : 'var(--surface-subtle)',
                      color: isSelected ? cfg.color : 'var(--text-main)',
                      fontSize: '11px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <span>{cfg.icon}</span>
                    <span>{cfg.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Öncelik & MIT Kalkanı */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px' }}>
            {/* Öncelik */}
            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '4px' }}>
                ÖNCELİK
              </label>
              <div style={{ display: 'flex', gap: '4px' }}>
                {(Object.keys(PRIORITY_CONFIGS) as TaskPriority[]).map(prKey => {
                  const pCfg = PRIORITY_CONFIGS[prKey];
                  const isSelected = priority === prKey;
                  return (
                    <button
                      key={prKey}
                      type="button"
                      onClick={() => setPriority(prKey)}
                      style={{
                        flex: 1,
                        padding: '6px 4px',
                        borderRadius: 'var(--radius-md)',
                        border: `1px solid ${isSelected ? pCfg.color : 'var(--border)'}`,
                        background: isSelected ? pCfg.bg : 'var(--surface-subtle)',
                        color: isSelected ? pCfg.color : 'var(--text-muted)',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        textAlign: 'center'
                      }}
                    >
                      {pCfg.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 🔥 MIT Toggle */}
            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '4px' }}>
                GÜNÜN ODAĞI (MIT)
              </label>
              <button
                type="button"
                onClick={() => setIsMit(!isMit)}
                style={{
                  width: '100%',
                  padding: '7px 10px',
                  borderRadius: 'var(--radius-md)',
                  border: `1px solid ${isMit ? '#F59E0B' : 'var(--border)'}`,
                  background: isMit ? 'rgba(245, 158, 11, 0.15)' : 'var(--surface-subtle)',
                  color: isMit ? '#F59E0B' : 'var(--text-muted)',
                  fontSize: '12px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}
              >
                <Flame size={15} color={isMit ? '#F59E0B' : 'currentColor'} />
                <span>
                  {isMit
                    ? (dueDate && dueDate > getTodayTurkeyDate() ? 'Seçili Günün Odağı (MIT)' : 'Günün Odağı (MIT)')
                    : 'Normal Görev'}
                </span>
              </button>
              {isMit && dueDate && dueDate > getTodayTurkeyDate() && (
                <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '3px', lineHeight: 1.3 }}>
                  {dueDate} tarihinin 3 MIT kotasına yazılır; günü gelince vitrinde görünür.
                </div>
              )}
            </div>
          </div>

          {/* Tarih, Saat ve Tekrarlama */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: '8px' }}>
            {recurrence === 'none' && (
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '4px' }}>
                  BAŞLANGIÇ (OPSİYONEL)
                </label>
                <input
                  type="date"
                  value={startDate}
                  max={dueDate || undefined}
                  onChange={e => setStartDate(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border)',
                    background: 'var(--surface-subtle)',
                    color: 'var(--text-main)',
                    fontSize: '12px'
                  }}
                />
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '4px' }}>
                {recurrence === 'none' ? 'VADE / BİTİŞ TARİHİ' : 'BAŞLANGIÇ / İLK GÜN'}
              </label>
              <input
                type="date"
                value={dueDate}
                min={recurrence === 'none' && startDate ? startDate : undefined}
                onChange={e => setDueDate(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border)',
                  background: 'var(--surface-subtle)',
                  color: 'var(--text-main)',
                  fontSize: '12px'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '4px' }}>
                SAAT (OPSİYONEL)
              </label>
              <input
                type="time"
                value={dueTime}
                onChange={e => setDueTime(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border)',
                  background: 'var(--surface-subtle)',
                  color: 'var(--text-main)',
                  fontSize: '12px'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '4px' }}>
                TEKRARLAMA
              </label>
              <select
                value={recurrence}
                onChange={e => {
                  const nextRec = e.target.value as TaskRecurrence;
                  setRecurrence(nextRec);
                  if (nextRec === 'interval_days' && (Number(recurrenceInterval) < 2 || !recurrenceInterval)) {
                    setRecurrenceInterval('2');
                  } else if (nextRec === 'weekly') {
                    setRecurrenceInterval('1');
                  }
                }}
                style={{
                  width: '100%',
                  padding: '8px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border)',
                  background: 'var(--surface-subtle)',
                  color: 'var(--text-main)',
                  fontSize: '12px'
                }}
              >
                <option value="none">Tek Seferlik</option>
                <option value="daily">Her Gün</option>
                <option value="interval_days">Her N Günde Bir (Örn: 2 Günde Bir)</option>
                <option value="weekdays">Hafta İçi (Pzt–Cum)</option>
                <option value="weekends">Hafta Sonu (Cmt–Paz)</option>
                <option value="weekly">Haftalık / Belirli Günler</option>
                <option value="biweekly">2 Haftada Bir</option>
                <option value="monthly">Her Ay</option>
                <option value="quarterly">3 Ayda Bir (Çeyreklik)</option>
                <option value="yearly">Yıllık</option>
              </select>
            </div>
          </div>

          {/* Gelişmiş Periyot Kural Detayları */}
          {(recurrence === 'interval_days' || recurrence === 'weekly' || recurrence === 'biweekly' || recurrence === 'monthly' || recurrence === 'quarterly') && (
            <div style={{ background: 'rgba(99, 102, 241, 0.06)', border: '1px solid rgba(99, 102, 241, 0.25)', borderRadius: 'var(--radius-md)', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, color: '#818CF8' }}>
                  PERİYOT DETAYI
                </span>
                <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                  {formatRecurrenceLabel(
                    recurrence,
                    recurrence === 'interval_days'
                      ? { interval: Math.max(2, Number(recurrenceInterval) || 2) }
                      : recurrence === 'weekly' || recurrence === 'biweekly'
                        ? {
                            ...(recurrence === 'weekly' && Number(recurrenceInterval) > 1 ? { interval: Number(recurrenceInterval) } : {}),
                            ...(recurrenceDaysOfWeek.length > 0 ? { days_of_week: recurrenceDaysOfWeek } : {})
                          }
                        : monthlyMode === 'last_day'
                          ? { monthly_mode: 'last_day' }
                          : monthlyMode === 'nth_weekday'
                            ? { monthly_mode: 'nth_weekday', nth_week: monthlyNthWeek, weekday: monthlyWeekday }
                            : null
                  )}
                </span>
              </div>

              {recurrence === 'interval_days' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  {[2, 3, 4, 5, 7].map(n => {
                    const active = Number(recurrenceInterval) === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setRecurrenceInterval(String(n))}
                        style={{
                          padding: '4px 9px',
                          borderRadius: 'var(--radius-sm)',
                          border: `1px solid ${active ? '#818CF8' : 'var(--border)'}`,
                          background: active ? 'rgba(99, 102, 241, 0.16)' : 'var(--surface-subtle)',
                          color: active ? '#818CF8' : 'var(--text-muted)',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        {n === 2 ? '2 Günde Bir' : `${n} Günde Bir`}
                      </button>
                    );
                  })}
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <input
                      type="number"
                      min={2}
                      max={365}
                      value={recurrenceInterval}
                      onChange={e => setRecurrenceInterval(e.target.value)}
                      aria-label="Özel gün aralığı"
                      style={{
                        width: '62px',
                        padding: '4px 8px',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--border)',
                        background: 'var(--surface-subtle)',
                        color: 'var(--text-main)',
                        fontSize: '11px',
                        fontWeight: 700
                      }}
                    />
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>günde bir</span>
                  </div>
                </div>
              )}

              {(recurrence === 'weekly' || recurrence === 'biweekly') && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', alignItems: 'center' }}>
                    {ISO_WEEKDAY_LABELS.map(day => {
                      const selected = recurrenceDaysOfWeek.includes(day.iso);
                      return (
                        <button
                          key={day.iso}
                          type="button"
                          onClick={() =>
                            setRecurrenceDaysOfWeek(prev =>
                              prev.includes(day.iso)
                                ? prev.filter(d => d !== day.iso)
                                : [...prev, day.iso].sort((a, b) => a - b)
                            )
                          }
                          style={{
                            padding: '5px 9px',
                            borderRadius: 'var(--radius-sm)',
                            border: `1px solid ${selected ? '#818CF8' : 'var(--border)'}`,
                            background: selected ? 'rgba(99, 102, 241, 0.18)' : 'var(--surface-subtle)',
                            color: selected ? '#818CF8' : 'var(--text-muted)',
                            fontSize: '11px',
                            fontWeight: 800,
                            cursor: 'pointer'
                          }}
                        >
                          {day.short}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                    Gün seçilmezse başlangıç tarihinin günü tekrar eder. Çoklu gün seçebilirsiniz (ör. Pzt, Çar, Cum).
                  </div>
                  {recurrence === 'weekly' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Her</span>
                      <input
                        type="number"
                        min={1}
                        max={52}
                        value={recurrenceInterval}
                        onChange={e => setRecurrenceInterval(e.target.value)}
                        aria-label="Haftalık aralık"
                        style={{
                          width: '56px',
                          padding: '4px 8px',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--border)',
                          background: 'var(--surface-subtle)',
                          color: 'var(--text-main)',
                          fontSize: '11px',
                          fontWeight: 700
                        }}
                      />
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>haftada bir</span>
                    </div>
                  )}
                </div>
              )}

              {(recurrence === 'monthly' || recurrence === 'quarterly') && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {[
                      { id: 'day_of_month', label: 'Aynı Ay Günü' },
                      { id: 'last_day', label: 'Ayın Son Günü' },
                      { id: 'nth_weekday', label: 'Haftanın Günü (Örn: İlk Pzt)' }
                    ].map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMonthlyMode(opt.id as 'day_of_month' | 'last_day' | 'nth_weekday')}
                        style={{
                          padding: '4px 9px',
                          borderRadius: 'var(--radius-sm)',
                          border: `1px solid ${monthlyMode === opt.id ? '#818CF8' : 'var(--border)'}`,
                          background: monthlyMode === opt.id ? 'rgba(99, 102, 241, 0.16)' : 'var(--surface-subtle)',
                          color: monthlyMode === opt.id ? '#818CF8' : 'var(--text-muted)',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {monthlyMode === 'nth_weekday' && (
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <select
                        value={monthlyNthWeek}
                        onChange={e => setMonthlyNthWeek(Number(e.target.value) as 1 | 2 | 3 | 4 | -1)}
                        aria-label="Ayın kaçıncı haftası"
                        style={{
                          padding: '6px 8px',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--border)',
                          background: 'var(--surface-subtle)',
                          color: 'var(--text-main)',
                          fontSize: '11px',
                          fontWeight: 700
                        }}
                      >
                        <option value={1}>1. (İlk)</option>
                        <option value={2}>2.</option>
                        <option value={3}>3.</option>
                        <option value={4}>4.</option>
                        <option value={-1}>Son</option>
                      </select>
                      <select
                        value={monthlyWeekday}
                        onChange={e => setMonthlyWeekday(Number(e.target.value))}
                        aria-label="Haftanın günü"
                        style={{
                          padding: '6px 8px',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--border)',
                          background: 'var(--surface-subtle)',
                          color: 'var(--text-main)',
                          fontSize: '11px',
                          fontWeight: 700
                        }}
                      >
                        {ISO_WEEKDAY_LABELS.map(day => (
                          <option key={day.iso} value={day.iso}>
                            {day.full}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Tahmini Süre Seçici (Opsiyonel — focus_planned_minutes) */}
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '4px' }}>
              TAHMİNİ SÜRE (OPSİYONEL)
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => setPlannedMinutes('')}
                style={{
                  padding: '5px 9px',
                  borderRadius: 'var(--radius-sm)',
                  border: `1px solid ${plannedMinutes === '' ? 'var(--text-main)' : 'var(--border)'}`,
                  background: plannedMinutes === '' ? 'var(--surface)' : 'var(--surface-subtle)',
                  color: plannedMinutes === '' ? 'var(--text-main)' : 'var(--text-muted)',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Yok
              </button>
              {TASK_DURATION_PRESETS.map(mins => {
                const isSelected = plannedMinutes === String(mins);
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setPlannedMinutes(String(mins))}
                    style={{
                      padding: '5px 9px',
                      borderRadius: 'var(--radius-sm)',
                      border: `1px solid ${isSelected ? '#3B82F6' : 'var(--border)'}`,
                      background: isSelected ? 'rgba(59, 130, 246, 0.16)' : 'var(--surface-subtle)',
                      color: isSelected ? '#3B82F6' : 'var(--text-muted)',
                      fontSize: '11px',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    {formatPlannedDurationLabel(mins)}
                  </button>
                );
              })}
              <input
                type="number"
                min={5}
                max={480}
                step={5}
                value={plannedMinutes}
                onChange={e => setPlannedMinutes(e.target.value)}
                placeholder="dk"
                aria-label="Özel görev süresi (dakika)"
                style={{
                  width: '68px',
                  padding: '5px 8px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border)',
                  background: 'var(--surface-subtle)',
                  color: 'var(--text-main)',
                  fontSize: '11px',
                  fontWeight: 700
                }}
              />
            </div>
          </div>

          {/* Süreli Rutin Bitiş Koşulu */}
          {recurrence !== 'none' && (
            <div style={{ background: 'rgba(6, 182, 212, 0.06)', border: '1px solid rgba(6, 182, 212, 0.25)', borderRadius: 'var(--radius-md)', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label style={{ fontSize: '11px', fontWeight: 800, color: '#22D3EE' }}>
                RUTİN BİTİŞ KOŞULU
              </label>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {[
                  { id: 'forever', label: 'Süresiz' },
                  { id: 'count', label: 'Tekrar Sayısı (Örn: 30 gün)' },
                  { id: 'date', label: 'Bitiş Tarihi' }
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRecurrenceEndMode(opt.id as 'forever' | 'count' | 'date')}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 'var(--radius-sm)',
                      border: `1px solid ${recurrenceEndMode === opt.id ? '#22D3EE' : 'var(--border)'}`,
                      background: recurrenceEndMode === opt.id ? 'rgba(6, 182, 212, 0.16)' : 'var(--surface-subtle)',
                      color: recurrenceEndMode === opt.id ? '#22D3EE' : 'var(--text-muted)',
                      fontSize: '11px',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {recurrenceEndMode === 'count' && (
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={recurrenceLimit}
                  onChange={e => setRecurrenceLimit(e.target.value)}
                  placeholder="Tekrar sayısı"
                  style={{
                    width: '100%',
                    padding: '8px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border)',
                    background: 'var(--surface-subtle)',
                    color: 'var(--text-main)',
                    fontSize: '12px'
                  }}
                />
              )}
              {recurrenceEndMode === 'date' && (
                <input
                  type="date"
                  value={recurrenceEndDate}
                  onChange={e => setRecurrenceEndDate(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border)',
                    background: 'var(--surface-subtle)',
                    color: 'var(--text-main)',
                    fontSize: '12px'
                  }}
                />
              )}
            </div>
          )}

          {/* Alt Görevler (Checklist Builder) */}
          <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-main)' }}>
                ALT GÖREVLER (CHECKLIST) ({subtasks.length})
              </span>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Büyük işleri küçük adımlara bölün</span>
            </div>

            {/* Alt Görev Listesi */}
            {subtasks.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '10px' }}>
                {subtasks.map((st) => (
                  <div
                    key={st.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      flexWrap: 'wrap',
                      padding: '6px 8px',
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-sm)',
                      fontSize: '12px'
                    }}
                  >
                    <span style={{ color: 'var(--text-main)', flex: '1 1 120px' }}>• {st.title}</span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      {availableHabits.length > 0 && (
                        <select
                          aria-label={`${st.title} bağlı alışkanlık`}
                          value={st.linked_habit_id || ''}
                          onChange={(e) => handleUpdateSubtaskHabit(st.id, e.target.value)}
                          style={{
                            padding: '3px 6px',
                            borderRadius: '6px',
                            border: st.linked_habit_id
                              ? '1px solid rgba(16, 185, 129, 0.45)'
                              : '1px solid var(--border)',
                            background: st.linked_habit_id
                              ? 'rgba(16, 185, 129, 0.1)'
                              : 'var(--surface-subtle)',
                            color: st.linked_habit_id ? '#059669' : 'var(--text-muted)',
                            fontSize: '11px',
                            fontWeight: st.linked_habit_id ? 700 : 500,
                            maxWidth: '140px'
                          }}
                        >
                          <option value="">🔁 Alışkanlık yok</option>
                          {availableHabits.map((h) => (
                            <option key={h.id} value={h.id}>
                              🔁 {h.title}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveSubtask(st.id)}
                        style={{ background: 'transparent', border: 'none', color: '#EF4444', cursor: 'pointer', padding: '2px' }}
                        title="Alt görevi sil"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Yeni Alt Görev Ekleme Kutusu */}
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <input
                type="text"
                value={newSubtaskTitle}
                onChange={e => setNewSubtaskTitle(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSubtask();
                  }
                }}
                placeholder="Alt görev ekle..."
                style={{
                  flex: '1 1 150px',
                  padding: '7px 10px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border)',
                  background: 'var(--surface)',
                  color: 'var(--text-main)',
                  fontSize: '12px'
                }}
              />
              {availableHabits.length > 0 && (
                <select
                  aria-label="Yeni alt görev bağlı alışkanlığı"
                  value={newSubtaskHabitId}
                  onChange={(e) => setNewSubtaskHabitId(e.target.value)}
                  style={{
                    padding: '6px 8px',
                    borderRadius: 'var(--radius-sm)',
                    border: newSubtaskHabitId
                      ? '1px solid rgba(16, 185, 129, 0.45)'
                      : '1px solid var(--border)',
                    background: 'var(--surface)',
                    color: newSubtaskHabitId ? '#059669' : 'var(--text-muted)',
                    fontSize: '11px',
                    fontWeight: newSubtaskHabitId ? 700 : 500,
                    maxWidth: '145px'
                  }}
                >
                  <option value="">🔁 Alışkanlık bağla</option>
                  {availableHabits.map((h) => (
                    <option key={h.id} value={h.id}>
                      🔁 {h.title}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={handleAddSubtask}
                className="btn-subtle"
                style={{ padding: '6px 10px', fontSize: '11px', fontWeight: 700 }}
              >
                <Plus size={14} /> Ekle
              </button>
            </div>
          </div>

          {/* Ana Görev → Alışkanlık Bağlantısı */}
          {availableHabits.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label
                htmlFor="task-linked-habit-select"
                style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}
              >
                🔁 Bağlı Alışkanlık (Ana Görev Tamamlandığında Otomatik İşaretlenir)
              </label>
              <select
                id="task-linked-habit-select"
                value={linkedHabitId}
                onChange={(e) => setLinkedHabitId(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-md)',
                  border: linkedHabitId
                    ? '1px solid rgba(16, 185, 129, 0.45)'
                    : '1px solid var(--border)',
                  background: 'var(--surface-subtle)',
                  color: 'var(--text-main)',
                  fontSize: '12px',
                  fontWeight: linkedHabitId ? 700 : 500
                }}
              >
                <option value="">Bağlı alışkanlık yok (isteğe bağlı)</option>
                {availableHabits.map((h) => (
                  <option key={h.id} value={h.id}>
                    🔁 {h.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Aile Paylaşımı & Atama */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <ScopeToggle
              isShared={isFamilyShared}
              onChange={setIsFamilyShared}
              sharedDescription="Aile üyeleriyle paylaşılır (Hane Görevi)"
              personalDescription="Yalnızca siz görebilirsiniz"
            />

            {isFamilyShared && (members.length > 0 || (Boolean(initialData?.id) && Boolean(initialData?.assigned_member_id))) && (
              <div style={{ paddingLeft: '24px' }}>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                  GÖREVLİ AİLE ÜYESİ (OPSİYONEL)
                </label>
                <select
                  value={assignedMemberId}
                  onChange={e => setAssignedMemberId(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border)',
                    background: 'var(--surface-subtle)',
                    color: 'var(--text-main)',
                    fontSize: '12px'
                  }}
                >
                  <option value="">Atama Yapılmadı (Tüm Aile)</option>
                  {Boolean(initialData?.id) &&
                    initialData?.assigned_member_id &&
                    !members.some(m => m.id === initialData.assigned_member_id) && (
                      <option value={initialData.assigned_member_id}>
                        {initialData.assigned_member_avatar || '👤'} {initialData.assigned_member_name || 'Pasif Üye'} (Pasif)
                      </option>
                    )}
                  {members.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.avatar} {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Butonlar */}
          <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
            <button
              type="button"
              onClick={onClose}
              className="btn-subtle"
              style={{ flex: 1, padding: '10px', fontSize: '13px', fontWeight: 700, marginTop: 0, width: 'auto', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
            >
              İptal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary"
              style={{ flex: 2, padding: '10px', fontSize: '13px', fontWeight: 800, marginTop: 0, width: 'auto', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
            >
              {loading ? 'Kaydediliyor...' : initialData?.id ? '💾 Değişiklikleri Kaydet' : '🎯 Görevi Oluştur'}
            </button>
          </div>
        </form>
    </ModalShell>
  );
}
