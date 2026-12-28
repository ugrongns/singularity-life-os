import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import path from 'path';
import { db, initDatabase } from '@/db';
import { books } from '@/db/schema';
import { and, eq, or } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import { saveBinaryCoverToDb } from '@/lib/book-cover-store';

const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_FILE_SIZE = 4.5 * 1024 * 1024; // 4.5 MB (Vercel serverless & DB güvenliği)

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const rawBookId = formData.get('book_id');
    const bookId = typeof rawBookId === 'string' && rawBookId.trim() ? rawBookId.trim() : null;

    if (!file) {
      return NextResponse.json({ success: false, error: 'Hiçbir dosya seçilmedi.' }, { status: 400 });
    }

    // 1. Boyut Sınırı Kontrolü
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({
        success: false,
        error: 'Dosya boyutu çok yüksek. Lütfen 4.5 MB altı bir görsel yükleyin.'
      }, { status: 400 });
    }

    // 2. Uzantı ve MIME Tipi Kontrolü
    const ext = path.extname(file.name).toLowerCase();
    const mimeType = (file.type || '').toLowerCase();

    if (!ALLOWED_EXTENSIONS.includes(ext) || (mimeType && !ALLOWED_MIME_TYPES.includes(mimeType))) {
      return NextResponse.json({
        success: false,
        error: 'Geçersiz dosya türü. Sadece JPG, PNG veya WEBP görseli yükleyebilirsiniz.'
      }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const effectiveMime = mimeType || (ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg');
    const familyId = user.family_id || `fam-${user.id}`;

    // 3. OWASP BOLA: book_id gönderildiyse kitabın bu kullanıcıya veya ailesine ait olduğunu doğrula
    const rawShared = formData.get('is_family_shared');
    let coverIsFamilyShared = rawShared === '0' || rawShared === 'false' ? 0 : 1;

    if (bookId) {
      const ownedBook = (
        await db
          .select({ id: books.id, is_family_shared: books.is_family_shared })
          .from(books)
          .where(
            and(
              eq(books.id, bookId),
              or(
                eq(books.user_id, user.id),
                and(eq(books.family_id, familyId), eq(books.is_family_shared, 1))
              )
            )
          )
          .limit(1)
      )[0];

      if (!ownedBook) {
        return NextResponse.json(
          { success: false, error: 'Kitap bulunamadı veya bu kitabın kapağını güncelleme yetkiniz yok.' },
          { status: 403 }
        );
      }
      coverIsFamilyShared = ownedBook.is_family_shared === 0 ? 0 : 1;
    }

    // Kapak görselini doğrudan book_covers tablosuna kaydet ve kendi iç sunum adresini döndür
    const internalUrl = await saveBinaryCoverToDb({
      bookId,
      mimeType: effectiveMime,
      buffer,
      sourceUrl: null,
      userId: user.id,
      familyId,
      isFamilyShared: coverIsFamilyShared
    });

    return NextResponse.json({
      success: true,
      url: internalUrl,
      message: '📷 Kapak fotoğrafı veritabanınıza kaydedildi!'
    });
  } catch (error: unknown) {
    console.error('Upload Cover Error:', error);
    const msg = getErrorMessage(error, 'Kapak yüklenirken hata oluştu.');
    if (msg.startsWith('FORBIDDEN_COVER_OWNER:')) {
      return NextResponse.json({ success: false, error: msg.replace('FORBIDDEN_COVER_OWNER:', '').trim() }, { status: 403 });
    }
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
