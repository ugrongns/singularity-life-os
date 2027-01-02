import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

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

import {
  calculateNextRecurrenceDate,
  expandRecurrenceDatesInRange,
  formatRecurrenceLabel,
  validateAndSerializeRecurrenceRule,
} from '@/lib/tasks/recurrence';
import { GET as getTimeBlocks, POST as postTimeBlocks } from '@/app/api/time-blocks/route';

function createSelectChain<T>(rows: T[]) {
  const chain: Record<string, unknown> = {};
  chain.from = vi.fn(() => chain);
  chain.where = vi.fn(() => chain);
  chain.orderBy = vi.fn(() => chain);
  chain.limit = vi.fn(() => Promise.resolve(rows));
  chain.then = (resolve: (val: T[]) => void) => Promise.resolve(rows).then(resolve);
  return chain;
}

function createInsertChain() {
  const values = vi.fn().mockResolvedValue(undefined);
  return { values };
}

describe('Planlama & İcra — Gelişmiş Periyotlar, Saat/Süre Koruma ve Periyodik Zaman Bloklama', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockGetAuthUser.mockResolvedValue({
      id: 'user-1',
      family_id: 'fam-1',
      username: 'ugur',
      full_name: 'Uğur',
    });
  });

  describe('1. Gelişmiş Periyot Tarih Motoru (recurrence.ts)', () => {
    it('interval_days (2 günde bir / 3 günde bir) tarihlerini doğru hesaplar', () => {
      expect(
        calculateNextRecurrenceDate('2027-01-02', 'interval_days', { interval: 2 })
      ).toBe('2027-01-04');
      expect(
        calculateNextRecurrenceDate('2027-01-02', 'interval_days', JSON.stringify({ interval: 3 }))
      ).toBe('2027-01-05');
    });

    it('weekdays ve weekends hafta sonu/hafta içi geçişlerini doğru yapar', () => {
      // 2027-01-01 = Cuma -> sonraki hafta içi Pazartesi (2027-01-04)
      expect(calculateNextRecurrenceDate('2027-01-01', 'weekdays')).toBe('2027-01-04');
      // 2027-01-04 = Pazartesi -> Salı
      expect(calculateNextRecurrenceDate('2027-01-04', 'weekdays')).toBe('2027-01-05');
      // 2027-01-02 = Cumartesi -> Pazar (2027-01-03), Pazar -> sonraki Cumartesi (2027-01-09)
      expect(calculateNextRecurrenceDate('2027-01-02', 'weekends')).toBe('2027-01-03');
      expect(calculateNextRecurrenceDate('2027-01-03', 'weekends')).toBe('2027-01-09');
    });

    it('weekly ve biweekly haftanın belirli günlerini (Pzt/Çar/Cum, Sal/Per) doğru hesaplar', () => {
      // 2027-01-04 = Pazartesi
      const pztCarCum = { days_of_week: [1, 3, 5] };
      expect(calculateNextRecurrenceDate('2027-01-04', 'weekly', pztCarCum)).toBe('2027-01-06');
      expect(calculateNextRecurrenceDate('2027-01-06', 'weekly', pztCarCum)).toBe('2027-01-08');
      expect(calculateNextRecurrenceDate('2027-01-08', 'weekly', pztCarCum)).toBe('2027-01-11');

      // Biweekly Sal/Per: 2027-01-05 (Sal) -> 2027-01-07 (Per) -> 2 hafta sonra Salı (2027-01-19)
      const salPer = { days_of_week: [2, 4] };
      expect(calculateNextRecurrenceDate('2027-01-05', 'biweekly', salPer)).toBe('2027-01-07');
      expect(calculateNextRecurrenceDate('2027-01-07', 'biweekly', salPer)).toBe('2027-01-19');
    });

    it('monthly gelişmiş kurallar (last_day, nth_weekday), quarterly ve yearly artık yıl geçişlerini doğru hesaplar', () => {
      expect(
        calculateNextRecurrenceDate('2027-01-31', 'monthly', { monthly_mode: 'last_day' })
      ).toBe('2027-02-28');
      expect(
        calculateNextRecurrenceDate('2027-02-28', 'monthly', { monthly_mode: 'last_day' })
      ).toBe('2027-03-31');

      // 2027-02 ilk Pazartesi: 2027-02-01 Pazartesi
      expect(
        calculateNextRecurrenceDate('2027-01-04', 'monthly', {
          monthly_mode: 'nth_weekday',
          nth_week: 1,
          weekday: 1,
        })
      ).toBe('2027-02-01');

      // 2027-02 son Cuma: 2027-02-26
      expect(
        calculateNextRecurrenceDate('2027-01-29', 'monthly', {
          monthly_mode: 'nth_weekday',
          nth_week: -1,
          weekday: 5,
        })
      ).toBe('2027-02-26');

      // 3 ayda bir (quarterly): 2027-01-31 -> 2027-04-30
      expect(calculateNextRecurrenceDate('2027-01-31', 'quarterly')).toBe('2027-04-30');

      // Yıllık artık yıl: 2028-02-29 -> 2029-02-28
      expect(calculateNextRecurrenceDate('2028-02-29', 'yearly')).toBe('2029-02-28');
    });

    it('expandRecurrenceDatesInRange tekrar limiti ve bitiş tarihini uygular', () => {
      const dates = expandRecurrenceDatesInRange({
        anchorDate: '2027-01-04',
        recurrence: 'interval_days',
        recurrenceRule: { interval: 2 },
        recurrenceLimit: 3,
        currentCount: 1,
        rangeStart: '2027-01-04',
        rangeEnd: '2027-01-20',
        includeAnchor: true,
      });
      expect(dates).toEqual(['2027-01-04', '2027-01-06', '2027-01-08']);
    });

    it('validateAndSerializeRecurrenceRule geçersiz girdileri reddeder ve formatRecurrenceLabel doğru TR etiket döner', () => {
      expect(validateAndSerializeRecurrenceRule('interval_days', { interval: 1 }).error).toBeTruthy();
      expect(validateAndSerializeRecurrenceRule('interval_days', { interval: 2 }).ruleJson).toBe(
        '{"interval":2}'
      );
      expect(formatRecurrenceLabel('interval_days', '{"interval":2}')).toBe('2 Günde Bir');
      expect(formatRecurrenceLabel('weekly', '{"days_of_week":[1,3,5]}')).toBe('Pzt, Çar, Cum');
      expect(formatRecurrenceLabel('weekdays')).toBe('Hafta İçi (Pzt–Cum)');
      expect(formatRecurrenceLabel('monthly', '{"monthly_mode":"last_day"}')).toBe('Her Ayın Son Günü');
    });
  });

  describe('2. Zaman Bloklama Saat/Süre Koruma & Tekrar Tıklama Koruması', () => {
    it('görevde due_time ve focus_planned_minutes tanımlıysa çakışma olsa bile saati ve süreyi (10dk dahil) değiştirmez', async () => {
      mockSelect
        .mockReturnValueOnce(
          createSelectChain([
            {
              id: 'task-spor',
              title: 'Spor',
              description: 'Antrenman',
              subtasks_json: '[]',
              due_date: '2026-12-31',
              due_time: '08:00',
              focus_planned_minutes: 90,
              recurrence: 'interval_days',
              recurrence_rule_json: '{"interval":2}',
              user_id: 'user-1',
              family_id: 'fam-1',
            },
          ])
        )
        .mockReturnValueOnce(createSelectChain([])) // existingLinked yok
        .mockReturnValueOnce(
          createSelectChain([
            { start_time: '08:00', end_time: '09:00' }, // çakışan Okuma bloğu!
          ])
        );

      const insertChain = createInsertChain();
      mockInsert.mockReturnValueOnce(insertChain);

      const res = await postTimeBlocks(
        new NextRequest('http://localhost/api/time-blocks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'schedule_from_task',
            task_id: 'task-spor',
            date: '2026-12-31',
            auto_slot: true, // istemci true yollasa dahi due_time varken kaydırmamalı!
          }),
        })
      );
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.already_scheduled).toBe(false);
      expect(json.shifted).toBe(false);
      expect(json.has_conflict).toBe(true);
      expect(json.is_recurring).toBe(true);
      expect(json.data.start_time).toBe('08:00');
      expect(json.data.end_time).toBe('09:30');
    });

    it('5-14 dk arası kısa görev süresini 15 dkya uzatmadan birebir korur', async () => {
      mockSelect
        .mockReturnValueOnce(
          createSelectChain([
            {
              id: 'task-short',
              title: 'Hızlı Esneme',
              due_date: '2026-12-31',
              due_time: '07:00',
              focus_planned_minutes: 10,
              recurrence: 'none',
              user_id: 'user-1',
              family_id: 'fam-1',
            },
          ])
        )
        .mockReturnValueOnce(createSelectChain([]))
        .mockReturnValueOnce(createSelectChain([]));

      const insertChain = createInsertChain();
      mockInsert.mockReturnValueOnce(insertChain);

      const res = await postTimeBlocks(
        new NextRequest('http://localhost/api/time-blocks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'schedule_from_task',
            task_id: 'task-short',
            date: '2026-12-31',
          }),
        })
      );
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.data.start_time).toBe('07:00');
      expect(json.data.end_time).toBe('07:10');
    });
  });

  describe('3. GET /api/time-blocks Periyodik Zaman Bloğu Projeksiyonu', () => {
    it('zaman bloklamaya eklenmiş 2 günde bir görevi haftalık görünümde ilgili günlere otomatik yansıtır ve mükerrer üretmez', async () => {
      const anchorBlock = {
        id: 'tb-spor-anchor',
        user_id: 'user-1',
        family_id: null,
        title: 'Spor',
        category: 'health',
        date: '2027-01-04',
        start_time: '08:00',
        end_time: '09:30',
        color: '#10B981',
        is_completed: 0,
        is_family_shared: 0,
        linked_task_id: 'task-spor',
        linked_book_id: null,
        linked_habit_id: null,
        notes: 'Gün aşırı spor',
        created_at: '2027-01-04T05:00:00.000Z',
        updated_at: '2027-01-04T05:00:00.000Z',
      };

      const pendingTasks = [
        {
          id: 'task-spor',
          title: 'Spor',
          priority: 'medium',
          due_date: '2027-01-04',
          due_time: '08:00',
          focus_planned_minutes: 90,
          recurrence: 'interval_days',
          recurrence_rule_json: '{"interval":2}',
          recurrence_end_date: null,
          recurrence_limit: null,
          recurrence_count: 1,
        },
        {
          id: 'task-unscheduled-routine',
          title: 'Takvime Eklenmemiş Rutin',
          priority: 'low',
          due_date: '2027-01-04',
          due_time: '12:00',
          focus_planned_minutes: 30,
          recurrence: 'daily',
          recurrence_rule_json: null,
          recurrence_end_date: null,
          recurrence_limit: null,
          recurrence_count: 1,
        },
      ];

      mockSelect
        .mockReturnValueOnce(createSelectChain([anchorBlock])) // blockRows in range
        .mockReturnValueOnce(createSelectChain(pendingTasks)) // pendingTasks
        .mockReturnValueOnce(createSelectChain([])) // activeBooks
        .mockReturnValueOnce(createSelectChain([])) // activeHabits
        .mockReturnValueOnce(createSelectChain([])) // familyUserRows
        .mockReturnValueOnce(createSelectChain([])) // familyMemberRows
        .mockReturnValueOnce(createSelectChain([anchorBlock])); // linkedTaskBlockRows

      const res = await getTimeBlocks(
        new NextRequest('http://localhost/api/time-blocks?from=2027-01-04&to=2027-01-10')
      );
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);

      const blocks = json.data.blocks as Array<{
        date: string;
        start_time: string;
        end_time: string;
        is_virtual?: boolean;
        recurrence_label?: string | null;
        title: string;
      }>;

      // 2027-01-04 (gerçek), 06, 08, 10 (sanal) -> 4 blok; takvime eklenmemiş rutin projekte edilmemeli!
      expect(blocks.map((b) => b.date)).toEqual([
        '2027-01-04',
        '2027-01-06',
        '2027-01-08',
        '2027-01-10',
      ]);
      expect(blocks[0].is_virtual).toBe(false);
      expect(blocks[1].is_virtual).toBe(true);
      expect(blocks[1].start_time).toBe('08:00');
      expect(blocks[1].end_time).toBe('09:30');
      expect(blocks[1].recurrence_label).toBe('2 Günde Bir');

      // Planlanmış vs Planlanmamış işaretlemesi
      const unsched = json.data.unscheduledTasks as Array<{ id: string; is_scheduled: boolean }>;
      expect(unsched.find((t) => t.id === 'task-spor')?.is_scheduled).toBe(true);
      expect(unsched.find((t) => t.id === 'task-unscheduled-routine')?.is_scheduled).toBe(false);
    });
  });
});
