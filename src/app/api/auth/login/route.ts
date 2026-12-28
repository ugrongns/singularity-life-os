import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { users, authSessions } from '@/db/schema';
import { verifyPassword, generateSessionToken, clearAuthSessionCache } from '@/lib/auth';
import { eq, or, lt, sql } from 'drizzle-orm';
import { cookies } from 'next/headers';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store, no-cache, must-revalidate', Pragma: 'no-cache' };
// Kullanıcı bulunamadığında yanıt süresini eşitlemek için sabit zamanlı dummy PBKDF2 doğrulama değerleri
const DUMMY_PBKDF2_HASH = '0'.repeat(64);
const DUMMY_PBKDF2_SALT = '1'.repeat(32);

export async function POST(req: Request) {
  try {
    await initDatabase();
    const body = await req.json();
    const { username, email, password } = body;

    let targetUser = null;

    // 1. TAM GİRİŞ: E-Posta / Kullanıcı Adı + Master Parola
    if (password && (email || username || body.identifier)) {
      const rawIdentifier = email || username || body.identifier || '';
      const identifier = rawIdentifier.toString().toLowerCase().trim();

      // Hem email, hem username hem de UUID/id ile ara
      targetUser = await db.select().from(users)
        .where(or(
          sql`lower(${users.email}) = ${identifier}`,
          sql`lower(${users.username}) = ${identifier}`,
          eq(users.id, rawIdentifier.toString().trim()),
          sql`lower(${users.id}) = ${identifier}`
        ))
        .limit(1).then((r) => r[0]);

      const isValidPass = targetUser
        ? await verifyPassword(password, targetUser.password_hash, targetUser.password_salt)
        : await verifyPassword(password, DUMMY_PBKDF2_HASH, DUMMY_PBKDF2_SALT).then(() => false);

      if (!targetUser || !isValidPass) {
        return NextResponse.json({
          success: false,
          error: 'E-posta, kullanıcı adı veya parola hatalı.'
        }, { status: 401, headers: NO_STORE_HEADERS });
      }
    }
    // Geçersiz giriş isteği
    else {
      return NextResponse.json({
        success: false,
        error: 'Lütfen E-posta adresinizi (veya Kullanıcı Adınızı) ve Master Parolanızı girin.'
      }, { status: 400, headers: NO_STORE_HEADERS });
    }

    // ── Eski Oturumları Temizle (Session Birikmesini & Eski Kilitli Oturumları Önle) ──
    const cookieStore = await cookies();
    const previousToken = typeof cookieStore.get === 'function' ? cookieStore.get('singularity_session')?.value : undefined;
    const nowISO = new Date().toISOString();
    if (previousToken) {
      await db.delete(authSessions).where(
        or(lt(authSessions.expires_at, nowISO), eq(authSessions.token, previousToken))
      );
      clearAuthSessionCache(previousToken);
    } else {
      await db.delete(authSessions).where(lt(authSessions.expires_at, nowISO));
    }

    // Başarılı Giriş: Oturum Oluştur
    const token = generateSessionToken();
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 30 * 86400000).toISOString(); // 30 gün

    await db.insert(authSessions).values({
      token,
      user_id: targetUser.id,
      expires_at: expiresAt,
      device_name: 'web-local',
      created_at: now
    });

    cookieStore.set('singularity_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax', // OAuth (Strava vb.) harici yönlendirmeleriyle uyumluluk için 'lax' standardı
      path: '/',
      maxAge: 30 * 86400
    });

    // Token'ı response body'de DÖNDÜRME — sadece cookie kullan
    return NextResponse.json({
      success: true,
      message: 'Giriş başarılı!',
      data: {
        user: {
          id: targetUser.id,
          username: targetUser.username,
          full_name: targetUser.full_name,
          email: targetUser.email,
          role: targetUser.role,
          avatar_emoji: targetUser.avatar_emoji,
          is_master_account: targetUser.is_master_account === 1
        }
      }
    }, { headers: NO_STORE_HEADERS });
  } catch (error: unknown) {
    console.error('Login API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
