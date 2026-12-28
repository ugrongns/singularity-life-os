import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { assertSafePublicUrl } from '@/lib/library-link';

const ALLOWED_COVER_HOSTS = new Set([
  'img.kitapyurdu.com',
  'cdn.kitapyurdu.com',
  'cdn.bkmkitap.com',
  'i.dr.com.tr',
  'covers.openlibrary.org',
  'books.google.com',
  'books.googleusercontent.com',
  'm.media-amazon.com',
  'images-na.ssl-images-amazon.com',
  'images2.penguinrandomhouse.com',
  'cdn.waterstones.com'
]);

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_COVER_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif'
]);

function isAllowedCoverUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (ALLOWED_COVER_HOSTS.has(host) || host.endsWith('.us.archive.org')) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  try {
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const rawTarget = searchParams.get('url') || '';
    const initialUrl = isAllowedCoverUrl(rawTarget.trim());
    if (!initialUrl) {
      return NextResponse.json({ success: false, error: 'İzin verilmeyen görsel kaynağı.' }, { status: 400 });
    }

    // Redirect SSRF Kalkanı: redirect='manual' ile her yönlendirme adımını ALLOWED_COVER_HOSTS + DNS/IP kontrolünden geçir
    let currentUrl = initialUrl.toString();
    let upstream: Response | null = null;
    const MAX_REDIRECTS = 3;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const allowedHop = isAllowedCoverUrl(currentUrl);
      if (!allowedHop) {
        return new NextResponse(null, { status: 400 });
      }
      const safePublic = await assertSafePublicUrl(allowedHop.toString());
      if (!safePublic) {
        return new NextResponse(null, { status: 400 });
      }

      const hopResponse = await fetch(safePublic.toString(), {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(8000)
      });

      if (hopResponse.status >= 300 && hopResponse.status < 400) {
        if (hop === MAX_REDIRECTS) {
          return new NextResponse(null, { status: 502 });
        }
        const locationHeader = hopResponse.headers.get('location');
        if (!locationHeader) {
          return new NextResponse(null, { status: 502 });
        }
        currentUrl = new URL(locationHeader, safePublic.toString()).toString();
        continue;
      }

      upstream = hopResponse;
      break;
    }

    if (!upstream || !upstream.ok) {
      return new NextResponse(null, { status: 502 });
    }

    const contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_COVER_MIME_TYPES.has(contentType)) {
      return new NextResponse(null, { status: 502 });
    }

    const arrayBuf = await upstream.arrayBuffer();
    if (arrayBuf.byteLength < 500 || arrayBuf.byteLength > MAX_IMAGE_BYTES) {
      return new NextResponse(null, { status: 502 });
    }

    return new NextResponse(arrayBuf, {
      status: 200,
      headers: {
        'Content-Type': contentType === 'image/jpg' ? 'image/jpeg' : contentType,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=604800, stale-while-revalidate=86400'
      }
    });
  } catch {
    return new NextResponse(null, { status: 502 });
  }
}
