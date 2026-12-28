import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import * as schema from '../src/db/schema';

const {
  mockGetAuthUser,
  mockSelect,
  mockInsert,
  mockUpdate,
  mockDelete,
  mockTransaction,
} = vi.hoisted(() => ({
  mockGetAuthUser: vi.fn(),
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  getAuthUser: mockGetAuthUser,
}));

vi.mock('@/db', () => ({
  initDatabase: vi.fn().mockResolvedValue(undefined),
  db: {
    select: (...args: any[]) => mockSelect(...args),
    insert: (...args: any[]) => mockInsert(...args),
    update: (...args: any[]) => mockUpdate(...args),
    delete: (...args: any[]) => mockDelete(...args),
    transaction: (...args: any[]) => mockTransaction(...args),
  },
}));

import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns';
import { GET as getLibrary, POST as postLibrary, DELETE as deleteLibrary } from '../src/app/api/library/route';
import { POST as postSession, DELETE as deleteSession } from '../src/app/api/library/sessions/route';
import { GET as getQuotes, POST as postQuote, DELETE as deleteQuote } from '../src/app/api/library/quotes/route';
import { GET as getCoverProxy } from '../src/app/api/library/cover/route';
import { GET as getStoredCover } from '../src/app/api/library/cover/[id]/route';
import { POST as scanIsbn } from '../src/app/api/library/scan-isbn/route';
import { POST as scanPage } from '../src/app/api/library/scan-page/route';
import { POST as uploadCover } from '../src/app/api/library/upload-cover/route';
import { POST as postVoiceCommand } from '../src/app/api/voice-command/route';
import { POST as postBackup } from '../src/app/api/backup/route';
import { calculateReadingAnalytics } from '../src/lib/reading-analytics';

function createSelectChain(data: any[], onWhere?: (expr: any) => void) {
  const chain: any = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    leftJoin: vi.fn(() => chain),
    where: vi.fn((expr: any) => {
      if (onWhere) onWhere(expr);
      return chain;
    }),
    orderBy: vi.fn(() => chain),
    limit: vi.fn(() => Promise.resolve(data)),
    for: vi.fn(() => Promise.resolve(data)),
    then: (onFulfilled: any, onRejected?: any) => Promise.resolve(data).then(onFulfilled, onRejected),
  };
  return chain;
}

function createUpdateChain(result: any = []) {
  const chain: any = { lastSet: null };
  chain.set = vi.fn((vals: any) => {
    chain.lastSet = vals;
    return chain;
  });
  chain.where = vi.fn(() => Promise.resolve(result));
  chain.then = (onFulfilled: any, onRejected?: any) => Promise.resolve(result).then(onFulfilled, onRejected);
  return chain;
}

function createInsertChain() {
  const chain: any = { lastValues: null, allValues: [] };
  chain.values = vi.fn((vals: any) => {
    chain.lastValues = vals;
    chain.allValues.push(vals);
    return Promise.resolve([vals]);
  });
  chain.then = (onFulfilled: any, onRejected?: any) => Promise.resolve([]).then(onFulfilled, onRejected);
  return chain;
}

function createDeleteChain() {
  const chain: any = {};
  chain.where = vi.fn(() => Promise.resolve([]));
  chain.then = (onFulfilled: any, onRejected?: any) => Promise.resolve([]).then(onFulfilled, onRejected);
  return chain;
}

describe('📚 Kütüphane Modülü (!denetle kütüphane) Güvenlik & Veri Bütünlüğü Regresyon Testleri', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelect.mockImplementation(() => createSelectChain([]));
    mockUpdate.mockImplementation(() => createUpdateChain());
    mockInsert.mockImplementation(() => createInsertChain());
    mockDelete.mockImplementation(() => createDeleteChain());
    mockTransaction.mockImplementation(async (cb: (tx: any) => Promise<any>) =>
      cb({
        select: (...args: any[]) => mockSelect(...args),
        insert: (...args: any[]) => mockInsert(...args),
        update: (...args: any[]) => mockUpdate(...args),
        delete: (...args: any[]) => mockDelete(...args),
      })
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('1. GET /api/library ve GET /api/library/quotes oturumsuz isteklerde 401 dönmelidir', async () => {
    mockGetAuthUser.mockResolvedValue(null);

    const libRes = await getLibrary();
    expect(libRes.status).toBe(401);

    const quotesRes = await getQuotes();
    expect(quotesRes.status).toBe(401);
  });

  it('2. KRİTİK BOLA: is_master_account=1 olan başka aile admini başka ailenin kitabını güncelleyememeli ve silememelidir', async () => {
    mockGetAuthUser.mockResolvedValue({
      id: 'usr-family-b-admin',
      family_id: 'fam-b',
      role: 'admin',
      is_master_account: 1,
    });

    const pgDialect = new PgDialect();
    const compiledWheres: string[] = [];

    mockSelect.mockImplementation(() =>
      createSelectChain([], (expr) => {
        if (expr) compiledWheres.push(pgDialect.sqlToQuery(expr).sql);
      })
    );

    const updateRes = await postLibrary(
      new Request('http://localhost/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_details',
          book_id: 'book-family-a',
          title: 'Ele Geçirilen Kitap',
        }),
      })
    );
    expect(updateRes.status).toBe(403);

    const deleteRes = await deleteLibrary(
      new Request('http://localhost/api/library?id=book-family-a', { method: 'DELETE' })
    );
    expect(deleteRes.status).toBe(404);

    // Her iki sorgu da asla 1=1 içermemeli ve family_id + is_family_shared kısıtı taşımalıdır
    expect(compiledWheres.length).toBe(2);
    for (const sqlText of compiledWheres) {
      expect(sqlText).not.toContain('1=1');
      expect(sqlText).toContain('"books"."family_id"');
      expect(sqlText).toContain('"books"."is_family_shared"');
    }
  });

  it('3. POST /api/library doğrulamaları: eksik book_id ile kazara kitap oluşturmamalı, NaN/negatif değerleri 400 ile reddetmelidir', async () => {
    mockGetAuthUser.mockResolvedValue({
      id: 'usr-1',
      family_id: 'fam-1',
      role: 'admin',
      is_master_account: 1,
    });

    // book_id olmadan update_words_per_page çağrısı create_book'a düşmemeli
    const missingIdRes = await postLibrary(
      new Request('http://localhost/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_words_per_page',
          title: 'Yanlışlıkla Oluşacak Kitap',
          words_per_page: 280,
        }),
      })
    );
    expect(missingIdRes.status).toBe(400);
    expect(mockInsert).not.toHaveBeenCalled();

    // Geçersiz hedef (0 veya 999) reddedilmeli
    const badTargetRes = await postLibrary(
      new Request('http://localhost/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_target', yearly_target_books: 0 }),
      })
    );
    expect(badTargetRes.status).toBe(400);

    // Geçersiz hızlı sayfa sayısı ('abc') 500 yerine 400 dönmeli
    const badQuickPageRes = await postLibrary(
      new Request('http://localhost/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book_id: 'book-1', current_page: 'abc' }),
      })
    );
    expect(badQuickPageRes.status).toBe(400);

    // Güvensiz javascript: cover_url reddedilmeli
    const badCoverRes = await postLibrary(
      new Request('http://localhost/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_book',
          title: 'Güvenli Kitap',
          cover_url: 'javascript:alert(1)',
        }),
      })
    );
    expect(badCoverRes.status).toBe(400);
  });

  it('4. POST /api/library update_details purchase_price=0 değerini korumalı ve total_pages=0 hızlı güncellemede kitabı tamamlanmış yapmamalıdır', async () => {
    mockGetAuthUser.mockResolvedValue({
      id: 'usr-1',
      family_id: 'fam-1',
      role: 'admin',
      is_master_account: 1,
    });

    const existingBook = {
      id: 'book-1',
      user_id: 'usr-1',
      family_id: 'fam-1',
      is_family_shared: 1,
      title: 'Hediye Kitap',
      total_pages: 0,
      current_page: 0,
      status: 'reading',
      rating: 5,
      purchase_price: null,
      finish_date: null,
    };

    mockSelect.mockImplementation(() => createSelectChain([existingBook]));
    const upd1 = createUpdateChain();
    mockUpdate.mockReturnValueOnce(upd1);

    const res1 = await postLibrary(
      new Request('http://localhost/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_details',
          book_id: 'book-1',
          purchase_price: 0,
          total_pages: 120,
          current_page: 250, // total_pages üstüne çıkarsa 120'ye kelepçelenmeli
        }),
      })
    );
    expect(res1.status).toBe(200);
    expect(upd1.lastSet.purchase_price).toBe(0);
    expect(upd1.lastSet.current_page).toBe(120);

    // total_pages=0 iken current_page=0 gönderilince completed olmamalı
    const upd2 = createUpdateChain();
    mockUpdate.mockReturnValueOnce(upd2);
    const res2 = await postLibrary(
      new Request('http://localhost/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book_id: 'book-1', current_page: 0 }),
      })
    );
    expect(res2.status).toBe(200);
    expect(upd2.lastSet.status).toBe('reading');
  });

  it('5. POST /api/library/sessions negatif süreyi ve bitiş<=başlangıç aralığını reddetmeli, current_page toplam sayfayı aşmamalı ve TR tarihi yazmalıdır', async () => {
    vi.useFakeTimers();
    // UTC 18 Kasım 22:30 -> Türkiye 19 Kasım 01:30
    vi.setSystemTime(new Date('2026-11-18T22:30:00.000Z'));

    mockGetAuthUser.mockResolvedValue({
      id: 'usr-1',
      family_id: 'fam-1',
    });

    const sampleBook = {
      id: 'book-1',
      user_id: 'usr-1',
      family_id: 'fam-1',
      is_family_shared: 1,
      title: 'Körlük',
      total_pages: 300,
      current_page: 290,
      status: 'reading',
      start_date: '2026-11-10',
      finish_date: null,
    };

    mockSelect.mockImplementation(() => createSelectChain([sampleBook]));

    // 1. Negatif süre reddedilmeli
    const negDurRes = await postSession(
      new Request('http://localhost/api/library/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book_id: 'book-1', pages_read: 10, duration_minutes: -15 }),
      })
    );
    expect(negDurRes.status).toBe(400);

    // 2. Bitiş <= başlangıç aralığı reddedilmeli
    const badRangeRes = await postSession(
      new Request('http://localhost/api/library/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book_id: 'book-1', start_page: 100, end_page: 90, duration_minutes: 20 }),
      })
    );
    expect(badRangeRes.status).toBe(400);

    // 3. 290. sayfada +20 sayfa okuma: current_page 300'e kelepçelenmeli ve TR günü 2026-11-19 yazılmalı
    const insertChain = createInsertChain();
    const updateChain = createUpdateChain();
    mockInsert.mockReturnValue(insertChain);
    mockUpdate.mockReturnValue(updateChain);
    mockSelect
      .mockReturnValueOnce(createSelectChain([sampleBook])) // book lookup
      .mockReturnValueOnce(createSelectChain([{ pages_read: 10, duration_minutes: 20, words_per_page: 250 }])) // recentSessions
      .mockReturnValueOnce(createSelectChain([])); // userReadingProfile

    const okRes = await postSession(
      new Request('http://localhost/api/library/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book_id: 'book-1', start_page: 290, pages_read: 20, duration_minutes: 25 }),
      })
    );
    expect(okRes.status).toBe(200);
    expect(insertChain.allValues[0].session_date).toBe('2026-11-19');
    expect(updateChain.lastSet.current_page).toBe(300);
    expect(updateChain.lastSet.status).toBe('completed');
    expect(updateChain.lastSet.finish_date).toBe('2026-11-19');
  });

  it('6. POST /api/library/upload-cover public diske yazmadan veritabanı iç kapak URL döndürmeli ve PDF gibi görsel dışı dosyaları reddetmelidir', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'usr-1', family_id: 'fam-1' });
    const insertChain = createInsertChain();
    mockInsert.mockReturnValue(insertChain);
    mockSelect.mockReturnValue(createSelectChain([]));

    const pdfForm = new FormData();
    pdfForm.append('file', new File(['%PDF-1.4'], 'cover.pdf', { type: 'application/pdf' }));
    const pdfRes = await uploadCover(
      new Request('http://localhost/api/library/upload-cover', { method: 'POST', body: pdfForm })
    );
    expect(pdfRes.status).toBe(400);

    const imgForm = new FormData();
    imgForm.append('file', new File(['fake-jpg'], 'cover.jpg', { type: 'image/jpeg' }));
    const imgRes = await uploadCover(
      new Request('http://localhost/api/library/upload-cover', { method: 'POST', body: imgForm })
    );
    const imgJson = await imgRes.json();
    expect(imgRes.status).toBe(200);
    expect(imgJson.url).toMatch(/^\/api\/library\/cover\/bc-upl-/);
    expect(imgJson.url).not.toContain('/uploads/covers/');
    expect(insertChain.allValues[0].mime_type).toBe('image/jpeg');
  });

  it('7. POST /api/voice-command reading aksiyonu kullanıcının kitabı yoksa başka kullanıcının kitabını güncellememelidir', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'usr-no-books', family_id: 'fam-no-books' });
    mockSelect.mockImplementation(() => createSelectChain([]));

    const res = await postVoiceCommand(
      new Request('http://localhost/api/voice-command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'execute',
          actions: [{ type: 'reading', title: '20 Sayfa Kitap Okuma', icon: '📚', details: { pages: 20 } }],
        }),
      })
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(json.executed).toEqual([]);
  });

  it('8. POST /api/library/quotes özel (is_family_shared=0) başka üye kitabına alıntı eklemeyi engellemelidir', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'usr-spouse', family_id: 'fam-1' });
    mockSelect.mockImplementation(() => createSelectChain([]));

    const res = await postQuote(
      new Request('http://localhost/api/library/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book_id: 'private-book', quote_text: 'Özel alıntı', page_number: 12 }),
      })
    );
    expect(res.status).toBe(403);
  });

  it('9. calculateReadingAnalytics dailyTrend gece yarısı TR takvim gününe göre doğru etiketlenmelidir', () => {
    // 2026-11-18T22:30:00Z -> Türkiye'de 2026-11-19 01:30
    const summary = calculateReadingAnalytics([], new Date('2026-11-18T22:30:00.000Z'));
    const lastDay = summary.dailyTrend[summary.dailyTrend.length - 1];
    expect(lastDay.date).toBe('2026-11-19');
    expect(lastDay.dayLabel).toBe('19 Kas');
  });

  it('10. /api/backup export reading_sessions ve user_reading_profile tablolarını yalnızca user_id ile izole etmelidir', async () => {
    mockGetAuthUser.mockResolvedValue({
      id: 'usr-1',
      family_id: 'fam-1',
      role: 'member',
      full_name: 'Üye 1',
    });

    const pgDialect = new PgDialect();
    const tableQueries = new Map<any, { sql: string; params: any[] }>();

    mockSelect.mockImplementation(() => {
      let currentTbl: any = null;
      const chain: any = {
        from: vi.fn((tbl: any) => {
          currentTbl = tbl;
          return chain;
        }),
        where: vi.fn((expr: any) => {
          const compiled = pgDialect.sqlToQuery(expr);
          tableQueries.set(currentTbl, { sql: compiled.sql, params: compiled.params });
          return createSelectChain([]);
        }),
        orderBy: vi.fn(() => chain),
        limit: vi.fn(() => Promise.resolve([])),
        then: (onFulfilled: any, onRejected?: any) => Promise.resolve([]).then(onFulfilled, onRejected),
      };
      return chain;
    });

    const res = await postBackup(
      new Request('http://localhost/api/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'export_json' }),
      })
    );
    expect(res.status).toBe(200);

    const sessQ = tableQueries.get(schema.readingSessions);
    expect(sessQ).toBeDefined();
    expect(sessQ!.sql).toContain('"reading_sessions"."user_id"');
    expect(sessQ!.sql).not.toContain('"reading_sessions"."family_id"');
    expect(sessQ!.params).toEqual(['usr-1']);

    const profQ = tableQueries.get(schema.userReadingProfile);
    expect(profQ).toBeDefined();
    expect(profQ!.sql).toContain('"user_reading_profile"."user_id"');
    expect(profQ!.sql).not.toContain('"user_reading_profile"."family_id"');
    expect(profQ!.params).toEqual(['usr-1']);
  });

  it('11. DELETE /api/library/quotes yetkisiz/sahipsiz alıntıyı reddetmeli, yalnızca sahibinin alıntısını silmelidir', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'usr-member', family_id: 'fam-1', role: 'member', is_master_account: 0 });
    mockSelect.mockImplementation(() => createSelectChain([]));

    const missingIdRes = await deleteQuote(new Request('http://localhost/api/library/quotes', { method: 'DELETE' }));
    expect(missingIdRes.status).toBe(400);

    const forbiddenRes = await deleteQuote(
      new Request('http://localhost/api/library/quotes?id=quote-other', { method: 'DELETE' })
    );
    expect(forbiddenRes.status).toBe(404);
    expect(mockDelete).not.toHaveBeenCalled();

    mockSelect.mockImplementation(() =>
      createSelectChain([{ id: 'quote-own', user_id: 'usr-member', family_id: 'fam-1' }])
    );
    const okRes = await deleteQuote(
      new Request('http://localhost/api/library/quotes?id=quote-own', { method: 'DELETE' })
    );
    const okJson = await okRes.json();
    expect(okRes.status).toBe(200);
    expect(okJson.success).toBe(true);
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });

  it('12. POST /api/library/scan-isbn paralel katalog sorgusunda önceliği korumalı, eksik kapağı yedek katalogdan ve özeti Gemini helper ile birleştirmelidir', async () => {
    const prevGeminiKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'test-gemini-key';

    mockGetAuthUser.mockResolvedValue({ id: 'usr-1', family_id: 'fam-1' });
    mockSelect.mockImplementation(() => createSelectChain([]));

    const calledUrls: string[] = [];
    const geminiBodies: Array<{ url: string; body: any }> = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      calledUrls.push(url);
      if (url.includes('generativelanguage.googleapis.com') && init?.body && typeof init.body === 'string') {
        geminiBodies.push({ url, body: JSON.parse(init.body) });
      }

      if (url.includes('googleapis.com/books/v1/volumes')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                volumeInfo: {
                  title: 'Körlük',
                  authors: ['Jose Saramago'],
                  publisher: 'Kırmızı Kedi',
                  pageCount: 320,
                  categories: ['Fiction'],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('openlibrary.org/api/books')) {
        return new Response(
          JSON.stringify({
            'ISBN:9786051111111': {
              title: 'Blindness',
              authors: [{ name: 'Jose Saramago' }],
              number_of_pages: 290,
              cover: { medium: 'https://covers.openlibrary.org/b/id/999-M.jpg' },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('kitapsepeti.com/arama')) {
        throw new Error('Kitapsepeti timeout');
      }

      if (url.includes('generativelanguage.googleapis.com')) {
        const geminiCalls = calledUrls.filter((u) => u.includes('generativelanguage.googleapis.com')).length;
        if (geminiCalls === 1) {
          return new Response(JSON.stringify({ error: { code: 429 } }), { status: 429 });
        }
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        title: 'Körlük',
                        author: 'José Saramago',
                        publisher: 'Kırmızı Kedi Yayınevi',
                        total_pages: 280,
                        category: 'Kurgu (Fiction)',
                        summary: 'Ansızın yayılan beyaz körlük salgını üzerinden insan doğasını inceleyen başyapıt.',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(null, { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    try {
      const res = await scanIsbn(
        new Request('http://localhost/api/library/scan-isbn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isbn: '978-605-111-111-1' }),
        })
      );
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(calledUrls.some((u) => u.includes('googleapis.com/books'))).toBe(true);
      expect(calledUrls.some((u) => u.includes('openlibrary.org/api/books'))).toBe(true);
      expect(calledUrls.some((u) => u.includes('kitapsepeti.com/arama'))).toBe(true);
      expect(geminiBodies.length).toBeGreaterThanOrEqual(2);
      expect(geminiBodies[0].url).toContain('models/gemini-3.5-flash-lite:generateContent');
      expect(geminiBodies[0].body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'MINIMAL' });
      expect(json.data.cover_url).toBe('https://covers.openlibrary.org/b/id/999-M.jpg');
      expect(json.data.total_pages).toBe(320);
      expect(json.data.author).toBe('José Saramago');
      expect(json.data.summary).toContain('beyaz körlük salgını');
    } finally {
      if (prevGeminiKey === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = prevGeminiKey;
      }
    }
  });

  it('13. POST /api/library/sessions total_pages tavanını aşan end_page gönderildiğinde pages_read değerini kırpmalı ve start>=total_pages iken 400 dönmelidir', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'u1', family_id: 'fam-1' });
    const insertChain = createInsertChain();
    mockInsert.mockImplementation(() => insertChain);

    mockSelect
      .mockImplementationOnce(() => createSelectChain([{ id: 'b1', user_id: 'u1', family_id: 'fam-1', is_family_shared: 1, total_pages: 200, current_page: 190, status: 'reading', words_per_page: 250 }]))
      .mockImplementationOnce(() => createSelectChain([{ pages_read: 10, duration_minutes: 10, words_per_page: 250 }]))
      .mockImplementationOnce(() => createSelectChain([{ id: 'urp-u1', user_id: 'u1' }]));

    const resOk = await postSession(
      new Request('http://localhost/api/library/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book_id: 'b1', start_page: 190, end_page: 250, duration_minutes: 10 }),
      })
    );
    expect(resOk.status).toBe(200);
    expect(insertChain.lastValues.end_page).toBe(200);
    expect(insertChain.lastValues.pages_read).toBe(10);

    mockSelect.mockImplementationOnce(() =>
      createSelectChain([{ id: 'b1', user_id: 'u1', family_id: 'fam-1', is_family_shared: 1, total_pages: 200, current_page: 200, status: 'completed', words_per_page: 250 }])
    );
    const resErr = await postSession(
      new Request('http://localhost/api/library/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book_id: 'b1', start_page: 200, end_page: 220, duration_minutes: 10 }),
      })
    );
    expect(resErr.status).toBe(400);
  });

  it('14. POST /api/library import_goodreads_batch mevcut kitapları (başlık/ISBN) atlayarak yalnızca yenileri eklemelidir', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'u1', family_id: 'fam-1' });
    const insertChain = createInsertChain();
    mockInsert.mockImplementation(() => insertChain);

    mockSelect.mockImplementationOnce(() =>
      createSelectChain([
        { title: 'Atomik Alışkanlıklar', isbn: '9786051981111' },
      ])
    );

    const res = await postLibrary(
      new Request('http://localhost/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'import_goodreads_batch',
          books: [
            { title: 'Atomik Alışkanlıklar', author: 'James Clear', isbn: '978-605-198-111-1', total_pages: 320, status: 'completed' },
            { title: 'Yeni Kitap', author: 'Yazar', isbn: '9786051982222', total_pages: 240, status: 'wishlist' },
            { title: 'Yeni Kitap', author: 'Yazar', isbn: '9786051982222', total_pages: 240, status: 'wishlist' },
          ],
        }),
      })
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.insertedCount).toBe(1);
    expect(json.skippedCount).toBe(2);
    expect(insertChain.allValues).toHaveLength(1);
    expect(insertChain.allValues[0].title).toBe('Yeni Kitap');
  });

  it('15. POST /api/library toggle_lent is_lent_out=1 iken boş lent_to_name değerini 400 ile reddetmelidir', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'u1', family_id: 'fam-1' });
    mockSelect.mockImplementationOnce(() =>
      createSelectChain([{ id: 'b1', user_id: 'u1', family_id: 'fam-1', is_family_shared: 1 }])
    );

    const res = await postLibrary(
      new Request('http://localhost/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle_lent',
          book_id: 'b1',
          is_lent_out: 1,
          lent_to_name: '   ',
        }),
      })
    );
    expect(res.status).toBe(400);
  });

  it('16. POST /api/library/scan-page geçerli hızlı Gemini modelleri ve thinkingBudget: 0 ile OCR yapmalı, zaman aşımında net Türkçe hata mesajı dönmelidir', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'u1', family_id: 'fam-1' });
    const prevGeminiKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'test-gemini-key';

    const calledUrls: string[] = [];
    const calledBodies: any[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      calledUrls.push(url);
      if (init?.body && typeof init.body === 'string') {
        calledBodies.push(JSON.parse(init.body));
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: 'Bir zamanlar uzak bir ülkede kitapları çok seven bilge bir okur yaşardı ve her gün sayfalarca okurdu.',
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    vi.stubGlobal('fetch', fetchMock);

    try {
      const res = await scanPage(
        new Request('http://localhost/api/library/scan-page', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image_base64: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
            mime_type: 'image/jpeg',
          }),
        })
      );
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.model_name).toBe('gemini-3.5-flash-lite');
      expect(calledUrls[0]).toContain('models/gemini-3.5-flash-lite:generateContent');
      expect(calledUrls.some((u) => u.includes('gemini-2.5') || u.includes('gemini-flash-latest'))).toBe(false);
      expect(calledBodies[0].generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'MINIMAL' });
      expect(json.data.word_count).toBeGreaterThan(10);

      // Timeout senaryosu testi (ve yedek modellerde thinkingConfig uyumluluğu)
      const fallbackBodies: Array<{ url: string; body: any }> = [];
      const timeoutFetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (init?.body && typeof init.body === 'string') {
          fallbackBodies.push({ url, body: JSON.parse(init.body) });
        }
        const err = new Error('The operation was aborted due to timeout');
        err.name = 'TimeoutError';
        throw err;
      });
      vi.stubGlobal('fetch', timeoutFetchMock);

      const timeoutRes = await scanPage(
        new Request('http://localhost/api/library/scan-page', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image_base64: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
          }),
        })
      );
      const timeoutJson = await timeoutRes.json();
      expect(timeoutRes.status).toBe(502);
      expect(timeoutJson.success).toBe(false);
      expect(timeoutJson.error).toContain('Sayfa analizi zaman aşımına uğradı');
      const flash35LiteCall = fallbackBodies.find((c) => c.url.includes('models/gemini-3.5-flash-lite:generateContent'));
      expect(flash35LiteCall).toBeDefined();
      expect(flash35LiteCall?.body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'MINIMAL' });
      const flash31LiteCall = fallbackBodies.find((c) => c.url.includes('models/gemini-3.1-flash-lite:generateContent'));
      expect(flash31LiteCall).toBeDefined();
      expect(flash31LiteCall?.body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'MINIMAL' });
      const flash3PreviewCall = fallbackBodies.find((c) => c.url.includes('models/gemini-3-flash-preview:generateContent'));
      expect(flash3PreviewCall).toBeDefined();
      expect(flash3PreviewCall?.body.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 });
    } finally {
      if (prevGeminiKey === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = prevGeminiKey;
      }
    }
  });

  it('17. GET /api/library birden çok aktif okunan kitabı (activeReadingBooks) son okuma seansı sırasıyla ve ETA bilgileriyle döndürmelidir', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'u1', family_id: 'fam-1' });

    const sampleBooks = [
      {
        id: 'book-alfa',
        user_id: 'u1',
        family_id: 'fam-1',
        is_family_shared: 1,
        title: 'Alfa Trader',
        author: 'Brent Donnelly',
        total_pages: 594,
        current_page: 135,
        status: 'reading',
        words_per_page: 282,
        is_lent_out: 0,
        created_at: '2026-11-20T10:00:00.000Z',
      },
      {
        id: 'book-second',
        user_id: 'u1',
        family_id: 'fam-1',
        is_family_shared: 1,
        title: 'Borsa Sihirbazları',
        author: 'Jack D. Schwager',
        total_pages: 480,
        current_page: 120,
        status: 'reading',
        words_per_page: 260,
        is_lent_out: 0,
        created_at: '2026-11-15T10:00:00.000Z',
      },
      {
        id: 'book-done',
        user_id: 'u1',
        family_id: 'fam-1',
        is_family_shared: 1,
        title: 'Tamamlanan Kitap',
        author: 'Yazar',
        total_pages: 200,
        current_page: 200,
        status: 'completed',
        words_per_page: 250,
        is_lent_out: 0,
        created_at: '2026-11-10T10:00:00.000Z',
      },
    ];

    const sampleSessions = [
      {
        id: 'sess-1',
        user_id: 'u1',
        book_id: 'book-alfa',
        pages_read: 15,
        duration_minutes: 20,
        session_date: '2026-11-25',
        created_at: '2026-11-25T18:00:00.000Z',
      },
      {
        id: 'sess-2',
        user_id: 'u1',
        book_id: 'book-second',
        pages_read: 30,
        duration_minutes: 35,
        session_date: '2026-11-28',
        created_at: '2026-11-28T21:00:00.000Z',
      },
    ];

    mockSelect
      .mockImplementationOnce(() => createSelectChain(sampleBooks))
      .mockImplementationOnce(() => createSelectChain(sampleSessions))
      .mockImplementationOnce(() => createSelectChain([{ user_id: 'u1', yearly_target_books: 24, calibrated_avg_wpm: 220, avg_seconds_per_page: 84 }]));

    const res = await getLibrary();
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.activeReadingBooks).toHaveLength(2);
    // En son seans 'book-second' kitabına girildiği için ilk sırada gelmelidir
    expect(json.data.activeReadingBooks[0].id).toBe('book-second');
    expect(json.data.activeReadingBooks[1].id).toBe('book-alfa');
    expect(json.data.activeReadingBook.id).toBe('book-second');
    expect(json.data.activeReadingBooks[0].eta.progressPercent).toBe(25);
    expect(json.data.activeReadingBooks[1].eta.remainingPages).toBe(459);
  });

  it('18. ReadingSessionModal preselectedBookId kilidi olmadan kitap değişimini korumalı ve LibraryHeroCard çoklu kitap geçişini desteklemelidir', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const modalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/modals/ReadingSessionModal.tsx'),
      'utf-8'
    );
    // preselectedBookId yalnızca modal açılışında veya prop değiştiğinde uygulanmalı
    expect(modalSrc).toContain('const justOpened = isOpen && !wasOpenRef.current');
    expect(modalSrc).toContain('const preselectedChanged = preselectedBookId !== prevPreselectedRef.current');
    expect(modalSrc).toContain('Şu An Okunanlar');

    const heroSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/library/LibraryHeroCard.tsx'),
      'utf-8'
    );
    expect(heroSrc).toContain('role="tablist"');
    expect(heroSrc).toContain('handleCycleBook');
    expect(heroSrc).toContain('onOpenSession(currentBook.id)');
  });

  it('19. DELETE /api/library/sessions BOLA korumalı olmalı, son seans silindiğinde kitabın current_page değerini start_page sayfasına geri almalı ve WPM profilini güncellemelidir', async () => {
    mockGetAuthUser.mockResolvedValue(null);
    const unauthRes = await deleteSession(
      new Request('http://localhost/api/library/sessions?id=sess-1', { method: 'DELETE' })
    );
    expect(unauthRes.status).toBe(401);

    mockGetAuthUser.mockResolvedValue({ id: 'u1', family_id: 'fam-1' });
    const missingIdRes = await deleteSession(
      new Request('http://localhost/api/library/sessions', { method: 'DELETE' })
    );
    expect(missingIdRes.status).toBe(400);

    // Başka kullanıcının veya olmayan seans -> 404
    mockSelect.mockImplementationOnce(() => createSelectChain([]));
    const notFoundRes = await deleteSession(
      new Request('http://localhost/api/library/sessions?id=sess-other', { method: 'DELETE' })
    );
    expect(notFoundRes.status).toBe(404);
    expect(mockDelete).not.toHaveBeenCalled();

    // Kendi seansını silme + kitap sayfasını 135 -> 118 geri alma + profil güncelleme
    const bookUpd = createUpdateChain();
    const profUpd = createUpdateChain();
    mockUpdate.mockReturnValueOnce(bookUpd).mockReturnValueOnce(profUpd);

    mockSelect
      .mockImplementationOnce(() =>
        createSelectChain([
          {
            id: 'sess-alfa',
            user_id: 'u1',
            book_id: 'book-alfa',
            start_page: 118,
            end_page: 135,
            pages_read: 17,
            duration_minutes: 30,
          },
        ])
      )
      .mockImplementationOnce(() =>
        createSelectChain([
          {
            id: 'book-alfa',
            user_id: 'u1',
            title: 'Alfa Trader',
            current_page: 135,
            total_pages: 594,
            status: 'reading',
            finish_date: null,
          },
        ])
      )
      .mockImplementationOnce(() =>
        createSelectChain([{ pages_read: 20, duration_minutes: 25, words_per_page: 250 }])
      )
      .mockImplementationOnce(() =>
        createSelectChain([{ id: 'urp-u1', user_id: 'u1' }])
      );

    const okRes = await deleteSession(
      new Request('http://localhost/api/library/sessions?id=sess-alfa', { method: 'DELETE' })
    );
    const okJson = await okRes.json();

    expect(okRes.status).toBe(200);
    expect(okJson.success).toBe(true);
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(bookUpd.lastSet.current_page).toBe(118);
    expect(profUpd.lastSet.calibrated_avg_wpm).toBe(200);
  });

  it('21. POST /api/library/scan-isbn katalog yayınevini Gemini tahminine ezdirmemeli ve eksik sayfa sayısında 200 uydurmamalıdır', async () => {
    const prevGeminiKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'test-gemini-key';

    mockGetAuthUser.mockResolvedValue({ id: 'usr-1', family_id: 'fam-1' });
    mockSelect.mockImplementation(() => createSelectChain([]));

    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('googleapis.com/books/v1/volumes')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                volumeInfo: {
                  title: 'Dürtme',
                  authors: ['Richard H. Thaler', 'Cass R. Sunstein'],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('openlibrary.org/api/books')) {
        return new Response(
          JSON.stringify({
            'ISBN:9786051980331': {
              title: 'Dürtme',
              publishers: [{ name: 'Pegasus Yayınları' }],
              number_of_pages: 344,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('kitapsepeti.com/arama')) {
        return new Response('<html></html>', { status: 200 });
      }

      if (url.includes('generativelanguage.googleapis.com')) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        title: 'Dürtme',
                        author: 'Richard H. Thaler, Cass R. Sunstein',
                        publisher: 'Yanlış Tahmin Yayınevi',
                        total_pages: 999,
                        category: 'Psikoloji',
                        summary: 'Davranışsal ekonomi klasiği.',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(null, { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    try {
      const res = await scanIsbn(
        new Request('http://localhost/api/library/scan-isbn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isbn: '9786051980331' }),
        })
      );
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.publisher).toBe('Pegasus Yayınları');
      expect(json.data.total_pages).toBe(344);
    } finally {
      if (prevGeminiKey === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = prevGeminiKey;
      }
    }
  });

  it('22. POST /api/library/scan-isbn sayfa sayısı ve yayınevi doğrulanamadığında 200/248 uydurmamalı ve aramasız ISBN tahminine düşmemelidir', async () => {
    const prevGeminiKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'test-gemini-key';

    mockGetAuthUser.mockResolvedValue({ id: 'usr-1', family_id: 'fam-1' });
    mockSelect.mockImplementation(() => createSelectChain([]));

    const geminiSearchFlags: boolean[] = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('googleapis.com/books/v1/volumes')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                volumeInfo: {
                  title: 'Beyin',
                  authors: ['David Eagleman'],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('openlibrary.org/api/books')) {
        return new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (url.includes('kitapsepeti.com/arama')) {
        return new Response('<html></html>', { status: 200 });
      }

      if (url.includes('generativelanguage.googleapis.com')) {
        const body = init?.body && typeof init.body === 'string' ? JSON.parse(init.body) : {};
        geminiSearchFlags.push(Boolean(body.tools));
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        title: 'Beyin',
                        author: 'David Eagleman',
                        publisher: 'Bilinmiyor',
                        total_pages: 0,
                        category: 'Bilim',
                        summary: 'Beynin işleyişini anlatan kitap.',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(null, { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    try {
      const res = await scanIsbn(
        new Request('http://localhost/api/library/scan-isbn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isbn: '9786050000000' }),
        })
      );
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(geminiSearchFlags[0]).toBe(true);
      expect(json.data.publisher).toBe('');
      expect(json.data.total_pages).toBe(0);
    } finally {
      if (prevGeminiKey === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = prevGeminiKey;
      }
    }
  });

  it('22. 8-Başlık Denetimi (P0 #2): DELETE /api/library/quotes yönetici için dahi is_family_shared=1 filtresi uygular ve /api/library/cover redirect SSRF engeller', async () => {
    mockGetAuthUser.mockResolvedValue({
      id: 'usr-admin',
      family_id: 'fam-1',
      role: 'admin',
      is_master_account: 1,
    });

    // 1. DELETE /api/library/quotes: innerJoin(books) + is_family_shared = 1 kontrolü
    const dialect = new PgDialect();
    let capturedWhereSql = '';
    mockSelect.mockImplementationOnce(() =>
      createSelectChain([], (expr) => {
        try {
          capturedWhereSql = dialect.sqlToQuery(expr).sql;
        } catch {
          capturedWhereSql = String(expr);
        }
      })
    );

    const delQuoteRes = await deleteQuote(new Request('http://localhost/api/library/quotes?id=q-priv-other', { method: 'DELETE' }));
    expect(delQuoteRes.status).toBe(404);
    expect(capturedWhereSql).toContain('is_family_shared');

    // 2. GET /api/library/cover?url=... 302 ile iç ağa (169.254.169.254) yönlendirildiğinde redirect='manual' ile 400 dönüp engeller
    const dnsSpy = vi.spyOn(dns.promises, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: 'http://169.254.169.254/latest/meta-data/' },
      })
    );

    try {
      const proxyRes = await getCoverProxy(
        new Request('http://localhost/api/library/cover?url=https%3A%2F%2Fimg.kitapyurdu.com%2Fcover.jpg')
      );
      expect(proxyRes.status).toBe(400);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy.mock.calls[0]?.[1]).toMatchObject({ redirect: 'manual' });
    } finally {
      dnsSpy.mockRestore();
      fetchSpy.mockRestore();
    }
  });

  it('23. 8-Başlık Denetimi (P1 #1): upload-cover kişisel kitabın (is_family_shared=0) kapağını özel kaydeder ve GET /api/library/cover/[id] nosniff başlığı döner', async () => {
    mockGetAuthUser.mockResolvedValue({
      id: 'usr-1',
      family_id: 'fam-1',
      role: 'member',
    });

    // 1. Kişisel kitap (is_family_shared=0) için kapak yükleme -> bookCovers insert is_family_shared: 0 olmalı
    mockSelect
      .mockImplementationOnce(() => createSelectChain([{ id: 'book-priv', is_family_shared: 0 }]))
      .mockImplementationOnce(() => createSelectChain([]));
    const insertChain = createInsertChain();
    mockInsert.mockImplementationOnce(() => insertChain);

    const formData = new FormData();
    const fakePng = new File([new Uint8Array(600).fill(1)], 'cover.png', { type: 'image/png' });
    formData.append('file', fakePng);
    formData.append('book_id', 'book-priv');

    const uplRes = await uploadCover(
      new Request('http://localhost/api/library/upload-cover', {
        method: 'POST',
        body: formData,
      })
    );
    expect(uplRes.status).toBe(200);
    expect(insertChain.lastValues.is_family_shared).toBe(0);

    // 2. GET /api/library/cover/[id] -> X-Content-Type-Options: nosniff
    mockSelect.mockImplementationOnce(() =>
      createSelectChain([
        {
          id: 'bc-book-priv',
          mime_type: 'image/png',
          image_base64: Buffer.from('fake-png-bytes').toString('base64'),
          updated_at: '2026-12-28T10:00:00Z',
        },
      ])
    );
    const coverRes = await getStoredCover(new Request('http://localhost/api/library/cover/bc-book-priv'), {
      params: Promise.resolve({ id: 'bc-book-priv' }),
    });
    expect(coverRes.status).toBe(200);
    expect(coverRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('24. 8-Başlık Denetimi (P1 #2): DELETE /api/library ve POST /api/library/sessions çok adımlı işlemleri db.transaction ile atomik yürütür', async () => {
    mockGetAuthUser.mockResolvedValue({
      id: 'usr-1',
      family_id: 'fam-1',
      role: 'member',
    });

    mockSelect.mockImplementationOnce(() =>
      createSelectChain([{ id: 'book-del-1', user_id: 'usr-1', family_id: 'fam-1', is_family_shared: 1 }])
    );
    const delRes = await deleteLibrary(new Request('http://localhost/api/library?id=book-del-1', { method: 'DELETE' }));
    expect(delRes.status).toBe(200);
    expect(mockTransaction).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledTimes(5); // readingSessions, bookQuotes, bookBookmarks, bookCovers, books
  });

  it('25. 8-Başlık Denetimi (P0 #1 + P1 #3/#4 + P2 #1/#2 UI Sözleşmesi): Bütçe köprüsü accounts okur, AddToBuy already_in_library yakalar, BookDetailModal dynamic & confirm-free olur', () => {
    const root = path.resolve(__dirname, '..');

    const markPurchased = fs.readFileSync(path.join(root, 'src/components/modals/MarkBookPurchasedModal.tsx'), 'utf8');
    expect(markPurchased).toContain('j.data.accounts');
    expect(markPurchased).toContain("w.type !== 'loan'");

    const addToBuy = fs.readFileSync(path.join(root, 'src/components/modals/AddToBuyModal.tsx'), 'utf8');
    expect(addToBuy).toContain('j.already_in_library && j.existing_book');

    const shelfList = fs.readFileSync(path.join(root, 'src/components/library/BookShelfList.tsx'), 'utf8');
    expect(shelfList).toContain("dynamic(() => import('@/components/modals/BookDetailModal'), { ssr: false })");

    const detailModal = fs.readFileSync(path.join(root, 'src/components/modals/BookDetailModal.tsx'), 'utf8');
    expect(detailModal).not.toMatch(/\bconfirm\s*\(/);
    expect(detailModal).toContain("formData.append('book_id', book.id)");

    const sessionModal = fs.readFileSync(path.join(root, 'src/components/modals/ReadingSessionModal.tsx'), 'utf8');
    expect(sessionModal).toContain('timerStartedAtRef');
    expect(sessionModal).toContain('visibilitychange');

    const quotesDrawer = fs.readFileSync(path.join(root, 'src/components/library/QuotesDrawer.tsx'), 'utf8');
    expect(quotesDrawer).toContain('Tekrar Dene');
    expect(quotesDrawer).toContain('exportingNoteId');
  });
});
