import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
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
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
