import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import fs from 'fs';
import path from 'path';
import { getAuthUser } from '@/lib/auth';

const ALLOWED_VAULT_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp'
]);

const VAULT_FILE_SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; sandbox"
};

export async function GET(req: Request) {
  try {
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const rawFilename = searchParams.get('filename');

    if (!id && !rawFilename) {
      return NextResponse.json({ success: false, error: 'Belge ID veya dosya adı belirtilmedi.' }, { status: 400 });
    }

    const familyId = user.family_id || `fam-${user.id}`;
    const { db } = await import('@/db');
    const { digitalVaultItems } = await import('@/db/schema');
    const { eq, like } = await import('drizzle-orm');

    let vaultRecord: typeof digitalVaultItems.$inferSelect | null = null;

    if (id) {
      const records = await db.select().from(digitalVaultItems).where(eq(digitalVaultItems.id, id)).limit(1);
      vaultRecord = records[0] || null;
    } else if (rawFilename) {
      const sanitizedFilename = path.basename(rawFilename);
      if (!sanitizedFilename || sanitizedFilename.includes('..')) {
        return NextResponse.json({ success: false, error: 'Geçersiz dosya adı.' }, { status: 400 });
      }

      const records = await db.select().from(digitalVaultItems).where(
        like(digitalVaultItems.document_image_url, `%${sanitizedFilename}%`)
      ).limit(1);
      vaultRecord = records[0] || null;
    }

    // 1. Kayıt yoksa doğrudan 404 dön — yetkisiz disk okumasını engelle
    if (!vaultRecord) {
      return NextResponse.json({ success: false, error: 'Belge bulunamadı.' }, { status: 404 });
    }

    // 2. OWASP BOLA / Gizlilik Doğrulaması (Özel belgeleri yalnızca sahibi görüntüleyebilir)
    const isSameFamily = vaultRecord.family_id === familyId || vaultRecord.user_id === user.id;
    if (!isSameFamily) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim: Bu belge ailenize ait değil.' }, { status: 403 });
    }
    const canView = vaultRecord.user_id === user.id || vaultRecord.is_family_shared === 1;
    if (!canView) {
      return NextResponse.json({ success: false, error: 'Bu özel kasadaki belgeyi görüntüleme yetkiniz yok.' }, { status: 403 });
    }

    // 3. Kalıcı Depolama (Base64 Data URI) Doğrudan Servis
    const docUrl = vaultRecord.document_image_url;
    if (docUrl && docUrl.startsWith('data:')) {
      const match = docUrl.match(/^data:([^;]+);base64,(.+)$/i);
      if (match) {
        const mimeType = match[1].trim().toLowerCase();
        if (!ALLOWED_VAULT_MIME_TYPES.has(mimeType)) {
          return NextResponse.json({
            success: false,
            error: 'Desteklenmeyen veya güvensiz belge türü.'
          }, { status: 400 });
        }
        const fileBuffer = Buffer.from(match[2], 'base64');
        const ext = mimeType === 'application/pdf' ? '.pdf' :
                    mimeType === 'image/png' ? '.png' :
                    mimeType === 'image/webp' ? '.webp' : '.jpg';
        const safeTitle = (vaultRecord.title || 'belge')
          .replace(/[^a-zA-Z0-9_\u00C0-\u017F-]/g, '_')
          .slice(0, 50);

        return new Response(fileBuffer, {
          headers: {
            'Content-Type': mimeType,
            'Content-Disposition': `inline; filename="${safeTitle}${ext}"`,
            'Cache-Control': 'private, max-age=86400',
            ...VAULT_FILE_SECURITY_HEADERS
          }
        });
      }
      return NextResponse.json({ success: false, error: 'Geçersiz belge formatı.' }, { status: 400 });
    }

    // 4. Geriye dönük uyumluluk: Sadece yetkili vaultRecord'a bağlı yerel disk dosyasını servis et
    if (id && rawFilename && docUrl && !docUrl.includes(path.basename(rawFilename))) {
      return NextResponse.json({ success: false, error: 'Belirtilen dosya adı bu belge kaydı ile eşleşmiyor.' }, { status: 403 });
    }

    const fileSource = docUrl || rawFilename;
    if (fileSource && !fileSource.startsWith('data:')) {
      const sanitizedFilename = path.basename(docUrl || rawFilename || '');
      if (sanitizedFilename && !sanitizedFilename.includes('..')) {
        let filePath = path.join(process.cwd(), 'private_storage', 'vault', sanitizedFilename);
        if (!fs.existsSync(filePath)) {
          filePath = path.join(process.cwd(), 'public', 'uploads', 'vault', sanitizedFilename);
        }

        if (fs.existsSync(filePath)) {
          const fileBuffer = fs.readFileSync(filePath);
          const ext = path.extname(sanitizedFilename).toLowerCase();

          let contentType = 'application/octet-stream';
          if (ext === '.pdf') contentType = 'application/pdf';
          else if (ext === '.jpg' || ext === '.jpeg') contentType = 'image/jpeg';
          else if (ext === '.png') contentType = 'image/png';
          else if (ext === '.webp') contentType = 'image/webp';

          return new Response(fileBuffer, {
            headers: {
              'Content-Type': contentType,
              'Content-Disposition': `inline; filename="${sanitizedFilename}"`,
              'Cache-Control': 'private, max-age=3600',
              ...VAULT_FILE_SECURITY_HEADERS
            }
          });
        }
      }
    }

    return NextResponse.json({ success: false, error: 'Belge dosyası bulunamadı.' }, { status: 404 });
  } catch (error: unknown) {
    console.error('Serve Vault File Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
