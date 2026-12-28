import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';

const {
  mockSelect,
  mockInsert,
  mockUpdate,
  mockDelete,
  mockGetAuthUser,
  mockSyncHabitFromTaskToggle,
} = vi.hoisted(() => ({
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockGetAuthUser: vi.fn(),
  mockSyncHabitFromTaskToggle: vi.fn(),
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

vi.mock('@/lib/task-habit-sync', () => ({
  validateOwnedHabitIds: vi.fn().mockResolvedValue({ ok: true }),
  syncHabitFromTaskToggle: (...args: unknown[]) => mockSyncHabitFromTaskToggle(...args),
}));

import {
  buildTimeBlockNotesFromTask,
  syncTimeBlocksFromTaskToggle,
  syncTaskFromTimeBlockToggle,
  upsertTimeBlockForTask,
} from '@/lib/task-timeblock-sync';
import { eventBus, EVENTS } from '@/lib/events';
import { POST as postTimeBlocks } from '@/app/api/time-blocks/route';
import { POST as postTasks } from '@/app/api/tasks/route';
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

describe('Görevler ↔ Zaman Bloklama Çift Yönlü Senkronizasyon', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({
      id: 'user-1',
      family_id: 'fam-1',
      username: 'ugur',
      full_name: 'Uğur',
    });
    mockSyncHabitFromTaskToggle.mockResolvedValue(null);
  });

  describe('1. syncTimeBlocksFromTaskToggle (Görev -> Zaman Bloğu)', () => {
    it('görev tamamlandığında bağlı görünür zaman bloklarını BOLA filtresiyle is_completed=1 yapar', async () => {
      const updateChain = createUpdateChain([{ id: 'tb-1' }, { id: 'tb-2' }]);
      mockUpdate.mockReturnValueOnce(updateChain);

      const res = await syncTimeBlocksFromTaskToggle({
        userId: 'user-1',
        familyId: 'fam-1',
        taskId: 'task-42',
        completed: true,
        nowISO: '2026-12-27T18:00:00.000Z',
      });

      expect(res).toEqual({
        syncedCount: 2,
        updatedBlockIds: ['tb-1', 'tb-2'],
      });
      expect(updateChain.set).toHaveBeenCalledWith({
        is_completed: 1,
        updated_at: '2026-12-27T18:00:00.000Z',
      });

      const whereArg = updateChain.where.mock.calls[0]?.[0];
      const sqlStr = pgDialect.sqlToQuery(whereArg as Parameters<PgDialect['sqlToQuery']>[0]).sql;
      expect(sqlStr).toContain('"time_blocks"."linked_task_id"');
      expect(sqlStr).toContain('"time_blocks"."user_id"');
      expect(sqlStr).toContain('"time_blocks"."is_family_shared"');
    });

    it('görev geri alındığında bağlı zaman bloklarını is_completed=0 yapar', async () => {
      const updateChain = createUpdateChain([{ id: 'tb-1' }]);
      mockUpdate.mockReturnValueOnce(updateChain);

      const res = await syncTimeBlocksFromTaskToggle({
        userId: 'user-1',
        familyId: 'fam-1',
        taskId: 'task-42',
        completed: false,
        nowISO: '2026-12-27T18:05:00.000Z',
      });

      expect(res.syncedCount).toBe(1);
      expect(updateChain.set).toHaveBeenCalledWith({
        is_completed: 0,
        updated_at: '2026-12-27T18:05:00.000Z',
      });
    });

    it('boş taskId veya DB hatasında ana görev akışını bozmadan sıfır sonuç döner', async () => {
      expect(
        await syncTimeBlocksFromTaskToggle({
          userId: 'user-1',
          familyId: 'fam-1',
          taskId: '',
          completed: true,
          nowISO: '2026-12-27T18:00:00.000Z',
        })
      ).toEqual({ syncedCount: 0, updatedBlockIds: [] });

      mockUpdate.mockImplementationOnce(() => {
        throw new Error('simulated error');
      });
      expect(
        await syncTimeBlocksFromTaskToggle({
          userId: 'user-1',
          familyId: 'fam-1',
          taskId: 'task-err',
          completed: true,
          nowISO: '2026-12-27T18:00:00.000Z',
        })
      ).toEqual({ syncedCount: 0, updatedBlockIds: [] });
    });
  });

  describe('2. syncTaskFromTimeBlockToggle (Zaman Bloğu -> Görev)', () => {
    it('tamamlamada aktif odağı kapatır, tekrarlayan görevin sonraki periyodunu üretir, TASK_COMPLETED yayar ve skipHabitIds çakışmasını engeller', async () => {
      const taskRow = {
        id: 'task-rec',
        title: 'Genel Planlama',
        description: 'Akşam planlaması',
        status: 'in_progress',
        priority: 'high',
        pillar: 'general',
        is_mit: 1,
        due_date: '2026-12-27',
        due_time: '20:30',
        recurrence: 'daily',
        recurrence_end_date: null,
        recurrence_limit: null,
        recurrence_count: 1,
        subtasks_json: JSON.stringify([
          { id: 's1', title: 'Adım 1', is_completed: false, linked_habit_id: 'hab-sub' },
        ]),
        linked_habit_id: 'hab-shared',
        is_family_shared: 0,
        assigned_member_id: null,
        source_module: null,
        source_ref_id: null,
        completed_at: null,
        focus_started_at: '2026-12-27T17:40:00.000Z',
        focus_planned_minutes: 60,
        focus_logged_minutes: 10,
        user_id: 'user-1',
        family_id: 'fam-1',
      };

      mockSelect
        .mockReturnValueOnce(createSelectChain([taskRow])) // existing task
        .mockReturnValueOnce(createSelectChain([])) // duplicate recurrence check
        .mockReturnValueOnce(createSelectChain([])); // MIT check for nextDueDate

      const updateChain = createUpdateChain();
      mockUpdate.mockReturnValueOnce(updateChain);
      const insertChain = createInsertChain();
      mockInsert.mockReturnValueOnce(insertChain);

      mockSyncHabitFromTaskToggle.mockResolvedValueOnce({
        habitId: 'hab-sub',
        title: 'Alt Alışkanlık',
        completed: true,
        value: 1,
      });

      const emitted: unknown[] = [];
      const unsub = eventBus.subscribe(EVENTS.TASK_COMPLETED, (payload) => {
        emitted.push(payload);
      });

      try {
        const res = await syncTaskFromTimeBlockToggle({
          userId: 'user-1',
          familyId: 'fam-1',
          taskId: 'task-rec',
          completed: true,
          nowISO: '2026-12-27T18:00:00.000Z',
          skipHabitIds: new Set(['hab-shared']),
        });

        expect(res).not.toBeNull();
        expect(res?.status).toBe('completed');
        expect(res?.spawnedNextTask?.due_date).toBe('2026-12-28');

        // Odak süresi 10 + 20 = 30 dk olarak kapatılmalı
        expect(updateChain.set).toHaveBeenCalledWith(
          expect.objectContaining({
            status: 'completed',
            completed_at: '2026-12-27T18:00:00.000Z',
            focus_started_at: null,
            focus_logged_minutes: 30,
          })
        );

        // Tekrarlayan sonraki görev üretilmeli
        expect(insertChain.values).toHaveBeenCalledWith(
          expect.objectContaining({
            title: 'Genel Planlama',
            due_date: '2026-12-28',
            due_time: '20:30',
            focus_planned_minutes: 60,
            focus_logged_minutes: 0,
            status: 'pending',
          })
        );

        // TASK_COMPLETED eventi yayınlanmalı
        expect(emitted).toHaveLength(1);

        // hab-shared atlanıp sadece hab-sub senkronlanmalı
        expect(mockSyncHabitFromTaskToggle).toHaveBeenCalledTimes(1);
        expect(mockSyncHabitFromTaskToggle).toHaveBeenCalledWith(
          expect.objectContaining({ habitId: 'hab-sub', completed: true })
        );
      } finally {
        unsub();
      }
    });

    it('zaten tamamlanmış görevde mükerrer güncelleme ve tekrar üretim yapmaz (idempotent)', async () => {
      mockSelect.mockReturnValueOnce(
        createSelectChain([
          {
            id: 'task-done',
            title: 'Zaten Bitti',
            status: 'completed',
            recurrence: 'daily',
          },
        ])
      );

      const res = await syncTaskFromTimeBlockToggle({
        userId: 'user-1',
        familyId: 'fam-1',
        taskId: 'task-done',
        completed: true,
        nowISO: '2026-12-27T18:00:00.000Z',
      });

      expect(res).toEqual({
        taskId: 'task-done',
        title: 'Zaten Bitti',
        status: 'completed',
      });
      expect(mockUpdate).not.toHaveBeenCalled();
      expect(mockInsert).not.toHaveBeenCalled();
    });

    it('geri almada günün 3 MIT kotası doluysa görevi is_mit=0 yaparak yeniden açar', async () => {
      mockSelect
        .mockReturnValueOnce(
          createSelectChain([
            {
              id: 'task-mit-done',
              title: 'Genel Planlama',
              status: 'completed',
              is_mit: 1,
              due_date: '2026-12-27',
              linked_habit_id: 'hab-1',
              focus_logged_minutes: 25,
            },
          ])
        )
        .mockReturnValueOnce(
          createSelectChain([
            { id: 'm1', is_mit: 1, status: 'pending', due_date: '2026-12-27' },
            { id: 'm2', is_mit: 1, status: 'pending', due_date: '2026-12-27' },
            { id: 'm3', is_mit: 1, status: 'pending', due_date: '2026-12-27' },
          ])
        );

      const updateChain = createUpdateChain();
      mockUpdate.mockReturnValueOnce(updateChain);

      const res = await syncTaskFromTimeBlockToggle({
        userId: 'user-1',
        familyId: 'fam-1',
        taskId: 'task-mit-done',
        completed: false,
        nowISO: '2026-12-27T18:10:00.000Z',
      });

      expect(res).toMatchObject({
        taskId: 'task-mit-done',
        status: 'pending',
        mitDowngraded: true,
      });
      expect(updateChain.set).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'pending',
          completed_at: null,
          is_mit: 0,
        })
      );
      expect(mockSyncHabitFromTaskToggle).toHaveBeenCalledWith(
        expect.objectContaining({ habitId: 'hab-1', completed: false })
      );
    });

    it('erişilemeyen veya bulunamayan görev için null döner', async () => {
      mockSelect.mockReturnValueOnce(createSelectChain([]));
      const res = await syncTaskFromTimeBlockToggle({
        userId: 'user-1',
        familyId: 'fam-1',
        taskId: 'other-user-task',
        completed: true,
        nowISO: '2026-12-27T18:00:00.000Z',
      });
      expect(res).toBeNull();
      expect(mockUpdate).not.toHaveBeenCalled();
    });
  });

  describe('3. API Rotaları Entegrasyonu', () => {
    it('POST /api/time-blocks toggle_complete bağlı görevi tamamlar ve syncedTask döndürür', async () => {
      mockSelect
        .mockReturnValueOnce(
          createSelectChain([
            {
              id: 'tb-100',
              title: 'Genel Planlama',
              date: '2026-12-27',
              start_time: '20:30',
              end_time: '21:30',
              is_completed: 0,
              linked_task_id: 'task-100',
              linked_habit_id: null,
              user_id: 'user-1',
              family_id: 'fam-1',
            },
          ])
        )
        .mockReturnValueOnce(
          createSelectChain([
            {
              id: 'task-100',
              title: 'Genel Planlama',
              status: 'pending',
              priority: 'high',
              pillar: 'general',
              is_mit: 1,
              due_date: '2026-12-27',
              recurrence: 'none',
              subtasks_json: '[]',
              linked_habit_id: null,
              focus_started_at: null,
              focus_logged_minutes: 0,
              user_id: 'user-1',
              family_id: 'fam-1',
            },
          ])
        );

      const blockUpdate = createUpdateChain();
      const taskUpdate = createUpdateChain();
      mockUpdate.mockReturnValueOnce(blockUpdate).mockReturnValueOnce(taskUpdate);

      const req = new NextRequest('http://localhost/api/time-blocks', {
        method: 'POST',
        body: JSON.stringify({ action: 'toggle_complete', id: 'tb-100' }),
        headers: { 'Content-Type': 'application/json' },
      });

      const res = await postTimeBlocks(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.is_completed).toBe(1);
      expect(json.syncedTask).toMatchObject({
        taskId: 'task-100',
        title: 'Genel Planlama',
        status: 'completed',
      });
      expect(blockUpdate.set).toHaveBeenCalledWith(expect.objectContaining({ is_completed: 1 }));
      expect(taskUpdate.set).toHaveBeenCalledWith(expect.objectContaining({ status: 'completed' }));
    });

    it('POST /api/tasks toggle_complete bağlı zaman bloklarını senkronlar ve synced_time_blocks döndürür', async () => {
      mockSelect.mockReturnValueOnce(
        createSelectChain([
          {
            id: 'task-200',
            title: 'Genel Planlama',
            status: 'pending',
            priority: 'high',
            pillar: 'general',
            is_mit: 0,
            due_date: '2026-12-27',
            recurrence: 'none',
            subtasks_json: '[]',
            linked_habit_id: null,
            focus_started_at: null,
            focus_logged_minutes: 0,
            user_id: 'user-1',
            family_id: 'fam-1',
          },
        ])
      );

      const taskUpdate = createUpdateChain();
      const blockUpdate = createUpdateChain([{ id: 'tb-200' }]);
      mockUpdate.mockReturnValueOnce(taskUpdate).mockReturnValueOnce(blockUpdate);

      const req = new Request('http://localhost/api/tasks', {
        method: 'POST',
        body: JSON.stringify({ action: 'toggle_complete', task_id: 'task-200' }),
        headers: { 'Content-Type': 'application/json' },
      });

      const res = await postTasks(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.status).toBe('completed');
      expect(json.data.synced_time_blocks).toEqual(['tb-200']);
      expect(blockUpdate.set).toHaveBeenCalledWith(expect.objectContaining({ is_completed: 1 }));
    });

    it('POST /api/time-blocks schedule_from_task mevcut bağlı bloğu mükerrer eklemeden günceller (upsert)', async () => {
      mockSelect
        .mockReturnValueOnce(
          createSelectChain([
            {
              id: 'task-300',
              title: 'Akşam Planlama',
              due_date: '2026-12-29',
              due_time: '20:30',
              focus_planned_minutes: 60,
              user_id: 'user-1',
              family_id: 'fam-1',
            },
          ])
        )
        .mockReturnValueOnce(createSelectChain([])) // day blocks for resolveQuickScheduleSlot
        .mockReturnValueOnce(
          createSelectChain([
            {
              id: 'tb-existing-300',
              title: 'Eski Başlık',
              date: '2026-12-28',
              start_time: '10:00',
              end_time: '11:00',
              linked_task_id: 'task-300',
              user_id: 'user-1',
            },
          ])
        );

      const updateChain = createUpdateChain();
      mockUpdate.mockReturnValueOnce(updateChain);

      const req = new NextRequest('http://localhost/api/time-blocks', {
        method: 'POST',
        body: JSON.stringify({
          action: 'schedule_from_task',
          task_id: 'task-300',
          date: '2026-12-29',
          auto_slot: true,
        }),
        headers: { 'Content-Type': 'application/json' },
      });

      const res = await postTimeBlocks(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.updated).toBe(true);
      expect(json.data).toMatchObject({
        id: 'tb-existing-300',
        date: '2026-12-29',
        start_time: '20:30',
        end_time: '21:30',
      });
      expect(mockInsert).not.toHaveBeenCalled();
    });
  });

  describe('4. upsertTimeBlockForTask (Otomatik Yerleştirme — Tam Saat & Upsert)', () => {
    it('dueTime ve plannedMinutes belirliyse mevcut blok yoksa tam saat aralığına yeni blok oluşturur', async () => {
      mockSelect.mockReturnValueOnce(createSelectChain([]));
      const insertChain = createInsertChain();
      mockInsert.mockReturnValueOnce(insertChain);

      const res = await upsertTimeBlockForTask({
        userId: 'user-1',
        familyId: 'fam-1',
        taskId: 'task-auto-1',
        title: 'Genel Planlama',
        dueDate: '2026-12-29',
        dueTime: '20:30',
        plannedMinutes: 60,
        nowISO: '2026-12-28T00:30:00.000Z',
      });

      expect(res).toMatchObject({
        action: 'created',
        date: '2026-12-29',
        start_time: '20:30',
        end_time: '21:30',
      });
      expect(insertChain.values).toHaveBeenCalledWith(
        expect.objectContaining({
          linked_task_id: 'task-auto-1',
          date: '2026-12-29',
          start_time: '20:30',
          end_time: '21:30',
        })
      );
    });

    it('mevcut bağlı blok varsa mükerrer oluşturmak yerine günceller', async () => {
      mockSelect.mockReturnValueOnce(createSelectChain([{ id: 'tb-old-1' }]));
      const updateChain = createUpdateChain();
      mockUpdate.mockReturnValueOnce(updateChain);

      const res = await upsertTimeBlockForTask({
        userId: 'user-1',
        familyId: 'fam-1',
        taskId: 'task-auto-1',
        title: 'Güncel Başlık',
        dueDate: '2026-12-30',
        dueTime: '19:00',
        plannedMinutes: 45,
        nowISO: '2026-12-28T00:35:00.000Z',
      });

      expect(res).toEqual({
        action: 'updated',
        blockId: 'tb-old-1',
        date: '2026-12-30',
        start_time: '19:00',
        end_time: '19:45',
      });
      expect(mockInsert).not.toHaveBeenCalled();
      expect(updateChain.set).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Güncel Başlık',
          date: '2026-12-30',
          start_time: '19:00',
          end_time: '19:45',
        })
      );
    });

    it('saat veya süre eksikse null döner ve veritabanına dokunmaz', async () => {
      expect(
        await upsertTimeBlockForTask({
          userId: 'user-1',
          familyId: 'fam-1',
          taskId: 'task-no-time',
          title: 'Saatsiz Görev',
          dueDate: '2026-12-29',
          dueTime: null,
          plannedMinutes: 30,
          nowISO: '2026-12-28T00:35:00.000Z',
        })
      ).toBeNull();

      expect(
        await upsertTimeBlockForTask({
          userId: 'user-1',
          familyId: 'fam-1',
          taskId: 'task-no-dur',
          title: 'Süresiz Görev',
          dueDate: '2026-12-29',
          dueTime: '14:00',
          plannedMinutes: null,
          nowISO: '2026-12-28T00:35:00.000Z',
        })
      ).toBeNull();

      expect(mockSelect).not.toHaveBeenCalled();
      expect(mockInsert).not.toHaveBeenCalled();
    });
  });

  describe('5. buildTimeBlockNotesFromTask & Zaman Bloğu Not Aktarımı', () => {
    it('açıklama ve alt görevleri birlikte çok satırlı metne çevirir', () => {
      const notes = buildTimeBlockNotesFromTask({
        description: '  4 cm lik iade olacak, 4.5 cm lik gri sipariş edilecek.  ',
        subtasksJson: JSON.stringify([
          { id: 's1', title: '4.5 cm lik gri', is_completed: false },
          { id: 's2', title: '4 cm lik iade', is_completed: true },
        ]),
      });

      expect(notes).toBe(
        '4 cm lik iade olacak, 4.5 cm lik gri sipariş edilecek.\n\nAlt Görevler:\n☐ 4.5 cm lik gri\n☑ 4 cm lik iade'
      );
    });

    it('sadece açıklama veya sadece alt görev varsa ilgili bölümü döner, boşsa null döner', () => {
      expect(
        buildTimeBlockNotesFromTask({ description: 'Sadece not', subtasksJson: '[]' })
      ).toBe('Sadece not');
      expect(
        buildTimeBlockNotesFromTask({
          description: '   ',
          subtasksJson: JSON.stringify([{ id: 's1', title: 'Tek adım', is_completed: false }]),
        })
      ).toBe('Alt Görevler:\n☐ Tek adım');
      expect(buildTimeBlockNotesFromTask({ description: '  ', subtasksJson: '[]' })).toBeNull();
      expect(buildTimeBlockNotesFromTask({ description: null, subtasksJson: null })).toBeNull();
    });

    it('schedule_from_task yeni blokta görev açıklamasını ve alt görevlerini notes alanına yazar', async () => {
      mockSelect
        .mockReturnValueOnce(
          createSelectChain([
            {
              id: 'task-notes-1',
              title: 'Roborge şirketini ara',
              description: '4 cm iade, 3 cm rampa sipariş.',
              subtasks_json: JSON.stringify([
                { id: 's1', title: '4.5 cm gri', is_completed: false },
                { id: 's2', title: '3 cm gri', is_completed: true },
              ]),
              due_date: '2026-12-28',
              due_time: '10:00',
              focus_planned_minutes: 30,
              user_id: 'user-1',
              family_id: 'fam-1',
            },
          ])
        )
        .mockReturnValueOnce(createSelectChain([])) // day blocks
        .mockReturnValueOnce(createSelectChain([])); // no existing linked block

      const insertChain = createInsertChain();
      mockInsert.mockReturnValueOnce(insertChain);

      const req = new NextRequest('http://localhost/api/time-blocks', {
        method: 'POST',
        body: JSON.stringify({
          action: 'schedule_from_task',
          task_id: 'task-notes-1',
          date: '2026-12-28',
          auto_slot: true,
        }),
        headers: { 'Content-Type': 'application/json' },
      });

      const res = await postTimeBlocks(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      const expectedNotes =
        '4 cm iade, 3 cm rampa sipariş.\n\nAlt Görevler:\n☐ 4.5 cm gri\n☑ 3 cm gri';
      expect(json.data.notes).toBe(expectedNotes);
      expect(insertChain.values).toHaveBeenCalledWith(
        expect.objectContaining({
          notes: expectedNotes,
          linked_task_id: 'task-notes-1',
        })
      );
    });

    it('schedule_from_task mevcut blokta dolu notu korur, boş notu görev detaylarıyla doldurur', async () => {
      // Senaryo A: mevcut blokta elle yazılmış not var -> korunmalı
      mockSelect
        .mockReturnValueOnce(
          createSelectChain([
            {
              id: 'task-notes-keep',
              title: 'Planlama',
              description: 'Görevden gelen açıklama',
              subtasks_json: '[]',
              due_date: '2026-12-28',
              due_time: '11:00',
              focus_planned_minutes: 30,
              user_id: 'user-1',
              family_id: 'fam-1',
            },
          ])
        )
        .mockReturnValueOnce(createSelectChain([]))
        .mockReturnValueOnce(
          createSelectChain([
            {
              id: 'tb-keep-1',
              title: 'Planlama',
              date: '2026-12-28',
              start_time: '11:00',
              end_time: '11:30',
              notes: 'Takvimde elle yazılmış not',
              linked_task_id: 'task-notes-keep',
              user_id: 'user-1',
            },
          ])
        );

      const updateKeep = createUpdateChain();
      mockUpdate.mockReturnValueOnce(updateKeep);

      const reqKeep = new NextRequest('http://localhost/api/time-blocks', {
        method: 'POST',
        body: JSON.stringify({
          action: 'schedule_from_task',
          task_id: 'task-notes-keep',
          date: '2026-12-28',
          auto_slot: true,
        }),
        headers: { 'Content-Type': 'application/json' },
      });
      const jsonKeep = await (await postTimeBlocks(reqKeep)).json();
      expect(jsonKeep.data.notes).toBe('Takvimde elle yazılmış not');
      expect(updateKeep.set.mock.calls[0]?.[0]).not.toHaveProperty('notes');

      // Senaryo B: mevcut bloğun notu boş -> doldurulmalı
      mockSelect
        .mockReturnValueOnce(
          createSelectChain([
            {
              id: 'task-notes-fill',
              title: 'Planlama 2',
              description: 'Görevden gelen açıklama',
              subtasks_json: '[]',
              due_date: '2026-12-28',
              due_time: '12:00',
              focus_planned_minutes: 30,
              user_id: 'user-1',
              family_id: 'fam-1',
            },
          ])
        )
        .mockReturnValueOnce(createSelectChain([]))
        .mockReturnValueOnce(
          createSelectChain([
            {
              id: 'tb-fill-1',
              title: 'Planlama 2',
              date: '2026-12-28',
              start_time: '12:00',
              end_time: '12:30',
              notes: null,
              linked_task_id: 'task-notes-fill',
              user_id: 'user-1',
            },
          ])
        );

      const updateFill = createUpdateChain();
      mockUpdate.mockReturnValueOnce(updateFill);

      const reqFill = new NextRequest('http://localhost/api/time-blocks', {
        method: 'POST',
        body: JSON.stringify({
          action: 'schedule_from_task',
          task_id: 'task-notes-fill',
          date: '2026-12-28',
          auto_slot: true,
        }),
        headers: { 'Content-Type': 'application/json' },
      });
      const jsonFill = await (await postTimeBlocks(reqFill)).json();
      expect(jsonFill.data.notes).toBe('Görevden gelen açıklama');
      expect(updateFill.set).toHaveBeenCalledWith(
        expect.objectContaining({ notes: 'Görevden gelen açıklama' })
      );
    });

    it('upsertTimeBlockForTask yeni blokta notes yazar ve mevcut dolu notu korur', async () => {
      mockSelect.mockReturnValueOnce(createSelectChain([]));
      const insertChain = createInsertChain();
      mockInsert.mockReturnValueOnce(insertChain);

      await upsertTimeBlockForTask({
        userId: 'user-1',
        familyId: 'fam-1',
        taskId: 'task-auto-notes',
        title: 'Görev',
        description: 'Detay',
        subtasksJson: JSON.stringify([{ id: 's1', title: 'Adım', is_completed: false }]),
        dueDate: '2026-12-29',
        dueTime: '09:00',
        plannedMinutes: 45,
        nowISO: '2026-12-28T00:35:00.000Z',
      });

      expect(insertChain.values).toHaveBeenCalledWith(
        expect.objectContaining({ notes: 'Detay\n\nAlt Görevler:\n☐ Adım' })
      );

      mockSelect.mockReturnValueOnce(
        createSelectChain([{ id: 'tb-existing-note', notes: 'Elle girilen not' }])
      );
      const updateKeep = createUpdateChain();
      mockUpdate.mockReturnValueOnce(updateKeep);

      await upsertTimeBlockForTask({
        userId: 'user-1',
        familyId: 'fam-1',
        taskId: 'task-auto-notes',
        title: 'Görev',
        description: 'Yeni detay',
        subtasksJson: '[]',
        dueDate: '2026-12-29',
        dueTime: '09:00',
        plannedMinutes: 45,
        nowISO: '2026-12-28T00:36:00.000Z',
      });

      expect(updateKeep.set.mock.calls[0]?.[0]).not.toHaveProperty('notes');
    });
  });
});
