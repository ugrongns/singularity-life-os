import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { db, initDatabase } from '@/db';
import { timeBlocks, tasks, books, habits, habitLogs, users, familyMembers } from '@/db/schema';
import { and, asc, desc, eq, gte, inArray, lte, ne, or } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import { diffTurkeyCalendarDays, getTodayTurkeyDate } from '@/lib/date-utils';
import {
  expandRecurrenceDatesInRange,
  formatRecurrenceLabel,
  type TaskRecurrence,
} from '@/lib/tasks-engine';
import {
  findNextAvailableSlot,
  formatMinutesToTime,
  getTimeBlockCategoryMeta,
  parseTimeToMinutes,
} from '@/lib/time-blocks-engine';
import {
  buildTimeBlockNotesFromTask,
  syncTaskFromTimeBlockToggle,
  type LinkedTaskSyncResult,
} from '@/lib/task-timeblock-sync';

function isValidTurkeyDateStr(dateStr: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateStr) && diffTurkeyCalendarDays(dateStr, dateStr) !== null;
}

function getVisibleTimeBlocksCondition(userId: string, familyId: string) {
  return or(
    eq(timeBlocks.user_id, userId),
    and(eq(timeBlocks.family_id, familyId), eq(timeBlocks.is_family_shared, 1))
  );
}

function getVisibleTasksCondition(userId: string, familyId: string) {
  return or(
    eq(tasks.user_id, userId),
    and(eq(tasks.family_id, familyId), eq(tasks.is_family_shared, 1))
  );
}

function getVisibleBooksCondition(userId: string, familyId: string) {
  return or(
    eq(books.user_id, userId),
    and(eq(books.family_id, familyId), eq(books.is_family_shared, 1))
  );
}

async function verifyLinkedEntitiesOwnership(
  userId: string,
  familyId: string,
  links: {
    linked_task_id?: string | null;
    linked_book_id?: string | null;
    linked_habit_id?: string | null;
  }
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (links.linked_task_id) {
    const [task] = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(eq(tasks.id, links.linked_task_id), getVisibleTasksCondition(userId, familyId)))
      .limit(1);
    if (!task) {
      return { ok: false, error: 'Bağlanmak istenen görev bulunamadı veya erişim yetkiniz yok.' };
    }
  }

  if (links.linked_book_id) {
    const [book] = await db
      .select({ id: books.id })
      .from(books)
      .where(and(eq(books.id, links.linked_book_id), getVisibleBooksCondition(userId, familyId)))
      .limit(1);
    if (!book) {
      return { ok: false, error: 'Bağlanmak istenen kitap bulunamadı veya erişim yetkiniz yok.' };
    }
  }

  if (links.linked_habit_id) {
    const [habit] = await db
      .select({ id: habits.id })
      .from(habits)
      .where(and(eq(habits.id, links.linked_habit_id), eq(habits.user_id, userId)))
      .limit(1);
    if (!habit) {
      return { ok: false, error: 'Bağlanmak istenen alışkanlık bulunamadı veya erişim yetkiniz yok.' };
    }
  }

  return { ok: true };
}

async function resolveQuickScheduleSlot(
  userId: string,
  familyId: string,
  date: string,
  preferredStart: string,
  preferredEnd: string,
  autoSlot: boolean
): Promise<{ start_time: string; end_time: string; shifted: boolean; has_conflict: boolean }> {
  const prefStartMin = parseTimeToMinutes(preferredStart);
  const prefEndMin = parseTimeToMinutes(preferredEnd);
  const duration = Math.max(5, prefEndMin - prefStartMin);

  let safeDayBlocks: Array<{ start_time: string; end_time: string }> = [];
  try {
    const dayBlocks = await db
      .select({ start_time: timeBlocks.start_time, end_time: timeBlocks.end_time })
      .from(timeBlocks)
      .where(and(getVisibleTimeBlocksCondition(userId, familyId), eq(timeBlocks.date, date)));
    if (Array.isArray(dayBlocks)) {
      safeDayBlocks = dayBlocks;
    }
  } catch {
    safeDayBlocks = [];
  }

  const overlapsAny = (s: number, e: number) =>
    safeDayBlocks.some((b) => {
      const bs = parseTimeToMinutes(b.start_time);
      const be = parseTimeToMinutes(b.end_time);
      return bs >= 0 && be > bs && s < be && e > bs;
    });

  if (!autoSlot) {
    return {
      start_time: preferredStart,
      end_time: preferredEnd,
      shifted: false,
      has_conflict: overlapsAny(prefStartMin, prefEndMin),
    };
  }

  const slot = findNextAvailableSlot(safeDayBlocks, preferredStart, duration);
  const slotStartMin = parseTimeToMinutes(slot.start_time);
  const slotEndMin = parseTimeToMinutes(slot.end_time);
  return {
    ...slot,
    has_conflict: overlapsAny(slotStartMin, slotEndMin),
  };
}

export async function GET(req: NextRequest) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const familyId = user.family_id || `fam-${user.id}`;
    const today = getTodayTurkeyDate();
    const { searchParams } = new URL(req.url);
    const rawFrom = (searchParams.get('from') || '').trim();
    const rawTo = (searchParams.get('to') || '').trim();
    const from = isValidTurkeyDateStr(rawFrom) ? rawFrom : today;
    const to = isValidTurkeyDateStr(rawTo) ? rawTo : from;

    const [blockRows, pendingTasks, activeBooks, activeHabits, familyUserRows, familyMemberRows] =
      await Promise.all([
        db
          .select()
          .from(timeBlocks)
          .where(
            and(
              getVisibleTimeBlocksCondition(user.id, familyId),
              gte(timeBlocks.date, from),
              lte(timeBlocks.date, to)
            )
          )
          .orderBy(asc(timeBlocks.date), asc(timeBlocks.start_time)),
        db
          .select({
            id: tasks.id,
            title: tasks.title,
            priority: tasks.priority,
            due_date: tasks.due_date,
            due_time: tasks.due_time,
            focus_planned_minutes: tasks.focus_planned_minutes,
            recurrence: tasks.recurrence,
            recurrence_rule_json: tasks.recurrence_rule_json,
            recurrence_end_date: tasks.recurrence_end_date,
            recurrence_limit: tasks.recurrence_limit,
            recurrence_count: tasks.recurrence_count,
          })
          .from(tasks)
          .where(
            and(
              getVisibleTasksCondition(user.id, familyId),
              ne(tasks.status, 'completed')
            )
          )
          .orderBy(desc(tasks.updated_at))
          .limit(80),
        db
          .select({
            id: books.id,
            title: books.title,
            author: books.author,
            current_page: books.current_page,
            total_pages: books.total_pages,
          })
          .from(books)
          .where(
            and(
              getVisibleBooksCondition(user.id, familyId),
              eq(books.status, 'reading')
            )
          )
          .limit(20),
        db
          .select({
            id: habits.id,
            title: habits.title,
            icon: habits.icon,
            color: habits.color,
          })
          .from(habits)
          .where(and(eq(habits.user_id, user.id), eq(habits.is_archived, 0)))
          .limit(25),
        db
          .select({
            id: users.id,
            full_name: users.full_name,
            username: users.username,
            avatar_emoji: users.avatar_emoji,
          })
          .from(users)
          .where(or(eq(users.family_id, familyId), eq(users.id, user.id))),
        db
          .select({
            user_id: familyMembers.user_id,
            name: familyMembers.name,
            avatar: familyMembers.avatar,
          })
          .from(familyMembers)
          .where(eq(familyMembers.family_id, familyId)),
      ]);

    const ownerMap = new Map<string, { name: string; avatar: string }>();
    for (const u of familyUserRows ?? []) {
      const displayName = (u.full_name || u.username || '').trim();
      if (u.id && displayName) {
        ownerMap.set(u.id, { name: displayName, avatar: u.avatar_emoji || '👤' });
      }
    }
    for (const m of familyMemberRows ?? []) {
      if (m.user_id && m.name && !ownerMap.has(m.user_id)) {
        ownerMap.set(m.user_id, { name: m.name, avatar: m.avatar || '👤' });
      }
    }
    if (!ownerMap.has(user.id)) {
      const fallbackName = (user.full_name || user.username || '').trim();
      if (fallbackName) {
        ownerMap.set(user.id, { name: fallbackName, avatar: user.avatar_emoji || '👤' });
      }
    }

    const taskById = new Map((pendingTasks ?? []).map((t) => [t.id, t]));
    const pendingTaskIds = (pendingTasks ?? []).map((t) => t.id);

    // Bekleyen görevlere bağlı tüm görünür zaman bloklarını çek (hem planlandı durumu hem periyodik projeksiyon için)
    let linkedTaskBlockRows: Array<typeof timeBlocks.$inferSelect> = [];
    if (pendingTaskIds.length > 0) {
      try {
        const fetched = await db
          .select()
          .from(timeBlocks)
          .where(
            and(
              getVisibleTimeBlocksCondition(user.id, familyId),
              inArray(timeBlocks.linked_task_id, pendingTaskIds)
            )
          )
          .orderBy(asc(timeBlocks.date), asc(timeBlocks.start_time));
        if (Array.isArray(fetched)) {
          linkedTaskBlockRows = fetched;
        }
      } catch {
        linkedTaskBlockRows = [];
      }
    }

    const linkedBlockByTaskId = new Map<string, typeof timeBlocks.$inferSelect>();
    for (const lb of linkedTaskBlockRows) {
      if (!lb.linked_task_id) continue;
      const existing = linkedBlockByTaskId.get(lb.linked_task_id);
      if (!existing || lb.user_id === user.id) {
        linkedBlockByTaskId.set(lb.linked_task_id, lb);
      }
    }

    const realTaskDateKeys = new Set<string>();
    const enrichedRealBlocks = (blockRows ?? []).map((b) => {
      const owner = ownerMap.get(b.user_id);
      const linkedTask = b.linked_task_id ? taskById.get(b.linked_task_id) : undefined;
      if (b.linked_task_id) {
        realTaskDateKeys.add(`${b.linked_task_id}|${b.date}`);
      }
      const isRecurringTask = Boolean(linkedTask?.recurrence && linkedTask.recurrence !== 'none');
      return {
        ...b,
        owner_name: owner?.name || null,
        owner_avatar: owner?.avatar || null,
        is_virtual: false,
        recurrence: isRecurringTask ? linkedTask!.recurrence : null,
        recurrence_label: isRecurringTask
          ? formatRecurrenceLabel(linkedTask!.recurrence, linkedTask!.recurrence_rule_json, { short: true })
          : null,
      };
    });

    // Periyodik görevlerin görünür tarih aralığındaki (from..to) sanal zaman bloğu projeksiyonu
    const virtualBlocks: Array<typeof enrichedRealBlocks[number] & { source_block_id: string }> = [];
    for (const task of pendingTasks ?? []) {
      if (!task.recurrence || task.recurrence === 'none') continue;
      const anchorBlock = linkedBlockByTaskId.get(task.id);
      if (!anchorBlock) continue; // Yalnızca zaman bloklamaya eklenmiş görevler projekte edilir

      const anchorDate =
        task.due_date && isValidTurkeyDateStr(task.due_date) ? task.due_date : anchorBlock.date;
      const projectedDates = expandRecurrenceDatesInRange({
        anchorDate,
        recurrence: task.recurrence as TaskRecurrence,
        recurrenceRule: task.recurrence_rule_json,
        recurrenceEndDate: task.recurrence_end_date,
        recurrenceLimit: task.recurrence_limit,
        currentCount: task.recurrence_count,
        rangeStart: from,
        rangeEnd: to,
        includeAnchor: true,
      });

      const owner = ownerMap.get(anchorBlock.user_id);
      const recurrenceLabel = formatRecurrenceLabel(task.recurrence, task.recurrence_rule_json, {
        short: true,
      });

      for (const dateStr of projectedDates) {
        if (realTaskDateKeys.has(`${task.id}|${dateStr}`)) continue;
        virtualBlocks.push({
          ...anchorBlock,
          id: `vtb-${task.id}-${dateStr}`,
          title: task.title,
          date: dateStr,
          is_completed: 0,
          owner_name: owner?.name || null,
          owner_avatar: owner?.avatar || null,
          is_virtual: true,
          source_block_id: anchorBlock.id,
          recurrence: task.recurrence,
          recurrence_label: recurrenceLabel,
        });
      }
    }

    const enrichedBlocks = [...enrichedRealBlocks, ...virtualBlocks].sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return parseTimeToMinutes(a.start_time) - parseTimeToMinutes(b.start_time);
    });

    const enrichedPendingTasks = (pendingTasks ?? []).map((t) => {
      const lb = linkedBlockByTaskId.get(t.id);
      const isRec = Boolean(t.recurrence && t.recurrence !== 'none');
      return {
        ...t,
        is_scheduled: Boolean(lb),
        scheduled_block: lb
          ? { id: lb.id, date: lb.date, start_time: lb.start_time, end_time: lb.end_time }
          : null,
        recurrence_label: isRec
          ? formatRecurrenceLabel(t.recurrence, t.recurrence_rule_json, { short: true })
          : null,
      };
    });

    return NextResponse.json({
      success: true,
      data: {
        blocks: enrichedBlocks,
        unscheduledTasks: enrichedPendingTasks,
        activeBooks,
        activeHabits,
      },
    });
  } catch (err) {
    console.error('TimeBlocks GET error:', err);
    return NextResponse.json(
      { success: false, error: 'Zaman blokları yüklenemedi.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const familyId = user.family_id || `fam-${user.id}`;
    const body = await req.json();
    const action = String(body.action || 'create');
    const now = new Date().toISOString();

    if (action === 'create') {
      const title = String(body.title || '').trim();
      const date = String(body.date || getTodayTurkeyDate()).trim();
      const startTime = String(body.start_time || '09:00').trim();
      const endTime = String(body.end_time || '10:00').trim();
      const category = String(body.category || 'deep_work').trim();

      if (!title) {
        return NextResponse.json({ success: false, error: 'Başlık zorunludur.' }, { status: 400 });
      }
      if (!isValidTurkeyDateStr(date)) {
        return NextResponse.json(
          { success: false, error: 'Geçersiz tarih formatı (YYYY-AA-GG bekleniyor).' },
          { status: 400 }
        );
      }
      const startMin = parseTimeToMinutes(startTime);
      const endMin = parseTimeToMinutes(endTime);
      if (startMin < 0 || endMin <= startMin) {
        return NextResponse.json(
          { success: false, error: 'Bitiş saati başlangıç saatinden sonra olmalıdır.' },
          { status: 400 }
        );
      }

      const linkedTaskId = body.linked_task_id ? String(body.linked_task_id).trim() : null;
      const linkedBookId = body.linked_book_id ? String(body.linked_book_id).trim() : null;
      const linkedHabitId = body.linked_habit_id ? String(body.linked_habit_id).trim() : null;

      const linkCheck = await verifyLinkedEntitiesOwnership(user.id, familyId, {
        linked_task_id: linkedTaskId,
        linked_book_id: linkedBookId,
        linked_habit_id: linkedHabitId,
      });
      if (!linkCheck.ok) {
        return NextResponse.json({ success: false, error: linkCheck.error }, { status: 403 });
      }

      const meta = getTimeBlockCategoryMeta(category);
      const isShared = body.is_family_shared ? 1 : 0;
      const newBlock = {
        id: crypto.randomUUID(),
        user_id: user.id,
        family_id: isShared ? familyId : null,
        title,
        category: meta.id,
        date,
        start_time: startTime,
        end_time: endTime,
        color: String(body.color || meta.color),
        is_completed: 0,
        is_family_shared: isShared,
        linked_task_id: linkedTaskId,
        linked_book_id: linkedBookId,
        linked_habit_id: linkedHabitId,
        notes: body.notes ? String(body.notes) : null,
        created_at: now,
        updated_at: now,
      };

      await db.insert(timeBlocks).values(newBlock);
      return NextResponse.json({ success: true, data: newBlock });
    }

    if (action === 'update') {
      const id = String(body.id || '').trim();
      if (!id) {
        return NextResponse.json({ success: false, error: 'Blok ID zorunludur.' }, { status: 400 });
      }

      const [existing] = await db
        .select()
        .from(timeBlocks)
        .where(and(eq(timeBlocks.id, id), eq(timeBlocks.user_id, user.id)));

      if (!existing) {
        return NextResponse.json(
          { success: false, error: 'Blok bulunamadı veya düzenleme yetkiniz yok.' },
          { status: 404 }
        );
      }

      const nextDate = body.date !== undefined ? String(body.date).trim() : existing.date;
      if (!isValidTurkeyDateStr(nextDate)) {
        return NextResponse.json(
          { success: false, error: 'Geçersiz tarih formatı (YYYY-AA-GG bekleniyor).' },
          { status: 400 }
        );
      }

      const nextStart =
        body.start_time !== undefined ? String(body.start_time).trim() : existing.start_time;
      const nextEnd =
        body.end_time !== undefined ? String(body.end_time).trim() : existing.end_time;
      const startMin = parseTimeToMinutes(nextStart);
      const endMin = parseTimeToMinutes(nextEnd);
      if (startMin < 0 || endMin <= startMin) {
        return NextResponse.json(
          { success: false, error: 'Geçersiz saat aralığı.' },
          { status: 400 }
        );
      }

      const nextLinkedTaskId =
        body.linked_task_id !== undefined
          ? body.linked_task_id
            ? String(body.linked_task_id).trim()
            : null
          : existing.linked_task_id;
      const nextLinkedBookId =
        body.linked_book_id !== undefined
          ? body.linked_book_id
            ? String(body.linked_book_id).trim()
            : null
          : existing.linked_book_id;
      const nextLinkedHabitId =
        body.linked_habit_id !== undefined
          ? body.linked_habit_id
            ? String(body.linked_habit_id).trim()
            : null
          : existing.linked_habit_id;

      const linksToVerify: {
        linked_task_id?: string | null;
        linked_book_id?: string | null;
        linked_habit_id?: string | null;
      } = {};
      if (body.linked_task_id !== undefined && nextLinkedTaskId !== existing.linked_task_id) {
        linksToVerify.linked_task_id = nextLinkedTaskId;
      }
      if (body.linked_book_id !== undefined && nextLinkedBookId !== existing.linked_book_id) {
        linksToVerify.linked_book_id = nextLinkedBookId;
      }
      if (body.linked_habit_id !== undefined && nextLinkedHabitId !== existing.linked_habit_id) {
        linksToVerify.linked_habit_id = nextLinkedHabitId;
      }

      const linkCheck = await verifyLinkedEntitiesOwnership(user.id, familyId, linksToVerify);
      if (!linkCheck.ok) {
        return NextResponse.json({ success: false, error: linkCheck.error }, { status: 403 });
      }

      const nextShared =
        body.is_family_shared !== undefined
          ? body.is_family_shared
            ? 1
            : 0
          : existing.is_family_shared;

      const nextCatMeta =
        body.category !== undefined
          ? getTimeBlockCategoryMeta(String(body.category))
          : getTimeBlockCategoryMeta(existing.category);

      const updated = {
        title:
          body.title !== undefined
            ? String(body.title).trim() || existing.title
            : existing.title,
        category: nextCatMeta.id,
        date: nextDate,
        start_time: nextStart,
        end_time: nextEnd,
        color:
          body.color !== undefined
            ? String(body.color)
            : body.category !== undefined
            ? nextCatMeta.color
            : existing.color,
        is_family_shared: nextShared,
        family_id: nextShared ? familyId : null,
        linked_task_id: nextLinkedTaskId,
        linked_book_id: nextLinkedBookId,
        linked_habit_id: nextLinkedHabitId,
        notes:
          body.notes !== undefined
            ? body.notes
              ? String(body.notes)
              : null
            : existing.notes,
        updated_at: now,
      };

      await db
        .update(timeBlocks)
        .set(updated)
        .where(and(eq(timeBlocks.id, id), eq(timeBlocks.user_id, user.id)));

      return NextResponse.json({ success: true, data: { ...existing, ...updated } });
    }

    if (action === 'toggle_complete') {
      const id = String(body.id || '').trim();
      if (!id) {
        return NextResponse.json({ success: false, error: 'Blok ID zorunludur.' }, { status: 400 });
      }

      const [existing] = await db
        .select()
        .from(timeBlocks)
        .where(and(eq(timeBlocks.id, id), getVisibleTimeBlocksCondition(user.id, familyId)));

      if (!existing) {
        return NextResponse.json({ success: false, error: 'Blok bulunamadı.' }, { status: 404 });
      }

      const nextCompleted = existing.is_completed === 1 ? 0 : 1;
      await db
        .update(timeBlocks)
        .set({ is_completed: nextCompleted, updated_at: now })
        .where(and(eq(timeBlocks.id, id), getVisibleTimeBlocksCondition(user.id, familyId)));

      let syncedHabit = false;
      if (existing.linked_habit_id) {
        const [linkedHabit] = await db
          .select()
          .from(habits)
          .where(and(eq(habits.id, existing.linked_habit_id), eq(habits.user_id, user.id)))
          .limit(1);

        // Otomatik modül (Okuma/Spor/Su/Kalori) bağlı sayısal alışkanlıklar kendi modülünden beslenir;
        // diğer alışkanlıklarda (örn. Öğle Namazı, Backtest) zaman bloğu ile alışkanlık kaydı senkronize edilir.
        const isAutoNumericModule =
          Boolean(linkedHabit?.linked_module) && linkedHabit?.target_type !== 'boolean';

        if (linkedHabit && !isAutoNumericModule) {
          const [existingLog] = await db
            .select()
            .from(habitLogs)
            .where(and(eq(habitLogs.habit_id, linkedHabit.id), eq(habitLogs.date, existing.date)))
            .limit(1);

          const targetVal = Math.max(1, Number(linkedHabit.target_value || 1));
          if (nextCompleted === 1) {
            if (existingLog) {
              const nextVal = Math.max(Number(existingLog.value || 0), targetVal);
              await db
                .update(habitLogs)
                .set({ is_completed: 1, value: nextVal, updated_at: now })
                .where(eq(habitLogs.id, existingLog.id));
            } else {
              await db.insert(habitLogs).values({
                id: `hlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                habit_id: linkedHabit.id,
                user_id: user.id,
                date: existing.date,
                value: targetVal,
                is_completed: 1,
                created_at: now,
                updated_at: now,
              });
            }
          } else if (existingLog) {
            await db
              .update(habitLogs)
              .set({ is_completed: 0, value: 0, updated_at: now })
              .where(eq(habitLogs.id, existingLog.id));
          }
          syncedHabit = true;
        }
      }

      let syncedTask: LinkedTaskSyncResult | null = null;
      if (existing.linked_task_id) {
        const skipHabitIds =
          syncedHabit && existing.linked_habit_id
            ? new Set([existing.linked_habit_id])
            : undefined;
        syncedTask = await syncTaskFromTimeBlockToggle({
          userId: user.id,
          familyId,
          taskId: existing.linked_task_id,
          completed: nextCompleted === 1,
          nowISO: now,
          skipHabitIds,
        });
      }

      return NextResponse.json({
        success: true,
        syncedHabit,
        syncedTask,
        data: { ...existing, is_completed: nextCompleted, updated_at: now },
      });
    }

    if (action === 'delete') {
      const id = String(body.id || '').trim();
      if (!id) {
        return NextResponse.json({ success: false, error: 'Blok ID zorunludur.' }, { status: 400 });
      }

      const [existing] = await db
        .select({ id: timeBlocks.id })
        .from(timeBlocks)
        .where(and(eq(timeBlocks.id, id), eq(timeBlocks.user_id, user.id)));

      if (!existing) {
        return NextResponse.json(
          { success: false, error: 'Blok bulunamadı veya silme yetkiniz yok.' },
          { status: 404 }
        );
      }

      await db
        .delete(timeBlocks)
        .where(and(eq(timeBlocks.id, id), eq(timeBlocks.user_id, user.id)));

      return NextResponse.json({ success: true });
    }

    if (action === 'schedule_from_task') {
      const taskId = String(body.task_id || '').trim();
      const date = String(body.date || getTodayTurkeyDate()).trim();
      const hasExplicitStart = typeof body.start_time === 'string' && body.start_time.trim().length > 0;
      const hasExplicitEnd = typeof body.end_time === 'string' && body.end_time.trim().length > 0;
      const autoSlot = body.auto_slot !== false;

      if (!taskId) {
        return NextResponse.json({ success: false, error: 'Görev ID zorunludur.' }, { status: 400 });
      }
      if (!isValidTurkeyDateStr(date)) {
        return NextResponse.json({ success: false, error: 'Geçersiz tarih formatı.' }, { status: 400 });
      }
      if (hasExplicitStart && hasExplicitEnd) {
        const expStartMin = parseTimeToMinutes(String(body.start_time).trim());
        const expEndMin = parseTimeToMinutes(String(body.end_time).trim());
        if (expStartMin < 0 || expEndMin <= expStartMin) {
          return NextResponse.json(
            { success: false, error: 'Bitiş saati başlangıç saatinden sonra olmalıdır.' },
            { status: 400 }
          );
        }
      }

      const [task] = await db
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, taskId), getVisibleTasksCondition(user.id, familyId)));

      if (!task) {
        return NextResponse.json({ success: false, error: 'Görev bulunamadı.' }, { status: 404 });
      }

      // Aynı görev için zaten zaman bloğu varsa saat/süre değiştirmeden bilgi uyarısı dön
      const [existingLinked] = await db
        .select()
        .from(timeBlocks)
        .where(
          and(
            eq(timeBlocks.linked_task_id, task.id),
            eq(timeBlocks.user_id, user.id)
          )
        )
        .limit(1);

      if (existingLinked) {
        return NextResponse.json({
          success: true,
          already_scheduled: true,
          shifted: false,
          data: existingLinked,
          message: `Bu görev zaten ${existingLinked.date} ${existingLinked.start_time}–${existingLinked.end_time} aralığında zaman bloklamaya eklendi.`,
        });
      }

      const hasTaskDueTime =
        typeof task.due_time === 'string' && /^\d{2}:\d{2}$/.test(task.due_time.trim());
      const taskDueTime = hasTaskDueTime ? task.due_time!.trim() : '10:00';
      const taskPlannedRaw = Number(task.focus_planned_minutes);
      const defaultDurationMinutes =
        Number.isFinite(taskPlannedRaw) && taskPlannedRaw > 0
          ? Math.min(480, Math.max(5, Math.round(taskPlannedRaw)))
          : 60;

      const startTime = hasExplicitStart ? String(body.start_time).trim() : taskDueTime;
      const startMin = parseTimeToMinutes(startTime);
      const endTime = hasExplicitEnd
        ? String(body.end_time).trim()
        : formatMinutesToTime(Math.min(24 * 60 - 1, Math.max(0, startMin) + defaultDurationMinutes));
      const endMin = parseTimeToMinutes(endTime);
      if (startMin < 0 || endMin <= startMin) {
        return NextResponse.json(
          { success: false, error: 'Bitiş saati başlangıç saatinden sonra olmalıdır.' },
          { status: 400 }
        );
      }

      // Görevde başlangıç saati tanımlıysa (veya istekte açık saat verildiyse) saat/süre asla kaydırılmaz
      const effectiveAutoSlot = !hasTaskDueTime && !hasExplicitStart && autoSlot;
      const slot = await resolveQuickScheduleSlot(
        user.id,
        familyId,
        date,
        startTime,
        endTime,
        effectiveAutoSlot
      );

      const taskNotes = buildTimeBlockNotesFromTask({
        description: task.description,
        subtasksJson: task.subtasks_json,
      });

      const newBlock = {
        id: crypto.randomUUID(),
        user_id: user.id,
        family_id: null,
        title: task.title,
        category: 'deep_work',
        date,
        start_time: slot.start_time,
        end_time: slot.end_time,
        color: '#3B82F6',
        is_completed: 0,
        is_family_shared: 0,
        linked_task_id: task.id,
        linked_book_id: null,
        linked_habit_id: null,
        notes: taskNotes,
        created_at: now,
        updated_at: now,
      };

      await db.insert(timeBlocks).values(newBlock);
      const isRecurring = Boolean(task.recurrence && task.recurrence !== 'none');
      return NextResponse.json({
        success: true,
        already_scheduled: false,
        data: newBlock,
        shifted: slot.shifted,
        has_conflict: slot.has_conflict,
        is_recurring: isRecurring,
      });
    }

    if (action === 'schedule_from_book') {
      const bookId = String(body.book_id || '').trim();
      const date = String(body.date || getTodayTurkeyDate()).trim();
      const startTime = String(body.start_time || '21:00').trim();
      const endTime = String(body.end_time || '21:45').trim();
      const autoSlot = body.auto_slot !== false;

      if (!bookId) {
        return NextResponse.json({ success: false, error: 'Kitap ID zorunludur.' }, { status: 400 });
      }
      if (!isValidTurkeyDateStr(date)) {
        return NextResponse.json({ success: false, error: 'Geçersiz tarih formatı.' }, { status: 400 });
      }
      const startMin = parseTimeToMinutes(startTime);
      const endMin = parseTimeToMinutes(endTime);
      if (startMin < 0 || endMin <= startMin) {
        return NextResponse.json(
          { success: false, error: 'Bitiş saati başlangıç saatinden sonra olmalıdır.' },
          { status: 400 }
        );
      }

      const [book] = await db
        .select()
        .from(books)
        .where(and(eq(books.id, bookId), getVisibleBooksCondition(user.id, familyId)));

      if (!book) {
        return NextResponse.json({ success: false, error: 'Kitap bulunamadı.' }, { status: 404 });
      }

      const slot = await resolveQuickScheduleSlot(
        user.id,
        familyId,
        date,
        startTime,
        endTime,
        autoSlot
      );

      const newBlock = {
        id: crypto.randomUUID(),
        user_id: user.id,
        family_id: null,
        title: `Okuma: ${book.title}`,
        category: 'reading',
        date,
        start_time: slot.start_time,
        end_time: slot.end_time,
        color: '#F59E0B',
        is_completed: 0,
        is_family_shared: 0,
        linked_task_id: null,
        linked_book_id: book.id,
        linked_habit_id: null,
        notes: book.author ? `Yazar: ${book.author}` : null,
        created_at: now,
        updated_at: now,
      };

      await db.insert(timeBlocks).values(newBlock);
      return NextResponse.json({ success: true, data: newBlock, shifted: slot.shifted });
    }

    if (action === 'schedule_from_habit') {
      const habitId = String(body.habit_id || '').trim();
      const date = String(body.date || getTodayTurkeyDate()).trim();
      const startTime = String(body.start_time || '08:00').trim();
      const endTime = String(body.end_time || '08:30').trim();
      const autoSlot = body.auto_slot !== false;

      if (!habitId) {
        return NextResponse.json(
          { success: false, error: 'Alışkanlık ID zorunludur.' },
          { status: 400 }
        );
      }
      if (!isValidTurkeyDateStr(date)) {
        return NextResponse.json({ success: false, error: 'Geçersiz tarih formatı.' }, { status: 400 });
      }
      const startMin = parseTimeToMinutes(startTime);
      const endMin = parseTimeToMinutes(endTime);
      if (startMin < 0 || endMin <= startMin) {
        return NextResponse.json(
          { success: false, error: 'Bitiş saati başlangıç saatinden sonra olmalıdır.' },
          { status: 400 }
        );
      }

      const [habit] = await db
        .select()
        .from(habits)
        .where(and(eq(habits.id, habitId), eq(habits.user_id, user.id)));

      if (!habit) {
        return NextResponse.json(
          { success: false, error: 'Alışkanlık bulunamadı.' },
          { status: 404 }
        );
      }

      const slot = await resolveQuickScheduleSlot(
        user.id,
        familyId,
        date,
        startTime,
        endTime,
        autoSlot
      );

      const newBlock = {
        id: crypto.randomUUID(),
        user_id: user.id,
        family_id: null,
        title: `Rutin: ${habit.title}`,
        category: 'personal',
        date,
        start_time: slot.start_time,
        end_time: slot.end_time,
        color: habit.color || '#06B6D4',
        is_completed: 0,
        is_family_shared: 0,
        linked_task_id: null,
        linked_book_id: null,
        linked_habit_id: habit.id,
        notes: null,
        created_at: now,
        updated_at: now,
      };

      await db.insert(timeBlocks).values(newBlock);
      return NextResponse.json({ success: true, data: newBlock, shifted: slot.shifted });
    }

    return NextResponse.json({ success: false, error: 'Geçersiz işlem.' }, { status: 400 });
  } catch (err) {
    console.error('TimeBlocks POST error:', err);
    return NextResponse.json(
      { success: false, error: 'Zaman bloğu işlemi başarısız oldu.' },
      { status: 500 }
    );
  }
}
