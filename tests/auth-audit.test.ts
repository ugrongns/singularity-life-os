import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';

const {
  mockGetAuthUser,
  mockClearAuthSessionCache,
  mockSelect,
  mockInsert,
  mockUpdate,
  mockDelete,
  mockTransaction,
  mockCookieGet,
  mockCookieSet,
  mockCookieDelete,
} = vi.hoisted(() => ({
  mockGetAuthUser: vi.fn(),
  mockClearAuthSessionCache: vi.fn(),
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockTransaction: vi.fn(),
  mockCookieGet: vi.fn(),
  mockCookieSet: vi.fn(),
  mockCookieDelete: vi.fn(),
}));

vi.mock('@/lib/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth')>();
  return {
    ...actual,
    getAuthUser: (...args: unknown[]) => mockGetAuthUser(...args),
    clearAuthSessionCache: (...args: unknown[]) => mockClearAuthSessionCache(...args),
  };
});

vi.mock('next/headers', () => ({
  cookies: vi.fn().mockResolvedValue({
    get: (...args: unknown[]) => mockCookieGet(...args),
    set: (...args: unknown[]) => mockCookieSet(...args),
    delete: (...args: unknown[]) => mockCookieDelete(...args),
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

import * as schema from '../src/db/schema';
import { hashPassword, hashPin } from '../src/lib/auth';
import { POST as postDeleteAccount } from '../src/app/api/auth/delete-account/route';
import { POST as postResetUserData } from '../src/app/api/auth/reset-user-data/route';
import { POST as postUpdateSecurity } from '../src/app/api/auth/update-security/route';
import { POST as postRegister } from '../src/app/api/auth/register/route';
import { POST as postLogin } from '../src/app/api/auth/login/route';

function createSelectChain(rows: unknown[] = []) {
  const chain: Record<string, any> = {};
  chain.from = vi.fn(() => chain);
  chain.where = vi.fn(() => chain);
  chain.limit = vi.fn(() => Promise.resolve(rows));
  chain.then = (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
    Promise.resolve(rows).then(onFulfilled, onRejected);
  return chain;
}

describe('🔐 Kimlik, Oturum, PIN Kilidi & Giriş (#11) Denetim Regresyon Testleri', () => {
  const pgDialect = new PgDialect();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. POST /api/auth/delete-account çok üyeli ailede master hesabın diğer üyeleri cascade-silmesini 409 Conflict ile engellemelidir', async () => {
    const { hash, salt } = await hashPassword('MasterPass123!');
    mockGetAuthUser.mockResolvedValue({
      id: 'usr-master-409',
      family_id: 'fam-multi',
      role: 'admin',
      is_master_account: 1,
      password_hash: hash,
      password_salt: salt,
    });

    const deletedTables: unknown[] = [];
    mockTransaction.mockImplementation(async (cb: any) => {
      const tx = {
        select: vi.fn(() => createSelectChain([{ id: 'usr-spouse-other' }])),
        delete: vi.fn((tbl: unknown) => {
          deletedTables.push(tbl);
          return { where: vi.fn().mockResolvedValue([]) };
        }),
        update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) })),
      };
      return cb(tx);
    });

    const res = await postDeleteAccount(new Request('http://localhost/api/auth/delete-account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.11.0.1' },
      body: JSON.stringify({ password: 'MasterPass123!' }),
    }));

    expect(res.status).toBe(409);
    expect(deletedTables.length).toBe(0);
    expect(res.headers.get('cache-control')).toContain('no-store');
  });

  it('2. POST /api/auth/delete-account tek üyeli master hesap silinirken Strava tokenlarını (strava_%_<userId>) ve aile tablolarını (transactions, noteFolders, books, habits) temizlemelidir', async () => {
    const { hash, salt } = await hashPassword('MasterPass123!');
    mockGetAuthUser.mockResolvedValue({
      id: 'usr-solo-master',
      family_id: 'fam-solo',
      role: 'admin',
      is_master_account: 1,
      password_hash: hash,
      password_salt: salt,
    });

    const deleted: Array<{ table: unknown; sql: string; params: unknown[] }> = [];
    mockTransaction.mockImplementation(async (cb: any) => {
      const tx = {
        select: vi.fn(() => createSelectChain([])),
        delete: vi.fn((tbl: unknown) => ({
          where: vi.fn((whereExpr: any) => {
            const compiled = pgDialect.sqlToQuery(whereExpr);
            deleted.push({ table: tbl, sql: compiled.sql, params: compiled.params });
            return Promise.resolve([]);
          }),
        })),
        update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) })),
      };
      return cb(tx);
    });

    const res = await postDeleteAccount(new Request('http://localhost/api/auth/delete-account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.11.0.2' },
      body: JSON.stringify({ password: 'MasterPass123!' }),
    }));

    expect(res.status).toBe(200);
    const appSettingsDel = deleted.find(d => d.table === schema.appSettings);
    expect(appSettingsDel?.params).toContain('strava_%_usr-solo-master');

    const txDel = deleted.find(d => d.table === schema.transactions);
    expect(txDel?.params).toContain('fam-solo');

    const folderDel = deleted.find(d => d.table === schema.noteFolders);
    expect(folderDel?.params).toContain('fam-solo');
  });

  it('3. POST /api/auth/reset-user-data parolasız istekte 400, hatalı parolada 403 dönmeli; davetli is_master_account=0 kullanıcısının aile sıfırlamasını engellemelidir', async () => {
    const { hash, salt } = await hashPassword('ResetPass123!');
    mockGetAuthUser.mockResolvedValue({
      id: 'usr-invited-admin',
      family_id: 'fam-1',
      role: 'admin',
      is_master_account: 0,
      password_hash: hash,
      password_salt: salt,
    });

    // Parola yok -> 400
    const noPassRes = await postResetUserData(new Request('http://localhost/api/auth/reset-user-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.11.0.3' },
      body: JSON.stringify({ scope: 'family' }),
    }));
    expect(noPassRes.status).toBe(400);

    // Yanlış parola -> 403
    const wrongPassRes = await postResetUserData(new Request('http://localhost/api/auth/reset-user-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.11.0.3' },
      body: JSON.stringify({ scope: 'family', password: 'WrongPassword!' }),
    }));
    expect(wrongPassRes.status).toBe(403);

    // Doğru parola ama is_master_account=0 -> aile tabloları (vehicles, categories) silinmemeli!
    const deletedTables: unknown[] = [];
    mockTransaction.mockImplementation(async (cb: any) => {
      const tx = {
        select: vi.fn(() => createSelectChain([])),
        insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue([]) })),
        delete: vi.fn((tbl: unknown) => {
          deletedTables.push(tbl);
          return { where: vi.fn().mockResolvedValue([]) };
        }),
      };
      return cb(tx);
    });

    const okRes = await postResetUserData(new Request('http://localhost/api/auth/reset-user-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.11.0.3' },
      body: JSON.stringify({ scope: 'family', password: 'ResetPass123!' }),
    }));
    expect(okRes.status).toBe(200);
    expect(deletedTables).not.toContain(schema.vehicles);
    expect(deletedTables).not.toContain(schema.categories);
    expect(mockClearAuthSessionCache).toHaveBeenCalled();
  });

  it('4. POST /api/auth/update-security change_password yeni salt üretmeli, clearAuthSessionCache çağırmalı ve brute-force rate-limit (429) uygulamalıdır', async () => {
    const { hash, salt } = await hashPassword('OldPass123!');
    const { hash: pinHash, pinSalt } = await hashPin('654321');
    mockCookieGet.mockReturnValue({ value: 'a'.repeat(64) });
    mockGetAuthUser.mockResolvedValue({
      id: 'usr-sec-1',
      password_hash: hash,
      password_salt: salt,
      quick_pin_hash: pinHash,
      pin_salt: pinSalt,
    });

    const updatePayloads: any[] = [];
    mockUpdate.mockImplementation(() => ({
      set: vi.fn((vals: any) => {
        updatePayloads.push(vals);
        return { where: vi.fn().mockResolvedValue([]) };
      }),
    }));
    mockDelete.mockImplementation(() => ({ where: vi.fn().mockResolvedValue([]) }));

    const okRes = await postUpdateSecurity(new Request('http://localhost/api/auth/update-security', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.11.0.4' },
      body: JSON.stringify({ action: 'change_password', current_password: 'OldPass123!', new_password: 'NewStrongPass99!' }),
    }));
    expect(okRes.status).toBe(200);
    expect(updatePayloads[0]?.password_salt).toBeDefined();
    expect(updatePayloads[0]?.password_salt).not.toBe(salt);
    expect(mockClearAuthSessionCache).toHaveBeenCalledTimes(1);

    // 4 başarısız deneme daha (toplam 5 limit) + 6. denemede 429
    for (let i = 0; i < 4; i++) {
      await postUpdateSecurity(new Request('http://localhost/api/auth/update-security', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.11.0.4' },
        body: JSON.stringify({ action: 'change_password', current_password: 'Wrong!', new_password: 'AnotherPass99!' }),
      }));
    }
    const rateLimitedRes = await postUpdateSecurity(new Request('http://localhost/api/auth/update-security', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.11.0.4' },
      body: JSON.stringify({ action: 'change_password', current_password: 'Wrong!', new_password: 'AnotherPass99!' }),
    }));
    expect(rateLimitedRes.status).toBe(429);
  });

  it('5. POST /api/auth/register e-postayı küçük harfe normalize etmeli, yearly_target_books değerini korumalı ve db.transaction içinde çalışmalıdır', async () => {
    mockSelect
      .mockReturnValueOnce(createSelectChain([])) // username check
      .mockReturnValueOnce(createSelectChain([])); // email check

    const insertedRows: Array<{ table: unknown; values: any }> = [];
    mockTransaction.mockImplementation(async (cb: any) => {
      const tx = {
        select: vi.fn(() => createSelectChain([])),
        insert: vi.fn((tbl: unknown) => ({
          values: vi.fn((vals: any) => {
            insertedRows.push({ table: tbl, values: vals });
            return {
              onConflictDoNothing: () => Promise.resolve([]),
              then: (f: (v: unknown) => unknown) => Promise.resolve([]).then(f),
            };
          }),
        })),
        update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) })),
      };
      return cb(tx);
    });

    const res = await postRegister(new Request('http://localhost/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: 'Ali Veli',
        username: 'aliveli',
        email: 'Ali.Veli@Example.COM',
        password: 'StrongPassword1!',
        quick_pin: '135790',
        yearly_target_books: 36,
      }),
    }));

    expect(res.status).toBe(200);
    expect(mockTransaction).toHaveBeenCalledTimes(1);
    const userInsert = insertedRows.find(r => r.table === schema.users);
    expect(userInsert?.values?.email).toBe('ali.veli@example.com');
    const readingInsert = insertedRows.find(r => r.table === schema.userReadingProfile);
    expect(readingInsert?.values?.yearly_target_books).toBe(36);
    expect(res.headers.get('cache-control')).toContain('no-store');
  });

  it('6. POST /api/auth/login önceki oturum çerezini (ör. kilitli oturumu) silip önbellekten temizlemeli ve no-store başlığı dönmelidir', async () => {
    const { hash, salt } = await hashPassword('ValidLogin123!');
    const oldToken = 'b'.repeat(64);
    mockCookieGet.mockReturnValue({ value: oldToken });

    mockSelect.mockReturnValueOnce(createSelectChain([{
      id: 'usr-login-1',
      username: 'ugur',
      full_name: 'Uğur',
      email: 'ugur@example.com',
      role: 'admin',
      avatar_emoji: '👑',
      is_master_account: 1,
      password_hash: hash,
      password_salt: salt,
    }]));

    const deleteParams: unknown[][] = [];
    mockDelete.mockImplementation(() => ({
      where: vi.fn((expr: any) => {
        deleteParams.push(pgDialect.sqlToQuery(expr).params);
        return Promise.resolve([]);
      }),
    }));
    mockInsert.mockImplementation(() => ({ values: vi.fn().mockResolvedValue([]) }));

    const res = await postLogin(new Request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'ugur', password: 'ValidLogin123!' }),
    }));

    expect(res.status).toBe(200);
    expect(deleteParams[0]).toContain(oldToken);
    expect(mockClearAuthSessionCache).toHaveBeenCalledWith(oldToken);
    expect(res.headers.get('cache-control')).toContain('no-store');
  });
});
