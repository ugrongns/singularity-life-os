import { NextResponse } from 'next/server';
import { db, initDatabase } from '@/db';
import { users, authSessions } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';

export async function GET() {
  try {
    await initDatabase();
    const cookieStore = await cookies();
    const sessionToken = cookieStore.get('singularity_session')?.value;

    const firstUser = await db.select({ id: users.id }).from(users).limit(1);
    const isInitialized = firstUser.length > 0;

    if (!sessionToken) {
      return NextResponse.json({
        success: true,
        data: {
          is_initialized: isInitialized,
          is_authenticated: false,
          user: null,
          users_count: firstUser.length
        }
      });
    }

    const now = new Date().toISOString();
    const session = await db.select().from(authSessions)
      .where(eq(authSessions.token, sessionToken))
      .limit(1).then((r: any) => r[0]);

    if (!session || session.expires_at < now) {
      return NextResponse.json({
        success: true,
        data: {
          is_initialized: isInitialized,
          is_authenticated: false,
          user: null,
          users_count: firstUser.length
        }
      });
    }

    const user = (await db.select().from(users).where(eq(users.id, session.user_id)).limit(1))[0];
    if (!user) {
      return NextResponse.json({
        success: true,
        data: {
          is_initialized: isInitialized,
          is_authenticated: false,
          user: null
        }
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        is_initialized: true,
        is_authenticated: true,
        is_locked: session.is_locked === 1,
        user: {
          id: user.id,
          username: user.username,
          full_name: user.full_name,
          email: user.email,
          role: user.role,
          relationship_type: user.relationship_type || (user.role === 'admin' ? 'leader' : 'member'),
          family_id: user.family_id || `fam-${user.id}`,
          avatar_emoji: user.avatar_emoji,
          is_master_account: user.is_master_account === 1
        }
      }
    });
  } catch (error: any) {
    console.error('Auth Session Error:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
