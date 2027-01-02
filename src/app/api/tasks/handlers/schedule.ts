import { NextResponse } from 'next/server';
import { db } from '@/db';
import { tasks } from '@/db/schema';
import { eq, and, inArray } from 'drizzle-orm';
import {
  TaskItem,
  TaskRecurrence,
  parseSubtasks,
  calculateNextRecurrenceDate,
  validateMitConstraint,
  sortTasksForDisplay
} from '@/lib/tasks-engine';
import { getTodayTurkeyDate, shiftTurkeyDate } from '@/lib/date-utils';
import { rescheduleTimeBlocksForTasks } from '@/lib/task-timeblock-sync';
import { getVisibleTasksWhere, resolveRescheduleTargetDate, type TaskActionBody } from '../helpers';

export async function handleScheduleAction(params: {
  action: 'reschedule' | 'skip_occurrence' | 'reschedule_overdue';
  body: TaskActionBody;
  userId: string;
  familyId: string;
  nowISO: string;
}): Promise<NextResponse> {
  const { action, body, userId, familyId, nowISO } = params;

  if (action === 'reschedule') {
    const taskId = String(body.task_id || '').trim();
    if (!taskId) {
      return NextResponse.json({ success: false, error: 'Görev ID girilmedi.' }, { status: 400 });
    }

    const todayStr = getTodayTurkeyDate();
    const parsedTarget = resolveRescheduleTargetDate(body.due_date, todayStr);
    if (!parsedTarget.valid) {
      return NextResponse.json({ success: false, error: 'Geçersiz hedef erteleme tarihi.' }, { status: 400 });
    }
    const targetDueDate = parsedTarget.dueDate;

    const existing = (await db.select().from(tasks).where(
      and(
        eq(tasks.id, taskId),
        getVisibleTasksWhere(userId, familyId)
      )
    ).limit(1))[0];

    if (!existing) {
      return NextResponse.json({ success: false, error: 'Görev bulunamadı.' }, { status: 404 });
    }

    if (existing.status === 'completed') {
      return NextResponse.json({ success: false, error: 'Tamamlanmış görev ertelenemez.' }, { status: 400 });
    }

    let nextIsMit = Number(existing.is_mit) === 1 ? 1 : 0;
    let mitDowngraded = false;

    if (nextIsMit === 1 && targetDueDate !== existing.due_date) {
      const visibleTasks = await db.select({
        id: tasks.id,
        is_mit: tasks.is_mit,
        status: tasks.status,
        due_date: tasks.due_date
      }).from(tasks).where(getVisibleTasksWhere(userId, familyId));

      const mitCheck = validateMitConstraint(visibleTasks, targetDueDate, taskId);
      if (!mitCheck.allowed) {
        nextIsMit = 0;
        mitDowngraded = true;
      }
    }

    const nextStartDate =
      existing.start_date && targetDueDate && existing.start_date > targetDueDate
        ? targetDueDate
        : existing.start_date;

    await db.update(tasks).set({
      due_date: targetDueDate,
      ...(nextStartDate !== existing.start_date ? { start_date: nextStartDate } : {}),
      is_mit: nextIsMit,
      updated_at: nowISO
    }).where(and(eq(tasks.id, taskId), getVisibleTasksWhere(userId, familyId)));

    const syncedBlocks = targetDueDate
      ? await rescheduleTimeBlocksForTasks({
          userId,
          familyId,
          taskIds: [taskId],
          targetDate: targetDueDate,
          nowISO
        })
      : { syncedCount: 0, updatedBlockIds: [] as string[] };

    const baseMsg = targetDueDate === null
      ? '📥 Görev backlog (tarihsiz) listesine alındı.'
      : targetDueDate === todayStr
        ? '☀️ Görev bugüne alındı.'
        : targetDueDate === shiftTurkeyDate(todayStr, 1)
          ? '📅 Görev yarına ertelendi.'
          : `📅 Görev ${targetDueDate} tarihine taşındı.`;

    return NextResponse.json({
      success: true,
      message: mitDowngraded
        ? `${baseMsg} (Hedef günde 3 MIT kotası dolu olduğu için odak işareti kaldırıldı.)`
        : baseMsg,
      data: {
        task_id: taskId,
        due_date: targetDueDate,
        is_mit: nextIsMit,
        mit_downgraded: mitDowngraded,
        ...(syncedBlocks.syncedCount > 0 ? { synced_time_blocks: syncedBlocks.updatedBlockIds } : {})
      }
    });
  }

  if (action === 'skip_occurrence') {
    const taskId = String(body.task_id || '').trim();
    if (!taskId) {
      return NextResponse.json({ success: false, error: 'Görev ID girilmedi.' }, { status: 400 });
    }

    const existing = (await db.select().from(tasks).where(
      and(
        eq(tasks.id, taskId),
        getVisibleTasksWhere(userId, familyId)
      )
    ).limit(1))[0];

    if (!existing) {
      return NextResponse.json({ success: false, error: 'Görev bulunamadı veya yetkisiz erişim.' }, { status: 404 });
    }

    if (existing.status === 'completed') {
      return NextResponse.json({ success: false, error: 'Tamamlanmış görev atlanamaz.' }, { status: 400 });
    }

    if (!existing.recurrence || existing.recurrence === 'none') {
      return NextResponse.json({ success: false, error: 'Bu görev yinelenen bir rutin değil.' }, { status: 400 });
    }

    const todayStr = getTodayTurkeyDate();
    // Gecikmiş bir rutin atlandığında yarına değil bugüne çekilir; bugünkü/gelecekteki rutin atlandığında sonraki periyoda geçer
    const nextDueDate =
      existing.due_date && existing.due_date < todayStr
        ? todayStr
        : calculateNextRecurrenceDate(
            existing.due_date || todayStr,
            existing.recurrence as TaskRecurrence,
            existing.recurrence_rule_json
          );
    if (!nextDueDate) {
      return NextResponse.json({ success: false, error: 'Sonraki rutin tarihi hesaplanamadı.' }, { status: 400 });
    }

    let nextIsMit = Number(existing.is_mit) === 1 ? 1 : 0;
    let mitDowngraded = false;

    if (nextIsMit === 1 && nextDueDate !== existing.due_date) {
      const visibleTasks = await db.select({
        id: tasks.id,
        is_mit: tasks.is_mit,
        status: tasks.status,
        due_date: tasks.due_date
      }).from(tasks).where(getVisibleTasksWhere(userId, familyId));

      const mitCheck = validateMitConstraint(visibleTasks, nextDueDate, taskId);
      if (!mitCheck.allowed) {
        nextIsMit = 0;
        mitDowngraded = true;
      }
    }

    const resetSubtasks = parseSubtasks(existing.subtasks_json).map(s => ({ ...s, is_completed: false }));

    await db.update(tasks).set({
      due_date: nextDueDate,
      is_mit: nextIsMit,
      focus_started_at: null,
      subtasks_json: JSON.stringify(resetSubtasks),
      updated_at: nowISO
    }).where(and(eq(tasks.id, taskId), getVisibleTasksWhere(userId, familyId)));

    const syncedBlocks = await rescheduleTimeBlocksForTasks({
      userId,
      familyId,
      taskIds: [taskId],
      targetDate: nextDueDate,
      nowISO
    });

    const baseMsg = `⏭️ Bu tekrar atlandı, sonraki tarih: ${nextDueDate}`;

    return NextResponse.json({
      success: true,
      message: mitDowngraded
        ? `${baseMsg} (Hedef günde 3 MIT kotası dolu olduğu için odak işareti kaldırıldı.)`
        : baseMsg,
      data: {
        task_id: taskId,
        due_date: nextDueDate,
        is_mit: nextIsMit,
        mit_downgraded: mitDowngraded,
        ...(syncedBlocks.syncedCount > 0 ? { synced_time_blocks: syncedBlocks.updatedBlockIds } : {})
      }
    });
  }

  // reschedule_overdue
  const todayStr = getTodayTurkeyDate();
  const parsedTarget = body.target_date !== undefined
    ? resolveRescheduleTargetDate(body.target_date, todayStr)
    : { valid: true, dueDate: todayStr };
  const targetDate = parsedTarget.valid ? parsedTarget.dueDate : null;

  if (!targetDate) {
    return NextResponse.json({ success: false, error: 'Geçersiz hedef erteleme tarihi.' }, { status: 400 });
  }

  const visibleTasks = await db.select().from(tasks).where(getVisibleTasksWhere(userId, familyId));
  const requestedIds = Array.isArray(body.task_ids)
    ? new Set(body.task_ids.map((id: unknown) => String(id || '').trim()).filter(Boolean))
    : null;

  const overdueCandidates = visibleTasks.filter(t => {
    if (t.status === 'completed' || !t.due_date || t.due_date >= todayStr) return false;
    if (requestedIds && !requestedIds.has(t.id)) return false;
    return true;
  });

  if (overdueCandidates.length === 0) {
    return NextResponse.json({
      success: true,
      message: 'Ertelenecek gecikmiş görev bulunamadı.',
      data: { updated_count: 0, downgraded_mit_count: 0, target_date: targetDate }
    });
  }

  const candidateIdSet = new Set(overdueCandidates.map(t => t.id));
  const existingTargetMitCount = visibleTasks.filter(t =>
    !candidateIdSet.has(t.id)
    && t.status !== 'completed'
    && Number(t.is_mit) === 1
    && (!t.due_date || t.due_date === targetDate)
  ).length;

  let remainingMitSlots = Math.max(0, 3 - existingTargetMitCount);
  const sortedCandidates = sortTasksForDisplay(overdueCandidates as unknown as TaskItem[], 'today');
  const keepMitIds: string[] = [];
  const downgradeMitIds: string[] = [];

  for (const cand of sortedCandidates) {
    if (Number(cand.is_mit) === 1) {
      if (remainingMitSlots > 0) {
        keepMitIds.push(cand.id);
        remainingMitSlots -= 1;
      } else {
        downgradeMitIds.push(cand.id);
      }
    } else {
      keepMitIds.push(cand.id);
    }
  }

  if (keepMitIds.length > 0) {
    await db.update(tasks).set({
      due_date: targetDate,
      updated_at: nowISO
    }).where(and(inArray(tasks.id, keepMitIds), getVisibleTasksWhere(userId, familyId)));
  }

  if (downgradeMitIds.length > 0) {
    await db.update(tasks).set({
      due_date: targetDate,
      is_mit: 0,
      updated_at: nowISO
    }).where(and(inArray(tasks.id, downgradeMitIds), getVisibleTasksWhere(userId, familyId)));
  }

  const syncedBlocks = await rescheduleTimeBlocksForTasks({
    userId,
    familyId,
    taskIds: overdueCandidates.map(t => t.id),
    targetDate,
    nowISO
  });

  return NextResponse.json({
    success: true,
    message: downgradeMitIds.length > 0
      ? `☀️ ${overdueCandidates.length} gecikmiş görev bugüne alındı (${downgradeMitIds.length} görevde MIT kotası nedeniyle odak kaldırıldı).`
      : `☀️ ${overdueCandidates.length} gecikmiş görev bugüne alındı!`,
    data: {
      updated_count: overdueCandidates.length,
      downgraded_mit_count: downgradeMitIds.length,
      target_date: targetDate,
      ...(syncedBlocks.syncedCount > 0 ? { synced_time_blocks: syncedBlocks.updatedBlockIds } : {})
    }
  });
}
