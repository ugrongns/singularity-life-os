import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { users, authSessions } from '@/db/schema';
import { eq, and, ne, sql } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { hashPassword, hashPin, verifyPassword, verifyPin, getAuthUser, clearAuthSessionCache } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

const PIN_CHANGE_MAX = 5;
const PIN_CHANGE_WINDOW_MS = 15 * 60 * 1000; // 15 dakika
const PASSWORD_CHANGE_MAX = 5;
const PASSWORD_CHANGE_WINDOW_MS = 15 * 60 * 1000; // 15 dakika
const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store, no-cache, must-revalidate', Pragma: 'no-cache' };

export async function POST(req: Request) {
  try {
    await initDatabase();
    const cookieStore = await cookies();
    const sessionToken = cookieStore.get('singularity_session')?.value;
    const user = await getAuthUser({ includeSecrets: true });

    if (!user || !user.id || !sessionToken) {
      return NextResponse.json({
        success: false,
        error: 'Oturum bulunamadı veya süresi doldu. Lütfen tekrar giriş yapın.',
        code: 'UNAUTHORIZED'
      }, { status: 401 });
    }

    const body = await req.json();
    const { action } = body;
    const now = new Date().toISOString();

    // 1. MASTER PAROLA DEĞİŞTİRME
    if (action === 'change_password') {
      const ip = getClientIp(req);
      const { allowed, retryAfterMs } = checkRateLimit(
        `password-change:${user.id}:${ip}`,
        PASSWORD_CHANGE_MAX,
        PASSWORD_CHANGE_WINDOW_MS
      );
      if (!allowed) {
        const retryAfterSec = Math.ceil(retryAfterMs / 1000);
        return NextResponse.json(
          {
            success: false,
            error: `Çok fazla parola değiştirme denemesi yapıldı. Lütfen ${Math.ceil(retryAfterSec / 60)} dakika sonra tekrar deneyin.`,
            code: 'RATE_LIMITED'
          },
          {
            status: 429,
            headers: { ...NO_STORE_HEADERS, 'Retry-After': String(retryAfterSec) }
          }
        );
      }

      const { current_password, new_password } = body;

      if (!current_password || !new_password) {
        return NextResponse.json({ success: false, error: 'Mevcut ve yeni parola zorunludur.' }, { status: 400, headers: NO_STORE_HEADERS });
      }

      if (new_password.length < 8) {
        return NextResponse.json({ success: false, error: 'Yeni parola en az 8 karakter olmalıdır.' }, { status: 400, headers: NO_STORE_HEADERS });
      }

      const isCurrentValid = await verifyPassword(current_password, user.password_hash, user.password_salt);
      if (!isCurrentValid) {
        return NextResponse.json({ success: false, error: 'Mevcut master parola hatalı.' }, { status: 400, headers: NO_STORE_HEADERS });
      }

      // PIN ile aynı olamaz kontrolü
      if (user.quick_pin_hash && (await verifyPin(new_password, user.quick_pin_hash, user.password_salt, user.pin_salt))) {
        return NextResponse.json({
          success: false,
          error: 'Yeni Master Parola, mevcut 6 haneli PIN kodunuzla aynı olamaz! Güvenliğiniz için farklı bir parola belirleyin.'
        }, { status: 400, headers: NO_STORE_HEADERS });
      }

      // Bağımsız pin_salt mevcutsa kriptografik yeni parola salt'ı üret; legacy hesaplarda PIN uyumluluğu için eski salt'ı koru
      const newHashRes = user.pin_salt
        ? await hashPassword(new_password)
        : await hashPassword(new_password, user.password_salt);

      await db.update(users)
        .set({
          password_hash: newHashRes.hash,
          password_salt: newHashRes.salt,
          updated_at: now
        })
        .where(eq(users.id, user.id));

      // Mevcut oturum haricindeki tüm diğer oturumları iptal et (OWASP Session Revocation)
      await db.delete(authSessions).where(
        and(
          eq(authSessions.user_id, user.id),
          ne(authSessions.token, sessionToken)
        )
      );

      // İptal edilen diğer cihaz oturumlarının ve mevcut oturumun önbelleğini derhal temizle
      clearAuthSessionCache();

      return NextResponse.json({
        success: true,
        message: 'Master parola başarıyla güncellendi ve diğer aktif cihazlardaki oturumlar kapatıldı!'
      }, { headers: NO_STORE_HEADERS });
    }

    // 2. 6 HANELİ HIZLI PIN DEĞİŞTİRME
    if (action === 'change_pin') {
      const ip = getClientIp(req);
      const { allowed, retryAfterMs } = checkRateLimit(
        `pin-change:${user.id}:${ip}`,
        PIN_CHANGE_MAX,
        PIN_CHANGE_WINDOW_MS
      );
      if (!allowed) {
        const retryAfterSec = Math.ceil(retryAfterMs / 1000);
        return NextResponse.json(
          {
            success: false,
            error: `Çok fazla PIN değiştirme denemesi yapıldı. Lütfen ${Math.ceil(retryAfterSec / 60)} dakika sonra tekrar deneyin.`,
            code: 'RATE_LIMITED'
          },
          {
            status: 429,
            headers: { 'Retry-After': String(retryAfterSec) }
          }
        );
      }

      const { current_pin, new_pin, master_password } = body;

      if (!new_pin || new_pin.length !== 6 || !/^\d{6}$/.test(new_pin)) {
        return NextResponse.json({ success: false, error: 'Yeni PIN tam olarak 6 haneli rakamlardan oluşmalıdır.' }, { status: 400 });
      }

      // Master Parola ile aynı olamaz kontrolü
      if (await verifyPassword(new_pin, user.password_hash, user.password_salt)) {
        return NextResponse.json({
          success: false,
          error: 'Yeni 6 Haneli PIN, Master Parolanızla aynı olamaz! Güvenliğiniz için farklı bir PIN belirleyin.'
        }, { status: 400 });
      }

      // Doğrulama: Ya mevcut PIN doğru olmalı ya da master parola doğru olmalı
      let isAuthorized = false;
      if (current_pin && user.quick_pin_hash) {
        isAuthorized = await verifyPin(current_pin, user.quick_pin_hash, user.password_salt, user.pin_salt);
      }
      if (!isAuthorized && master_password) {
        isAuthorized = await verifyPassword(master_password, user.password_hash, user.password_salt);
      }

      if (!isAuthorized) {
        return NextResponse.json({ success: false, error: 'Mevcut PIN veya Master Parola doğrulanamadı.' }, { status: 400 });
      }

      const { hash: newPinHash, pinSalt: newPinSalt } = await hashPin(new_pin);

      await db.update(users)
        .set({
          quick_pin_hash: newPinHash,
          pin_salt: newPinSalt,
          updated_at: now
        })
        .where(eq(users.id, user.id));

      clearAuthSessionCache(sessionToken);

      return NextResponse.json({
        success: true,
        message: '6 Haneli Hızlı PIN başarıyla güncellendi!'
      }, { headers: NO_STORE_HEADERS });
    }

    // 3. PROFİL BİLGİLERİ GÜNCELLEME (İsim, E-posta, Avatar)
    if (action === 'update_profile') {
      const { full_name, email, avatar_emoji } = body;

      if (!full_name || !full_name.trim()) {
        return NextResponse.json({ success: false, error: 'Ad Soyad alanı boş bırakılamaz.' }, { status: 400, headers: NO_STORE_HEADERS });
      }

      // E-posta benzersizlik kontrolü (büyük/küçük harf duyarsız)
      const normalizedEmail = email && email.trim() ? email.toLowerCase().trim() : null;
      if (normalizedEmail) {
        const existingEmailUser = (await db.select().from(users).where(sql`lower(${users.email}) = ${normalizedEmail}`).limit(1))[0];
        if (existingEmailUser && existingEmailUser.id !== user.id) {
          return NextResponse.json({
            success: false,
            error: 'Bu e-posta adresi başka bir kullanıcı tarafından kullanılmaktadır.'
          }, { status: 400, headers: NO_STORE_HEADERS });
        }
      }

      await db.update(users)
        .set({
          full_name: full_name.trim(),
          email: normalizedEmail ?? user.email,
          avatar_emoji: avatarEmojiValid(avatar_emoji) ? avatar_emoji : user.avatar_emoji,
          updated_at: now
        })
        .where(eq(users.id, user.id));

      clearAuthSessionCache(sessionToken);

      return NextResponse.json({
        success: true,
        message: 'Profil bilgileri başarıyla güncellendi!'
      }, { headers: NO_STORE_HEADERS });
    }

    return NextResponse.json({ success: false, error: 'Geçersiz işlem.' }, { status: 400 });
  } catch (error: unknown) {
    console.error('Update Security API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

function avatarEmojiValid(emoji?: string): boolean {
  return typeof emoji === 'string' && emoji.length > 0;
}
