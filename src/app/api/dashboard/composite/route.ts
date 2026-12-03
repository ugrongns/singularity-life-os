import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { initDatabase } from '@/db';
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
import { fetchLiveExchangeRates } from '@/lib/market-data';

/**
 * Composite Dashboard Aggregate Endpoint
 * Tek bir HTTP isteği ile ana sayfanın 9 modül verisini ve piyasa kurlarını bellek içi
 * (in-process) paralel toplayıp döner. Döngüsel HTTP/fetch çağrılarını ve ağ gecikmesini sıfırlar.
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
      }, { status: 200 });
    }

    // Tüm dashboard modül işleyicilerini bellek içi (in-process) paralel çalıştır
    const [
      budgetRes,
      vehicleRes,
      libraryRes,
      fastingRes,
      wellnessRes,
      shoppingRes,
      homeRes,
      notifRes,
      ratesRes,
      tasksRes,
      timeBlocksRes,
      habitsRes
    ] = await Promise.allSettled([
      getBudget(req).then(r => r.json()),
      getVehicles(req).then(r => r.json()),
      getLibrary().then(r => r.json()),
      getFasting().then(r => r.json()),
      getWellness().then(r => r.json()),
      getShopping().then(r => r.json()),
      getHome().then(r => r.json()),
      getNotifications().then(r => r.json()),
      fetchLiveExchangeRates(),
      getTasks(new Request('http://localhost/api/tasks?view=today&include_bridge=false')).then(r => r.json()),
      getTimeBlocks(new NextRequest('http://localhost/api/time-blocks')).then(r => r.json()),
      getHabits(new Request('http://localhost/api/habits')).then(r => r.json())
    ]);

    const getVal = (res: PromiseSettledResult<any>) => (res.status === 'fulfilled' && res.value?.success) ? res.value.data : null;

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
        budget: getVal(budgetRes),
        vehicles: getVal(vehicleRes),
        library: getVal(libraryRes),
        fasting: getVal(fastingRes),
        wellness: getVal(wellnessRes),
        shopping: getVal(shoppingRes),
        home: getVal(homeRes),
        tasks: getVal(tasksRes),
        timeBlocks: getVal(timeBlocksRes),
        habits: getVal(habitsRes),
        notifications: getVal(notifRes) || { notifications: [], critical: 0, warning: 0 },
        market_rates: ratesRes.status === 'fulfilled' ? ratesRes.value : null,
        timestamp: new Date().toISOString()
      }
    });
  } catch (error: any) {
    console.error('Composite Dashboard API Error:', error);
    return NextResponse.json({
      success: false,
      error: error.message || 'Dashboard verileri derlenirken hata oluştu.'
    }, { status: 500 });
  }
}
