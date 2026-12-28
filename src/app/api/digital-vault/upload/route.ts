import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import path from 'path';
import { getAuthUser } from '@/lib/auth';

const ALLOWED_VAULT_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp'
]);
const ALLOWED_VAULT_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp']);

export async function POST(req: Request) {
  try {
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json({ success: false, error: 'Hiçbir dosya seçilmedi.' }, { status: 400 });
    }

    // Vercel Serverless ve PostgreSQL için 4.5 MB güvenlik sınırı
    if (file.size > 4.5 * 1024 * 1024) {
      return NextResponse.json({
        success: false,
        error: 'Dosya boyutu çok yüksek. Lütfen 4.5 MB altı bir dosya yükleyin.'
      }, { status: 400 });
    }

    // Dosya uzantısını ve MIME tipini sıkı beyaz liste ile doğrula (Stored XSS koruması)
    const ext = path.extname(file.name || '').toLowerCase();
    const rawMime = (file.type || '').split(';')[0].trim().toLowerCase();
    const normalizedInputMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;

    if (ext && !ALLOWED_VAULT_EXTENSIONS.has(ext)) {
      return NextResponse.json({
        success: false,
        error: 'Geçersiz dosya uzantısı. Yalnızca PDF, JPG, PNG veya WEBP yükleyebilirsiniz.'
      }, { status: 400 });
    }

    if (normalizedInputMime && !ALLOWED_VAULT_MIME_TYPES.has(normalizedInputMime)) {
      return NextResponse.json({
        success: false,
        error: 'Geçersiz dosya türü. Yalnızca PDF, JPG, PNG veya WEBP yükleyebilirsiniz.'
      }, { status: 400 });
    }

    const mimeType = normalizedInputMime || (
      ext === '.pdf' ? 'application/pdf' :
      ext === '.png' ? 'image/png' :
      ext === '.webp' ? 'image/webp' :
      (ext === '.jpg' || ext === '.jpeg') ? 'image/jpeg' :
      ''
    );

    if (!ALLOWED_VAULT_MIME_TYPES.has(mimeType)) {
      return NextResponse.json({
        success: false,
        error: 'Desteklenmeyen dosya türü. Yalnızca PDF, JPG, PNG veya WEBP yükleyebilirsiniz.'
      }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Kalıcı Depolama: Vercel geçici diski yerine Base64 Data URI olarak PostgreSQL'e saklanır
    // Böylece sunucu cold start veya konteyner sıfırlanmalarında veri kaybı %100 önlenir
    const secureUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;

    return NextResponse.json({
      success: true,
      url: secureUrl,
      fileName: file.name,
      message: '📁 Belge kalıcı dijital kasaya başarıyla yüklendi!'
    });
  } catch (error: unknown) {
    console.error('Upload Vault Document Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
