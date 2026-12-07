import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';

vi.mock('@/db', () => ({
  initDatabase: vi.fn().mockResolvedValue(undefined),
  db: {}
}));

import { computeLinkedHabitProgress } from '../src/lib/events';

describe('Bağlı Alışkanlık Senkronizasyonu ve Ana Sayfa Okuma Hedefi', () => {
  it('okuma alışkanlığında dakika bazlı gerçek ilerlemeyi hesaplar (43/60 -> tamamlanmadı, 60/60 -> tamamlandı)', () => {
    const partial = computeLinkedHabitProgress({
      linkedModule: 'reading',
      targetType: 'timer',
      targetValue: 60,
      unitLabel: 'Dakika',
      reading: { sessionCount: 1, totalMinutes: 43, totalPages: 23 }
    });
    expect(partial).toEqual({ value: 43, isCompleted: 0 });

    const done = computeLinkedHabitProgress({
      linkedModule: 'reading',
      targetType: 'timer',
      targetValue: 60,
      unitLabel: 'Dakika',
      reading: { sessionCount: 2, totalMinutes: 65, totalPages: 35 }
    });
    expect(done).toEqual({ value: 65, isCompleted: 1 });
  });

  it('okuma alışkanlığında sayfa birimli hedefi ve boolean hedefi doğru hesaplar', () => {
    const pagesPartial = computeLinkedHabitProgress({
      linkedModule: 'reading',
      targetType: 'numeric',
      targetValue: 50,
      unitLabel: 'sayfa',
      reading: { sessionCount: 1, totalMinutes: 43, totalPages: 23 }
    });
    expect(pagesPartial).toEqual({ value: 23, isCompleted: 0 });

    const boolDone = computeLinkedHabitProgress({
      linkedModule: 'reading',
      targetType: 'boolean',
      targetValue: 1,
      reading: { sessionCount: 1, totalMinutes: 10, totalPages: 5 }
    });
    expect(boolDone).toEqual({ value: 1, isCompleted: 1 });
  });

  it('antrenman ve su alışkanlıklarında gerçek günlük toplamları hesaplar', () => {
    expect(
      computeLinkedHabitProgress({
        linkedModule: 'workout',
        targetType: 'timer',
        targetValue: 60,
        unitLabel: 'Dakika',
        workout: { sessionCount: 1, totalMinutes: 35 }
      })
    ).toEqual({ value: 35, isCompleted: 0 });

    expect(
      computeLinkedHabitProgress({
        linkedModule: 'water',
        targetType: 'numeric',
        targetValue: 3500,
        unitLabel: 'ml',
        water: { totalAmountMl: 1000, goalMl: 3500 }
      })
    ).toEqual({ value: 1000, isCompleted: 0 });

    expect(
      computeLinkedHabitProgress({
        linkedModule: 'water',
        targetType: 'numeric',
        targetValue: 3,
        unitLabel: 'L',
        water: { totalAmountMl: 3000, goalMl: 3000 }
      })
    ).toEqual({ value: 3, isCompleted: 1 });
  });

  it('TimeContextualFeed sabit 20 sayfa yerine gerçek günlük okuma hedefi ve bugünkü ilerlemeyi kullanır', () => {
    const feedSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/components/home/TimeContextualFeed.tsx'),
      'utf8'
    );
    expect(feedSrc).not.toContain('Günlük hedef: 20 sayfa');
    expect(feedSrc).toContain('libraryData.coach?.dailyTargetPages');
    expect(feedSrc).toContain('todayPages < dailyTargetPages');
  });
});
