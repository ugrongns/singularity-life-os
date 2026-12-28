import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { authSessions } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { clearAuthSessionCache } from '@/lib/auth';

export async function POST() {
  try {
    await initDatabase();
    const cookieStore = await cookies();
    const sessionToken = cookieStore.get('singularity_session')?.value;

    if (sessionToken) {
      await db.delete(authSessions).where(eq(authSessions.token, sessionToken));
      clearAuthSessionCache(sessionToken);
    }

    cookieStore.delete('singularity_session');

    return NextResponse.json({
      success: true,
      message: 'Oturum kapatıldı, kilit ekranına yönlendiriliyorsunuz.'
    });
  } catch (error: unknown) {
    console.error('Logout API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
