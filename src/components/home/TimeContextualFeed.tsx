'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import { describeMitFeedItem } from '@/lib/tasks-engine';
import { isHabitScheduledOnDate } from '@/lib/habits-engine';
import {
  Sun,
  Moon,
  Clock,
  CheckCircle2,
  BookOpen,
  Pill,
  CreditCard,
  Droplets,
  Sparkles,
  ArrowRight
} from 'lucide-react';

interface PriorityActionItem {
  id: string;
  level: 'critical' | 'warning' | 'routine';
  category: string;
  title: string;
  subtitle: string;
  actionText?: string;
  badge?: string;
  onClick?: () => void;
  href?: string;
}

type FeedHabit = Parameters<typeof isHabitScheduledOnDate>[0] & {
  id: string;
  title?: string;
  icon?: string;
  color?: string;
  is_archived?: number | boolean;
  target_type?: string;
  target_value?: number | string;
  unit_label?: string;
  linked_module?: string | null;
};

type FeedTask = Parameters<typeof describeMitFeedItem>[0] & {
  id: string;
  title: string;
  is_mit?: number;
  status?: string;
};

interface FeedPaymentItem {
  id: string;
  title: string;
  amount: number | string;
  days_left?: number;
}

interface FeedHomeMaintenanceItem {
  id: string;
  title: string;
  status?: string;
  days_left: number;
}

interface TimeContextualFeedProps {
  userName?: string;
  upcomingPayments?: FeedPaymentItem[];
  wellnessData?: {
    supplements?: { total?: number; taken?: number };
    todayWater?: { amount_ml?: number; goal_ml?: number };
    water?: { consumed_ml?: number; target_ml?: number };
    [key: string]: unknown;
  } | null;
  fastingData?: {
    isActive?: boolean;
    is_active?: boolean;
    protocol?: string;
    target_end_time?: string | number | null;
    activeSession?: { protocol?: string; start_time?: string } | null;
    elapsedHours?: number;
    targetHours?: number;
    [key: string]: unknown;
  } | null;
  libraryData?: {
    activeReadingBook?: {
      id: string;
      title: string;
      author?: string;
      current_page?: number;
      total_pages?: number;
    } | null;
    coach?: {
      dailyTargetPages?: number;
      todayPages?: number;
    } | null;
    profile?: {
      daily_target_pages?: number;
    } | null;
    [key: string]: unknown;
  } | null;
  homeData?: {
    maintenanceRecords?: FeedHomeMaintenanceItem[];
    [key: string]: unknown;
  } | null;
  shoppingData?: {
    summary?: { remaining?: number; total?: number; remainingEstimated?: number };
    [key: string]: unknown;
  } | null;
  tasksData?: {
    tasks?: FeedTask[];
    [key: string]: unknown;
  } | null;
  habitsData?: {
    habits?: FeedHabit[];
    selectedDateLogs?: Record<string, { is_completed?: number | boolean; value?: number | string }>;
    [key: string]: unknown;
  } | null;
  onOpenReadingSession?: () => void;
  onQuickTakeSupplements?: () => void;
  onQuickAddWater?: () => void;
  onQuickCompleteTask?: (taskId: string) => void;
  onQuickToggleHabit?: (habit: FeedHabit) => void;
}

export default function TimeContextualFeed({
  userName,
  upcomingPayments = [],
  wellnessData,
  fastingData,
  libraryData,
  homeData,
  shoppingData,
  tasksData,
  habitsData,
  onOpenReadingSession,
  onQuickTakeSupplements,
  onQuickAddWater,
  onQuickCompleteTask,
  onQuickToggleHabit
}: TimeContextualFeedProps) {
  const [period, setPeriod] = useState<'morning' | 'day' | 'evening'>('morning');
  const [currentTimeStr, setCurrentTimeStr] = useState<string>('');
  const [todayStr, setTodayStr] = useState<string>(() => getTodayTurkeyDate());
  const [executingId, setExecutingId] = useState<string | null>(null);

  const handleActionClick = (id: string, cb?: () => void) => {
    if (executingId || !cb) return;
    setExecutingId(id);
    cb();
    setTimeout(() => {
      setExecutingId(null);
    }, 1200);
  };

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const hour = now.getHours();
      if (hour >= 6 && hour < 12) setPeriod('morning');
      else if (hour >= 12 && hour < 18) setPeriod('day');
      else setPeriod('evening');

      setCurrentTimeStr(
        now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })
      );
      setTodayStr(getTodayTurkeyDate(now));
    };

    updateTime();
    const interval = setInterval(updateTime, 60000);
    return () => clearInterval(interval);
  }, []);

  const greetings = {
    morning: {
      title: `Günaydın${userName ? `, ${userName}` : ''} 🌅`,
      desc: 'Bugünün rutinlerini tamamla, güne zinde ve planlı başla.',
      icon: <Sun size={20} className="text-amber-500" strokeWidth={1.75} />,
      badgeColor: 'var(--amber)'
    },
    day: {
      title: `İyi Günler${userName ? `, ${userName}` : ''} ☀️`,
      desc: 'Öncelikli finansal ödemelere, hedeflerine ve görevlerine odaklan.',
      icon: <Sun size={20} className="text-blue-500" strokeWidth={1.75} />,
      badgeColor: 'var(--blue)'
    },
    evening: {
      title: `İyi Akşamlar${userName ? `, ${userName}` : ''} 🌙`,
      desc: 'Günün finans ve sağlık özetini incele, kitabını oku ve dinlen.',
      icon: <Moon size={20} className="text-purple-500" strokeWidth={1.75} />,
      badgeColor: 'var(--purple)'
    }
  };

  // Dinamik Öncelikli Aksiyon Listesi Çıkartımı
  const actions: PriorityActionItem[] = [];

  // 1. Kritik Seviye (Rose) Kontrolleri: Yaklaşan Faturalar / Kredi Kartı Ödemeleri (3 gün ve altı)
  if (upcomingPayments && upcomingPayments.length > 0) {
    const urgentPayments = upcomingPayments.filter((p) => p.days_left !== undefined && p.days_left <= 3);
    urgentPayments.slice(0, 2).forEach((p) => {
      actions.push({
        id: `payment-${p.id}`,
        level: 'critical',
        category: 'Finans & Fatura',
        title: `${p.title}: ${Number(p.amount).toLocaleString('tr-TR')} ₺`,
        subtitle: (p.days_left ?? 0) <= 0 ? '🚨 Bugün son ödeme günü!' : `⏳ Son ${p.days_left} gün kaldı`,
        actionText: 'Öde / İncele',
        badge: 'KRİTİK',
        href: '/budget'
      });
    });
  }

  // 1.1 Ev Bakımı Acil Durumu
  if (homeData?.maintenanceRecords) {
    const urgentHome = homeData.maintenanceRecords.filter((r) => r.status === 'urgent' || r.days_left <= 5);
    urgentHome.slice(0, 1).forEach((r) => {
      actions.push({
        id: `home-${r.id}`,
        level: 'critical',
        category: 'Ev Operasyonları',
        title: `${r.title} Bakımı`,
        subtitle: `Vadesi geldi (${r.days_left <= 0 ? 'Gecikmede' : `${r.days_left} gün kaldı`})`,
        actionText: 'Görüntüle',
        badge: 'ACİL',
        href: '/vehicles'
      });
    });
  }

  // 1.2 Günün 3 Odak Görevi (MIT)
  if (tasksData?.tasks) {
    const mitPending = tasksData.tasks.filter((t) => t.is_mit === 1 && t.status !== 'completed');
    mitPending.slice(0, 3).forEach((task) => {
      const mitMeta = describeMitFeedItem(task, todayStr);
      actions.push({
        id: `mit-${task.id}`,
        level: mitMeta.level,
        category: 'Günün Odağı (MIT)',
        title: `🎯 ${task.title}`,
        subtitle: mitMeta.subtitle,
        actionText: '✔ Tamamla',
        badge: mitMeta.badge,
        onClick: () => onQuickCompleteTask?.(task.id),
        href: '/tasks'
      });
    });
  }

  // 2. Uyarı Seviyesi (Amber): Oruç, Su, Yaklaşan Önemli Günler
  if (fastingData?.is_active) {
    actions.push({
      id: 'fasting-active',
      level: 'warning',
      category: 'Aralıklı Oruç',
      title: `${fastingData.protocol || '16:8'} Oruç Devam Ediyor`,
      subtitle: fastingData.target_end_time ? `Bitiş: ${new Date(fastingData.target_end_time).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}` : 'Hedefe doğru ilerliyorsunuz',
      actionText: 'Durum',
      badge: 'ZAMANLI',
      href: '/health'
    });
  }

  // Su Tüketimi Kontrolü (Kullanıcının gerçek günlük su hedefi baz alınır)
  const waterConsumed = Number(wellnessData?.todayWater?.amount_ml ?? 0);
  const rawWaterGoal = Number(wellnessData?.todayWater?.goal_ml);
  const waterGoal = rawWaterGoal > 0 ? rawWaterGoal : 2500;
  if (waterConsumed < waterGoal) {
    actions.push({
      id: 'water-alert',
      level: 'warning',
      category: 'Hidrasyon',
      title: `Su Hedefi: ${waterConsumed} / ${waterGoal} ml`,
      subtitle: 'Günün hidrasyon hedefine ulaşmak için su için',
      actionText: '+500ml Ekle',
      badge: 'HEDEF',
      onClick: onQuickAddWater
    });
  }

  // 3. Rutin Seviye (Emerald): Takviyeler, Kitap Okuma Hedefi, Alışveriş
  const supplements = wellnessData?.supplements;
  if (supplements && ((supplements.total ?? 0) > 0 && (supplements.taken ?? 0) < (supplements.total ?? 0))) {
    actions.push({
      id: 'supplements-todo',
      level: 'routine',
      category: 'Wellness & Takviye',
      title: `Günlük Takviyeler: ${supplements.taken ?? 0} / ${supplements.total ?? 0} Alındı`,
      subtitle: period === 'morning' ? 'Sabah dozlarınızı almayı unutmayın' : 'Kalan takviyelerinizi tamamlayın',
      actionText: 'Tümünü Al',
      badge: 'RUTİN',
      onClick: onQuickTakeSupplements
    });
  }

  // Aktif Kitap Okuma Hedefi
  if (libraryData?.activeReadingBook) {
    const book = libraryData.activeReadingBook;
    const dailyTargetPages = Number(
      libraryData.coach?.dailyTargetPages || libraryData.profile?.daily_target_pages || 30
    );
    const todayPages = Number(libraryData.coach?.todayPages || 0);
    if (todayPages < dailyTargetPages) {
      actions.push({
        id: `book-${book.id}`,
        level: 'routine',
        category: 'Kütüphane & Odak',
        title: `"${book.title}" Okuma Hedefi`,
        subtitle: `Sayfa: ${book.current_page || 0} / ${book.total_pages || 0} • Bugün: ${todayPages} / ${dailyTargetPages} sayfa`,
        actionText: 'Şimdi Oku',
        badge: 'GELİŞİM',
        onClick: onOpenReadingSession,
        href: '/library'
      });
    }
  }

  // Alışveriş Listesi Bekleyen Kalemler
  const shoppingSummary = shoppingData?.summary;
  if (shoppingSummary && (shoppingSummary.remaining ?? 0) > 0) {
    actions.push({
      id: 'shopping-pending',
      level: 'routine',
      category: 'Market & Ev',
      title: `${shoppingSummary.remaining} Bekleyen Alışveriş Kalemi`,
      subtitle: `Tahmini sepet: ${shoppingSummary.remainingEstimated || 0} ₺`,
      actionText: 'Listeyi Aç',
      badge: 'PLAN',
      href: '/shopping'
    });
  }

  // Eğer hiçbir acil işlem yoksa pozitif durum kartı
  if (actions.length === 0) {
    actions.push({
      id: 'all-clear',
      level: 'routine',
      category: 'Durum Mükemmel',
      title: 'Tüm Günlük Görevler Tamamlandı 🎉',
      subtitle: 'Kritik bir ödeme veya geciken bir rutin bulunmuyor. Harika gidiyorsun!',
      actionText: 'Detaylar',
      badge: 'TAMAM',
      href: '/analytics'
    });
  }

  const getBorderColor = (level: string) => {
    if (level === 'critical') return 'rgba(244, 63, 94, 0.4)';
    if (level === 'warning') return 'rgba(245, 158, 11, 0.4)';
    return 'rgba(16, 185, 129, 0.4)';
  };

  const getBadgeStyle = (level: string) => {
    if (level === 'critical') return { background: 'var(--rose-bg)', color: 'var(--rose)', border: '1px solid rgba(244, 63, 94, 0.25)' };
    if (level === 'warning') return { background: 'var(--amber-bg)', color: 'var(--amber)', border: '1px solid rgba(245, 158, 11, 0.25)' };
    return { background: 'var(--emerald-bg)', color: 'var(--emerald)', border: '1px solid rgba(16, 185, 129, 0.25)' };
  };

  const getIconForCategory = (cat: string) => {
    if (cat.includes('Finans') || cat.includes('Fatura')) return <CreditCard size={16} strokeWidth={1.75} />;
    if (cat.includes('Oruç')) return <Clock size={16} strokeWidth={1.75} />;
    if (cat.includes('Hidrasyon') || cat.includes('Su')) return <Droplets size={16} strokeWidth={1.75} />;
    if (cat.includes('Takviye') || cat.includes('Wellness')) return <Pill size={16} strokeWidth={1.75} />;
    if (cat.includes('Kütüphane')) return <BookOpen size={16} strokeWidth={1.75} />;
    return <Sparkles size={16} strokeWidth={1.75} />;
  };

  return (
    <div
      className="card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '16px',
        height: '100%',
        minHeight: '320px'
      }}
    >
      {/* Üst Karşılama Başlığı */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '12px',
          width: '100%',
          minWidth: 0
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
          <div
            className="icon-badge"
            style={{
              background: period === 'morning' ? 'var(--amber-bg)' : period === 'day' ? 'var(--blue-bg)' : 'rgba(168, 85, 247, 0.12)',
              color: period === 'morning' ? 'var(--amber)' : period === 'day' ? 'var(--blue)' : '#A855F7'
            }}
          >
            {greetings[period].icon}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2 style={{ fontSize: 'clamp(14px, 3.8vw, 16px)', fontWeight: 800, color: 'var(--text-main)', margin: 0, lineHeight: 1.25 }}>
              {greetings[period].title}
            </h2>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
              {greetings[period].desc}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          <span
            className="tabular-nums"
            style={{
              fontSize: '11px',
              fontWeight: 800,
              color: 'var(--text-muted)',
              background: 'var(--surface-subtle)',
              padding: '4px 8px',
              borderRadius: 'var(--radius-full)',
              border: '1px solid var(--border)',
              whiteSpace: 'nowrap'
            }}
          >
            🕒 {currentTimeStr}
          </span>
        </div>
      </div>

      {/* Bugünün Alışkanlıkları Hızlı Şeridi */}
      {Array.isArray(habitsData?.habits) && (() => {
        const activeHabits = habitsData.habits.filter(
          (h) => !h.is_archived && isHabitScheduledOnDate(h, todayStr)
        );
        if (activeHabits.length === 0) return null;

        const logsMap = habitsData.selectedDateLogs || {};
        const isHabitDone = (h: FeedHabit) => {
          const log = logsMap[h.id];
          const targetVal = Number(h.target_value || 1);
          return Boolean(log && (log.is_completed === 1 || Number(log.value || 0) >= targetVal));
        };
        const doneCount = activeHabits.filter(isHabitDone).length;

        const linkedLabel = (mod?: string | null) =>
          mod === 'reading'
            ? 'Okuma'
            : mod === 'workout'
              ? 'Spor'
              : mod === 'water'
                ? 'Su'
                : mod === 'calorie_limit'
                  ? 'Kalori'
                  : null;

        return (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              padding: '12px 14px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--surface-subtle)',
              border: '1px solid var(--border)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.6px', color: 'var(--text-muted)' }}>
                🔁 Bugünün Alışkanlıkları ({doneCount}/{activeHabits.length})
              </span>
              <Link
                href="/habits"
                style={{ fontSize: '11px', fontWeight: 700, color: 'var(--indigo)', textDecoration: 'none' }}
              >
                Tümü →
              </Link>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {activeHabits.slice(0, 8).map((habit) => {
                const log = logsMap[habit.id];
                const isDone = isHabitDone(habit);
                const isQuant = habit.target_type === 'numeric' || habit.target_type === 'timer';
                const currVal = Number(log?.value || 0);
                const targetVal = Number(habit.target_value || 1);
                const autoSource = linkedLabel(habit.linked_module);

                return (
                  <button
                    key={habit.id}
                    type="button"
                    onClick={() => handleActionClick(`habit-${habit.id}`, () => onQuickToggleHabit?.(habit))}
                    disabled={executingId === `habit-${habit.id}`}
                    title={
                      autoSource
                        ? `Otomatik bağlı (${autoSource}) — tıklayarak elle de güncelleyebilirsiniz`
                        : isQuant
                          ? `İlerleme eklemek için tıklayın (${currVal}/${targetVal} ${habit.unit_label || ''})`
                          : isDone
                            ? 'Geri almak için tıklayın'
                            : 'Tamamlamak için tıklayın'
                    }
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '5px 10px',
                      borderRadius: 'var(--radius-full)',
                      fontSize: '11px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: `1px solid ${isDone ? 'rgba(16, 185, 129, 0.45)' : 'var(--border)'}`,
                      background: isDone ? 'rgba(16, 185, 129, 0.14)' : 'var(--surface)',
                      color: isDone ? 'var(--emerald)' : 'var(--text-main)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span style={{ fontWeight: 900 }}>{isDone ? '✓' : isQuant ? '+' : '○'}</span>
                    <span>{habit.title}</span>
                    {isQuant && (
                      <span
                        className="tabular-nums"
                        style={{
                          fontSize: '10px',
                          fontWeight: 800,
                          opacity: 0.85,
                          padding: '1px 5px',
                          borderRadius: 'var(--radius-full)',
                          background: isDone ? 'rgba(16, 185, 129, 0.16)' : 'var(--surface-subtle)'
                        }}
                      >
                        {currVal}/{targetVal}{habit.unit_label ? ` ${habit.unit_label}` : ''}
                      </span>
                    )}
                    {autoSource && (
                      <span style={{ fontSize: '10px' }} aria-label={`Otomatik (${autoSource})`}>
                        ⚡
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Aksiyon Şeridi (Mobilde Snap-Scroll, Masaüstünde Dikey Akış) */}
      <div
        className="pill-scroll-bar"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          overflowY: 'visible',
          overflowX: 'visible',
          width: '100%',
          maskImage: 'none',
          WebkitMaskImage: 'none'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2px' }}>
          <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.6px', color: 'var(--text-muted)' }}>
            Günün Kritik Aksiyonları ({actions.length})
          </span>
          <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
            Öncelik Sıralı
          </span>
        </div>

        {actions.map((act) => {
          const content = (
            <div
              key={act.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 14px',
                background: 'var(--surface-subtle)',
                border: `1px solid ${getBorderColor(act.level)}`,
                borderRadius: 'var(--radius-md)',
                gap: '12px',
                transition: 'all 0.15s ease',
                width: '100%',
                boxSizing: 'border-box'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                <div
                  className="icon-badge"
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    ...getBadgeStyle(act.level)
                  }}
                >
                  {getIconForCategory(act.category)}
                </div>

                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontSize: '9px',
                        fontWeight: 800,
                        padding: '1px 5px',
                        borderRadius: '4px',
                        ...getBadgeStyle(act.level)
                      }}
                    >
                      {act.badge}
                    </span>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                      {act.category}
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: '13px',
                      fontWeight: 700,
                      color: 'var(--text-main)',
                      marginTop: '2px',
                      lineHeight: 1.3,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      wordBreak: 'break-word'
                    }}
                  >
                    {act.title}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>
                    {act.subtitle}
                  </div>
                </div>
              </div>

              {act.actionText && (
                <div style={{ flexShrink: 0 }}>
                  {act.onClick ? (
                    <button
                      type="button"
                      disabled={executingId === act.id}
                      onClick={() => handleActionClick(act.id, act.onClick)}
                      className="btn-primary"
                      style={{
                        width: 'auto',
                        marginTop: 0,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '6px 12px',
                        fontSize: '11px',
                        fontWeight: 700,
                        borderRadius: 'var(--radius-full)',
                        whiteSpace: 'nowrap',
                        opacity: executingId === act.id ? 0.6 : 1
                      }}
                    >
                      {executingId === act.id ? 'İşleniyor...' : act.actionText}
                    </button>
                  ) : act.href ? (
                    <Link
                      href={act.href}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '6px 12px',
                        borderRadius: 'var(--radius-full)',
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        color: 'var(--text-main)',
                        fontSize: '11px',
                        fontWeight: 700,
                        textDecoration: 'none',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      <span>{act.actionText}</span>
                      <ArrowRight size={12} />
                    </Link>
                  ) : null}
                </div>
              )}
            </div>
          );

          return content;
        })}
      </div>

      {/* Alt Bilgi */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingTop: '10px',
          borderTop: '1px solid var(--border)',
          fontSize: '11px',
          color: 'var(--text-muted)'
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
          <CheckCircle2 size={13} color="var(--emerald)" />
          <span>Canlı Yaşam Takibi Aktif</span>
        </span>
        <Link
          href="/analytics"
          style={{ color: 'var(--blue)', textDecoration: 'none', fontWeight: 700 }}
        >
          Yaşam Skoru Analitiği →
        </Link>
      </div>
    </div>
  );
}
