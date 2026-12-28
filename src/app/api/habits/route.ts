import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { habits, habitLogs, timeBlocks } from '@/db/schema';
import { eq, and, gte, asc, or } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import { diffTurkeyCalendarDays, getTodayTurkeyDate, shiftTurkeyDate } from '@/lib/date-utils';
import { computeHabitStats, computeHabitSummaryAndBadges, HabitItem, HabitLogItem } from '@/lib/habits-engine';
import { syncLinkedHabitsForDate, AutoLinkedHabitModule } from '@/lib/events';
import { syncTasksFromHabitToggle, cleanupDeletedHabitFromTasks } from '@/lib/task-habit-sync';

const VALID_TARGET_TYPES = new Set(['boolean', 'numeric', 'timer']);
const VALID_FREQUENCY_TYPES = new Set(['daily', 'specific_days', 'flexible_weekly']);
const VALID_TIME_OF_DAY = new Set(['morning', 'afternoon', 'evening', 'all_day']);
const VALID_LINKED_MODULES = new Set(['reading', 'workout', 'water', 'calorie_limit']);

function isValidTurkeyDateStr(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && diffTurkeyCalendarDays(value, value) !== null;
}

export async function GET(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url, 'http://localhost');
    const todayTr = getTodayTurkeyDate();
    const rawDate = (searchParams.get('date') || '').trim();
    const selectedDate = isValidTurkeyDateStr(rawDate) ? rawDate : todayTr;
    const sinceDate = shiftTurkeyDate(todayTr, -120);

    const userHabits = await db
      .select()
      .from(habits)
      .where(eq(habits.user_id, user.id))
      .orderBy(asc(habits.sort_order), asc(habits.created_at));

    const autoModules = Array.from(
      new Set(
        userHabits
          .filter((h) => h.is_archived === 0 && ['reading', 'workout', 'water'].includes(String(h.linked_module || '')))
          .map((h) => h.linked_module as AutoLinkedHabitModule)
      )
    );
    if (autoModules.length > 0) {
      await Promise.all(
        autoModules.map((mod) => syncLinkedHabitsForDate(user.id, mod, selectedDate, { onlyAutoOrHigher: true }))
      );
    }

    const recentLogs = await db
      .select()
      .from(habitLogs)
      .where(
        and(
          eq(habitLogs.user_id, user.id),
          or(gte(habitLogs.date, sinceDate), eq(habitLogs.date, selectedDate))
        )
      );

    const typedHabits = userHabits as HabitItem[];
    const typedLogs = recentLogs as HabitLogItem[];

    const statsByHabit: Record<string, ReturnType<typeof computeHabitStats>> = {};
    const selectedDateLogs: Record<string, HabitLogItem> = {};

    for (const h of typedHabits) {
      statsByHabit[h.id] = computeHabitStats(h, typedLogs, todayTr);
    }
    for (const log of typedLogs) {
      if (log.date === selectedDate) {
        selectedDateLogs[log.habit_id] = log;
      }
    }

    const { healthScore, badges } = computeHabitSummaryAndBadges(typedHabits, statsByHabit);

    return NextResponse.json({
      success: true,
      data: {
        selectedDate,
        todayTr,
        habits: typedHabits,
        statsByHabit,
        selectedDateLogs,
        healthScore,
        badges
      }
    });
  } catch (error: unknown) {
    console.error('Habits GET Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const body = await req.json();
    const { action = 'create' } = body;
    const now = new Date().toISOString();
    const todayTr = getTodayTurkeyDate();
    const familyId = user.family_id || `fam-${user.id}`;

    if (action === 'create') {
      const cleanTitle = typeof body.title === 'string' ? body.title.trim() : '';
      if (!cleanTitle) {
        return NextResponse.json({ success: false, error: 'Alışkanlık adı zorunludur.' }, { status: 400 });
      }
      const targetType = ['boolean', 'numeric', 'timer'].includes(body.target_type) ? body.target_type : 'boolean';
      const targetValue = targetType === 'boolean' ? 1 : Math.max(1, Number(body.target_value) || 1);
      const frequencyType = ['daily', 'specific_days', 'flexible_weekly'].includes(body.frequency_type) ? body.frequency_type : 'daily';
      const weeklyTarget = Math.max(1, Math.min(7, parseInt(body.weekly_target_count, 10) || (frequencyType === 'flexible_weekly' ? 3 : 7)));
      const timeOfDay = ['morning', 'afternoon', 'evening', 'all_day'].includes(body.time_of_day) ? body.time_of_day : 'all_day';
      const linkedModule = ['reading', 'workout', 'water', 'calorie_limit'].includes(body.linked_module) ? body.linked_module : null;
      const daysJson = Array.isArray(body.frequency_days) ? JSON.stringify(body.frequency_days) : '[]';

      const cleanCategory =
        typeof body.category === 'string' && body.category.trim()
          ? body.category.trim().slice(0, 40)
          : 'Genel';

      const id = `hab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await db.insert(habits).values({
        id,
        user_id: user.id,
        family_id: familyId,
        title: cleanTitle,
        description: typeof body.description === 'string' ? body.description.trim() : '',
        category: cleanCategory,
        color: body.color || '#10B981',
        icon: body.icon || 'check',
        target_type: targetType,
        target_value: targetValue,
        unit_label: typeof body.unit_label === 'string' && body.unit_label.trim() ? body.unit_label.trim() : (targetType === 'timer' ? 'dk' : 'kez'),
        frequency_type: frequencyType,
        frequency_days_json: daysJson,
        weekly_target_count: weeklyTarget,
        time_of_day: timeOfDay,
        linked_module: linkedModule,
        is_archived: 0,
        sort_order: 0,
        created_at: now,
        updated_at: now
      });

      if (linkedModule && ['reading', 'workout', 'water'].includes(linkedModule)) {
        await syncLinkedHabitsForDate(user.id, linkedModule as AutoLinkedHabitModule, todayTr, { onlyAutoOrHigher: true });
      }

      return NextResponse.json({ success: true, message: `🔁 "${cleanTitle}" alışkanlığı oluşturuldu!` });
    }

    const habitId = body.habit_id || body.id;
    if (!habitId || typeof habitId !== 'string') {
      return NextResponse.json({ success: false, error: 'Alışkanlık ID gereklidir.' }, { status: 400 });
    }

    // OWASP BOLA: Yalnızca kendi alışkanlığına müdahale edebilir
    const targetHabit = (
      await db.select().from(habits).where(and(eq(habits.id, habitId), eq(habits.user_id, user.id))).limit(1)
    )[0];

    if (!targetHabit) {
      return NextResponse.json({ success: false, error: 'Alışkanlık bulunamadı veya yetkiniz yok.' }, { status: 404 });
    }

    if (action === 'toggle_log' || action === 'increment_log') {
      const targetDate = isValidTurkeyDateStr(body.date) ? body.date : todayTr;
      const existingLog = (
        await db.select().from(habitLogs).where(and(eq(habitLogs.habit_id, habitId), eq(habitLogs.date, targetDate))).limit(1)
      )[0];

      if (action === 'toggle_log') {
        const nextCompleted = existingLog && existingLog.is_completed === 1 ? 0 : 1;
        const nextValue = nextCompleted === 1 ? targetHabit.target_value : 0;

        if (existingLog) {
          const nextId = String(existingLog.id || '').startsWith('hlog-auto-')
            ? `hlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
            : existingLog.id;
          await db
            .update(habitLogs)
            .set({ id: nextId, is_completed: nextCompleted, value: nextValue, updated_at: now })
            .where(eq(habitLogs.id, existingLog.id));
        } else {
          await db.insert(habitLogs).values({
            id: `hlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            habit_id: habitId,
            user_id: user.id,
            date: targetDate,
            value: nextValue,
            is_completed: nextCompleted,
            created_at: now,
            updated_at: now
          });
        }

        await db
          .update(timeBlocks)
          .set({ is_completed: nextCompleted, updated_at: now })
          .where(and(eq(timeBlocks.user_id, user.id), eq(timeBlocks.linked_habit_id, habitId), eq(timeBlocks.date, targetDate)));

        let taskSyncResult: Awaited<ReturnType<typeof syncTasksFromHabitToggle>> | null = null;
        try {
          taskSyncResult = await syncTasksFromHabitToggle({
            userId: user.id,
            familyId,
            habitId,
            completed: nextCompleted === 1,
            targetDate,
            todayTr,
            nowISO: now
          });
        } catch (syncErr) {
          console.error('Habit->Task toggle sync error:', syncErr);
        }

        const syncedTaskNote =
          taskSyncResult && taskSyncResult.updatedTaskIds.length > 0
            ? ` (${taskSyncResult.updatedTaskIds.length} bağlı görev güncellendi)`
            : '';

        return NextResponse.json({
          success: true,
          message:
            (nextCompleted === 1 ? `✅ "${targetHabit.title}" tamamlandı!` : `↩️ "${targetHabit.title}" geri alındı.`) +
            syncedTaskNote,
          ...(taskSyncResult && taskSyncResult.updatedTaskIds.length > 0 ? { synced_tasks: taskSyncResult } : {})
        });
      }

      // increment_log
      const delta = Number(body.delta ?? 1);
      if (!Number.isFinite(delta) || Math.abs(delta) > 100_000) {
        return NextResponse.json(
          { success: false, error: 'Geçersiz artış/azalış miktarı.' },
          { status: 400 }
        );
      }
      const currVal = existingLog ? Number(existingLog.value || 0) : 0;
      const nextVal = Math.max(0, Math.round((currVal + delta) * 100) / 100);
      const nextCompleted = nextVal >= targetHabit.target_value ? 1 : 0;

      if (existingLog) {
        const nextId = String(existingLog.id || '').startsWith('hlog-auto-')
          ? `hlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
          : existingLog.id;
        await db
          .update(habitLogs)
          .set({ id: nextId, value: nextVal, is_completed: nextCompleted, updated_at: now })
          .where(eq(habitLogs.id, existingLog.id));
      } else {
        await db.insert(habitLogs).values({
          id: `hlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          habit_id: habitId,
          user_id: user.id,
          date: targetDate,
          value: nextVal,
          is_completed: nextCompleted,
          created_at: now,
          updated_at: now
        });
      }

      await db
        .update(timeBlocks)
        .set({ is_completed: nextCompleted, updated_at: now })
        .where(and(eq(timeBlocks.user_id, user.id), eq(timeBlocks.linked_habit_id, habitId), eq(timeBlocks.date, targetDate)));

      const prevCompleted = existingLog ? Number(existingLog.is_completed || 0) : 0;
      let taskSyncResult: Awaited<ReturnType<typeof syncTasksFromHabitToggle>> | null = null;
      if (nextCompleted !== prevCompleted) {
        try {
          taskSyncResult = await syncTasksFromHabitToggle({
            userId: user.id,
            familyId,
            habitId,
            completed: nextCompleted === 1,
            targetDate,
            todayTr,
            nowISO: now
          });
        } catch (syncErr) {
          console.error('Habit->Task increment sync error:', syncErr);
        }
      }

      const syncedTaskNote =
        taskSyncResult && taskSyncResult.updatedTaskIds.length > 0
          ? ` (${taskSyncResult.updatedTaskIds.length} bağlı görev güncellendi)`
          : '';

      return NextResponse.json({
        success: true,
        message:
          (nextCompleted === 1
            ? `🎯 "${targetHabit.title}" günlük hedefine ulaştı!`
            : `📈 "${targetHabit.title}": ${nextVal} / ${targetHabit.target_value} ${targetHabit.unit_label}`) +
          syncedTaskNote,
        ...(taskSyncResult && taskSyncResult.updatedTaskIds.length > 0 ? { synced_tasks: taskSyncResult } : {})
      });
    }

    if (action === 'archive') {
      const nextArchived = targetHabit.is_archived === 1 ? 0 : 1;
      await db.update(habits).set({ is_archived: nextArchived, updated_at: now }).where(eq(habits.id, habitId));
      return NextResponse.json({
        success: true,
        message: nextArchived === 1 ? '📦 Alışkanlık arşivlendi.' : '✅ Alışkanlık tekrar aktifleştirildi.'
      });
    }

    if (action === 'update') {
      const cleanTitle = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : targetHabit.title;
      const nextCategory =
        typeof body.category === 'string' && body.category.trim()
          ? body.category.trim().slice(0, 40)
          : targetHabit.category;
      const nextTargetType =
        body.target_type !== undefined
          ? (VALID_TARGET_TYPES.has(String(body.target_type)) ? String(body.target_type) : null)
          : targetHabit.target_type;
      if (!nextTargetType) {
        return NextResponse.json({ success: false, error: 'Geçersiz hedef türü.' }, { status: 400 });
      }
      const nextFrequencyType =
        body.frequency_type !== undefined
          ? (VALID_FREQUENCY_TYPES.has(String(body.frequency_type)) ? String(body.frequency_type) : null)
          : targetHabit.frequency_type;
      if (!nextFrequencyType) {
        return NextResponse.json({ success: false, error: 'Geçersiz tekrar sıklığı.' }, { status: 400 });
      }
      const nextTimeOfDay =
        body.time_of_day !== undefined
          ? (VALID_TIME_OF_DAY.has(String(body.time_of_day)) ? String(body.time_of_day) : null)
          : targetHabit.time_of_day;
      if (!nextTimeOfDay) {
        return NextResponse.json({ success: false, error: 'Geçersiz gün içi zaman dilimi.' }, { status: 400 });
      }
      const rawLinkedModule =
        body.linked_module !== undefined
          ? (body.linked_module ? String(body.linked_module).trim() : null)
          : targetHabit.linked_module;
      if (rawLinkedModule && !VALID_LINKED_MODULES.has(rawLinkedModule)) {
        return NextResponse.json({ success: false, error: 'Geçersiz bağlı modül seçimi.' }, { status: 400 });
      }
      const nextTargetValue =
        nextTargetType === 'boolean'
          ? 1
          : body.target_value !== undefined
            ? Math.max(1, Number(body.target_value) || 1)
            : targetHabit.target_value;

      await db
        .update(habits)
        .set({
          title: cleanTitle,
          description: body.description !== undefined ? String(body.description) : targetHabit.description,
          category: nextCategory,
          color: body.color || targetHabit.color,
          icon: body.icon || targetHabit.icon,
          target_type: nextTargetType,
          target_value: nextTargetValue,
          unit_label: body.unit_label || targetHabit.unit_label,
          frequency_type: nextFrequencyType,
          frequency_days_json: Array.isArray(body.frequency_days) ? JSON.stringify(body.frequency_days) : targetHabit.frequency_days_json,
          weekly_target_count: body.weekly_target_count !== undefined ? Math.max(1, Math.min(7, Number(body.weekly_target_count) || 3)) : targetHabit.weekly_target_count,
          time_of_day: nextTimeOfDay,
          linked_module: rawLinkedModule,
          updated_at: now
        })
        .where(eq(habits.id, habitId));

      if (rawLinkedModule && ['reading', 'workout', 'water'].includes(rawLinkedModule)) {
        await syncLinkedHabitsForDate(user.id, rawLinkedModule as AutoLinkedHabitModule, todayTr, { onlyAutoOrHigher: true });
      }

      return NextResponse.json({ success: true, message: `✅ "${cleanTitle}" güncellendi.` });
    }

    if (action === 'delete') {
      await db.delete(habitLogs).where(eq(habitLogs.habit_id, habitId));
      await db.delete(habits).where(eq(habits.id, habitId));
      try {
        await cleanupDeletedHabitFromTasks(user.id, habitId, now, familyId);
      } catch (cleanupErr) {
        console.error('Habit delete task cleanup error:', cleanupErr);
      }
      return NextResponse.json({ success: true, message: '🗑️ Alışkanlık silindi.' });
    }

    return NextResponse.json({ success: false, error: 'Geçersiz işlem.' }, { status: 400 });
  } catch (error: unknown) {
    console.error('Habits POST Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
