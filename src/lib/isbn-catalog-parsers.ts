import { normalizeBookCategory } from '@/lib/book-categories';
import { normalizeBookLanguage } from '@/lib/book-languages';

export interface ParsedCatalogBook {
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

export function decodeHtmlEntities(str: string): string {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/');
}

function cleanIsbn(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw).replace(/[^0-9X]/gi, '').trim();
}

function stripTagsAndDecode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function extractNameList(raw: unknown): string {
  if (!raw) return '';
  if (typeof raw === 'string') return stripTagsAndDecode(raw);
  if (Array.isArray(raw)) {
    return raw
      .map((item) => extractNameList(item))
      .filter(Boolean)
      .join(', ');
  }
  if (typeof raw === 'object' && 'name' in raw) {
    return stripTagsAndDecode((raw as { name?: unknown }).name);
  }
  return '';
}

function extractImageUrl(raw: unknown): string | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^https?:\/\//i.test(trimmed)) return trimmed.replace(/^http:\/\//i, 'https://');
    return null;
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const found = extractImageUrl(item);
      if (found) return found;
    }
    return null;
  }
  if (typeof raw === 'object' && 'url' in raw) {
    return extractImageUrl((raw as { url?: unknown }).url);
  }
  return null;
}

function isBookSchemaType(rawType: unknown): boolean {
  if (typeof rawType === 'string') {
    return rawType.toLowerCase() === 'book';
  }
  if (Array.isArray(rawType)) {
    return rawType.some((t) => typeof t === 'string' && t.toLowerCase() === 'book');
  }
  return false;
}

function collectBookNodes(node: unknown, out: Array<Record<string, unknown>>) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectBookNodes(item, out);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (isBookSchemaType(obj['@type'])) {
    out.push(obj);
  }
  if (Array.isArray(obj['@graph'])) {
    collectBookNodes(obj['@graph'], out);
  }
  if (Array.isArray(obj.itemListElement)) {
    for (const el of obj.itemListElement) {
      if (el && typeof el === 'object') {
        const listEl = el as Record<string, unknown>;
        if (listEl.item) collectBookNodes(listEl.item, out);
        else collectBookNodes(listEl, out);
      }
    }
  }
}

/**
 * Sayfadaki `application/ld+json` bloklarından Schema.org `Book` künyesini çıkarır
 * (BKM Kitap, D&R vb. SSR Türkçe kitap katalogları için).
 */
export function parseSchemaOrgBookFromHtml(
  html: string,
  source: string,
  expectedIsbn?: string
): ParsedCatalogBook | null {
  if (!html) return null;
  const cleanExpected = expectedIsbn ? cleanIsbn(expectedIsbn) : '';
  const scriptMatches = [
    ...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi),
  ];

  const bookNodes: Array<Record<string, unknown>> = [];
  for (const match of scriptMatches) {
    const rawJson = match[1]?.trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson);
      collectBookNodes(parsed, bookNodes);
    } catch {
      // Geçersiz JSON-LD bloğunu atla
    }
  }

  if (bookNodes.length === 0) return null;

  const picked =
    (cleanExpected &&
      bookNodes.find((b) => {
        const nodeIsbn = cleanIsbn(b.isbn || b.gtin13 || b.sku);
        return nodeIsbn && nodeIsbn === cleanExpected;
      })) ||
    bookNodes[0];

  const title = stripTagsAndDecode(picked.name);
  if (!title || title.length < 2) return null;

  const author = extractNameList(picked.author);
  const publisher = extractNameList(picked.publisher || picked.brand);
  const rawPages = Number(picked.numberOfPages);
  const totalPages = Number.isFinite(rawPages) && rawPages > 0 ? Math.round(rawPages) : 0;
  const summary = stripTagsAndDecode(picked.description).slice(0, 900);
  const rawGenre = extractNameList(picked.genre || picked.category);
  const category = normalizeBookCategory(rawGenre, title, summary);
  const language =
    typeof picked.inLanguage === 'string' && picked.inLanguage.trim()
      ? normalizeBookLanguage(picked.inLanguage)
      : undefined;
  const coverUrl = extractImageUrl(picked.image);
  const isbn = cleanIsbn(picked.isbn || picked.gtin13) || cleanExpected || undefined;

  return {
    title,
    author,
    publisher,
    total_pages: totalPages,
    category,
    language,
    summary,
    cover_url: coverUrl,
    ...(isbn ? { isbn } : {}),
    source,
  };
}

/**
 * T-Soft e-ticaret arama sayfalarındaki `PRODUCT_DATA.push(JSON.parse('...'))`
 * gömülü ürün verisini güvenli şekilde ayrıştırır (Kitapsepeti, BKM Kitap vb.).
 */
export function parseTsoftProductDataFromHtml(
  html: string,
  source: string
): ParsedCatalogBook | null {
  if (!html) return null;
  const matches = [...html.matchAll(/PRODUCT_DATA\.push\(JSON\.parse\('([\s\S]*?)'\)\)/g)];
  for (const match of matches) {
    const rawSingleQuoted = match[1];
    if (!rawSingleQuoted) continue;
    try {
      // JS tek tırnak içi kaçışları (\" ve \\uXXXX ve \\/) çöz
      const unescaped = rawSingleQuoted
        .replace(/\\'/g, "'")
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\');
      const item = JSON.parse(unescaped) as Record<string, unknown>;
      const title = stripTagsAndDecode(item.name);
      if (!title || title.length < 2) continue;

      const author = stripTagsAndDecode(item.model);
      const publisher = stripTagsAndDecode(item.brand);
      const coverUrl = extractImageUrl(item.image);
      const rawCat = stripTagsAndDecode(item.category_path || item.category);
      const category = normalizeBookCategory(rawCat, title);

      return {
        title,
        author,
        publisher,
        total_pages: 0,
        category,
        summary: '',
        cover_url: coverUrl,
        source,
      };
    } catch {
      // Bozuk bloğu atla ve sonrakini dene
    }
  }
  return null;
}
