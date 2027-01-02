import { db } from '@/db';
import { tasks, familyMembers } from '@/db/schema';
import { eq, and, or } from 'drizzle-orm';
import {
  Subtask,
  TaskRecurrence,
  PILLAR_CONFIGS,
  PRIORITY_CONFIGS,
  VALID_TASK_RECURRENCES,
  parseSubtasks,
  calculateNextRecurrenceDate,
  canSpawnNextRecurrence,
  validateMitConstraint,
  parseOptionalPlannedMinutes,
  validateAndSerializeRecurrenceRule,
  resolveCrossModuleFollowUp,
  CrossModuleFollowUp
} from '@/lib/tasks-engine';
import { inheritTimeBlockForSpawnedTask } from '@/lib/task-timeblock-sync';
import { eventBus, EVENTS } from '@/lib/events';
import { getTodayTurkeyDate, shiftTurkeyDate, diffTurkeyCalendarDays } from '@/lib/date-utils';

export type TaskRow = typeof tasks.$inferSelect;

export const VALID_RECURRENCES: ReadonlySet<string> = VALID_TASK_RECURRENCES;

export function getVisibleTasksWhere(userId: string, familyId?: string | null) {
  return familyId
    ? or(
        eq(tasks.user_id, userId),
        and(eq(tasks.family_id, familyId), eq(tasks.is_family_shared, 1))
      )
    : eq(tasks.user_id, userId);
}

export async function notifyTaskCompleted(
  existing: TaskRow,
  nextLoggedMinutes: number,
  completedAt: string,
  userId: string,
  familyId?: string | null
): Promise<CrossModuleFollowUp | null> {
  await eventBus.emit(EVENTS.TASK_COMPLETED, {
    taskId: existing.id,
    title: existing.title,
    pillar: existing.pillar,
    isMit: Number(existing.is_mit) === 1,
    sourceModule: existing.source_module,
    sourceRefId: existing.source_ref_id,
    focusLoggedMinutes: nextLoggedMinutes,
    completedAt,
    userId,
    familyId
  });
  return resolveCrossModuleFollowUp(existing);
}

export async function validateAssignedMemberInFamily(memberId: string | null, familyId: string): Promise<boolean> {
  if (!memberId) return true;
  const found = (await db.select({ id: familyMembers.id }).from(familyMembers).where(
    and(
      eq(familyMembers.id, memberId),
      eq(familyMembers.family_id, familyId),
      eq(familyMembers.is_active, 1)
    )
  ).limit(1))[0];
  return Boolean(found);
}

export function normalizeSubtasksInput(raw: unknown): { error?: string; subtasks?: Subtask[] } {
  if (!Array.isArray(raw)) {
    return { error: 'Alt görev listesi geçerli bir dizi olmalıdır.' };
  }
  const normalized: Subtask[] = [];
  const usedIds = new Set<string>();
  for (let idx = 0; idx < raw.length; idx++) {
    const item = raw[idx];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { error: 'Alt görev öğeleri geçerli nesne formatında olmalıdır.' };
    }
    const record = item as Record<string, unknown>;
    if (typeof record.title !== 'string') {
      return { error: 'Alt görev öğelerinin başlık alanı metin olmalıdır.' };
    }
    const title = record.title.trim();
    if (!title) continue;
    const rawId = typeof record.id === 'string' ? record.id.trim() : '';
    const baseId = rawId || `sub-${idx + 1}`;
    let id = baseId;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${baseId}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);
    const rawLinkedHabitId = typeof record.linked_habit_id === 'string' ? record.linked_habit_id.trim() : '';
    normalized.push({
      id,
      title,
      is_completed: Boolean(record.is_completed),
      ...(rawLinkedHabitId ? { linked_habit_id: rawLinkedHabitId } : {})
    });
  }
  return { subtasks: normalized };
}

export interface TaskActionBody {
  task_id?: string;
  task_ids?: string[];
  title?: string;
  subtitle?: string;
  description?: string | null;
  priority?: string;
  pillar?: string;
  recurrence?: string;
  recurrence_rule?: unknown;
  recurrence_rule_json?: string | null;
  start_date?: string | null;
  due_date?: string | null;
  target_date?: string | null;
  recurrence_end_date?: string | null;
  recurrence_limit?: number | string | null;
  due_time?: string | null;
  focus_planned_minutes?: number | string | null;
  duration_minutes?: number | string | null;
  source_module?: string | null;
  source_ref_id?: string | null;
  is_family_shared?: number | boolean | null;
  is_mit?: number | boolean | null;
  reopen_if_completed?: boolean;
  complete_task?: boolean;
  [key: string]: unknown;
}

export function normalizeValidatedTaskFields(
  body: TaskActionBody,
  fallbackRecurrence?: TaskRecurrence
): {
  error?: string;
  priority?: string;
  pillar?: string;
  recurrence?: TaskRecurrence;
  recurrenceRuleJson?: string | null;
  startDate?: string | null;
  dueDate?: string | null;
  dueTime?: string | null;
  recurrenceEndDate?: string | null;
  recurrenceLimit?: number | null;
  focusPlannedMinutes?: number | null;
} {
  let priority: string | undefined;
  if (body.priority !== undefined) {
    const p = String(body.priority).trim();
    if (!(p in PRIORITY_CONFIGS)) {
      return { error: 'Geçersiz öncelik seviyesi.' };
    }
    priority = p;
  }

  let pillar: string | undefined;
  if (body.pillar !== undefined) {
    const pl = String(body.pillar).trim();
    if (!(pl in PILLAR_CONFIGS)) {
      return { error: 'Geçersiz yaşam sütunu.' };
    }
    pillar = pl;
  }

  let recurrence: TaskRecurrence | undefined;
  if (body.recurrence !== undefined) {
    const r = String(body.recurrence).trim();
    if (!VALID_RECURRENCES.has(r)) {
      return { error: 'Geçersiz tekrarlama sıklığı.' };
    }
    recurrence = r as TaskRecurrence;
  }

  let recurrenceRuleJson: string | null | undefined;
  if (body.recurrence_rule !== undefined || body.recurrence_rule_json !== undefined) {
    const rawRule =
      body.recurrence_rule !== undefined ? body.recurrence_rule : body.recurrence_rule_json;
    const effectiveRecForRule = recurrence || fallbackRecurrence || 'weekly';
    const serialized = validateAndSerializeRecurrenceRule(effectiveRecForRule, rawRule);
    if (serialized.error) {
      return { error: serialized.error };
    }
    recurrenceRuleJson = serialized.ruleJson;
  } else if (recurrence === 'interval_days') {
    recurrenceRuleJson = JSON.stringify({ interval: 2 });
  } else if (
    recurrence === 'none' ||
    recurrence === 'daily' ||
    recurrence === 'weekdays' ||
    recurrence === 'weekends'
  ) {
    recurrenceRuleJson = null;
  }

  let startDate: string | null | undefined;
  if (body.start_date !== undefined) {
    const sd = body.start_date ? String(body.start_date).trim() : '';
    if (sd && !/^\d{4}-\d{2}-\d{2}$/.test(sd)) {
      return { error: 'Geçersiz başlangıç tarihi formatı (YYYY-AA-GG bekleniyor).' };
    }
    startDate = sd || null;
  }

  let dueDate: string | null | undefined;
  if (body.due_date !== undefined) {
    const d = body.due_date ? String(body.due_date).trim() : '';
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) {
      return { error: 'Geçersiz tarih formatı (YYYY-AA-GG bekleniyor).' };
    }
    dueDate = d || null;
  }

  let recurrenceEndDate: string | null | undefined;
  if (body.recurrence_end_date !== undefined) {
    const red = body.recurrence_end_date ? String(body.recurrence_end_date).trim() : '';
    if (red && !/^\d{4}-\d{2}-\d{2}$/.test(red)) {
      return { error: 'Geçersiz rutin bitiş tarihi formatı (YYYY-AA-GG bekleniyor).' };
    }
    recurrenceEndDate = red || null;
  }

  let recurrenceLimit: number | null | undefined;
  if (body.recurrence_limit !== undefined) {
    if (body.recurrence_limit === null || body.recurrence_limit === '') {
      recurrenceLimit = null;
    } else {
      const lim = Number(body.recurrence_limit);
      if (!Number.isInteger(lim) || lim < 1 || lim > 3650) {
        return { error: 'Tekrar sayısı 1 ile 3650 arasında tam sayı olmalıdır.' };
      }
      recurrenceLimit = lim;
    }
  }

  let dueTime: string | null | undefined;
  if (body.due_time !== undefined) {
    const tm = body.due_time ? String(body.due_time).trim() : '';
    if (tm && !/^\d{2}:\d{2}$/.test(tm)) {
      return { error: 'Geçersiz saat formatı (SS:DD bekleniyor).' };
    }
    dueTime = tm || null;
  }

  let focusPlannedMinutes: number | null | undefined;
  if (body.focus_planned_minutes !== undefined || body.duration_minutes !== undefined) {
    const rawDuration = body.focus_planned_minutes !== undefined ? body.focus_planned_minutes : body.duration_minutes;
    const parsedDuration = parseOptionalPlannedMinutes(rawDuration);
    if (!parsedDuration.valid) {
      return { error: 'Tahmini görev süresi 5 ile 480 dakika arasında bir tam sayı olmalıdır.' };
    }
    focusPlannedMinutes = parsedDuration.minutes;
  }

  return { priority, pillar, recurrence, recurrenceRuleJson, startDate, dueDate, dueTime, recurrenceEndDate, recurrenceLimit, focusPlannedMinutes };
}

export function resolveRescheduleTargetDate(rawDueDate: unknown, todayStr: string): { valid: boolean; dueDate: string | null } {
  if (rawDueDate === null) return { valid: true, dueDate: null };
  if (typeof rawDueDate !== 'string') return { valid: false, dueDate: null };
  const raw = rawDueDate.trim();
  if (!raw || raw === 'backlog') return { valid: true, dueDate: null };
  if (raw === 'today') return { valid: true, dueDate: todayStr };
  if (raw === 'tomorrow') return { valid: true, dueDate: shiftTurkeyDate(todayStr, 1) };
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw) && diffTurkeyCalendarDays(raw, raw) !== null) {
    return { valid: true, dueDate: raw };
  }
  return { valid: false, dueDate: null };
}

/**
 * Tekrarlayan görev tamamlandığında bir sonraki periyot görevini üretir.
 * Mükerrer kalkanı: aynı başlık + tekrar tipi + vade tarihine sahip bekleyen görev zaten varsa yenisi oluşturulmaz
 * (ör. son adımın işaretlenip kaldırılıp tekrar işaretlenmesi).
 */
export async function spawnNextRecurringTask(
  existing: TaskRow,
  userId: string,
  familyId: string,
  nowISO: string
): Promise<{ id: string; due_date: string } | null> {
  if (!existing.recurrence || existing.recurrence === 'none') return null;
  const todayStr = getTodayTurkeyDate(new Date(nowISO));
  const rawNextDueDate = calculateNextRecurrenceDate(
    existing.due_date,
    existing.recurrence as TaskRecurrence,
    existing.recurrence_rule_json
  );
  // Çok gün gecikmiş rutinlerde geçmişe sahte gecikmiş kopya üretme; en az bugüne (todayStr) getir
  const nextDueDate = rawNextDueDate && rawNextDueDate < todayStr ? todayStr : rawNextDueDate;
  const spawnCheck = canSpawnNextRecurrence({
    nextDueDate,
    recurrenceEndDate: existing.recurrence_end_date,
    recurrenceLimit: existing.recurrence_limit,
    currentCount: existing.recurrence_count
  });
  if (!spawnCheck.allowed || !nextDueDate) return null;

  const ownerId = existing.user_id || userId;
  const visibilityScope = existing.is_family_shared === 1
    ? getVisibleTasksWhere(ownerId, familyId)
    : eq(tasks.user_id, ownerId);

  const duplicate = (await db.select({ id: tasks.id }).from(tasks).where(
    and(
      eq(tasks.title, existing.title),
      eq(tasks.recurrence, existing.recurrence),
      eq(tasks.due_date, nextDueDate),
      eq(tasks.status, 'pending'),
      visibilityScope
    )
  ).limit(1))[0];
  if (duplicate) return { id: duplicate.id, due_date: nextDueDate };

  let nextIsMit = existing.is_mit;
  if (Number(existing.is_mit) === 1) {
    const visibleTasks = await db.select({
      id: tasks.id,
      is_mit: tasks.is_mit,
      status: tasks.status,
      due_date: tasks.due_date
    }).from(tasks).where(getVisibleTasksWhere(ownerId, familyId));

    const mitCheck = validateMitConstraint(visibleTasks, nextDueDate);
    if (!mitCheck.allowed) {
      nextIsMit = 0;
    }
  }

  const nextTaskId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  // Alt görevleri sıfırla
  const freshSubtasks = parseSubtasks(existing.subtasks_json).map(s => ({ ...s, is_completed: false }));

  await db.insert(tasks).values({
    id: nextTaskId,
    title: existing.title,
    description: existing.description,
    status: 'pending',
    priority: existing.priority,
    pillar: existing.pillar,
    is_mit: nextIsMit,
    due_date: nextDueDate,
    due_time: existing.due_time,
    recurrence: existing.recurrence,
    recurrence_rule_json: existing.recurrence_rule_json ?? null,
    recurrence_end_date: existing.recurrence_end_date,
    recurrence_limit: existing.recurrence_limit,
    recurrence_count: spawnCheck.nextCount,
    subtasks_json: JSON.stringify(freshSubtasks),
    linked_habit_id: existing.linked_habit_id ?? null,
    is_family_shared: existing.is_family_shared,
    assigned_member_id: existing.assigned_member_id,
    source_module: existing.source_module,
    source_ref_id: existing.source_ref_id,
    completed_at: null,
    focus_started_at: null,
    focus_planned_minutes: existing.focus_planned_minutes ?? null,
    focus_logged_minutes: 0,
    user_id: ownerId,
    family_id: familyId,
    created_at: nowISO,
    updated_at: nowISO
  });
  await inheritTimeBlockForSpawnedTask({
    userId: ownerId,
    familyId,
    sourceTaskId: existing.id,
    nextTaskId,
    nextDueDate,
    title: existing.title,
    description: existing.description,
    subtasksJson: JSON.stringify(freshSubtasks),
    dueTime: existing.due_time,
    plannedMinutes: existing.focus_planned_minutes,
    isFamilyShared: existing.is_family_shared,
    nowISO
  });
  return { id: nextTaskId, due_date: nextDueDate };
}
