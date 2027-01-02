import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import {
  tasks,
  timeBlocks,
  familyMembers,
  recurringBills,
  walletsAccounts,
  vehicles,
  vehicleLegalReminders,
  homeMaintenanceRecords,
  digitalVaultItems,
  transactions,
  categories
} from '@/db/schema';
import { eq, and, or, inArray, desc, sql } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import {
  TaskItem,
  TaskStatus,
  TaskPriority,
  TaskPillar,
  TaskRecurrence,
  CrossModuleAction,
  Subtask,
  parseSubtasks,
  calculateSubtaskProgress,
  resolveSubtaskDrivenStatus,
  summarizeTodayMit,
  validateMitConstraint,
  filterTasksByView,
  sortTasksForDisplay,
  computeFocusElapsedMinutes,
  generateCrossModuleActionItems
} from '@/lib/tasks-engine';
import { getTodayTurkeyDate, diffTurkeyCalendarDays, parseTurkeyCalendarDate } from '@/lib/date-utils';
import { calculateBillSchedule, calculateCreditCardSchedule } from '@/lib/bill-schedule';
import {
  validateOwnedHabitIds,
  syncHabitFromTaskToggle,
  type LinkedHabitSyncResult
} from '@/lib/task-habit-sync';
import {
  syncTimeBlocksFromTaskToggle,
  upsertTimeBlockForTask
} from '@/lib/task-timeblock-sync';
import {
  type TaskRow,
  getVisibleTasksWhere,
  notifyTaskCompleted,
  validateAssignedMemberInFamily,
  normalizeSubtasksInput,
  normalizeValidatedTaskFields,
  resolveRescheduleTargetDate,
  spawnNextRecurringTask
} from './helpers';
import { handleScheduleAction } from './handlers/schedule';
import { handleFocusAction } from './handlers/focus';
import { handleImportCrossModuleAction } from './handlers/cross-module';

export async function GET(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }

    const userId = user.id;
    const familyId = user.family_id || `fam-${userId}`;
    const today = new Date();
    const todayStr = getTodayTurkeyDate(today); // Vercel UTC çalışır; görev günü Europe/Istanbul'a göre belirlenir

    const { searchParams } = new URL(req.url);
    const view = searchParams.get('view') || 'all';
    const filter = searchParams.get('filter') || 'all'; // 'all', 'personal', 'family'
    const pillarParam = searchParams.get('pillar');
    const memberParam = searchParams.get('member_id');
    const includeBridge = searchParams.get('include_bridge') !== 'false';

    // 1. Aile Üyelerini Haritala (Avatar ve İsim Eşleştirmesi için; tarihsel görevlerde pasif üyelerin adı korunur)
    const membersList = await db.select().from(familyMembers).where(eq(familyMembers.family_id, familyId));
    const membersMap = new Map(membersList.map(m => [m.id, { name: m.name, avatar: m.avatar || '👤' }]));
    const activeMembers = membersList.filter(m => Number(m.is_active ?? 1) === 1);

    // 2. Görevleri Çek (OWASP BOLA)
    const rawTasks = await db.select().from(tasks)
      .where(getVisibleTasksWhere(userId, familyId))
      .orderBy(desc(tasks.is_mit), desc(tasks.created_at));

    // 3. Görevleri Zenginleştir
    const enrichedTasks: TaskItem[] = rawTasks.map(t => {
      const subtasks = parseSubtasks(t.subtasks_json);
      const subtasks_progress = calculateSubtaskProgress(subtasks);
      const memberInfo = t.assigned_member_id ? membersMap.get(t.assigned_member_id) : null;

      return {
        id: t.id,
        title: t.title,
        description: t.description,
        status: (t.status as TaskStatus) || 'pending',
        priority: (t.priority as TaskPriority) || 'medium',
        pillar: (t.pillar as TaskPillar) || 'general',
        is_mit: t.is_mit ?? 0,
        start_date: t.start_date ?? null,
        due_date: t.due_date,
        due_time: t.due_time,
        recurrence: (t.recurrence as TaskRecurrence) || 'none',
        recurrence_rule_json: t.recurrence_rule_json ?? null,
        recurrence_end_date: t.recurrence_end_date ?? null,
        recurrence_limit: t.recurrence_limit ?? null,
        recurrence_count: t.recurrence_count ?? 1,
        scheduled_time_block: null,
        subtasks_json: t.subtasks_json,
        subtasks,
        subtasks_progress,
        linked_habit_id: t.linked_habit_id ?? null,
        is_family_shared: t.is_family_shared ?? 0,
        assigned_member_id: t.assigned_member_id,
        assigned_member_name: memberInfo?.name || null,
        assigned_member_avatar: memberInfo?.avatar || null,
        source_module: t.source_module,
        source_ref_id: t.source_ref_id,
        completed_at: t.completed_at,
        focus_started_at: t.focus_started_at || null,
        focus_planned_minutes: t.focus_planned_minutes ?? null,
        focus_logged_minutes: t.focus_logged_minutes ?? 0,
        user_id: t.user_id,
        family_id: t.family_id,
        created_at: t.created_at,
        updated_at: t.updated_at
      };
    });

    // 4. Görünüm ve Filtreleri Uygula
    let filteredList = filterTasksByView(enrichedTasks, view, todayStr);

    if (filter === 'personal') {
      filteredList = filteredList.filter(t => t.is_family_shared === 0);
    } else if (filter === 'family') {
      filteredList = filteredList.filter(t => t.is_family_shared === 1);
    }

    if (pillarParam && pillarParam !== 'all') {
      filteredList = filteredList.filter(t => t.pillar === pillarParam);
    }

    if (memberParam && memberParam !== 'all') {
      filteredList = filteredList.filter(t => t.assigned_member_id === memberParam);
    }

    filteredList = sortTasksForDisplay(filteredList, view);

    // 5. Günlük MIT Özeti Hesapla (Tek kaynak: tasks-engine)
    const { activeMitCount, completedMitCount, maxMit } = summarizeTodayMit(enrichedTasks, todayStr);

    // 6. Modüller Arası Aksiyon Köprüsü (Cross-Module Action Bridge)
    let crossModuleActions: CrossModuleAction[] = [];
    if (includeBridge) try {
      const [billsData, accountsData, vehiclesData, homeMaintData, vaultData] = await Promise.all([
        db.select().from(recurringBills).where(
          and(
            eq(recurringBills.status, 'active'),
            familyId
              ? or(eq(recurringBills.user_id, userId), eq(recurringBills.family_id, familyId))
              : eq(recurringBills.user_id, userId)
          )
        ),
        db.select().from(walletsAccounts).where(
          and(
            eq(walletsAccounts.is_active, 1),
            familyId
              ? or(
                  eq(walletsAccounts.user_id, userId),
                  and(eq(walletsAccounts.family_id, familyId), eq(walletsAccounts.is_family_shared, 1)),
                  and(eq(walletsAccounts.family_id, familyId), sql`${walletsAccounts.user_id} IS NULL`)
                )
              : eq(walletsAccounts.user_id, userId)
          )
        ),
        db.select().from(vehicles).where(
          and(
            eq(vehicles.is_active, 1),
            familyId
              ? or(
                  eq(vehicles.user_id, userId),
                  and(eq(vehicles.family_id, familyId), eq(vehicles.is_family_shared, 1))
                )
              : eq(vehicles.user_id, userId)
          )
        ),
        db.select().from(homeMaintenanceRecords).where(
          familyId
            ? or(eq(homeMaintenanceRecords.user_id, userId), eq(homeMaintenanceRecords.family_id, familyId))
            : eq(homeMaintenanceRecords.user_id, userId)
        ),
        db.select({
          id: digitalVaultItems.id,
          title: digitalVaultItems.title,
          type: digitalVaultItems.type,
          expiry_date: digitalVaultItems.expiry_date,
          is_family_shared: digitalVaultItems.is_family_shared
        }).from(digitalVaultItems).where(
          familyId
            ? or(
                eq(digitalVaultItems.user_id, userId),
                and(eq(digitalVaultItems.family_id, familyId), eq(digitalVaultItems.is_family_shared, 1))
              )
            : eq(digitalVaultItems.user_id, userId)
        )
      ]);

      // Kredi Kartı Ekstre Kontrolü
      const ccAccounts = accountsData.filter(a => a.type === 'credit_card' && (a.balance || 0) > 0 && a.due_day);
      const ccIds = ccAccounts.map(a => a.id);
      const [cardTxs, taskCategories] = ccIds.length > 0
        ? await Promise.all([
            db.select({
              wallet_id: transactions.wallet_id,
              amount: transactions.amount,
              transaction_date: transactions.transaction_date,
              is_installment: transactions.is_installment,
              merchant: transactions.merchant,
              notes: transactions.notes,
              category_id: transactions.category_id
            }).from(transactions).where(inArray(transactions.wallet_id, ccIds)),
            familyId
              ? db.select({ id: categories.id, type: categories.type })
                  .from(categories)
                  .where(eq(categories.family_id, familyId))
              : Promise.resolve([])
          ])
        : [[], []];

      const taskCategoryTypeMap = new Map(taskCategories.map(c => [c.id, c.type]));

      const turkeyToday = parseTurkeyCalendarDate(todayStr);

      const parsedCC = ccAccounts.map(acc => {
        const txsForCard = cardTxs
          .filter(t => t.wallet_id === acc.id)
          .map(t => ({
            amount: t.amount,
            transaction_date: t.transaction_date,
            is_installment: t.is_installment,
            merchant: t.merchant,
            notes: t.notes,
            categoryType: t.category_id ? taskCategoryTypeMap.get(t.category_id) || null : null
          }));
        const sched = calculateCreditCardSchedule(acc, txsForCard, turkeyToday);
        return {
          id: acc.id,
          name: acc.name,
          balance: acc.balance || 0,
          closed_statement_debt: sched.closed_statement_debt,
          overdue_amount: sched.overdue_amount,
          days_until_due: sched.days_until_due,
          next_due_date: sched.is_overdue ? sched.last_due_date : sched.next_due_date,
          is_overdue: sched.is_overdue,
          days_overdue: sched.days_overdue,
          is_family_shared: acc.is_family_shared ?? 0
        };
      });

      // Fatura Tarih Kontrolü (monthly/quarterly/yearly periyotlarına göre Türkiye takvim günü)
      const parsedBills = billsData.flatMap(b => {
        const sched = calculateBillSchedule(b, turkeyToday);
        const dueMonth = sched.next_due_date.slice(0, 7);
        if (b.last_paid_month && b.last_paid_month >= dueMonth) {
          return [];
        }
        return [{
          id: b.id,
          name: b.name,
          amount: b.amount || 0,
          due_day: b.due_day,
          due_date: sched.next_due_date,
          days_left: sched.days_left
        }];
      });

      // Araç Yasal Hatırlatıcılar
      const vIds = vehiclesData.map(v => v.id);
      const legals = vIds.length > 0
        ? await db.select().from(vehicleLegalReminders).where(
            and(
              eq(vehicleLegalReminders.is_completed, 0),
              inArray(vehicleLegalReminders.vehicle_id, vIds)
            )
          )
        : [];
      const parsedVehicles = legals.flatMap(l => {
        const daysLeft = diffTurkeyCalendarDays(l.due_date, todayStr);
        if (daysLeft === null) return [];
        const matchedV = vehiclesData.find(v => v.id === l.vehicle_id);
        return [{
          id: l.id,
          type: l.type,
          due_date: l.due_date,
          days_left: daysLeft,
          plate: matchedV?.plate,
          is_family_shared: matchedV?.is_family_shared ?? 1
        }];
      });

      // Ev Bakımları
      const parsedHome = homeMaintData.flatMap(h => {
        const daysLeft = diffTurkeyCalendarDays(h.next_due_date, todayStr);
        if (daysLeft === null && h.status !== 'warning') return [];
        return [{
          id: h.id,
          title: h.title,
          next_due_date: h.next_due_date,
          days_left: daysLeft ?? 0,
          status: h.status
        }];
      });

      // Kasa Evrakları
      const parsedVault = vaultData.flatMap(v => {
        if (!v.expiry_date) return [];
        const daysLeft = diffTurkeyCalendarDays(v.expiry_date, todayStr);
        if (daysLeft === null) return [];
        return [{
          id: v.id,
          title: v.title,
          expiry_date: v.expiry_date,
          days_left: daysLeft,
          type: v.type,
          is_family_shared: v.is_family_shared ?? 0
        }];
      });

      crossModuleActions = generateCrossModuleActionItems({
        bills: parsedBills,
        creditCards: parsedCC,
        vehicles: parsedVehicles,
        homeMaintenance: parsedHome,
        vaultItems: parsedVault,
        existingTasks: rawTasks,
        todayStr
      });
    } catch (cmErr) {
      console.warn('Cross-module bridge generation notice:', cmErr);
    }

    // 7. Bağlı Zaman Bloğu Özetini Ekle (Görev kartında "Zaman bloklamada" durumu için)
    if (enrichedTasks.length > 0) {
      try {
        const taskIds = enrichedTasks.map(t => t.id);
        const visibleBlocksWhere = familyId
          ? or(
              eq(timeBlocks.user_id, userId),
              and(eq(timeBlocks.family_id, familyId), eq(timeBlocks.is_family_shared, 1))
            )
          : eq(timeBlocks.user_id, userId);
        const linkedBlocks = await db
          .select({
            id: timeBlocks.id,
            linked_task_id: timeBlocks.linked_task_id,
            date: timeBlocks.date,
            start_time: timeBlocks.start_time,
            end_time: timeBlocks.end_time,
            user_id: timeBlocks.user_id
          })
          .from(timeBlocks)
          .where(and(inArray(timeBlocks.linked_task_id, taskIds), visibleBlocksWhere));

        if (Array.isArray(linkedBlocks) && linkedBlocks.length > 0) {
          const blockByTask = new Map<string, { id: string; date: string; start_time: string; end_time: string }>();
          for (const b of linkedBlocks) {
            if (!b.linked_task_id) continue;
            const prev = blockByTask.get(b.linked_task_id);
            // Kullanıcının kendi bloğu veya en yakın tarihli blok öncelikli
            if (!prev || b.user_id === userId) {
              blockByTask.set(b.linked_task_id, {
                id: b.id,
                date: b.date,
                start_time: b.start_time,
                end_time: b.end_time
              });
            }
          }
          for (const item of enrichedTasks) {
            item.scheduled_time_block = blockByTask.get(item.id) ?? null;
          }
        }
      } catch {
        // Opsiyonel görsel zenginleştirme — ana görev listesini engellemez
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        tasks: filteredList,
        totalCount: enrichedTasks.length,
        mitSummary: {
          activeMitCount,
          completedMitCount,
          maxMit
        },
        crossModuleActions,
        members: activeMembers.map(m => ({ id: m.id, name: m.name, avatar: m.avatar || '👤' }))
      }
    });
  } catch (error: unknown) {
    console.error('Tasks GET error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error, 'Görevler alınamadı.') }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }

    const userId = user.id;
    const familyId = user.family_id || `fam-${userId}`;
    const body = await req.json().catch(() => ({}));
    const action = body.action || 'create';
    const nowISO = new Date().toISOString();

    // ==========================================
    // 1. GÖREV OLUŞTURMA (action: create)
    // ==========================================
    if (action === 'create') {
      const title = String(body.title || '').trim();
      if (!title) {
        return NextResponse.json({ success: false, error: 'Görev başlığı boş bırakılamaz.' }, { status: 400 });
      }

      const validated = normalizeValidatedTaskFields(body);
      if (validated.error) {
        return NextResponse.json({ success: false, error: validated.error }, { status: 400 });
      }

      const assignedMemberId = body.assigned_member_id ? String(body.assigned_member_id).trim() : null;
      if (!(await validateAssignedMemberInFamily(assignedMemberId, familyId))) {
        return NextResponse.json({ success: false, error: 'Seçilen aile üyesi bu hanede bulunamadı.' }, { status: 400 });
      }

      const isMit = body.is_mit ? 1 : 0;
      const dueDate = validated.dueDate ?? null;
      const createRecurrence = validated.recurrence || 'none';
      const createStartDate = createRecurrence === 'none' ? (validated.startDate ?? null) : null;
      const createRecurrenceEndDate = createRecurrence !== 'none' ? (validated.recurrenceEndDate ?? null) : null;

      if (createRecurrence === 'none' && createStartDate && dueDate && createStartDate > dueDate) {
        return NextResponse.json({
          success: false,
          error: 'Başlangıç tarihi, vade / bitiş tarihinden sonra olamaz.'
        }, { status: 400 });
      }
      if (createRecurrence !== 'none' && dueDate && createRecurrenceEndDate && dueDate > createRecurrenceEndDate) {
        return NextResponse.json({
          success: false,
          error: 'Rutin bitiş tarihi, ilk görev tarihinden önce olamaz.'
        }, { status: 400 });
      }

      // MIT Kalkanı: Aynı günde en fazla 3 aktif odak görevi olabilir
      if (isMit === 1) {
        const existingTasks = await db.select({
          id: tasks.id,
          is_mit: tasks.is_mit,
          status: tasks.status,
          due_date: tasks.due_date
        }).from(tasks).where(getVisibleTasksWhere(userId, familyId));

        const mitCheck = validateMitConstraint(existingTasks, dueDate);
        if (!mitCheck.allowed) {
          return NextResponse.json({
            success: false,
            error: 'Günde en fazla 3 odak görevi (MIT) belirleyebilirsiniz. Lütfen mevcut bir odak görevini tamamlayın veya kaldırın.'
          }, { status: 400 });
        }
      }

      const taskId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      let normalizedCreateSubtasks: Subtask[] = [];
      if (Array.isArray(body.subtasks)) {
        const parsedSubtasks = normalizeSubtasksInput(body.subtasks);
        if (parsedSubtasks.error || !parsedSubtasks.subtasks) {
          return NextResponse.json({ success: false, error: parsedSubtasks.error || 'Geçersiz alt görev listesi.' }, { status: 400 });
        }
        normalizedCreateSubtasks = parsedSubtasks.subtasks;
      } else if (typeof body.subtasks_json === 'string') {
        normalizedCreateSubtasks = parseSubtasks(body.subtasks_json);
      }

      const requestedLinkedHabitId =
        typeof body.linked_habit_id === 'string' && body.linked_habit_id.trim()
          ? body.linked_habit_id.trim()
          : null;
      const requestedHabitIds = [
        requestedLinkedHabitId,
        ...normalizedCreateSubtasks.map((s) => s.linked_habit_id || null)
      ].filter((id): id is string => Boolean(id));

      if (requestedHabitIds.length > 0) {
        const ownedHabits = await validateOwnedHabitIds(userId, requestedHabitIds);
        const hasInvalidHabit = requestedHabitIds.some((id) => !ownedHabits.has(id));
        if (hasInvalidHabit) {
          return NextResponse.json(
            { success: false, error: 'Seçilen alışkanlık bulunamadı veya yetkiniz yok.' },
            { status: 400 }
          );
        }
      }

      const subtasksJson = Array.isArray(body.subtasks)
        ? JSON.stringify(normalizedCreateSubtasks)
        : (body.subtasks_json || '[]');
      const initialStatus = body.status === 'in_progress' || body.status === 'completed' ? body.status : 'pending';
      const initialCompletedAt = initialStatus === 'completed' ? nowISO : null;
      const initialFocusStartedAt = initialStatus === 'in_progress' ? nowISO : null;
      const initialPlannedMinutes =
        validated.focusPlannedMinutes !== undefined
          ? validated.focusPlannedMinutes
          : initialStatus === 'in_progress'
            ? 25
            : null;

      // Yeni görev doğrudan odakta (in_progress) başlatılıyorsa diğer açık odakları kısmi süresiyle beklemeye al
      if (initialStatus === 'in_progress') {
        const nowDate = new Date(nowISO);
        const otherRunningQuery = db.select().from(tasks).where(
          and(
            getVisibleTasksWhere(userId, familyId),
            eq(tasks.status, 'in_progress')
          )
        );
        const otherRunningTasks = (await otherRunningQuery) || [];
        for (const other of otherRunningTasks) {
          const added = computeFocusElapsedMinutes(other.focus_started_at, other.focus_planned_minutes, nowDate);
          await db.update(tasks).set({
            status: 'pending',
            focus_started_at: null,
            focus_logged_minutes: (other.focus_logged_minutes ?? 0) + added,
            updated_at: nowISO
          }).where(eq(tasks.id, other.id));
        }
      }

      const newTaskValues = {
        id: taskId,
        title,
        description: body.description ? String(body.description).trim() : null,
        status: initialStatus,
        priority: validated.priority || 'medium',
        pillar: validated.pillar || 'general',
        is_mit: isMit,
        start_date: createStartDate,
        due_date: dueDate,
        due_time: validated.dueTime ?? null,
        recurrence: createRecurrence,
        recurrence_rule_json: createRecurrence !== 'none' ? (validated.recurrenceRuleJson ?? null) : null,
        recurrence_end_date: createRecurrenceEndDate,
        recurrence_limit: createRecurrence !== 'none' ? (validated.recurrenceLimit ?? null) : null,
        recurrence_count: 1,
        subtasks_json: subtasksJson,
        linked_habit_id: requestedLinkedHabitId,
        is_family_shared: body.is_family_shared ? 1 : 0,
        assigned_member_id: assignedMemberId,
        source_module: body.source_module || 'manual',
        source_ref_id: body.source_ref_id || null,
        completed_at: initialCompletedAt,
        focus_started_at: initialFocusStartedAt,
        focus_planned_minutes: initialPlannedMinutes,
        focus_logged_minutes: 0,
        user_id: userId,
        family_id: familyId,
        created_at: nowISO,
        updated_at: nowISO
      };

      await db.insert(tasks).values(newTaskValues);

      const syncedTimeBlock = await upsertTimeBlockForTask({
        userId,
        familyId,
        taskId,
        title: newTaskValues.title,
        description: newTaskValues.description,
        subtasksJson: newTaskValues.subtasks_json,
        dueDate: newTaskValues.due_date,
        dueTime: newTaskValues.due_time,
        plannedMinutes: newTaskValues.focus_planned_minutes,
        isCompleted: initialStatus === 'completed',
        isFamilyShared: newTaskValues.is_family_shared,
        nowISO
      });

      if (initialStatus === 'completed') {
        await notifyTaskCompleted(newTaskValues as unknown as TaskRow, 0, nowISO, userId, familyId);
        if (requestedLinkedHabitId) {
          await syncHabitFromTaskToggle({
            userId,
            habitId: requestedLinkedHabitId,
            completed: true,
            nowISO
          });
        }
      }

      const blockSuffix = syncedTimeBlock
        ? ` (🕒 ${syncedTimeBlock.start_time}–${syncedTimeBlock.end_time} zaman bloğuna yerleştirildi)`
        : '';

      return NextResponse.json({
        success: true,
        message: 'Görev başarıyla oluşturuldu.' + blockSuffix,
        data: {
          id: taskId,
          ...(syncedTimeBlock ? { synced_time_block: syncedTimeBlock } : {})
        }
      });
    }

    // ==========================================
    // 2. GÖREV TAMAMLAMA DURUMU (action: toggle_complete)
    // ==========================================
    if (action === 'toggle_complete') {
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

      const isCompleted = existing.status === 'completed';
      const nextStatus = isCompleted ? 'pending' : 'completed';
      const completedAt = isCompleted ? null : nowISO;
      const nowDate = new Date(nowISO);
      const focusSettlement = !isCompleted && existing.focus_started_at
        ? {
            focus_started_at: null,
            focus_logged_minutes:
              (existing.focus_logged_minutes ?? 0) +
              computeFocusElapsedMinutes(existing.focus_started_at, existing.focus_planned_minutes, nowDate)
          }
        : {};

      const todayStr = getTodayTurkeyDate(nowDate);
      let nextDueDate = existing.due_date;
      if (isCompleted && body.due_date !== undefined) {
        const parsedDate = resolveRescheduleTargetDate(body.due_date, todayStr);
        if (!parsedDate.valid) {
          return NextResponse.json({ success: false, error: 'Geçersiz hedef erteleme tarihi.' }, { status: 400 });
        }
        nextDueDate = parsedDate.dueDate;
      }

      if (isCompleted && Number(existing.is_mit) === 1) {
        const visibleTasks = await db.select({
          id: tasks.id,
          is_mit: tasks.is_mit,
          status: tasks.status,
          due_date: tasks.due_date
        }).from(tasks).where(getVisibleTasksWhere(userId, familyId));

        const mitCheck = validateMitConstraint(visibleTasks, nextDueDate, taskId);
        if (!mitCheck.allowed) {
          return NextResponse.json({
            success: false,
            error: 'Bu gün için 3 aktif odak görevi (MIT) zaten dolu. Görevi yeniden açmadan önce bir odağı tamamlayın veya çıkarın.'
          }, { status: 400 });
        }
      }

      await db.update(tasks).set({
        status: nextStatus,
        completed_at: completedAt,
        ...(isCompleted && body.due_date !== undefined ? { due_date: nextDueDate } : {}),
        ...focusSettlement,
        updated_at: nowISO
      }).where(and(eq(tasks.id, taskId), getVisibleTasksWhere(userId, familyId)));

      // Tekrarlayan Görev Döngüsü: Eğer görev tamamlandıysa ve recurrence varsa bir sonraki periyot görevini otomatik üret
      const spawnedNextTask = !isCompleted
        ? await spawnNextRecurringTask(existing, userId, familyId, nowISO)
        : null;
      const followUpAction = !isCompleted
        ? await notifyTaskCompleted(
            existing,
            focusSettlement.focus_logged_minutes ?? (existing.focus_logged_minutes ?? 0),
            nowISO,
            userId,
            familyId
          )
        : null;

      // Bağlı Alışkanlık Senkronu (Ana görev + tamamlanmamış alt görevler)
      const syncedHabits: LinkedHabitSyncResult[] = [];
      const existingSubtasks = parseSubtasks(existing.subtasks_json);
      const habitIdsToSync = new Set<string>();
      if (existing.linked_habit_id) {
        habitIdsToSync.add(existing.linked_habit_id);
      }
      if (!isCompleted) {
        for (const st of existingSubtasks) {
          if (st.linked_habit_id && !st.is_completed) {
            habitIdsToSync.add(st.linked_habit_id);
          }
        }
      }
      for (const hid of habitIdsToSync) {
        const synced = await syncHabitFromTaskToggle({
          userId,
          habitId: hid,
          completed: !isCompleted,
          focusMinutes: focusSettlement.focus_logged_minutes ?? existing.focus_logged_minutes ?? null,
          nowISO
        });
        if (synced) syncedHabits.push(synced);
      }

      const syncedTimeBlocks = await syncTimeBlocksFromTaskToggle({
        userId,
        familyId,
        taskId,
        completed: !isCompleted,
        nowISO
      });

      const habitSuffix = syncedHabits.length > 0
        ? ` (🔁 ${syncedHabits.map((h) => h.title).join(', ')} güncellendi)`
        : '';

      return NextResponse.json({
        success: true,
        message: (isCompleted ? 'Görev yapılmadı olarak işaretlendi.' : 'Tebrikler! Görev tamamlandı 🎉') + habitSuffix,
        data: {
          task_id: taskId,
          status: nextStatus,
          spawned_next_task: spawnedNextTask,
          ...(syncedHabits.length > 0 ? { synced_habits: syncedHabits } : {}),
          ...(syncedTimeBlocks.syncedCount > 0 ? { synced_time_blocks: syncedTimeBlocks.updatedBlockIds } : {}),
          ...(followUpAction ? { follow_up_action: followUpAction } : {})
        }
      });
    }

    // ==========================================
    // 3. ALT GÖREV DÜZENLEME (action: toggle_subtask)
    // ==========================================
    if (action === 'toggle_subtask') {
      const taskId = String(body.task_id || '').trim();
      const subtaskId = String(body.subtask_id || '').trim();

      const existing = (await db.select().from(tasks).where(
        and(
          eq(tasks.id, taskId),
          getVisibleTasksWhere(userId, familyId)
        )
      ).limit(1))[0];

      if (!existing) {
        return NextResponse.json({ success: false, error: 'Görev bulunamadı.' }, { status: 404 });
      }

      const subtasks = parseSubtasks(existing.subtasks_json);
      let toggledSubtask: Subtask | null = null;
      const updatedSubtasks = subtasks.map(s => {
        if (s.id === subtaskId) {
          const next = { ...s, is_completed: !s.is_completed };
          toggledSubtask = next;
          return next;
        }
        return s;
      });

      // Adım → Görev senkronu: tüm adımlar bitince görev tamamlanır, bir adım geri alınınca görev yeniden açılır
      const { nextStatus, transition } = resolveSubtaskDrivenStatus(updatedSubtasks, existing.status);

      if (transition === 'reopened' && Number(existing.is_mit) === 1) {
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
            error: 'Bu gün için 3 aktif odak görevi (MIT) zaten dolu. Adımı geri almadan önce bir odağı tamamlayın veya çıkarın.'
          }, { status: 400 });
        }
      }

      const subtaskFocusSettlement = transition === 'completed' && existing.focus_started_at
        ? {
            focus_started_at: null,
            focus_logged_minutes:
              (existing.focus_logged_minutes ?? 0) +
              computeFocusElapsedMinutes(existing.focus_started_at, existing.focus_planned_minutes, new Date(nowISO))
          }
        : {};

      await db.update(tasks).set({
        subtasks_json: JSON.stringify(updatedSubtasks),
        ...(transition !== 'none'
          ? { status: nextStatus, completed_at: transition === 'completed' ? nowISO : null }
          : {}),
        ...subtaskFocusSettlement,
        updated_at: nowISO
      }).where(and(eq(tasks.id, taskId), getVisibleTasksWhere(userId, familyId)));

      const spawnedNextTask = transition === 'completed'
        ? await spawnNextRecurringTask(existing, userId, familyId, nowISO)
        : null;
      const followUpAction = transition === 'completed'
        ? await notifyTaskCompleted(
            existing,
            subtaskFocusSettlement.focus_logged_minutes ?? (existing.focus_logged_minutes ?? 0),
            nowISO,
            userId,
            familyId
          )
        : null;

      // Alt görev ve (varsa) ana görev geçişine bağlı alışkanlık senkronu
      const syncedHabits: LinkedHabitSyncResult[] = [];
      const syncedHabitIds = new Set<string>();
      const targetSub = toggledSubtask as Subtask | null;
      if (targetSub?.linked_habit_id) {
        const synced = await syncHabitFromTaskToggle({
          userId,
          habitId: targetSub.linked_habit_id,
          completed: targetSub.is_completed,
          nowISO
        });
        if (synced) {
          syncedHabits.push(synced);
          syncedHabitIds.add(targetSub.linked_habit_id);
        }
      }
      if (
        (transition === 'completed' || transition === 'reopened') &&
        existing.linked_habit_id &&
        !syncedHabitIds.has(existing.linked_habit_id)
      ) {
        const synced = await syncHabitFromTaskToggle({
          userId,
          habitId: existing.linked_habit_id,
          completed: transition === 'completed',
          nowISO
        });
        if (synced) syncedHabits.push(synced);
      }

      const syncedTimeBlocks =
        transition === 'completed' || transition === 'reopened'
          ? await syncTimeBlocksFromTaskToggle({
              userId,
              familyId,
              taskId,
              completed: transition === 'completed',
              nowISO
            })
          : { syncedCount: 0, updatedBlockIds: [] as string[] };

      const baseSubMsg = transition === 'completed'
        ? 'Tüm adımlar tamamlandı, görev kapandı 🎉'
        : transition === 'reopened'
          ? 'Adım geri alındı, görev yeniden açıldı.'
          : undefined;
      const subHabitMsg = syncedHabits.length > 0
        ? `🔁 ${syncedHabits.map((h) => h.title).join(', ')} alışkanlığı güncellendi`
        : undefined;

      return NextResponse.json({
        success: true,
        message: baseSubMsg
          ? (subHabitMsg ? `${baseSubMsg} (${subHabitMsg})` : baseSubMsg)
          : subHabitMsg,
        data: {
          task_id: taskId,
          subtasks: updatedSubtasks,
          progress: calculateSubtaskProgress(updatedSubtasks),
          task_status: nextStatus,
          transition,
          spawned_next_task: spawnedNextTask,
          ...(syncedHabits.length > 0 ? { synced_habits: syncedHabits } : {}),
          ...(syncedTimeBlocks.syncedCount > 0 ? { synced_time_blocks: syncedTimeBlocks.updatedBlockIds } : {}),
          ...(followUpAction ? { follow_up_action: followUpAction } : {})
        }
      });
    }

    // ==========================================
    // 4. MIT AÇ/KAPAT (action: toggle_mit)
    // ==========================================
    if (action === 'toggle_mit') {
      const taskId = String(body.task_id || '').trim();

      const existing = (await db.select().from(tasks).where(
        and(
          eq(tasks.id, taskId),
          getVisibleTasksWhere(userId, familyId)
        )
      ).limit(1))[0];

      if (!existing) {
        return NextResponse.json({ success: false, error: 'Görev bulunamadı.' }, { status: 404 });
      }

      const nextMit = existing.is_mit === 1 ? 0 : 1;

      if (nextMit === 1) {
        const allUserTasks = await db.select({
          id: tasks.id,
          is_mit: tasks.is_mit,
          status: tasks.status,
          due_date: tasks.due_date
        }).from(tasks).where(getVisibleTasksWhere(userId, familyId));

        const mitCheck = validateMitConstraint(allUserTasks, existing.due_date, taskId);
        if (!mitCheck.allowed) {
          return NextResponse.json({
            success: false,
            error: 'Günde en fazla 3 odak görevi (MIT) belirleyebilirsiniz.'
          }, { status: 400 });
        }
      }

      await db.update(tasks).set({
        is_mit: nextMit,
        updated_at: nowISO
      }).where(and(eq(tasks.id, taskId), getVisibleTasksWhere(userId, familyId)));

      return NextResponse.json({
        success: true,
        message: nextMit === 1 ? '🔥 Günün odak görevi (MIT) olarak eklendi!' : 'Odak görevi işareti kaldırıldı.',
        data: { task_id: taskId, is_mit: nextMit }
      });
    }

    // ==========================================
    // 4.5 TEKLİ & TOPLU HIZLI ERTELEME (reschedule / skip_occurrence / reschedule_overdue)
    // ==========================================
    if (action === 'reschedule' || action === 'skip_occurrence' || action === 'reschedule_overdue') {
      return handleScheduleAction({ action, body, userId, familyId, nowISO });
    }

    // ==========================================
    // 4.6 ODAK ZAMANLAYICISI / POMODORO (start_focus / pause_focus / complete_focus)
    // ==========================================
    if (action === 'start_focus' || action === 'pause_focus' || action === 'complete_focus') {
      return handleFocusAction({ action, body, userId, familyId, nowISO });
    }

    // ==========================================
    // 5. GÖREV GÜNCELLEME (action: update)
    // ==========================================
    if (action === 'update') {
      const taskId = String(body.task_id || '').trim();
      const existing = (await db.select().from(tasks).where(
        and(
          eq(tasks.id, taskId),
          getVisibleTasksWhere(userId, familyId)
        )
      ).limit(1))[0];

      if (!existing) {
        return NextResponse.json({ success: false, error: 'Görev bulunamadı.' }, { status: 404 });
      }

      const validated = normalizeValidatedTaskFields(body, (existing.recurrence as TaskRecurrence) || 'none');
      if (validated.error) {
        return NextResponse.json({ success: false, error: validated.error }, { status: 400 });
      }

      const updateData: Record<string, unknown> = {
        updated_at: nowISO
      };

      if (body.title !== undefined) {
        const trimmedTitle = String(body.title).trim();
        if (!trimmedTitle) {
          return NextResponse.json({ success: false, error: 'Görev başlığı boş bırakılamaz.' }, { status: 400 });
        }
        updateData.title = trimmedTitle;
      }
      if (body.description !== undefined) updateData.description = body.description ? String(body.description).trim() : null;
      if (validated.priority !== undefined) updateData.priority = validated.priority;
      if (validated.pillar !== undefined) updateData.pillar = validated.pillar;
      if (validated.startDate !== undefined) updateData.start_date = validated.startDate;
      if (validated.dueDate !== undefined) updateData.due_date = validated.dueDate;
      if (validated.dueTime !== undefined) updateData.due_time = validated.dueTime;
      if (validated.recurrence !== undefined) updateData.recurrence = validated.recurrence;
      if (validated.recurrenceRuleJson !== undefined) updateData.recurrence_rule_json = validated.recurrenceRuleJson;
      if (validated.recurrenceEndDate !== undefined) updateData.recurrence_end_date = validated.recurrenceEndDate;
      if (validated.recurrenceLimit !== undefined) updateData.recurrence_limit = validated.recurrenceLimit;
      if (validated.focusPlannedMinutes !== undefined) updateData.focus_planned_minutes = validated.focusPlannedMinutes;

      const effectiveRecurrence = validated.recurrence !== undefined
        ? validated.recurrence
        : (existing.recurrence || 'none');
      const effectiveDueDateForCheck = validated.dueDate !== undefined ? validated.dueDate : existing.due_date;
      if (effectiveRecurrence !== 'none') {
        updateData.start_date = null;
        if (validated.recurrence !== undefined && validated.recurrenceRuleJson === undefined) {
          updateData.recurrence_rule_json = null;
        }
        const effectiveRecEnd = validated.recurrenceEndDate !== undefined
          ? validated.recurrenceEndDate
          : existing.recurrence_end_date;
        if (effectiveDueDateForCheck && effectiveRecEnd && effectiveDueDateForCheck > effectiveRecEnd) {
          return NextResponse.json({
            success: false,
            error: 'Rutin bitiş tarihi, ilk görev tarihinden önce olamaz.'
          }, { status: 400 });
        }
      } else {
        updateData.recurrence_rule_json = null;
        const effectiveStartDate = validated.startDate !== undefined ? validated.startDate : existing.start_date;
        if (effectiveStartDate && effectiveDueDateForCheck && effectiveStartDate > effectiveDueDateForCheck) {
          return NextResponse.json({
            success: false,
            error: 'Başlangıç tarihi, vade / bitiş tarihinden sonra olamaz.'
          }, { status: 400 });
        }
      }
      if (body.is_family_shared !== undefined) {
        const nextShared = body.is_family_shared ? 1 : 0;
        if (nextShared === 0 && existing.user_id && existing.user_id !== userId) {
          return NextResponse.json({
            success: false,
            error: 'Başka bir aile üyesinin paylaştığı görevi gizleyemezsiniz.'
          }, { status: 403 });
        }
        updateData.is_family_shared = nextShared;
      }
      if (body.assigned_member_id !== undefined) {
        const assignedMemberId = body.assigned_member_id ? String(body.assigned_member_id).trim() : null;
        if (assignedMemberId !== existing.assigned_member_id && !(await validateAssignedMemberInFamily(assignedMemberId, familyId))) {
          return NextResponse.json({ success: false, error: 'Seçilen aile üyesi bu hanede bulunamadı.' }, { status: 400 });
        }
        updateData.assigned_member_id = assignedMemberId;
      }

      let normalizedSubtasks: Subtask[] | undefined;
      let subtaskTransition: 'completed' | 'reopened' | 'none' = 'none';
      let nextStatus: TaskStatus = (existing.status as TaskStatus) || 'pending';

      if (body.subtasks !== undefined) {
        const parsedSubtasks = normalizeSubtasksInput(body.subtasks);
        if (parsedSubtasks.error || !parsedSubtasks.subtasks) {
          return NextResponse.json({ success: false, error: parsedSubtasks.error || 'Geçersiz alt görev listesi.' }, { status: 400 });
        }
        normalizedSubtasks = parsedSubtasks.subtasks;
        updateData.subtasks_json = JSON.stringify(normalizedSubtasks);

        const resolved = resolveSubtaskDrivenStatus(normalizedSubtasks, existing.status);
        nextStatus = resolved.nextStatus;
        subtaskTransition = resolved.transition;

        if (subtaskTransition === 'completed') {
          updateData.status = 'completed';
          updateData.completed_at = nowISO;
          if (existing.focus_started_at) {
            updateData.focus_started_at = null;
            updateData.focus_logged_minutes =
              (existing.focus_logged_minutes ?? 0) +
              computeFocusElapsedMinutes(existing.focus_started_at, existing.focus_planned_minutes, new Date(nowISO));
          }
        } else if (subtaskTransition === 'reopened') {
          updateData.status = 'pending';
          updateData.completed_at = null;
        }
      }

      if (body.linked_habit_id !== undefined) {
        const nextLinkedHabitId =
          typeof body.linked_habit_id === 'string' && body.linked_habit_id.trim()
            ? body.linked_habit_id.trim()
            : null;
        updateData.linked_habit_id = nextLinkedHabitId;
      }

      const existingHabitIds = new Set<string>(
        [
          existing.linked_habit_id || null,
          ...parseSubtasks(existing.subtasks_json).map((s) => s.linked_habit_id || null)
        ].filter((id): id is string => Boolean(id))
      );

      const updateHabitIdsToValidate = [
        typeof updateData.linked_habit_id === 'string' ? updateData.linked_habit_id : null,
        ...(normalizedSubtasks ? normalizedSubtasks.map((s) => s.linked_habit_id || null) : [])
      ].filter((id): id is string => typeof id === 'string' && id.length > 0 && !existingHabitIds.has(id));

      if (updateHabitIdsToValidate.length > 0) {
        const ownedHabits = await validateOwnedHabitIds(userId, updateHabitIdsToValidate);
        const hasInvalidHabit = updateHabitIdsToValidate.some((id) => !ownedHabits.has(id));
        if (hasInvalidHabit) {
          return NextResponse.json(
            { success: false, error: 'Seçilen alışkanlık bulunamadı veya yetkiniz yok.' },
            { status: 400 }
          );
        }
      }

      const effectiveIsMit = body.is_mit !== undefined ? (body.is_mit ? 1 : 0) : Number(existing.is_mit);
      const effectiveDueDate = validated.dueDate !== undefined ? validated.dueDate : existing.due_date;
      const shouldCheckMit = effectiveIsMit === 1 && nextStatus !== 'completed' && (
        existing.status === 'completed' ||
        Number(existing.is_mit) !== 1 ||
        (validated.dueDate !== undefined && validated.dueDate !== existing.due_date)
      );

      if (shouldCheckMit) {
        const allUserTasks = await db.select({
          id: tasks.id,
          is_mit: tasks.is_mit,
          status: tasks.status,
          due_date: tasks.due_date
        }).from(tasks).where(getVisibleTasksWhere(userId, familyId));

        const mitCheck = validateMitConstraint(allUserTasks, effectiveDueDate, taskId);
        if (!mitCheck.allowed) {
          return NextResponse.json({
            success: false,
            error: subtaskTransition === 'reopened'
              ? 'Bu gün için 3 aktif odak görevi (MIT) zaten dolu. Görevi yeniden açmadan önce bir odağı tamamlayın veya çıkarın.'
              : 'Günde en fazla 3 odak görevi (MIT) belirleyebilirsiniz.'
          }, { status: 400 });
        }
      }
      if (body.is_mit !== undefined) {
        updateData.is_mit = effectiveIsMit;
      }

      await db.update(tasks).set(updateData).where(and(eq(tasks.id, taskId), getVisibleTasksWhere(userId, familyId)));

      const updatedTaskRow: TaskRow = { ...existing, ...updateData } as TaskRow;
      const spawnedNextTask = subtaskTransition === 'completed'
        ? await spawnNextRecurringTask(updatedTaskRow, userId, familyId, nowISO)
        : null;
      const followUpAction = subtaskTransition === 'completed'
        ? await notifyTaskCompleted(
            updatedTaskRow,
            Number(updateData.focus_logged_minutes ?? existing.focus_logged_minutes ?? 0),
            nowISO,
            userId,
            familyId
          )
        : null;

      if ((subtaskTransition === 'completed' || subtaskTransition === 'reopened') && updatedTaskRow.linked_habit_id) {
        await syncHabitFromTaskToggle({
          userId,
          habitId: updatedTaskRow.linked_habit_id,
          completed: subtaskTransition === 'completed',
          nowISO
        });
      }

      const syncedTimeBlocks =
        subtaskTransition === 'completed' || subtaskTransition === 'reopened'
          ? await syncTimeBlocksFromTaskToggle({
              userId,
              familyId,
              taskId,
              completed: subtaskTransition === 'completed',
              nowISO
            })
          : { syncedCount: 0, updatedBlockIds: [] as string[] };

      const upsertedTimeBlock = await upsertTimeBlockForTask({
        userId,
        familyId,
        taskId,
        title: updatedTaskRow.title,
        description: updatedTaskRow.description,
        subtasksJson: updatedTaskRow.subtasks_json,
        dueDate: updatedTaskRow.due_date,
        dueTime: updatedTaskRow.due_time,
        plannedMinutes: updatedTaskRow.focus_planned_minutes,
        isCompleted: nextStatus === 'completed',
        isFamilyShared: updatedTaskRow.is_family_shared,
        nowISO
      });

      let message = 'Görev güncellendi.';
      if (subtaskTransition === 'completed') {
        message = 'Tüm adımlar tamamlandı, görev kapandı 🎉';
      } else if (subtaskTransition === 'reopened') {
        message = 'Adım geri alındı, görev yeniden açıldı.';
      } else if (upsertedTimeBlock) {
        message = `Görev ve zaman bloğu (${upsertedTimeBlock.start_time}–${upsertedTimeBlock.end_time}) güncellendi.`;
      }

      return NextResponse.json({
        success: true,
        message,
        data: {
          task_id: taskId,
          status: nextStatus,
          transition: subtaskTransition,
          ...(normalizedSubtasks !== undefined
            ? {
                subtasks: normalizedSubtasks,
                progress: calculateSubtaskProgress(normalizedSubtasks)
              }
            : {}),
          ...(spawnedNextTask ? { spawned_next_task: spawnedNextTask } : {}),
          ...(syncedTimeBlocks.syncedCount > 0 ? { synced_time_blocks: syncedTimeBlocks.updatedBlockIds } : {}),
          ...(upsertedTimeBlock ? { synced_time_block: upsertedTimeBlock } : {}),
          ...(followUpAction ? { follow_up_action: followUpAction } : {})
        }
      });
    }

    // ==========================================
    // 6. SİSTEM KÖPRÜSÜNDEN GÖREV İÇE AKTARMA (action: import_cross_module)
    // ==========================================
    if (action === 'import_cross_module') {
      return handleImportCrossModuleAction({ body, userId, familyId, nowISO });
    }

    // ==========================================
    // 7. GÖREV SİLME (action: delete)
    // ==========================================
    if (action === 'delete') {
      const taskId = String(body.task_id || '').trim();
      if (!taskId) {
        return NextResponse.json({ success: false, error: 'Görev ID girilmedi.' }, { status: 400 });
      }

      const existing = (await db.select({ id: tasks.id }).from(tasks).where(
        and(
          eq(tasks.id, taskId),
          getVisibleTasksWhere(userId, familyId)
        )
      ).limit(1))[0];

      if (!existing) {
        return NextResponse.json({ success: false, error: 'Görev bulunamadı veya yetkisiz erişim.' }, { status: 404 });
      }

      await db.delete(tasks).where(
        and(
          eq(tasks.id, taskId),
          getVisibleTasksWhere(userId, familyId)
        )
      );

      return NextResponse.json({
        success: true,
        message: 'Görev silindi.'
      });
    }

    return NextResponse.json({ success: false, error: 'Bilinmeyen aksiyon.' }, { status: 400 });
  } catch (error: unknown) {
    console.error('Tasks POST error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error, 'Görev işlemi sırasında hata oluştu.') }, { status: 500 });
  }
}
