import { NextResponse } from 'next/server';
import { db } from '@/db';
import { tasks } from '@/db/schema';
import { eq, and, ne } from 'drizzle-orm';
import {
  parseSubtasks,
  validateMitConstraint,
  computeFocusElapsedMinutes,
  normalizeFocusDurationMinutes
} from '@/lib/tasks-engine';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import {
  syncHabitFromTaskToggle,
  type LinkedHabitSyncResult
} from '@/lib/task-habit-sync';
import { syncTimeBlocksFromTaskToggle } from '@/lib/task-timeblock-sync';
import {
  getVisibleTasksWhere,
  notifyTaskCompleted,
  resolveRescheduleTargetDate,
  spawnNextRecurringTask,
  type TaskActionBody
} from '../helpers';

export async function handleFocusAction(params: {
  action: 'start_focus' | 'pause_focus' | 'complete_focus';
  body: TaskActionBody;
  userId: string;
  familyId: string;
  nowISO: string;
}): Promise<NextResponse> {
  const { action, body, userId, familyId, nowISO } = params;

  if (action === 'start_focus') {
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
      return NextResponse.json({ success: false, error: 'Görev bulunamadı.' }, { status: 404 });
    }

    if (existing.status === 'completed' && !body.reopen_if_completed) {
      return NextResponse.json({ success: false, error: 'Tamamlanmış görevde odak sayacı başlatılamaz.' }, { status: 400 });
    }

    if (existing.status === 'completed' && Number(existing.is_mit) === 1) {
      const visibleTasks = await db.select({
        id: tasks.id,
        is_mit: tasks.is_mit,
        status: tasks.status,
        due_date: tasks.due_date
      }).from(tasks).where(getVisibleTasksWhere(userId, familyId));

      const mitCheck = validateMitConstraint(visibleTasks, existing.due_date, taskId);
      if (!mitCheck.allowed) {
        return NextResponse.json({
          success: false,
          error: 'Bu gün için 3 aktif odak görevi (MIT) zaten dolu. Görevi yeniden açmadan önce bir odağı tamamlayın veya çıkarın.'
        }, { status: 400 });
      }
    }

    const plannedMinutes = normalizeFocusDurationMinutes(
      body.duration_minutes ?? existing.focus_planned_minutes ?? 25
    );
    const nowDate = new Date(nowISO);

    // Görünür diğer in_progress görevi varsa kısmi süresini kaydedip beklemeye al (aynı anda tek aktif sayaç)
    const otherRunningTasks = await db.select().from(tasks).where(
      and(
        getVisibleTasksWhere(userId, familyId),
        eq(tasks.status, 'in_progress'),
        ne(tasks.id, taskId)
      )
    );

    for (const other of otherRunningTasks) {
      const added = computeFocusElapsedMinutes(other.focus_started_at, other.focus_planned_minutes, nowDate);
      await db.update(tasks).set({
        status: 'pending',
        focus_started_at: null,
        focus_logged_minutes: (other.focus_logged_minutes ?? 0) + added,
        updated_at: nowISO
      }).where(eq(tasks.id, other.id));
    }

    // Aynı görev zaten odaktaysa önceki kısmi süreyi biriktirip yeniden başlat
    const currentSelfAdded = existing.status === 'in_progress'
      ? computeFocusElapsedMinutes(existing.focus_started_at, existing.focus_planned_minutes, nowDate)
      : 0;
    const nextSelfLogged = (existing.focus_logged_minutes ?? 0) + currentSelfAdded;

    await db.update(tasks).set({
      status: 'in_progress',
      ...(existing.status === 'completed' ? { completed_at: null } : {}),
      focus_started_at: nowISO,
      focus_planned_minutes: plannedMinutes,
      focus_logged_minutes: nextSelfLogged,
      updated_at: nowISO
    }).where(and(eq(tasks.id, taskId), getVisibleTasksWhere(userId, familyId)));

    return NextResponse.json({
      success: true,
      message: `⏱️ ${plannedMinutes} dakikalık odak seansı başladı!`,
      data: {
        task_id: taskId,
        status: 'in_progress',
        focus_started_at: nowISO,
        focus_planned_minutes: plannedMinutes,
        focus_logged_minutes: nextSelfLogged
      }
    });
  }

  // pause_focus | complete_focus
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
    return NextResponse.json({ success: false, error: 'Görev bulunamadı.' }, { status: 404 });
  }

  const addedMinutes = computeFocusElapsedMinutes(
    existing.focus_started_at,
    existing.focus_planned_minutes,
    new Date(nowISO)
  );
  const nextLoggedMinutes = (existing.focus_logged_minutes ?? 0) + addedMinutes;
  const shouldCompleteTask = action === 'complete_focus' && Boolean(body.complete_task);
  const nextStatus = existing.status === 'completed' || shouldCompleteTask ? 'completed' : 'pending';

  const todayStr = getTodayTurkeyDate();
  let nextDueDate = existing.due_date;
  let nextIsMit = Number(existing.is_mit) === 1 ? 1 : 0;
  if (action === 'pause_focus' && body.due_date !== undefined) {
    const parsedTarget = resolveRescheduleTargetDate(body.due_date, todayStr);
    if (!parsedTarget.valid) {
      return NextResponse.json({ success: false, error: 'Geçersiz hedef erteleme tarihi.' }, { status: 400 });
    }
    nextDueDate = parsedTarget.dueDate;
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
      }
    }
  }

  await db.update(tasks).set({
    status: nextStatus,
    ...(shouldCompleteTask && existing.status !== 'completed' ? { completed_at: nowISO } : {}),
    ...(action === 'pause_focus' && body.due_date !== undefined
      ? { due_date: nextDueDate, is_mit: nextIsMit }
      : {}),
    focus_started_at: null,
    focus_logged_minutes: nextLoggedMinutes,
    updated_at: nowISO
  }).where(and(eq(tasks.id, taskId), getVisibleTasksWhere(userId, familyId)));

  const spawnedNextTask = shouldCompleteTask && existing.status !== 'completed'
    ? await spawnNextRecurringTask(existing, userId, familyId, nowISO)
    : null;
  const followUpAction = shouldCompleteTask && existing.status !== 'completed'
    ? await notifyTaskCompleted(existing, nextLoggedMinutes, nowISO, userId, familyId)
    : null;

  const syncedHabits: LinkedHabitSyncResult[] = [];
  if (shouldCompleteTask && existing.status !== 'completed') {
    const focusHabitIds = new Set<string>();
    if (existing.linked_habit_id) focusHabitIds.add(existing.linked_habit_id);
    for (const st of parseSubtasks(existing.subtasks_json)) {
      if (st.linked_habit_id && !st.is_completed) focusHabitIds.add(st.linked_habit_id);
    }
    for (const hid of focusHabitIds) {
      const synced = await syncHabitFromTaskToggle({
        userId,
        habitId: hid,
        completed: true,
        focusMinutes: addedMinutes > 0 ? addedMinutes : nextLoggedMinutes,
        nowISO
      });
      if (synced) syncedHabits.push(synced);
    }
  }

  const syncedTimeBlocks =
    shouldCompleteTask && existing.status !== 'completed'
      ? await syncTimeBlocksFromTaskToggle({
          userId,
          familyId,
          taskId,
          completed: true,
          nowISO
        })
      : { syncedCount: 0, updatedBlockIds: [] as string[] };

  let message = '⏸️ Odak sayacı duraklatıldı.';
  if (shouldCompleteTask) {
    message = addedMinutes > 0
      ? `🎉 Görev ve +${addedMinutes} dk odak seansı tamamlandı!`
      : '🎉 Görev tamamlandı!';
  } else if (action === 'complete_focus') {
    message = addedMinutes > 0
      ? `✅ Odak seansı kaydedildi (+${addedMinutes} dk).`
      : '✅ Odak seansı kapatıldı.';
  } else if (addedMinutes > 0) {
    message = `⏸️ Odak duraklatıldı (+${addedMinutes} dk kaydedildi).`;
  }

  return NextResponse.json({
    success: true,
    message: syncedHabits.length > 0
      ? `${message} (🔁 ${syncedHabits.map((h) => h.title).join(', ')} güncellendi)`
      : message,
    data: {
      task_id: taskId,
      status: nextStatus,
      ...(syncedTimeBlocks.syncedCount > 0 ? { synced_time_blocks: syncedTimeBlocks.updatedBlockIds } : {}),
      added_minutes: addedMinutes,
      focus_logged_minutes: nextLoggedMinutes,
      spawned_next_task: spawnedNextTask,
      ...(syncedHabits.length > 0 ? { synced_habits: syncedHabits } : {}),
      ...(followUpAction ? { follow_up_action: followUpAction } : {})
    }
  });
}
