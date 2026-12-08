import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';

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
    const validatedUrl = isAllowedCoverUrl(rawTarget.trim());
    if (!validatedUrl) {
      return NextResponse.json({ success: false, error: 'İzin verilmeyen görsel kaynağı.' }, { status: 400 });
    }

    const upstream = await fetch(validatedUrl.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
      },
      signal: AbortSignal.timeout(8000)
    });

    if (!upstream.ok) {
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
