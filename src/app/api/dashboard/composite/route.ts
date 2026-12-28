import { NextRequest, NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { eq } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import { db, initDatabase } from '@/db';
import { appSettings } from '@/db/schema';
import {
  DEFAULT_DASHBOARD_LAYOUT,
  getDashboardLayoutSettingKey,
  normalizeDashboardLayout,
  resolveRequiredModules
} from '@/lib/dashboard-widgets';
import { GET as getBudget } from '@/app/api/budget/route';
import { GET as getVehicles } from '@/app/api/vehicles/route';
import { GET as getLibrary } from '@/app/api/library/route';
import { GET as getFasting } from '@/app/api/health/fasting/route';
import { GET as getWellness } from '@/app/api/wellness/route';
import { GET as getShopping } from '@/app/api/shopping-list/route';
import { GET as getHome } from '@/app/api/home-operations/route';
import { GET as getNotifications } from '@/app/api/notifications/route';
import { GET as getTasks } from '@/app/api/tasks/route';
import { GET as getTimeBlocks } from '@/app/api/time-blocks/route';
import { GET as getHabits } from '@/app/api/habits/route';
import { GET as getNutrition } from '@/app/api/health/nutrition/route';
import { GET as getWater } from '@/app/api/health/water/route';
import { GET as getNotes } from '@/app/api/notes/route';
import { GET as getAnalytics } from '@/app/api/analytics/route';
import { GET as getOkr } from '@/app/api/okr/route';
import { fetchLiveExchangeRates } from '@/lib/market-data';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'private, no-store, no-cache, must-revalidate',
  Pragma: 'no-cache'
};

async function safeInvoke(promise: Promise<Response>): Promise<unknown> {
  try {
    const res = await promise;
    const json = await res.json();
    return json?.success ? json.data : null;
  } catch {
    return null;
  }
}

/**
 * Seçici (Selective) Composite Dashboard Aggregate Endpoint
 * Kullanıcının app_settings üzerindeki aktif Ana Sayfa widget düzenini okur ve
 * yalnızca açık olan kartların ihtiyaç duyduğu modül verilerini bellek içi paralel çeker.
 */
export async function GET(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({
        success: true,
        data: {
          session: { is_authenticated: false, is_initialized: true, user: null }
        }
      }, { status: 200, headers: NO_STORE_HEADERS });
    }

    // 1. Kullanıcıya özel Ana Sayfa yerleşimini oku (yoksa varsayılan dengeli düzen)
    const layoutKey = getDashboardLayoutSettingKey(user.id);
    let layout = DEFAULT_DASHBOARD_LAYOUT.map((w) => ({ ...w }));
    try {
      const settingRows = await db
        .select()
        .from(appSettings)
        .where(eq(appSettings.key, layoutKey))
        .limit(1);
      if (settingRows[0]?.value) {
        layout = normalizeDashboardLayout(JSON.parse(settingRows[0].value));
      }
    } catch {
      layout = DEFAULT_DASHBOARD_LAYOUT.map((w) => ({ ...w }));
    }

    const needed = resolveRequiredModules(layout);

    // 2. Yalnızca aktif widget'ların ihtiyaç duyduğu modülleri paralel çağır
    const [
      budget,
      vehicles,
      library,
      fasting,
      wellness,
      shopping,
      home,
      notifications,
      marketRates,
      tasks,
      timeBlocks,
      habits,
      nutrition,
      water,
      notes,
      analytics,
      okr
    ] = await Promise.all([
      needed.has('budget') ? safeInvoke(getBudget(req)) : Promise.resolve(null),
      needed.has('vehicles') ? safeInvoke(getVehicles(req)) : Promise.resolve(null),
      needed.has('library') ? safeInvoke(getLibrary()) : Promise.resolve(null),
      needed.has('fasting') ? safeInvoke(getFasting()) : Promise.resolve(null),
      needed.has('wellness') ? safeInvoke(getWellness()) : Promise.resolve(null),
      needed.has('shopping') ? safeInvoke(getShopping()) : Promise.resolve(null),
      needed.has('home') ? safeInvoke(getHome()) : Promise.resolve(null),
      safeInvoke(getNotifications()),
      needed.has('market_rates')
        ? fetchLiveExchangeRates().catch(() => null)
        : Promise.resolve(null),
      needed.has('tasks')
        ? safeInvoke(getTasks(new Request('http://localhost/api/tasks?view=today&include_bridge=false')))
        : Promise.resolve(null),
      needed.has('timeBlocks')
        ? safeInvoke(getTimeBlocks(new NextRequest('http://localhost/api/time-blocks')))
        : Promise.resolve(null),
      needed.has('habits')
        ? safeInvoke(getHabits(new Request('http://localhost/api/habits')))
        : Promise.resolve(null),
      needed.has('nutrition')
        ? safeInvoke(getNutrition(new Request('http://localhost/api/health/nutrition')))
        : Promise.resolve(null),
      needed.has('water') ? safeInvoke(getWater()) : Promise.resolve(null),
      needed.has('notes') ? safeInvoke(getNotes()) : Promise.resolve(null),
      needed.has('analytics') ? safeInvoke(getAnalytics()) : Promise.resolve(null),
      needed.has('okr')
        ? safeInvoke(getOkr(new NextRequest('http://localhost/api/okr')))
        : Promise.resolve(null)
    ]);

    return NextResponse.json({
      success: true,
      data: {
        session: {
          is_authenticated: true,
          is_initialized: true,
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
        },
        layout,
        budget,
        vehicles,
        library,
        fasting,
        wellness,
        shopping,
        home,
        tasks,
        timeBlocks,
        habits,
        nutrition,
        water,
        notes,
        analytics,
        okr,
        notifications: notifications || { notifications: [], critical: 0, warning: 0 },
        market_rates: marketRates || (budget as { marketRates?: unknown } | null)?.marketRates || null,
        timestamp: new Date().toISOString()
      }
    }, { headers: NO_STORE_HEADERS });
  } catch (error: unknown) {
    console.error('Composite Dashboard API Error:', error);
    return NextResponse.json({
      success: false,
      error: getErrorMessage(error, 'Dashboard verileri derlenirken hata oluştu.')
    }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
