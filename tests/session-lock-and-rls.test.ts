import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';

const mockCookieGet = vi.fn();
const mockSelect = vi.fn();
const mockUpdate = vi.fn();

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    get: mockCookieGet,
    delete: vi.fn(),
    set: vi.fn(),
  })),
}));

vi.mock('../src/db', () => ({
  db: {
    select: (...args: any[]) => mockSelect(...args),
    update: (...args: any[]) => mockUpdate(...args),
  },
  initDatabase: vi.fn().mockResolvedValue(undefined),
}));

import { getAuthUser, clearAuthSessionCache, hashPin, hashPassword } from '../src/lib/auth';
import { POST as handleLockPost } from '../src/app/api/auth/lock/route';
import { POST as handleUnlockPost } from '../src/app/api/auth/unlock/route';
import { POST as handleUpdateSecurityPost } from '../src/app/api/auth/update-security/route';

describe('🔒 Sunucu Tarafı Oturum Kilidi, PIN Rate Limit & Supabase RLS Testleri', () => {
  const validToken = 'a'.repeat(64);

  beforeEach(() => {
    vi.clearAllMocks();
    clearAuthSessionCache();
    mockCookieGet.mockReturnValue({ value: validToken });
  });

  it('Kilitli (is_locked=1) oturumda getAuthUser() korumalı API çağrılarını reddetmeli, allowLocked:true ise izin vermelidir', async () => {
    mockSelect.mockReturnValue({
      from: vi.fn(() => ({
        innerJoin: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue([
              {
                user: { id: 'u-lock-1', username: 'ugur', full_name: 'Uğur', role: 'admin' },
                isLocked: 1,
              },
            ]),
          })),
        })),
      })),
    });

    const blockedUser = await getAuthUser();
    expect(blockedUser).toBeNull();

    const allowedForUnlock = await getAuthUser({ allowLocked: true });
    expect(allowedForUnlock?.id).toBe('u-lock-1');
  });

  it('POST /api/auth/lock aktif oturumu auth_sessions tablosunda is_locked=1 olarak günceller', async () => {
    mockSelect.mockReturnValue({
      from: vi.fn(() => ({
        innerJoin: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue([
              {
                user: { id: 'u-lock-2', username: 'ugur', full_name: 'Uğur', role: 'admin' },
                isLocked: 0,
              },
            ]),
          })),
        })),
      })),
    });

    const setSpy = vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) }));
    mockUpdate.mockReturnValue({ set: setSpy });

    const res = await handleLockPost();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(setSpy).toHaveBeenCalledWith({ is_locked: 1 });
  });

  it('POST /api/auth/unlock 5 hatalı/ardışık denemeden sonra 429 RATE_LIMITED döndürmelidir ve geçerli PIN kilidi açmalıdır', async () => {
    const { hash: pinHash, pinSalt } = await hashPin('123456');
    const { hash: passHash, salt: passSalt } = await hashPassword('StrongPass!234');

    mockSelect.mockReturnValue({
      from: vi.fn(() => ({
        innerJoin: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue([
              {
                user: {
                  id: 'u-unlock-rate-1',
                  username: 'ugur',
                  full_name: 'Uğur',
                  role: 'admin',
                  password_hash: passHash,
                  password_salt: passSalt,
                  quick_pin_hash: pinHash,
                  pin_salt: pinSalt,
                },
                isLocked: 1,
              },
            ]),
          })),
        })),
      })),
    });

    const setSpy = vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) }));
    mockUpdate.mockReturnValue({ set: setSpy });

    // 1. Geçerli PIN ile kilit açma başarılı olmalı ve is_locked=0 yazmalı
    const okRes = await handleUnlockPost(
      new Request('http://localhost/api/auth/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.0.0.51' },
        body: JSON.stringify({ pin: '123456' }),
      })
    );
    expect(okRes.status).toBe(200);
    expect(setSpy).toHaveBeenCalledWith({ is_locked: 0 });

    // 2. Ardışık 4 hatalı deneme daha (toplam 5 deneme hakkı dolar) -> 6. denemede 429
    for (let i = 0; i < 4; i++) {
      const failRes = await handleUnlockPost(
        new Request('http://localhost/api/auth/unlock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.0.0.51' },
          body: JSON.stringify({ pin: '999999' }),
        })
      );
      expect(failRes.status).toBe(401);
    }

    const blockedRes = await handleUnlockPost(
      new Request('http://localhost/api/auth/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.0.0.51' },
        body: JSON.stringify({ pin: '123456' }),
      })
    );
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.headers.get('retry-after')).toBeTruthy();
  });

  it('POST /api/auth/update-security (change_pin) 5 deneme sonrası 429 RATE_LIMITED döndürmelidir', async () => {
    const { hash: pinHash, pinSalt } = await hashPin('123456');
    const { hash: passHash, salt: passSalt } = await hashPassword('StrongPass!234');

    mockSelect.mockReturnValue({
      from: vi.fn(() => ({
        innerJoin: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue([
              {
                user: {
                  id: 'u-pinchange-rate-1',
                  username: 'ugur',
                  full_name: 'Uğur',
                  role: 'admin',
                  password_hash: passHash,
                  password_salt: passSalt,
                  quick_pin_hash: pinHash,
                  pin_salt: pinSalt,
                },
                isLocked: 0,
              },
            ]),
          })),
        })),
      })),
    });

    for (let i = 0; i < 5; i++) {
      const res = await handleUpdateSecurityPost(
        new Request('http://localhost/api/auth/update-security', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.0.0.52' },
          body: JSON.stringify({ action: 'change_pin', current_pin: '000000', new_pin: '654321' }),
        })
      );
      expect(res.status).toBe(400);
    }

    const limitedRes = await handleUpdateSecurityPost(
      new Request('http://localhost/api/auth/update-security', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.0.0.52' },
        body: JSON.stringify({ action: 'change_pin', current_pin: '123456', new_pin: '654321' }),
      })
    );
    expect(limitedRes.status).toBe(429);
  });

  it('src/db/index.ts _runInit içinde public şemasındaki tüm tablolar için ENABLE ROW LEVEL SECURITY çalıştırmalıdır', () => {
    const dbIndexSrc = fs.readFileSync(path.join(process.cwd(), 'src/db/index.ts'), 'utf8');
    expect(dbIndexSrc).toContain('ENABLE_PUBLIC_RLS_SQL');
    expect(dbIndexSrc).toContain("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
    expect(dbIndexSrc).toContain('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;');
    expect(dbIndexSrc).toContain('await pgClient.unsafe(ENABLE_PUBLIC_RLS_SQL);');
  });
});
