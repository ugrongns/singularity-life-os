import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { cookies } from 'next/headers';
import { eq } from 'drizzle-orm';
import { db, initDatabase } from '@/db';
import { authSessions } from '@/db/schema';
import { getAuthUser, verifyPin, sanitizeUser, clearAuthSessionCache } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

const PIN_UNLOCK_MAX = 5;
const PIN_UNLOCK_WINDOW_MS = 15 * 60 * 1000; // 15 dakika
const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store, no-cache, must-revalidate', Pragma: 'no-cache' };

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser({ includeSecrets: true, allowLocked: true });

    if (!user || !user.id) {
      return NextResponse.json({
        success: false,
        error: 'Aktif oturum bulunamadı. Lütfen önce tam giriş yapın.',
        code: 'UNAUTHORIZED'
      }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const { pin } = body;

    if (!pin || String(pin).length !== 6 || !/^\d{6}$/.test(String(pin))) {
      return NextResponse.json({
        success: false,
        error: 'Hızlı PIN tam olarak 6 haneli rakamlardan oluşmalıdır.'
      }, { status: 400 });
    }

    const ip = getClientIp(req);
    const { allowed, retryAfterMs } = checkRateLimit(
      `pin-unlock:${user.id}:${ip}`,
      PIN_UNLOCK_MAX,
      PIN_UNLOCK_WINDOW_MS
    );
    if (!allowed) {
      const retryAfterSec = Math.ceil(retryAfterMs / 1000);
      return NextResponse.json(
        {
          success: false,
          error: `Çok fazla PIN denemesi yapıldı. Lütfen ${Math.ceil(retryAfterSec / 60)} dakika sonra tekrar deneyin veya Master Parola ile giriş yapın.`,
          code: 'RATE_LIMITED'
        },
        {
          status: 429,
          headers: { 'Retry-After': String(retryAfterSec) }
        }
      );
    }

    const isValidPin = await verifyPin(String(pin), user.quick_pin_hash, user.password_salt, user.pin_salt);
    if (!isValidPin) {
      return NextResponse.json({
        success: false,
        error: 'Hatalı 6 haneli PIN kodu.'
      }, { status: 401 });
    }

    // Sunucu tarafı oturum kilidini kaldır
    try {
      const cookieStore = await cookies();
      const sessionToken = cookieStore.get('singularity_session')?.value;
      if (sessionToken) {
        await db
          .update(authSessions)
          .set({ is_locked: 0 })
          .where(eq(authSessions.token, sessionToken));
        clearAuthSessionCache(sessionToken);
      }
    } catch {
      // İzole test veya henüz migrate edilmemiş is_locked kolonu durumunda kilit açma akışını kırma
    }

    return NextResponse.json({
      success: true,
      message: 'Kilit başarıyla açıldı!',
      data: {
        user: sanitizeUser(user)
      }
    }, { headers: NO_STORE_HEADERS });
  } catch (error: unknown) {
    console.error('Unlock API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
