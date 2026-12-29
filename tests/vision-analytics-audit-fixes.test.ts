import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import fs from 'fs';
import path from 'path';
import { PgDialect } from 'drizzle-orm/pg-core';
import * as schema from '../src/db/schema';

const {
  mockGetAuthUser,
  mockFetchLiveExchangeRates,
  mockSelect,
  mockInsert,
  mockUpdate,
  mockDelete,
  mockTransaction,
} = vi.hoisted(() => ({
  mockGetAuthUser: vi.fn(),
  mockFetchLiveExchangeRates: vi.fn(),
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  getAuthUser: mockGetAuthUser,
}));

vi.mock('@/lib/market-data', () => ({
  fetchLiveExchangeRates: mockFetchLiveExchangeRates,
}));

vi.mock('@/db', () => ({
  initDatabase: vi.fn().mockResolvedValue(undefined),
  db: {
    select: (...args: unknown[]) => mockSelect(...args),
    insert: (...args: unknown[]) => mockInsert(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
    transaction: (...args: unknown[]) => mockTransaction(...args),
  },
}));

import { GET as getAnalytics } from '../src/app/api/analytics/route';
import { GET as getAnalyticsCalendar } from '../src/app/api/analytics/calendar/route';
import { GET as getOkr, POST as postOkr } from '../src/app/api/okr/route';
import { isTransferTransaction, isIncomeTransaction } from '../src/lib/financial-habits';

interface RecordedQuery {
  table: unknown;
  sql: string;
  params: unknown[];
  hasOrderBy: boolean;
  limitValue?: number;
}

function setupMockDb(tableRows: Map<unknown, unknown[]>) {
  const dialect = new PgDialect();
  const recordedQueries: RecordedQuery[] = [];

  mockSelect.mockImplementation(() => {
    let rows: unknown[] = [];
    let currentRecord: RecordedQuery | null = null;

    const chain: Record<string, unknown> = {
      from: (table: unknown) => {
        rows = tableRows.get(table) ?? [];
        currentRecord = { table, sql: '', params: [], hasOrderBy: false };
        recordedQueries.push(currentRecord);
        return chain;
      },
      leftJoin: () => chain,
      where: (expr: unknown) => {
        if (currentRecord) {
          try {
            const compiled = dialect.sqlToQuery(expr as never);
            currentRecord.sql = compiled.sql;
            currentRecord.params = compiled.params;
          } catch {
            currentRecord.sql = String(expr);
          }
        }
        return chain;
      },
      orderBy: () => {
        if (currentRecord) currentRecord.hasOrderBy = true;
        return chain;
      },
      limit: (n: number) => {
        if (currentRecord) currentRecord.limitValue = n;
        return Promise.resolve(rows);
      },
      then: (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
        Promise.resolve(rows).then(onFulfilled, onRejected),
    };
    return chain;
  });

  mockInsert.mockImplementation(() => ({
    values: () => Promise.resolve([]),
  }));

  mockUpdate.mockImplementation(() => ({
    set: () => ({
      where: () => Promise.resolve([]),
    }),
  }));

  mockDelete.mockImplementation(() => ({
    where: () => Promise.resolve([]),
  }));

  mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      insert: () => ({ values: () => Promise.resolve([]) }),
      update: () => ({ set: () => ({ where: () => Promise.resolve([]) }) }),
    })
  );

  return recordedQueries;
}

describe('🔭 #10 Vizyon & Analitik Denetim Regresyon Testleri (P0-1..P2-2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchLiveExchangeRates.mockResolvedValue({
      USD_TRY: 40,
      EUR_TRY: 43,
      GBP_TRY: 50,
      GOLD_GRAM_TRY: 3200,
      GOLD_CEYREK_TRY: 5200,
      BTC_TRY: 3500000,
      source: 'truncgil',
      lastUpdated: new Date().toISOString(),
    });
  });

  it('P0-1: /api/analytics, /api/analytics/calendar ve /api/okr sağlık/wellness sorgularında member_id izolasyonu (IS NULL veya birincil self profil) uygulamalıdır', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'user-1', family_id: 'fam-1' });

    // 1) Analytics API (birincil self member id mevcutken)
    const analyticsQueries = setupMockDb(
      new Map<unknown, unknown[]>([
        [schema.familyMembers, [{ id: 'fm-self-1' }]],
      ])
    );
    const resAna = await getAnalytics();
    expect(resAna.status).toBe(200);

    for (const tbl of [
      schema.workoutSessions,
      schema.waterIntakeLogs,
      schema.fastingSessions,
      schema.nutritionMeals,
      schema.smartScaleLogs,
      schema.biometrics,
      schema.sleepLogs,
      schema.moodLogs,
      schema.supplementRoutines,
    ]) {
      const q = analyticsQueries.find((x) => x.table === tbl);
      expect(q).toBeDefined();
      expect(q!.sql.toLowerCase()).toContain('member_id');
      expect(q!.sql.toLowerCase()).toContain('is null');
      expect(q!.params).toContain('fm-self-1');
    }

    // 2) Calendar API (self member yokken yalnızca member_id IS NULL)
    const calQueries = setupMockDb(new Map<unknown, unknown[]>());
    const resCal = await getAnalyticsCalendar(
      new Request('http://localhost/api/analytics/calendar?days=90')
    );
    expect(resCal.status).toBe(200);

    for (const tbl of [schema.fastingSessions, schema.waterIntakeLogs]) {
      const q = calQueries.find((x) => x.table === tbl);
      expect(q).toBeDefined();
      expect(q!.sql.toLowerCase()).toContain('member_id');
      expect(q!.sql.toLowerCase()).toContain('is null');
    }

    // 3) OKR API workoutSessions member_id izolasyonu
    const okrQueries = setupMockDb(
      new Map<unknown, unknown[]>([
        [schema.familyMembers, [{ id: 'fm-self-1' }]],
      ])
    );
    const resOkr = await getOkr(new NextRequest('http://localhost/api/okr?period=2026-Q4'));
    expect(resOkr.status).toBe(200);
    const okrWorkoutQuery = okrQueries.find((x) => x.table === schema.workoutSessions);
    expect(okrWorkoutQuery).toBeDefined();
    expect(okrWorkoutQuery!.sql.toLowerCase()).toContain('member_id');
    expect(okrWorkoutQuery!.params).toContain('fm-self-1');
  });

  it('P0-2: Ay başı kişisel enflasyon elma-elma MTD penceresiyle hesaplanmalı, FIRE tasarruf oranı normalize gideri baz almalı ve "Havaalanı transferi" gibi gerçek giderler virman sanılmamalıdır', async () => {
    vi.useFakeTimers();
    try {
      // Ayın 3. günü (2026-11-03)
      vi.setSystemTime(new Date('2026-11-03T12:00:00Z'));
      mockGetAuthUser.mockResolvedValue({ id: 'user-1', family_id: 'fam-1' });

      // Gerçek harcama notunda "transfer" geçse bile virman sayılmamalı
      expect(
        isTransferTransaction({
          id: 'tx-taxi',
          amount: 1200,
          transaction_date: '2026-11-02',
          merchant: 'BiTaksi',
          notes: 'Havaalanı transferi',
          category_type: 'expense',
        })
      ).toBe(false);
      // Gerçek vergi ödemesi gelir sanılmamalı
      expect(
        isIncomeTransaction({
          id: 'tx-tax',
          amount: 3000,
          transaction_date: '2026-11-02',
          merchant: 'Vergi Dairesi',
          notes: 'Gelir vergisi ödemesi',
          category_type: 'expense',
        })
      ).toBe(false);

      setupMockDb(
        new Map<unknown, unknown[]>([
          [
            schema.categories,
            [
              { id: 'cat-exp', name: 'Genel', type: 'expense', monthly_budget_limit: 30000, family_id: 'fam-1' },
            ],
          ],
          [
            schema.transactions,
            [
              // Bu ay maaş 50.000 TL
              { id: 'tx-inc', amount: 50000, currency: 'TRY', transaction_date: '2026-11-01', merchant: 'Maaş' },
              // Bu ay 1..3 Kasım harcaması: 2.000 + 1.000 (Havaalanı transferi) = 3.000 TL
              { id: 'tx-nov-1', amount: 2000, currency: 'TRY', transaction_date: '2026-11-02', category_id: 'cat-exp', merchant: 'Market' },
              { id: 'tx-nov-2', amount: 1000, currency: 'TRY', transaction_date: '2026-11-03', category_id: 'cat-exp', merchant: 'BiTaksi', notes: 'Havaalanı transferi' },
              // Geçen ay 1..3 Ekim harcaması: 2.500 TL
              { id: 'tx-oct-early', amount: 2500, currency: 'TRY', transaction_date: '2026-10-02', category_id: 'cat-exp', merchant: 'Market' },
              // Geçen ay 25 Ekim büyük kira/fatura (25.000 TL) — MTD penceresi (1..3) dışında olduğu için karşılaştırmayı bozmamalı!
              { id: 'tx-oct-late', amount: 25000, currency: 'TRY', transaction_date: '2026-10-25', category_id: 'cat-exp', merchant: 'Kira' },
            ],
          ],
        ])
      );

      const res = await getAnalytics();
      const json = await res.json();
      expect(res.status).toBe(200);

      // MTD Enflasyon: (3000 - 2500) / 2500 = +%20 (25.000 TL'lik 25 Ekim harcaması dahil edilip %-89 çıkmamalı!)
      expect(json.data.inflationMetrics.personalInflationRate).toBe(20);

      // FIRE Tasarruf: Gelir 50.000 - Normalize/Bütçe Gider 30.000 = 20.000 TL (%40), kısmi 3.000 TL çıkarılıp 47.000 TL (%94) olmamalı!
      expect(json.data.fireMetrics.monthlyLivingExpense).toBe(30000);
      expect(json.data.fireMetrics.monthlySavingsEst).toBe(20000);
      expect(json.data.fireMetrics.savingsRatePercent).toBe(40);
    } finally {
      vi.useRealTimers();
    }
  });

  it('P1-2: /api/okr tarihsiz eski kitap ve görevleri canlı metrikten hariç tutmalı ve geçersiz enum değerlerini 400 ile reddetmelidir', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-11-18T12:00:00Z'));
      mockGetAuthUser.mockResolvedValue({ id: 'user-1', family_id: 'fam-1' });

      setupMockDb(
        new Map<unknown, unknown[]>([
          [
            schema.books,
            [
              { id: 'b-this-year', finish_date: '2026-06-15' },
              { id: 'b-null-date', finish_date: null }, // Tarihsiz eski kitap sayılmamalı
              { id: 'b-old-year', finish_date: '2024-05-01' },
            ],
          ],
          [
            schema.tasks,
            [
              { id: 't-recent', completed_at: '2026-11-10T22:30:00.000Z' }, // TR 2026-11-11 -> sayılır
              { id: 't-null', completed_at: null }, // Tarihsiz görev sayılmamalı
              { id: 't-old', completed_at: '2026-09-01T10:00:00.000Z' }, // >30 gün -> sayılmamalı
            ],
          ],
        ])
      );

      const getRes = await getOkr(new NextRequest('http://localhost/api/okr?period=2026-Q4'));
      const getJson = await getRes.json();
      expect(getRes.status).toBe(200);
      expect(getJson.data.liveMetrics.books_year).toBe(1);
      expect(getJson.data.liveMetrics.tasks_30d).toBe(1);

      // Enum beyaz liste doğrulaması
      setupMockDb(
        new Map<unknown, unknown[]>([
          [schema.okrObjectives, [{ id: 'obj-1', user_id: 'user-1' }]],
          [schema.okrKeyResults, [{ id: 'kr-1', user_id: 'user-1', current_value: 10, confidence: 'on_track' }]],
        ])
      );

      const badPillar = await postOkr(
        new NextRequest('http://localhost/api/okr', {
          method: 'POST',
          body: JSON.stringify({ action: 'create_objective', title: 'Test', pillar_id: 'invalid_pillar' }),
        })
      );
      expect(badPillar.status).toBe(400);

      const badStatus = await postOkr(
        new NextRequest('http://localhost/api/okr', {
          method: 'POST',
          body: JSON.stringify({ action: 'update_objective', id: 'obj-1', status: 'hacked_status' }),
        })
      );
      expect(badStatus.status).toBe(400);

      const badKrType = await postOkr(
        new NextRequest('http://localhost/api/okr', {
          method: 'POST',
          body: JSON.stringify({ action: 'create_kr', objective_id: 'obj-1', title: 'KR', kr_type: 'unknown' }),
        })
      );
      expect(badKrType.status).toBe(400);

      const badConf = await postOkr(
        new NextRequest('http://localhost/api/okr', {
          method: 'POST',
          body: JSON.stringify({ action: 'record_check_in', key_result_id: 'kr-1', new_value: 20, confidence: 'bad_conf' }),
        })
      );
      expect(badConf.status).toBe(400);
    } finally {
      vi.useRealTimers();
    }
  });

  it('P1-3: /api/analytics/calendar tüm zaman serisi sorgularında deterministik orderBy ve artırılmış limit kullanmalıdır', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'user-1', family_id: 'fam-1' });
    const queries = setupMockDb(new Map<unknown, unknown[]>());

    const res = await getAnalyticsCalendar(
      new Request('http://localhost/api/analytics/calendar?days=365')
    );
    expect(res.status).toBe(200);

    for (const tbl of [
      schema.fastingSessions,
      schema.readingSessions,
      schema.transactions,
      schema.waterIntakeLogs,
      schema.tasks,
      schema.habitLogs,
    ]) {
      const q = queries.find((x) => x.table === tbl);
      expect(q).toBeDefined();
      expect(q!.hasOrderBy).toBe(true);
    }

    expect(queries.find((x) => x.table === schema.transactions)?.limitValue).toBe(5000);
    expect(queries.find((x) => x.table === schema.tasks)?.limitValue).toBe(2500);
  });

  it('P1-1, P1-2, P1-3, P1-4, P2-1, P2-2: OKR, AddTaskModal ve LifeCalendarHeatmap UI sözleşmeleri eksiksiz olmalıdır', () => {
    const root = path.resolve(__dirname, '..');
    const okrClient = fs.readFileSync(path.join(root, 'src/components/okr/OkrClient.tsx'), 'utf8');
    const addTaskModal = fs.readFileSync(path.join(root, 'src/components/modals/AddTaskModal.tsx'), 'utf8');
    const heatmap = fs.readFileSync(path.join(root, 'src/components/analytics/LifeCalendarHeatmap.tsx'), 'utf8');

    // P1-1: OKR -> Task kaynak izi
    expect(okrClient).toContain("source_module: 'okr'");
    expect(okrClient).toContain('source_ref_id: kr.id');
    expect(addTaskModal).toContain('payload.source_module = initialData.source_module');
    expect(addTaskModal).toContain('payload.source_ref_id = initialData.source_ref_id');

    // P1-2 & P1-4: OkrClient hata/Tekrar Dene UI + singularity-refresh dinleyicisi
    expect(okrClient).toContain('fetchError');
    expect(okrClient).toContain('Tekrar Dene');
    expect(okrClient).toContain("window.addEventListener('singularity-refresh'");

    // P2-1: ModalShell erişilebilirliği & dynamic AddTaskModal
    expect(okrClient).toContain("import dynamic from 'next/dynamic'");
    expect(okrClient).toContain("import ModalShell from '@/components/ui/ModalShell'");
    expect(okrClient).not.toContain('<div className="modal-overlay"');

    // P1-3 & P2-2: LifeCalendarHeatmap Tekrar Dene butonu & ay başlıkları
    expect(heatmap).toContain('onClick={fetchHeatmap}');
    expect(heatmap).toContain('Tekrar Dene');
    expect(heatmap).toContain("['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']");
    expect(heatmap).toContain('monthLabels.map');
  });
});
