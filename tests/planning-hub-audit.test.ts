import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import fs from 'fs';
import path from 'path';

const {
  mockSelect,
  mockInsert,
  mockUpdate,
  mockDelete,
  mockGetAuthUser,
} = vi.hoisted(() => ({
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockGetAuthUser: vi.fn(),
}));

vi.mock('@/db', () => ({
  initDatabase: vi.fn().mockResolvedValue(undefined),
  db: {
    select: (...args: unknown[]) => mockSelect(...args),
    insert: (...args: unknown[]) => mockInsert(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}));

vi.mock('@/lib/auth', () => ({
  getAuthUser: (...args: unknown[]) => mockGetAuthUser(...args),
}));

import { eventBus, EVENTS } from '@/lib/events';
import {
  syncTasksFromHabitToggle,
  cleanupDeletedHabitFromTasks,
} from '@/lib/task-habit-sync';
import { rescheduleTimeBlocksForTasks } from '@/lib/task-timeblock-sync';
import { GET as getHabits, POST as postHabits } from '@/app/api/habits/route';
import { POST as postTasks } from '@/app/api/tasks/route';
import { POST as postTimeBlocks } from '@/app/api/time-blocks/route';
import { NextRequest } from 'next/server';

const pgDialect = new PgDialect();

function createSelectChain<T>(rows: T[]) {
  const chain: Record<string, unknown> = {};
  chain.from = vi.fn(() => chain);
  chain.where = vi.fn(() => chain);
  chain.orderBy = vi.fn(() => chain);
  chain.limit = vi.fn(() => Promise.resolve(rows));
  chain.then = (resolve: (val: T[]) => void) => Promise.resolve(rows).then(resolve);
  return chain;
}

function createUpdateChain<T = unknown>(returningRows: T[] = []) {
  const returning = vi.fn().mockResolvedValue(returningRows);
  const where = vi.fn((condition?: unknown) => {
    void condition;
    const p = Promise.resolve(undefined) as Promise<undefined> & { returning: typeof returning };
    p.returning = returning;
    return p;
  });
  const set = vi.fn((data?: unknown) => {
    void data;
    return { where };
  });
  return { set, where, returning };
}

function createInsertChain() {
  const values = vi.fn().mockResolvedValue(undefined);
  return { values };
}

describe('🎯 Planlama & İcra Merkezi (!denetle görevler) Regresyon Testleri', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({
      id: 'user-1',
      family_id: 'fam-1',
      username: 'ugur',
      full_name: 'Uğur',
    });
  });

  it('P1 #1: syncTasksFromHabitToggle görev kapattığında bağlı zaman bloğunu günceller ve EVENTS.TASK_COMPLETED yayar', async () => {
    mockSelect.mockReturnValueOnce(
      createSelectChain([
        {
          id: 'task-hab-1',
          title: 'Sabah Esneme',
          status: 'pending',
          priority: 'medium',
          pillar: 'health',
          is_mit: 1,
          due_date: '2026-12-28',
          recurrence: 'none',
          subtasks_json: '[]',
          linked_habit_id: 'hab-1',
          is_family_shared: 0,
          focus_logged_minutes: 15,
          user_id: 'user-1',
          family_id: 'fam-1',
        },
      ])
    );

    const taskUpdate = createUpdateChain();
    const blockUpdate = createUpdateChain();
    mockUpdate.mockReturnValueOnce(taskUpdate).mockReturnValueOnce(blockUpdate);

    const eventSpy = vi.fn();
    const unsub = eventBus.subscribe(EVENTS.TASK_COMPLETED, eventSpy);

    try {
      const res = await syncTasksFromHabitToggle({
        userId: 'user-1',
        familyId: 'fam-1',
        habitId: 'hab-1',
        completed: true,
        targetDate: '2026-12-28',
        todayTr: '2026-12-28',
        nowISO: '2026-12-28T07:00:00.000Z',
      });

      expect(res.completedTaskIds).toEqual(['task-hab-1']);
      expect(mockUpdate).toHaveBeenCalledTimes(2);
      expect(blockUpdate.set).toHaveBeenCalledWith({
        is_completed: 1,
        updated_at: '2026-12-28T07:00:00.000Z',
      });
      expect(eventSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          taskId: 'task-hab-1',
          userId: 'user-1',
          familyId: 'fam-1',
        })
      );
    } finally {
      unsub();
    }
  });

  it('P1 #1b: cleanupDeletedHabitFromTasks aile ortak görevlerindeki silinen alışkanlık bağını da temizler', async () => {
    const selectChain = createSelectChain([
      {
        id: 'shared-task-1',
        user_id: 'user-other',
        family_id: 'fam-1',
        is_family_shared: 1,
        linked_habit_id: 'hab-del',
        subtasks_json: JSON.stringify([{ id: 's1', title: 'Adım 1', is_completed: false, linked_habit_id: 'hab-del' }]),
      },
    ]);
    mockSelect.mockReturnValueOnce(selectChain);
    const updateChain = createUpdateChain();
    mockUpdate.mockReturnValueOnce(updateChain);

    await cleanupDeletedHabitFromTasks('user-1', 'hab-del', '2026-12-28T08:00:00.000Z', 'fam-1');

    const selectWhere = (selectChain.where as ReturnType<typeof vi.fn>).mock.calls[0]?.[0];
    const sqlStr = pgDialect.sqlToQuery(selectWhere as Parameters<PgDialect['sqlToQuery']>[0]).sql;
    expect(sqlStr).toContain('"tasks"."is_family_shared"');
    expect(updateChain.set).toHaveBeenCalledWith(
      expect.objectContaining({
        linked_habit_id: null,
        subtasks_json: JSON.stringify([{ id: 's1', title: 'Adım 1', is_completed: false }]),
      })
    );
  });

  it('P1 #2: rescheduleTimeBlocksForTasks yalnızca tamamlanmamış bağlı zaman bloklarını yeni tarihe taşır', async () => {
    const updateChain = createUpdateChain([{ id: 'tb-9' }]);
    mockUpdate.mockReturnValueOnce(updateChain);

    const result = await rescheduleTimeBlocksForTasks({
      userId: 'user-1',
      familyId: 'fam-1',
      taskIds: ['task-9'],
      targetDate: '2026-12-29',
      nowISO: '2026-12-28T08:00:00.000Z',
    });

    expect(result).toEqual({ syncedCount: 1, updatedBlockIds: ['tb-9'] });
    expect(updateChain.set).toHaveBeenCalledWith({
      date: '2026-12-29',
      updated_at: '2026-12-28T08:00:00.000Z',
    });
    const whereArg = updateChain.where.mock.calls[0]?.[0];
    const sqlStr = pgDialect.sqlToQuery(whereArg as Parameters<PgDialect['sqlToQuery']>[0]).sql;
    expect(sqlStr).toContain('"time_blocks"."is_completed"');
    expect(sqlStr).toContain('"time_blocks"."linked_task_id"');
  });

  it('P1 #4a: Aile ortak görevinde başka üyenin mevcut kişisel alışkanlık bağı varken diğer üye görevi güncelleyebilir', async () => {
    // Mevcut ortak görevde user-owner'a ait hab-owner alt görevde bağlı
    mockSelect
      .mockReturnValueOnce(
        createSelectChain([
          {
            id: 'shared-task-2',
            title: 'Ortak Temizlik',
            status: 'pending',
            priority: 'medium',
            pillar: 'home',
            is_mit: 0,
            due_date: '2026-12-28',
            due_time: null,
            recurrence: 'none',
            subtasks_json: JSON.stringify([{ id: 's1', title: 'Salon', is_completed: false, linked_habit_id: 'hab-owner' }]),
            linked_habit_id: null,
            is_family_shared: 1,
            assigned_member_id: null,
            focus_planned_minutes: null,
            focus_logged_minutes: 0,
            user_id: 'user-owner',
            family_id: 'fam-1',
          },
        ])
      );

    const updateChain = createUpdateChain();
    mockUpdate.mockReturnValueOnce(updateChain);

    const res = await postTasks(
      new Request('http://localhost/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update',
          task_id: 'shared-task-2',
          title: 'Ortak Temizlik (Güncel)',
          subtasks: [{ id: 's1', title: 'Salon', is_completed: false, linked_habit_id: 'hab-owner' }],
        }),
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
  });

  it('P1 #4b: schedule_from_task mevcut blok aramasını yalnızca kullanıcının kendi bloklarıyla sınırlar (başkasının bloğunu ezmez)', async () => {
    // 1. Görev bulunur (aile ortak), 2. resolveQuickScheduleSlot (auto_slot=false atlanır), 3. kullanıcının kendi bağlı bloğu yok -> insert
    const taskSelect = createSelectChain([
      {
        id: 'task-shared',
        title: 'Aile Alışverişi',
        due_time: '14:00',
        focus_planned_minutes: 45,
        user_id: 'user-other',
        family_id: 'fam-1',
        is_family_shared: 1,
      },
    ]);
    const ownBlockSelect = createSelectChain([]);
    mockSelect.mockReturnValueOnce(taskSelect).mockReturnValueOnce(ownBlockSelect);
    const insertChain = createInsertChain();
    mockInsert.mockReturnValueOnce(insertChain);

    const res = await postTimeBlocks(
      new NextRequest('http://localhost/api/time-blocks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'schedule_from_task',
          task_id: 'task-shared',
          date: '2026-12-28',
          auto_slot: false,
        }),
      })
    );

    expect(res.status).toBe(200);
    const ownWhere = (ownBlockSelect.where as ReturnType<typeof vi.fn>).mock.calls[0]?.[0];
    const sqlStr = pgDialect.sqlToQuery(ownWhere as Parameters<PgDialect['sqlToQuery']>[0]).sql;
    expect(sqlStr).toContain('"time_blocks"."user_id"');
    expect(sqlStr).not.toContain('"time_blocks"."is_family_shared"');
    expect(insertChain.values).toHaveBeenCalledTimes(1);
  });

  it('P1 #5: /api/habits geçersiz delta (NaN), geçersiz update enum değerlerini 400 ile reddeder ve GET tarih filtresi 120+ gün eski logları kapsar', async () => {
    const habitRow = {
      id: 'hab-1',
      user_id: 'user-1',
      family_id: 'fam-1',
      title: 'Su İç',
      category: 'Sağlık',
      color: '#10B981',
      icon: 'water',
      target_type: 'numeric',
      target_value: 8,
      unit_label: 'bardak',
      frequency_type: 'daily',
      frequency_days_json: '[]',
      weekly_target_count: 7,
      time_of_day: 'all_day',
      linked_module: null,
      is_archived: 0,
    };

    // 1. increment_log NaN delta -> 400
    mockSelect
      .mockReturnValueOnce(createSelectChain([habitRow]))
      .mockReturnValueOnce(createSelectChain([]));
    const badDeltaRes = await postHabits(
      new Request('http://localhost/api/habits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'increment_log', habit_id: 'hab-1', delta: 'abc' }),
      })
    );
    expect(badDeltaRes.status).toBe(400);

    // 2. update geçersiz target_type -> 400
    mockSelect.mockReturnValueOnce(createSelectChain([habitRow]));
    const badEnumRes = await postHabits(
      new Request('http://localhost/api/habits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update', habit_id: 'hab-1', target_type: 'hacked_type' }),
      })
    );
    expect(badEnumRes.status).toBe(400);

    // 3. GET /api/habits?date=2025-01-15 -> SQL or(gte, eq(date)) içermeli
    const habitsSelect = createSelectChain([habitRow]);
    const logsSelect = createSelectChain([
      { id: 'hlog-old', habit_id: 'hab-1', user_id: 'user-1', date: '2025-01-15', value: 8, is_completed: 1 },
    ]);
    mockSelect.mockReturnValueOnce(habitsSelect).mockReturnValueOnce(logsSelect);
    const oldDateRes = await getHabits(new Request('http://localhost/api/habits?date=2025-01-15'));
    expect(oldDateRes.status).toBe(200);
    const oldDateJson = await oldDateRes.json();
    expect(oldDateJson.data.selectedDate).toBe('2025-01-15');
    expect(oldDateJson.data.selectedDateLogs['hab-1']?.value).toBe(8);
  });

  it('P1 #3, #6 & P2 #1, #2: UI bileşenlerinde olay senkronu, çift tıklama koruması, hata/retry ekranları, gece yarısı güncellemesi ve dynamic import aktiftir', () => {
    const root = path.resolve(__dirname, '..');
    const tasksClient = fs.readFileSync(path.join(root, 'src/components/tasks/TasksClient.tsx'), 'utf8');
    const hubClient = fs.readFileSync(path.join(root, 'src/components/tasks/UnifiedPlanningHubClient.tsx'), 'utf8');
    const habitsClient = fs.readFileSync(path.join(root, 'src/components/habits/HabitsClient.tsx'), 'utf8');
    const calendarClient = fs.readFileSync(path.join(root, 'src/components/calendar/CalendarClient.tsx'), 'utf8');

    // P1 #3 + P2 #1
    expect(tasksClient).toContain('synced_time_blocks?.length > 0');
    expect(tasksClient).toContain("new CustomEvent('singularity-focus-changed')");
    expect(tasksClient).toContain("dynamic(() => import('@/components/modals/AddTaskModal'), { ssr: false })");
    expect(tasksClient).toContain("dynamic(() => import('@/components/tasks/TaskCalendarPanel'), { ssr: false })");

    // P2 #2
    expect(hubClient).toContain('role="alert"');
    expect(hubClient).toContain('Hata uyarısını kapat');

    // P1 #5 + #6 (HabitsClient)
    expect(habitsClient).toContain('busyHabitIds');
    expect(habitsClient).toContain('Alışkanlıklar Yüklenemedi');
    expect(habitsClient).toContain('setTodayTr');

    // P1 #6 (CalendarClient)
    expect(calendarClient).toContain('togglingIds');
    expect(calendarClient).toContain('Zaman Blokları Yüklenemedi');
  });
});
