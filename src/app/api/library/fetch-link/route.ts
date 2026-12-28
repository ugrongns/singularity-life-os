import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { isPublicHttpUrl, detectStoreName, safePublicFetch } from '@/lib/library-link';

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .trim();
}

function extractMetaContent(html: string, key: string): string | null {
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, 'i')
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1]) return decodeHtmlEntities(m[1]);
  }
  return null;
}

function cleanBookTitle(rawTitle: string, storeName: string): string {
  let cleaned = rawTitle.trim();
  const suffixes = [
    new RegExp(`\\s*[|\\-–—:]\\s*${storeName}.*$`, 'i'),
    /\s*[|\-–—]\s*Amazon\.com\.tr.*$/i,
    /\s*[|\-–—]\s*Kitapyurdu.*$/i,
    /\s*[|\-–—]\s*D&R.*$/i,
    /\s*[|\-–—]\s*idefix.*$/i,
    /\s*[|\-–—]\s*BKM Kitap.*$/i,
    /\s*[|\-–—]\s*Trendyol.*$/i,
    /\s*[|\-–—]\s*Hepsiburada.*$/i
  ];
  for (const re of suffixes) {
    cleaned = cleaned.replace(re, '').trim();
  }
  return cleaned;
}

function parseJsonLd(html: string): { title?: string; author?: string; price?: number; image?: string } {
  const result: { title?: string; author?: string; price?: number; image?: string } = {};
  const scriptRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;

  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const rawJson = match[1].trim();
      if (!rawJson) continue;
      const parsed = JSON.parse(rawJson);
      const items = Array.isArray(parsed) ? parsed : [parsed];

      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const types = Array.isArray(item['@type']) ? item['@type'] : [item['@type']];
        if (types.some((t: unknown) => typeof t === 'string' && /Book|Product/i.test(t))) {
          if (typeof item.name === 'string' && !result.title) {
            result.title = decodeHtmlEntities(item.name);
          }
          if (item.author && !result.author) {
            if (typeof item.author === 'string') {
              result.author = decodeHtmlEntities(item.author);
            } else if (typeof item.author?.name === 'string') {
              result.author = decodeHtmlEntities(item.author.name);
            } else if (Array.isArray(item.author) && typeof item.author[0]?.name === 'string') {
              result.author = decodeHtmlEntities(item.author[0].name);
            }
          }
          if (item.image && !result.image) {
            if (typeof item.image === 'string') result.image = item.image;
            else if (Array.isArray(item.image) && typeof item.image[0] === 'string') result.image = item.image[0];
            else if (typeof item.image?.url === 'string') result.image = item.image.url;
          }
          const offers = Array.isArray(item.offers) ? item.offers[0] : item.offers;
          if (offers && offers.price !== undefined && result.price === undefined) {
            const p = Number(String(offers.price).replace(',', '.'));
            if (Number.isFinite(p) && p >= 0) result.price = p;
          }
        }
      }
    } catch {
      // JSON-LD parse hatası olursa diğer bloklara devam et
    }
  }
  return result;
}

export async function POST(req: Request) {
  try {
    const user = await getAuthUser();
    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const body = await req.json();
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
    if (!rawUrl) {
      return NextResponse.json({ success: false, error: 'Lütfen geçerli bir satış bağlantısı girin.' }, { status: 400 });
    }

    const safeUrl = isPublicHttpUrl(rawUrl);
    if (!safeUrl) {
      return NextResponse.json({ success: false, error: 'Geçersiz veya desteklenmeyen bağlantı. Yalnızca herkese açık http/https adresleri desteklenir.' }, { status: 400 });
    }

    const storeName = detectStoreName(safeUrl.hostname);

    try {
      const fetched = await safePublicFetch(safeUrl.toString(), {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8'
        },
        timeoutMs: 5000,
        maxRedirects: 5
      });

      if (!fetched) {
        return NextResponse.json(
          { success: false, error: 'Geçersiz, özel ağa yönlendiren veya erişilemeyen bağlantı.' },
          { status: 400 }
        );
      }

      const response = fetched.response;
      if (!response.ok) {
        return NextResponse.json({
          success: true,
          partial: true,
          message: `${storeName} bağlantısı kaydedildi; site otomatik bilgi çekmeye izin vermedi, kitap adını elle girebilirsiniz.`,
          data: {
            purchase_url: safeUrl.toString(),
            purchased_from: storeName
          }
        });
      }

      const html = (await response.text()).slice(0, 350_000);
      const jsonLd = parseJsonLd(html);

      const ogTitle = extractMetaContent(html, 'og:title') || extractMetaContent(html, 'twitter:title');
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const rawTitle = jsonLd.title || ogTitle || (titleMatch ? decodeHtmlEntities(titleMatch[1]) : '');
      const cleanedTitle = rawTitle ? cleanBookTitle(rawTitle, storeName) : '';

      const ogImage = jsonLd.image || extractMetaContent(html, 'og:image') || extractMetaContent(html, 'twitter:image');
      const metaPriceRaw =
        extractMetaContent(html, 'product:price:amount') ||
        extractMetaContent(html, 'og:price:amount');
      let parsedPrice = jsonLd.price;
      if (parsedPrice === undefined && metaPriceRaw) {
        const p = Number(metaPriceRaw.replace(',', '.').replace(/[^\d.]/g, ''));
        if (Number.isFinite(p) && p >= 0) parsedPrice = p;
      }

      const safeCoverUrl = ogImage && isPublicHttpUrl(ogImage) ? ogImage : null;

      return NextResponse.json({
        success: true,
        partial: !cleanedTitle,
        message: cleanedTitle
          ? `${storeName} sayfasından kitap bilgileri önizlemesi çekildi. Kontrol edip kaydedebilirsiniz.`
          : `${storeName} bağlantısı kaydedildi; kitap adını elle girebilirsiniz.`,
        data: {
          title: cleanedTitle || undefined,
          author: jsonLd.author || undefined,
          estimated_price: parsedPrice,
          cover_url: safeCoverUrl || undefined,
          purchased_from: storeName,
          purchase_url: safeUrl.toString()
        }
      });
    } catch {
      return NextResponse.json({
        success: true,
        partial: true,
        message: `${storeName} bağlantısı kaydedildi; sayfa önizlemesi alınamadı, kitap adını elle girebilirsiniz.`,
        data: {
          purchase_url: safeUrl.toString(),
          purchased_from: storeName
        }
      });
    }
  } catch (error: unknown) {
    console.error('Fetch Link Error:', error);
    return NextResponse.json({ success: false, error: 'Bağlantı işlenemedi.' }, { status: 500 });
  }
}
