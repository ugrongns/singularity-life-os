import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockGetAuthUser,
  mockSelect,
  mockInsert,
  mockUpdate,
} = vi.hoisted(() => ({
  mockGetAuthUser: vi.fn(),
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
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
  },
}));

import { POST as postLibrary } from '../src/app/api/library/route';
import { POST as fetchLink } from '../src/app/api/library/fetch-link/route';
import { POST as scanPage } from '../src/app/api/library/scan-page/route';
import { POST as postSession } from '../src/app/api/library/sessions/route';
import { GET as getCoverById } from '../src/app/api/library/cover/[id]/route';
import { isPublicHttpUrl, detectStoreName } from '../src/lib/library-link';
import { extractInternalCoverId } from '../src/lib/book-cover-store';

function createSelectChain(data: any[]) {
  const chain: any = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(() => Promise.resolve(data)),
    then: (onFulfilled: any, onRejected?: any) => Promise.resolve(data).then(onFulfilled, onRejected),
  };
  return chain;
}

function createInsertChain() {
  const chain: any = { lastValues: null };
  chain.values = vi.fn((vals: any) => {
    chain.lastValues = vals;
    return Promise.resolve([vals]);
  });
  return chain;
}

function createUpdateChain() {
  const chain: any = { lastSet: null };
  chain.set = vi.fn((vals: any) => {
    chain.lastSet = vals;
    return chain;
  });
  chain.where = vi.fn(() => Promise.resolve([]));
  return chain;
}

describe('Kütüphane Alınacaklar Listesi (to_buy) & Link Ayrıştırma', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({ id: 'user-1', family_id: 'fam-1' });
  });

  it('to_buy durumunda sayfa sayısı girilmeden yalnızca kitap ve yazar ile kayıt oluşturur', async () => {
    mockSelect.mockReturnValue(createSelectChain([]));
    const insertChain = createInsertChain();
    mockInsert.mockReturnValue(insertChain);

    const req = new Request('http://localhost/api/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_book',
        status: 'to_buy',
        title: 'Atomik Alışkanlıklar',
        author: 'James Clear',
        priority: 'high',
        estimated_price: 240,
        purchase_url: 'https://www.amazon.com.tr/dp/12345',
        is_family_shared: 1,
      }),
    });

    const res = await postLibrary(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(insertChain.lastValues.status).toBe('to_buy');
    expect(insertChain.lastValues.total_pages).toBe(0);
    expect(insertChain.lastValues.priority).toBe('high');
    expect(insertChain.lastValues.estimated_price).toBe(240);
    expect(insertChain.lastValues.purchase_url).toBe('https://www.amazon.com.tr/dp/12345');
  });

  it('geçersiz (javascript:) satın alma bağlantısını reddeder', async () => {
    const req = new Request('http://localhost/api/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_book',
        status: 'to_buy',
        title: 'Test Kitap',
        purchase_url: 'javascript:alert(1)',
      }),
    });

    const res = await postLibrary(req);
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.success).toBe(false);
  });

  it('mark_purchased aksiyonu BOLA kontrolü yapar ve yetkili kitabı kütüphane rafına taşır', async () => {
    mockSelect.mockReturnValue(createSelectChain([]));
    const unauthReq = new Request('http://localhost/api/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mark_purchased', book_id: 'book-999' }),
    });
    const unauthRes = await postLibrary(unauthReq);
    expect(unauthRes.status).toBe(403);

    mockSelect.mockReturnValue(createSelectChain([{
      id: 'book-1',
      title: 'Dune',
      status: 'to_buy',
      total_pages: 0,
      estimated_price: 310,
      purchased_from: 'Kitapyurdu',
      start_date: null,
    }]));
    const updateChain = createUpdateChain();
    mockUpdate.mockReturnValue(updateChain);

    const okReq = new Request('http://localhost/api/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'mark_purchased',
        book_id: 'book-1',
        target_status: 'reading',
        purchase_price: 295,
        total_pages: 712,
      }),
    });
    const okRes = await postLibrary(okReq);
    const okJson = await okRes.json();

    expect(okRes.status).toBe(200);
    expect(okJson.success).toBe(true);
    expect(updateChain.lastSet.status).toBe('reading');
    expect(updateChain.lastSet.purchase_price).toBe(295);
    expect(updateChain.lastSet.total_pages).toBe(712);
  });

  it('fetch-link endpointi SSRF için localhost ve özel IP adreslerini engeller', async () => {
    expect(isPublicHttpUrl('http://127.0.0.1/test')).toBeNull();
    expect(isPublicHttpUrl('http://localhost:3000/api')).toBeNull();
    expect(isPublicHttpUrl('http://192.168.1.10/')).toBeNull();
    expect(isPublicHttpUrl('https://www.kitapyurdu.com/kitap/123')).not.toBeNull();
    expect(detectStoreName('www.amazon.com.tr')).toBe('Amazon');
    expect(detectStoreName('www.kitapyurdu.com')).toBe('Kitapyurdu');

    const req = new Request('http://localhost/api/library/fetch-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'http://127.0.0.1:8080/secret' }),
    });

    const res = await fetchLink(req);
    expect(res.status).toBe(400);
  });

  it('scan-page telif koruması (RECITATION) ile boş içerik döndüğünde satır bazlı kelime sayımı fallbackini çalıştırır', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'test-key';
    let callCount = 0;
    const origFetch = global.fetch;

    global.fetch = vi.fn(async () => {
      callCount++;
      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            candidates: [{ finishReason: 'RECITATION', content: { parts: [] } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [{
            finishReason: 'STOP',
            content: {
              parts: [{
                text: JSON.stringify({
                  line_word_counts: [11, 12, 10, 13, 12, 11, 9, 14, 12, 10],
                  first_five_words: 'Kararlarımızı biçimlendiren gizli kuvvetler üzerine',
                  unreadable_count: 0,
                }),
              }],
            },
          }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as any;

    try {
      const req = new Request('http://localhost/api/library/scan-page', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_base64: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
          mime_type: 'image/jpeg',
        }),
      });
      const res = await scanPage(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(callCount).toBe(2);
      expect(json.data.word_count).toBe(114);
    } finally {
      global.fetch = origFetch;
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('book_covers sunum endpointi BOLA/oturum kontrolü yapar, binary görsel ve ETag 304 döndürür', async () => {
    expect(extractInternalCoverId('/api/library/cover/bc-book-1?v=abc')).toBe('bc-book-1');
    expect(extractInternalCoverId('https://img.kitapyurdu.com/test.jpg')).toBeNull();

    // 1. Oturumsuz erişim -> 401
    mockGetAuthUser.mockResolvedValueOnce(null);
    const unauthRes = await getCoverById(
      new Request('http://localhost/api/library/cover/bc-book-1'),
      { params: Promise.resolve({ id: 'bc-book-1' }) }
    );
    expect(unauthRes.status).toBe(401);

    // 2. Yetkisiz / bulunamayan kapak -> 404
    mockSelect.mockReturnValueOnce(createSelectChain([]));
    const notFoundRes = await getCoverById(
      new Request('http://localhost/api/library/cover/bc-other'),
      { params: Promise.resolve({ id: 'bc-other' }) }
    );
    expect(notFoundRes.status).toBe(404);

    // 3. Yetkili kapak -> 200 binary + immutable önbellek + ETag 304
    const sampleBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const row = {
      id: 'bc-book-1',
      mime_type: 'image/jpeg',
      image_base64: sampleBytes.toString('base64'),
      updated_at: '2026-12-01T12:00:00.000Z',
    };
    mockSelect.mockReturnValueOnce(createSelectChain([row]));
    const okRes = await getCoverById(
      new Request('http://localhost/api/library/cover/bc-book-1'),
      { params: Promise.resolve({ id: 'bc-book-1' }) }
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('Content-Type')).toBe('image/jpeg');
    expect(okRes.headers.get('Cache-Control')).toContain('immutable');
    const etag = okRes.headers.get('ETag')!;
    const returnedBuf = Buffer.from(await okRes.arrayBuffer());
    expect(returnedBuf.equals(sampleBytes)).toBe(true);

    mockSelect.mockReturnValueOnce(createSelectChain([row]));
    const cachedRes = await getCoverById(
      new Request('http://localhost/api/library/cover/bc-book-1', {
        headers: { 'If-None-Match': etag },
      }),
      { params: Promise.resolve({ id: 'bc-book-1' }) }
    );
    expect(cachedRes.status).toBe(304);
  });

  it('POST /api/library/sessions henüz satın alınmamış (to_buy) kitaplara okuma seansı kaydını 400 ile engeller', async () => {
    mockSelect.mockReturnValueOnce(
      createSelectChain([
        {
          id: 'book-tb-1',
          title: 'Şimdinin Gücü',
          status: 'to_buy',
          total_pages: 248,
          current_page: 0,
          user_id: 'user-1',
          family_id: 'fam-1',
          is_family_shared: 1,
        },
      ])
    );

    const res = await postSession(
      new Request('http://localhost/api/library/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          book_id: 'book-tb-1',
          start_page: 0,
          end_page: 20,
          duration_minutes: 25,
        }),
      })
    );
    const json = await res.json();
    expect(res.status).toBe(400);
    expect(json.success).toBe(false);
  });
});
