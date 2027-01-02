'use client';

import React, { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  Users,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Filter,
  Search,
  X,
  RotateCcw
} from 'lucide-react';
import {
  TaskItem,
  TaskPillar,
  CrossModuleAction,
  CrossModuleFollowUp,
  VirtualRecurrenceItem,
  PILLAR_CONFIGS,
  summarizeTodayMit,
  filterTasksByView,
  filterTasksByDate,
  filterTasksByScope,
  filterCrossModuleActionsByScope,
  computeTaskTabCounts,
  dedupeCompletedRecurringTasks,
  sortTasksForDisplay,
  partitionTodayViewTasks,
  buildMaterializedRecurrenceDraft
} from '@/lib/tasks-engine';
import { getTodayTurkeyDate, shiftTurkeyDate, formatTurkishDisplayDate } from '@/lib/date-utils';
import TaskKanbanBoard, { KanbanColumnId } from '@/components/tasks/TaskKanbanBoard';
import FocusCountdownTicker from '@/components/tasks/FocusCountdownTicker';
import MitHeroSection from '@/components/tasks/MitHeroSection';
import CrossModuleBridgeList from '@/components/tasks/CrossModuleBridgeList';
import TaskCardItem from '@/components/tasks/TaskCardItem';
import TaskDeleteModal from '@/components/tasks/TaskDeleteModal';
import TaskDetailModal from '@/components/tasks/TaskDetailModal';

const AddTaskModal = dynamic(() => import('@/components/modals/AddTaskModal'), { ssr: false });
const TaskCalendarPanel = dynamic(() => import('@/components/tasks/TaskCalendarPanel'), { ssr: false });

interface TasksClientProps {
  initialData?: {
    tasks?: TaskItem[];
    crossModuleActions?: CrossModuleAction[];
    members?: Array<{ id: string; name: string; avatar: string }>;
  } | null;
  isCalendarOpen?: boolean;
  onCloseCalendar?: () => void;
  onRefresh?: () => Promise<void> | void;
}

export default function TasksClient({
  initialData,
  isCalendarOpen,
  onCloseCalendar,
  onRefresh
}: TasksClientProps) {
  const [tasks, setTasks] = useState<TaskItem[]>(initialData?.tasks || []);
  const [crossModuleActions, setCrossModuleActions] = useState<CrossModuleAction[]>(initialData?.crossModuleActions || []);
  const [members, setMembers] = useState<Array<{ id: string; name: string; avatar: string }>>(initialData?.members || []);
  const [availableHabits, setAvailableHabits] = useState<Array<{ id: string; title: string; color?: string }>>([]);
  const [importingActionId, setImportingActionId] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'today' | 'upcoming' | 'backlog' | 'recurring' | 'bridge' | 'completed'>('today');
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickIsMit, setQuickIsMit] = useState(false);
  const [quickDateMode, setQuickDateMode] = useState<'today' | 'tomorrow' | 'backlog'>('today');
  const [quickSubmitting, setQuickSubmitting] = useState(false);
  const [filterType, setFilterType] = useState<'all' | 'personal' | 'family'>('all');
  const [selectedPillar, setSelectedPillar] = useState<string>('all');
  const [selectedMember, setSelectedMember] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [reschedulingId, setReschedulingId] = useState<string | null>(null);
  const [focusDurationMinutes, setFocusDurationMinutes] = useState<number>(25);
  const [focusSubmittingId, setFocusSubmittingId] = useState<string | null>(null);
  const [schedulingTaskId, setSchedulingTaskId] = useState<string | null>(null);
  const [internalCalendarOpen, setInternalCalendarOpen] = useState(false);

  const calendarOpen = isCalendarOpen ?? internalCalendarOpen;
  const closeCalendar = onCloseCalendar ?? (() => setInternalCalendarOpen(false));

  const [loading, setLoading] = useState(!initialData);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [completedFollowUp, setCompletedFollowUp] = useState<(CrossModuleFollowUp & { taskTitle: string }) | null>(null);

  // Silme Onay Modalı ve 8 Saniyelik Geri Al (Undo) Kuyruğu
  const [deleteTargetTask, setDeleteTargetTask] = useState<TaskItem | null>(null);
  const [deleteActionLoading, setDeleteActionLoading] = useState(false);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[]>([]);
  const [undoToast, setUndoToast] = useState<{ taskId: string; title: string; isRoutine: boolean } | null>(null);
  const pendingDeletesRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [viewingTaskId, setViewingTaskId] = useState<string | null>(null);
  const viewingTask = viewingTaskId ? tasks.find(t => t.id === viewingTaskId) ?? null : null;

  // Açık alt görev kutuları ve gecikmiş bölüm katlama durumu
  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(new Set());
  const [overdueCollapsed, setOverdueCollapsed] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const captureFollowUp = (taskId: string, followUp?: CrossModuleFollowUp | null) => {
    if (!followUp) return;
    const matched = tasks.find(t => t.id === taskId);
    setCompletedFollowUp({
      taskTitle: matched?.title || 'Tamamlanan Görev',
      ...followUp
    });
  };

  const fetchTasks = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/tasks');
      const json = await res.json();
      if (json.success && json.data) {
        setTasks(json.data.tasks || []);
        setCrossModuleActions(json.data.crossModuleActions || []);
        setMembers(json.data.members || []);
      }
    } catch (err) {
      console.error('Fetch tasks error:', err);
    } finally {
      setLoading(false);
    }
  };

  const syncTasks = async () => {
    if (onRefresh) {
      await onRefresh();
    } else {
      await fetchTasks();
    }
  };

  useEffect(() => {
    if (initialData) {
      setTasks(initialData.tasks || []);
      setCrossModuleActions(initialData.crossModuleActions || []);
      setMembers(initialData.members || []);
      setLoading(false);
    }
  }, [initialData]);

  useEffect(() => {
    if (!initialData) {
      fetchTasks();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- İlk yüklemede initialData yoksa görevleri bir kez çeker
  }, []);

  const handleToggleComplete = async (taskId: string, options?: { dueDate?: string | null }) => {
    try {
      // Optimistic update
      setTasks(prev => prev.map(t => {
        if (t.id === taskId) {
          const isDone = t.status === 'completed';
          return {
            ...t,
            status: isDone ? 'pending' : 'completed',
            completed_at: isDone ? null : new Date().toISOString(),
            ...(isDone && options?.dueDate !== undefined ? { due_date: options.dueDate } : {}),
            ...(!isDone ? { focus_started_at: null } : {})
          };
        }
        return t;
      }));

      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle_complete',
          task_id: taskId,
          ...(options?.dueDate !== undefined ? { due_date: options.dueDate } : {})
        })
      });
      const json = await res.json();
      if (json.success) {
        showToast(json.message);
        captureFollowUp(taskId, json.data?.follow_up_action);
        await syncTasks();
        if (json.data?.synced_habits?.length > 0 || json.data?.synced_time_blocks?.length > 0) {
          window.dispatchEvent(new CustomEvent('singularity-refresh'));
        }
      } else {
        showToast(json.error || 'İşlem başarısız.');
        await syncTasks();
      }
    } catch {
      await syncTasks();
    }
  };

  useEffect(() => {
    let cancelled = false;
    const loadHabits = () => {
      fetch('/api/habits')
        .then((res) => res.json())
        .then((json) => {
          if (cancelled || !json?.success) return;
          const active = ((json.data?.habits || []) as Array<{ id: string; title: string; color?: string; is_archived?: number }>)
            .filter((h) => h.is_archived !== 1)
            .map((h) => ({ id: h.id, title: h.title, color: h.color }));
          setAvailableHabits(active);
        })
        .catch(() => {});
    };
    loadHabits();
    window.addEventListener('singularity-refresh', loadHabits);
    return () => {
      cancelled = true;
      window.removeEventListener('singularity-refresh', loadHabits);
    };
  }, []);

  const habitsById = React.useMemo(
    () => new Map(availableHabits.map((h) => [h.id, h])),
    [availableHabits]
  );

  const handleToggleMit = async (taskId: string) => {
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_mit', task_id: taskId })
      });
      const json = await res.json();
      if (json.success) {
        showToast(json.message);
        await syncTasks();
      } else {
        showToast(json.error || 'Odak görevi eklenemedi.');
      }
    } catch {
      showToast('Bağlantı hatası.');
    }
  };

  const handleToggleSubtask = async (taskId: string, subtaskId: string) => {
    try {
      // Optimistic update
      setTasks(prev => prev.map(t => {
        if (t.id === taskId && t.subtasks) {
          const updatedSubtasks = t.subtasks.map(s => {
            if (s.id === subtaskId) return { ...s, is_completed: !s.is_completed };
            return s;
          });
          const completedCount = updatedSubtasks.filter(s => s.is_completed).length;
          const allDone = updatedSubtasks.length > 0 && completedCount === updatedSubtasks.length;
          const wasDone = t.status === 'completed';
          const statusPatch = allDone && !wasDone
            ? { status: 'completed' as const, completed_at: new Date().toISOString(), focus_started_at: null }
            : !allDone && wasDone
              ? { status: 'pending' as const, completed_at: null }
              : {};
          return {
            ...t,
            ...statusPatch,
            subtasks: updatedSubtasks,
            subtasks_progress: {
              total: updatedSubtasks.length,
              completed: completedCount,
              percent: Math.round((completedCount / updatedSubtasks.length) * 100)
            }
          };
        }
        return t;
      }));

      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_subtask', task_id: taskId, subtask_id: subtaskId })
      });
      const json = await res.json();
      if (!json.success) {
        showToast(json.error || 'Adım güncellenemedi.');
        await syncTasks();
        return;
      }
      if (json.data?.transition && json.data.transition !== 'none') {
        if (json.message) showToast(json.message);
        captureFollowUp(taskId, json.data?.follow_up_action);
        await syncTasks();
      } else if (json.data?.synced_habits?.length > 0 && json.message) {
        showToast(json.message);
      }
      if (json.data?.synced_habits?.length > 0 || json.data?.synced_time_blocks?.length > 0) {
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
      }
    } catch {
      await syncTasks();
    }
  };

  useEffect(() => {
    const timersMap = pendingDeletesRef.current;
    return () => {
      timersMap.forEach((timerId, taskId) => {
        clearTimeout(timerId);
        fetch('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', task_id: taskId }),
          keepalive: true
        }).catch(() => {});
      });
      timersMap.clear();
    };
  }, []);

  const commitTaskDelete = async (taskId: string) => {
    pendingDeletesRef.current.delete(taskId);
    setUndoToast(prev => (prev?.taskId === taskId ? null : prev));
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', task_id: taskId })
      });
      const json = await res.json();
      if (json.success) {
        setTasks(prev => prev.filter(t => t.id !== taskId));
        await syncTasks();
        setPendingDeleteIds(prev => prev.filter(id => id !== taskId));
      } else {
        setPendingDeleteIds(prev => prev.filter(id => id !== taskId));
        showToast(json.error || 'Görev silinemedi.');
      }
    } catch {
      setPendingDeleteIds(prev => prev.filter(id => id !== taskId));
      showToast('Görev silinirken hata oluştu.');
    }
  };

  const queueTaskDeletion = (task: TaskItem) => {
    const isRoutine = Boolean(task.recurrence && task.recurrence !== 'none');
    const existingTimer = pendingDeletesRef.current.get(task.id);
    if (existingTimer) clearTimeout(existingTimer);

    setPendingDeleteIds(prev => (prev.includes(task.id) ? prev : [...prev, task.id]));
    setUndoToast({ taskId: task.id, title: task.title, isRoutine });

    const timerId = setTimeout(() => {
      void commitTaskDelete(task.id);
    }, 8000);
    pendingDeletesRef.current.set(task.id, timerId);
  };

  const handleUndoDelete = (taskId: string) => {
    const timerId = pendingDeletesRef.current.get(taskId);
    if (timerId) {
      clearTimeout(timerId);
      pendingDeletesRef.current.delete(taskId);
    }
    setPendingDeleteIds(prev => prev.filter(id => id !== taskId));
    setUndoToast(prev => (prev?.taskId === taskId ? null : prev));
    showToast('↩️ Silme işlemi geri alındı.');
  };

  const handleSkipOccurrence = async (task: TaskItem) => {
    if (deleteActionLoading) return;
    setDeleteActionLoading(true);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'skip_occurrence', task_id: task.id })
      });
      const json = await res.json();
      if (json.success) {
        setDeleteTargetTask(null);
        showToast(json.message || '⏭️ Bu tekrar atlandı.');
        await syncTasks();
        if (json.data?.synced_time_blocks?.length > 0) {
          window.dispatchEvent(new CustomEvent('singularity-refresh'));
        }
      } else {
        showToast(json.error || 'Rutin atlanamadı.');
      }
    } catch {
      showToast('Rutin atlanırken hata oluştu.');
    } finally {
      setDeleteActionLoading(false);
    }
  };

  const handleDeleteTask = (taskId: string) => {
    const target = tasks.find(t => t.id === taskId);
    if (!target) return;
    setDeleteTargetTask(target);
  };

  const handleImportCrossModule = async (action: CrossModuleAction) => {
    if (importingActionId === action.id) return;
    setImportingActionId(action.id);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'import_cross_module',
          title: action.title,
          subtitle: action.subtitle,
          pillar: action.pillar,
          priority: action.priority,
          due_date: action.due_date,
          source_module: action.source_module,
          source_ref_id: action.source_ref_id,
          is_family_shared: action.is_family_shared
        })
      });
      const json = await res.json();
      if (json.success) {
        showToast(json.message || '✅ Görev listesine aktarıldı!');
        await syncTasks();
      } else {
        showToast(json.error || 'Aktarım başarısız.');
      }
    } catch {
      showToast('Aktarım sırasında hata oluştu.');
    } finally {
      setImportingActionId(null);
    }
  };

  const handleMaterializeRecurrence = (vr: VirtualRecurrenceItem) => {
    const templateTask = tasks.find(t => t.id === vr.sourceTaskId) || null;
    setEditingTask(buildMaterializedRecurrenceDraft(vr, templateTask) as unknown as TaskItem);
    setIsModalOpen(true);
  };

  const handleRescheduleTask = async (taskId: string, dueDate: string) => {
    if (reschedulingId) return;
    setReschedulingId(taskId);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reschedule', task_id: taskId, due_date: dueDate })
      });
      const json = await res.json();
      if (json.success) {
        showToast(json.message || '📅 Görev tarihi güncellendi.');
        await syncTasks();
        if (json.data?.synced_time_blocks?.length > 0) {
          window.dispatchEvent(new CustomEvent('singularity-refresh'));
        }
      } else {
        showToast(json.error || 'Görev ertelenemedi.');
      }
    } catch {
      showToast('Erteleme sırasında hata oluştu.');
    } finally {
      setReschedulingId(null);
    }
  };

  const handleRescheduleAllOverdue = async (taskIds: string[]) => {
    if (reschedulingId || taskIds.length === 0) return;
    setReschedulingId('all');
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reschedule_overdue', task_ids: taskIds })
      });
      const json = await res.json();
      if (json.success) {
        showToast(json.message || '☀️ Gecikmiş görevler bugüne alındı.');
        await syncTasks();
        if (json.data?.synced_time_blocks?.length > 0) {
          window.dispatchEvent(new CustomEvent('singularity-refresh'));
        }
      } else {
        showToast(json.error || 'Toplu erteleme başarısız.');
      }
    } catch {
      showToast('Toplu erteleme sırasında hata oluştu.');
    } finally {
      setReschedulingId(null);
    }
  };

  const runFocusAction = async (
    taskId: string,
    payload: Record<string, unknown>,
    fallbackError: string
  ) => {
    if (focusSubmittingId) return;
    setFocusSubmittingId(taskId);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, task_id: taskId })
      });
      const json = await res.json();
      if (json.success) {
        if (json.message) showToast(json.message);
        captureFollowUp(taskId, json.data?.follow_up_action);
        await syncTasks();
        window.dispatchEvent(new CustomEvent('singularity-focus-changed'));
        if (json.data?.synced_habits?.length > 0 || json.data?.synced_time_blocks?.length > 0) {
          window.dispatchEvent(new CustomEvent('singularity-refresh'));
        }
      } else {
        showToast(json.error || fallbackError);
      }
    } catch {
      showToast('Odak zamanlayıcısı güncellenirken hata oluştu.');
    } finally {
      setFocusSubmittingId(null);
    }
  };

  const handleQuickScheduleToday = async (task: TaskItem) => {
    if (schedulingTaskId) return;
    setSchedulingTaskId(task.id);
    const targetDate = task.due_date || todayStr;
    const hasExplicitDueTime = Boolean(task.due_time && /^\d{2}:\d{2}$/.test(task.due_time.trim()));
    try {
      const res = await fetch('/api/time-blocks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'schedule_from_task',
          task_id: task.id,
          date: targetDate,
          auto_slot: !hasExplicitDueTime
        })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        const slotText =
          json.data?.start_time && json.data?.end_time
            ? `${json.data.start_time}–${json.data.end_time}`
            : 'seçilen güne';
        const blockDate = json.data?.date || targetDate;
        const datePrefix = blockDate !== todayStr ? `${blockDate} ` : '';
        if (json.already_scheduled) {
          showToast(
            `ℹ️ "${task.title}" zaten zaman bloklamaya eklendi (${datePrefix}${slotText}). Değişiklik yapılmadı.`
          );
        } else if (json.has_conflict) {
          showToast(
            `🕒 "${task.title}" ${datePrefix}${slotText} aralığına bloklandı (bu saatte başka bir blokla çakışma var).`
          );
        } else if (json.is_recurring) {
          showToast(
            `🔁 "${task.title}" ${datePrefix}${slotText} aralığına periyoduyla birlikte bloklandı!`
          );
        } else {
          showToast(`🕒 "${task.title}" ${datePrefix}${slotText} aralığına bloklandı!`);
        }
        await syncTasks();
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
      } else {
        showToast(json.error || 'Zaman bloğu oluşturulamadı.');
      }
    } catch {
      showToast('Zaman bloğu eklenirken bağlantı hatası oluştu.');
    } finally {
      setSchedulingTaskId(null);
    }
  };

  const handleStartFocus = (
    taskId: string,
    durationMinutes: number = focusDurationMinutes,
    options?: { reopenIfCompleted?: boolean }
  ) =>
    runFocusAction(
      taskId,
      {
        action: 'start_focus',
        duration_minutes: durationMinutes,
        ...(options?.reopenIfCompleted ? { reopen_if_completed: true } : {})
      },
      'Odak seansı başlatılamadı.'
    );

  const handlePauseFocus = (taskId: string, options?: { dueDate?: string | null }) =>
    runFocusAction(
      taskId,
      {
        action: 'pause_focus',
        ...(options?.dueDate !== undefined ? { due_date: options.dueDate } : {})
      },
      'Odak seansı duraklatılamadı.'
    );

  const handleCompleteFocus = (taskId: string, completeTask: boolean) =>
    runFocusAction(taskId, { action: 'complete_focus', complete_task: completeTask }, 'Odak seansı kaydedilemedi.');

  const handleQuickCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = quickTitle.trim();
    if (!cleanTitle || quickSubmitting) return;
    setQuickSubmitting(true);
    try {
      const effectiveMode = activeTab === 'backlog' && quickDateMode === 'today' ? 'backlog' : quickDateMode;
      const dueDate =
        effectiveMode === 'today'
          ? (selectedDate || todayStr)
          : effectiveMode === 'tomorrow'
            ? shiftTurkeyDate(todayStr, 1)
            : null;
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          title: cleanTitle,
          pillar: selectedPillar !== 'all' ? selectedPillar : 'general',
          priority: quickIsMit ? 'high' : 'medium',
          is_mit: quickIsMit ? 1 : 0,
          due_date: dueDate,
          is_family_shared: filterType === 'family' ? 1 : 0
        })
      });
      const json = await res.json();
      if (json.success) {
        setQuickTitle('');
        setQuickIsMit(false);
        showToast('✅ Görev eklendi!');
        await syncTasks();
      } else {
        showToast(json.error || 'Görev eklenemedi.');
      }
    } catch {
      showToast('Görev eklenirken hata oluştu.');
    } finally {
      setQuickSubmitting(false);
    }
  };

  const handleQuickCreateInColumn = async (titleText: string, col: KanbanColumnId) => {
    const res = await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create',
        title: titleText,
        pillar: selectedPillar !== 'all' ? selectedPillar : 'general',
        priority: col === 'in_progress' ? 'high' : 'medium',
        due_date: col === 'backlog' ? null : todayStr,
        status: col === 'in_progress' ? 'in_progress' : 'pending',
        ...(col === 'in_progress' ? { focus_planned_minutes: focusDurationMinutes } : {}),
        is_family_shared: filterType === 'family' ? 1 : 0
      })
    });
    const json = await res.json();
    if (json.success) {
      showToast(col === 'in_progress' ? `⏱️ Kart eklendi ve ${focusDurationMinutes} dk odak başladı!` : '✅ Kart eklendi!');
      await syncTasks();
    } else {
      showToast(json.error || 'Kart eklenemedi.');
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedTaskIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const [todayStr, setTodayStr] = useState<string>(() => getTodayTurkeyDate());
  const todayRef = useRef(todayStr);
  todayRef.current = todayStr;
  const syncTasksRef = useRef(syncTasks);
  syncTasksRef.current = syncTasks;

  // Gece yarısı (00:00 TR) veya arka plandan dönüşte tarih değişimini canlı yakala
  useEffect(() => {
    const checkDayRollover = () => {
      const nextToday = getTodayTurkeyDate();
      if (nextToday !== todayRef.current) {
        todayRef.current = nextToday;
        setTodayStr(nextToday);
        void syncTasksRef.current();
      }
    };

    const intervalId = window.setInterval(checkDayRollover, 60_000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkDayRollover();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', checkDayRollover);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', checkDayRollover);
    };
  }, []);

  const activeFocusTask = tasks.find(t => t.status === 'in_progress' && Boolean(t.focus_started_at)) || null;

  // Silme kuyruğundaki görevleri anlık gizle (8 sn Geri Al penceresi)
  const visibleTasks = pendingDeleteIds.length > 0
    ? tasks.filter(t => !pendingDeleteIds.includes(t.id))
    : tasks;

  // MIT Görevleri (Günün 3 Odağı — Tek kaynak: tasks-engine)
  const { todayMitTasks, activeMitCount, completedMitCount } = summarizeTodayMit(visibleTasks, todayStr);
  const mitTargetCount = Math.max(3, todayMitTasks.length);
  const mitSlots = Array.from({ length: mitTargetCount }, (_, i) => i);
  const mitPercent = Math.min(100, Math.round((completedMitCount / Math.max(1, activeMitCount + completedMitCount)) * 100)) || 0;

  // Görünüm ve Kapsam Filtreleme + Arama + Sıralama (Tek kaynak: tasks-engine)
  const effectiveSelectedMember = filterType === 'personal' ? 'all' : selectedMember;
  const scopedTasks = filterTasksByScope(visibleTasks, {
    filterType,
    selectedPillar,
    selectedMember: effectiveSelectedMember,
    searchQuery
  });
  const scopedCrossModuleActions = filterCrossModuleActionsByScope(
    crossModuleActions,
    filterType,
    selectedPillar,
    searchQuery
  );
  const tabCounts = computeTaskTabCounts(scopedTasks, scopedCrossModuleActions, todayStr);
  const rawViewTasks = selectedDate
    ? sortTasksForDisplay(filterTasksByDate(scopedTasks, selectedDate), activeTab)
    : sortTasksForDisplay(
        filterTasksByView(scopedTasks, activeTab === 'bridge' ? 'today' : activeTab, todayStr),
        activeTab
      );
  const displayedTasks = !selectedDate && activeTab === 'completed'
    ? dedupeCompletedRecurringTasks(rawViewTasks)
    : rawViewTasks;
  const todayPartition = !selectedDate && activeTab === 'today'
    ? partitionTodayViewTasks(displayedTasks, todayStr)
    : null;
  const overdueTasksInView = todayPartition
    ? todayPartition.overdue.map(entry => entry.task)
    : [];
  const hasActiveFilters = filterType !== 'all' || selectedPillar !== 'all' || effectiveSelectedMember !== 'all' || searchQuery.trim().length > 0;

  const resetAllFilters = () => {
    setFilterType('all');
    setSelectedPillar('all');
    setSelectedMember('all');
    setSearchQuery('');
  };

  const handleSelectCalendarDate = (dateStr: string | null) => {
    setSelectedDate(dateStr);
    if (dateStr && activeTab === 'bridge') {
      setActiveTab('today');
    }
  };

  const compactPrimaryBtnStyle: React.CSSProperties = {
    width: 'auto',
    marginTop: 0,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    flexShrink: 0,
    whiteSpace: 'nowrap'
  };

  const renderLeftAccent = (color: string) => (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        left: 0,
        top: '10px',
        bottom: '10px',
        width: '4px',
        borderRadius: '0 4px 4px 0',
        background: color
      }}
    />
  );

  const actionIconBtnStyle = (highlight?: boolean, color?: string): React.CSSProperties => ({
    background: highlight ? 'var(--amber-bg)' : 'var(--surface-subtle)',
    border: `1px solid ${highlight ? 'color-mix(in oklab, var(--amber) 30%, transparent)' : 'var(--border)'}`,
    borderRadius: '8px',
    minWidth: '44px',
    minHeight: '44px',
    width: '44px',
    height: '44px',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: color || 'var(--text-muted)',
    cursor: 'pointer',
    flexShrink: 0
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Toast Notification */}
      {toastMsg && (
        <div className="toast-glass" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}

      {/* 8 Saniyelik Geri Al (Undo) Kalkanı */}
      {undoToast && (
        <div
          className="toast-glass"
          role="status"
          aria-live="polite"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '8px 10px 8px 16px',
            maxWidth: 'calc(100vw - 24px)',
            borderColor: 'var(--border-strong)',
            zIndex: 1100
          }}
        >
          <span
            style={{
              fontSize: '12px',
              fontWeight: 600,
              color: 'var(--primary-contrast)',
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
          >
            {undoToast.isRoutine ? '🔄 Rutin siliniyor:' : '🗑️ Görev siliniyor:'}{' '}
            <strong style={{ color: 'var(--primary-contrast)', fontWeight: 700 }}>
              {undoToast.title.length > 28 ? `${undoToast.title.slice(0, 28)}…` : undoToast.title}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => handleUndoDelete(undoToast.taskId)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '5px 12px',
              borderRadius: 'var(--radius-full)',
              border: '1px solid var(--border-strong)',
              background: 'var(--surface)',
              color: 'var(--text-main)',
              fontSize: '12px',
              fontWeight: 800,
              cursor: 'pointer',
              flexShrink: 0,
              whiteSpace: 'nowrap'
            }}
          >
            <RotateCcw size={13} /> Geri Al
          </button>
        </div>
      )}

      {/* Çift Yönlü Köprü Onay Kısayolu (Tamamlanan Köprü Görevi Sonrası) */}
      {completedFollowUp && (
        <div
          className="card"
          role="region"
          aria-label="Bağlı modül onay kısayolu"
          style={{
            padding: '12px 16px',
            borderColor: 'color-mix(in oklab, var(--rose) 30%, transparent)',
            background: 'var(--surface-subtle)',
            boxShadow: 'none',
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px'
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 220px' }}>
            <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)' }}>
              🌉 "{completedFollowUp.taskTitle}" tamamlandı — Kaynak Modüle İşle
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
              {completedFollowUp.description}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0, flexWrap: 'wrap', maxWidth: '100%' }}>
            <Link
              href={completedFollowUp.href}
              className="btn-primary"
              style={{
                ...compactPrimaryBtnStyle,
                fontSize: '11px',
                padding: '6px 12px',
                textDecoration: 'none',
                fontWeight: 800
              }}
            >
              <span>{completedFollowUp.label}</span>
              <ArrowRight size={12} />
            </Link>
            <button
              type="button"
              onClick={() => setCompletedFollowUp(null)}
              aria-label="Kısayolu kapat"
              style={{
                width: '32px',
                height: '32px',
                flexShrink: 0,
                borderRadius: '6px',
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                color: 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer'
              }}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* 📅 AÇILIR/KAPANIR AYLIK GÖREV TAKVİMİ (Varsayılan kapalı) */}
      {calendarOpen && (
        <TaskCalendarPanel
          tasks={scopedTasks}
          crossModuleActions={scopedCrossModuleActions}
          todayStr={todayStr}
          selectedDate={selectedDate}
          onSelectDate={handleSelectCalendarDate}
          onAddTaskForDate={(dateStr) => {
            setEditingTask({ due_date: dateStr } as TaskItem);
            setIsModalOpen(true);
          }}
          onMaterializeRecurrence={handleMaterializeRecurrence}
          onImportCrossModule={handleImportCrossModule}
          onClose={closeCalendar}
        />
      )}

      {/* 🎯 1. BENTO ODAK MERKEZİ — GÜNÜN 3 ODAĞI (MIT) */}
      <MitHeroSection
        todayStr={todayStr}
        todayMitTasks={todayMitTasks}
        completedMitCount={completedMitCount}
        mitTargetCount={mitTargetCount}
        mitPercent={mitPercent}
        mitSlots={mitSlots}
        focusDurationMinutes={focusDurationMinutes}
        focusSubmittingId={focusSubmittingId}
        compactPrimaryBtnStyle={compactPrimaryBtnStyle}
        onSelectFocusDuration={setFocusDurationMinutes}
        onOpenNewTaskModal={() => {
          setEditingTask(null);
          setIsModalOpen(true);
        }}
        onOpenSlotModal={() => {
          setEditingTask({ is_mit: 1, due_date: todayStr } as TaskItem);
          setIsModalOpen(true);
        }}
        onToggleComplete={handleToggleComplete}
        onToggleMit={handleToggleMit}
        onViewTask={(t) => setViewingTaskId(t.id)}
        onStartFocus={handleStartFocus}
        onPauseFocus={handlePauseFocus}
      />

      {/* 1.5 AKTİF ODAK SEANSI BANNER'I (Pomodoro — yalıtılmış 1 sn geri sayım) */}
      {activeFocusTask && (
        <FocusCountdownTicker
          task={activeFocusTask}
          variant="banner"
          syncDocumentTitle
          focusSubmittingId={focusSubmittingId}
          onPauseFocus={handlePauseFocus}
          onCompleteFocus={handleCompleteFocus}
          compactPrimaryBtnStyle={compactPrimaryBtnStyle}
        />
      )}

      {/* 2. GÖRÜNÜM SEÇİCİ SEKMELER & FİLTRELER */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div className="tasks-view-toolbar">
          {/* 6 Akıllı Sekme — Mobilde tek satır kaydırılabilir hap barı, masaüstünde eksiksiz görünür */}
          <div
            className="tasks-view-tabs no-scrollbar"
            role="tablist"
            aria-label="Görev görünümleri"
          >
            {(
              [
                { id: 'today', label: '☀️ Bugün', count: tabCounts.today, color: 'var(--amber)', bg: 'var(--amber-bg)' },
                { id: 'upcoming', label: '📅 Yaklaşan', count: tabCounts.upcoming, color: 'var(--blue)', bg: 'var(--blue-bg)' },
                { id: 'backlog', label: '📥 Backlog', count: tabCounts.backlog, color: 'var(--indigo)', bg: 'var(--indigo-bg)' },
                { id: 'recurring', label: '🔄 Periyodik İşler', count: tabCounts.recurring, color: 'var(--blue)', bg: 'var(--blue-bg)' },
                { id: 'bridge', label: '🌉 Sistem Köprüsü', count: tabCounts.bridge, color: 'var(--rose)', bg: 'var(--rose-bg)' },
                { id: 'completed', label: '✅ Tamamlananlar', count: tabCounts.completed, color: 'var(--emerald)', bg: 'var(--emerald-bg)' },
              ] as const
            ).map((tab, tabIdx, allTabs) => {
              const isSelected = !selectedDate && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`tasks-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  tabIndex={activeTab === tab.id ? 0 : -1}
                  className="tasks-view-tab"
                  onClick={(e) => {
                    setSelectedDate(null);
                    setActiveTab(tab.id);
                    e.currentTarget.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'nearest', container: 'nearest' } as ScrollIntoViewOptions);
                  }}
                  onKeyDown={(e) => {
                    let nextIdx: number | null = null;
                    if (e.key === 'ArrowRight') nextIdx = (tabIdx + 1) % allTabs.length;
                    else if (e.key === 'ArrowLeft') nextIdx = (tabIdx - 1 + allTabs.length) % allTabs.length;
                    else if (e.key === 'Home') nextIdx = 0;
                    else if (e.key === 'End') nextIdx = allTabs.length - 1;
                    if (nextIdx === null) return;
                    e.preventDefault();
                    const nextTab = allTabs[nextIdx];
                    setSelectedDate(null);
                    setActiveTab(nextTab.id);
                    const buttons = e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
                    const targetBtn = buttons?.[nextIdx];
                    targetBtn?.focus();
                    targetBtn?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'nearest', container: 'nearest' } as ScrollIntoViewOptions);
                  }}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: 800,
                    border: `1px solid ${isSelected ? tab.color : 'var(--border)'}`,
                    background: isSelected ? tab.bg : 'var(--surface-subtle)',
                    color: isSelected ? tab.color : 'var(--text-main)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    flexShrink: 0,
                    whiteSpace: 'nowrap',
                    transition: 'background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease'
                  }}
                >
                  <span>{tab.label}</span>
                  <span
                    style={{
                      fontSize: '10px',
                      padding: '1px 6px',
                      borderRadius: '999px',
                      background: 'var(--surface)',
                      color: isSelected ? tab.color : 'var(--text-muted)',
                      border: `1px solid ${isSelected ? `color-mix(in oklab, ${tab.color} 30%, transparent)` : 'var(--border)'}`,
                      fontWeight: 800
                    }}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Kişisel / Aile Filtre Hapları */}
          <div className="tasks-scope-pills" role="group" aria-label="Görev kapsamı">
            {[
              { id: 'all', label: 'Tümü' },
              { id: 'personal', label: '🔒 Kişisel' },
              { id: 'family', label: '👨‍👩‍👧 Aile' },
            ].map(f => {
              const isSelected = filterType === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    const nextType = f.id as 'all' | 'personal' | 'family';
                    setFilterType(nextType);
                    if (nextType === 'personal') setSelectedMember('all');
                  }}
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '4px 9px',
                    borderRadius: '6px',
                    border: `1px solid ${isSelected ? 'var(--emerald)' : 'var(--border)'}`,
                    background: isSelected ? 'var(--emerald-bg)' : 'transparent',
                    color: isSelected ? 'var(--emerald)' : 'var(--text-muted)',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {f.label}
                </button>
              );
            })}

            <div style={{ width: '1px', height: '18px', background: 'var(--border)', margin: '0 2px' }} />

            <button
              type="button"
              onClick={() => setViewMode('list')}
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '4px 9px',
                borderRadius: '6px',
                border: `1px solid ${viewMode === 'list' ? 'var(--blue)' : 'var(--border)'}`,
                background: viewMode === 'list' ? 'var(--blue-bg)' : 'transparent',
                color: viewMode === 'list' ? 'var(--blue)' : 'var(--text-muted)',
                cursor: 'pointer',
                whiteSpace: 'nowrap'
              }}
            >
              📋 Liste
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '4px 9px',
                borderRadius: '6px',
                border: `1px solid ${viewMode === 'kanban' ? 'var(--blue)' : 'var(--border)'}`,
                background: viewMode === 'kanban' ? 'var(--blue-bg)' : 'transparent',
                color: viewMode === 'kanban' ? 'var(--blue)' : 'var(--text-muted)',
                cursor: 'pointer',
                whiteSpace: 'nowrap'
              }}
            >
              📊 Kanban
            </button>
          </div>
        </div>

        {/* Pillar, Üye & Anlık Arama Çubuğu */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', width: '100%' }}>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', width: '100%' }}>
            <Search
              size={14}
              style={{ position: 'absolute', left: '10px', color: 'var(--text-muted)', pointerEvents: 'none' }}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Görev, not veya alt adım ara..."
              aria-label="Görevlerde ara"
              style={{
                width: '100%',
                padding: '7px 32px 7px 30px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border)',
                background: 'var(--surface-subtle)',
                color: 'var(--text-main)',
                fontSize: '12px',
                fontWeight: 600
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Aramayı temizle"
                style={{
                  position: 'absolute',
                  right: '4px',
                  width: '28px',
                  height: '28px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer'
                }}
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div
            className="no-scrollbar"
            style={{ display: 'flex', alignItems: 'center', gap: '6px', overflowX: 'auto', paddingBottom: '2px', width: '100%' }}
          >
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '4px', flexShrink: 0, whiteSpace: 'nowrap' }}>
              <Filter size={12} /> Alan:
            </span>
            <button
              type="button"
              onClick={() => setSelectedPillar('all')}
              style={{
                fontSize: '10px',
                fontWeight: 700,
                padding: '3px 8px',
                borderRadius: '4px',
                border: `1px solid ${selectedPillar === 'all' ? 'var(--blue)' : 'var(--border)'}`,
                background: selectedPillar === 'all' ? 'var(--blue-bg)' : 'var(--surface-subtle)',
                color: selectedPillar === 'all' ? 'var(--blue)' : 'var(--text-muted)',
                cursor: 'pointer',
                flexShrink: 0,
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease'
              }}
            >
              Tümü
            </button>
            {(Object.keys(PILLAR_CONFIGS) as TaskPillar[]).map(pKey => {
              const cfg = PILLAR_CONFIGS[pKey];
              const isSelected = selectedPillar === pKey;
              return (
                <button
                  key={pKey}
                  type="button"
                  onClick={() => setSelectedPillar(pKey)}
                  style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    padding: '3px 8px',
                    borderRadius: '4px',
                    border: `1px solid ${isSelected ? cfg.color : 'var(--border)'}`,
                    background: isSelected ? cfg.bg : 'var(--surface-subtle)',
                    color: isSelected ? cfg.color : 'var(--text-muted)',
                    cursor: 'pointer',
                    flexShrink: 0,
                    whiteSpace: 'nowrap',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {cfg.icon} {cfg.label}
                </button>
              );
            })}
          </div>

          {members.length > 0 && filterType !== 'personal' && (selectedDate || activeTab !== 'bridge') && (
            <div
              className="no-scrollbar"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', overflowX: 'auto', paddingBottom: '2px', width: '100%' }}
            >
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '4px', flexShrink: 0, whiteSpace: 'nowrap' }}>
                <Users size={12} /> Üye:
              </span>
              <button
                type="button"
                onClick={() => setSelectedMember('all')}
                style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: '4px',
                  border: `1px solid ${selectedMember === 'all' ? 'var(--rose)' : 'var(--border)'}`,
                  background: selectedMember === 'all' ? 'var(--rose-bg)' : 'var(--surface-subtle)',
                  color: selectedMember === 'all' ? 'var(--rose)' : 'var(--text-muted)',
                  cursor: 'pointer',
                  flexShrink: 0,
                  whiteSpace: 'nowrap',
                  transition: 'all 0.15s ease'
                }}
              >
                Tüm Üyeler
              </button>
              {members.map(m => {
                const isSelected = selectedMember === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMember(m.id)}
                    style={{
                      fontSize: '10px',
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: '4px',
                      border: `1px solid ${isSelected ? 'var(--rose)' : 'var(--border)'}`,
                      background: isSelected ? 'var(--rose-bg)' : 'var(--surface-subtle)',
                      color: isSelected ? 'var(--rose)' : 'var(--text-muted)',
                      cursor: 'pointer',
                      flexShrink: 0,
                      whiteSpace: 'nowrap',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    {m.avatar || '👤'} {m.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 3. İÇERİK LİSTESİ */}
      {/* A. SİSTEM KÖPRÜSÜ SEKMESİ */}
      {!selectedDate && activeTab === 'bridge' ? (
        <CrossModuleBridgeList
          crossModuleActions={crossModuleActions}
          scopedCrossModuleActions={scopedCrossModuleActions}
          importingActionId={importingActionId}
          compactPrimaryBtnStyle={compactPrimaryBtnStyle}
          renderLeftAccent={renderLeftAccent}
          onResetFilters={resetAllFilters}
          onImportAction={handleImportCrossModule}
        />
      ) : (
        /* B. NORMAL GÖREV LİSTESİ */
        <div
          role={selectedDate ? 'region' : 'tabpanel'}
          aria-labelledby={!selectedDate ? `tasks-tab-${activeTab}` : undefined}
          aria-label={selectedDate ? 'Seçili gün görev listesi' : undefined}
          style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
        >
          {selectedDate && !calendarOpen && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '8px',
                padding: '8px 12px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid color-mix(in oklab, var(--blue) 30%, transparent)',
                background: 'var(--blue-bg)',
                fontSize: '12px'
              }}
            >
              <span style={{ fontWeight: 800, color: 'var(--blue)' }}>
                📅 Seçili Gün Filtresi: {formatTurkishDisplayDate(selectedDate, true)}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setEditingTask({ due_date: selectedDate } as TaskItem);
                    setIsModalOpen(true);
                  }}
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '4px 8px',
                    borderRadius: '6px',
                    border: '1px solid color-mix(in oklab, var(--blue) 30%, transparent)',
                    background: 'var(--surface)',
                    color: 'var(--blue)',
                    cursor: 'pointer'
                  }}
                >
                  + Bu Güne Ekle
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(null)}
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '4px 8px',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    background: 'var(--surface)',
                    color: 'var(--text-muted)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    cursor: 'pointer'
                  }}
                >
                  <X size={12} />
                  <span>Temizle</span>
                </button>
              </div>
            </div>
          )}

          {viewMode === 'kanban' && overdueTasksInView.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '8px',
                padding: '9px 12px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)',
                background: 'var(--rose-bg)',
                fontSize: '12px'
              }}
            >
              <span style={{ fontWeight: 800, color: 'var(--rose)' }}>
                🚨 {overdueTasksInView.length} gecikmiş görev bulunuyor
              </span>
              <button
                type="button"
                disabled={reschedulingId !== null}
                onClick={() => handleRescheduleAllOverdue(overdueTasksInView.map(t => t.id))}
                style={{
                  fontSize: '11px',
                  fontWeight: 800,
                  padding: '5px 10px',
                  minHeight: '32px',
                  borderRadius: '6px',
                  border: '1px solid color-mix(in oklab, var(--amber) 35%, transparent)',
                  background: 'var(--surface)',
                  color: 'var(--amber)',
                  cursor: 'pointer',
                  opacity: reschedulingId !== null ? 0.6 : 1
                }}
              >
                {reschedulingId === 'all' ? '⏳ Aktarılıyor...' : '☀️ Tümünü Bugüne Al'}
              </button>
            </div>
          )}

          {/* Tek Satır Hızlı Görev Ekleme Barı */}
          <form autoComplete="off"
            onSubmit={handleQuickCreateTask}
            className="card"
            style={{
              padding: '8px 10px',
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '8px',
              background: 'var(--surface)'
            }}
          >
            <input
              type="text"
              value={quickTitle}
              onChange={e => setQuickTitle(e.target.value)}
              placeholder="⚡ Hızlı görev yazıp Enter'a basın..."
              aria-label="Hızlı görev başlığı"
              style={{
                flex: '1 1 200px',
                minWidth: 0,
                padding: '7px 10px',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                background: 'var(--surface-subtle)',
                color: 'var(--text-main)',
                fontSize: '12px',
                fontWeight: 600
              }}
            />
            <button
              type="button"
              onClick={() => setQuickIsMit(prev => !prev)}
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '6px 9px',
                borderRadius: '8px',
                border: `1px solid ${quickIsMit ? 'var(--amber)' : 'var(--border)'}`,
                background: quickIsMit ? 'var(--amber-bg)' : 'var(--surface-subtle)',
                color: quickIsMit ? 'var(--amber)' : 'var(--text-muted)',
                cursor: 'pointer'
              }}
              title="Günün 3 Odağı (MIT) olarak işaretle"
            >
              🔥 MIT
            </button>
            <select
              value={quickDateMode}
              onChange={e => setQuickDateMode(e.target.value as 'today' | 'tomorrow' | 'backlog')}
              aria-label="Hızlı görev tarihi"
              style={{
                fontSize: '11px',
                fontWeight: 700,
                padding: '6px 8px',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                background: 'var(--surface-subtle)',
                color: 'var(--text-main)',
                cursor: 'pointer'
              }}
            >
              <option value="today">📅 Bugün</option>
              <option value="tomorrow">⏭ Yarın</option>
              <option value="backlog">📥 Backlog</option>
            </select>
            <button
              type="submit"
              disabled={quickSubmitting || !quickTitle.trim()}
              className="btn-primary"
              style={{
                ...compactPrimaryBtnStyle,
                fontSize: '11px',
                fontWeight: 800,
                padding: '6px 12px',
                borderRadius: '8px',
                minHeight: '32px'
              }}
            >
              {quickSubmitting ? '...' : '+ Ekle'}
            </button>
          </form>

          {viewMode === 'kanban' ? (
            <TaskKanbanBoard
              tasks={scopedTasks}
              todayStr={todayStr}
              focusDurationMinutes={focusDurationMinutes}
              focusSubmittingId={focusSubmittingId}
              reschedulingId={reschedulingId}
              onToggleComplete={handleToggleComplete}
              onStartFocus={handleStartFocus}
              onPauseFocus={handlePauseFocus}
              onRescheduleTask={handleRescheduleTask}
              onQuickCreateInColumn={handleQuickCreateInColumn}
              onViewTask={t => setViewingTaskId(t.id)}
              onEditTask={t => {
                setEditingTask(t);
                setIsModalOpen(true);
              }}
            />
          ) : loading && tasks.length === 0 ? (
            <div className="card" style={{ padding: '36px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <div style={{ fontSize: '28px', marginBottom: '6px' }}>⏳</div>
              <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>
                Görevler yükleniyor...
              </div>
            </div>
          ) : displayedTasks.length === 0 ? (
            <div className="card" style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <div style={{ fontSize: '36px', marginBottom: '8px' }}>{hasActiveFilters ? '🔍' : '🎯'}</div>
              <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-main)' }}>
                {selectedDate
                  ? 'Bu tarihte görev bulunmuyor'
                  : hasActiveFilters
                    ? 'Arama veya filtrelerle eşleşen görev yok'
                    : activeTab === 'completed'
                      ? 'Henüz tamamlanan görev yok'
                      : 'Bu görünümde görev bulunmuyor'}
              </div>
              <div style={{ fontSize: '12px', marginTop: '4px' }}>
                {hasActiveFilters
                  ? 'Farklı anahtar kelimeler deneyebilir veya aktif filtreleri temizleyebilirsiniz.'
                  : 'Yeni bir görev veya odak hedefi belirlemek için "+ Yeni Görev Ekle" butonunu kullanın.'}
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  style={{
                    marginTop: '12px',
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '6px 12px',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    background: 'var(--surface-subtle)',
                    color: 'var(--text-main)',
                    cursor: 'pointer'
                  }}
                >
                  Aramayı &amp; Filtreleri Temizle
                </button>
              )}
            </div>
          ) : (() => {
            const renderTaskCard = (task: TaskItem, missedPreviousCount = 0) => (
              <TaskCardItem
                key={task.id}
                task={task}
                todayStr={todayStr}
                missedPreviousCount={missedPreviousCount}
                isExpanded={expandedTaskIds.has(task.id)}
                habitsById={habitsById}
                reschedulingId={reschedulingId}
                deleteActionLoading={deleteActionLoading}
                schedulingTaskId={schedulingTaskId}
                focusSubmittingId={focusSubmittingId}
                focusDurationMinutes={focusDurationMinutes}
                renderLeftAccent={renderLeftAccent}
                actionIconBtnStyle={actionIconBtnStyle}
                onToggleComplete={handleToggleComplete}
                onToggleExpand={toggleExpand}
                onToggleSubtask={handleToggleSubtask}
                onSkipOccurrence={(t) => void handleSkipOccurrence(t)}
                onRescheduleTask={handleRescheduleTask}
                onQuickScheduleToday={(t) => void handleQuickScheduleToday(t)}
                onStartFocus={handleStartFocus}
                onPauseFocus={handlePauseFocus}
                onToggleMit={handleToggleMit}
                onViewTask={(t) => setViewingTaskId(t.id)}
                onEditTask={(t) => {
                  setEditingTask(t);
                  setIsModalOpen(true);
                }}
                onDeleteTask={handleDeleteTask}
              />
            );

            if (todayPartition && todayPartition.overdue.length > 0) {
              return (
                <>
                  {/* Bölüm 1: Katlanabilir Önceki Günlerden Kalanlar */}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-lg)',
                      border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)',
                      background: 'var(--surface-subtle)'
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '8px'
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setOverdueCollapsed(prev => !prev)}
                        aria-expanded={!overdueCollapsed}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          background: 'transparent',
                          border: 'none',
                          padding: '2px 0',
                          cursor: 'pointer',
                          fontSize: '12px',
                          fontWeight: 800,
                          color: 'var(--rose)'
                        }}
                      >
                        {overdueCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
                        <span>⚠️ Önceki Günlerden Kalan ({todayPartition.overdue.length})</span>
                      </button>

                      <button
                        type="button"
                        disabled={reschedulingId !== null}
                        onClick={() => handleRescheduleAllOverdue(todayPartition.overdue.map(e => e.task.id))}
                        style={{
                          fontSize: '11px',
                          fontWeight: 800,
                          padding: '5px 10px',
                          minHeight: '32px',
                          borderRadius: '6px',
                          border: '1px solid color-mix(in oklab, var(--amber) 35%, transparent)',
                          background: 'var(--surface)',
                          color: 'var(--amber)',
                          cursor: 'pointer',
                          opacity: reschedulingId !== null ? 0.6 : 1
                        }}
                      >
                        {reschedulingId === 'all' ? '⏳ Aktarılıyor...' : '☀️ Tümünü Bugüne Al'}
                      </button>
                    </div>

                    {!overdueCollapsed && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {todayPartition.overdue.map(entry =>
                          renderTaskCard(entry.task, entry.missedPreviousCount)
                        )}
                      </div>
                    )}
                  </div>

                  {/* Bölüm 2: Bugünün Planı */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '2px 4px',
                        fontSize: '12px',
                        fontWeight: 800,
                        color: 'var(--text-main)'
                      }}
                    >
                      <span>☀️ Bugünün Planı ({todayPartition.today.length})</span>
                    </div>

                    {todayPartition.today.length === 0 ? (
                      <div
                        className="card"
                        style={{
                          padding: '20px 16px',
                          textAlign: 'center',
                          fontSize: '12px',
                          color: 'var(--text-muted)'
                        }}
                      >
                        Bugün için planlanmış başka görev yok. Yukarıdan yeni görev ekleyebilir veya gecikmiş görevleri bugüne alabilirsiniz.
                      </div>
                    ) : (
                      todayPartition.today.map(entry =>
                        renderTaskCard(entry.task, entry.missedPreviousCount)
                      )
                    )}
                  </div>
                </>
              );
            }

            if (todayPartition) {
              return todayPartition.today.map(entry =>
                renderTaskCard(entry.task, entry.missedPreviousCount)
              );
            }

            return displayedTasks.map(task => renderTaskCard(task));
          })()}
        </div>
      )}

      {/* Görev Detay Modalı */}
      <TaskDetailModal
        task={viewingTask}
        todayStr={todayStr}
        habitsById={habitsById}
        schedulingTaskId={schedulingTaskId}
        focusSubmittingId={focusSubmittingId}
        focusDurationMinutes={focusDurationMinutes}
        onClose={() => setViewingTaskId(null)}
        onToggleComplete={handleToggleComplete}
        onToggleSubtask={handleToggleSubtask}
        onQuickScheduleToday={(t) => void handleQuickScheduleToday(t)}
        onStartFocus={handleStartFocus}
        onPauseFocus={handlePauseFocus}
        onEditTask={(t) => {
          setEditingTask(t);
          setIsModalOpen(true);
        }}
        onDeleteTask={handleDeleteTask}
      />

      {/* Görev Ekleme / Düzenleme Modalı */}
      <AddTaskModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingTask(null);
        }}
        onSuccess={(msg, data) => {
          showToast(msg || 'Görev kaydedildi.');
          if (data?.task_id && data?.follow_up_action) {
            captureFollowUp(data.task_id, data.follow_up_action);
          }
          syncTasks();
          window.dispatchEvent(new CustomEvent('singularity-refresh'));
        }}
        members={members}
        habits={availableHabits}
        initialData={editingTask}
      />

      {/* Rutine Özel Silme / Atlama Onay Modalı */}
      <TaskDeleteModal
        task={deleteTargetTask}
        loading={deleteActionLoading}
        onClose={() => setDeleteTargetTask(null)}
        onSkipOccurrence={(t) => void handleSkipOccurrence(t)}
        onConfirmDelete={(target) => {
          setDeleteTargetTask(null);
          queueTaskDeletion(target);
        }}
      />
    </div>
  );
}
