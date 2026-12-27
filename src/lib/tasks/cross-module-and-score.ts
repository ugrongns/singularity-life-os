import { getTodayTurkeyDate, toTurkeyDay, shiftTurkeyDate, diffTurkeyCalendarDays } from "@/lib/date-utils";
import {
  type CrossModuleAction,
  type TaskCalendarDay,
  type TaskItem,
  type VirtualRecurrenceItem
} from "@/lib/tasks/types";
import { summarizeTodayMit } from "@/lib/tasks/filters-and-mit";

export interface CrossModuleFollowUp {
  sourceModule: 'finance' | 'vehicle' | 'home' | 'vault';
  label: string;
  href: string;
  description: string;
}

/**
 * Sistem Köprüsü üzerinden gelmiş bir görev tamamlandığında kaynak modülde onaylı geri-yazım
 * yapmak için bağlamsal derin bağlantı bilgisini döndürür (sessiz mali/bakım mutasyonu yapmaz).
 */
export function resolveCrossModuleFollowUp(
  task: Pick<TaskItem, 'source_module' | 'source_ref_id' | 'title'>
): CrossModuleFollowUp | null {
  const mod = task.source_module?.trim();
  const ref = task.source_ref_id?.trim() || '';
  if (mod === 'finance') {
    const isCard = ref.startsWith('card-');
    return {
      sourceModule: 'finance',
      label: isCard ? '💳 Kart Ödemesini İşle' : '💸 Fatura Ödemesini İşle',
      href: '/budget',
      description: isCard
        ? 'Kredi kartı ödemesini onaylayıp hesap bakiyesinden düşmek için Finans modülüne geçin.'
        : 'Ödenen faturayı bütçe işlemlerinize kaydetmek için Finans modülüne geçin.'
    };
  }
  if (mod === 'vehicle') {
    return {
      sourceModule: 'vehicle',
      label: '🚗 Araç Kaydını Güncelle',
      href: '/vehicles',
      description: 'Yeni geçerlilik tarihini ve bakım/sigorta tutarını işlemek için Araçlar modülüne geçin.'
    };
  }
  if (mod === 'home') {
    return {
      sourceModule: 'home',
      label: '🏠 Ev Bakımını İşle',
      href: '/vehicles',
      description: 'Ev bakım tarihini ve tutarını onaylamak için Ev & Araç Operasyonlarına geçin.'
    };
  }
  if (mod === 'vault') {
    return {
      sourceModule: 'vault',
      label: '🔒 Evrak Tarihini Yenile',
      href: '/vault',
      description: 'Dijital Kasa üzerinde evrakın yeni bitiş tarihini güncellemek için Kasaya geçin.'
    };
  }
  return null;
}

/**
 * Mevcut 25 puanlık yaşam ekseni skorunu 5x20 Bütünsel Yaşam Skoru ölçeğine dönüştürür.
 */
export function scalePillarTo20(rawOutOf25: number): number {
  if (!Number.isFinite(rawOutOf25)) return 0;
  return Math.min(20, Math.max(0, Math.round((rawOutOf25 / 25) * 20)));
}

/**
 * Görev tamamlama, MIT odak disiplini ve Pomodoro süresinden 0-20 arası 5. Yaşam Ekseni skorunu hesaplar.
 */
export function calculateTasksFocusScoreBreakdown(
  tasksList: Array<{
    status?: string | null;
    is_mit?: number | null;
    due_date?: string | null;
    completed_at?: string | null;
    recurrence?: string | null;
    focus_logged_minutes?: number | null;
  }>,
  todayStr: string,
  last7DaysStr: string
): {
  score: number;
  max: 20;
  completedLast7Days: number;
  completedToday: number;
  todayMitCompleted: number;
  todayMitTotal: number;
  focusMinutesLogged: number;
} {
  let completedLast7Days = 0;
  let completedToday = 0;
  let completedRecurringRecent = 0;
  let focusMinutesLogged = 0;
  let hasActiveTasks = false;

  for (const t of tasksList) {
    focusMinutesLogged += Math.max(0, Number(t.focus_logged_minutes || 0));
    if (t.status === 'completed') {
      const doneDay = toTurkeyDay(t.completed_at) || t.due_date || null;
      if (doneDay === todayStr) completedToday += 1;
      if (doneDay && doneDay >= last7DaysStr && doneDay <= todayStr) {
        completedLast7Days += 1;
        if (t.recurrence && t.recurrence !== 'none') {
          completedRecurringRecent += 1;
        }
      }
    } else {
      hasActiveTasks = true;
    }
  }

  const mitSummary = summarizeTodayMit(tasksList, todayStr);
  const todayMitTotal = mitSummary.todayMitTasks.length;
  const todayMitCompleted = mitSummary.completedMitCount;

  let score = 0;
  // 1. Haftalık tamamlama veya aktif planlama disiplini (0..5)
  if (completedLast7Days > 0) score += 5;
  else if (hasActiveTasks) score += 2;

  // 2. Bugünkü tamamlama ritmi (0..5)
  if (completedToday >= 2) score += 5;
  else if (completedToday === 1) score += 3;

  // 3. Günün 3 Odağı (MIT) tamamlama oranı (0..6)
  if (todayMitTotal > 0) {
    score += Math.round((todayMitCompleted / todayMitTotal) * 6);
  } else if (completedToday > 0) {
    score += 2;
  }

  // 4. Pomodoro odak süresi & rutin istikrarı (0..4)
  if (focusMinutesLogged >= 25) score += 3;
  else if (focusMinutesLogged > 0) score += 2;
  if (completedRecurringRecent > 0) score += 1;

  return {
    score: Math.min(20, score),
    max: 20,
    completedLast7Days,
    completedToday,
    todayMitCompleted,
    todayMitTotal,
    focusMinutesLogged
  };
}

/**
 * Diğer modüllerden (Finans, Araç, Ev, Dijital Kasa) gelen yaklaşan ve geciken
 * bildirimleri otomatik olarak Görev Köprüsü aksiyonlarına çevirir.
 */
export function generateCrossModuleActionItems(options: {
  bills?: Array<{ id: string; name: string; amount: number; due_day: number; due_date?: string; days_left?: number }>;
  creditCards?: Array<{ id: string; name: string; balance: number; closed_statement_debt?: number; overdue_amount?: number; days_until_due?: number; next_due_date?: string; is_overdue?: boolean; days_overdue?: number; is_family_shared?: number | null }>;
  vehicles?: Array<{ id: string; type: string; due_date: string; days_left?: number; plate?: string; is_family_shared?: number | null }>;
  homeMaintenance?: Array<{ id: string; title: string; next_due_date: string; days_left?: number; status?: string }>;
  vaultItems?: Array<{ id: string; title: string; expiry_date?: string; days_left?: number; type?: string; is_family_shared?: number | null }>;
  existingTasks?: Array<{
    source_module?: string | null;
    source_ref_id?: string | null;
    status?: string | null;
    due_date?: string | null;
  }>;
  todayStr?: string;
}): CrossModuleAction[] {
  const actions: CrossModuleAction[] = [];
  const activeSourceKeys = new Set<string>();
  const completedWithoutDateKeys = new Set<string>();
  const completedCycleDates = new Map<string, Set<string>>();

  for (const t of options.existingTasks || []) {
    if (!t.source_module || !t.source_ref_id) continue;
    const key = `${t.source_module}:${t.source_ref_id}`;
    if (t.status !== 'completed') {
      activeSourceKeys.add(key);
    } else if (!t.due_date) {
      completedWithoutDateKeys.add(key);
    } else {
      const dates = completedCycleDates.get(key) || new Set<string>();
      dates.add(t.due_date);
      completedCycleDates.set(key, dates);
    }
  }

  const isAlreadyHandled = (key: string, candidateDueDate: string) => {
    if (activeSourceKeys.has(key) || completedWithoutDateKeys.has(key)) return true;
    return Boolean(completedCycleDates.get(key)?.has(candidateDueDate));
  };

  const todayStr = options.todayStr || getTodayTurkeyDate();

  // 1. Faturalar & Abonelikler (Kalan gün <= 5 veya gecikmiş)
  for (const b of options.bills || []) {
    const key = `finance:${b.id}`;
    const candidateDueDate = b.due_date || todayStr;
    if (isAlreadyHandled(key, candidateDueDate)) continue;

    const daysLeft = b.days_left ?? 0;
    if (daysLeft <= 5) {
      actions.push({
        id: `cm-bill-${b.id}`,
        title: `${b.name} Faturasını Öde`,
        subtitle: `${Number(b.amount || 0).toLocaleString('tr-TR')} ₺ ${daysLeft <= 0 ? '(🚨 Gecikmede / Bugün)' : `(⏳ Son ${daysLeft} gün)`}`,
        pillar: 'finance',
        priority: daysLeft <= 2 ? 'critical' : 'high',
        due_date: candidateDueDate,
        source_module: 'finance',
        source_ref_id: b.id,
        action_url: '/budget',
        is_family_shared: 1
      });
    }
  }

  // 2. Kredi Kartı Ekstreleri (Gecikmiş veya kesilmiş ekstre borcu <= 5 gün içinde)
  for (const c of options.creditCards || []) {
    const key = `finance:card-${c.id}`;
    const candidateDueDate = c.next_due_date || todayStr;
    if (isAlreadyHandled(key, candidateDueDate)) continue;

    const isOverdue = Boolean(c.is_overdue);
    const daysUntilDue = c.days_until_due ?? 0;
    const statementAmount = isOverdue
      ? (typeof c.overdue_amount === 'number' && c.overdue_amount > 0 ? c.overdue_amount : c.balance)
      : (typeof c.closed_statement_debt === 'number' ? c.closed_statement_debt : c.balance);

    if (isOverdue || (statementAmount > 0 && daysUntilDue <= 5)) {
      actions.push({
        id: `cm-card-${c.id}`,
        title: `${c.name} Kredi Kartı Ekstresini Öde`,
        subtitle: `${Number(statementAmount || 0).toLocaleString('tr-TR')} ₺ ${isOverdue ? `(🚨 ${c.days_overdue || 1} gündür gecikmede)` : `(⏳ Son ${daysUntilDue} gün)`}`,
        pillar: 'finance',
        priority: 'critical',
        due_date: candidateDueDate,
        source_module: 'finance',
        source_ref_id: `card-${c.id}`,
        action_url: '/budget',
        is_family_shared: c.is_family_shared === 1 ? 1 : 0
      });
    }
  }

  // 3. Araç Yasal Hatırlatıcılar (Muayene / Sigorta / Kasko <= 14 gün)
  for (const v of options.vehicles || []) {
    const key = `vehicle:${v.id}`;
    const candidateDueDate = v.due_date || todayStr;
    if (isAlreadyHandled(key, candidateDueDate)) continue;

    const daysLeft = v.days_left ?? 0;
    if (daysLeft <= 14) {
      const typeLabel = v.type === 'muayene' ? 'TÜVTÜRK Muayenesi Yaptır' : v.type === 'kasko' ? 'Kasko Yenilemesi Yap' : 'Trafik Sigortası Yenile';
      actions.push({
        id: `cm-vehicle-${v.id}`,
        title: `${typeLabel} ${v.plate ? `(${v.plate})` : ''}`,
        subtitle: daysLeft <= 0 ? '🚨 Vadesi doldu!' : `⏳ Son ${daysLeft} gün kaldı`,
        pillar: 'vehicle_home',
        priority: daysLeft <= 3 ? 'critical' : 'high',
        due_date: candidateDueDate,
        source_module: 'vehicle',
        source_ref_id: v.id,
        action_url: '/vehicles',
        is_family_shared: v.is_family_shared === 0 ? 0 : 1
      });
    }
  }

  // 4. Ev Bakım Uyarıları (Durum warning veya <= 14 gün)
  for (const h of options.homeMaintenance || []) {
    const key = `home:${h.id}`;
    const candidateDueDate = h.next_due_date || todayStr;
    if (isAlreadyHandled(key, candidateDueDate)) continue;

    const daysLeft = h.days_left ?? 0;
    if (h.status === 'warning' || daysLeft <= 14) {
      actions.push({
        id: `cm-home-${h.id}`,
        title: `${h.title} Bakımını Tamamla`,
        subtitle: daysLeft <= 0 ? '🚨 Vadesi geçti!' : `⏳ Son ${daysLeft} gün`,
        pillar: 'vehicle_home',
        priority: daysLeft <= 3 ? 'critical' : 'medium',
        due_date: candidateDueDate,
        source_module: 'home',
        source_ref_id: h.id,
        action_url: '/vehicles',
        is_family_shared: 1
      });
    }
  }

  // 5. Dijital Kasa Evrak Bitişleri (<= 14 gün)
  for (const doc of options.vaultItems || []) {
    const key = `vault:${doc.id}`;
    if (!doc.expiry_date || isAlreadyHandled(key, doc.expiry_date)) continue;

    const daysLeft = doc.days_left ?? 0;
    if (daysLeft <= 14) {
      actions.push({
        id: `cm-vault-${doc.id}`,
        title: `${doc.title} Evrakını Yenile`,
        subtitle: daysLeft <= 0 ? '🚨 Süresi doldu!' : `⏳ Son ${daysLeft} gün kaldı`,
        pillar: 'general',
        priority: daysLeft <= 3 ? 'critical' : 'medium',
        due_date: doc.expiry_date,
        source_module: 'vault',
        source_ref_id: doc.id,
        action_url: '/vault',
        is_family_shared: doc.is_family_shared === 1 ? 1 : 0
      });
    }
  }

  return actions;
}


/**
 * Görevin takvimde yerleşeceği YYYY-MM-DD gününü döndürür.
 * Vade tarihi varsa onu, tarihsiz ama tamamlanmışsa Türkiye saatine göre tamamlanma gününü baz alır.
 */
export function getTaskCalendarDay(task: Pick<TaskItem, 'due_date' | 'status' | 'completed_at'>): string | null {
  if (task.due_date && /^\d{4}-\d{2}-\d{2}$/.test(task.due_date)) {
    return task.due_date;
  }
  if (task.status === 'completed') {
    return toTurkeyDay(task.completed_at);
  }
  return null;
}

/**
 * Seçili günün görevlerini filtreler ve saat sırasına (tamamlananlar en altta) dizer.
 */
export function filterTasksByDate(tasks: TaskItem[], dateStr: string): TaskItem[] {
  return tasks
    .filter(t => getTaskCalendarDay(t) === dateStr)
    .sort((a, b) => {
      const aDone = a.status === 'completed' ? 1 : 0;
      const bDone = b.status === 'completed' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;

      const aTime = a.due_time?.trim() || '';
      const bTime = b.due_time?.trim() || '';
      if (aTime && bTime && aTime !== bTime) return aTime.localeCompare(bTime);
      if (aTime && !bTime) return -1;
      if (!aTime && bTime) return 1;

      return (b.is_mit ?? 0) - (a.is_mit ?? 0);
    });
}

function getDaysInUtcMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * Tamamlanmamış tekrarlayan görevlerden, görünen takvim penceresi için
 * gelecek sanal tekrar tarihlerini O(1) atlamayla üretir.
 */
export function projectVirtualRecurrences(
  tasks: TaskItem[],
  rangeStartStr: string,
  rangeEndStr: string,
  todayStr: string
): VirtualRecurrenceItem[] {
  if (!rangeStartStr || !rangeEndStr || rangeStartStr > rangeEndStr) return [];

  const existingKeys = new Set<string>();
  for (const t of tasks) {
    if (t.due_date && /^\d{4}-\d{2}-\d{2}$/.test(t.due_date)) {
      existingKeys.add(`${t.due_date}|${t.title.trim().toLocaleLowerCase('tr-TR')}`);
    }
  }

  const emittedKeys = new Set<string>();
  const results: VirtualRecurrenceItem[] = [];

  const pushIfNew = (task: TaskItem, dateStr: string) => {
    const dayTitleKey = `${dateStr}|${task.title.trim().toLocaleLowerCase('tr-TR')}`;
    const emittedKey = `${dayTitleKey}|${task.recurrence}`;
    if (existingKeys.has(dayTitleKey) || emittedKeys.has(emittedKey)) return;
    emittedKeys.add(emittedKey);
    results.push({
      id: `vrec-${task.id}-${dateStr}`,
      sourceTaskId: task.id,
      title: task.title,
      pillar: task.pillar,
      priority: task.priority,
      recurrence: task.recurrence,
      due_date: dateStr,
      due_time: task.due_time,
      is_mit: task.is_mit
    });
  };

  for (const task of tasks) {
    if (task.status === 'completed') continue;
    if (!task.recurrence || task.recurrence === 'none') continue;
    if (!task.due_date || !/^\d{4}-\d{2}-\d{2}$/.test(task.due_date)) continue;

    const afterAnchor = shiftTurkeyDate(task.due_date, 1);
    let minDateStr = afterAnchor > todayStr ? afterAnchor : todayStr;
    if (rangeStartStr > minDateStr) minDateStr = rangeStartStr;
    if (minDateStr > rangeEndStr) continue;

    if (task.recurrence === 'daily') {
      let cursor = minDateStr;
      while (cursor <= rangeEndStr) {
        pushIfNew(task, cursor);
        cursor = shiftTurkeyDate(cursor, 1);
      }
    } else if (task.recurrence === 'weekly') {
      const diff = diffTurkeyCalendarDays(minDateStr, task.due_date);
      if (diff === null) continue;
      const stepDays = Math.max(7, Math.ceil(diff / 7) * 7);
      let cursor = shiftTurkeyDate(task.due_date, stepDays);
      while (cursor <= rangeEndStr) {
        pushIfNew(task, cursor);
        cursor = shiftTurkeyDate(cursor, 7);
      }
    } else if (task.recurrence === 'monthly') {
      const anchorDay = Number(task.due_date.slice(8, 10));
      let curYear = Number(minDateStr.slice(0, 4));
      let curMonth = Number(minDateStr.slice(5, 7)) - 1;
      const endYear = Number(rangeEndStr.slice(0, 4));
      const endMonth = Number(rangeEndStr.slice(5, 7)) - 1;

      while (curYear < endYear || (curYear === endYear && curMonth <= endMonth)) {
        const clampedDay = Math.min(anchorDay, getDaysInUtcMonth(curYear, curMonth));
        const candidate = `${curYear}-${String(curMonth + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
        if (candidate >= minDateStr && candidate <= rangeEndStr) {
          pushIfNew(task, candidate);
        }
        curMonth += 1;
        if (curMonth > 11) {
          curMonth = 0;
          curYear += 1;
        }
      }
    }
  }

  return results;
}

/**
 * Verilen yıl ve ay (0-11) için Pazartesi başlangıçlı aylık takvim ızgarasını üretir.
 */
export function buildTaskCalendarMonth(
  year: number,
  monthIndex: number,
  tasks: TaskItem[],
  crossModuleActions: CrossModuleAction[],
  todayStr: string
): TaskCalendarDay[] {
  const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const firstDayStr = `${monthPrefix}-01`;
  const firstUtc = new Date(Date.UTC(year, monthIndex, 1, 12, 0, 0));
  const leadingOffset = (firstUtc.getUTCDay() + 6) % 7; // Pazartesi = 0, Pazar = 6
  const daysInMonth = getDaysInUtcMonth(year, monthIndex);
  const totalCells = Math.ceil((leadingOffset + daysInMonth) / 7) * 7;

  const gridStartStr = shiftTurkeyDate(firstDayStr, -leadingOffset);
  const gridEndStr = shiftTurkeyDate(firstDayStr, totalCells - leadingOffset - 1);

  const tasksByDay = new Map<string, TaskItem[]>();
  for (const t of tasks) {
    const dayKey = getTaskCalendarDay(t);
    if (!dayKey || dayKey < gridStartStr || dayKey > gridEndStr) continue;
    const list = tasksByDay.get(dayKey) || [];
    list.push(t);
    tasksByDay.set(dayKey, list);
  }

  const bridgeByDay = new Map<string, CrossModuleAction[]>();
  for (const action of crossModuleActions) {
    if (!action.due_date || action.due_date < gridStartStr || action.due_date > gridEndStr) continue;
    const list = bridgeByDay.get(action.due_date) || [];
    list.push(action);
    bridgeByDay.set(action.due_date, list);
  }

  const virtualByDay = new Map<string, VirtualRecurrenceItem[]>();
  for (const vr of projectVirtualRecurrences(tasks, gridStartStr, gridEndStr, todayStr)) {
    const list = virtualByDay.get(vr.due_date) || [];
    list.push(vr);
    virtualByDay.set(vr.due_date, list);
  }

  const grid: TaskCalendarDay[] = [];
  for (let i = 0; i < totalCells; i++) {
    const dateStr = shiftTurkeyDate(gridStartStr, i);
    const dayTasks = tasksByDay.get(dateStr) || [];
    let pendingCount = 0;
    let completedCount = 0;
    let mitCount = 0;

    for (const t of dayTasks) {
      if (t.status === 'completed') {
        completedCount += 1;
      } else {
        pendingCount += 1;
        if (t.is_mit === 1) mitCount += 1;
      }
    }

    grid.push({
      dateStr,
      dayNumber: Number(dateStr.slice(8, 10)),
      isCurrentMonth: dateStr.slice(0, 7) === monthPrefix,
      isToday: dateStr === todayStr,
      totalTasks: dayTasks.length,
      pendingCount,
      completedCount,
      mitCount,
      overdueCount: dateStr < todayStr ? pendingCount : 0,
      bridgeActions: bridgeByDay.get(dateStr) || [],
      virtualRecurrences: virtualByDay.get(dateStr) || []
    });
  }

  return grid;
}

