import { db } from '@/db';
import { habits, habitLogs, tasks, timeBlocks } from '@/db/schema';
import { and, eq, inArray, or } from 'drizzle-orm';
import { getTodayTurkeyDate, toTurkeyDay } from '@/lib/date-utils';
import { eventBus, EVENTS } from '@/lib/events';
import {
  parseSubtasks,
  resolveSubtaskDrivenStatus,
  calculateNextRecurrenceDate,
  canSpawnNextRecurrence,
  validateMitConstraint,
  type Subtask,
  type TaskRecurrence
} from '@/lib/tasks-engine';

export interface LinkedHabitSyncResult {
  habitId: string;
  title: string;
  isCompleted: boolean;
  value: number;
}

export interface HabitToTasksSyncResult {
  updatedTaskIds: string[];
  completedTaskIds: string[];
  reopenedTaskIds: string[];
}

/**
 * Görev/alt görev tamamlama geçişine göre alışkanlık günlüğü hedef değerini ve tamamlanma durumunu hesaplar.
 */
export function computeNextHabitLogFromTaskToggle(
  habit: { target_type?: string | null; target_value?: number | null },
  existingLog: { value?: number | null; is_completed?: number | null } | null | undefined,
  completed: boolean,
  focusMinutes?: number | null
): { nextValue: number; nextCompleted: 0 | 1 } {
  const targetType = habit.target_type || 'boolean';
  const targetValue = Math.max(1, Number(habit.target_value || 1));

  if (targetType === 'boolean') {
    return completed
      ? { nextValue: targetValue, nextCompleted: 1 }
      : { nextValue: 0, nextCompleted: 0 };
  }

  const currVal = existingLog ? Number(existingLog.value || 0) : 0;
  const step =
    targetType === 'timer' && typeof focusMinutes === 'number' && focusMinutes > 0
      ? Math.round(focusMinutes * 100) / 100
      : 1;

  const nextValue = completed
    ? Math.round((currVal + step) * 100) / 100
    : Math.max(0, Math.round((currVal - step) * 100) / 100);
  const nextCompleted: 0 | 1 = nextValue >= targetValue ? 1 : 0;

  return { nextValue, nextCompleted };
}

/**
 * Gönderilen habit ID listesinin mevcut kullanıcıya ait olduğunu doğrular (OWASP BOLA).
 */
export async function validateOwnedHabitIds(
  userId: string,
  rawIds: Array<string | null | undefined>
): Promise<Set<string>> {
  const uniqueIds = Array.from(
    new Set(
      rawIds
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter((id) => id.length > 0)
    )
  );
  if (uniqueIds.length === 0) return new Set<string>();

  const rows = await db
    .select({ id: habits.id })
    .from(habits)
    .where(and(eq(habits.user_id, userId), inArray(habits.id, uniqueIds)));

  return new Set(rows.map((r) => r.id));
}

/**
 * Görev veya alt görev tamamlandığında / geri alındığında bağlı alışkanlığı bugünün (TR) kaydına senkronlar.
 */
export async function syncHabitFromTaskToggle(params: {
  userId: string;
  habitId: string | null | undefined;
  completed: boolean;
  focusMinutes?: number | null;
  nowISO: string;
  date?: string;
}): Promise<LinkedHabitSyncResult | null> {
  const cleanHabitId = typeof params.habitId === 'string' ? params.habitId.trim() : '';
  if (!cleanHabitId) return null;

  const habit = (
    await db
      .select()
      .from(habits)
      .where(and(eq(habits.id, cleanHabitId), eq(habits.user_id, params.userId)))
      .limit(1)
  )[0];

  if (!habit || habit.is_archived === 1) return null;

  const targetDate = params.date || getTodayTurkeyDate(new Date(params.nowISO));
  const existingLog = (
    await db
      .select()
      .from(habitLogs)
      .where(and(eq(habitLogs.habit_id, cleanHabitId), eq(habitLogs.date, targetDate)))
      .limit(1)
  )[0];

  const { nextValue, nextCompleted } = computeNextHabitLogFromTaskToggle(
    habit,
    existingLog,
    params.completed,
    params.focusMinutes
  );

  if (existingLog) {
    const nextId = String(existingLog.id || '').startsWith('hlog-auto-')
      ? `hlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      : existingLog.id;
    await db
      .update(habitLogs)
      .set({
        id: nextId,
        value: nextValue,
        is_completed: nextCompleted,
        updated_at: params.nowISO
      })
      .where(eq(habitLogs.id, existingLog.id));
  } else if (params.completed) {
    await db.insert(habitLogs).values({
      id: `hlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      habit_id: cleanHabitId,
      user_id: params.userId,
      date: targetDate,
      value: nextValue,
      is_completed: nextCompleted,
      created_at: params.nowISO,
      updated_at: params.nowISO
    });
  }

  // Aynı gündeki bağlı zaman bloklarını da tutarlı tut
  try {
    await db
      .update(timeBlocks)
      .set({ is_completed: nextCompleted, updated_at: params.nowISO })
      .where(
        and(
          eq(timeBlocks.user_id, params.userId),
          eq(timeBlocks.linked_habit_id, cleanHabitId),
          eq(timeBlocks.date, targetDate)
        )
      );
  } catch {
    // Opsiyonel yan etki — zaman bloğu senkron hatası ana akışı kırmamalı
  }

  return {
    habitId: cleanHabitId,
    title: habit.title,
    isCompleted: nextCompleted === 1,
    value: nextValue
  };
}

async function syncLinkedTaskTimeBlocksAndEvents(params: {
  task: typeof tasks.$inferSelect;
  userId: string;
  familyId: string;
  completed: boolean;
  nowISO: string;
}): Promise<void> {
  try {
    const visibleBlockWhere = params.familyId
      ? or(
          eq(timeBlocks.user_id, params.userId),
          and(eq(timeBlocks.family_id, params.familyId), eq(timeBlocks.is_family_shared, 1))
        )
      : eq(timeBlocks.user_id, params.userId);

    await db
      .update(timeBlocks)
      .set({ is_completed: params.completed ? 1 : 0, updated_at: params.nowISO })
      .where(and(eq(timeBlocks.linked_task_id, params.task.id), visibleBlockWhere));
  } catch {
    // Opsiyonel yan etki — zaman bloğu senkron hatası alışkanlık kaydını kırmamalı
  }

  if (params.completed) {
    try {
      await eventBus.emit(EVENTS.TASK_COMPLETED, {
        taskId: params.task.id,
        title: params.task.title,
        pillar: params.task.pillar,
        isMit: Number(params.task.is_mit) === 1,
        sourceModule: params.task.source_module,
        sourceRefId: params.task.source_ref_id,
        focusLoggedMinutes: params.task.focus_logged_minutes ?? 0,
        completedAt: params.nowISO,
        userId: params.userId,
        familyId: params.familyId
      });
    } catch {
      // EventBus dinleyici hataları ana akışı kırmamalı
    }
  }
}

/**
 * Alışkanlık sekmesinden (veya Ana Sayfa'dan) bugünkü bir alışkanlık işaretlendiğinde / geri alındığında,
 * kullanıcının bugünkü veya gecikmiş aktif görevlerindeki bağlı alt görev ve ana görevleri senkronlar.
 */
export async function syncTasksFromHabitToggle(params: {
  userId: string;
  familyId: string;
  habitId: string;
  completed: boolean;
  targetDate: string;
  todayTr: string;
  nowISO: string;
}): Promise<HabitToTasksSyncResult> {
  const result: HabitToTasksSyncResult = {
    updatedTaskIds: [],
    completedTaskIds: [],
    reopenedTaskIds: []
  };

  // Geçmiş/gelecek gün alışkanlık telafisi bugünkü açık görevleri etkilememelidir
  if (params.targetDate !== params.todayTr) {
    return result;
  }

  const visibleWhere = or(
    eq(tasks.user_id, params.userId),
    and(eq(tasks.is_family_shared, 1), eq(tasks.family_id, params.familyId))
  );

  const visibleTasks = await db.select().from(tasks).where(visibleWhere);
  if (!Array.isArray(visibleTasks) || visibleTasks.length === 0) {
    return result;
  }

  for (const task of visibleTasks) {
    const subtasks = parseSubtasks(task.subtasks_json);
    const hasLinkedSubtask = subtasks.some((s) => s.linked_habit_id === params.habitId);
    const hasTaskLink = task.linked_habit_id === params.habitId;

    if (!hasLinkedSubtask && !hasTaskLink) continue;

    // Tarih & durum filtresi
    if (params.completed) {
      if (task.status === 'completed') continue;
      if (task.due_date && task.due_date > params.todayTr) continue;
    } else {
      if (task.status === 'completed') {
        const completedDay = toTurkeyDay(task.completed_at);
        if (completedDay !== params.todayTr) continue;
      } else if (task.due_date && task.due_date > params.todayTr) {
        continue;
      }
    }

    if (hasLinkedSubtask) {
      let changed = false;
      const updatedSubtasks: Subtask[] = subtasks.map((s) => {
        if (s.linked_habit_id === params.habitId && s.is_completed !== params.completed) {
          changed = true;
          return { ...s, is_completed: params.completed };
        }
        return s;
      });

      if (!changed) continue;

      const { nextStatus, transition } = resolveSubtaskDrivenStatus(updatedSubtasks, task.status);
      await db
        .update(tasks)
        .set({
          subtasks_json: JSON.stringify(updatedSubtasks),
          ...(transition !== 'none'
            ? {
                status: nextStatus,
                completed_at: transition === 'completed' ? params.nowISO : null
              }
            : {}),
          updated_at: params.nowISO
        })
        .where(eq(tasks.id, task.id));

      result.updatedTaskIds.push(task.id);
      if (transition === 'completed') {
        result.completedTaskIds.push(task.id);
        await syncLinkedTaskTimeBlocksAndEvents({
          task,
          userId: params.userId,
          familyId: params.familyId,
          completed: true,
          nowISO: params.nowISO
        });
        await spawnRecurringFromSyncedTask(task, params.userId, params.familyId, params.nowISO, visibleTasks);
      } else if (transition === 'reopened') {
        result.reopenedTaskIds.push(task.id);
        await syncLinkedTaskTimeBlocksAndEvents({
          task,
          userId: params.userId,
          familyId: params.familyId,
          completed: false,
          nowISO: params.nowISO
        });
      }
      continue;
    }

    // Ana görev düzeyinde doğrudan alışkanlık bağlantısı
    if (hasTaskLink) {
      if (params.completed && task.status !== 'completed') {
        await db
          .update(tasks)
          .set({
            status: 'completed',
            completed_at: params.nowISO,
            updated_at: params.nowISO
          })
          .where(eq(tasks.id, task.id));
        result.updatedTaskIds.push(task.id);
        result.completedTaskIds.push(task.id);
        await syncLinkedTaskTimeBlocksAndEvents({
          task,
          userId: params.userId,
          familyId: params.familyId,
          completed: true,
          nowISO: params.nowISO
        });
        await spawnRecurringFromSyncedTask(task, params.userId, params.familyId, params.nowISO, visibleTasks);
      } else if (!params.completed && task.status === 'completed') {
        await db
          .update(tasks)
          .set({
            status: 'pending',
            completed_at: null,
            updated_at: params.nowISO
          })
          .where(eq(tasks.id, task.id));
        result.updatedTaskIds.push(task.id);
        result.reopenedTaskIds.push(task.id);
        await syncLinkedTaskTimeBlocksAndEvents({
          task,
          userId: params.userId,
          familyId: params.familyId,
          completed: false,
          nowISO: params.nowISO
        });
      }
    }
  }

  return result;
}

/**
 * Alışkanlık senkronuyla tamamlanan yinelenen bir görevin sonraki tekrarını üretir.
 */
async function spawnRecurringFromSyncedTask(
  existing: typeof tasks.$inferSelect,
  userId: string,
  familyId: string,
  nowISO: string,
  visibleTasks: Array<typeof tasks.$inferSelect>
): Promise<void> {
  if (!existing.recurrence || existing.recurrence === 'none') return;

  const todayStr = getTodayTurkeyDate(new Date(nowISO));
  const rawNextDueDate = calculateNextRecurrenceDate(
    existing.due_date,
    existing.recurrence as TaskRecurrence,
    existing.recurrence_rule_json
  );
  const nextDueDate = rawNextDueDate && rawNextDueDate < todayStr ? todayStr : rawNextDueDate;
  const spawnCheck = canSpawnNextRecurrence({
    nextDueDate,
    recurrenceEndDate: existing.recurrence_end_date,
    recurrenceLimit: existing.recurrence_limit,
    currentCount: existing.recurrence_count
  });
  if (!spawnCheck.allowed || !nextDueDate) return;

  // Mükerrer kalkanı
  const alreadyExists = visibleTasks.some(
    (t) =>
      t.id !== existing.id &&
      t.title === existing.title &&
      t.recurrence === existing.recurrence &&
      t.due_date === nextDueDate &&
      t.status === 'pending'
  );
  if (alreadyExists) return;

  let nextIsMit = existing.is_mit;
  if (Number(existing.is_mit) === 1) {
    const mitCheck = validateMitConstraint(visibleTasks, nextDueDate);
    if (!mitCheck.allowed) nextIsMit = 0;
  }

  const freshSubtasks = parseSubtasks(existing.subtasks_json).map((s) => ({
    ...s,
    is_completed: false
  }));

  await db.insert(tasks).values({
    id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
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
    focus_planned_minutes: existing.focus_planned_minutes ?? 25,
    focus_logged_minutes: 0,
    user_id: existing.user_id || userId,
    family_id: familyId,
    created_at: nowISO,
    updated_at: nowISO
  });
}

/**
 * Bir alışkanlık silindiğinde ona işaret eden alt görev JSON bağlarını ve ana görev kolonunu temizler
 * (kullanıcının kendi görevleri + erişebildiği aile ortak görevleri dahil).
 */
export async function cleanupDeletedHabitFromTasks(
  userId: string,
  habitId: string,
  nowISO: string,
  familyId?: string | null
): Promise<void> {
  const scopeWhere = familyId
    ? or(
        eq(tasks.user_id, userId),
        and(eq(tasks.is_family_shared, 1), eq(tasks.family_id, familyId))
      )
    : eq(tasks.user_id, userId);

  const scopedTasks = await db.select().from(tasks).where(scopeWhere);
  for (const task of scopedTasks) {
    const subtasks = parseSubtasks(task.subtasks_json);
    const hasSubtaskRef = subtasks.some((s) => s.linked_habit_id === habitId);
    const hasTaskRef = task.linked_habit_id === habitId;

    if (!hasSubtaskRef && !hasTaskRef) continue;

    const cleanedSubtasks = hasSubtaskRef
      ? subtasks.map((s) => {
          if (s.linked_habit_id !== habitId) return s;
          const rest: Subtask = { id: s.id, title: s.title, is_completed: s.is_completed };
          return rest;
        })
      : subtasks;

    await db
      .update(tasks)
      .set({
        ...(hasTaskRef ? { linked_habit_id: null } : {}),
        ...(hasSubtaskRef ? { subtasks_json: JSON.stringify(cleanedSubtasks) } : {}),
        updated_at: nowISO
      })
      .where(eq(tasks.id, task.id));
  }
}
