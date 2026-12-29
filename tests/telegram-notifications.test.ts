import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  buildMorningDigestMessage,
  buildAlertsListMessage,
  escapeTelegramHtml,
  getTelegramDigestLastSentKey,
  getTelegramDigestPrefsKey
} from '@/lib/telegram-digest';
import type { NotificationsSummary } from '@/lib/notifications-engine';

// ─── Mock Katmanı (Cron & Telegram Route Entegrasyon Testleri) ─────────────────
const store: Record<string, any[]> = {
  users: [],
  app_settings: [],
  digital_vault_items: [],
  important_dates: [],
  vehicles: [],
  vehicle_legal_reminders: [],
  home_maintenance_records: [],
  wallets_accounts: [],
  transactions: [],
  categories: [],
  recurring_bills: [],
  user_reading_profile: [],
  reading_sessions: [],
  books: [],
  tasks: [],
  user_health_profile: [],
  water_intake_logs: []
};

function getTableName(tableObj: any): string {
  if (!tableObj) return '';
  for (const sym of Object.getOwnPropertySymbols(tableObj)) {
    const val = tableObj[sym];
    if (typeof val === 'string' && store[val] !== undefined) return val;
  }
  return tableObj?._?.name || '';
}

function makeQuery(tableName: string, rows: any[]) {
  let current = [...rows];
  const chain: any = {
    from(t: any) {
      const name = getTableName(t);
      return makeQuery(name, store[name] || []);
    },
    where() {
      return chain;
    },
    limit(n: number) {
      current = current.slice(0, n);
      return chain;
    },
    then(resolve: any) {
      return Promise.resolve(current).then(resolve);
    }
  };
  return chain;
}

vi.mock('@/db', () => {
  const db: any = {
    select() {
      return {
        from(t: any) {
          const name = getTableName(t);
          if (name === 'app_settings') {
            return {
              where(cond: any) {
                const all = store.app_settings || [];
                const targetKey = cond?.queryChunks?.find((c: any) => typeof c?.value === 'string')?.value;
                const filtered = targetKey ? all.filter(r => r.key === targetKey) : all;
                return makeQuery(name, filtered);
              },
              limit(n: number) {
                return makeQuery(name, (store.app_settings || []).slice(0, n));
              },
              then(resolve: any) {
                return Promise.resolve(store.app_settings || []).then(resolve);
              }
            };
          }
          return makeQuery(name, store[name] || []);
        }
      };
    },
    insert(t: any) {
      const name = getTableName(t);
      return {
        values(val: any) {
          const row = Array.isArray(val) ? val[0] : val;
          return {
            onConflictDoUpdate({ set }: any) {
              if (name === 'app_settings') {
                const existing = store.app_settings.find(r => r.key === row.key);
                if (existing) {
                  Object.assign(existing, set);
                } else {
                  store.app_settings.push({ ...row });
                }
              } else {
                store[name]?.push({ ...row });
              }
              return Promise.resolve();
            },
            then(resolve: any) {
              store[name]?.push({ ...row });
              return Promise.resolve().then(resolve);
            }
          };
        }
      };
    }
  };
  return {
    db,
    initDatabase: vi.fn().mockResolvedValue(undefined)
  };
});

import { GET as runTelegramCron } from '@/app/api/cron/telegram-notifications/route';

describe('Telegram Sabah Özeti & Otomatik Bildirim Motoru', () => {
  const originalCronSecret = process.env.CRON_SECRET;
  const originalFetch = global.fetch;

  beforeEach(() => {
    for (const k of Object.keys(store)) {
      store[k] = [];
    }
    process.env.CRON_SECRET = 'test-cron-secret-value-123';
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, result: { message_id: 42 } })
    }) as any;
  });

  afterEach(() => {
    if (originalCronSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = originalCronSecret;
    }
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('escapeTelegramHtml özel HTML karakterlerini güvenli hale getirir', () => {
    expect(escapeTelegramHtml('A & B <test> "quoted"')).toBe('A &amp; B &lt;test&gt; "quoted"');
  });

  it('full_digest modunda uyarı olmasa bile sabah özetini (MIT, okuma, su) üretir', () => {
    const emptySummary: NotificationsSummary = {
      notifications: [],
      total: 0,
      critical: 0,
      warning: 0
    };

    const result = buildMorningDigestMessage({
      todayTr: '2026-12-02',
      summary: emptySummary,
      mitTasks: [{ title: 'Q4 portföy & bütçe kontrolü' }],
      pendingTaskCount: 3,
      activeBook: { title: 'Sapiens <Özel>', current_page: 140, total_pages: 412 },
      dailyTargetPages: 30,
      waterConsumedMl: 500,
      waterTargetMl: 2500,
      mode: 'full_digest'
    });

    expect(result.shouldSend).toBe(true);
    expect(result.text).toContain('02.12.2026');
    expect(result.text).toContain('acil ödeme/evrak uyarısı yok');
    expect(result.text).toContain('Q4 portföy &amp; bütçe kontrolü');
    expect(result.text).toContain('Sapiens &lt;Özel&gt;');
    expect(result.text).toContain('Günlük hedef: 30 sf');
  });

  it('alerts_only modunda kritik veya yaklaşan uyarı yoksa sessiz kalır (shouldSend=false)', () => {
    const infoOnlySummary: NotificationsSummary = {
      notifications: [
        {
          id: 'info-1',
          title: 'Bilgi',
          subtitle: 'Detay',
          module: 'Kütüphane',
          icon: '🚀',
          days_left: 0,
          priority: 'info',
          due_date: '2026-12-02'
        }
      ],
      total: 1,
      critical: 0,
      warning: 0
    };

    const result = buildMorningDigestMessage({
      todayTr: '2026-12-02',
      summary: infoOnlySummary,
      mitTasks: [],
      pendingTaskCount: 0,
      waterConsumedMl: 0,
      waterTargetMl: 2500,
      mode: 'alerts_only'
    });

    expect(result.shouldSend).toBe(false);
    expect(result.text).toBe('');
  });

  it('buildAlertsListMessage kritik ve yaklaşan uyarıları kategorize eder', () => {
    const summary: NotificationsSummary = {
      notifications: [
        {
          id: 'card-1',
          title: 'Akbank Ekstre',
          subtitle: '18.450 ₺ — Bugün!',
          module: 'Finans',
          icon: '💳',
          days_left: 0,
          priority: 'critical',
          due_date: '2026-12-02'
        },
        {
          id: 'bill-1',
          title: 'Elektrik',
          subtitle: '850 ₺ — 5 gün kaldı',
          module: 'Faturalar',
          icon: '⚡',
          days_left: 5,
          priority: 'warning',
          due_date: '2026-12-07'
        }
      ],
      total: 2,
      critical: 1,
      warning: 1
    };

    const msg = buildAlertsListMessage('2026-12-02', summary);
    expect(msg).toContain('KRİTİK (1)');
    expect(msg).toContain('Akbank Ekstre');
    expect(msg).toContain('YAKLAŞAN (1)');
    expect(msg).toContain('Elektrik');
  });

  it('GET /api/cron/telegram-notifications yetkisiz istekleri 401 ile reddeder', async () => {
    const req = new Request('https://singularity-life-os.vercel.app/api/cron/telegram-notifications', {
      headers: { authorization: 'Bearer wrong-secret' }
    });
    const res = await runTelegramCron(req);
    expect(res.status).toBe(401);
  });

  it('GET /api/cron/telegram-notifications CRON_SECRET yoksa 500 fail-closed döner', async () => {
    delete process.env.CRON_SECRET;
    const req = new Request('https://singularity-life-os.vercel.app/api/cron/telegram-notifications', {
      headers: { authorization: 'Bearer anything' }
    });
    const res = await runTelegramCron(req);
    expect(res.status).toBe(500);
  });

  it('GET /api/cron/telegram-notifications aktif kullanıcıya sabah özeti gönderir ve aynı gün mükerrer gönderimi engeller', async () => {
    store.users.push({
      id: 'user-1',
      family_id: 'fam-1',
      telegram_enabled: 1,
      telegram_bot_token: '123456:TEST_TOKEN',
      telegram_chat_id: '987654321'
    });

    const req1 = new Request('https://singularity-life-os.vercel.app/api/cron/telegram-notifications', {
      headers: { authorization: 'Bearer test-cron-secret-value-123' }
    });
    const res1 = await runTelegramCron(req1);
    const json1 = await res1.json();

    expect(res1.status).toBe(200);
    expect(json1.success).toBe(true);
    expect(json1.data.sent).toBe(1);
    expect(json1.data.skipped).toBe(0);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    // Aynı gün 2. kez çağrıldığında mükerrer göndermemeli
    const req2 = new Request('https://singularity-life-os.vercel.app/api/cron/telegram-notifications', {
      headers: { authorization: 'Bearer test-cron-secret-value-123' }
    });
    const res2 = await runTelegramCron(req2);
    const json2 = await res2.json();

    expect(res2.status).toBe(200);
    expect(json2.data.sent).toBe(0);
    expect(json2.data.skipped).toBe(1);
    expect(json2.data.details[0].reason).toBe('already_sent_today');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('GET /api/cron/telegram-notifications auto_digest_enabled=false olan kullanıcıyı atlar', async () => {
    store.users.push({
      id: 'user-2',
      family_id: 'fam-2',
      telegram_enabled: 1,
      telegram_bot_token: '123456:TEST_TOKEN',
      telegram_chat_id: '555666777'
    });
    store.app_settings.push({
      key: getTelegramDigestPrefsKey('user-2'),
      value: JSON.stringify({ auto_digest_enabled: false, digest_mode: 'full_digest' }),
      updated_at: new Date().toISOString()
    });
    // Unused import check helper
    expect(getTelegramDigestLastSentKey('user-2')).toBe('telegram_digest_last_sent_user-2');

    const req = new Request('https://singularity-life-os.vercel.app/api/cron/telegram-notifications', {
      headers: { authorization: 'Bearer test-cron-secret-value-123' }
    });
    const res = await runTelegramCron(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data.sent).toBe(0);
    expect(json.data.skipped).toBe(1);
    expect(json.data.details[0].reason).toBe('auto_digest_disabled');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
