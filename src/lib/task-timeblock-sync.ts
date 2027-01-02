import crypto from 'crypto';
import { db } from '@/db';
import { tasks, timeBlocks } from '@/db/schema';
import { and, eq, inArray, or } from 'drizzle-orm';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import {
  formatMinutesToTime,
  parseTimeToMinutes
} from '@/lib/time-blocks-engine';
import {
  calculateNextRecurrenceDate,
  canSpawnNextRecurrence,
  computeFocusElapsedMinutes,
  parseSubtasks,
  resolveCrossModuleFollowUp,
  validateMitConstraint,
  type CrossModuleFollowUp,
  type Subtask,
  type TaskRecurrence
} from '@/lib/tasks-engine';
import { eventBus, EVENTS } from '@/lib/events';
import { syncHabitFromTaskToggle, type LinkedHabitSyncResult } from '@/lib/task-habit-sync';

export interface LinkedTimeBlocksSyncResult {
  syncedCount: number;
  updatedBlockIds: string[];
}

export interface UpsertTaskTimeBlockResult {
  action: 'created' | 'updated';
  blockId: string;
  date: string;
  start_time: string;
  end_time: string;
}

export interface LinkedTaskSyncResult {
  taskId: string;
  title: string;
  status: 'completed' | 'pending';
  mitDowngraded?: boolean;
  spawnedNextTask?: { id: string; due_date: string } | null;
  syncedHabits?: LinkedHabitSyncResult[];
  followUpAction?: CrossModuleFollowUp | null;
}

function getVisibleTasksCondition(userId: string, familyId?: string | null) {
  return familyId
    ? or(
        eq(tasks.user_id, userId),
        and(eq(tasks.family_id, familyId), eq(tasks.is_family_shared, 1))
      )
    : eq(tasks.user_id, userId);
}

function getVisibleTimeBlocksCondition(userId: string, familyId?: string | null) {
  return familyId
    ? or(
        eq(timeBlocks.user_id, userId),
        and(eq(timeBlocks.family_id, familyId), eq(timeBlocks.is_family_shared, 1))
      )
    : eq(timeBlocks.user_id, userId);
}

export async function inheritTimeBlockForSpawnedTask(params: {
  userId: string;
  familyId?: string | null;
  sourceTaskId: string;
  nextTaskId: string;
  nextDueDate: string;
  title: string;
  description?: string | null;
  subtasksJson?: string | null;
  dueTime?: string | null;
  plannedMinutes?: number | null;
  isFamilyShared?: number;
  nowISO: string;
}): Promise<boolean> {
  try {
    const visibleWhere = getVisibleTimeBlocksCondition(params.userId, params.familyId);
    const sourceRows = await db
      .select()
      .from(timeBlocks)
      .where(and(eq(timeBlocks.linked_task_id, params.sourceTaskId), visibleWhere));

    if (!Array.isArray(sourceRows) || sourceRows.length === 0) return false;

    // Eğer gelecek tarih için daha önce özelleştirilmiş gerçek bir blok varsa onu yeni göreve bağla
    const existingForNextDay = sourceRows.find((b) => b.date === params.nextDueDate);
    if (existingForNextDay) {
      await db
        .update(timeBlocks)
        .set({
          linked_task_id: params.nextTaskId,
          is_completed: 0,
          updated_at: params.nowISO
        })
        .where(eq(timeBlocks.id, existingForNextDay.id));
      return true;
    }

    const template = sourceRows[0];
    const cleanDueTime = typeof params.dueTime === 'string' && /^\d{2}:\d{2}$/.test(params.dueTime.trim())
      ? params.dueTime.trim()
      : template.start_time;
    const plannedRaw = Number(params.plannedMinutes);
    const templateDuration = Math.max(
      5,
      parseTimeToMinutes(template.end_time) - parseTimeToMinutes(template.start_time)
    );
    const duration =
      Number.isFinite(plannedRaw) && plannedRaw > 0
        ? Math.min(480, Math.max(5, Math.round(plannedRaw)))
        : templateDuration;
    const startMin = parseTimeToMinutes(cleanDueTime);
    const endTime =
      startMin >= 0
        ? formatMinutesToTime(Math.min(24 * 60 - 1, startMin + duration))
        : template.end_time;

    const notes = buildTimeBlockNotesFromTask({
      description: params.description,
      subtasksJson: params.subtasksJson
    });

    await db.insert(timeBlocks).values({
      id: crypto.randomUUID(),
      user_id: template.user_id || params.userId,
      family_id: Number(params.isFamilyShared) === 1 ? (params.familyId || template.family_id || null) : null,
      title: params.title,
      category: template.category || 'deep_work',
      date: params.nextDueDate,
      start_time: cleanDueTime,
      end_time: endTime,
      color: template.color || '#3B82F6',
      is_completed: 0,
      is_family_shared: Number(params.isFamilyShared) === 1 ? 1 : 0,
      linked_task_id: params.nextTaskId,
      linked_book_id: null,
      linked_habit_id: null,
      notes,
      created_at: params.nowISO,
      updated_at: params.nowISO
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Görev tamamlandığında veya geri alındığında, doğrudan `linked_task_id` ile bağlı
 * görünür zaman bloklarının `is_completed` durumunu günceller.
 * Yalnızca `time_blocks` tablosunu günceller (tekrar görev çağrısı yapmaz; sonsuz döngü riski yoktur).
 */
export async function syncTimeBlocksFromTaskToggle(params: {
  userId: string;
  familyId?: string | null;
  taskId: string | null | undefined;
  completed: boolean;
  nowISO: string;
}): Promise<LinkedTimeBlocksSyncResult> {
  const cleanTaskId = typeof params.taskId === 'string' ? params.taskId.trim() : '';
  if (!cleanTaskId) return { syncedCount: 0, updatedBlockIds: [] };

  try {
    const updated = await db
      .update(timeBlocks)
      .set({
        is_completed: params.completed ? 1 : 0,
        updated_at: params.nowISO
      })
      .where(
        and(
          eq(timeBlocks.linked_task_id, cleanTaskId),
          getVisibleTimeBlocksCondition(params.userId, params.familyId)
        )
      )
      .returning({ id: timeBlocks.id });

    const ids = Array.isArray(updated) ? updated.map((r) => r.id) : [];
    return { syncedCount: ids.length, updatedBlockIds: ids };
  } catch {
    // Opsiyonel yan etki — zaman bloğu senkron hatası ana görev kaydını kırmamalı
    return { syncedCount: 0, updatedBlockIds: [] };
  }
}

/**
 * Zaman bloğu tamamlandığında veya geri alındığında `linked_task_id` ile bağlı görevi senkronlar:
 * - Tamamlamada: aktif odak süresini kapatır, görevi tamamlar, yinelenen görevse sonraki periyodu üretir,
 *   bağlı alışkanlıkları günceller ve `EVENTS.TASK_COMPLETED` yayar.
 * - Geri almada: görevi yeniden açar (MIT 3 kotası doluysa bloğu bozmadan `is_mit = 0` yapar) ve
 *   bağlı alışkanlığı geri alır.
 */
export async function syncTaskFromTimeBlockToggle(params: {
  userId: string;
  familyId: string;
  taskId: string | null | undefined;
  completed: boolean;
  nowISO: string;
  skipHabitIds?: Set<string>;
}): Promise<LinkedTaskSyncResult | null> {
  const cleanTaskId = typeof params.taskId === 'string' ? params.taskId.trim() : '';
  if (!cleanTaskId) return null;

  const visibleTaskWhere = getVisibleTasksCondition(params.userId, params.familyId);
  const existing = (
    await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, cleanTaskId), visibleTaskWhere))
      .limit(1)
  )[0];

  if (!existing) return null;

  if (params.completed) {
    if (existing.status === 'completed') {
      return {
        taskId: existing.id,
        title: existing.title,
        status: 'completed'
      };
    }

    const nowDate = new Date(params.nowISO);
    const addedFocus = existing.focus_started_at
      ? computeFocusElapsedMinutes(existing.focus_started_at, existing.focus_planned_minutes, nowDate)
      : 0;
    const nextLoggedMinutes = (existing.focus_logged_minutes ?? 0) + addedFocus;

    await db
      .update(tasks)
      .set({
        status: 'completed',
        completed_at: params.nowISO,
        ...(existing.focus_started_at
          ? { focus_started_at: null, focus_logged_minutes: nextLoggedMinutes }
          : {}),
        updated_at: params.nowISO
      })
      .where(and(eq(tasks.id, existing.id), visibleTaskWhere));

    // Tekrarlayan görevde bir sonraki periyodu mükerrer kalkanıyla üret
    let spawnedNextTask: { id: string; due_date: string } | null = null;
    if (existing.recurrence && existing.recurrence !== 'none') {
      const todayStr = getTodayTurkeyDate(nowDate);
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

      if (spawnCheck.allowed && nextDueDate) {
        const ownerId = existing.user_id || params.userId;
        const dupScope =
          existing.is_family_shared === 1
            ? getVisibleTasksCondition(ownerId, params.familyId)
            : eq(tasks.user_id, ownerId);

        const duplicate = (
          await db
            .select({ id: tasks.id })
            .from(tasks)
            .where(
              and(
                eq(tasks.title, existing.title),
                eq(tasks.recurrence, existing.recurrence),
                eq(tasks.due_date, nextDueDate),
                eq(tasks.status, 'pending'),
                dupScope
              )
            )
            .limit(1)
        )[0];

        if (duplicate) {
          spawnedNextTask = { id: duplicate.id, due_date: nextDueDate };
        } else {
          let nextIsMit = existing.is_mit;
          if (Number(existing.is_mit) === 1) {
            const visibleTasks = await db
              .select({
                id: tasks.id,
                is_mit: tasks.is_mit,
                status: tasks.status,
                due_date: tasks.due_date
              })
              .from(tasks)
              .where(getVisibleTasksCondition(ownerId, params.familyId));

            const mitCheck = validateMitConstraint(visibleTasks, nextDueDate);
            if (!mitCheck.allowed) nextIsMit = 0;
          }

          const nextTaskId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          const freshSubtasks = parseSubtasks(existing.subtasks_json).map((s) => ({
            ...s,
            is_completed: false
          }));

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
            family_id: params.familyId,
            created_at: params.nowISO,
            updated_at: params.nowISO
          });
          spawnedNextTask = { id: nextTaskId, due_date: nextDueDate };
          await inheritTimeBlockForSpawnedTask({
            userId: ownerId,
            familyId: params.familyId,
            sourceTaskId: existing.id,
            nextTaskId,
            nextDueDate,
            title: existing.title,
            description: existing.description,
            subtasksJson: JSON.stringify(freshSubtasks),
            dueTime: existing.due_time,
            plannedMinutes: existing.focus_planned_minutes,
            isFamilyShared: existing.is_family_shared,
            nowISO: params.nowISO
          });
        }
      }
    }

    // EventBus bildirimi (5x20 yaşam skoru ve köprü dinleyicileri)
    await eventBus.emit(EVENTS.TASK_COMPLETED, {
      taskId: existing.id,
      title: existing.title,
      pillar: existing.pillar,
      isMit: Number(existing.is_mit) === 1,
      sourceModule: existing.source_module,
      sourceRefId: existing.source_ref_id,
      focusLoggedMinutes: nextLoggedMinutes,
      completedAt: params.nowISO,
      userId: params.userId,
      familyId: params.familyId
    });
    const followUpAction = resolveCrossModuleFollowUp(existing);

    // Bağlı alışkanlıkları senkronla (zaman bloğundan zaten senkronlanan habit'i çift sayma)
    const syncedHabits: LinkedHabitSyncResult[] = [];
    const habitIdsToSync = new Set<string>();
    if (existing.linked_habit_id && !params.skipHabitIds?.has(existing.linked_habit_id)) {
      habitIdsToSync.add(existing.linked_habit_id);
    }
    for (const st of parseSubtasks(existing.subtasks_json)) {
      if (st.linked_habit_id && !st.is_completed && !params.skipHabitIds?.has(st.linked_habit_id)) {
        habitIdsToSync.add(st.linked_habit_id);
      }
    }
    for (const hid of habitIdsToSync) {
      const synced = await syncHabitFromTaskToggle({
        userId: params.userId,
        habitId: hid,
        completed: true,
        focusMinutes: nextLoggedMinutes,
        nowISO: params.nowISO
      });
      if (synced) syncedHabits.push(synced);
    }

    return {
      taskId: existing.id,
      title: existing.title,
      status: 'completed',
      spawnedNextTask,
      syncedHabits,
      followUpAction
    };
  }

  // Geri alma (completed = false)
  if (existing.status !== 'completed') {
    return {
      taskId: existing.id,
      title: existing.title,
      status: 'pending'
    };
  }

  let mitDowngraded = false;
  if (Number(existing.is_mit) === 1) {
    const visibleTasks = await db
      .select({
        id: tasks.id,
        is_mit: tasks.is_mit,
        status: tasks.status,
        due_date: tasks.due_date
      })
      .from(tasks)
      .where(visibleTaskWhere);

    const mitCheck = validateMitConstraint(visibleTasks, existing.due_date, existing.id);
    if (!mitCheck.allowed) {
      mitDowngraded = true;
    }
  }

  await db
    .update(tasks)
    .set({
      status: 'pending',
      completed_at: null,
      ...(mitDowngraded ? { is_mit: 0 } : {}),
      updated_at: params.nowISO
    })
    .where(and(eq(tasks.id, existing.id), visibleTaskWhere));

  const syncedHabits: LinkedHabitSyncResult[] = [];
  if (existing.linked_habit_id && !params.skipHabitIds?.has(existing.linked_habit_id)) {
    const synced = await syncHabitFromTaskToggle({
      userId: params.userId,
      habitId: existing.linked_habit_id,
      completed: false,
      focusMinutes: existing.focus_logged_minutes ?? null,
      nowISO: params.nowISO
    });
    if (synced) syncedHabits.push(synced);
  }

  return {
    taskId: existing.id,
    title: existing.title,
    status: 'pending',
    mitDowngraded,
    syncedHabits
  };
}

/**
 * Görevin açıklama ve alt görev (checklist) bilgilerini zaman bloğunun `notes` alanı için
 * okunaklı, satır sonları korunmuş düz metne dönüştürür.
 * İçerik yoksa `null` döner.
 */
export function buildTimeBlockNotesFromTask(params: {
  description?: string | null;
  subtasksJson?: string | null;
  subtasks?: Subtask[] | null;
}): string | null {
  const sections: string[] = [];
  const cleanDescription = typeof params.description === 'string' ? params.description.trim() : '';
  if (cleanDescription) {
    sections.push(cleanDescription);
  }

  const rawSubtasks = Array.isArray(params.subtasks)
    ? params.subtasks
    : parseSubtasks(params.subtasksJson);
  const subtaskLines = rawSubtasks
    .map((item) => {
      const title = typeof item?.title === 'string' ? item.title.trim() : '';
      if (!title) return null;
      return `${item.is_completed ? '☑' : '☐'} ${title}`;
    })
    .filter((line): line is string => line !== null);

  if (subtaskLines.length > 0) {
    sections.push(`Alt Görevler:\n${subtaskLines.join('\n')}`);
  }

  return sections.length > 0 ? sections.join('\n\n') : null;
}

/**
 * Görev oluşturulurken veya güncellenirken başlangıç saati (`due_time`) ve
 * planlı süresi (`focus_planned_minutes > 0`) belirliyse, görevin tam saat aralığına
 * bağlı zaman bloğunu otomatik oluşturur veya mevcut bağlı bloğu günceller (upsert).
 * Çakışma olsa bile görevin tam saatine yerleştirir (Zaman Bloklama ekranı çakışma uyarısını gösterir).
 * Mevcut bağlı blokta kullanıcı tarafından girilmiş bir `notes` varsa ezilmez; yalnızca boşsa doldurulur.
 */
export async function upsertTimeBlockForTask(params: {
  userId: string;
  familyId?: string | null;
  taskId: string | null | undefined;
  title: string;
  description?: string | null;
  subtasksJson?: string | null;
  dueDate?: string | null;
  dueTime?: string | null;
  plannedMinutes?: number | null;
  isCompleted?: boolean;
  isFamilyShared?: number;
  nowISO: string;
}): Promise<UpsertTaskTimeBlockResult | null> {
  const cleanTaskId = typeof params.taskId === 'string' ? params.taskId.trim() : '';
  const cleanDueTime = typeof params.dueTime === 'string' ? params.dueTime.trim() : '';
  const plannedRaw = Number(params.plannedMinutes);

  if (!cleanTaskId || !/^\d{2}:\d{2}$/.test(cleanDueTime) || !Number.isFinite(plannedRaw) || plannedRaw <= 0) {
    return null;
  }

  const startMin = parseTimeToMinutes(cleanDueTime);
  if (startMin < 0) return null;

  const duration = Math.min(480, Math.max(5, Math.round(plannedRaw)));
  const endMin = Math.min(24 * 60 - 1, startMin + duration);
  if (endMin <= startMin) return null;

  const endTime = formatMinutesToTime(endMin);
  const rawDate = typeof params.dueDate === 'string' ? params.dueDate.trim() : '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : getTodayTurkeyDate(new Date(params.nowISO));
  const isShared = Number(params.isFamilyShared) === 1 ? 1 : 0;
  const builtNotes = buildTimeBlockNotesFromTask({
    description: params.description,
    subtasksJson: params.subtasksJson
  });

  try {
    const visibleWhere = getVisibleTimeBlocksCondition(params.userId, params.familyId);
    const existing = (
      await db
        .select({ id: timeBlocks.id, notes: timeBlocks.notes })
        .from(timeBlocks)
        .where(and(eq(timeBlocks.linked_task_id, cleanTaskId), visibleWhere))
        .limit(1)
    )[0];

    if (existing) {
      const hasExistingNotes =
        typeof existing.notes === 'string' && existing.notes.trim().length > 0;
      await db
        .update(timeBlocks)
        .set({
          title: params.title,
          date,
          start_time: cleanDueTime,
          end_time: endTime,
          ...(!hasExistingNotes && builtNotes ? { notes: builtNotes } : {}),
          ...(params.isCompleted !== undefined ? { is_completed: params.isCompleted ? 1 : 0 } : {}),
          updated_at: params.nowISO
        })
        .where(and(eq(timeBlocks.id, existing.id), visibleWhere));

      return {
        action: 'updated',
        blockId: existing.id,
        date,
        start_time: cleanDueTime,
        end_time: endTime
      };
    }

    const blockId = crypto.randomUUID();
    await db.insert(timeBlocks).values({
      id: blockId,
      user_id: params.userId,
      family_id: isShared ? (params.familyId || null) : null,
      title: params.title,
      category: 'deep_work',
      date,
      start_time: cleanDueTime,
      end_time: endTime,
      color: '#3B82F6',
      is_completed: params.isCompleted ? 1 : 0,
      is_family_shared: isShared,
      linked_task_id: cleanTaskId,
      linked_book_id: null,
      linked_habit_id: null,
      notes: builtNotes,
      created_at: params.nowISO,
      updated_at: params.nowISO
    });

    return {
      action: 'created',
      blockId,
      date,
      start_time: cleanDueTime,
      end_time: endTime
    };
  } catch {
    // Opsiyonel yan etki — zaman bloğu yerleştirme hatası ana görev kaydını kırmamalı
    return null;
  }
}

/**
 * Bir veya birden fazla görev başka bir tarihe ertelendiğinde / atlandığında,
 * doğrudan `linked_task_id` ile bağlı tamamlanmamış görünür zaman bloklarının tarihini senkronlar.
 */
export async function rescheduleTimeBlocksForTasks(params: {
  userId: string;
  familyId?: string | null;
  taskIds: string[];
  targetDate: string | null | undefined;
  nowISO: string;
}): Promise<LinkedTimeBlocksSyncResult> {
  const cleanDate = typeof params.targetDate === 'string' ? params.targetDate.trim() : '';
  const cleanIds = Array.from(
    new Set(params.taskIds.map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (cleanIds.length === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return { syncedCount: 0, updatedBlockIds: [] };
  }

  try {
    const taskCondition =
      cleanIds.length === 1
        ? eq(timeBlocks.linked_task_id, cleanIds[0])
        : inArray(timeBlocks.linked_task_id, cleanIds);

    const updated = await db
      .update(timeBlocks)
      .set({
        date: cleanDate,
        updated_at: params.nowISO
      })
      .where(
        and(
          taskCondition,
          eq(timeBlocks.is_completed, 0),
          getVisibleTimeBlocksCondition(params.userId, params.familyId)
        )
      )
      .returning({ id: timeBlocks.id });

    const ids = Array.isArray(updated) ? updated.map((r) => r.id) : [];
    return { syncedCount: ids.length, updatedBlockIds: ids };
  } catch {
    return { syncedCount: 0, updatedBlockIds: [] };
  }
}
