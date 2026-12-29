import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { PgDialect } from 'drizzle-orm/pg-core';
import * as schema from '../src/db/schema';

const {
  mockGetAuthUser,
  mockParseReceiptImage,
  mockSelect,
  mockInsert,
  mockUpdate,
  mockDelete,
  mockTransaction,
} = vi.hoisted(() => ({
  mockGetAuthUser: vi.fn(),
  mockParseReceiptImage: vi.fn(),
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  getAuthUser: mockGetAuthUser,
}));

vi.mock('@/lib/ai-vision', () => ({
  parseReceiptImage: mockParseReceiptImage,
}));

vi.mock('@/lib/market-data', () => ({
  fetchLiveExchangeRates: vi.fn().mockResolvedValue({
    USD_TRY: 40,
    EUR_TRY: 43,
    GBP_TRY: 50,
    GOLD_GRAM_TRY: 3200,
    GOLD_CEYREK_TRY: 5200,
    BTC_TRY: 3500000,
    source: 'truncgil',
    lastUpdated: new Date().toISOString(),
  }),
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

import { POST as postBackup } from '../src/app/api/backup/route';
import { GET as getNotifications } from '../src/app/api/notifications/route';
import { POST as postTelegram } from '../src/app/api/telegram/route';
import { GET as getFamilyMembers, POST as postFamilyMembers, PUT as putFamilyMembers } from '../src/app/api/family-members/route';
import { GET as getAnalytics } from '../src/app/api/analytics/route';
import { GET as runTelegramCron } from '../src/app/api/cron/telegram-notifications/route';
import { getTelegramDigestLastSentKey } from '../src/lib/telegram-digest';

function createTableSelectMock(tableRows: Map<unknown, unknown[]>) {
  const dialect = new PgDialect();
  const recorded: Array<{ table: unknown; sql: string; params: unknown[] }> = [];

  mockSelect.mockImplementation(() => {
    let rows: unknown[] = [];
    let currentTable: unknown = null;
    const chain: Record<string, unknown> = {
      from: (table: unknown) => {
        currentTable = table;
        rows = tableRows.get(table) ?? [];
        return chain;
      },
      leftJoin: () => chain,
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
      limit: (n: number) => Promise.resolve(rows.slice(0, n)),
      then: (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
        Promise.resolve(rows).then(onFulfilled, onRejected),
    };
    return chain;
  });

  return recorded;
}

describe('⚙️ #12 Ayarlar, Aile, Yedekleme & Otomasyon Denetim Regresyon Testleri (P0-1..P2-2)', () => {
  const originalFetch = global.fetch;
  const originalTelegramSecret = process.env.TELEGRAM_SECRET_TOKEN;
  const originalCronSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({
      id: 'admin-1',
      username: 'ugur',
      full_name: 'Uğur',
      role: 'admin',
      family_id: 'fam-1',
      telegram_enabled: 1,
      telegram_chat_id: '111222333',
      telegram_bot_token: '12345:TEST_TOKEN',
      telegram_secret_token: 'user-specific-secret-abc',
    });
    mockInsert.mockImplementation(() => ({
      values: () => ({
        onConflictDoUpdate: vi.fn().mockResolvedValue(undefined),
        onConflictDoNothing: vi.fn().mockResolvedValue(undefined),
        then: (res: (v: unknown) => unknown) => Promise.resolve(undefined).then(res),
      }),
    }));
    mockUpdate.mockImplementation(() => ({
      set: () => ({
        where: vi.fn().mockResolvedValue(undefined),
      }),
    }));
    mockDelete.mockImplementation(() => ({
      where: vi.fn().mockResolvedValue(undefined),
    }));
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalTelegramSecret === undefined) delete process.env.TELEGRAM_SECRET_TOKEN;
    else process.env.TELEGRAM_SECRET_TOKEN = originalTelegramSecret;
    if (originalCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalCronSecret;
    vi.useRealTimers();
  });

  it('P0-1: Backup restore yabancı wallet_id işlemini atlamalı, opsiyonel yabancı FK referanslarını null yapmalı, family_invites sahipliğini zorlamalı ve SAVEPOINT ile satır hatasını izole etmelidir', async () => {
    createTableSelectMock(
      new Map<unknown, unknown[]>([
        [schema.users, [{ id: 'admin-1' }, { id: 'spouse-1' }]],
        [schema.walletsAccounts, [{ id: 'w-fam1' }]],
        [schema.categories, [{ id: 'cat-fam1' }]],
        [schema.noteFolders, [{ id: 'nf-fam1' }]],
      ])
    );

    const insertedByTable = new Map<unknown, Array<Record<string, unknown>>>();
    let savepointCalls = 0;

    const recordInsert = (table: unknown, val: unknown) => {
      const list = Array.isArray(val) ? val : [val];
      for (const r of list as Array<Record<string, unknown>>) {
        if (r.id === 'tx-bad-row') {
          throw new Error('simulated row constraint error');
        }
      }
      const prev = insertedByTable.get(table) ?? [];
      insertedByTable.set(table, [...prev, ...(list as Array<Record<string, unknown>>)]);
    };

    mockTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        insert: (table: unknown) => ({
          values: (val: unknown) => ({
            onConflictDoNothing: async () => {
              recordInsert(table, val);
              return { rowCount: 1 };
            },
          }),
        }),
        transaction: async (spCb: (sp: unknown) => Promise<unknown>) => {
          savepointCalls++;
          const sp = {
            insert: (table: unknown) => ({
              values: (val: unknown) => ({
                onConflictDoNothing: async () => {
                  recordInsert(table, val);
                  return { rowCount: 1 };
                },
              }),
            }),
          };
          return spCb(sp);
        },
      };
      return cb(tx);
    });

    const res = await postBackup(
      new Request('http://localhost/api/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'restore',
          data: {
            family_invites: [
              { id: 'inv-1', created_by_user_id: 'attacker-999', used_by_user_id: 'victim-888', invite_code: 'FAM-123456' },
            ],
            transactions: [
              { id: 'tx-foreign-wallet', wallet_id: 'w-other-family', category_id: 'cat-fam1', amount: 100 },
              { id: 'tx-bad-row', wallet_id: 'w-fam1', category_id: 'cat-fam1', amount: 50 },
              { id: 'tx-good-row', wallet_id: 'w-fam1', category_id: 'cat-other-family', amount: 250 },
            ],
            notes: [
              { id: 'note-1', title: 'Test', folder_id: 'nf-other-family', linked_book_id: 'book-other-family' },
            ],
          },
        }),
      })
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.skipped_unauthorized).toBe(1);
    expect(savepointCalls).toBeGreaterThanOrEqual(2);

    const invites = insertedByTable.get(schema.familyInvites) ?? [];
    expect(invites[0].created_by_user_id).toBe('admin-1');
    expect(invites[0].used_by_user_id).toBeNull();

    const txs = insertedByTable.get(schema.transactions) ?? [];
    expect(txs.map((t) => t.id)).toEqual(['tx-good-row']);
    expect(txs[0].category_id).toBeNull(); // yabancı opsiyonel FK null'a çekilmeli

    const restoredNotes = insertedByTable.get(schema.notes) ?? [];
    expect(restoredNotes[0].folder_id).toBeNull();
    expect(restoredNotes[0].linked_book_id).toBeNull();
  });

  it('P0-2: Telegram webhook kullanıcı secret önceliğiyle envSecret çakışmasını önlemeli, fiş fotoğrafını onay taslağında bekletmeli ve callback_query confirm ile transaction + bakiye güncellemelidir', async () => {
    // Env secret farklı olsa bile kullanıcının kendi telegram_secret_token'ı kabul edilmeli
    process.env.TELEGRAM_SECRET_TOKEN = 'global-env-secret-different';

    const pendingStore = new Map<string, string>();
    mockInsert.mockImplementation((table: unknown) => ({
      values: (val: Record<string, unknown>) => ({
        onConflictDoUpdate: async ({ set }: { set: Record<string, unknown> }) => {
          if (table === schema.appSettings) {
            pendingStore.set(String(val.key), String(set.value ?? val.value));
          }
        },
        onConflictDoNothing: async () => undefined,
        then: (res: (v: unknown) => unknown) => Promise.resolve(undefined).then(res),
      }),
    }));
    mockDelete.mockImplementation((table: unknown) => ({
      where: async () => {
        if (table === schema.appSettings) {
          pendingStore.clear();
        }
      },
    }));

    global.fetch = vi.fn().mockImplementation(async (url: string | URL) => {
      const u = String(url);
      if (u.includes('/getFile')) {
        return { ok: true, json: async () => ({ ok: true, result: { file_path: 'photos/receipt.jpg' } }) };
      }
      if (u.includes('/file/bot')) {
        return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
      }
      return { ok: true, json: async () => ({ ok: true }) };
    }) as unknown as typeof fetch;

    mockParseReceiptImage.mockResolvedValue({
      merchant: 'Migros',
      amount: 450,
      currency: 'TRY',
      date: '2026-12-29',
      category_id: 'cat-market',
      category_name: 'Market & Gıda',
      raw_text: 'MİGROS 450 TL',
    });

    createTableSelectMock(
      new Map<unknown, unknown[]>([
        [
          schema.users,
          [
            {
              id: 'admin-1',
              family_id: 'fam-1',
              telegram_chat_id: '111222333',
              telegram_bot_token: '12345:TEST_TOKEN',
              telegram_secret_token: 'user-specific-secret-abc',
            },
          ],
        ],
      ])
    );

    // 1) Fotoğraf geldiğinde transactions insert edilmemeli, taslak + Inline Keyboard dönmeli
    const photoRes = await postTelegram(
      new Request('https://singularity-life-os.vercel.app/api/telegram', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-telegram-bot-api-secret-token': 'user-specific-secret-abc',
        },
        body: JSON.stringify({
          message: {
            chat: { id: 111222333 },
            photo: [{ file_id: 'file-123' }],
          },
        }),
      })
    );
    const photoJson = await photoRes.json();

    expect(photoRes.status).toBe(200);
    expect(photoJson.draft).toBe(true);
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(pendingStore.size).toBe(1);

    const savedKey = Array.from(pendingStore.keys())[0];
    const savedValue = Array.from(pendingStore.values())[0];
    const pendingToken = savedKey.replace('tg_pending_', '');

    // 2) callback_query confirm:<token> -> transaction içinde transactions insert + cüzdan bakiye düşümü
    let updatedBalance: number | null = null;
    const insertedTx: Array<Record<string, unknown>> = [];
    mockTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        insert: () => ({
          values: async (val: Record<string, unknown>) => {
            insertedTx.push(val);
          },
        }),
        update: () => ({
          set: (val: Record<string, unknown>) => ({
            where: async () => {
              if (typeof val.balance === 'number') updatedBalance = val.balance;
            },
          }),
        }),
      };
      return cb(tx);
    });

    createTableSelectMock(
      new Map<unknown, unknown[]>([
        [
          schema.users,
          [
            {
              id: 'admin-1',
              family_id: 'fam-1',
              telegram_chat_id: '111222333',
              telegram_bot_token: '12345:TEST_TOKEN',
              telegram_secret_token: 'user-specific-secret-abc',
            },
          ],
        ],
        [schema.appSettings, [{ key: savedKey, value: savedValue }]],
        [
          schema.walletsAccounts,
          [
            {
              id: 'w-try-1',
              name: 'Maaş Hesabı',
              type: 'checking',
              currency: 'TRY',
              balance: 1000,
              is_active: 1,
              user_id: 'admin-1',
              family_id: 'fam-1',
              is_family_shared: 1,
            },
          ],
        ],
      ])
    );

    const cbRes = await postTelegram(
      new Request('https://singularity-life-os.vercel.app/api/telegram', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-telegram-bot-api-secret-token': 'user-specific-secret-abc',
        },
        body: JSON.stringify({
          callback_query: {
            id: 'cb-1',
            data: `confirm:${pendingToken}`,
            message: { chat: { id: 111222333 } },
          },
        }),
      })
    );
    const cbJson = await cbRes.json();

    expect(cbRes.status).toBe(200);
    expect(cbJson.success).toBe(true);
    expect(mockTransaction).toHaveBeenCalledTimes(1);
    expect(insertedTx).toHaveLength(1);
    expect(insertedTx[0].amount).toBe(450);
    expect(updatedBalance).toBe(550);
    expect(pendingStore.size).toBe(0);
  });

  it('P0-3: GET /api/notifications özel kredi kartlarını (is_family_shared=0) BOLA sorgusuyla dışlamalı ve 00:00-02:59 TR saatinde doğru gün farkı üretmelidir', async () => {
    vi.useFakeTimers();
    // 2026-12-28 22:30 UTC === 2026-12-29 01:30 TR
    vi.setSystemTime(new Date('2026-12-28T22:30:00.000Z'));

    const queries = createTableSelectMock(
      new Map<unknown, unknown[]>([
        [
          schema.walletsAccounts,
          [
            {
              id: 'cc-1',
              name: 'Ortak Kart',
              type: 'credit_card',
              balance: 1000,
              cutoff_day: 20,
              due_day: 30,
              is_active: 1,
            },
          ],
        ],
        [
          schema.transactions,
          [
            {
              wallet_id: 'cc-1',
              amount: 1000,
              transaction_date: '2026-12-15',
              is_installment: 0,
              merchant: 'Market',
              notes: null,
              category_id: null,
            },
          ],
        ],
      ])
    );

    const res = await getNotifications();
    const json = await res.json();

    expect(res.status).toBe(200);
    const walletQuery = queries.find((q) => q.table === schema.walletsAccounts);
    expect(walletQuery).toBeDefined();
    expect(walletQuery!.sql.toLowerCase()).toContain('is_family_shared');
    expect(walletQuery!.sql.toLowerCase()).toContain('is null');

    const cardNotif = json.data.notifications.find((n: { id: string }) => n.id === 'card-cc-1');
    expect(cardNotif).toBeDefined();
    // TR günü 2026-12-29 -> son ödeme 2026-12-30 => 1 gün kaldı (UTC 28'e göre 2 gün DEĞİL!)
    expect(cardNotif.days_left).toBe(1);
  });

  it('P1-2: family-members POST atomik transaction ve rol beyaz listesi kullanmalı, PUT olmayan üyede 404 ve lider kilitlemede 400 dönmeli, GET can_manage döndürmelidir', async () => {
    createTableSelectMock(
      new Map<unknown, unknown[]>([
        [schema.familyMembers, [{ id: 'fm-admin', family_id: 'fam-1', user_id: 'admin-1', name: 'Uğur', role: 'admin', is_active: 1 }]],
        [schema.familyInvites, []],
        [schema.transactions, []],
        [schema.categories, []],
      ])
    );

    const getRes = await getFamilyMembers();
    const getJson = await getFamilyMembers().then((r) => r.json());
    expect(getRes.status).toBe(200);
    expect(getJson.can_manage).toBe(true);

    // Geçersiz rol 400
    const badRoleRes = await postFamilyMembers(
      new Request('http://localhost/api/family-members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Test Üye', role: 'superadmin' }),
      })
    );
    expect(badRoleRes.status).toBe(400);

    // Geçerli üye transaction ile eklenmeli
    mockTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        insert: () => ({ values: async () => undefined }),
      })
    );
    const postRes = await postFamilyMembers(
      new Request('http://localhost/api/family-members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Eş Test', role: 'spouse' }),
      })
    );
    expect(postRes.status).toBe(200);
    expect(mockTransaction).toHaveBeenCalledTimes(1);

    // PUT: lider kendini deaktif edemez -> 400
    const selfDeactivateRes = await putFamilyMembers(
      new Request('http://localhost/api/family-members', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'fm-admin', is_active: 0 }),
      })
    );
    expect(selfDeactivateRes.status).toBe(400);

    // PUT: olmayan üye -> 404
    createTableSelectMock(new Map<unknown, unknown[]>([[schema.familyMembers, []]]));
    const notFoundRes = await putFamilyMembers(
      new Request('http://localhost/api/family-members', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'fm-missing', name: 'Yok' }),
      })
    );
    expect(notFoundRes.status).toBe(404);
  });

  it('P1-3 & P1-4: /api/analytics?scope=tuik hafif modda dönmeli, cron başarısız gönderimde günlük claimi serbest bırakmalı ve simulate_command oturumlu çalışmalıdır', async () => {
    // 1) Hafif TÜFE sorgusu
    const queries = createTableSelectMock(
      new Map<unknown, unknown[]>([
        [schema.appSettings, [{ key: 'tuik_tufe_rate_fam-1', value: '44.5' }]],
      ])
    );
    const tuikRes = await getAnalytics(new Request('http://localhost/api/analytics?scope=tuik'));
    const tuikJson = await tuikRes.json();
    expect(tuikRes.status).toBe(200);
    expect(tuikJson.data.inflationMetrics.officialTuikRate).toBe(44.5);
    expect(queries.every((q) => q.table === schema.appSettings)).toBe(true);

    // 2) Oturumlu simulate_command
    const simRes = await postTelegram(
      new Request('http://localhost/api/telegram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'simulate_command', text: 'Migros 250 TL' }),
      })
    );
    const simJson = await simRes.json();
    expect(simRes.status).toBe(200);
    expect(simJson.simulated).toBe(true);
    expect(simJson.replied).toContain('Veritabanına yazılmadı');

    // 3) Cron başarısız Telegram gönderiminde claim'i geri bırakmalı
    process.env.CRON_SECRET = 'cron-secret-test';
    const claimWrites: Array<{ key: string; value: string }> = [];
    mockInsert.mockImplementation(() => ({
      values: (val: { key: string; value: string }) => ({
        onConflictDoUpdate: async ({ set }: { set: { value: string } }) => {
          claimWrites.push({ key: val.key, value: set.value });
        },
      }),
    }));
    createTableSelectMock(
      new Map<unknown, unknown[]>([
        [
          schema.users,
          [
            {
              id: 'u-fail',
              family_id: 'fam-fail',
              telegram_enabled: 1,
              telegram_bot_token: '123:FAIL',
              telegram_chat_id: '999000111',
            },
          ],
        ],
      ])
    );
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ ok: false, description: 'Telegram timeout' }),
    }) as unknown as typeof fetch;

    const cronRes = await runTelegramCron(
      new Request('https://singularity-life-os.vercel.app/api/cron/telegram-notifications', {
        headers: { authorization: 'Bearer cron-secret-test' },
      })
    );
    const cronJson = await cronRes.json();
    expect(cronRes.status).toBe(200);
    expect(cronJson.data.failed).toBe(1);
    const lastSentKey = getTelegramDigestLastSentKey('u-fail');
    const userWrites = claimWrites.filter((w) => w.key === lastSentKey);
    expect(userWrites).toHaveLength(2); // önce claim, hata sonrası release
    expect(userWrites[1].value).toBe('');
  });

  it('P1-1, P1-4, P2-1, P2-2: Ayarlar UI bileşenleri .enc restore, ModalShell, alert/confirm temizliği, PIN master_password ve mobil grid içermelidir', () => {
    const root = path.resolve(__dirname, '..');
    const backupCard = fs.readFileSync(path.join(root, 'src/components/settings/BackupStatusCard.tsx'), 'utf8');
    const familyCard = fs.readFileSync(path.join(root, 'src/components/settings/FamilyMembersCard.tsx'), 'utf8');
    const secCard = fs.readFileSync(path.join(root, 'src/components/settings/SecuritySettingsCard.tsx'), 'utf8');
    const tgCard = fs.readFileSync(path.join(root, 'src/components/settings/TelegramBotCard.tsx'), 'utf8');
    const analyticsCard = fs.readFileSync(path.join(root, 'src/components/settings/AnalyticsSettingsCard.tsx'), 'utf8');

    // BackupStatusCard (.enc + getTodayTurkeyDate + responsive grid)
    expect(backupCard).toContain('accept=".json,.enc,application/json"');
    expect(backupCard).toContain('restorePassphrase');
    expect(backupCard).toContain('getTodayTurkeyDate');
    expect(backupCard).toContain("repeat(auto-fit, minmax(105px, 1fr))");

    // FamilyMembersCard (canManage + ModalShell + no alert/confirm + Tekrar Dene)
    expect(familyCard).toContain('canManage');
    expect(familyCard).toContain('ModalShell');
    expect(familyCard).toContain('Tekrar Dene');
    expect(familyCard).not.toMatch(/\b(alert|confirm)\(/);

    // SecuritySettingsCard (ModalShell + master_password wired + Tekrar Dene)
    expect(secCard).toContain('ModalShell');
    expect(secCard).toContain('master_password: credential');
    expect(secCard).toContain('Tekrar Dene');

    // TelegramBotCard (simulate_command + Tekrar Dene)
    expect(tgCard).toContain("action: 'simulate_command'");
    expect(tgCard).toContain('Tekrar Dene');

    // AnalyticsSettingsCard (scope=tuik + Tekrar Dene)
    expect(analyticsCard).toContain('/api/analytics?scope=tuik');
    expect(analyticsCard).toContain('Tekrar Dene');
  });
});
