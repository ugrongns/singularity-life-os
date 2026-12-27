import { getTodayTurkeyDate } from "@/lib/date-utils";
import {
  type Subtask,
  type TaskItem,
  type TaskRecurrence,
  type TaskStatus
} from "@/lib/tasks/types";

/**
 * Subtasks JSON dizesini güvenle ayrıştırır
 */
export function parseSubtasks(jsonStr?: string | null): Subtask[] {
  if (!jsonStr || typeof jsonStr !== 'string') return [];
  try {
    const parsed = JSON.parse(jsonStr);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item, idx) => {
      const rawLinked = typeof item.linked_habit_id === 'string' ? item.linked_habit_id.trim() : '';
      return {
        id: String(item.id || `sub-${idx + 1}`),
        title: String(item.title || ''),
        is_completed: Boolean(item.is_completed),
        ...(rawLinked ? { linked_habit_id: rawLinked } : {})
      };
    }).filter(s => s.title.trim().length > 0);
  } catch {
    return [];
  }
}

/**
 * Alt görev tamamlama oranını hesaplar (total, completed, percent)
 */
export function calculateSubtaskProgress(subtasks: Subtask[] | string | null | undefined): {
  total: number;
  completed: number;
  percent: number;
} {
  const list = Array.isArray(subtasks) ? subtasks : parseSubtasks(subtasks);
  if (!list || list.length === 0) {
    return { total: 0, completed: 0, percent: 0 };
  }
  const total = list.length;
  const completed = list.filter(s => s.is_completed).length;
  const percent = Math.round((completed / total) * 100);
  return { total, completed, percent };
}

/**
 * Alt adım değişikliği sonrası ana görevin durum geçişini belirler.
 * - Tüm adımlar tamamlandıysa (ve en az 1 adım varsa) görev 'completed' olur.
 * - Görev tamamlanmışken herhangi bir adımın işareti kaldırılırsa görev 'pending' durumuna geri döner.
 * - Diğer durumlarda mevcut durum korunur (transition: 'none').
 */
export function resolveSubtaskDrivenStatus(
  subtasks: Subtask[],
  currentStatus: string | null | undefined
): { nextStatus: TaskStatus; transition: 'completed' | 'reopened' | 'none' } {
  const status = (currentStatus as TaskStatus) || 'pending';
  if (!Array.isArray(subtasks) || subtasks.length === 0) {
    return { nextStatus: status, transition: 'none' };
  }
  const allDone = subtasks.every(s => s.is_completed);
  if (allDone && status !== 'completed') {
    return { nextStatus: 'completed', transition: 'completed' };
  }
  if (!allDone && status === 'completed') {
    return { nextStatus: 'pending', transition: 'reopened' };
  }
  return { nextStatus: status, transition: 'none' };
}

/**
 * Tekrarlayan görevin bir sonraki vade tarihini hesaplar
 */
export function calculateNextRecurrenceDate(
  currentDueDate: string | null | undefined,
  recurrence: TaskRecurrence,
  referenceDate: Date = new Date()
): string | null {
  if (!recurrence || recurrence === 'none') return null;

  let baseDate: Date;
  if (currentDueDate && /^\d{4}-\d{2}-\d{2}$/.test(currentDueDate)) {
    const [y, m, d] = currentDueDate.split('-').map(Number);
    baseDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  } else {
    // Vercel UTC çalışır; tarihsiz rutin tamamlamada Türkiye takvim günü baz alınır
    const trDay = getTodayTurkeyDate(referenceDate);
    const [y, m, d] = trDay.split('-').map(Number);
    baseDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  }

  if (recurrence === 'daily') {
    baseDate.setUTCDate(baseDate.getUTCDate() + 1);
  } else if (recurrence === 'weekly') {
    baseDate.setUTCDate(baseDate.getUTCDate() + 7);
  } else if (recurrence === 'monthly') {
    const curDay = baseDate.getUTCDate();
    const curMonth = baseDate.getUTCMonth();
    const curYear = baseDate.getUTCFullYear();

    const targetMonth = (curMonth + 1) % 12;
    const targetYear = curMonth === 11 ? curYear + 1 : curYear;
    const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
    const clampedDay = Math.min(curDay, daysInTargetMonth);

    baseDate = new Date(Date.UTC(targetYear, targetMonth, clampedDay, 12, 0, 0));
  }

  return baseDate.toISOString().slice(0, 10);
}

/**
 * Süreli rutinlerde bir sonraki tekrarın üretilip üretilmeyeceğini kontrol eder.
 */
export function canSpawnNextRecurrence(params: {
  nextDueDate: string | null;
  recurrenceEndDate?: string | null;
  recurrenceLimit?: number | null;
  currentCount?: number | null;
}): { allowed: boolean; nextCount: number; reason?: 'limit_reached' | 'end_date_passed' } {
  const currentCount = Math.max(1, Number(params.currentCount ?? 1));
  if (!params.nextDueDate) {
    return { allowed: false, nextCount: currentCount };
  }
  if (params.recurrenceLimit != null && params.recurrenceLimit > 0 && currentCount >= params.recurrenceLimit) {
    return { allowed: false, nextCount: currentCount, reason: 'limit_reached' };
  }
  if (params.recurrenceEndDate && /^\d{4}-\d{2}-\d{2}$/.test(params.recurrenceEndDate)) {
    if (params.nextDueDate > params.recurrenceEndDate) {
      return { allowed: false, nextCount: currentCount, reason: 'end_date_passed' };
    }
  }
  return { allowed: true, nextCount: currentCount + 1 };
}


/**
 * Opsiyonel tahmini görev süresini doğrular (5..480 dk arası tam sayı veya null).
 */
export function parseOptionalPlannedMinutes(raw?: unknown): { valid: boolean; minutes: number | null } {
  if (raw === null || raw === undefined || raw === '') {
    return { valid: true, minutes: null };
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 5 || num > 480) {
    return { valid: false, minutes: null };
  }
  return { valid: true, minutes: num };
}

/**
 * Planlanan tahmini görev süresini kısa Türkçe etikete çevirir ('45 dk', '1 sa', '1s 30dk').
 */
export function formatPlannedDurationLabel(minutes?: number | null): string | null {
  if (minutes === null || minutes === undefined) return null;
  const mins = Number(minutes);
  if (!Number.isFinite(mins) || mins <= 0) return null;
  const rounded = Math.round(mins);
  if (rounded >= 60) {
    const h = Math.floor(rounded / 60);
    const rem = rounded % 60;
    return rem > 0 ? `${h}s ${rem}dk` : `${h} sa`;
  }
  return `${rounded} dk`;
}

/**
 * Odak (Pomodoro) süresini dakika olarak normalize eder (1..480 arası, varsayılan 25 dk).
 */
export function normalizeFocusDurationMinutes(raw?: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 25;
  return Math.min(480, Math.max(1, Math.round(num)));
}

/**
 * Başlangıç zaman damgasından itibaren geçen odak süresini dakikaya yuvarlar (planlanan süreyle üstten sınırlı).
 * 30 saniyeden kısa yanlışlıkla başlat-durdur işlemleri 0 dk sayılır.
 */
export function computeFocusElapsedMinutes(
  startedAt?: string | null,
  plannedMinutes?: number | null,
  nowDate: Date = new Date()
): number {
  if (!startedAt) return 0;
  const startMs = new Date(startedAt).getTime();
  if (!Number.isFinite(startMs)) return 0;
  const elapsedSeconds = Math.max(0, Math.floor((nowDate.getTime() - startMs) / 1000));
  if (elapsedSeconds < 30) return 0;
  const maxCap = normalizeFocusDurationMinutes(plannedMinutes);
  return Math.min(maxCap, Math.max(1, Math.round(elapsedSeconds / 60)));
}

/**
 * Aktif `in_progress` görev için canlı Pomodoro geri sayım durumunu hesaplar.
 */
export function computeFocusCountdown(
  task: Pick<TaskItem, 'status' | 'focus_started_at' | 'focus_planned_minutes'>,
  nowMs: number = Date.now()
): {
  isRunning: boolean;
  plannedMinutes: number;
  plannedSeconds: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  progressPercent: number;
  isFinished: boolean;
  formattedRemaining: string;
} {
  const plannedMinutes = normalizeFocusDurationMinutes(task.focus_planned_minutes);
  const plannedSeconds = plannedMinutes * 60;
  const startMs = task.focus_started_at ? new Date(task.focus_started_at).getTime() : NaN;
  const isRunning = task.status === 'in_progress' && Number.isFinite(startMs);

  if (!isRunning) {
    const mins = String(plannedMinutes).padStart(2, '0');
    return {
      isRunning: false,
      plannedMinutes,
      plannedSeconds,
      elapsedSeconds: 0,
      remainingSeconds: plannedSeconds,
      progressPercent: 0,
      isFinished: false,
      formattedRemaining: `${mins}:00`
    };
  }

  const elapsedSeconds = Math.max(0, Math.min(plannedSeconds, Math.floor((nowMs - startMs) / 1000)));
  const remainingSeconds = Math.max(0, plannedSeconds - elapsedSeconds);
  const mm = String(Math.floor(remainingSeconds / 60)).padStart(2, '0');
  const ss = String(remainingSeconds % 60).padStart(2, '0');

  return {
    isRunning: true,
    plannedMinutes,
    plannedSeconds,
    elapsedSeconds,
    remainingSeconds,
    progressPercent: Math.min(100, Math.round((elapsedSeconds / Math.max(1, plannedSeconds)) * 100)),
    isFinished: remainingSeconds === 0,
    formattedRemaining: `${mm}:${ss}`
  };
}

/**
 * Görev üzerinde biriken toplam odak dakikasını kart rozeti için biçimlendirir.
 */
export function formatFocusDurationSummary(loggedMinutes?: number | null): string | null {
  const mins = Number(loggedMinutes || 0);
  if (!Number.isFinite(mins) || mins <= 0) return null;
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${h}s ${rem}dk odak` : `${h} saat odak`;
  }
  return `${Math.round(mins)} dk odak`;
}

