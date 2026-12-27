import { getTodayTurkeyDate, toTurkeyDay, matchesTurkishQuery } from "@/lib/date-utils";
import {
  type CrossModuleAction,
  type TaskItem,
  type TaskPillar,
  type TaskPriority,
  type TaskScopeFilterType,
  type VirtualRecurrenceItem,
  PILLAR_CONFIGS,
  PRIORITY_SORT_WEIGHT
} from "@/lib/tasks/types";
import { parseSubtasks } from "@/lib/tasks/focus-and-recurrence";

/**
 * Görevin bugünkü MIT (Günün 3 Odağı) vitrininde yer alıp almadığını belirler.
 * Tamamlanan MIT'lerde (tarihsiz olanlar dahil) yalnızca Türkiye takvim gününe göre bugün tamamlananlar sayılır.
 */
export interface TodayMitCandidate {
  is_mit?: number | null;
  status?: string | null;
  start_date?: string | null;
  due_date?: string | null;
  due_time?: string | null;
  priority?: string | null;
  completed_at?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
}

export function isTodayMitTask(
  task: TodayMitCandidate,
  todayStr: string
): boolean {
  if (Number(task.is_mit) !== 1) return false;
  if (task.status === 'completed') {
    const completedDay = toTurkeyDay(task.completed_at);
    if (completedDay) return completedDay === todayStr;
    return task.due_date === todayStr;
  }
  if (task.start_date && task.start_date > todayStr) return false;
  return !task.due_date || task.due_date === todayStr;
}

/**
 * Bugünün MIT özetini ve listesini tek kaynak olarak hesaplar (UI + API senkronu).
 */
export function summarizeTodayMit<T extends TodayMitCandidate>(
  tasks: T[],
  todayStr: string
): {
  todayMitTasks: T[];
  activeMitCount: number;
  completedMitCount: number;
  maxMit: number;
} {
  const todayMitTasks = [...tasks.filter(t => isTodayMitTask(t, todayStr))].sort((a, b) => {
    const aDone = a.status === 'completed' ? 1 : 0;
    const bDone = b.status === 'completed' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;

    if (aDone === 1) {
      const aStamp = a.completed_at || a.updated_at || a.created_at || '';
      const bStamp = b.completed_at || b.updated_at || b.created_at || '';
      if (aStamp !== bStamp) return bStamp.localeCompare(aStamp);
    } else {
      const aActive = a.status === 'in_progress' ? 1 : 0;
      const bActive = b.status === 'in_progress' ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
    }

    const dateCmp = compareOptionalAsc(a.due_date, b.due_date);
    if (dateCmp !== 0) return dateCmp;

    const timeCmp = compareOptionalAsc(a.due_time, b.due_time);
    if (timeCmp !== 0) return timeCmp;

    const aPrio = a.priority && a.priority in PRIORITY_SORT_WEIGHT ? PRIORITY_SORT_WEIGHT[a.priority as TaskPriority] : 99;
    const bPrio = b.priority && b.priority in PRIORITY_SORT_WEIGHT ? PRIORITY_SORT_WEIGHT[b.priority as TaskPriority] : 99;
    if (aPrio !== bPrio) return aPrio - bPrio;

    return (b.created_at || '').localeCompare(a.created_at || '');
  });
  const completedMitCount = todayMitTasks.filter(t => t.status === 'completed').length;
  const activeMitCount = todayMitTasks.length - completedMitCount;
  return {
    todayMitTasks,
    activeMitCount,
    completedMitCount,
    maxMit: 3
  };
}

/**
 * Günün 3 Odağı (MIT) kalkanı: Bir gün için en fazla 3 aktif MIT olabilir.
 */
export function validateMitConstraint(
  existingTasks: Array<{ id: string; is_mit?: number | null; status?: string | null; due_date?: string | null }>,
  targetDueDate?: string | null,
  targetTaskId?: string
): { allowed: boolean; activeMitCount: number; maxMit: number } {
  const maxMit = 3;
  const normalizedTargetDate = targetDueDate || getTodayTurkeyDate();

  const activeMits = existingTasks.filter(t => {
    if (targetTaskId && t.id === targetTaskId) return false;
    const isMit = Number(t.is_mit) === 1;
    const isNotDone = t.status !== 'completed';
    const matchesDate = !t.due_date || t.due_date === normalizedTargetDate;
    return isMit && isNotDone && matchesDate;
  });

  const activeMitCount = activeMits.length;
  return {
    allowed: activeMitCount < maxMit,
    activeMitCount,
    maxMit
  };
}

/**
 * Görevleri görünüme (Tab) göre filtreler
 */
export function filterTasksByView(tasks: TaskItem[], view: string, todayStr: string): TaskItem[] {
  switch (view) {
    case 'today':
      return tasks.filter(t => {
        if (t.status === 'completed') {
          return t.due_date === todayStr || toTurkeyDay(t.completed_at) === todayStr;
        }
        // Tamamlanmamış: Vadesi bugün olanlar, vadesi geçmişler, başlangıç-bitiş aralığında aktif olanlar VEYA tarihsiz MIT'ler.
        // Gelecek tarihli (ve henüz başlamamış) MIT'ler bugüne sızmaz; 'upcoming' sekmesinde kalır.
        if (t.start_date && t.start_date <= todayStr && (!t.due_date || t.due_date >= todayStr)) {
          return true;
        }
        if (t.due_date) return t.due_date <= todayStr;
        return t.is_mit === 1;
      });

    case 'upcoming':
      return tasks.filter(t => {
        if (t.status === 'completed') return false;
        return t.due_date && t.due_date > todayStr;
      });

    case 'backlog':
      return tasks.filter(t => {
        if (t.status === 'completed') return false;
        return !t.due_date || t.due_date.trim() === '';
      });

    case 'recurring':
      return tasks.filter(t => {
        if (t.status === 'completed') return false;
        return t.recurrence && t.recurrence !== 'none';
      });

    case 'completed':
      return tasks.filter(t => t.status === 'completed');

    case 'all':
    default:
      return tasks;
  }
}


/**
 * Görev listesini kapsam (kişisel/aile), yaşam sütunu, atanan aile üyesi ve arama metnine göre filtreler.
 */
export function filterTasksByScope(
  tasks: TaskItem[],
  options: {
    filterType: TaskScopeFilterType;
    selectedPillar: string;
    selectedMember: string;
    searchQuery?: string;
  }
): TaskItem[] {
  const { filterType, selectedPillar, selectedMember, searchQuery } = options;
  return tasks.filter(t => {
    if (filterType === 'personal' && t.is_family_shared !== 0) return false;
    if (filterType === 'family' && t.is_family_shared !== 1) return false;
    if (selectedPillar !== 'all' && t.pillar !== selectedPillar) return false;
    if (filterType !== 'personal' && selectedMember !== 'all' && t.assigned_member_id !== selectedMember) return false;
    if (
      !matchesTurkishQuery(searchQuery, [
        t.title,
        t.description,
        t.assigned_member_name,
        ...(t.subtasks || []).map(s => s.title)
      ])
    ) {
      return false;
    }
    return true;
  });
}

/**
 * Sistem Köprüsü aksiyonlarını kapsam (kişisel/aile), yaşam sütunu ve arama metnine göre filtreler.
 */
export function filterCrossModuleActionsByScope(
  actions: CrossModuleAction[],
  filterType: TaskScopeFilterType,
  selectedPillar: string,
  searchQuery?: string
): CrossModuleAction[] {
  return actions.filter(action => {
    const sharedFlag = action.is_family_shared ?? 1;
    if (filterType === 'personal' && sharedFlag !== 0) return false;
    if (filterType === 'family' && sharedFlag !== 1) return false;
    if (selectedPillar !== 'all' && action.pillar !== selectedPillar) return false;
    if (!matchesTurkishQuery(searchQuery, [action.title, action.subtitle])) return false;
    return true;
  });
}

/**
 * Gecikmiş (tamamlanmamış ve vadesi todayStr öncesi) görevleri döndürür.
 */
export function getOverdueTasks<T extends Pick<TaskItem, 'status' | 'due_date'>>(
  tasks: T[],
  todayStr: string
): T[] {
  return tasks.filter(t => t.status !== 'completed' && Boolean(t.due_date && t.due_date < todayStr));
}

export interface PartitionedTodayTask<T extends TaskItem = TaskItem> {
  task: T;
  missedPreviousCount: number;
  supersededOverdueIds: string[];
}

export interface PartitionedTodayView<T extends TaskItem = TaskItem> {
  overdue: Array<PartitionedTodayTask<T>>;
  today: Array<PartitionedTodayTask<T>>;
  hiddenDuplicateDailyCount: number;
}

/**
 * "Bugün" sekmesindeki görevleri iki net bölüme ayırır:
 * 1) Önceki günlerden kalan (gecikmiş) görevler
 * 2) Bugünün planı
 *
 * Günlük rutin tekilleştirme kuralı:
 * - Aynı başlıklı bir günlük rutinin (`recurrence === 'daily'`) bugünde zaten bir kopyası varsa,
 *   önceki günlerden kalan kopya(lar) listede mükerrer gösterilmez; bugünkü karta `missedPreviousCount`
 *   ("Dün atlandı") olarak işlenir.
 * - Bugünde kopyası yoksa ve aynı günlük rutinin birden fazla eski kopyası birikmişse,
 *   gecikmiş bölümde yalnızca en güncel eski kopya bırakılır.
 */
export function partitionTodayViewTasks<T extends TaskItem>(
  tasks: T[],
  todayStr: string
): PartitionedTodayView<T> {
  const dailyKey = (t: T) => (t.title || '').trim().toLocaleLowerCase('tr-TR');

  const rawOverdue: T[] = [];
  const rawToday: T[] = [];

  for (const t of tasks) {
    const isOverdue = t.status !== 'completed' && Boolean(t.due_date && t.due_date < todayStr);
    if (isOverdue) {
      rawOverdue.push(t);
    } else {
      rawToday.push(t);
    }
  }

  const todayDailyMap = new Map<string, PartitionedTodayTask<T>>();
  const todayEntries: Array<PartitionedTodayTask<T>> = rawToday.map((task) => {
    const entry: PartitionedTodayTask<T> = {
      task,
      missedPreviousCount: 0,
      supersededOverdueIds: []
    };
    if (task.recurrence === 'daily') {
      const key = dailyKey(task);
      if (key && !todayDailyMap.has(key)) {
        todayDailyMap.set(key, entry);
      }
    }
    return entry;
  });

  const overdueEntries: Array<PartitionedTodayTask<T>> = [];
  const overdueDailyMap = new Map<string, PartitionedTodayTask<T>>();
  let hiddenDuplicateDailyCount = 0;

  for (const task of rawOverdue) {
    if (task.recurrence === 'daily') {
      const key = dailyKey(task);
      if (key && todayDailyMap.has(key)) {
        const todayEntry = todayDailyMap.get(key)!;
        todayEntry.missedPreviousCount += 1;
        todayEntry.supersededOverdueIds.push(task.id);
        hiddenDuplicateDailyCount += 1;
        continue;
      }
      if (key && overdueDailyMap.has(key)) {
        const existingEntry = overdueDailyMap.get(key)!;
        const currentDate = task.due_date || '';
        const existingDate = existingEntry.task.due_date || '';
        if (currentDate > existingDate) {
          existingEntry.supersededOverdueIds.push(existingEntry.task.id);
          existingEntry.task = task;
        } else {
          existingEntry.supersededOverdueIds.push(task.id);
        }
        existingEntry.missedPreviousCount += 1;
        hiddenDuplicateDailyCount += 1;
        continue;
      }
      const newEntry: PartitionedTodayTask<T> = {
        task,
        missedPreviousCount: 0,
        supersededOverdueIds: []
      };
      if (key) overdueDailyMap.set(key, newEntry);
      overdueEntries.push(newEntry);
    } else {
      overdueEntries.push({
        task,
        missedPreviousCount: 0,
        supersededOverdueIds: []
      });
    }
  }

  return {
    overdue: overdueEntries,
    today: todayEntries,
    hiddenDuplicateDailyCount
  };
}

/**
 * Sanal tekrarlayan rutin önizlemesini tekil görev taslağına dönüştürür (AddTaskModal ön-dolumu için).
 * Kaynak şablon görev verilirse açıklama, sıfırlanmış alt adımlar ve aile paylaşımı bilgilerini de kalıtır.
 */
export function buildMaterializedRecurrenceDraft(
  vr: VirtualRecurrenceItem,
  templateTask?: Pick<TaskItem, 'description' | 'subtasks' | 'subtasks_json' | 'is_family_shared' | 'assigned_member_id' | 'focus_planned_minutes'> | null
): Partial<TaskItem> {
  const base: Partial<TaskItem> = {
    title: vr.title,
    pillar: vr.pillar,
    priority: vr.priority,
    due_date: vr.due_date,
    due_time: vr.due_time || null,
    is_mit: vr.is_mit,
    recurrence: 'none'
  };
  if (!templateTask) return base;
  const sourceSubtasks = templateTask.subtasks && templateTask.subtasks.length > 0
    ? templateTask.subtasks
    : parseSubtasks(templateTask.subtasks_json);
  return {
    ...base,
    ...(templateTask.description ? { description: templateTask.description } : {}),
    ...(templateTask.focus_planned_minutes != null ? { focus_planned_minutes: templateTask.focus_planned_minutes } : {}),
    ...(sourceSubtasks.length > 0
      ? { subtasks: sourceSubtasks.map(s => ({ ...s, is_completed: false })) }
      : {}),
    is_family_shared: templateTask.is_family_shared,
    assigned_member_id: templateTask.assigned_member_id ?? null
  };
}

/**
 * Aktif kapsam filtreleri altındaki tüm görev sekmelerinin sayaçlarını tek kaynaktan hesaplar.
 */
/**
 * Tamamlananlar sekmesinde aynı rutinin eski gün kopyalarının listeyi şişirmesini önler:
 * Tek seferlik görevleri olduğu gibi korur, tekrarlayan rutinlerde yalnızca en son tamamlanan
 * kaydı döndürür ve toplam tamamlanma sayısını `completedRepeatCount` olarak ekler.
 */
export function dedupeCompletedRecurringTasks(
  completedTasks: TaskItem[]
): Array<TaskItem & { completedRepeatCount?: number }> {
  const recKey = (t: TaskItem) =>
    `${(t.title || '').trim().toLocaleLowerCase('tr-TR')}|${t.recurrence}`;
  const sortStamp = (t: TaskItem) =>
    String(t.completed_at || t.updated_at || t.due_date || '');

  const recGroups = new Map<string, { latest: TaskItem; count: number }>();
  for (const t of completedTasks) {
    if (!t.recurrence || t.recurrence === 'none') continue;
    const key = recKey(t);
    const existing = recGroups.get(key);
    if (!existing) {
      recGroups.set(key, { latest: t, count: 1 });
    } else {
      existing.count += 1;
      if (sortStamp(t) > sortStamp(existing.latest)) {
        existing.latest = t;
      }
    }
  }

  const emitted = new Set<string>();
  const result: Array<TaskItem & { completedRepeatCount?: number }> = [];
  for (const t of completedTasks) {
    if (!t.recurrence || t.recurrence === 'none') {
      result.push(t);
      continue;
    }
    const key = recKey(t);
    if (emitted.has(key)) continue;
    emitted.add(key);
    const grp = recGroups.get(key)!;
    result.push({ ...grp.latest, completedRepeatCount: grp.count });
  }
  return result;
}

export function computeTaskTabCounts(
  scopedTasks: TaskItem[],
  scopedCrossModuleActions: CrossModuleAction[],
  todayStr: string
): {
  today: number;
  upcoming: number;
  backlog: number;
  recurring: number;
  bridge: number;
  completed: number;
} {
  return {
    today: filterTasksByView(scopedTasks, 'today', todayStr).length,
    upcoming: filterTasksByView(scopedTasks, 'upcoming', todayStr).length,
    backlog: filterTasksByView(scopedTasks, 'backlog', todayStr).length,
    recurring: filterTasksByView(scopedTasks, 'recurring', todayStr).length,
    bridge: scopedCrossModuleActions.length,
    completed: dedupeCompletedRecurringTasks(filterTasksByView(scopedTasks, 'completed', todayStr)).length
  };
}

function compareOptionalAsc(aVal?: string | null, bVal?: string | null): number {
  const a = aVal?.trim() || '';
  const b = bVal?.trim() || '';
  if (a && b && a !== b) return a.localeCompare(b);
  if (a && !b) return -1;
  if (!a && b) return 1;
  return 0;
}

/**
 * Görev listesini kronolojik tarih ve saat önceliğine göre deterministik sıralar:
 * - Tamamlanmamışlar üstte (`in_progress` odaktaki görev en üstte), tamamlananlar (en yeni tamamlanan üstte) altta
 * - Tüm görünümlerde: vade tarihi (artan) > saat (artan) > MIT odak > öncelik > oluşturulma zamanı
 * - Tarihsiz/saatsiz görevler tarihli/saatli görevlerden sonra gelir
 */
export function sortTasksForDisplay(tasks: TaskItem[], view?: string): TaskItem[] {
  void view;
  return [...tasks].sort((a, b) => {
    const aDone = a.status === 'completed' ? 1 : 0;
    const bDone = b.status === 'completed' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;

    if (aDone === 1) {
      const aStamp = a.completed_at || a.updated_at || a.created_at || '';
      const bStamp = b.completed_at || b.updated_at || b.created_at || '';
      if (aStamp !== bStamp) return bStamp.localeCompare(aStamp);
    } else {
      const aActive = a.status === 'in_progress' ? 1 : 0;
      const bActive = b.status === 'in_progress' ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
    }

    const dateCmp = compareOptionalAsc(a.due_date, b.due_date);
    if (dateCmp !== 0) return dateCmp;

    const timeCmp = compareOptionalAsc(a.due_time, b.due_time);
    if (timeCmp !== 0) return timeCmp;

    const mitDiff = Number(b.is_mit ?? 0) - Number(a.is_mit ?? 0);
    if (mitDiff !== 0) return mitDiff;

    const prioDiff = (PRIORITY_SORT_WEIGHT[a.priority] ?? 99) - (PRIORITY_SORT_WEIGHT[b.priority] ?? 99);
    if (prioDiff !== 0) return prioDiff;

    return (b.created_at || '').localeCompare(a.created_at || '');
  });
}

/**
 * Görev kartlarındaki vade tarihi & saat rozet metnini üretir (gecikmiş ve gelecek saatler dahil).
 */
export function formatTaskScheduleLabel(
  task: Pick<TaskItem, 'status' | 'due_date' | 'due_time'>,
  todayStr: string
): string | null {
  const timeSuffix = task.due_time?.trim() ? ` • ${task.due_time.trim()}` : '';
  if (task.due_date) {
    const isOverdue = task.due_date < todayStr && task.status !== 'completed';
    if (isOverdue) {
      return `🚨 ${task.due_date}${timeSuffix} (Gecikti)`;
    }
    if (task.due_date === todayStr) {
      return `Bugün${timeSuffix}`;
    }
    return `${task.due_date}${timeSuffix}`;
  }
  return task.due_time?.trim() || null;
}

/**
 * Ana sayfa bağlamsal akışındaki (TimeContextualFeed) MIT görevlerinin durum/alt başlık bilgisini üretir.
 */
export function describeMitFeedItem(
  task: Pick<TaskItem, 'status' | 'priority' | 'due_date' | 'due_time'> & {
    pillar?: TaskPillar | string | null;
    subtasks_progress?: { total: number; completed: number; percent: number } | null;
  },
  todayStr: string
): {
  isOverdue: boolean;
  level: 'critical' | 'warning';
  badge: string;
  subtitle: string;
} {
  const timeStr = task.due_time?.trim() || '';
  const timeSuffix = timeStr ? ` • ${timeStr}` : '';
  const pillarCfg = task.pillar ? PILLAR_CONFIGS[task.pillar as TaskPillar] : undefined;
  const extraParts: string[] = [];
  if (pillarCfg) {
    extraParts.push(`${pillarCfg.icon} ${pillarCfg.label}`);
  }
  if (task.subtasks_progress && task.subtasks_progress.total > 0) {
    extraParts.push(`${task.subtasks_progress.completed}/${task.subtasks_progress.total} Adım`);
  }
  const extraSuffix = extraParts.length > 0 ? ` • ${extraParts.join(' • ')}` : '';

  if (task.due_date && task.due_date < todayStr && task.status !== 'completed') {
    return {
      isOverdue: true,
      level: 'critical',
      badge: task.status === 'in_progress' ? 'ODAKTA' : 'GECİKTİ',
      subtitle: `🚨 Gecikmiş (${task.due_date})${timeSuffix}${extraSuffix}`
    };
  }
  if (task.due_date && task.due_date > todayStr) {
    return {
      isOverdue: false,
      level: task.priority === 'critical' ? 'critical' : 'warning',
      badge: task.status === 'in_progress' ? 'ODAKTA' : 'ODAK',
      subtitle: `📅 ${task.due_date}${timeSuffix}${extraSuffix}`
    };
  }
  const baseTodayText = task.status === 'in_progress'
    ? `⏱️ Odak seansı aktif${timeStr ? ` (${timeStr})` : ''}`
    : timeStr
      ? `Saat: ${timeStr}`
      : 'Bugün tamamlanması hedeflendi';
  return {
    isOverdue: false,
    level: task.priority === 'critical' ? 'critical' : 'warning',
    badge: task.status === 'in_progress' ? 'ODAKTA' : 'ODAK',
    subtitle: `${baseTodayText}${extraSuffix}`
  };
}

