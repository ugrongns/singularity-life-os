import { NextResponse } from 'next/server';
import { initDatabase } from '@/db';
import { getAuthUser } from '@/lib/auth';
import { computeUserNotifications } from '@/lib/notifications-engine';

export async function GET() {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const summary = await computeUserNotifications({
      userId: user.id,
      familyId: user.family_id || `fam-${user.id}`
    });

    return NextResponse.json({
      success: true,
      data: summary
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
