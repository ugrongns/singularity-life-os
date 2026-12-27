import { describe, it, expect } from 'vitest';
import { partitionTodayViewTasks, type TaskItem } from '@/lib/tasks-engine';

function makeTask(overrides: Partial<TaskItem> & { id: string; title: string }): TaskItem {
  return {
    description: null,
    status: 'pending',
    priority: 'medium',
    pillar: 'general',
    is_mit: 0,
    due_date: '2026-12-28',
    due_time: null,
    recurrence: 'none',
    subtasks: [],
    is_family_shared: 0,
    user_id: 'user-1',
    family_id: 'fam-1',
    created_at: '2026-12-28T06:00:00.000Z',
    updated_at: '2026-12-28T06:00:00.000Z',
    ...overrides,
  };
}

describe('Görevler (Bugün) — Önceki Günlerden Kalanlar Ayrımı & Günlük Rutin Tekilleştirme', () => {
  const today = '2026-12-28';

  it('gecikmiş görevleri ve bugünün görevlerini iki ayrı bölüme ayırır', () => {
    const list: TaskItem[] = [
      makeTask({ id: 'ov-1', title: 'BTC Backtest', due_date: '2026-12-26', due_time: '15:00' }),
      makeTask({ id: 'td-1', title: 'Okuma', due_date: '2026-12-28', due_time: '07:00' }),
      makeTask({ id: 'td-done', title: 'Spor', status: 'completed', due_date: '2026-12-28' }),
    ];

    const result = partitionTodayViewTasks(list, today);
    expect(result.overdue.map((e) => e.task.id)).toEqual(['ov-1']);
    expect(result.today.map((e) => e.task.id)).toEqual(['td-1', 'td-done']);
    expect(result.hiddenDuplicateDailyCount).toBe(0);
  });

  it('bugünde zaten aktif kopyası bulunan günlük rutinin dün kalan mükerrer kopyasını gizler ve bugünkü karta işler', () => {
    const list: TaskItem[] = [
      makeTask({
        id: 'daily-old',
        title: 'Dumping & Yarın Yapılacaklar',
        recurrence: 'daily',
        due_date: '2026-12-27',
        due_time: '22:30',
      }),
      makeTask({
        id: 'daily-today',
        title: 'Dumping & Yarın Yapılacaklar',
        recurrence: 'daily',
        due_date: '2026-12-28',
        due_time: '22:30',
      }),
    ];

    const result = partitionTodayViewTasks(list, today);
    expect(result.overdue).toHaveLength(0);
    expect(result.today).toHaveLength(1);
    expect(result.today[0].task.id).toBe('daily-today');
    expect(result.today[0].missedPreviousCount).toBe(1);
    expect(result.today[0].supersededOverdueIds).toEqual(['daily-old']);
    expect(result.hiddenDuplicateDailyCount).toBe(1);
  });

  it('bugünde kopyası olmayan aynı günlük rutinin birden fazla geçmiş kopyasında yalnızca en güncel olanı bırakır', () => {
    const list: TaskItem[] = [
      makeTask({
        id: 'daily-d1',
        title: 'Dumping & Yarın Yapılacaklar',
        recurrence: 'daily',
        due_date: '2026-12-25',
      }),
      makeTask({
        id: 'daily-d2',
        title: 'Dumping & Yarın Yapılacaklar',
        recurrence: 'daily',
        due_date: '2026-12-27',
      }),
    ];

    const result = partitionTodayViewTasks(list, today);
    expect(result.overdue).toHaveLength(1);
    expect(result.overdue[0].task.id).toBe('daily-d2');
    expect(result.overdue[0].missedPreviousCount).toBe(1);
    expect(result.overdue[0].supersededOverdueIds).toEqual(['daily-d1']);
    expect(result.hiddenDuplicateDailyCount).toBe(1);
  });
});
