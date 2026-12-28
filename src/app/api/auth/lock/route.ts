import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { cookies } from 'next/headers';
import { eq } from 'drizzle-orm';
import { db, initDatabase } from '@/db';
import { authSessions } from '@/db/schema';
import { getAuthUser, clearAuthSessionCache } from '@/lib/auth';

export async function POST() {
  try {
    await initDatabase();
    const user = await getAuthUser({ allowLocked: true });
    if (!user || !user.id) {
      return NextResponse.json(
        { success: false, error: 'Aktif oturum bulunamadı.', code: 'UNAUTHORIZED' },
        { status: 401 }
      );
    }

    const cookieStore = await cookies();
    const sessionToken = cookieStore.get('singularity_session')?.value;
    if (!sessionToken) {
      return NextResponse.json(
        { success: false, error: 'Oturum çerezi bulunamadı.', code: 'UNAUTHORIZED' },
        { status: 401 }
      );
    }

    await db
      .update(authSessions)
      .set({ is_locked: 1 })
      .where(eq(authSessions.token, sessionToken));

    clearAuthSessionCache(sessionToken);

    return NextResponse.json({
      success: true,
      message: 'Oturum sunucu tarafında kilitlendi.'
    });
  } catch (error: unknown) {
    console.error('Lock API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
