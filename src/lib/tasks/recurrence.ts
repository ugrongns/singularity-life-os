import { diffTurkeyCalendarDays, getTodayTurkeyDate, shiftTurkeyDate } from '@/lib/date-utils';
import type { TaskRecurrence, TaskRecurrenceRule } from '@/lib/tasks/types';

export const VALID_TASK_RECURRENCES: ReadonlySet<TaskRecurrence> = new Set<TaskRecurrence>([
  'none',
  'daily',
  'interval_days',
  'weekdays',
  'weekends',
  'weekly',
  'biweekly',
  'monthly',
  'quarterly',
  'yearly',
]);

export const ISO_WEEKDAY_LABELS: ReadonlyArray<{ iso: number; short: string; full: string }> = [
  { iso: 1, short: 'Pzt', full: 'Pazartesi' },
  { iso: 2, short: 'Sal', full: 'Salı' },
  { iso: 3, short: 'Çar', full: 'Çarşamba' },
  { iso: 4, short: 'Per', full: 'Perşembe' },
  { iso: 5, short: 'Cum', full: 'Cuma' },
  { iso: 6, short: 'Cmt', full: 'Cumartesi' },
  { iso: 7, short: 'Paz', full: 'Pazar' },
];

export const NTH_WEEK_LABELS: Readonly<Record<1 | 2 | 3 | 4 | -1, string>> = {
  1: '1.',
  2: '2.',
  3: '3.',
  4: '4.',
  [-1]: 'Son',
};

function isValidIsoDate(dateStr?: string | null): dateStr is string {
  return typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
}

function getDaysInUtcMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, Math.round(val)));
}

/**
 * YYYY-MM-DD tarihinin ISO haftanın günü değerini döner (1 = Pazartesi ... 7 = Pazar).
 */
export function getIsoWeekday(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const jsDay = dt.getUTCDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 7 : jsDay;
}

/**
 * Verilen yıl ve aydaki N. (veya son = -1) belirli haftanın gününü YYYY-MM-DD olarak döner.
 */
export function getNthWeekdayInMonth(
  year: number,
  monthIndex: number,
  nthWeek: 1 | 2 | 3 | 4 | -1,
  isoWeekday: number
): string {
  const safeWd = clampInt(isoWeekday, 1, 7);
  const daysInMonth = getDaysInUtcMonth(year, monthIndex);

  let targetDay: number;
  if (nthWeek === -1) {
    const lastDateStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;
    const lastWd = getIsoWeekday(lastDateStr);
    const delta = (lastWd - safeWd + 7) % 7;
    targetDay = daysInMonth - delta;
  } else {
    const firstDateStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}-01`;
    const firstWd = getIsoWeekday(firstDateStr);
    const firstMatch = 1 + ((safeWd - firstWd + 7) % 7);
    targetDay = firstMatch + (nthWeek - 1) * 7;
    if (targetDay > daysInMonth) {
      targetDay -= 7;
    }
  }

  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

export function normalizeDaysOfWeek(raw?: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<number>();
  for (const item of raw) {
    const n = Number(item);
    if (Number.isInteger(n) && n >= 1 && n <= 7) {
      valid.add(n);
    }
  }
  return Array.from(valid).sort((a, b) => a - b);
}

/**
 * JSON dizesi veya nesne olarak gelen tekrarlama kuralını güvenle ayrıştırır.
 */
export function parseRecurrenceRule(
  raw?: string | TaskRecurrenceRule | null
): TaskRecurrenceRule | null {
  if (!raw) return null;
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const rec = obj as Record<string, unknown>;
  const rule: TaskRecurrenceRule = {};

  if (rec.interval !== undefined && rec.interval !== null && rec.interval !== '') {
    const n = Number(rec.interval);
    if (Number.isInteger(n) && n >= 1 && n <= 365) {
      rule.interval = n;
    }
  }

  const days = normalizeDaysOfWeek(rec.days_of_week);
  if (days.length > 0) {
    rule.days_of_week = days;
  }

  if (
    rec.monthly_mode === 'day_of_month' ||
    rec.monthly_mode === 'last_day' ||
    rec.monthly_mode === 'nth_weekday'
  ) {
    rule.monthly_mode = rec.monthly_mode;
  }

  if (rec.day_of_month !== undefined && rec.day_of_month !== null && rec.day_of_month !== '') {
    const d = Number(rec.day_of_month);
    if (Number.isInteger(d) && d >= 1 && d <= 31) {
      rule.day_of_month = d;
    }
  }

  if (rec.nth_week !== undefined && rec.nth_week !== null && rec.nth_week !== '') {
    const nw = Number(rec.nth_week);
    if (nw === 1 || nw === 2 || nw === 3 || nw === 4 || nw === -1) {
      rule.nth_week = nw;
    }
  }

  if (rec.weekday !== undefined && rec.weekday !== null && rec.weekday !== '') {
    const wd = Number(rec.weekday);
    if (Number.isInteger(wd) && wd >= 1 && wd <= 7) {
      rule.weekday = wd;
    }
  }

  return Object.keys(rule).length > 0 ? rule : null;
}

/**
 * API'den gelen tekrarlama kuralını seçilen periyot tipine göre doğrular ve normalize JSON dizesine çevirir.
 */
export function validateAndSerializeRecurrenceRule(
  recurrence: TaskRecurrence,
  rawRule: unknown
): { error?: string; ruleJson: string | null } {
  if (
    recurrence === 'none' ||
    recurrence === 'daily' ||
    recurrence === 'weekdays' ||
    recurrence === 'weekends'
  ) {
    return { ruleJson: null };
  }

  let parsedRaw: Record<string, unknown> | null = null;
  if (rawRule !== undefined && rawRule !== null && rawRule !== '') {
    if (typeof rawRule === 'string') {
      try {
        const obj = JSON.parse(rawRule);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          parsedRaw = obj as Record<string, unknown>;
        } else {
          return { error: 'Geçersiz tekrarlama kuralı formatı.', ruleJson: null };
        }
      } catch {
        return { error: 'Geçersiz tekrarlama kuralı JSON formatı.', ruleJson: null };
      }
    } else if (typeof rawRule === 'object' && !Array.isArray(rawRule)) {
      parsedRaw = rawRule as Record<string, unknown>;
    } else {
      return { error: 'Geçersiz tekrarlama kuralı formatı.', ruleJson: null };
    }
  }

  if (recurrence === 'interval_days') {
    const interval = parsedRaw?.interval !== undefined ? Number(parsedRaw.interval) : 2;
    if (!Number.isInteger(interval) || interval < 2 || interval > 365) {
      return { error: 'Gün aralığı 2 ile 365 arasında tam sayı olmalıdır.', ruleJson: null };
    }
    return { ruleJson: JSON.stringify({ interval }) };
  }

  if (recurrence === 'weekly' || recurrence === 'biweekly') {
    const rule: TaskRecurrenceRule = {};
    if (recurrence === 'weekly' && parsedRaw?.interval !== undefined && parsedRaw.interval !== '') {
      const interval = Number(parsedRaw.interval);
      if (!Number.isInteger(interval) || interval < 1 || interval > 52) {
        return { error: 'Haftalık aralık 1 ile 52 arasında tam sayı olmalıdır.', ruleJson: null };
      }
      if (interval > 1) rule.interval = interval;
    }
    if (parsedRaw?.days_of_week !== undefined) {
      if (!Array.isArray(parsedRaw.days_of_week)) {
        return { error: 'Haftanın günleri geçerli bir liste olmalıdır.', ruleJson: null };
      }
      const days = normalizeDaysOfWeek(parsedRaw.days_of_week);
      if (parsedRaw.days_of_week.length > 0 && days.length === 0) {
        return { error: 'Haftanın günleri 1 (Pzt) ile 7 (Paz) arasında olmalıdır.', ruleJson: null };
      }
      if (days.length > 0) rule.days_of_week = days;
    }
    return { ruleJson: Object.keys(rule).length > 0 ? JSON.stringify(rule) : null };
  }

  if (recurrence === 'monthly' || recurrence === 'quarterly') {
    if (!parsedRaw) return { ruleJson: null };
    const rule: TaskRecurrenceRule = {};
    if (recurrence === 'monthly' && parsedRaw.interval !== undefined && parsedRaw.interval !== '') {
      const interval = Number(parsedRaw.interval);
      if (!Number.isInteger(interval) || interval < 1 || interval > 12) {
        return { error: 'Aylık aralık 1 ile 12 arasında tam sayı olmalıdır.', ruleJson: null };
      }
      if (interval > 1) rule.interval = interval;
    }
    const mode = parsedRaw.monthly_mode;
    if (mode !== undefined && mode !== '') {
      if (mode !== 'day_of_month' && mode !== 'last_day' && mode !== 'nth_weekday') {
        return { error: 'Geçersiz aylık tekrar modu.', ruleJson: null };
      }
      rule.monthly_mode = mode;
      if (mode === 'day_of_month' && parsedRaw.day_of_month !== undefined && parsedRaw.day_of_month !== '') {
        const dom = Number(parsedRaw.day_of_month);
        if (!Number.isInteger(dom) || dom < 1 || dom > 31) {
          return { error: 'Ayın günü 1 ile 31 arasında olmalıdır.', ruleJson: null };
        }
        rule.day_of_month = dom;
      } else if (mode === 'nth_weekday') {
        const nw = Number(parsedRaw.nth_week ?? 1);
        const wd = Number(parsedRaw.weekday ?? 1);
        if (nw !== 1 && nw !== 2 && nw !== 3 && nw !== 4 && nw !== -1) {
          return { error: 'Hafta sırası 1, 2, 3, 4 veya -1 (Son) olmalıdır.', ruleJson: null };
        }
        if (!Number.isInteger(wd) || wd < 1 || wd > 7) {
          return { error: 'Haftanın günü 1 ile 7 arasında olmalıdır.', ruleJson: null };
        }
        rule.nth_week = nw;
        rule.weekday = wd;
      }
    }
    return { ruleJson: Object.keys(rule).length > 0 ? JSON.stringify(rule) : null };
  }

  if (recurrence === 'yearly') {
    if (!parsedRaw || parsedRaw.interval === undefined || parsedRaw.interval === '') {
      return { ruleJson: null };
    }
    const interval = Number(parsedRaw.interval);
    if (!Number.isInteger(interval) || interval < 1 || interval > 10) {
      return { error: 'Yıllık aralık 1 ile 10 arasında tam sayı olmalıdır.', ruleJson: null };
    }
    return { ruleJson: interval > 1 ? JSON.stringify({ interval }) : null };
  }

  return { ruleJson: null };
}

/**
 * Tekrarlayan görevin bir sonraki vade tarihini hesaplar (Europe/Istanbul takvim günü bazlı).
 */
export function calculateNextRecurrenceDate(
  currentDueDate: string | null | undefined,
  recurrence: TaskRecurrence,
  referenceDateOrRule?: Date | string | TaskRecurrenceRule | null,
  maybeReferenceDate?: Date
): string | null {
  if (!recurrence || recurrence === 'none') return null;

  // Geriye dönük imza uyumluluğu:
  // calculateNextRecurrenceDate(dueDate, recurrence, referenceDate)
  // veya calculateNextRecurrenceDate(dueDate, recurrence, ruleJsonOrObj, referenceDate)
  let rule: TaskRecurrenceRule | null = null;
  let referenceDate: Date = new Date();
  if (referenceDateOrRule instanceof Date) {
    referenceDate = referenceDateOrRule;
  } else {
    rule = parseRecurrenceRule(referenceDateOrRule);
    if (maybeReferenceDate instanceof Date) {
      referenceDate = maybeReferenceDate;
    }
  }

  const baseStr = isValidIsoDate(currentDueDate)
    ? currentDueDate
    : getTodayTurkeyDate(referenceDate);

  if (recurrence === 'daily') {
    return shiftTurkeyDate(baseStr, 1);
  }

  if (recurrence === 'interval_days') {
    const step = clampInt(rule?.interval ?? 2, 2, 365);
    return shiftTurkeyDate(baseStr, step);
  }

  if (recurrence === 'weekdays') {
    const wd = getIsoWeekday(baseStr); // 1..7
    if (wd === 5) return shiftTurkeyDate(baseStr, 3); // Cuma -> Pzt
    if (wd === 6) return shiftTurkeyDate(baseStr, 2); // Cmt -> Pzt
    return shiftTurkeyDate(baseStr, 1);
  }

  if (recurrence === 'weekends') {
    const wd = getIsoWeekday(baseStr);
    if (wd === 6) return shiftTurkeyDate(baseStr, 1); // Cmt -> Paz
    if (wd === 7) return shiftTurkeyDate(baseStr, 6); // Paz -> Cmt
    return shiftTurkeyDate(baseStr, 6 - wd); // Pzt..Cum -> Cmt
  }

  if (recurrence === 'weekly' || recurrence === 'biweekly') {
    const weekInterval =
      recurrence === 'biweekly' ? 2 : clampInt(rule?.interval ?? 1, 1, 52);
    const days = normalizeDaysOfWeek(rule?.days_of_week);
    if (days.length === 0) {
      return shiftTurkeyDate(baseStr, 7 * weekInterval);
    }
    const curWd = getIsoWeekday(baseStr);
    const nextInSameWeek = days.find((d) => d > curWd);
    if (nextInSameWeek !== undefined) {
      return shiftTurkeyDate(baseStr, nextInSameWeek - curWd);
    }
    const mondayOfCurrentWeek = shiftTurkeyDate(baseStr, -(curWd - 1));
    const targetWeekMonday = shiftTurkeyDate(mondayOfCurrentWeek, 7 * weekInterval);
    return shiftTurkeyDate(targetWeekMonday, days[0] - 1);
  }

  if (recurrence === 'monthly' || recurrence === 'quarterly') {
    const monthStep =
      recurrence === 'quarterly' ? 3 : clampInt(rule?.interval ?? 1, 1, 12);
    const [curYear, curMonthOneBased, curDay] = baseStr.split('-').map(Number);
    const curMonth = curMonthOneBased - 1;
    const totalMonths = curYear * 12 + curMonth + monthStep;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonth = totalMonths % 12;
    const daysInTargetMonth = getDaysInUtcMonth(targetYear, targetMonth);

    const mode = rule?.monthly_mode || 'day_of_month';
    if (mode === 'last_day') {
      return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(daysInTargetMonth).padStart(2, '0')}`;
    }
    if (mode === 'nth_weekday') {
      const nth = rule?.nth_week ?? 1;
      const wd = rule?.weekday ?? getIsoWeekday(baseStr);
      return getNthWeekdayInMonth(targetYear, targetMonth, nth, wd);
    }
    const desiredDay = rule?.day_of_month ? clampInt(rule.day_of_month, 1, 31) : curDay;
    const clampedDay = Math.min(desiredDay, daysInTargetMonth);
    return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
  }

  if (recurrence === 'yearly') {
    const yearStep = clampInt(rule?.interval ?? 1, 1, 10);
    const [curYear, curMonthOneBased, curDay] = baseStr.split('-').map(Number);
    const targetYear = curYear + yearStep;
    const daysInTargetMonth = getDaysInUtcMonth(targetYear, curMonthOneBased - 1);
    const clampedDay = Math.min(curDay, daysInTargetMonth);
    return `${targetYear}-${String(curMonthOneBased).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
  }

  return null;
}

/**
 * Verilen tarih aralığında (`rangeStart..rangeEnd`) görevin tekrar kuralına uyan
 * gelecek tekrar tarihlerini (ve istenirse başlangıç gününü) üretir.
 * Aylık Görev Takvimi ve Periyodik Zaman Bloklama için tekil kaynaktır.
 */
export function expandRecurrenceDatesInRange(params: {
  anchorDate: string | null | undefined;
  recurrence: TaskRecurrence;
  recurrenceRule?: string | TaskRecurrenceRule | null;
  recurrenceEndDate?: string | null;
  recurrenceLimit?: number | null;
  currentCount?: number | null;
  rangeStart: string;
  rangeEnd: string;
  includeAnchor?: boolean;
  maxIterations?: number;
}): string[] {
  const {
    anchorDate,
    recurrence,
    recurrenceRule,
    recurrenceEndDate,
    recurrenceLimit,
    currentCount,
    rangeStart,
    rangeEnd,
    includeAnchor = false,
    maxIterations = 1500,
  } = params;

  if (!recurrence || recurrence === 'none') return [];
  if (!isValidIsoDate(anchorDate) || !isValidIsoDate(rangeStart) || !isValidIsoDate(rangeEnd)) {
    return [];
  }
  if (rangeStart > rangeEnd) return [];

  const effectiveEnd =
    isValidIsoDate(recurrenceEndDate) && recurrenceEndDate < rangeEnd
      ? recurrenceEndDate
      : rangeEnd;

  if (effectiveEnd < rangeStart) return [];

  const parsedRule = parseRecurrenceRule(recurrenceRule);
  // Aylık/3 aylık varsayılan gün modunda ay sonu sıkıştırmasından sonra (ör. 31 Oca -> 28 Şub -> 31 Mar)
  // orijinal başlangıç gününü korumak için anchor gününü etkin kurala sabitle
  const rule: TaskRecurrenceRule | null =
    (recurrence === 'monthly' || recurrence === 'quarterly') &&
    (!parsedRule?.monthly_mode || parsedRule.monthly_mode === 'day_of_month') &&
    !parsedRule?.day_of_month
      ? { ...(parsedRule ?? {}), monthly_mode: 'day_of_month', day_of_month: Number(anchorDate.slice(8, 10)) }
      : parsedRule;
  const results: string[] = [];
  let count = Math.max(1, Number(currentCount ?? 1));
  const limit = recurrenceLimit != null && recurrenceLimit > 0 ? recurrenceLimit : null;

  if (includeAnchor && anchorDate >= rangeStart && anchorDate <= effectiveEnd) {
    results.push(anchorDate);
  }

  let cursor = anchorDate;

  // Limit yoksa ve anchorDate rangeStart'tan çok eskiyse basit sabit aralıklarda hızlı atlama yap
  if (limit === null && cursor < rangeStart) {
    const gap = diffTurkeyCalendarDays(rangeStart, cursor);
    if (gap !== null && gap > 60) {
      if (recurrence === 'daily') {
        cursor = shiftTurkeyDate(rangeStart, -1);
      } else if (recurrence === 'interval_days') {
        const step = clampInt(rule?.interval ?? 2, 2, 365);
        const jumps = Math.floor((gap - 1) / step);
        if (jumps > 0) cursor = shiftTurkeyDate(cursor, jumps * step);
      } else if ((recurrence === 'weekly' || recurrence === 'biweekly') && !rule?.days_of_week?.length) {
        const step = recurrence === 'biweekly' ? 14 : 7 * clampInt(rule?.interval ?? 1, 1, 52);
        const jumps = Math.floor((gap - 1) / step);
        if (jumps > 0) cursor = shiftTurkeyDate(cursor, jumps * step);
      }
    }
  }

  let steps = 0;
  while (steps < maxIterations) {
    steps += 1;
    if (limit !== null && count >= limit) break;

    const nextDate = calculateNextRecurrenceDate(cursor, recurrence, rule);
    if (!nextDate || nextDate <= cursor || nextDate > effectiveEnd) break;

    count += 1;
    if (nextDate >= rangeStart) {
      results.push(nextDate);
    }
    cursor = nextDate;
  }

  return results;
}

/**
 * Tekrarlama periyodunu kullanıcıya gösterilecek kısa Türkçe etikete çevirir.
 */
export function formatRecurrenceLabel(
  recurrence?: TaskRecurrence | string | null,
  ruleOrJson?: string | TaskRecurrenceRule | null,
  options?: { short?: boolean }
): string {
  const short = Boolean(options?.short);
  if (!recurrence || recurrence === 'none') return 'Tek Seferlik';
  const rule = parseRecurrenceRule(ruleOrJson);

  switch (recurrence) {
    case 'daily':
      return short ? 'Günlük' : 'Günlük Rutin';
    case 'interval_days': {
      const interval = clampInt(rule?.interval ?? 2, 2, 365);
      return interval === 2 ? '2 Günde Bir' : `${interval} Günde Bir`;
    }
    case 'weekdays':
      return short ? 'Hafta İçi' : 'Hafta İçi (Pzt–Cum)';
    case 'weekends':
      return short ? 'Hafta Sonu' : 'Hafta Sonu (Cmt–Paz)';
    case 'weekly': {
      const interval = clampInt(rule?.interval ?? 1, 1, 52);
      const days = normalizeDaysOfWeek(rule?.days_of_week);
      const dayLabels = days
        .map((d) => ISO_WEEKDAY_LABELS.find((item) => item.iso === d)?.short)
        .filter(Boolean)
        .join(', ');
      if (days.length > 0) {
        return interval > 1 ? `${interval} Haftada Bir (${dayLabels})` : dayLabels;
      }
      if (interval > 1) return `${interval} Haftada Bir`;
      return short ? 'Haftalık' : 'Haftalık Rutin';
    }
    case 'biweekly': {
      const days = normalizeDaysOfWeek(rule?.days_of_week);
      const dayLabels = days
        .map((d) => ISO_WEEKDAY_LABELS.find((item) => item.iso === d)?.short)
        .filter(Boolean)
        .join(', ');
      return days.length > 0 ? `2 Haftada Bir (${dayLabels})` : '2 Haftada Bir';
    }
    case 'monthly': {
      const interval = clampInt(rule?.interval ?? 1, 1, 12);
      const prefix = interval > 1 ? `${interval} Ayda Bir` : short ? 'Aylık' : 'Aylık Rutin';
      if (rule?.monthly_mode === 'last_day') {
        return interval > 1 ? `${interval} Ayda Bir · Ay Sonu` : 'Her Ayın Son Günü';
      }
      if (rule?.monthly_mode === 'nth_weekday') {
        const nthLabel = NTH_WEEK_LABELS[rule.nth_week ?? 1] || '1.';
        const wdLabel =
          ISO_WEEKDAY_LABELS.find((item) => item.iso === (rule.weekday ?? 1))?.short || 'Pzt';
        return `${interval > 1 ? `${interval} Ayda Bir` : 'Her Ayın'} ${nthLabel} ${wdLabel}`;
      }
      if (rule?.day_of_month) {
        return `${interval > 1 ? `${interval} Ayda Bir` : 'Her Ayın'} ${rule.day_of_month}. Günü`;
      }
      return prefix;
    }
    case 'quarterly':
      return short ? '3 Ayda Bir' : '3 Ayda Bir (Çeyreklik)';
    case 'yearly': {
      const interval = clampInt(rule?.interval ?? 1, 1, 10);
      return interval > 1 ? `${interval} Yılda Bir` : short ? 'Yıllık' : 'Yıllık Rutin';
    }
    default:
      return short ? 'Periyodik' : 'Periyodik Rutin';
  }
}
