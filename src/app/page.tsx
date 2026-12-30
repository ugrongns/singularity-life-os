'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowRight, X, SlidersHorizontal } from 'lucide-react';
import type { CrossModuleFollowUp } from '@/lib/tasks-engine';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import {
  DashboardWidgetConfig,
  DEFAULT_DASHBOARD_LAYOUT,
  normalizeDashboardLayout,
  resolveRequiredModules
} from '@/lib/dashboard-widgets';
import SharedLayout, { seedClientSessionCache } from '@/components/layout/SharedLayout';
import LandingPage from '@/components/landing/LandingPage';

// Çekirdek Bento Bileşenleri
import TodayScheduleBentoCard from '@/components/home/TodayScheduleBentoCard';
import HeroNetWorthBentoCard from '@/components/home/HeroNetWorthBentoCard';
import QuickIngestHub from '@/components/home/QuickIngestHub';
import TimeContextualFeed from '@/components/home/TimeContextualFeed';
import HomeBentoSkeleton from '@/components/home/HomeBentoSkeleton';
import FirstStepsCard from '@/components/home/FirstStepsCard';

// Etkileşimli Widget Kataloğu Bileşenleri
import ShoppingListWidgetCard from '@/components/home/widgets/ShoppingListWidgetCard';
import NutritionFastingWidgetCard from '@/components/home/widgets/NutritionFastingWidgetCard';
import WellnessHabitsWidgetCard from '@/components/home/widgets/WellnessHabitsWidgetCard';
import ActiveReadingWidgetCard from '@/components/home/widgets/ActiveReadingWidgetCard';
import UpcomingBillsBudgetWidgetCard from '@/components/home/widgets/UpcomingBillsBudgetWidgetCard';
import QuickNotesWidgetCard from '@/components/home/widgets/QuickNotesWidgetCard';
import VehiclesHomeWidgetCard from '@/components/home/widgets/VehiclesHomeWidgetCard';
import VisionScoreWidgetCard from '@/components/home/widgets/VisionScoreWidgetCard';

// Ağır modaller yalnızca açıldıklarında yüklenir
const DashboardCustomizeModal = dynamic(() => import('@/components/home/DashboardCustomizeModal'), { ssr: false });
const ReadingSessionModal = dynamic(() => import('@/components/modals/ReadingSessionModal'), { ssr: false });

type HomeSessionData = {
  is_initialized?: boolean;
  is_authenticated?: boolean;
  user?: {
    id: string;
    full_name: string;
    username?: string;
    email?: string;
    avatar_emoji?: string;
    role?: string;
    is_master_account?: boolean;
    family_id?: string | null;
    [key: string]: unknown;
  } | null;
};

type HomeBudgetData = {
  netWorth?: React.ComponentProps<typeof HeroNetWorthBentoCard>['netWorthData'];
  netWorthData?: React.ComponentProps<typeof HeroNetWorthBentoCard>['netWorthData'];
  monthlySummary?: NonNullable<React.ComponentProps<typeof HeroNetWorthBentoCard>['monthlySummary']>;
  upcomingPayments?: NonNullable<React.ComponentProps<typeof UpcomingBillsBudgetWidgetCard>['budgetData']>['upcomingPayments'];
  accounts?: Array<{ id: string; balance?: number | string | null; [key: string]: unknown }>;
  categories?: NonNullable<React.ComponentProps<typeof UpcomingBillsBudgetWidgetCard>['budgetData']>['categories'];
  transactions?: unknown[];
  [key: string]: unknown;
};

type HomeVehiclesData = React.ComponentProps<typeof VehiclesHomeWidgetCard>['vehiclesData'];
type HomeReadingBook = React.ComponentProps<typeof ReadingSessionModal>['books'][number] & { status?: string };
type HomeLibraryData = Omit<NonNullable<React.ComponentProps<typeof ActiveReadingWidgetCard>['libraryData']>, 'books'> &
  React.ComponentProps<typeof TimeContextualFeed>['libraryData'] & {
    books?: HomeReadingBook[];
  };
type HomeFastingData = React.ComponentProps<typeof NutritionFastingWidgetCard>['fastingData'] &
  React.ComponentProps<typeof TimeContextualFeed>['fastingData'];
type HomeWellnessData = React.ComponentProps<typeof WellnessHabitsWidgetCard>['wellnessData'] &
  React.ComponentProps<typeof TimeContextualFeed>['wellnessData'];
type HomeShoppingData = React.ComponentProps<typeof ShoppingListWidgetCard>['shoppingData'] &
  React.ComponentProps<typeof TimeContextualFeed>['shoppingData'];
type HomeOpsData = React.ComponentProps<typeof VehiclesHomeWidgetCard>['homeData'] &
  React.ComponentProps<typeof TimeContextualFeed>['homeData'];
type HomeTaskEntry = NonNullable<NonNullable<React.ComponentProps<typeof TimeContextualFeed>['tasksData']>['tasks']>[number] &
  NonNullable<NonNullable<React.ComponentProps<typeof TodayScheduleBentoCard>['tasksData']>['tasks']>[number];
type HomeTasksData = {
  tasks?: HomeTaskEntry[];
  [key: string]: unknown;
} | null;
type HomeTimeBlocksData = React.ComponentProps<typeof TodayScheduleBentoCard>['timeBlocksData'];
type HomeHabitsData = React.ComponentProps<typeof WellnessHabitsWidgetCard>['habitsData'] &
  React.ComponentProps<typeof TimeContextualFeed>['habitsData'];
type HomeNutritionData = React.ComponentProps<typeof NutritionFastingWidgetCard>['nutritionData'];
type HomeWaterData = React.ComponentProps<typeof NutritionFastingWidgetCard>['waterData'];
type HomeNotesData = React.ComponentProps<typeof QuickNotesWidgetCard>['notesData'];
type HomeAnalyticsData = React.ComponentProps<typeof VisionScoreWidgetCard>['analyticsData'];
type HomeOkrData = React.ComponentProps<typeof VisionScoreWidgetCard>['okrData'];
type HomeMarketRates = React.ComponentProps<typeof HeroNetWorthBentoCard>['marketRates'];
type HomeNotifData = NonNullable<React.ComponentProps<typeof SharedLayout>['notifications']>;

export default function HomePage() {
  const [session, setSession] = useState<HomeSessionData | null>(null);
  const [layout, setLayout] = useState<DashboardWidgetConfig[]>(DEFAULT_DASHBOARD_LAYOUT);
  const [budgetData, setBudgetData] = useState<HomeBudgetData | null>(null);
  const [vehiclesData, setVehiclesData] = useState<HomeVehiclesData>(null);
  const [libraryData, setLibraryData] = useState<HomeLibraryData | null>(null);
  const [fastingData, setFastingData] = useState<HomeFastingData>(null);
  const [wellnessData, setWellnessData] = useState<HomeWellnessData>(null);
  const [shoppingData, setShoppingData] = useState<HomeShoppingData>(null);
  const [homeData, setHomeData] = useState<HomeOpsData>(null);
  const [tasksData, setTasksData] = useState<HomeTasksData>(null);
  const [timeBlocksData, setTimeBlocksData] = useState<HomeTimeBlocksData>(null);
  const [habitsData, setHabitsData] = useState<HomeHabitsData>(null);
  const [nutritionData, setNutritionData] = useState<HomeNutritionData>(null);
  const [waterData, setWaterData] = useState<HomeWaterData>(null);
  const [notesData, setNotesData] = useState<HomeNotesData>(null);
  const [analyticsData, setAnalyticsData] = useState<HomeAnalyticsData>(null);
  const [okrData, setOkrData] = useState<HomeOkrData>(null);
  const [marketRates, setMarketRates] = useState<HomeMarketRates>(null);
  const [notifData, setNotifData] = useState<HomeNotifData>({ notifications: [], critical: 0, warning: 0 });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [completedTaskFollowUp, setCompletedTaskFollowUp] = useState<(CrossModuleFollowUp & { taskTitle: string }) | null>(null);

  // Modaller
  const [isSessionOpen, setIsSessionOpen] = useState(false);
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  }, []);

  const fetchData = useCallback(async () => {
    try {
      setFetchError(null);
      const res = await fetch('/api/dashboard/composite', {
        cache: 'no-store',
        credentials: 'same-origin'
      });
      const json = await res.json().catch(() => null);

      // Sunucuya ulaşılamadığında (ör. 503 ağ/VPN engeli veya 500) kullanıcıyı sessizce
      // çıkış yapmış gibi LandingPage'e düşürmek yerine bağlantı hatası ekranını göster.
      if (!res.ok || !json) {
        setFetchError(
          json?.error ||
            'Sunucuya bağlanılamadı. Lütfen internet bağlantınızı ve gerekiyorsa VPN durumunuzu kontrol edin.'
        );
        setLoading(false);
        return;
      }

      if (!json.success || !json.data?.session?.is_authenticated) {
        setSession({
          is_authenticated: false,
          is_initialized: json.data?.session?.is_initialized ?? true,
          user: null
        });
        setLoading(false);
        return;
      }

      seedClientSessionCache(json.data.session);
      setSession(json.data.session);
      if (Array.isArray(json.data.layout)) {
        setLayout(normalizeDashboardLayout(json.data.layout));
      }
      setBudgetData(json.data.budget);
      setVehiclesData(json.data.vehicles);
      setLibraryData(json.data.library);
      setFastingData(json.data.fasting);
      setWellnessData(json.data.wellness);
      setShoppingData(json.data.shopping);
      setHomeData(json.data.home);
      setTasksData(json.data.tasks);
      setTimeBlocksData(json.data.timeBlocks);
      setHabitsData(json.data.habits);
      setNutritionData(json.data.nutrition);
      setWaterData(json.data.water);
      setNotesData(json.data.notes);
      setAnalyticsData(json.data.analytics);
      setOkrData(json.data.okr);
      setMarketRates(json.data.market_rates || json.data.budget?.marketRates);
      setNotifData(json.data.notifications || { notifications: [], critical: 0, warning: 0 });
    } catch (err) {
      console.error('Dashboard fetch error:', err);
      setFetchError('Veriler yüklenirken bir bağlantı hatası oluştu.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  useEffect(() => {
    const handler = () => void fetchData();
    window.addEventListener('singularity-refresh', handler);
    return () => window.removeEventListener('singularity-refresh', handler);
  }, [fetchData]);

  const handleUpdate = () => {
    void fetchData();
  };

  // Küçük hızlı işlemlerde yalnızca ilgili modülü tazele
  const refreshWellness = async (includeHabits = false) => {
    try {
      const [wJson, waterJson, hJson] = await Promise.all([
        fetch('/api/wellness').then((r) => r.json()),
        fetch('/api/health/water').then((r) => r.json()),
        includeHabits ? fetch('/api/habits').then((r) => r.json()) : Promise.resolve(null)
      ]);
      if (wJson?.success) setWellnessData(wJson.data);
      if (waterJson?.success) setWaterData(waterJson.data);
      if (hJson?.success) setHabitsData(hJson.data);
    } catch {
      // sessizce geç
    }
  };

  const refreshTasks = async () => {
    try {
      const json = await fetch('/api/tasks?view=today&include_bridge=false').then((r) => r.json());
      if (json?.success) setTasksData(json.data);
    } catch {
      // sessizce geç
    }
  };

  const refreshTimeBlocks = async () => {
    try {
      const json = await fetch('/api/time-blocks').then((r) => r.json());
      if (json?.success) setTimeBlocksData(json.data);
    } catch {
      // sessizce geç
    }
  };

  const refreshHabits = async () => {
    try {
      const json = await fetch('/api/habits').then((r) => r.json());
      if (json?.success) setHabitsData(json.data);
    } catch {
      // sessizce geç
    }
  };

  const refreshShopping = async () => {
    try {
      const json = await fetch('/api/shopping-list').then((r) => r.json());
      if (json?.success) setShoppingData(json.data);
    } catch {
      // sessizce geç
    }
  };

  const refreshNotes = async () => {
    try {
      const json = await fetch('/api/notes').then((r) => r.json());
      if (json?.success) setNotesData(json.data);
    } catch {
      // sessizce geç
    }
  };

  const refreshFasting = async () => {
    try {
      const json = await fetch('/api/health/fasting').then((r) => r.json());
      if (json?.success) setFastingData(json.data);
    } catch {
      // sessizce geç
    }
  };

  const handleQuickAddWater = async () => {
    await handleQuickWaterDelta(500);
  };

  const handleQuickWaterDelta = async (deltaMl: number) => {
    try {
      const currentConsumed = Number(waterData?.consumed_ml ?? wellnessData?.todayWater?.amount_ml ?? 0);
      const currentTarget = Number(waterData?.target_ml ?? wellnessData?.todayWater?.goal_ml ?? 2500);
      if (deltaMl < 0) {
        const nextAmount = Math.max(0, currentConsumed + deltaMl);
        const res = await fetch('/api/wellness', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update_water',
            amount_ml: nextAmount,
            goal_ml: currentTarget,
            date: getTodayTurkeyDate()
          })
        });
        if (res.ok) {
          showToast(`💧 Su tüketimi ${nextAmount} ml olarak güncellendi.`);
          void refreshWellness(true);
        } else {
          showToast('Su güncellenemedi.');
        }
      } else {
        const res = await fetch('/api/health/water', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amount_ml: deltaMl })
        });
        if (res.ok) {
          showToast(`💧 +${deltaMl}ml Su tüketimi kaydedildi!`);
          void refreshWellness(true);
        } else {
          showToast('Su eklenemedi.');
        }
      }
    } catch (e) {
      console.error('Water update error:', e);
      showToast('Su güncellenirken hata oluştu.');
    }
  };

  const handleQuickToggleFasting = async (action: 'start' | 'end') => {
    try {
      const res = await fetch('/api/health/fasting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, protocol: '16:8' })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(json.message || (action === 'start' ? '⏱️ 16:8 Oruç başlatıldı!' : '✅ Oruç tamamlandı!'));
        void refreshFasting();
      } else {
        showToast(json.error || 'Oruç durumu güncellenemedi.');
      }
    } catch {
      showToast('Oruç güncellenirken hata oluştu.');
    }
  };

  const handleQuickTakeSupplements = async () => {
    try {
      const res = await fetch('/api/wellness', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'take_all' })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(json.message || '💊 Tüm günlük takviyeler alındı işaretlendi!');
        void refreshWellness(false);
      } else {
        showToast(json.error || 'Takviye durumu güncellenemedi.');
      }
    } catch (e) {
      console.error('Supplements take error:', e);
      showToast('Takviye durumu güncellenirken hata oluştu.');
    }
  };

  const handleQuickAddTask = async (title: string) => {
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          title,
          due_date: getTodayTurkeyDate(),
          priority: 'medium',
          pillar: 'general'
        })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(`🎯 "${title}" bugünün görevlerine eklendi!`);
        void refreshTasks();
      } else {
        showToast(json.error || 'Görev eklenemedi.');
      }
    } catch {
      showToast('Görev eklenirken hata oluştu.');
    }
  };

  const handleQuickCompleteTask = async (taskId: string) => {
    setTasksData((prev) =>
      prev && Array.isArray(prev.tasks)
        ? {
            ...prev,
            tasks: prev.tasks.map((t) =>
              t.id === taskId ? { ...t, status: t.status === 'completed' ? 'pending' : 'completed' } : t
            )
          }
        : prev
    );
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_complete', task_id: taskId })
      });
      const json = await res.json();
      if (json.success) {
        showToast(json.message || '🎯 Görev tamamlandı!');
        if (json.data?.follow_up_action) {
          const matchedTitle = Array.isArray(tasksData?.tasks)
            ? tasksData.tasks.find((t) => t.id === taskId)?.title
            : undefined;
          setCompletedTaskFollowUp({
            taskTitle: matchedTitle || 'Tamamlanan Görev',
            ...json.data.follow_up_action
          });
        }
        void refreshTasks();
        void refreshTimeBlocks();
      } else {
        showToast(json.error || 'Görev güncellenemedi.');
        void refreshTasks();
      }
    } catch (e) {
      console.error('Task complete error:', e);
      showToast('Görev güncellenirken hata oluştu.');
      void refreshTasks();
    }
  };

  const handleQuickToggleBlock = async (blockId: string) => {
    setTimeBlocksData((prev) =>
      prev && Array.isArray(prev.blocks)
        ? {
            ...prev,
            blocks: prev.blocks.map((b) =>
              b.id === blockId ? { ...b, is_completed: b.is_completed === 1 ? 0 : 1 } : b
            )
          }
        : prev
    );
    try {
      const res = await fetch('/api/time-blocks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_complete', id: blockId })
      });
      const json = await res.json();
      if (json.success) {
        const syncedTask = Boolean(json.syncedTask);
        const syncedHabit = Boolean(json.syncedHabit);
        const toastMsg =
          syncedTask && syncedHabit
            ? '📅 Zaman bloğu, bağlı görev ve alışkanlık güncellendi!'
            : syncedTask
              ? '📅 Zaman bloğu ve bağlı görev güncellendi!'
              : syncedHabit
                ? '📅 Zaman bloğu ve bağlı alışkanlık güncellendi!'
                : '📅 Zaman bloğu güncellendi!';
        showToast(toastMsg);
        void refreshTimeBlocks();
        if (syncedTask) void refreshTasks();
        if (syncedHabit) void refreshHabits();
      } else {
        showToast(json.error || 'Zaman bloğu güncellenemedi.');
        void refreshTimeBlocks();
      }
    } catch (e) {
      console.error('Time block toggle error:', e);
      showToast('Zaman bloğu güncellenirken hata oluştu.');
      void refreshTimeBlocks();
    }
  };

  const handleQuickToggleHabit = async (habit: { id: string; target_type?: string; target_value?: number | string }) => {
    const isQuant = habit.target_type === 'numeric' || habit.target_type === 'timer';
    const targetVal = Number(habit.target_value || 1);
    const delta = targetVal >= 1000 ? 250 : targetVal >= 20 ? 5 : 1;

    setHabitsData((prev) => {
      if (!prev) return prev;
      const logsMap = { ...(prev.selectedDateLogs || {}) };
      const existing = logsMap[habit.id];
      if (isQuant) {
        const nextVal = Math.max(0, Math.round((Number(existing?.value || 0) + delta) * 100) / 100);
        logsMap[habit.id] = {
          ...(existing || { habit_id: habit.id }),
          value: nextVal,
          is_completed: nextVal >= targetVal ? 1 : 0
        };
      } else {
        const nextCompleted = existing?.is_completed === 1 ? 0 : 1;
        logsMap[habit.id] = {
          ...(existing || { habit_id: habit.id }),
          value: nextCompleted === 1 ? targetVal : 0,
          is_completed: nextCompleted
        };
      }
      return { ...prev, selectedDateLogs: logsMap };
    });

    try {
      const res = await fetch('/api/habits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isQuant
            ? { action: 'increment_log', habit_id: habit.id, date: getTodayTurkeyDate(), delta }
            : { action: 'toggle_log', habit_id: habit.id, date: getTodayTurkeyDate() }
        )
      });
      const json = await res.json();
      if (json.success) {
        showToast(json.message || '🔁 Alışkanlık güncellendi!');
        void refreshHabits();
        void refreshTimeBlocks();
      } else {
        showToast(json.error || 'Alışkanlık güncellenemedi.');
        void refreshHabits();
      }
    } catch (e) {
      console.error('Habit toggle error:', e);
      showToast('Alışkanlık güncellenirken hata oluştu.');
      void refreshHabits();
    }
  };

  const handleSaveLayout = async (nextLayout: DashboardWidgetConfig[]): Promise<boolean> => {
    try {
      const res = await fetch('/api/dashboard/layout', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        credentials: 'same-origin',
        body: JSON.stringify({ layout: nextLayout })
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setLayout(normalizeDashboardLayout(json.data?.layout || nextLayout));
        showToast(json.message || '🎛️ Kokpit düzeniniz kaydedildi!');
        // Yeni açılan kartların verisini çekmek için composite'i tazele
        await fetchData();
        return true;
      }
      showToast(json?.error || 'Düzen kaydedilemedi.');
      return false;
    } catch {
      showToast('Düzen kaydedilirken bağlantı hatası oluştu.');
      return false;
    }
  };

  const enabledModules = useMemo(() => resolveRequiredModules(layout), [layout]);

  // 1. Shimmer / Skeleton Durumu (Sıfır CLS)
  if (loading) {
    return (
      <SharedLayout skipSessionFetch={true} notifications={{ notifications: [], critical: 0, warning: 0 }}>
        <HomeBentoSkeleton />
      </SharedLayout>
    );
  }

  // 2. Hata Durumu
  if (fetchError && !session) {
    return (
      <SharedLayout skipSessionFetch={true} notifications={notifData}>
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 20px' }}>
          <div className="error-card">
            <div className="error-icon">⚠️</div>
            <div className="error-title">Bağlantı Hatası</div>
            <div className="error-desc">{fetchError}</div>
            <button className="btn-retry" onClick={() => { setLoading(true); void fetchData(); }}>
              🔄 Yeniden Dene
            </button>
          </div>
        </div>
      </SharedLayout>
    );
  }

  // 3. Session Guard
  if (!session || !session.is_authenticated || !session.is_initialized) {
    return <LandingPage />;
  }

  const activeWidgets = layout.filter((w) => w.enabled);

  const renderWidget = (widget: DashboardWidgetConfig) => {
    switch (widget.id) {
      case 'today_schedule':
        return (
          <TodayScheduleBentoCard
            timeBlocksData={timeBlocksData}
            tasksData={tasksData}
            onQuickToggleBlock={handleQuickToggleBlock}
            onQuickCompleteTask={handleQuickCompleteTask}
            onQuickAddTask={handleQuickAddTask}
          />
        );
      case 'quick_ingest':
        return (
          <QuickIngestHub
            onOpenReceiptScan={() => window.dispatchEvent(new CustomEvent('singularity-open-modal', { detail: { modal: 'receipt' } }))}
            onOpenFoodScan={() => window.dispatchEvent(new CustomEvent('singularity-open-modal', { detail: { modal: 'plate' } }))}
            onOpenVoiceCommand={() => window.dispatchEvent(new CustomEvent('singularity-open-modal', { detail: { modal: 'voice' } }))}
            onOpenBarcodeScan={() => window.dispatchEvent(new CustomEvent('singularity-open-modal', { detail: { modal: 'barcode' } }))}
            onOpenReadingSession={() => setIsSessionOpen(true)}
            onQuickAddWater={handleQuickAddWater}
            onQuickTakeSupplements={handleQuickTakeSupplements}
          />
        );
      case 'contextual_feed':
        return (
          <TimeContextualFeed
            userName={session?.user?.full_name?.split(' ')[0] || session?.user?.username}
            upcomingPayments={budgetData?.upcomingPayments || []}
            wellnessData={wellnessData}
            fastingData={fastingData}
            libraryData={libraryData}
            homeData={homeData}
            shoppingData={shoppingData}
            tasksData={tasksData}
            habitsData={habitsData}
            onOpenReadingSession={() => setIsSessionOpen(true)}
            onQuickTakeSupplements={handleQuickTakeSupplements}
            onQuickAddWater={handleQuickAddWater}
            onQuickCompleteTask={handleQuickCompleteTask}
            onQuickToggleHabit={handleQuickToggleHabit}
          />
        );
      case 'net_worth':
        return (
          <HeroNetWorthBentoCard
            netWorthData={budgetData?.netWorth}
            monthlySummary={budgetData?.monthlySummary}
            marketRates={marketRates}
            compact
          />
        );
      case 'upcoming_bills':
        return (
          <UpcomingBillsBudgetWidgetCard
            budgetData={budgetData}
            onOpenManualExpense={() => window.dispatchEvent(new CustomEvent('singularity-open-modal', { detail: { modal: 'manual' } }))}
          />
        );
      case 'nutrition_fasting':
        return (
          <NutritionFastingWidgetCard
            nutritionData={nutritionData}
            fastingData={fastingData}
            waterData={waterData || (wellnessData?.todayWater ? { consumed_ml: wellnessData.todayWater.amount_ml, target_ml: wellnessData.todayWater.goal_ml } : null)}
            onQuickWaterDelta={handleQuickWaterDelta}
            onToggleFasting={handleQuickToggleFasting}
            onOpenFoodScan={() => window.dispatchEvent(new CustomEvent('singularity-open-modal', { detail: { modal: 'plate' } }))}
          />
        );
      case 'wellness_habits':
        return (
          <WellnessHabitsWidgetCard
            wellnessData={wellnessData}
            habitsData={habitsData}
            onQuickTakeSupplements={handleQuickTakeSupplements}
            onQuickToggleHabit={handleQuickToggleHabit}
          />
        );
      case 'shopping_list':
        return (
          <ShoppingListWidgetCard
            shoppingData={shoppingData}
            onRefreshShopping={refreshShopping}
            onNotify={showToast}
          />
        );
      case 'active_reading':
        return (
          <ActiveReadingWidgetCard
            libraryData={libraryData}
            onOpenReadingSession={() => setIsSessionOpen(true)}
          />
        );
      case 'quick_notes':
        return (
          <QuickNotesWidgetCard
            notesData={notesData}
            onRefreshNotes={refreshNotes}
            onNotify={showToast}
          />
        );
      case 'vehicles_home':
        return (
          <VehiclesHomeWidgetCard
            vehiclesData={vehiclesData}
            homeData={homeData}
          />
        );
      case 'vision_score':
        return (
          <VisionScoreWidgetCard
            analyticsData={analyticsData}
            okrData={okrData}
          />
        );
      default:
        return null;
    }
  };

  return (
    <SharedLayout skipSessionFetch={true} notifications={notifData}>
      {/* Toast Bildirimi */}
      {toastMsg && (
        <div className="toast-glass" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}

      {/* Kompakt Üst Kokpit Aksiyon Şeridi */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          marginBottom: '12px',
          padding: '0 2px'
        }}
      >
        <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>
          👋 Hoş geldin, <strong style={{ color: 'var(--text-main)' }}>{session?.user?.full_name?.split(' ')[0] || session?.user?.username}</strong> • {activeWidgets.length} aktif kart
        </div>

        <button
          type="button"
          onClick={() => setIsCustomizeOpen(true)}
          className="btn-subtle"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 12px',
            borderRadius: 'var(--radius-md)',
            fontSize: '12px',
            fontWeight: 700,
            border: '1px solid var(--border)',
            cursor: 'pointer'
          }}
        >
          <SlidersHorizontal size={13} />
          <span>Kokpiti Düzenle</span>
        </button>
      </div>

      {/* Oturum Açıkken Oluşan Yenileme / 503 Bağlantı Hatası Şeridi */}
      {fetchError && (
        <div
          className="card"
          role="alert"
          style={{
            marginBottom: '12px',
            padding: '10px 14px',
            borderColor: 'rgba(244, 63, 94, 0.45)',
            background: 'rgba(244, 63, 94, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px'
          }}
        >
          <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--rose)', flex: '1 1 220px', minWidth: 0 }}>
            ⚠️ {fetchError}
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => void fetchData()}
              className="btn-subtle"
              style={{
                padding: '5px 10px',
                fontSize: '11px',
                fontWeight: 800,
                borderRadius: '6px',
                border: '1px solid rgba(244, 63, 94, 0.4)',
                color: 'var(--rose)',
                cursor: 'pointer'
              }}
            >
              🔄 Yeniden Dene
            </button>
            <button
              type="button"
              onClick={() => setFetchError(null)}
              aria-label="Hata uyarısını kapat"
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                color: 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer'
              }}
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* Yeni Kullanıcı Başlangıç Rehberi (Atlanabilir / Kapatılabilir) */}
      <FirstStepsCard
        userId={session?.user?.id}
        budgetData={budgetData}
        tasksData={tasksData}
        habitsData={habitsData}
        libraryData={libraryData}
        waterData={waterData}
        wellnessData={wellnessData}
        enabledModules={enabledModules}
      />

      {/* Çift Yönlü Köprü Onay Kısayolu (Ana Sayfa Hızlı Tamamlama Sonrası) */}
      {completedTaskFollowUp && (
        <div
          className="card"
          role="region"
          aria-label="Bağlı modül onay kısayolu"
          style={{
            marginBottom: '12px',
            padding: '12px 16px',
            borderColor: 'rgba(236, 72, 153, 0.45)',
            background: 'linear-gradient(135deg, rgba(236, 72, 153, 0.1), rgba(59, 130, 246, 0.06))',
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px'
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 220px' }}>
            <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)' }}>
              🌉 &ldquo;{completedTaskFollowUp.taskTitle}&rdquo; tamamlandı — Kaynak Modüle İşle
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
              {completedTaskFollowUp.description}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0, flexWrap: 'wrap', maxWidth: '100%' }}>
            <Link
              href={completedTaskFollowUp.href}
              className="btn-primary"
              style={{
                width: 'auto',
                marginTop: 0,
                flexShrink: 0,
                fontSize: '11px',
                padding: '6px 12px',
                textDecoration: 'none',
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                whiteSpace: 'nowrap'
              }}
            >
              <span>{completedTaskFollowUp.label}</span>
              <ArrowRight size={12} />
            </Link>
            <button
              type="button"
              onClick={() => setCompletedTaskFollowUp(null)}
              aria-label="Kısayolu kapat"
              style={{
                width: '32px',
                height: '32px',
                flexShrink: 0,
                borderRadius: '6px',
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                color: 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer'
              }}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* 🏛️ Executive Bento Command Center (Özelleştirilebilir Widget Izgarası) */}
      <div className="bento-grid" style={{ width: '100%', alignItems: 'stretch' }}>
        {activeWidgets.map((widget) => (
          <div key={widget.id} className={`col-span-${widget.colSpan}`}>
            {renderWidget(widget)}
          </div>
        ))}
      </div>

      {/* Kokpit Düzenleme Modalı */}
      <DashboardCustomizeModal
        isOpen={isCustomizeOpen}
        currentLayout={layout}
        onClose={() => setIsCustomizeOpen(false)}
        onSave={handleSaveLayout}
      />

      {/* Sayfa-Özel Modaller */}
      <ReadingSessionModal
        isOpen={isSessionOpen}
        onClose={() => setIsSessionOpen(false)}
        books={libraryData?.books || []}
        onSuccess={() => handleUpdate()}
      />
    </SharedLayout>
  );
}
