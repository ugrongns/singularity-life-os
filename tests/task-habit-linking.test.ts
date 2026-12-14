import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';

const { mockSelect, mockInsert, mockUpdate, mockInsertValues, mockUpdateSet } = vi.hoisted(() => ({
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
  mockInsertValues: vi.fn(),
  mockUpdateSet: vi.fn()
}));

vi.mock('@/db', () => ({
  db: {
    select: mockSelect,
    insert: mockInsert,
    update: mockUpdate
  }
}));

import { parseSubtasks } from '@/lib/tasks-engine';
import {
  computeNextHabitLogFromTaskToggle,
  syncHabitFromTaskToggle,
  syncTasksFromHabitToggle
} from '@/lib/task-habit-sync';

function makeSelectChain(rows: any[]) {
  const chain: any = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(() => Promise.resolve(rows)),
    then: (resolve: any, reject?: any) => Promise.resolve(rows).then(resolve, reject)
  };
  return chain;
}

describe('Görev & Alt Görev ↔ Alışkanlık Bağlantısı', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInsertValues.mockResolvedValue(undefined);
    mockInsert.mockReturnValue({ values: mockInsertValues });
    mockUpdateSet.mockImplementation(() => ({
      where: vi.fn().mockResolvedValue(undefined)
    }));
    mockUpdate.mockReturnValue({ set: mockUpdateSet });
  });

  it('parseSubtasks alt görevlerdeki linked_habit_id alanını korur ve boşları temizler', () => {
    const parsed = parseSubtasks(
      JSON.stringify([
        { id: 's1', title: 'Isınma', is_completed: false },
        { id: 's2', title: 'Esneme', is_completed: false, linked_habit_id: 'hab-esneme' },
        { id: 's3', title: 'Soğuma', is_completed: true, linked_habit_id: '   ' }
      ])
    );

    expect(parsed).toEqual([
      { id: 's1', title: 'Isınma', is_completed: false },
      { id: 's2', title: 'Esneme', is_completed: false, linked_habit_id: 'hab-esneme' },
      { id: 's3', title: 'Soğuma', is_completed: true }
    ]);
  });

  it('computeNextHabitLogFromTaskToggle boolean, numeric ve timer hedeflerini doğru hesaplar', () => {
    // Boolean
    expect(computeNextHabitLogFromTaskToggle({ target_type: 'boolean', target_value: 1 }, null, true)).toEqual({
      nextValue: 1,
      nextCompleted: 1
    });
    expect(
      computeNextHabitLogFromTaskToggle({ target_type: 'boolean', target_value: 1 }, { value: 1, is_completed: 1 }, false)
    ).toEqual({
      nextValue: 0,
      nextCompleted: 0
    });

    // Numeric (2 kez hedefi)
    expect(computeNextHabitLogFromTaskToggle({ target_type: 'numeric', target_value: 2 }, null, true)).toEqual({
      nextValue: 1,
      nextCompleted: 0
    });
    expect(
      computeNextHabitLogFromTaskToggle({ target_type: 'numeric', target_value: 2 }, { value: 1, is_completed: 0 }, true)
    ).toEqual({
      nextValue: 2,
      nextCompleted: 1
    });
    expect(
      computeNextHabitLogFromTaskToggle({ target_type: 'numeric', target_value: 2 }, { value: 0, is_completed: 0 }, false)
    ).toEqual({
      nextValue: 0,
      nextCompleted: 0
    });

    // Timer + odak dakikası
    expect(
      computeNextHabitLogFromTaskToggle({ target_type: 'timer', target_value: 20 }, { value: 5, is_completed: 0 }, true, 25)
    ).toEqual({
      nextValue: 30,
      nextCompleted: 1
    });
  });

  it('syncHabitFromTaskToggle görev tamamlandığında bugünün habit_logs kaydını oluşturur', async () => {
    mockSelect
      .mockReturnValueOnce(
        makeSelectChain([{ id: 'hab-esneme', user_id: 'u1', title: 'Esneme', target_type: 'boolean', target_value: 1, is_archived: 0 }])
      )
      .mockReturnValueOnce(makeSelectChain([]));

    const res = await syncHabitFromTaskToggle({
      userId: 'u1',
      habitId: 'hab-esneme',
      completed: true,
      nowISO: '2026-12-14T06:00:00.000Z'
    });

    expect(res).toEqual({
      habitId: 'hab-esneme',
      title: 'Esneme',
      isCompleted: true,
      value: 1
    });
    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        habit_id: 'hab-esneme',
        user_id: 'u1',
        date: '2026-12-14',
        value: 1,
        is_completed: 1
      })
    );
  });

  it('syncTasksFromHabitToggle geçmiş gün alışkanlık telafisinde bugünkü görevlere dokunmaz', async () => {
    const res = await syncTasksFromHabitToggle({
      userId: 'u1',
      familyId: 'fam-u1',
      habitId: 'hab-esneme',
      completed: true,
      targetDate: '2026-12-10',
      todayTr: '2026-12-14',
      nowISO: '2026-12-14T06:00:00.000Z'
    });

    expect(res).toEqual({ updatedTaskIds: [], completedTaskIds: [], reopenedTaskIds: [] });
    expect(mockSelect).not.toHaveBeenCalled();
  });

  it('syncTasksFromHabitToggle bugünkü alışkanlık tamamlandığında bağlı alt görevi, ana görevi ve yarının rutinini günceller', async () => {
    mockSelect.mockReturnValueOnce(
      makeSelectChain([
        {
          id: 'task-spor-today',
          title: 'Sabah Sporu',
          description: null,
          status: 'pending',
          priority: 'medium',
          pillar: 'health',
          is_mit: 0,
          due_date: '2026-12-14',
          due_time: null,
          recurrence: 'daily',
          recurrence_end_date: null,
          recurrence_limit: null,
          recurrence_count: 1,
          subtasks_json: JSON.stringify([
            { id: 's1', title: 'Isınma', is_completed: true },
            { id: 's2', title: 'Esneme', is_completed: false, linked_habit_id: 'hab-esneme' }
          ]),
          linked_habit_id: null,
          is_family_shared: 0,
          assigned_member_id: null,
          source_module: 'manual',
          source_ref_id: null,
          completed_at: null,
          focus_started_at: null,
          focus_planned_minutes: 25,
          focus_logged_minutes: 0,
          user_id: 'u1',
          family_id: 'fam-u1'
        },
        {
          // Gelecek tarihli görev dokunulmamalı
          id: 'task-spor-future',
          title: 'Sabah Sporu',
          status: 'pending',
          due_date: '2026-12-16',
          recurrence: 'none',
          subtasks_json: JSON.stringify([
            { id: 's2', title: 'Esneme', is_completed: false, linked_habit_id: 'hab-esneme' }
          ]),
          linked_habit_id: null,
          user_id: 'u1',
          family_id: 'fam-u1'
        }
      ])
    );

    const res = await syncTasksFromHabitToggle({
      userId: 'u1',
      familyId: 'fam-u1',
      habitId: 'hab-esneme',
      completed: true,
      targetDate: '2026-12-14',
      todayTr: '2026-12-14',
      nowISO: '2026-12-14T06:00:00.000Z'
    });

    expect(res.updatedTaskIds).toEqual(['task-spor-today']);
    expect(res.completedTaskIds).toEqual(['task-spor-today']);
    // Yarının tekrarı üretilirken linked_habit_id korunmalı, is_completed false olmalı
    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Sabah Sporu',
        due_date: '2026-12-15',
        status: 'pending',
        subtasks_json: JSON.stringify([
          { id: 's1', title: 'Isınma', is_completed: false },
          { id: 's2', title: 'Esneme', is_completed: false, linked_habit_id: 'hab-esneme' }
        ])
      })
    );
  });

  it('HabitsClient içinde UI thread bloklayan senkron confirm() çağrısı bulunmaz (INP regresyon kalkanı)', () => {
    const filePath = path.join(process.cwd(), 'src/components/habits/HabitsClient.tsx');
    const source = fs.readFileSync(filePath, 'utf8');
    expect(source).not.toMatch(/\b(?:window\.)?confirm\s*\(/);
    expect(source).toContain('confirmDeleteHabitId');
  });

  it('HabitsClient oluşturma ve düzenleme modlarında kategori seçici + özel kategori alanını sunar', () => {
    const clientPath = path.join(process.cwd(), 'src/components/habits/HabitsClient.tsx');
    const clientSrc = fs.readFileSync(clientPath, 'utf8');
    expect(clientSrc).toContain('HABIT_CATEGORY_PRESETS');
    expect(clientSrc).toContain('habit-category-select');
    expect(clientSrc).toContain('habit-custom-category-input');
    expect(clientSrc).toContain('openEditModal');
    expect(clientSrc).toContain("action: isEditing ? 'update' : 'create'");

    const apiPath = path.join(process.cwd(), 'src/app/api/habits/route.ts');
    const apiSrc = fs.readFileSync(apiPath, 'utf8');
    expect(apiSrc).toContain("? body.category.trim().slice(0, 40)");
    expect(apiSrc).toContain(": 'Genel'");
  });
});
