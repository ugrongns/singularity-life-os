import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  parseSchemaOrgBookFromHtml,
  parseTsoftProductDataFromHtml,
} from '@/lib/isbn-catalog-parsers';

const { mockGetAuthUser, mockSelect } = vi.hoisted(() => ({
  mockGetAuthUser: vi.fn(),
  mockSelect: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  getAuthUser: (...args: unknown[]) => mockGetAuthUser(...args),
}));

vi.mock('@/db', () => ({
  initDatabase: vi.fn().mockResolvedValue(undefined),
  db: {
    select: (...args: unknown[]) => mockSelect(...args),
  },
}));

import { POST as postScanIsbn } from '@/app/api/library/scan-isbn/route';

function createEmptySelectChain() {
  const chain: Record<string, unknown> = {};
  chain.from = vi.fn(() => chain);
  chain.where = vi.fn(() => chain);
  chain.limit = vi.fn(() => Promise.resolve([]));
  return chain;
}

describe('Kütüphane ISBN Türkçe Katalog Parser & Serverless Dayanıklılık', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({ id: 'user-1', family_id: 'fam-1' });
    mockSelect.mockReturnValue(createEmptySelectChain());
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('parseSchemaOrgBookFromHtml BKM Kitap JSON-LD ItemList Book kaydını eksiksiz çıkarır', () => {
    const html = `
      <html><head>
      <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "ItemList",
            "itemListElement": [
              {
                "@type": "ListItem",
                "position": 1,
                "item": {
                  "@type": ["Product", "Book"],
                  "name": "İktisada Yeniden Giriş",
                  "isbn": "9786254416170",
                  "image": ["https://bkmkitap.tsoftcdn.com/iktisada-yeniden-giris-10792081-71-O.jpg"],
                  "inLanguage": "Turkish",
                  "numberOfPages": "136",
                  "description": "Tasarruf, yatırım ve kazancın elkitabı."
                }
              }
            ]
          }
        ]
      }
      </script>
      </head><body></body></html>
    `;

    const parsed = parseSchemaOrgBookFromHtml(html, 'BKM Kitap', '9786254416170');
    expect(parsed).not.toBeNull();
    expect(parsed?.title).toBe('İktisada Yeniden Giriş');
    expect(parsed?.total_pages).toBe(136);
    expect(parsed?.language).toBe('Türkçe');
    expect(parsed?.cover_url).toBe('https://bkmkitap.tsoftcdn.com/iktisada-yeniden-giris-10792081-71-O.jpg');
    expect(parsed?.summary).toContain('Tasarruf, yatırım');
    expect(parsed?.source).toBe('BKM Kitap');
  });

  it('parseTsoftProductDataFromHtml Kitapsepeti PRODUCT_DATA JSON bloğunu yazar/yayınevi/kapak ile çıkarır', () => {
    const html = `
      <a :href="P.url" class="product-title" v-text="P.title"></a>
      <script>
      PRODUCT_DATA.push(JSON.parse('{\\"id\\":\\"241924\\",\\"name\\":\\"\\\\u0130ktisada Yeniden Giri\\\\u015f\\",\\"image\\":\\"https:\\\\/\\\\/kitapsepeti.tsoftcdn.com\\\\/iktisada-yeniden-giris-340188-24-O.jpg\\",\\"brand\\":\\"Destek Yay\\\\u0131nlar\\\\u0131\\",\\"category_path\\":\\"Akademik > Ekonomi, \\\\u0130\\\\u015fletme > \\",\\"model\\":\\"Emre Alk\\\\u0131n\\"}'));
      </script>
    `;

    const parsed = parseTsoftProductDataFromHtml(html, 'Kitapsepeti Türkiye');
    expect(parsed).not.toBeNull();
    expect(parsed?.title).toBe('İktisada Yeniden Giriş');
    expect(parsed?.author).toBe('Emre Alkın');
    expect(parsed?.publisher).toBe('Destek Yayınları');
    expect(parsed?.cover_url).toBe('https://kitapsepeti.tsoftcdn.com/iktisada-yeniden-giris-340188-24-O.jpg');
    expect(parsed?.source).toBe('Kitapsepeti Türkiye');
  });

  it('POST /api/library/scan-isbn Google Books 429 ve Open Library boş olduğunda BKM + Kitapsepeti birleştirerek 200 döner', async () => {
    let googleCalls = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('googleapis.com/books')) {
        googleCalls += 1;
        return new Response(JSON.stringify({ error: { code: 429 } }), { status: 429 });
      }
      if (url.includes('openlibrary.org')) {
        return new Response(JSON.stringify({}), { status: 200 });
      }
      if (url.includes('bkmkitap.com/arama')) {
        const bkmHtml = `<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"ItemList","itemListElement":[{"@type":"ListItem","item":{"@type":["Product","Book"],"name":"İktisada Yeniden Giriş","numberOfPages":"136","inLanguage":"Turkish","description":"Ekonomi elkitabı.","image":["https://bkmkitap.tsoftcdn.com/iktisada.jpg"]}}]}]}</script>`;
        return new Response(bkmHtml, { status: 200 });
      }
      if (url.includes('kitapsepeti.com/arama')) {
        const ksHtml = `<script>PRODUCT_DATA.push(JSON.parse('{\\"name\\":\\"\\\\u0130ktisada Yeniden Giri\\\\u015f\\",\\"brand\\":\\"Destek Yay\\\\u0131nlar\\\\u0131\\",\\"model\\":\\"Emre Alk\\\\u0131n\\",\\"image\\":\\"https:\\\\/\\\\/kitapsepeti.tsoftcdn.com\\\\/iktisada.jpg\\"}'));</script>`;
        return new Response(ksHtml, { status: 200 });
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        return new Response(JSON.stringify({ error: { code: 429 } }), { status: 429 });
      }
      return new Response('', { status: 404 });
    }) as typeof fetch;

    const req = new Request('http://localhost/api/library/scan-isbn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isbn: '9786254416170' }),
    });

    const res = await postScanIsbn(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    // Google Books 429 geldiğinde ikinci sorguyu atmadan erken çıkmalı
    expect(googleCalls).toBe(1);
    expect(json.data).toMatchObject({
      title: 'İktisada Yeniden Giriş',
      author: 'Emre Alkın',
      publisher: 'Destek Yayınları',
      total_pages: 136,
      isbn: '9786254416170',
      language: 'Türkçe',
    });
    expect(json.data.summary).toContain('Ekonomi elkitabı');
  });
});
