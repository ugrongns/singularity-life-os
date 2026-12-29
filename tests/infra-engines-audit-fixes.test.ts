import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { PgDialect } from 'drizzle-orm/pg-core';
import * as schema from '../src/db/schema';

const {
  mockGetAuthUser,
  mockSelect,
  mockInsert,
  mockUpdate,
  mockTransaction,
} = vi.hoisted(() => ({
  mockGetAuthUser: vi.fn(),
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  getAuthUser: mockGetAuthUser,
}));

vi.mock('@/db', () => ({
  initDatabase: vi.fn().mockResolvedValue(undefined),
  db: {
    select: (...args: unknown[]) => mockSelect(...args),
    insert: (...args: unknown[]) => mockInsert(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
    transaction: (...args: unknown[]) => mockTransaction(...args),
  },
}));

import { GET as getSearch } from '../src/app/api/search/route';
import { POST as postVoiceCommand } from '../src/app/api/voice-command/route';
import { eventBus, EVENTS } from '../src/lib/events';

interface RecordedQuery {
  table: unknown;
  sql: string;
  params: unknown[];
}

function setupTableSelectMock(tableRows: Map<unknown, unknown[]>) {
  const dialect = new PgDialect();
  const recorded: RecordedQuery[] = [];

  mockSelect.mockImplementation(() => {
    let rows: unknown[] = [];
    let currentTable: unknown = null;
    const chain: Record<string, unknown> = {
      from: (table: unknown) => {
        currentTable = table;
        rows = tableRows.get(table) ?? [];
        return chain;
      },
      where: (expr: unknown) => {
        try {
          const compiled = dialect.sqlToQuery(expr as never);
          recorded.push({ table: currentTable, sql: compiled.sql, params: compiled.params });
        } catch {
          recorded.push({ table: currentTable, sql: String(expr), params: [] });
        }
        return chain;
      },
      orderBy: () => chain,
      for: () => Promise.resolve(rows),
      limit: (n: number) => Promise.resolve(rows.slice(0, n)),
      then: (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
        Promise.resolve(rows).then(onFulfilled, onRejected),
    };
    return chain;
  });

  return recorded;
}

describe('🧱 #13 Altyapı & Çapraz Motorlar (P0-1, P0-2, P1-3) Regresyon Testleri', () => {
  const originalInternalKey = process.env.INTERNAL_SERVICE_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({
      id: 'user-1',
      family_id: 'fam-1',
      role: 'admin',
    });
    mockInsert.mockImplementation(() => ({
      values: () => Promise.resolve([]),
    }));
    mockUpdate.mockImplementation(() => ({
      set: () => ({
        where: () => Promise.resolve([]),
      }),
    }));
  });

  afterEach(() => {
    if (originalInternalKey === undefined) delete process.env.INTERNAL_SERVICE_KEY;
    else process.env.INTERNAL_SERVICE_KEY = originalInternalKey;
  });

  it('P0-1: GET /api/search yetkisiz istekte 401 dönmeli, bookQuotes sorgusunu yalnızca user_id veya görünür kitap IDleri ile sınırlamalı, walletsAccounts ortak NULL user_id desteklemeli ve private no-store başlığı dönmelidir', async () => {
    mockGetAuthUser.mockResolvedValueOnce(null);
    const unauthRes = await getSearch(new Request('http://localhost/api/search?q=kitap'));
    expect(unauthRes.status).toBe(401);

    const queries = setupTableSelectMock(
      new Map<unknown, unknown[]>([
        [schema.books, [{ id: 'book-visible-1', title: 'Sapiens', author: 'Harari', status: 'reading', current_page: 20, total_pages: 400 }]],
        [schema.bookQuotes, [{ id: 'q-1', quote_text: 'Sapiens alıntı', reflection_note: null, page_number: 12 }]],
      ])
    );

    const res = await getSearch(new Request('http://localhost/api/search?q=sapiens'));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(res.headers.get('cache-control')).toBe('private, no-store');

    const quoteQuery = queries.find((q) => q.table === schema.bookQuotes);
    expect(quoteQuery).toBeDefined();
    expect(quoteQuery!.sql).toContain('"book_quotes"."user_id" =');
    expect(quoteQuery!.sql).toContain('"book_quotes"."book_id" in');
    expect(quoteQuery!.sql).not.toContain('"book_quotes"."family_id"');
    expect(quoteQuery!.params).toContain('book-visible-1');

    const walletQuery = queries.find((q) => q.table === schema.walletsAccounts);
    expect(walletQuery).toBeDefined();
    expect(walletQuery!.sql.toLowerCase()).toContain('"wallets_accounts"."user_id" is null');
  });

  it('P0-2a: POST /api/voice-command internal service çağrısında target_user_id yoksa rastgele master hesaba düşmeden 401 dönmelidir', async () => {
    process.env.INTERNAL_SERVICE_KEY = 'internal-test-key-xyz';
    mockGetAuthUser.mockResolvedValue(null);

    const res = await postVoiceCommand(
      new Request('http://localhost/api/voice-command', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-service-key': 'internal-test-key-xyz',
        },
        body: JSON.stringify({
          action: 'execute',
          actions: [{ type: 'task', title: 'Test', icon: '🎯', details: { title: 'Test' } }],
        }),
      })
    );

    expect(res.status).toBe(401);
    expect(mockSelect).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('P0-2b: POST /api/voice-command harcamada USD ve kredi/vadeli hesaplarını reddetmeli, TRY harcamasında kuruş yuvarlaması ve TRANSACTION_CREATED olayı çalıştırmalıdır', async () => {
    const setupTxWithWallet = (wallet: Record<string, unknown>) => {
      let updatedBal: number | null = null;
      mockTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          select: () => ({
            from: () => ({
              where: () => ({
                for: async () => [wallet],
              }),
            }),
          }),
          insert: () => ({ values: async () => undefined }),
          update: () => ({
            set: (val: Record<string, unknown>) => ({
              where: async () => {
                if (typeof val.balance === 'number') updatedBal = val.balance;
              },
            }),
          }),
        };
        return cb(tx);
      });
      return () => updatedBal;
    };

    // 1) USD cüzdan reddedilmeli
    setupTxWithWallet({ id: 'w-usd', name: 'Dolar', type: 'checking', currency: 'USD', balance: 5000, is_active: 1, user_id: 'user-1', family_id: 'fam-1' });
    const usdRes = await postVoiceCommand(
      new Request('http://localhost/api/voice-command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'execute',
          actions: [{ type: 'expense', title: 'Market', icon: '💳', details: { amount: 100, merchant: 'Migros', wallet_id: 'w-usd' } }],
        }),
      })
    );
    expect(usdRes.status).toBe(400);

    // 2) Vadeli mevduat / kredi hesabı reddedilmeli
    setupTxWithWallet({ id: 'w-td', name: 'Vadeli', type: 'time_deposit', currency: 'TRY', balance: 50000, is_active: 1, user_id: 'user-1', family_id: 'fam-1' });
    const tdRes = await postVoiceCommand(
      new Request('http://localhost/api/voice-command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'execute',
          actions: [{ type: 'expense', title: 'Market', icon: '💳', details: { amount: 100, merchant: 'Migros', wallet_id: 'w-td' } }],
        }),
      })
    );
    expect(tdRes.status).toBe(400);

    // 3) Geçerli TRY cüzdanda kuruş yuvarlaması (100 - 19.99 = 80.01) ve TRANSACTION_CREATED olayı
    const emitSpy = vi.spyOn(eventBus, 'emit').mockResolvedValue(undefined);
    const getUpdatedBal = setupTxWithWallet({ id: 'w-try', name: 'Vadesiz', type: 'checking', currency: 'TRY', balance: 100, is_active: 1, user_id: 'user-1', family_id: 'fam-1' });
    const okRes = await postVoiceCommand(
      new Request('http://localhost/api/voice-command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'execute',
          actions: [{ type: 'expense', title: 'Kahve', icon: '💳', details: { amount: 19.99, merchant: 'Kahve', wallet_id: 'w-try' } }],
        }),
      })
    );
    expect(okRes.status).toBe(200);
    expect(getUpdatedBal()).toBe(80.01);
    expect(emitSpy).toHaveBeenCalledWith(EVENTS.TRANSACTION_CREATED, expect.objectContaining({ amount: 19.99, user_id: 'user-1' }));
    emitSpy.mockRestore();
  });

  it('P0-2c: POST /api/voice-command reading aksiyonu readingSessions + READING_SESSION_COMPLETED tetiklemeli ve supplement aksiyonu member_id izolasyonu + db.transaction kullanmalıdır', async () => {
    const emitSpy = vi.spyOn(eventBus, 'emit').mockResolvedValue(undefined);
    const insertedTables: unknown[] = [];
    mockInsert.mockImplementation((table: unknown) => ({
      values: async () => {
        insertedTables.push(table);
      },
    }));

    setupTableSelectMock(
      new Map<unknown, unknown[]>([
        [schema.books, [{ id: 'b-1', title: 'Atomik Alışkanlıklar', current_page: 10, total_pages: 300, status: 'reading', start_date: '2026-12-01' }]],
      ])
    );

    const readRes = await postVoiceCommand(
      new Request('http://localhost/api/voice-command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'execute',
          actions: [{ type: 'reading', title: '25 Sayfa', icon: '📚', details: { pages: 25 } }],
        }),
      })
    );
    expect(readRes.status).toBe(200);
    expect(insertedTables).toContain(schema.readingSessions);
    expect(emitSpy).toHaveBeenCalledWith(EVENTS.READING_SESSION_COMPLETED, expect.objectContaining({ userId: 'user-1' }));
    emitSpy.mockRestore();

    // Supplement: member_id izolasyonu + db.transaction
    const queries = setupTableSelectMock(
      new Map<unknown, unknown[]>([
        [schema.familyMembers, [{ id: 'fm-self-1' }]],
        [schema.supplementRoutines, [{ id: 's-1', name: 'D3', dose: '1000 IU', timing: 'Sabah', frequency_type: 'daily', last_taken_date: '2026-12-28', streak_days: 3, remaining_pills: 20, member_id: 'fm-self-1' }]],
      ])
    );
    mockTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        update: () => ({ set: () => ({ where: async () => undefined }) }),
        insert: () => ({ values: async () => undefined }),
      })
    );

    const suppRes = await postVoiceCommand(
      new Request('http://localhost/api/voice-command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'execute',
          actions: [{ type: 'supplement', title: 'Takviye', icon: '💊', details: { is_taken_today: 1 } }],
        }),
      })
    );
    expect(suppRes.status).toBe(200);
    expect(mockTransaction).toHaveBeenCalledTimes(1);
    const suppQuery = queries.find((q) => q.table === schema.supplementRoutines);
    expect(suppQuery).toBeDefined();
    expect(suppQuery!.sql.toLowerCase()).toContain('member_id');
    expect(suppQuery!.params).toContain('fm-self-1');
  });

  it('P1-3: events.ts HMR tekilleştirme ve özel/döviz/transfer filtresi, db/index.ts ise serverless timeout ayarları içermelidir', () => {
    const root = path.resolve(__dirname, '..');
    const eventsSrc = fs.readFileSync(path.join(root, 'src/lib/events.ts'), 'utf8');
    const dbIndexSrc = fs.readFileSync(path.join(root, 'src/db/index.ts'), 'utf8');

    expect(eventsSrc).toContain('__singularity_event_listeners_registered__');
    expect(eventsSrc).toContain('isTransferTransaction');
    expect(eventsSrc).toContain('isIncomeTransaction');
    expect(eventsSrc).toContain('eq(transactions.is_family_shared, 1)');
    expect(eventBus.listenerCount(EVENTS.TRANSACTION_CREATED)).toBe(1);

    expect(dbIndexSrc).toContain('idle_timeout: 20');
    expect(dbIndexSrc).toContain('connect_timeout: 10');
  });

  it('P1-1, P1-2, P1-4, P2-1, P2-2: SharedLayout, CommandPaletteModal, VoiceCommandModal, PwaManager ve NotificationHub UI sözleşmeleri eksiksiz olmalıdır', () => {
    const root = path.resolve(__dirname, '..');
    const sharedLayout = fs.readFileSync(path.join(root, 'src/components/layout/SharedLayout.tsx'), 'utf8');
    const cmdPalette = fs.readFileSync(path.join(root, 'src/components/modals/CommandPaletteModal.tsx'), 'utf8');
    const voiceModal = fs.readFileSync(path.join(root, 'src/components/modals/VoiceCommandModal.tsx'), 'utf8');
    const pwaManager = fs.readFileSync(path.join(root, 'src/components/layout/PwaManager.tsx'), 'utf8');
    const notifHub = fs.readFileSync(path.join(root, 'src/components/layout/NotificationHub.tsx'), 'utf8');

    // P1-1: PlateScanModal etiketleri, _clientNotifCache temizliği ve sistem açık tema
    expect(sharedLayout).not.toContain('Plaka kaydedildi');
    expect(sharedLayout).toContain('Öğün kaydedildi');
    expect(sharedLayout).toContain('Akaryakıt / Servis Fişi Tara');
    expect(sharedLayout).toContain('_clientNotifCache = null;');
    expect(sharedLayout).toContain('prefers-color-scheme: light');
    expect(cmdPalette).not.toContain('Araç Plaka / Yakıt Tara');
    expect(cmdPalette).toContain('Yemek Tabağı Tara (AI Kalori)');

    // P1-2: VoiceCommandModal alert() temizliği + kategori etiketleri, CommandPaletteModal searchError + ModalShell
    expect(voiceModal).not.toMatch(/\balert\(/);
    expect(voiceModal).toContain('getExpenseCategoryLabel');
    expect(voiceModal).toContain('cat-ulasim');
    expect(cmdPalette).toContain('searchError');
    expect(cmdPalette).toContain('ModalShell');

    // P1-4: PwaManager online refresh & doğru metin, SharedLayout ModalShell drawer/quick menu
    expect(pwaManager).toContain("window.dispatchEvent(new CustomEvent('singularity-refresh'))");
    expect(pwaManager).not.toContain('internetsiz');
    expect(sharedLayout).toContain('ariaLabel="Hızlı İşlem ve Akıllı Tarama Menüsü"');
    expect(sharedLayout).toContain('ariaLabel="Mobil Navigasyon Menüsü"');

    // P2-1 & P2-2: NotificationHub Link ve SharedLayout seçici loadQuickData
    expect(notifHub).toContain('getNotificationHref');
    expect(notifHub).toContain('<Link');
    expect(sharedLayout).toContain("loadQuickData('members')");
    expect(sharedLayout).toContain("loadQuickData('budget')");
  });
});
