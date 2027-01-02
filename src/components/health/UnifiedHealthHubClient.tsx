'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import { ChevronDown, ChevronUp, ScanLine, Microscope } from 'lucide-react';
import SharedLayout from '@/components/layout/SharedLayout';
import HealthSubNav, {
  FamilyMemberItem,
  HealthHubTab,
  UnifiedWaterSummary
} from '@/components/layout/HealthSubNav';
import MacroSummaryCard from '@/components/health/MacroSummaryCard';
import FastingTimerCard from '@/components/health/FastingTimerCard';
import FoodQualityScoreCard from '@/components/health/FoodQualityScoreCard';
import HomeWorkoutTrackerCard from '@/components/health/HomeWorkoutTrackerCard';
import NutrientProfileCard from '@/components/health/NutrientProfileCard';
import WellnessCard from '@/components/health/WellnessCard';
import DailyTrackerCalendarBar from '@/components/wellness/DailyTrackerCalendarBar';
import { SmartScaleTrendDashboard } from '@/components/wellness/SmartScaleTrendDashboard';
const PlateScanModal = dynamic(() => import('@/components/modals/PlateScanModal'), { ssr: false });
const BarcodeScanModal = dynamic(() => import('@/components/modals/BarcodeScanModal'), { ssr: false });
const DietPlanModal = dynamic(() => import('@/components/modals/DietPlanModal'), { ssr: false });
const AddMealModal = dynamic(() => import('@/components/modals/AddMealModal'), { ssr: false });
const EditHealthProfileModal = dynamic(() => import('@/components/modals/EditHealthProfileModal'), { ssr: false });
const AddSupplementModal = dynamic(() => import('@/components/modals/AddSupplementModal'), { ssr: false });
const SmartScaleScanModal = dynamic(
  () => import('@/components/modals/SmartScaleScanModal').then(m => m.SmartScaleScanModal),
  { ssr: false }
);
import PageLoadingState from '@/components/ui/PageLoadingState';
import { getTodayTurkeyDate } from '@/lib/date-utils';

export interface UnifiedHealthHubClientProps {
  initialTab?: HealthHubTab;
  isBoostRoute?: boolean;
}

function parseTabParam(raw: string | null): HealthHubTab | null {
  if (raw === 'nutrition' || raw === 'wellness' || raw === 'body') {
    return raw;
  }
  return null;
}

type MacroSummaryProps = React.ComponentProps<typeof MacroSummaryCard>;
type FastingProps = React.ComponentProps<typeof FastingTimerCard>;
type FoodQualityScans = React.ComponentProps<typeof FoodQualityScoreCard>['scans'];
type WellnessCardProps = React.ComponentProps<typeof WellnessCard>;
type CalendarBarProps = React.ComponentProps<typeof DailyTrackerCalendarBar>;
type ScaleLogsList = React.ComponentProps<typeof SmartScaleTrendDashboard>['logs'];
type EditProfileData = React.ComponentProps<typeof EditHealthProfileModal>['profile'];
type SupplementEditItem = React.ComponentProps<typeof AddSupplementModal>['item'];

interface NutritionTabPayload {
  summary: MacroSummaryProps['summary'];
  meals?: MacroSummaryProps['meals'];
  todayMeals?: MacroSummaryProps['meals'];
  profile?: EditProfileData;
  [key: string]: unknown;
}

interface FastingTabPayload {
  isActive: boolean;
  protocol: string;
  activeSession?: { protocol?: string; start_time?: string } | null;
  elapsedText?: string;
  remainingText?: string;
  progressPercent?: number;
  currentPhase?: string;
  phaseColor?: string;
  phaseDescription?: string;
  startTime?: string;
  targetEndTime?: string;
  [key: string]: unknown;
}

interface WellnessTabPayload {
  supplements?: WellnessCardProps['supplements'];
  todayMood?: WellnessCardProps['todayMood'];
  todaySleep?: WellnessCardProps['todaySleep'];
  todayWater?: WellnessCardProps['todayWater'];
  moodHistory?: WellnessCardProps['moodHistory'];
  sleepHistory?: WellnessCardProps['sleepHistory'];
  waterHistory?: WellnessCardProps['waterHistory'];
  aiInsight?: WellnessCardProps['aiInsight'];
  isToday?: boolean;
  calendarHistory?: CalendarBarProps['calendarHistory'];
  scaleLogs?: Array<{ id: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

export default function UnifiedHealthHubClient({
  initialTab = 'nutrition',
  isBoostRoute = false
}: UnifiedHealthHubClientProps) {
  const [activeTab, setActiveTab] = useState<HealthHubTab>(initialTab);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayTurkeyDate());
  const [members, setMembers] = useState<FamilyMemberItem[]>([]);

  // Ortak Hızlı Su Durumu (Bugün için tüm sekmelerde senkron)
  const [waterData, setWaterData] = useState<UnifiedWaterSummary | null>(null);
  const [waterUpdating, setWaterUpdating] = useState(false);

  // Sekme 1: Beslenme & Oruç verileri
  const [nutritionData, setNutritionData] = useState<NutritionTabPayload | null>(null);
  const [fastingData, setFastingData] = useState<(FastingProps['fastingData'] & FastingTabPayload) | null>(null);
  const [foodScanData, setFoodScanData] = useState<FoodQualityScans>([]);
  const [nutritionLoadedKey, setNutritionLoadedKey] = useState<string | null>(null);
  const [nutritionLoading, setNutritionLoading] = useState(false);
  const [isLabSectionOpen, setIsLabSectionOpen] = useState(false);

  // Sekme 2: Rutin, Uyku & Takviye verileri
  const [wellnessData, setWellnessData] = useState<WellnessTabPayload | null>(null);
  const [wellnessLoadedKey, setWellnessLoadedKey] = useState<string | null>(null);
  const [wellnessLoading, setWellnessLoading] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  // Sekme 3: Antrenman & Vücut (Akıllı Tartı) verileri
  const [scaleLogs, setScaleLogs] = useState<ScaleLogsList>([]);
  const [scaleProfile, setScaleProfile] = useState<{
    gender: 'male' | 'female' | null;
    height_cm: number | null;
    age_years: number | null;
  }>({ gender: null, height_cm: null, age_years: null });
  const [scaleLoadedKey, setScaleLoadedKey] = useState<string | null>(null);
  const [scaleLoading, setScaleLoading] = useState(false);

  // İlk yükleme, hata & bildirim
  const [initialBootLoading, setInitialBootLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Modallar
  const [isPlateScanOpen, setIsPlateScanOpen] = useState(false);
  const [isBarcodeScanOpen, setIsBarcodeScanOpen] = useState(false);
  const [isDietOpen, setIsDietOpen] = useState(false);
  const [isAddMealOpen, setIsAddMealOpen] = useState(false);
  const [defaultMealType, setDefaultMealType] = useState<string | undefined>(undefined);
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isSuppOpen, setIsSuppOpen] = useState(false);
  const [suppEditItem, setSuppEditItem] = useState<SupplementEditItem>(null);
  const [isScaleModalOpen, setIsScaleModalOpen] = useState(false);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 3200);
  }, []);

  // URL parametrelerini (?tab=..., ?strava=...) istemci açılışında oku
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const paramTab = parseTabParam(params.get('tab'));
    const stravaStatus = params.get('strava');
    const stravaError = params.get('strava_error');

    if (stravaStatus === 'connected') {
      setActiveTab('body');
      showToast('🚴 Strava hesabı başarıyla bağlandı!');
    } else if (stravaError) {
      setActiveTab('body');
      showToast(`⚠️ Strava bağlantısı tamamlanamadı (${stravaError}).`);
    } else if (paramTab) {
      setActiveTab(paramTab);
    }
  }, [showToast]);

  // Sekme değiştir (sayfa yenilemeden + URL senkron)
  const handleSelectTab = useCallback((nextTab: HealthHubTab) => {
    setActiveTab(nextTab);
    setFetchError(null);
    if (typeof window !== 'undefined' && window.location.pathname === '/health') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', nextTab);
      url.searchParams.delete('strava');
      url.searchParams.delete('strava_error');
      window.history.replaceState(null, '', `${url.pathname}?${url.searchParams.toString()}`);
    }
  }, []);

  // Aile üyelerini tek sefer yükle
  useEffect(() => {
    let active = true;
    fetch('/api/family-members')
      .then(res => res.json())
      .then(json => {
        if (active && json?.success && Array.isArray(json.data)) {
          setMembers(json.data);
        }
      })
      .catch(() => {
        // sessizce geç
      });
    return () => {
      active = false;
    };
  }, []);

  // Ortak bugünkü su verisini çek
  const fetchTodayWater = useCallback(async (memberId: string | null) => {
    try {
      const q = memberId ? `?member_id=${encodeURIComponent(memberId)}` : '';
      const res = await fetch(`/api/health/water${q}`);
      const json = await res.json();
      if (res.ok && json?.success && json.data) {
        setWaterData({
          consumed_ml: Number(json.data.consumed_ml || 0),
          target_ml: Number(json.data.target_ml || 2500),
          percentage: Number(json.data.percentage || 0)
        });
      }
    } catch {
      // sessizce geç
    }
  }, []);

  // Sekme 1 verisi (Beslenme & Oruç)
  const fetchNutritionTab = useCallback(async (memberId: string | null, force = false) => {
    const key = memberId || 'self';
    if (!force && nutritionLoadedKey === key) return;
    setNutritionLoading(true);
    setFetchError(null);
    try {
      const q = memberId ? `?member_id=${encodeURIComponent(memberId)}` : '';
      const [nutRes, fastRes, scanRes] = await Promise.all([
        fetch(`/api/health/nutrition${q}`),
        fetch(`/api/health/fasting${q}`),
        fetch(`/api/health/scan-food${q}`)
      ]);
      const [nutJ, fastJ, scanJ] = await Promise.all([
        nutRes.json(),
        fastRes.json(),
        scanRes.json()
      ]);

      if (!nutRes.ok || !nutJ?.success) {
        setFetchError(nutJ?.error || 'Beslenme verileri yüklenemedi.');
      } else {
        setNutritionData(nutJ.data);
      }
      if (fastRes.ok && fastJ?.success) setFastingData(fastJ.data);
      if (scanRes.ok && scanJ?.success) setFoodScanData(scanJ.data || []);
      setNutritionLoadedKey(key);
    } catch (err) {
      console.error('Health nutrition fetch error:', err);
      setFetchError('Sağlık verileri alınırken bağlantı hatası oluştu.');
    } finally {
      setNutritionLoading(false);
      setInitialBootLoading(false);
    }
  }, [nutritionLoadedKey]);

  // Sekme 2 verisi (Rutin, Uyku & Takviye)
  const fetchWellnessTab = useCallback(async (memberId: string | null, dateStr: string, force = false) => {
    const key = `${memberId || 'self'}::${dateStr}`;
    if (!force && wellnessLoadedKey === key) return;
    setWellnessLoading(true);
    setFetchError(null);
    try {
      const params = new URLSearchParams();
      if (dateStr) params.set('date', dateStr);
      if (memberId) params.set('member_id', memberId);
      const q = params.toString() ? `?${params.toString()}` : '';

      const res = await fetch(`/api/wellness${q}`);
      const json = await res.json();
      if (res.ok && json?.success) {
        setWellnessData(json.data);
        setWellnessLoadedKey(key);

        // Eğer bugün seçiliyse üst su barını da senkronize et
        if (dateStr === getTodayTurkeyDate() && json.data?.todayWater) {
          const consumed = Number(json.data.todayWater.amount_ml || 0);
          const target = Number(json.data.todayWater.goal_ml || 2500);
          setWaterData({
            consumed_ml: consumed,
            target_ml: target,
            percentage: target > 0 ? Math.min(100, Math.round((consumed / target) * 100)) : 0
          });
        }
        // Tartı kayıtları + referans profili birlikte gelmişse Body sekmesi önbelleğini ısıt
        if (Array.isArray(json.data?.scaleLogs)) {
          setScaleLogs(json.data.scaleLogs);
          if (json.data?.scaleProfile && typeof json.data.scaleProfile === 'object') {
            setScaleProfile({
              gender: json.data.scaleProfile.gender === 'male' || json.data.scaleProfile.gender === 'female'
                ? json.data.scaleProfile.gender
                : null,
              height_cm: typeof json.data.scaleProfile.height_cm === 'number' ? json.data.scaleProfile.height_cm : null,
              age_years: typeof json.data.scaleProfile.age_years === 'number' ? json.data.scaleProfile.age_years : null
            });
            setScaleLoadedKey(memberId || 'self');
          }
        }
      } else {
        setFetchError(json?.error || 'Wellness verileri yüklenemedi.');
      }
    } catch (err) {
      console.error('Wellness tab fetch error:', err);
      setFetchError('Wellness verileri alınırken bağlantı hatası oluştu.');
    } finally {
      setWellnessLoading(false);
      setInitialBootLoading(false);
    }
  }, [wellnessLoadedKey]);

  // Sekme 3 verisi (Akıllı Tartı kayıtları — Antrenman kartı kendi state'ini yönetir)
  const fetchBodyTab = useCallback(async (memberId: string | null, force = false) => {
    const key = memberId || 'self';
    if (!force && scaleLoadedKey === key) {
      setInitialBootLoading(false);
      return;
    }
    setScaleLoading(true);
    setFetchError(null);
    try {
      const q = memberId ? `?member_id=${encodeURIComponent(memberId)}` : '';
      const res = await fetch(`/api/wellness/scale-logs${q}`);
      const json = await res.json();
      if (res.ok && json?.success) {
        setScaleLogs(Array.isArray(json.data) ? json.data : []);
        if (json.profile && typeof json.profile === 'object') {
          setScaleProfile({
            gender: json.profile.gender === 'male' || json.profile.gender === 'female' ? json.profile.gender : null,
            height_cm: typeof json.profile.height_cm === 'number' ? json.profile.height_cm : null,
            age_years: typeof json.profile.age_years === 'number' ? json.profile.age_years : null
          });
        }
        setScaleLoadedKey(key);
      } else {
        setFetchError(json?.error || 'Akıllı tartı verileri yüklenemedi.');
      }
    } catch (err) {
      console.error('Scale logs fetch error:', err);
      setFetchError('Tartı verileri alınırken bağlantı hatası oluştu.');
    } finally {
      setScaleLoading(false);
      setInitialBootLoading(false);
    }
  }, [scaleLoadedKey]);

  // Üye değişince bugünkü su özetini tazele
  useEffect(() => {
    void fetchTodayWater(selectedMemberId);
  }, [selectedMemberId, fetchTodayWater]);

  // Aktif sekmeye göre yalnızca ilgili veriyi tembel (lazy) yükle
  useEffect(() => {
    if (activeTab === 'nutrition') {
      void fetchNutritionTab(selectedMemberId);
    } else if (activeTab === 'wellness') {
      void fetchWellnessTab(selectedMemberId, selectedDate);
    } else if (activeTab === 'body') {
      void fetchBodyTab(selectedMemberId);
    }
  }, [activeTab, selectedMemberId, selectedDate, fetchNutritionTab, fetchWellnessTab, fetchBodyTab]);

  // Küresel yenileme dinleyicisi (SharedLayout hızlı işlemleri vb.)
  useEffect(() => {
    const handleRefresh = () => {
      void fetchTodayWater(selectedMemberId);
      if (activeTab === 'nutrition') {
        void fetchNutritionTab(selectedMemberId, true);
      } else if (activeTab === 'wellness') {
        void fetchWellnessTab(selectedMemberId, selectedDate, true);
      } else if (activeTab === 'body') {
        void fetchBodyTab(selectedMemberId, true);
      }
    };
    window.addEventListener('singularity-refresh', handleRefresh);
    return () => window.removeEventListener('singularity-refresh', handleRefresh);
  }, [activeTab, selectedMemberId, selectedDate, fetchTodayWater, fetchNutritionTab, fetchWellnessTab, fetchBodyTab]);

  // Gece yarısı gün devri (TR saati)
  useEffect(() => {
    let lastTrackedToday = getTodayTurkeyDate();
    const checkDateRollover = () => {
      const currentToday = getTodayTurkeyDate();
      if (currentToday !== lastTrackedToday) {
        lastTrackedToday = currentToday;
        setSelectedDate(currentToday);
        setNutritionLoadedKey(null);
        setWellnessLoadedKey(null);
      }
    };
    const interval = setInterval(checkDateRollover, 30000);
    return () => clearInterval(interval);
  }, []);

  // Üye seçildiğinde tüm sekme önbellek anahtarlarını sıfırlamadan sadece yeni üye anahtarıyla çeker
  const handleSelectMember = (memberId: string | null) => {
    setSelectedMemberId(memberId);
  };

  // Ortak Hızlı Su Güncelleme (+250 / +500 / -250)
  const handleQuickWaterDelta = async (deltaMl: number) => {
    if (waterUpdating) return;
    setWaterUpdating(true);
    try {
      const today = getTodayTurkeyDate();
      const currentConsumed = waterData?.consumed_ml ?? 0;
      const currentTarget = waterData?.target_ml ?? 2500;

      if (deltaMl < 0) {
        const nextAmount = Math.max(0, currentConsumed + deltaMl);
        const res = await fetch('/api/wellness', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'log_water',
            amount_ml: nextAmount,
            goal_ml: currentTarget,
            date: today,
            member_id: selectedMemberId
          })
        });
        const json = await res.json();
        if (res.ok && json.success) {
          const pct = currentTarget > 0 ? Math.min(100, Math.round((nextAmount / currentTarget) * 100)) : 0;
          setWaterData({ consumed_ml: nextAmount, target_ml: currentTarget, percentage: pct });
          if (selectedDate === today) {
            setWellnessData((prev) =>
              prev ? { ...prev, todayWater: { amount_ml: nextAmount, goal_ml: currentTarget } } : prev
            );
          }
          showToast(`💧 Su tüketimi ${nextAmount} ml olarak güncellendi.`);
        } else {
          showToast(`⚠️ ${json.error || 'Su kaydı güncellenemedi.'}`);
        }
      } else {
        const res = await fetch('/api/health/water', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amount_ml: deltaMl, member_id: selectedMemberId })
        });
        const json = await res.json();
        if (res.ok && json.success) {
          const consumed = Number(json.consumed_ml ?? currentConsumed + deltaMl);
          const target = Number(json.target_ml ?? currentTarget);
          const pct = target > 0 ? Math.min(100, Math.round((consumed / target) * 100)) : 0;
          setWaterData({ consumed_ml: consumed, target_ml: target, percentage: pct });
          if (selectedDate === today) {
            setWellnessData((prev) =>
              prev ? { ...prev, todayWater: { amount_ml: consumed, goal_ml: target } } : prev
            );
          }
          showToast(json.message || `💧 +${deltaMl} ml su kaydedildi.`);
        } else {
          showToast(`⚠️ ${json.error || 'Su kaydı eklenemedi.'}`);
        }
      }
    } catch {
      showToast('⚠️ Su kaydı güncellenirken bağlantı hatası oluştu.');
    } finally {
      setWaterUpdating(false);
    }
  };

  const handleUpdateWaterGoal = async (newGoalMl: number) => {
    try {
      const res = await fetch('/api/health/water', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_target', target_ml: newGoalMl, member_id: selectedMemberId })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        const target = Number(json.target_ml ?? newGoalMl);
        const consumed = waterData?.consumed_ml ?? 0;
        const pct = target > 0 ? Math.min(100, Math.round((consumed / target) * 100)) : 0;
        setWaterData({ consumed_ml: consumed, target_ml: target, percentage: pct });
        setWellnessData((prev) =>
          prev ? { ...prev, todayWater: { ...(prev.todayWater || { amount_ml: consumed }), goal_ml: target } } : prev
        );
        showToast(json.message || `🎯 Günlük su hedefi ${target} ml olarak güncellendi.`);
      } else {
        showToast(`⚠️ ${json.error || 'Su hedefi güncellenemedi.'}`);
      }
    } catch {
      showToast('⚠️ Su hedefi kaydedilirken bağlantı hatası oluştu.');
    }
  };

  // Beslenme / Oruç aksiyonları
  const handleToggleFasting = async (action: 'start' | 'end', protocol: string = '16:8') => {
    try {
      const res = await fetch('/api/health/fasting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, protocol, member_id: selectedMemberId })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(json.message || '⏱️ Oruç durumu güncellendi.');
        void fetchNutritionTab(selectedMemberId, true);
      } else {
        showToast(`⚠️ ${json.error || 'Oruç işlemi güncellenemedi.'}`);
      }
    } catch {
      showToast('⚠️ Oruç işlemi sırasında bağlantı hatası oluştu.');
    }
  };

  const handleDeleteMeal = async (mealId: string) => {
    if (!confirm('Bu öğün kaydını silmek istediğinize emin misiniz?')) return;
    try {
      const res = await fetch(`/api/health/nutrition?id=${mealId}`, { method: 'DELETE' });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast('🗑️ Öğün kaydı başarıyla silindi.');
        void fetchNutritionTab(selectedMemberId, true);
      } else {
        showToast(`⚠️ ${json.error || 'Öğün silinemedi.'}`);
      }
    } catch {
      showToast('⚠️ Öğün silinirken bağlantı hatası oluştu.');
    }
  };

  // Wellness gün sıfırlama
  const handleResetDay = async () => {
    setIsResetting(true);
    try {
      const res = await fetch('/api/wellness', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_day', date: selectedDate, member_id: selectedMemberId })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(json.message || 'Günlük rutin takip verileri sıfırlandı.');
        void fetchWellnessTab(selectedMemberId, selectedDate, true);
        if (selectedDate === getTodayTurkeyDate()) {
          void fetchTodayWater(selectedMemberId);
        }
      } else {
        showToast(`⚠️ ${json.error || 'Sıfırlama başarısız oldu.'}`);
      }
    } catch {
      showToast('⚠️ Sıfırlama sırasında bağlantı hatası oluştu.');
    } finally {
      setIsResetting(false);
    }
  };

  // Biyometrik referans profilini (cinsiyet, boy, yaş) veritabanına kaydet
  const handleSaveScaleProfile = async (nextProfile: {
    gender: 'male' | 'female' | null;
    height_cm: number | null;
    age_years: number | null;
  }) => {
    try {
      const res = await fetch('/api/wellness/scale-logs', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          member_id: selectedMemberId,
          gender: nextProfile.gender,
          height_cm: nextProfile.height_cm,
          age_years: nextProfile.age_years
        })
      });
      const json = await res.json();
      if (res.ok && json?.success) {
        if (json.profile) {
          setScaleProfile({
            gender: json.profile.gender === 'male' || json.profile.gender === 'female' ? json.profile.gender : null,
            height_cm: typeof json.profile.height_cm === 'number' ? json.profile.height_cm : null,
            age_years: typeof json.profile.age_years === 'number' ? json.profile.age_years : null
          });
        }
        showToast(json.message || 'Biyometrik referans profili kaydedildi.');
      } else {
        showToast(`⚠️ ${json?.error || 'Referans profili kaydedilemedi.'}`);
      }
    } catch {
      showToast('⚠️ Referans profili kaydedilirken bağlantı hatası oluştu.');
    }
  };

  // Akıllı tartı ölçümü silme
  const handleDeleteScaleLog = async (logId: string) => {
    if (!confirm('Bu akıllı tartı ölçümünü silmek istediğinize emin misiniz?')) return;
    try {
      const res = await fetch(`/api/wellness/scale-logs?id=${encodeURIComponent(logId)}`, {
        method: 'DELETE'
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(json.message || 'Akıllı tartı ölçümü silindi.');
        void fetchBodyTab(selectedMemberId, true);
        if (wellnessData) {
          setWellnessData((prev) =>
            prev && Array.isArray(prev.scaleLogs)
              ? { ...prev, scaleLogs: prev.scaleLogs.filter((l) => l.id !== logId) }
              : prev
          );
        }
      } else {
        showToast(`⚠️ ${json.error || 'Ölçüm silinemedi.'}`);
      }
    } catch {
      showToast('⚠️ Ölçüm silinirken bağlantı hatası oluştu.');
    }
  };

  // Sekme rozetleri (yüklendiyse canlı özet)
  const suppTotal = wellnessData?.supplements?.total ?? 0;
  const suppTaken = wellnessData?.supplements?.taken ?? 0;
  const tabBadges: Partial<Record<HealthHubTab, string | null>> = {
    nutrition: fastingData?.activeSession ? 'Oruç Aktif' : null,
    wellness: suppTotal > 0 ? `${suppTaken}/${suppTotal}` : null,
    body: scaleLogs.length > 0 ? `${scaleLogs.length}` : null
  };

  if (initialBootLoading) {
    return (
      <SharedLayout>
        <PageLoadingState
          icon={initialTab === 'wellness' ? '✨' : '🧬'}
          title={initialTab === 'wellness' ? 'Sağlık & Yaşam Ritmi Yükleniyor...' : 'Sağlık & Yaşam Merkezi Yükleniyor...'}
          description="Beslenme makroları, günlük rutinler, antrenman ve biyometrik veriler hazırlanıyor"
          color={initialTab === 'wellness' ? '#8B5CF6' : '#EF4444'}
        />
      </SharedLayout>
    );
  }

  return (
    <SharedLayout>
      {toastMsg && (
        <div className="toast-glass" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}

      {/* Üst Başlık & Birleşik Kokpit Navigasyonu */}
      <div style={{ padding: '0 4px 4px' }}>
        <h1 style={{ fontSize: '22px', fontWeight: 900, margin: 0, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
          {isBoostRoute ? '⚡ Sağlık & Günlük Takviye' : '🧬 Sağlık & Yaşam'}
        </h1>
        <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 12px' }}>
          Beslenme, aralıklı oruç, takviye rutinleri, antrenman ve vücut kompozisyonu tek merkezde
        </p>

        <HealthSubNav
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          members={members}
          selectedMemberId={selectedMemberId}
          onSelectMember={handleSelectMember}
          waterSummary={waterData}
          waterUpdating={waterUpdating}
          onQuickWaterDelta={handleQuickWaterDelta}
          onUpdateWaterGoal={handleUpdateWaterGoal}
          tabBadges={tabBadges}
        />
      </div>

      {/* Ortak Hata Şeridi */}
      {fetchError &&
        !((activeTab === 'nutrition' && !nutritionData && !nutritionLoading) ||
          (activeTab === 'wellness' && !wellnessData && !wellnessLoading)) && (
        <div
          role="alert"
          style={{
            marginBottom: '16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '12px 14px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--rose-bg)',
            border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)',
            color: 'var(--rose)',
            fontSize: '12px',
            fontWeight: 700,
            flexWrap: 'wrap'
          }}
        >
          <span>⚠️ {fetchError}</span>
          <button
            type="button"
            onClick={() => {
              if (activeTab === 'nutrition') void fetchNutritionTab(selectedMemberId, true);
              else if (activeTab === 'wellness') void fetchWellnessTab(selectedMemberId, selectedDate, true);
              else void fetchBodyTab(selectedMemberId, true);
            }}
            style={{
              background: 'none',
              border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)',
              borderRadius: '6px',
              padding: '4px 10px',
              fontSize: '11px',
              fontWeight: 700,
              color: 'var(--rose)',
              cursor: 'pointer',
              whiteSpace: 'nowrap'
            }}
          >
            Tekrar Dene
          </button>
        </div>
      )}

      {/* ==================== SEKME 1: BESLENME & ORUÇ ==================== */}
      {activeTab === 'nutrition' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {nutritionLoading && !nutritionData ? (
            <PageLoadingState
              icon="🍽️"
              title="Beslenme & Oruç Verileri Yükleniyor..."
              description="Kalori, makro dengesi ve aralıklı oruç sayacı hazırlanıyor"
              color="#3B82F6"
            />
          ) : !nutritionData && fetchError ? (
            <div className="error-card" role="alert">
              <div className="error-icon">⚠️</div>
              <div className="error-title">Beslenme verileri yüklenemedi</div>
              <div className="error-desc">{fetchError}</div>
              <button
                type="button"
                className="btn-retry"
                onClick={() => void fetchNutritionTab(selectedMemberId, true)}
              >
                🔄 Tekrar Dene
              </button>
            </div>
          ) : (
            <>
              <div className="health-bento-grid">
                {nutritionData && (
                  <MacroSummaryCard
                    summary={nutritionData.summary}
                    meals={nutritionData.meals || []}
                    waterData={waterData || undefined}
                    hideWaterBar={true}
                    onOpenPlateScan={() => setIsPlateScanOpen(true)}
                    onOpenDietModal={() => setIsDietOpen(true)}
                    onOpenAddMeal={(mealType) => {
                      setDefaultMealType(mealType);
                      setIsAddMealOpen(true);
                    }}
                    onOpenEditProfile={() => setIsEditProfileOpen(true)}
                    onAddWater={(amount) => void handleQuickWaterDelta(amount)}
                    onDeleteMeal={handleDeleteMeal}
                  />
                )}

                {fastingData && (
                  <FastingTimerCard
                    fastingData={fastingData}
                    memberId={selectedMemberId}
                    onToggleFasting={handleToggleFasting}
                  />
                )}
              </div>

              {/* Katlanabilir İkincil Alan: Gıda Kalitesi & 360° Vitamin Laboratuvarı */}
              <div
                className="card"
                style={{
                  padding: '12px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: isLabSectionOpen ? '16px' : '0'
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '10px'
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setIsLabSectionOpen(prev => !prev)}
                    aria-expanded={isLabSectionOpen}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '10px',
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      textAlign: 'left',
                      flex: '1 1 240px',
                      minWidth: 0
                    }}
                  >
                    <div
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '8px',
                        backgroundColor: 'var(--emerald-bg)',
                        color: 'var(--emerald)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                      }}
                    >
                      <Microscope size={17} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)' }}>
                        Gıda Kalitesi &amp; 360° Vitamin Laboratuvarı
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        TÜRKOMP/USDA mikro besin sorgulama ve paketli gıda barkod karnesi ({foodScanData.length} tarama)
                      </div>
                    </div>
                  </button>

                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => setIsBarcodeScanOpen(true)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '6px 10px',
                        fontSize: '11px',
                        fontWeight: 800,
                        borderRadius: '8px',
                        border: '1px solid color-mix(in oklab, var(--blue) 30%, transparent)',
                        backgroundColor: 'var(--blue-bg)',
                        color: 'var(--blue)',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      <ScanLine size={13} />
                      <span>Barkod Tara</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsLabSectionOpen(prev => !prev)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '6px 10px',
                        fontSize: '11px',
                        fontWeight: 700,
                        borderRadius: '8px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'var(--surface-subtle)',
                        color: 'var(--text-main)',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      <span>{isLabSectionOpen ? 'Gizle' : 'Aç'}</span>
                      {isLabSectionOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>
                  </div>
                </div>

                {isLabSectionOpen && (
                  <div className="health-bento-grid">
                    <NutrientProfileCard memberId={selectedMemberId} />
                    <FoodQualityScoreCard
                      scans={foodScanData}
                      memberId={selectedMemberId}
                      onOpenBarcodeScan={() => setIsBarcodeScanOpen(true)}
                      onRefresh={() => void fetchNutritionTab(selectedMemberId, true)}
                    />
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== SEKME 2: RUTİN, UYKU & TAKVİYE ==================== */}
      {activeTab === 'wellness' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <DailyTrackerCalendarBar
            selectedDate={selectedDate}
            onSelectDate={(dateStr) => setSelectedDate(dateStr)}
            calendarHistory={wellnessData?.calendarHistory}
            onResetDay={handleResetDay}
            isResetting={isResetting}
          />

          {wellnessLoading && !wellnessData ? (
            <PageLoadingState
              icon="✨"
              title="Rutin & Takviye Verileri Yükleniyor..."
              description="Takviye listesi, uyku döngüsü ve ruh hali kayıtları hazırlanıyor"
              color="#8B5CF6"
            />
          ) : !wellnessData && fetchError ? (
            <div className="error-card" role="alert">
              <div className="error-icon">⚠️</div>
              <div className="error-title">Rutin ve takviye verileri yüklenemedi</div>
              <div className="error-desc">{fetchError}</div>
              <button
                type="button"
                className="btn-retry"
                onClick={() => void fetchWellnessTab(selectedMemberId, selectedDate, true)}
              >
                🔄 Tekrar Dene
              </button>
            </div>
          ) : (
            <WellnessCard
              supplements={wellnessData?.supplements || { morning: [], evening: [], with_meal: [], total: 0, taken: 0, all: [] }}
              todayMood={wellnessData?.todayMood ?? null}
              todaySleep={wellnessData?.todaySleep ?? null}
              todayWater={wellnessData?.todayWater || { amount_ml: waterData?.consumed_ml ?? 0, goal_ml: waterData?.target_ml ?? 2500 }}
              moodHistory={wellnessData?.moodHistory || []}
              sleepHistory={wellnessData?.sleepHistory || []}
              waterHistory={wellnessData?.waterHistory || []}
              aiInsight={wellnessData?.aiInsight}
              selectedDate={selectedDate}
              isToday={wellnessData?.isToday ?? (selectedDate === getTodayTurkeyDate())}
              memberId={selectedMemberId}
              onNotify={showToast}
              onResetDay={handleResetDay}
              onOpenAddSupplement={(item) => {
                setSuppEditItem(
                  item
                    ? {
                        ...item,
                        total_pills: item.total_pills ?? undefined,
                        remaining_pills: item.remaining_pills ?? undefined,
                        notes: item.notes ?? undefined,
                        form_type: item.form_type ?? undefined,
                        unit: item.unit ?? undefined
                      }
                    : null
                );
                setIsSuppOpen(true);
              }}
              onRefresh={() => {
                void fetchWellnessTab(selectedMemberId, selectedDate, true);
                if (selectedDate === getTodayTurkeyDate()) {
                  void fetchTodayWater(selectedMemberId);
                }
              }}
            />
          )}
        </div>
      )}

      {/* ==================== SEKME 3: ANTRENMAN & VÜCUT (TARTI) ==================== */}
      {activeTab === 'body' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <HomeWorkoutTrackerCard memberId={selectedMemberId} />

          {scaleLoading && scaleLogs.length === 0 ? (
            <PageLoadingState
              icon="⚖️"
              title="Akıllı Tartı Trendleri Yükleniyor..."
              description="Vücut kompozisyonu ölçümleri ve BIA grafikleri hazırlanıyor"
              color="#8B5CF6"
            />
          ) : (
            <SmartScaleTrendDashboard
              logs={scaleLogs}
              referenceProfile={scaleProfile}
              onSaveReferenceProfile={handleSaveScaleProfile}
              onOpenScanModal={() => setIsScaleModalOpen(true)}
              onDeleteLog={handleDeleteScaleLog}
            />
          )}
        </div>
      )}

      {/* ==================== TÜM MODALLAR ==================== */}
      <PlateScanModal
        isOpen={isPlateScanOpen}
        memberId={selectedMemberId}
        onClose={() => setIsPlateScanOpen(false)}
        onSuccess={(msg) => {
          void fetchNutritionTab(selectedMemberId, true);
          if (msg) showToast(msg);
        }}
      />

      <BarcodeScanModal
        isOpen={isBarcodeScanOpen}
        memberId={selectedMemberId}
        onClose={() => setIsBarcodeScanOpen(false)}
        onSuccess={(msg) => {
          void fetchNutritionTab(selectedMemberId, true);
          if (msg) showToast(msg);
        }}
      />

      <DietPlanModal
        isOpen={isDietOpen}
        memberId={selectedMemberId}
        onClose={() => setIsDietOpen(false)}
        onSuccess={(msg) => {
          void fetchNutritionTab(selectedMemberId, true);
          if (msg) showToast(msg);
        }}
      />

      <AddMealModal
        isOpen={isAddMealOpen}
        memberId={selectedMemberId}
        initialMealType={defaultMealType}
        onClose={() => {
          setIsAddMealOpen(false);
          setDefaultMealType(undefined);
        }}
        onSuccess={(msg) => {
          void fetchNutritionTab(selectedMemberId, true);
          if (msg) showToast(msg);
        }}
      />

      <EditHealthProfileModal
        isOpen={isEditProfileOpen}
        memberId={selectedMemberId}
        memberName={selectedMemberId ? members.find(m => m.id === selectedMemberId)?.name || null : null}
        profile={nutritionData?.profile || nutritionData?.summary?.targets}
        onClose={() => setIsEditProfileOpen(false)}
        onSuccess={(msg) => {
          void fetchNutritionTab(selectedMemberId, true);
          void fetchTodayWater(selectedMemberId);
          if (msg) showToast(msg);
        }}
      />

      <AddSupplementModal
        isOpen={isSuppOpen}
        item={suppEditItem}
        memberId={selectedMemberId}
        onClose={() => {
          setIsSuppOpen(false);
          setSuppEditItem(null);
        }}
        onSuccess={(msg) => {
          void fetchWellnessTab(selectedMemberId, selectedDate, true);
          if (msg) showToast(msg);
        }}
      />

      <SmartScaleScanModal
        isOpen={isScaleModalOpen}
        memberId={selectedMemberId}
        onClose={() => setIsScaleModalOpen(false)}
        onSuccess={(msg) => {
          void fetchBodyTab(selectedMemberId, true);
          if (wellnessData) {
            void fetchWellnessTab(selectedMemberId, selectedDate, true);
          }
          if (msg) showToast(msg);
        }}
      />
    </SharedLayout>
  );
}
