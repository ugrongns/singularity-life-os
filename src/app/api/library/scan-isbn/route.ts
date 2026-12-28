import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { parseBookCoverOrISBNImage, RESILIENT_GEMINI_MODELS, buildGeminiGenerationConfig } from '@/lib/ai-vision';
import { getAuthUser } from '@/lib/auth';
import { normalizeBookCategory } from '@/lib/book-categories';
import { normalizeBookLanguage } from '@/lib/book-languages';
import {
  decodeHtmlEntities,
  parseSchemaOrgBookFromHtml,
  parseTsoftProductDataFromHtml,
} from '@/lib/isbn-catalog-parsers';
import { db, initDatabase } from '@/db';
import { books } from '@/db/schema';
import { eq, or, and, sql } from 'drizzle-orm';

export const maxDuration = 60;

interface BookSearchResult {
  title: string;
  author: string;
  publisher: string;
  total_pages: number;
  category: string;
  language?: string;
  summary: string;
  cover_url: string | null;
  isbn?: string;
  source: string;
}

// ISBN Temizleme Yardımcısı
function cleanIsbnString(raw: string): string {
  return (raw || '').replace(/[^0-9X]/gi, '').trim();
}

function mergeCatalogResults(candidates: Array<BookSearchResult | null>): BookSearchResult | null {
  const valid = candidates.filter((item): item is BookSearchResult => Boolean(item));
  if (valid.length === 0) return null;

  const primary = valid[0];
  return {
    ...primary,
    author: primary.author || valid.find(c => c.author)?.author || '',
    publisher: primary.publisher || valid.find(c => c.publisher)?.publisher || '',
    total_pages: primary.total_pages > 0 ? primary.total_pages : (valid.find(c => c.total_pages > 0)?.total_pages || 0),
    language: primary.language || valid.find(c => c.language)?.language,
    summary: primary.summary || valid.find(c => c.summary)?.summary || '',
    cover_url: primary.cover_url || valid.find(c => c.cover_url)?.cover_url || null,
    isbn: primary.isbn || valid.find(c => c.isbn)?.isbn || ''
  };
}

function fuseCatalogAndGemini(catalogBook: BookSearchResult | null, geminiBook: BookSearchResult | null): BookSearchResult | null {
  if (geminiBook && catalogBook) {
    // Katalogdan gelen kesin künye (yayınevi, sayfa sayısı, kapak) önceliklidir; Gemini yalnızca eksik alanları, özeti ve kategoriyi tamamlar.
    return {
      title: geminiBook.title || catalogBook.title,
      author: geminiBook.author || catalogBook.author,
      publisher: catalogBook.publisher || geminiBook.publisher,
      total_pages: catalogBook.total_pages > 0 ? catalogBook.total_pages : (geminiBook.total_pages > 0 ? geminiBook.total_pages : 0),
      category: geminiBook.category || catalogBook.category,
      language: catalogBook.language || geminiBook.language,
      summary: geminiBook.summary || catalogBook.summary || '',
      cover_url: catalogBook.cover_url || geminiBook.cover_url || null,
      isbn: catalogBook.isbn || geminiBook.isbn || '',
      source: `${catalogBook.source} + Gemini AI Fusion`
    };
  }
  return geminiBook || catalogBook || null;
}

// 📚 KULLANICININ MEVCUT KÜTÜPHANESİNDE MÜKERRER KİTAP ARAMA
async function findExistingBookInLibrary(
  userId: string,
  familyId: string,
  cleanIsbn?: string,
  title?: string,
  author?: string
) {
  try {
    await initDatabase();
    const visibleBookScope = or(
      eq(books.user_id, userId),
      and(eq(books.family_id, familyId), eq(books.is_family_shared, 1))
    );

    // 1. ISBN ile eşleşme
    if (cleanIsbn && cleanIsbn.length >= 9) {
      const byIsbn = await db.select().from(books).where(
        and(
          visibleBookScope,
          or(
            eq(books.isbn, cleanIsbn),
            sql`REPLACE(REPLACE(COALESCE(${books.isbn}, ''), '-', ''), ' ', '') = ${cleanIsbn}`
          )
        )
      ).limit(1);

      if (byIsbn && byIsbn.length > 0) return byIsbn[0];
    }

    // 2. Başlık ve Yazar ile eşleşme
    if (title && title.trim().length > 2) {
      const cleanTitle = title.trim();
      const byTitle = await db.select().from(books).where(
        and(
          visibleBookScope,
          sql`LOWER(TRIM(${books.title})) = LOWER(TRIM(${cleanTitle}))`
        )
      ).limit(1);

      if (byTitle && byTitle.length > 0) {
        const existingAuthor = (byTitle[0].author || '').toLowerCase();
        const incomingAuthor = (author || '').toLowerCase();
        if (!incomingAuthor || existingAuthor.includes(incomingAuthor.slice(0, 4)) || incomingAuthor.includes(existingAuthor.slice(0, 4))) {
          return byTitle[0];
        }
      }
    }
  } catch (err) {
    console.warn('findExistingBookInLibrary hatası:', err);
  }
  return null;
}

// 1. KAYNAK: Google Books API (Önce isbn: öneki, bulamazsa doğrulanmış tam metin ISBN sorgusu)
async function fetchFromGoogleBooks(cleanIsbn: string): Promise<BookSearchResult | null> {
  const apiKey = process.env.GOOGLE_BOOKS_API_KEY;
  const queries = [
    { q: `isbn:${cleanIsbn}`, requireMatch: false },
    { q: `"${cleanIsbn}"`, requireMatch: true }
  ];

  for (const { q, requireMatch } of queries) {
    try {
      const encoded = encodeURIComponent(q);
      const url = apiKey
        ? `https://www.googleapis.com/books/v1/volumes?q=${encoded}&key=${apiKey}`
        : `https://www.googleapis.com/books/v1/volumes?q=${encoded}`;

      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(3500)
      });
      if (res.status === 429) return null;
      if (!res.ok) continue;
      const json = await res.json();
      if (json.items && json.items.length > 0) {
        for (const item of json.items) {
          const info = item.volumeInfo || {};
          if (!info.title) continue;

          if (requireMatch) {
            const rawItemStr = JSON.stringify(info).replace(/[^0-9X]/gi, '');
            if (!rawItemStr.includes(cleanIsbn)) continue;
          }

          const rawCat = info.categories ? info.categories.join(' / ') : '';
          const resolvedCategory = normalizeBookCategory(rawCat, info.title, info.description);
          const rawCover = info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || null;
          const safeCover = rawCover ? rawCover.replace(/^http:\/\//i, 'https://') : null;

          return {
            title: info.title,
            author: info.authors ? info.authors.join(', ') : '',
            publisher: info.publisher || '',
            total_pages: Number(info.pageCount) > 0 ? Math.round(Number(info.pageCount)) : 0,
            category: resolvedCategory,
            language: info.language ? normalizeBookLanguage(info.language) : undefined,
            summary: info.description || '',
            cover_url: safeCover,
            source: 'Google Books API'
          };
        }
      }
    } catch (err) {
      console.warn('Google Books API fetch hatası:', err);
    }
  }
  return null;
}

// 1.1 KAYNAK: Google Books Arama (İsim / Yazar ile Sorgu)
async function fetchFromGoogleBooksByQuery(title: string, author?: string): Promise<BookSearchResult | null> {
  try {
    const apiKey = process.env.GOOGLE_BOOKS_API_KEY;
    const cleanTitle = title.trim();
    const cleanAuthor = (author || '').trim();
    const qParam = cleanAuthor
      ? `intitle:${encodeURIComponent(cleanTitle)}+inauthor:${encodeURIComponent(cleanAuthor)}`
      : encodeURIComponent(cleanTitle);

    const url = apiKey
      ? `https://www.googleapis.com/books/v1/volumes?q=${qParam}&maxResults=3&key=${apiKey}`
      : `https://www.googleapis.com/books/v1/volumes?q=${qParam}&maxResults=3`;

    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(6000)
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json.items && json.items.length > 0) {
      const item = json.items[0];
      const info = item.volumeInfo || {};
      if (info.title) {
        const rawCat = info.categories ? info.categories.join(' / ') : '';
        const resolvedCategory = normalizeBookCategory(rawCat, info.title, info.description);
        let foundIsbn = '';
        if (info.industryIdentifiers) {
          const ids = info.industryIdentifiers as Array<{ type?: string; identifier?: string }>;
          const isbn13 = ids.find((id) => id.type === 'ISBN_13')?.identifier;
          const isbn10 = ids.find((id) => id.type === 'ISBN_10')?.identifier;
          foundIsbn = isbn13 || isbn10 || '';
        }

        return {
          title: info.title,
          author: info.authors ? info.authors.join(', ') : '',
          publisher: info.publisher || '',
          total_pages: Number(info.pageCount) > 0 ? Math.round(Number(info.pageCount)) : 0,
          category: resolvedCategory,
          language: info.language ? normalizeBookLanguage(info.language) : undefined,
          summary: info.description || '',
          cover_url: info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || null,
          isbn: foundIsbn,
          source: 'Google Books'
        };
      }
    }
  } catch (err) {
    console.warn('Google Books query fetch hatası:', err);
  }
  return null;
}

// 2. KAYNAK: Open Library API
async function fetchFromOpenLibrary(cleanIsbn: string): Promise<BookSearchResult | null> {
  try {
    const url = `https://openlibrary.org/api/books?bibkeys=ISBN:${cleanIsbn}&format=json&jscmd=data`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(3500)
    });
    if (!res.ok) return null;
    const json = await res.json();
    const key = `ISBN:${cleanIsbn}`;
    if (json[key]) {
      const item = json[key];
      if (item.title) {
        const rawSubject = item.subjects ? (item.subjects as Array<{ name?: string }>).map((s) => s.name).join(' / ') : '';
        const resolvedCategory = normalizeBookCategory(rawSubject, item.title);

        return {
          title: item.title,
          author: item.authors ? (item.authors as Array<{ name?: string }>).map((a) => a.name).join(', ') : '',
          publisher: item.publishers ? (item.publishers as Array<{ name?: string }>).map((p) => p.name).join(', ') : '',
          total_pages: Number(item.number_of_pages) > 0 ? Math.round(Number(item.number_of_pages)) : 0,
          category: resolvedCategory,
          language: item.languages?.[0]?.key ? normalizeBookLanguage(item.languages[0].key) : undefined,
          summary: '',
          cover_url: item.cover?.medium || item.cover?.large || null,
          source: 'Open Library'
        };
      }
    }
  } catch (err) {
    console.warn('Open Library fetch hatası:', err);
  }
  return null;
}

function extractJsonFromText(text: string): Record<string, unknown> | null {
  if (!text) return null;
  const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/) || text.match(/```\s*([\s\S]*?)\s*```/);
  const raw = jsonMatch ? jsonMatch[1] : text;
  try {
    const parsed: unknown = JSON.parse(raw.trim());
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(text.slice(firstBrace, lastBrace + 1));
      } catch {
        // invalid JSON block
      }
    }
  }
  return null;
}

// 2.1 KAYNAK: Kitapsepeti Türkiye Kitap Ağı (JSON-LD & T-Soft PRODUCT_DATA destekli)
async function fetchFromKitapsepeti(queryOrIsbn: string, expectedIsbn?: string): Promise<BookSearchResult | null> {
  try {
    const url = `https://www.kitapsepeti.com/arama?q=${encodeURIComponent(queryOrIsbn)}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8'
      },
      signal: AbortSignal.timeout(3500)
    });
    if (!res.ok) return null;
    const html = await res.text();

    const fromJsonLd = parseSchemaOrgBookFromHtml(html, 'Kitapsepeti Türkiye', expectedIsbn);
    if (fromJsonLd) return fromJsonLd;

    const fromProductData = parseTsoftProductDataFromHtml(html, 'Kitapsepeti Türkiye');
    if (fromProductData) return fromProductData;
  } catch (e) {
    console.warn('Kitapsepeti fetch error:', e);
  }
  return null;
}

// 2.2 KAYNAK: BKM Kitap Türkiye Kitap Ağı (Schema.org Book JSON-LD: sayfa sayısı, özet, kapak, yazar, yayınevi)
async function fetchFromBkmKitap(queryOrIsbn: string, expectedIsbn?: string): Promise<BookSearchResult | null> {
  try {
    const url = `https://www.bkmkitap.com/arama?q=${encodeURIComponent(queryOrIsbn)}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8'
      },
      signal: AbortSignal.timeout(3500)
    });
    if (!res.ok) return null;
    const html = await res.text();

    const fromJsonLd = parseSchemaOrgBookFromHtml(html, 'BKM Kitap', expectedIsbn);
    if (fromJsonLd) return fromJsonLd;

    const fromProductData = parseTsoftProductDataFromHtml(html, 'BKM Kitap');
    if (fromProductData) return fromProductData;
  } catch (e) {
    console.warn('BKM Kitap fetch error:', e);
  }
  return null;
}

const GEMINI_CATALOG_MODELS = RESILIENT_GEMINI_MODELS;

function cleanMetadataField(raw: unknown, placeholderPattern?: RegExp): string {
  if (typeof raw !== 'string') return '';
  let val = decodeHtmlEntities(raw.trim());
  if (placeholderPattern) {
    val = val.replace(placeholderPattern, '').trim();
  }
  if (/^(bilinmiyor|belirtilmemiş|yok|null|undefined|n\/a|-)$/i.test(val)) {
    return '';
  }
  return val;
}

// Paylaşılan Gemini AI Künye Sorgulayıcı (Google Search Grounding destekli)
async function queryGeminiBookMetadata(
  promptText: string,
  defaults: { author?: string; publisher?: string; includeIsbn?: boolean; allowUnsearchedFallback?: boolean }
): Promise<BookSearchResult | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  let searchAvailable = true;
  const startedAt = Date.now();
  const MAX_TOTAL_MS = 38000;
  const attempts: Array<{ modelName: string; withSearch: boolean }> = [
    ...GEMINI_CATALOG_MODELS.map(modelName => ({ modelName, withSearch: true })),
    ...(defaults.allowUnsearchedFallback !== false
      ? GEMINI_CATALOG_MODELS.map(modelName => ({ modelName, withSearch: false }))
      : [])
  ];

  for (const { modelName, withSearch } of attempts) {
    if (withSearch && !searchAvailable) continue;
    const remaining = MAX_TOTAL_MS - (Date.now() - startedAt);
    if (remaining < 2500) break;

    try {
      const generationConfig = buildGeminiGenerationConfig(modelName, {
        temperature: 0.0
      });
      const body: Record<string, unknown> = {
        contents: [{ parts: [{ text: promptText }] }],
        generationConfig
      };
      if (withSearch) {
        body.tools = [{ googleSearch: {} }];
      }

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(Math.min(12000, remaining))
        }
      );

      if (response.status === 429 && withSearch) {
        searchAvailable = false;
      }

      if (response.ok) {
        const json = await response.json();
        const parts = (json.candidates?.[0]?.content?.parts || []) as Array<{ text?: string }>;
        const text = parts.map((p) => p.text || '').join('');
        if (text) {
          const parsed = extractJsonFromText(text);
          const cleanTitle = cleanMetadataField(typeof parsed?.title === 'string' ? parsed.title : undefined, /Kitap Tam Adı/i);
          if (parsed && cleanTitle && cleanTitle.length >= 2) {
            const rawCat = typeof parsed.category === 'string' ? parsed.category : undefined;
            const rawSummary = typeof parsed.summary === 'string' ? parsed.summary : '';
            const resolvedCategory = normalizeBookCategory(rawCat, cleanTitle, rawSummary);
            const parsedPages = Number(parsed.total_pages);
            return {
              title: cleanTitle,
              author: cleanMetadataField(typeof parsed.author === 'string' ? parsed.author : undefined, /Yazar Adı/i) || cleanMetadataField(defaults.author),
              publisher: cleanMetadataField(typeof parsed.publisher === 'string' ? parsed.publisher : undefined, /Yayınevi Adı/i) || cleanMetadataField(defaults.publisher),
              ...(defaults.includeIsbn ? { isbn: cleanIsbnString(typeof parsed.isbn === 'string' ? parsed.isbn : '') } : {}),
              total_pages: Number.isFinite(parsedPages) && parsedPages > 0 ? Math.round(parsedPages) : 0,
              category: resolvedCategory,
              summary: decodeHtmlEntities(rawSummary),
              cover_url: null,
              source: withSearch ? 'Gemini AI (Google Search Grounding)' : 'Gemini AI'
            };
          }
        }
      }
    } catch {
      // Continue to next attempt/model
    }
  }
  return null;
}

// 3. KAYNAK: Gemini AI Canlı Arama / Google Search Grounding & Künye Analizi
async function fetchFromGeminiAI(
  cleanIsbn: string,
  seedTitle?: string,
  seedAuthor?: string,
  seedPublisher?: string
): Promise<BookSearchResult | null> {
  const contextHint = seedTitle ? ` (Kitap İpucu: "${seedTitle}" - ${seedAuthor || ''}, ${seedPublisher || ''})` : '';
  const promptText = `Sen uzman bir kütüphanecisin. ISBN numarası "${cleanIsbn}"${contextHint} olan kitabın Türkiye ve dünya kataloglarındaki (Kronik Kitap, Destek Yayınları, Can Yayınları, Yapı Kredi Kültür, İş Bankası, Pegasus, Domingo, Kitapyurdu, D&R vb.) gerçek ve tam adını, yazarını, yayınevini, sayfa sayısını, açıklayıcı Türkçe arka kapak özetini (2-3 cümle) ve kitabın gerçek konusuna/türüne göre en doğru Türkçe kategorisini (Örn: Tarih, Felsefe, Psikoloji, Bilim, Kişisel Gelişim, Kurgu (Fiction), Beden, Zihin & Ruh, İş & Ekonomi, Din, Sosyal Bilimler, Tıp, Sanat, Teknoloji & Mühendislik vb.) araştır ve SADECE JSON formatında çıktı ver.

KESİN DOĞRULUK KURALI:
- Sadece bu tam ISBN numarasına (${cleanIsbn}) ait baskının doğrulanmış bilgilerini ver. Aynı kitabın farklı bir baskısının veya farklı bir yayınevinin bilgisini KARIŞTIRMA.
- Yayınevi veya sayfa sayısı arama sonuçlarında kesin olarak doğrulanamıyorsa ASLA tahmin etme veya uydurma; emin değilsen "publisher" için "", "total_pages" için 0 döndür.

\`\`\`json
{
  "title": "Kitap Tam Adı",
  "author": "Yazar Adı",
  "publisher": "",
  "total_pages": 0,
  "category": "Kitabın Gerçek Türkçe Kategorisi",
  "summary": "Kitabın konusu, anlattıkları ve arka kapak metni hakkında 2-3 cümlelik açıklayıcı Türkçe özet."
}
\`\`\``;

  return queryGeminiBookMetadata(promptText, {
    author: seedAuthor,
    publisher: seedPublisher,
    // Katalogdan kitap adı doğrulanmadıysa sadece ISBN'den aramasız tahmin yapma (halüsinasyonu önle)
    allowUnsearchedFallback: Boolean(seedTitle)
  });
}

// 3.1 KAYNAK: Gemini AI İsim / Yazar ile Künye Analizi & Zenginleştirme
async function fetchFromGeminiAIByTitle(
  title: string,
  author?: string,
  publisher?: string
): Promise<BookSearchResult | null> {
  const authorHint = author ? ` (Yazar: ${author})` : '';
  const pubHint = publisher ? ` (Yayınevi: ${publisher})` : '';
  const promptText = `Sen uzman bir kütüphanecisin. Adı "${title}"${authorHint}${pubHint} olan kitabın Türkiye ve dünya kataloglarındaki gerçek ve tam adını, yazarını, yayınevini, sayfa sayısını, ISBN numarasını (varsa), açıklayıcı Türkçe arka kapak özetini (2-3 cümle) ve kitabın gerçek konusuna/türüne göre en doğru Türkçe kategorisini (Örn: Tarih, Felsefe, Psikoloji, Bilim, Kişisel Gelişim, Kurgu (Fiction), Beden, Zihin & Ruh, İş & Ekonomi, Din, Sosyal Bilimler, Tıp, Sanat, Teknoloji & Mühendislik vb.) araştır ve SADECE JSON formatında çıktı ver.
Eğer yayınevi veya sayfa sayısı kesin olarak doğrulanamıyorsa ASLA tahmin etme; "publisher" için "", "total_pages" için 0 döndür.
\`\`\`json
{
  "title": "Kitap Tam Adı",
  "author": "Yazar Adı",
  "publisher": "",
  "isbn": "",
  "total_pages": 0,
  "category": "Kitabın Gerçek Türkçe Kategorisi",
  "summary": "Kitabın konusu, anlattıkları ve arka kapak metni hakkında 2-3 cümlelik açıklayıcı Türkçe özet."
}
\`\`\``;

  return queryGeminiBookMetadata(promptText, {
    author,
    publisher,
    includeIsbn: true,
    allowUnsearchedFallback: true
  });
}

// 4. KAYNAK: DuckDuckGo HTML + Türkçe Kitabevleri (Gelişmiş Yedek Arama)
async function fetchFromTurkishBookstores(cleanIsbn: string): Promise<BookSearchResult | null> {
  try {
    const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent('ISBN ' + cleanIsbn + ' kitap')}`;
    const res = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8'
      },
      signal: AbortSignal.timeout(3500)
    });

    if (!res.ok || res.status === 202 || res.status === 403) return null;
    const html = await res.text();
    if (
      html.includes('anomaly-modal') ||
      html.includes('challenge-form') ||
      html.includes('bot challenge') ||
      html.includes('duckduckgo.com/html')
    ) {
      return null;
    }

    const headings = [...html.matchAll(/<h2 class="result__title">[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/gi)];
    const storePattern = /[\s\-_|–·•]*(BKM\s*Kitap|Bkmkitap|Kitapyurdu|D&R|İdefix|Idefix|Amazon|Hepsiburada|Trendyol|Nadir\s*Kitap|Nadirkitap|Palme\s*Kitabevi|Destek\s*Dükkan|Scala\s*Kitapçı|Kitapbulan|Kırmızı\s*Kedi|Pandora|Eganba|Pelikan\s*Kitabevi|Kidega|OdaKitap|Kitap365|Hugendubel[\s\S]*)[\s\S]*/gi;

    for (const match of headings) {
      const rawTitle = decodeHtmlEntities(match[1].replace(/<[^>]+>/g, '').trim());
      if (rawTitle && !rawTitle.toLowerCase().includes('duckduckgo') && rawTitle.length > 3) {
        const cleaned = rawTitle
          .replace(/^Amazon\.[a-z.]+\s*:\s*/i, '')
          .replace(/:\s*Books$/i, '')
          .replace(/:\s*Kitaplar$/i, '')
          .replace(storePattern, '')
          .replace(/\s*\.\.\.\s*$/, '')
          .trim();

        if (!cleaned || cleaned.length < 2) continue;

        let title = cleaned;
        let author = '';
        let publisher = '';

        if (cleaned.includes('/')) {
          const parts = cleaned.split('/').map(p => p.trim());
          if (parts.length >= 2) {
            title = parts[0];
            author = parts[1];
          }
        } else if (cleaned.includes('-')) {
          const parts = cleaned.split('-').map(p => p.trim());
          if (parts.length >= 2) {
            title = parts[0];
            author = parts[1];
          }
        }

        const pubMatch = title.match(/^(Destek Yayınları|Kronik Kitap|Can Yayınları|Yapı Kredi Yayınları|İş Bankası Kültür Yayınları|İletişim Yayınları|Everest Yayınları|Doğan Kitap|Pegasus Yayınları|İthaki Yayınları)\s+(.*)/i);
        if (pubMatch) {
          publisher = pubMatch[1];
          title = pubMatch[2];
        }

        if (title && title.length >= 2) {
          const resolvedCategory = normalizeBookCategory('', title);
          return {
            title: title.trim(),
            author: author.trim(),
            publisher: publisher.trim(),
            total_pages: 0,
            category: resolvedCategory,
            summary: `${title}${author ? ' - ' + author : ''} hakkında Türkçe katalog kaydı.`,
            cover_url: null,
            source: 'Türkçe Kitap Ağı'
          };
        }
      }
    }
  } catch (e) {
    console.warn('Turkish bookstore parser error:', e);
  }
  return null;
}

export async function POST(req: Request) {
  try {
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }

    const body = await req.json();
    const { isbn, image_base64, mime_type, query, title, author } = body;

    const familyId = user.family_id || `fam-${user.id}`;

    // 1. SEÇENEK: Kapak Fotoğrafından Okuma (2. Aşama)
    if (image_base64) {
      const visionResult = await parseBookCoverOrISBNImage(image_base64, mime_type || 'image/jpeg');

      if (!visionResult.title || visionResult.title === 'Taranan Kitap' || visionResult.title === 'Kitap Tam Adı') {
        return NextResponse.json({
          success: false,
          error: 'Görselden kitap başlığı okunamadı. Lütfen kapak fotoğrafının net olduğundan emin olun.'
        }, { status: 422 });
      }

      const cleanVisionIsbn = cleanIsbnString(visionResult.isbn || '');
      const existingInLibrary = await findExistingBookInLibrary(user.id, familyId, cleanVisionIsbn, visionResult.title, visionResult.author);

      return NextResponse.json({
        success: true,
        already_in_library: !!existingInLibrary,
        existing_book: existingInLibrary || null,
        data: {
          title: visionResult.title,
          author: visionResult.author || '',
          publisher: visionResult.publisher || '',
          isbn: visionResult.isbn || '',
          total_pages: visionResult.total_pages || 200,
          category: visionResult.category || 'Kurgu (Fiction)',
          summary: visionResult.summary || ''
        },
        message: existingInLibrary
          ? `⚠️ Bu kitap kütüphanenizde zaten kayıtlı: "${existingInLibrary.title}"`
          : `📸 Kitap kapağından "${visionResult.title}" (${visionResult.author || 'Yazar'}) tanımlandı!`
      });
    }

    // 2. SEÇENEK: Kitap Adı / Yazar ile Künye Arama (Nadir/Yerel Kitaplar ve Barkodsuz Eklemeler İçin)
    const cleanSearchTitle = (title || query || '').trim();
    const cleanSearchAuthor = (author || '').trim();

    if (!isbn && cleanSearchTitle) {
      if (cleanSearchTitle.length < 2) {
        return NextResponse.json({ success: false, error: 'Lütfen arama için en az 2 karakter girin.' }, { status: 400 });
      }

      // Kullanıcının kütüphanesinde mükerrer kontrolü
      const existingInLibrary = await findExistingBookInLibrary(user.id, familyId, undefined, cleanSearchTitle, cleanSearchAuthor);

      // 1. Aşama: Google Books, BKM Kitap & Kitapsepeti Paralel Arama (Öncelik sırası korunur)
      const [googleTitleRes, bkmTitleRes, kitapsepetiTitleRes] = await Promise.allSettled([
        fetchFromGoogleBooksByQuery(cleanSearchTitle, cleanSearchAuthor),
        fetchFromBkmKitap(cleanSearchTitle),
        fetchFromKitapsepeti(cleanSearchTitle)
      ]);
      const googleTitleBook = googleTitleRes.status === 'fulfilled' ? googleTitleRes.value : null;
      const bkmTitleBook = bkmTitleRes.status === 'fulfilled' ? bkmTitleRes.value : null;
      const kitapsepetiTitleBook = kitapsepetiTitleRes.status === 'fulfilled' ? kitapsepetiTitleRes.value : null;
      const catalogBook = mergeCatalogResults([googleTitleBook, bkmTitleBook, kitapsepetiTitleBook]);

      // 2. Aşama: Gemini AI Künye Analizi
      const geminiBook = await fetchFromGeminiAIByTitle(
        cleanSearchTitle,
        catalogBook?.author || cleanSearchAuthor,
        catalogBook?.publisher
      );

      const book = fuseCatalogAndGemini(catalogBook, geminiBook);

      if (book) {
        const cleanFoundIsbn = cleanIsbnString(book.isbn || '');
        const existingWithIsbn = cleanFoundIsbn
          ? await findExistingBookInLibrary(user.id, familyId, cleanFoundIsbn, book.title, book.author)
          : existingInLibrary;

        return NextResponse.json({
          success: true,
          already_in_library: !!existingWithIsbn,
          existing_book: existingWithIsbn || null,
          data: {
            title: book.title,
            author: book.author,
            publisher: book.publisher,
            isbn: book.isbn || '',
            total_pages: book.total_pages,
            category: book.category,
            language: book.language || 'Türkçe',
            summary: book.summary,
            cover_url: book.cover_url || null
          },
          message: existingWithIsbn
            ? `⚠️ Bu kitap kütüphanenizde zaten kayıtlı: "${existingWithIsbn.title}"`
            : `🔍 "${book.title}" (${book.source}) künyesi başarıyla bulundu!`
        });
      }

      if (existingInLibrary) {
        return NextResponse.json({
          success: true,
          already_in_library: true,
          existing_book: existingInLibrary,
          data: {
            title: existingInLibrary.title,
            author: existingInLibrary.author,
            publisher: existingInLibrary.publisher || '',
            isbn: existingInLibrary.isbn || '',
            total_pages: existingInLibrary.total_pages,
            category: existingInLibrary.category || 'Kişisel Gelişim',
            language: existingInLibrary.language || 'Türkçe',
            summary: existingInLibrary.summary || '',
            cover_url: existingInLibrary.cover_url || null
          },
          message: `⚠️ Bu kitap kütüphanenizde zaten kayıtlı: "${existingInLibrary.title}"`
        });
      }

      return NextResponse.json({
        success: false,
        error: `"${cleanSearchTitle}" adlı kitap kataloglarda bulunamadı. Lütfen bilgileri manuel girin.`
      }, { status: 404 });
    }

    // 3. SEÇENEK: ISBN Barkod Sorgulama (Hibrit Akıllı Birleştirme Motoru)
    if (!isbn) {
      return NextResponse.json({ success: false, error: 'Lütfen geçerli bir ISBN numarası, kitap adı veya kapak görseli girin.' }, { status: 400 });
    }

    const cleanIsbn = cleanIsbnString(isbn);
    if (cleanIsbn.length < 9) {
      return NextResponse.json({ success: false, error: 'Geçersiz ISBN numarası.' }, { status: 400 });
    }

    // Kullanıcının kendi kütüphanesinde mükerrer kontrolü
    const existingInLibrary = await findExistingBookInLibrary(user.id, familyId, cleanIsbn);

    // 1. Aşama: Dış Katalogları Paralel Sorgula (Google Books, Open Library, BKM Kitap & Kitapsepeti -> Öncelik ve kapak/sayfa zenginleştirme korunur)
    const [googleRes, openLibRes, bkmRes, kitapsepetiRes] = await Promise.allSettled([
      fetchFromGoogleBooks(cleanIsbn),
      fetchFromOpenLibrary(cleanIsbn),
      fetchFromBkmKitap(cleanIsbn, cleanIsbn),
      fetchFromKitapsepeti(cleanIsbn, cleanIsbn)
    ]);
    const googleBook = googleRes.status === 'fulfilled' ? googleRes.value : null;
    const openLibBook = openLibRes.status === 'fulfilled' ? openLibRes.value : null;
    const bkmBook = bkmRes.status === 'fulfilled' ? bkmRes.value : null;
    const kitapsepetiBook = kitapsepetiRes.status === 'fulfilled' ? kitapsepetiRes.value : null;

    const catalogBook = mergeCatalogResults([googleBook, openLibBook, bkmBook, kitapsepetiBook]);

    // 2. Aşama: Gemini AI ile Canlı Künye, Zengin Türkçe Özet ve Derinlemesine Kategori Analizi Yap
    const geminiBook = await fetchFromGeminiAI(
      cleanIsbn,
      catalogBook?.title,
      catalogBook?.author,
      catalogBook?.publisher
    );

    const book = fuseCatalogAndGemini(catalogBook, geminiBook) || await fetchFromTurkishBookstores(cleanIsbn);

    if (book) {
      return NextResponse.json({
        success: true,
        already_in_library: !!existingInLibrary,
        existing_book: existingInLibrary || null,
        data: {
          title: book.title,
          author: book.author,
          publisher: book.publisher,
          isbn: cleanIsbn,
          total_pages: book.total_pages,
          category: book.category,
          language: book.language || 'Türkçe',
          summary: book.summary,
          cover_url: book.cover_url || null
        },
        message: existingInLibrary
          ? `⚠️ Bu kitap kütüphanenizde zaten kayıtlı: "${existingInLibrary.title}"`
          : `🔍 "${book.title}" (${book.source}) kaynağından başarıyla bulundu!`
      });
    }

    // Dış kaynaklarda bulunamadıysa ama kullanıcının kütüphanesinde zaten kayıtlıysa
    if (existingInLibrary) {
      return NextResponse.json({
        success: true,
        already_in_library: true,
        existing_book: existingInLibrary,
        data: {
          title: existingInLibrary.title,
          author: existingInLibrary.author,
          publisher: existingInLibrary.publisher || '',
          isbn: cleanIsbn,
          total_pages: existingInLibrary.total_pages,
          category: existingInLibrary.category || 'Kişisel Gelişim',
          language: existingInLibrary.language || 'Türkçe',
          summary: existingInLibrary.summary || '',
          cover_url: existingInLibrary.cover_url || null
        },
        message: `⚠️ Bu kitap kütüphanenizde zaten kayıtlı: "${existingInLibrary.title}"`
      });
    }

    const isIssnPrefix = cleanIsbn.length === 13 && cleanIsbn.startsWith('977');
    return NextResponse.json({
      success: false,
      error: isIssnPrefix
        ? `Okutulan barkod (${cleanIsbn}) tekil bir kitap ISBN'i değil, süreli yayın / dizi barkodudur (ISSN - 977). Kitabın arka kapağında 978 ile başlayan ikinci bir barkod varsa onu okutun veya kitap adını yazıp "🔍 İsimle Künye Ara" butonunu kullanın.`
        : `ISBN (${cleanIsbn}) uluslararası kataloglarda bulunamadı. Kitap adını yazıp "🔍 İsimle Künye Ara" butonunu kullanarak künyeyi otomatik bulabilir veya bilgileri manuel tamamlayabilirsiniz.`
    }, { status: 444 });

  } catch (error: unknown) {
    console.error('ISBN tarama genel hatası:', error);
    const errMsg = getErrorMessage(error, '');
    const errName = error instanceof Error ? error.name : '';
    const isFetchFail = errMsg.toLowerCase().includes('fetch failed') || errName === 'TypeError';
    const errorMsg = isFetchFail
      ? 'Dış katalog servisleri geçici olarak yanıt vermedi (bağlantı zaman aşımı). Lütfen birkaç saniye sonra tekrar deneyin veya kitap bilgilerini manuel girin.'
      : (errMsg || 'Sorgulama sırasında bir hata oluştu.');
    return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
  }
}
