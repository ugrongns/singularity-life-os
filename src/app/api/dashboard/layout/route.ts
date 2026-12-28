import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { eq } from 'drizzle-orm';
import { db, initDatabase } from '@/db';
import { appSettings } from '@/db/schema';
import { getAuthUser } from '@/lib/auth';
import {
  buildLayoutFromPreset,
  DASHBOARD_PRESETS,
  DashboardPreset,
  DEFAULT_DASHBOARD_LAYOUT,
  getDashboardLayoutSettingKey,
  normalizeDashboardLayout
} from '@/lib/dashboard-widgets';

export async function GET() {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const key = getDashboardLayoutSettingKey(user.id);
    const rows = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, key))
      .limit(1);

    let layout = DEFAULT_DASHBOARD_LAYOUT.map((w) => ({ ...w }));
    if (rows[0]?.value) {
      try {
        layout = normalizeDashboardLayout(JSON.parse(rows[0].value));
      } catch {
        layout = DEFAULT_DASHBOARD_LAYOUT.map((w) => ({ ...w }));
      }
    }

    return NextResponse.json({
      success: true,
      data: { layout }
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: getErrorMessage(error, 'Ana sayfa düzeni okunamadı.') },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const body = await req.json();
    let nextLayout;

    if (typeof body?.presetId === 'string') {
      const validPreset = DASHBOARD_PRESETS.find((p) => p.id === body.presetId);
      if (!validPreset) {
        return NextResponse.json({ success: false, error: 'Geçersiz şablon seçimi.' }, { status: 400 });
      }
      nextLayout = buildLayoutFromPreset(validPreset.id as DashboardPreset['id']);
    } else if (Array.isArray(body?.layout)) {
      nextLayout = normalizeDashboardLayout(body.layout);
    } else {
      return NextResponse.json({ success: false, error: 'Geçerli bir düzen listesi gönderilmelidir.' }, { status: 400 });
    }

    const key = getDashboardLayoutSettingKey(user.id);
    const serialized = JSON.stringify(nextLayout);
    const now = new Date().toISOString();

    await db
      .insert(appSettings)
      .values({ key, value: serialized, updated_at: now })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: serialized, updated_at: now }
      });

    return NextResponse.json({
      success: true,
      message: '🎛️ Ana sayfa kokpit düzeniniz kaydedildi.',
      data: { layout: nextLayout }
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: getErrorMessage(error, 'Ana sayfa düzeni kaydedilemedi.') },
      { status: 500 }
    );
  }
}
