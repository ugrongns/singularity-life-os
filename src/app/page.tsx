'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowRight, X } from 'lucide-react';
import type { CrossModuleFollowUp } from '@/lib/tasks-engine';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import SharedLayout from '@/components/layout/SharedLayout';
import LandingPage from '@/components/landing/LandingPage';

// Executive Bento Bileşenleri
import TodayScheduleBentoCard from '@/components/home/TodayScheduleBentoCard';
import HeroNetWorthBentoCard from '@/components/home/HeroNetWorthBentoCard';
import QuickIngestHub from '@/components/home/QuickIngestHub';
import TimeContextualFeed from '@/components/home/TimeContextualFeed';
import HomeBentoSkeleton from '@/components/home/HomeBentoSkeleton';

// Modaller
import ReadingSessionModal from '@/components/modals/ReadingSessionModal';

export default function HomePage() {
  const [session, setSession] = useState<any>(null);
  const [budgetData, setBudgetData] = useState<any>(null);
  const [libraryData, setLibraryData] = useState<any>(null);
  const [fastingData, setFastingData] = useState<any>(null);
  const [wellnessData, setWellnessData] = useState<any>(null);
  const [shoppingData, setShoppingData] = useState<any>(null);
  const [homeData, setHomeData] = useState<any>(null);
  const [tasksData, setTasksData] = useState<any>(null);
  const [timeBlocksData, setTimeBlocksData] = useState<any>(null);
  const [habitsData, setHabitsData] = useState<any>(null);
  const [marketRates, setMarketRates] = useState<any>(null);
  const [notifData, setNotifData] = useState<any>({ notifications: [], critical: 0, warning: 0 });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [completedTaskFollowUp, setCompletedTaskFollowUp] = useState<(CrossModuleFollowUp & { taskTitle: string }) | null>(null);

  // Modaller
  const [isSessionOpen, setIsSessionOpen] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const fetchData = async () => {
    try {
      setFetchError(null);
      const res = await fetch('/api/dashboard/composite');
      const json = await res.json();

      if (!json.success || !json.data?.session?.is_authenticated) {
        setSession({
          is_authenticated: false,
          is_initialized: json.data?.session?.is_initialized ?? true,
          user: null
        });
        setLoading(false);
        return;
      }

      setSession(json.data.session);
      setBudgetData(json.data.budget);
      setLibraryData(json.data.library);
      setFastingData(json.data.fasting);
      setWellnessData(json.data.wellness);
      setShoppingData(json.data.shopping);
      setHomeData(json.data.home);
      setTasksData(json.data.tasks);
      setTimeBlocksData(json.data.timeBlocks);
      setHabitsData(json.data.habits);
      setMarketRates(json.data.market_rates || json.data.budget?.marketRates);
      setNotifData(json.data.notifications || { notifications: [], critical: 0, warning: 0 });
    } catch (err) {
      console.error('Dashboard fetch error:', err);
      setFetchError('Veriler yüklenirken bir bağlantı hatası oluştu.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // SharedLayout veya modalların veriyi güncellediğini bildirmesi için dinleyici
  useEffect(() => {
    const handler = () => fetchData();
    window.addEventListener('singularity-refresh', handler);
    return () => window.removeEventListener('singularity-refresh', handler);
  }, []);

  const handleUpdate = () => {
    fetchData();
  };

  // Küçük hızlı işlemlerde tüm 12 modüllük composite yerine yalnızca ilgili modülü tazele
  const refreshWellness = async (includeHabits = false) => {
    try {
      const calls: Promise<any>[] = [fetch('/api/wellness').then((r) => r.json())];
      if (includeHabits) calls.push(fetch('/api/habits').then((r) => r.json()));
      const [wJson, hJson] = await Promise.all(calls);
      if (wJson?.success) setWellnessData(wJson.data);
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

  const handleQuickAddWater = async () => {
    try {
      const res = await fetch('/api/health/water', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount_ml: 500 })
      });
      if (res.ok) {
        showToast('💧 +500ml Su tüketimi kaydedildi!');
        void refreshWellness(true);
      } else {
        showToast('Su eklenemedi.');
      }
    } catch (e) {
      console.error('Water add error:', e);
      showToast('Su eklenirken hata oluştu.');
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

  const handleQuickCompleteTask = async (taskId: string) => {
    // İyimser güncelleme
    setTasksData((prev: any) =>
      prev && Array.isArray(prev.tasks)
        ? {
            ...prev,
            tasks: prev.tasks.map((t: any) =>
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
            ? tasksData.tasks.find((t: any) => t.id === taskId)?.title
            : undefined;
          setCompletedTaskFollowUp({
            taskTitle: matchedTitle || 'Tamamlanan Görev',
            ...json.data.follow_up_action
          });
        }
        void refreshTasks();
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
    // İyimser güncelleme
    setTimeBlocksData((prev: any) =>
      prev && Array.isArray(prev.blocks)
        ? {
            ...prev,
            blocks: prev.blocks.map((b: any) =>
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
        showToast('📅 Zaman bloğu güncellendi!');
        void refreshTimeBlocks();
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

  const handleQuickToggleHabit = async (habit: { id: string; target_type?: string; target_value?: number }) => {
    const isQuant = habit.target_type === 'numeric' || habit.target_type === 'timer';
    const targetVal = Number(habit.target_value || 1);
    const delta = targetVal >= 1000 ? 250 : targetVal >= 20 ? 5 : 1;

    // İyimser güncelleme
    setHabitsData((prev: any) => {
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
            ? {
                action: 'increment_log',
                habit_id: habit.id,
                date: getTodayTurkeyDate(),
                delta
              }
            : {
                action: 'toggle_log',
                habit_id: habit.id,
                date: getTodayTurkeyDate()
              }
        )
      });
      const json = await res.json();
      if (json.success) {
        showToast(json.message || '🔁 Alışkanlık güncellendi!');
        void refreshHabits();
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

  // 1. Shimmer / Skeleton Durumu (Sıfır CLS)
  if (loading) {
    return (
      <SharedLayout notifications={{ notifications: [], critical: 0, warning: 0 }}>
        <HomeBentoSkeleton />
      </SharedLayout>
    );
  }

  // 2. Hata Durumu (Ağ/Bağlantı hatasında kullanıcıyı landing'e düşürmek yerine hata UI göster)
  if (fetchError && !budgetData) {
    return (
      <SharedLayout notifications={notifData}>
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 20px' }}>
          <div className="error-card">
            <div className="error-icon">⚠️</div>
            <div className="error-title">Bağlantı Hatası</div>
            <div className="error-desc">{fetchError}</div>
            <button className="btn-retry" onClick={() => { setLoading(true); fetchData(); }}>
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

  return (
    <SharedLayout notifications={notifData}>
      {/* Toast Bildirimi */}
      {toastMsg && (
        <div className="toast-glass" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}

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

      {/* 🏛️ Executive Bento Command Center */}
      <div className="bento-grid" style={{ width: '100%', alignItems: 'stretch' }}>
        {/* Üst Satır Sol (8 Sütun): Bugünün Programı (Zaman Bloklama + Görevler) */}
        <div className="col-span-8">
          <TodayScheduleBentoCard
            timeBlocksData={timeBlocksData}
            tasksData={tasksData}
            onQuickToggleBlock={handleQuickToggleBlock}
            onQuickCompleteTask={handleQuickCompleteTask}
          />
        </div>

        {/* Üst Satır Sağ (4 Sütun): Hızlı İşlem & Veri Giriş Hub'ı (2x2 Grid) */}
        <div className="col-span-4">
          <QuickIngestHub
            onOpenReceiptScan={() => window.dispatchEvent(new CustomEvent('singularity-open-modal', { detail: { modal: 'receipt' } }))}
            onOpenFoodScan={() => window.dispatchEvent(new CustomEvent('singularity-open-modal', { detail: { modal: 'plate' } }))}
            onOpenVoiceCommand={() => window.dispatchEvent(new CustomEvent('singularity-open-modal', { detail: { modal: 'voice' } }))}
            onOpenBarcodeScan={() => window.dispatchEvent(new CustomEvent('singularity-open-modal', { detail: { modal: 'barcode' } }))}
            onOpenReadingSession={() => setIsSessionOpen(true)}
            onQuickAddWater={handleQuickAddWater}
            onQuickTakeSupplements={handleQuickTakeSupplements}
          />
        </div>

        {/* Alt Satır Sol (6 Sütun): Alışkanlıklar & Bağlamsal Günlük Akış */}
        <div className="col-span-6">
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
        </div>

        {/* Alt Satır Sağ (6 Sütun): Kompakt Konsolide Net Servet */}
        <div className="col-span-6">
          <HeroNetWorthBentoCard
            netWorthData={budgetData?.netWorth}
            monthlySummary={budgetData?.monthlySummary}
            marketRates={marketRates}
            compact
          />
        </div>
      </div>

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
