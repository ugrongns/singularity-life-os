import { db } from '@/db';
import { bookCovers } from '@/db/schema';
import { and, eq } from 'drizzle-orm';
import { isPublicHttpUrl, safePublicFetch } from '@/lib/library-link';

const MAX_COVER_BYTES = 4.5 * 1024 * 1024; // 4.5 MB
const ALLOWED_IMAGE_PREFIXES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];

const INTERNAL_COVER_PREFIX = '/api/library/cover/';

export function extractInternalCoverId(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed.startsWith(INTERNAL_COVER_PREFIX)) return null;
  const rest = trimmed.slice(INTERNAL_COVER_PREFIX.length);
  const idPart = rest.split(/[?#]/)[0]?.trim() || '';
  if (!idPart || idPart.includes('/')) return null;
  return decodeURIComponent(idPart);
}

export async function saveBinaryCoverToDb(params: {
  coverId?: string;
  bookId?: string | null;
  mimeType: string;
  buffer: Buffer;
  sourceUrl?: string | null;
  userId: string;
  familyId: string | null;
  isFamilyShared?: number;
}): Promise<string> {
  const now = new Date().toISOString();
  const normalizedMime = params.mimeType === 'image/jpg' ? 'image/jpeg' : params.mimeType;
  const coverId =
    params.coverId ||
    (params.bookId ? `bc-${params.bookId}` : `bc-upl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const base64Data = params.buffer.toString('base64');
  const byteSize = params.buffer.byteLength;
  const sharedFlag = params.isFamilyShared === 0 ? 0 : 1;

  const existing = (
    await db
      .select({
        id: bookCovers.id,
        user_id: bookCovers.user_id,
        family_id: bookCovers.family_id,
        is_family_shared: bookCovers.is_family_shared
      })
      .from(bookCovers)
      .where(eq(bookCovers.id, coverId))
      .limit(1)
  )[0];

  if (existing) {
    const isSameOwner = existing.user_id === params.userId;
    const isSameSharedFamily = Boolean(
      params.familyId &&
      existing.family_id === params.familyId &&
      existing.is_family_shared === 1
    );
    if (!isSameOwner && !isSameSharedFamily) {
      throw new Error('FORBIDDEN_COVER_OWNER: Bu kapak kaydını güncelleme yetkiniz yok.');
    }

    await db
      .update(bookCovers)
      .set({
        book_id: params.bookId ?? undefined,
        mime_type: normalizedMime,
        image_base64: base64Data,
        byte_size: byteSize,
        source_url: params.sourceUrl ?? null,
        is_family_shared: sharedFlag,
        family_id: params.familyId,
        updated_at: now
      })
      .where(eq(bookCovers.id, coverId));
  } else {
    await db.insert(bookCovers).values({
      id: coverId,
      book_id: params.bookId ?? null,
      mime_type: normalizedMime,
      image_base64: base64Data,
      byte_size: byteSize,
      source_url: params.sourceUrl ?? null,
      is_family_shared: sharedFlag,
      user_id: params.userId,
      family_id: params.familyId,
      created_at: now,
      updated_at: now
    });
  }

  const versionTag = Date.now().toString(36);
  return `${INTERNAL_COVER_PREFIX}${encodeURIComponent(coverId)}?v=${versionTag}`;
}

export async function persistBookCoverToDb(params: {
  rawCoverUrl: string | null | undefined;
  bookId?: string | null;
  userId: string;
  familyId: string | null;
  isFamilyShared?: number;
}): Promise<string | null> {
  const trimmed = typeof params.rawCoverUrl === 'string' ? params.rawCoverUrl.trim() : '';
  if (!trimmed) {
    if (params.bookId) {
      await db
        .delete(bookCovers)
        .where(and(eq(bookCovers.book_id, params.bookId), eq(bookCovers.user_id, params.userId)));
    }
    return null;
  }

  // 1. Zaten kendi veritabanımızda kayıtlı bir iç kapak URL'si ise yalnızca book_id bağını güncelle
  const internalId = extractInternalCoverId(trimmed);
  if (internalId) {
    if (params.bookId) {
      const now = new Date().toISOString();
      await db
        .update(bookCovers)
        .set({
          book_id: params.bookId,
          is_family_shared: params.isFamilyShared === 0 ? 0 : 1,
          family_id: params.familyId,
          updated_at: now
        })
        .where(and(eq(bookCovers.id, internalId), eq(bookCovers.user_id, params.userId)));
    }
    return trimmed;
  }

  // 2. Data URI (data:image/...;base64,...) ise çöz ve veritabanına kaydet
  const dataMatch = trimmed.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif|avif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (dataMatch) {
    const mimeType = dataMatch[1].toLowerCase();
    const cleanB64 = dataMatch[2].replace(/\s+/g, '');
    const buffer = Buffer.from(cleanB64, 'base64');
    if (buffer.byteLength < 64 || buffer.byteLength > MAX_COVER_BYTES) {
      return null;
    }
    return saveBinaryCoverToDb({
      bookId: params.bookId,
      mimeType,
      buffer,
      sourceUrl: null,
      userId: params.userId,
      familyId: params.familyId,
      isFamilyShared: params.isFamilyShared
    });
  }

  // 3. Dış HTTPS/HTTP bağlantısı ise SSRF korumalı (DNS + manuel yönlendirme) şekilde indirip veritabanına içselleştir
  if ((trimmed.startsWith('https://') || trimmed.startsWith('http://')) && isPublicHttpUrl(trimmed)) {
    try {
      const fetched = await safePublicFetch(trimmed, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
        },
        timeoutMs: 8000,
        maxRedirects: 5
      });

      const res = fetched?.response;
      if (res && res.ok) {
        const rawCt = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        const isAllowedImage = ALLOWED_IMAGE_PREFIXES.some((p) => rawCt === p);
        if (isAllowedImage) {
          const arrBuf = await res.arrayBuffer();
          const buf = Buffer.from(arrBuf);
          const isWitCdnPlaceholder =
            buf.byteLength === 5429 ||
            buf.byteLength === 17210 ||
            buf.includes(Buffer.from('WITCDN')) ||
            buf.includes(Buffer.from('HOTLINK'));
          if (buf.byteLength >= 500 && buf.byteLength <= MAX_COVER_BYTES && !isWitCdnPlaceholder) {
            return await saveBinaryCoverToDb({
              bookId: params.bookId,
              mimeType: rawCt,
              buffer: buf,
              sourceUrl: fetched.finalUrl || trimmed,
              userId: params.userId,
              familyId: params.familyId,
              isFamilyShared: params.isFamilyShared
            });
          }
        }
      }
    } catch {
      // İndirme geçici ağ hatasına düşerse kitap kaydını kırmamak için orijinal URL'yi koru
    }
    return trimmed;
  }

  return trimmed;
}
