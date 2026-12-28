import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { users, authSessions } from '@/db/schema';
import { eq, and, ne } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { hashPassword, hashPin, verifyPassword, verifyPin, getAuthUser } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

const PIN_CHANGE_MAX = 5;
const PIN_CHANGE_WINDOW_MS = 15 * 60 * 1000; // 15 dakika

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
      const { current_password, new_password } = body;

      if (!current_password || !new_password) {
        return NextResponse.json({ success: false, error: 'Mevcut ve yeni parola zorunludur.' }, { status: 400 });
      }

      if (new_password.length < 8) {
        return NextResponse.json({ success: false, error: 'Yeni parola en az 8 karakter olmalıdır.' }, { status: 400 });
      }

      const isCurrentValid = await verifyPassword(current_password, user.password_hash, user.password_salt);
      if (!isCurrentValid) {
        return NextResponse.json({ success: false, error: 'Mevcut master parola hatalı.' }, { status: 400 });
      }

      // PIN ile aynı olamaz kontrolü
      if (user.quick_pin_hash && (await verifyPin(new_password, user.quick_pin_hash, user.password_salt, user.pin_salt))) {
        return NextResponse.json({
          success: false,
          error: 'Yeni Master Parola, mevcut 6 haneli PIN kodunuzla aynı olamaz! Güvenliğiniz için farklı bir parola belirleyin.'
        }, { status: 400 });
      }

      // Mevcut salt ile yeni parola hash'i üret (asenkron)
      const newHashRes = await hashPassword(new_password, user.password_salt);

      await db.update(users)
        .set({
          password_hash: newHashRes.hash,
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

      return NextResponse.json({
        success: true,
        message: 'Master parola başarıyla güncellendi ve diğer aktif cihazlardaki oturumlar kapatıldı!'
      });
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

      return NextResponse.json({
        success: true,
        message: '6 Haneli Hızlı PIN başarıyla güncellendi!'
      });
    }

    // 3. PROFİL BİLGİLERİ GÜNCELLEME (İsim, E-posta, Avatar)
    if (action === 'update_profile') {
      const { full_name, email, avatar_emoji } = body;

      if (!full_name || !full_name.trim()) {
        return NextResponse.json({ success: false, error: 'Ad Soyad alanı boş bırakılamaz.' }, { status: 400 });
      }

      // E-posta benzersizlik kontrolü
      if (email && email.trim()) {
        const existingEmailUser = (await db.select().from(users).where(eq(users.email, email.toLowerCase().trim())).limit(1))[0];
        if (existingEmailUser && existingEmailUser.id !== user.id) {
          return NextResponse.json({
            success: false,
            error: 'Bu e-posta adresi başka bir kullanıcı tarafından kullanılmaktadır.'
          }, { status: 400 });
        }
      }

      await db.update(users)
        .set({
          full_name: full_name.trim(),
          email: email ? email.toLowerCase().trim() : user.email,
          avatar_emoji: avatarEmojiValid(avatar_emoji) ? avatar_emoji : user.avatar_emoji,
          updated_at: now
        })
        .where(eq(users.id, user.id));

      return NextResponse.json({
        success: true,
        message: 'Profil bilgileri başarıyla güncellendi!'
      });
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
