'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import {
  CheckSquare,
  Calendar as CalendarIcon,
  Repeat,
  Timer,
  Pause,
  CheckCircle2,
  RefreshCw,
  X
} from 'lucide-react';
import SharedLayout from '@/components/layout/SharedLayout';
import TasksClient from '@/components/tasks/TasksClient';
import PageLoadingState from '@/components/ui/PageLoadingState';
import FocusCountdownTicker from '@/components/tasks/FocusCountdownTicker';
import type { TaskItem } from '@/lib/tasks-engine';

const CalendarClient = dynamic(() => import('@/components/calendar/CalendarClient'), {
  loading: () => (
    <PageLoadingState
      icon="🕒"
      title="Zaman Bloklama Yükleniyor..."
      description="Günlük ve haftalık saatlik ajanda hazırlanıyor"
      color="#6366F1"
    />
  )
});

const HabitsClient = dynamic(() => import('@/components/habits/HabitsClient'), {
  loading: () => (
    <PageLoadingState
      icon="🔁"
      title="Alışkanlık Motoru Yükleniyor..."
      description="Günlük rutinler ve esnek haftalık kotalar hazırlanıyor"
      color="#10B981"
    />
  )
});

export type PlanningHubTab = 'tasks' | 'calendar' | 'habits';

export interface UnifiedPlanningHubClientProps {
  initialTab?: PlanningHubTab;
}

function parsePlanningTab(raw: string | null): PlanningHubTab | null {
  if (raw === 'tasks' || raw === 'calendar' || raw === 'habits') return raw;
  return null;
}

const TAB_ITEMS: Array<{
  key: PlanningHubTab;
  label: string;
  icon: typeof CheckSquare;
  activeColor: string;
}> = [
  { key: 'tasks', label: 'Görevler & Odak', icon: CheckSquare, activeColor: 'var(--amber)' },
  { key: 'calendar', label: 'Zaman Bloklama', icon: CalendarIcon, activeColor: 'var(--indigo)' },
  { key: 'habits', label: 'Alışkanlıklar', icon: Repeat, activeColor: 'var(--emerald)' }
];

export default function UnifiedPlanningHubClient({
  initialTab = 'tasks'
}: UnifiedPlanningHubClientProps) {
  const [activeTab, setActiveTab] = useState<PlanningHubTab>(initialTab);
  const [tasksData, setTasksData] = useState<{ tasks?: TaskItem[]; [key: string]: unknown } | null>(null);
  const [tasksLoading, setTasksLoading] = useState(initialTab === 'tasks');
  const [tasksLoadedOnce, setTasksLoadedOnce] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [focusBusy, setFocusBusy] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 3000);
  }, []);

  // URL ?tab= senkronizasyonu (açılışta)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const paramTab = parsePlanningTab(params.get('tab'));
    if (paramTab) {
      setActiveTab(paramTab);
    }
  }, []);

  const handleSelectTab = useCallback((nextTab: PlanningHubTab) => {
    setActiveTab(nextTab);
    if (
      typeof window !== 'undefined' &&
      (window.location.pathname === '/tasks' ||
        window.location.pathname === '/calendar' ||
        window.location.pathname === '/habits')
    ) {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', nextTab);
      window.history.replaceState(null, '', `${url.pathname}?${url.searchParams.toString()}`);
    }
  }, []);

  const fetchTasksData = useCallback(async (silent = false) => {
    if (!silent) setTasksLoading(true);
    try {
      setFetchError(null);
      const res = await fetch('/api/tasks');
      const json = await res.json();
      if (res.ok && json?.success) {
        setTasksData(json.data);
        setTasksLoadedOnce(true);
      } else {
        setFetchError(json?.error || 'Görevler yüklenirken bir hata oluştu.');
      }
    } catch (err) {
      console.error('UnifiedPlanningHub fetch tasks error:', err);
      setFetchError('Görev verilerine ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
    } finally {
      setTasksLoading(false);
    }
  }, []);

  // İlk yükleme: Görevler sekmesindeyse normal yükle, diğer sekmelerde aktif odak şeridini yakalamak için arka planda sessiz çek
  useEffect(() => {
    if (!tasksLoadedOnce) {
      void fetchTasksData(activeTab !== 'tasks');
    }
  }, [activeTab, tasksLoadedOnce, fetchTasksData]);

  // Global yenileme ve odak değişikliği dinleyicileri
  useEffect(() => {
    const onRefresh = () => void fetchTasksData(true);
    const onFocusChanged = () => void fetchTasksData(true);
    window.addEventListener('singularity-refresh', onRefresh);
    window.addEventListener('singularity-focus-changed', onFocusChanged);
    return () => {
      window.removeEventListener('singularity-refresh', onRefresh);
      window.removeEventListener('singularity-focus-changed', onFocusChanged);
    };
  }, [fetchTasksData]);

  // Aktif odak (Pomodoro) görevini tespit et
  const activeFocusTask: TaskItem | null = useMemo(() => {
    const list: TaskItem[] = tasksData?.tasks || [];
    return (
      list.find((t) => t.status === 'in_progress' && Boolean(t.focus_started_at)) ||
      null
    );
  }, [tasksData]);

  const handleGlobalFocusAction = async (action: 'pause_focus' | 'complete_focus') => {
    if (!activeFocusTask || focusBusy) return;
    setFocusBusy(true);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, task_id: activeFocusTask.id })
      });
      const json = await res.json();
      if (res.ok && json?.success) {
        showToast(
          action === 'complete_focus'
            ? `✅ "${activeFocusTask.title}" odak oturumu tamamlandı!`
            : `⏸ "${activeFocusTask.title}" odak sayacı duraklatıldı.`
        );
        await fetchTasksData(true);
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
      } else {
        showToast(json?.error || 'Odak durumu güncellenemedi.');
      }
    } catch {
      showToast('Bağlantı hatası oluştu.');
    } finally {
      setFocusBusy(false);
    }
  };

  return (
    <SharedLayout>
      {toastMsg && (
        <div className="toast-glass" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}

      {/* Üst Başlık */}
      <div
        style={{
          padding: '0 4px 10px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px'
        }}
      >
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 900, margin: 0, letterSpacing: '-0.5px', color: 'var(--text-main)' }}>
            🎯 Planlama &amp; İcra Merkezi
          </h1>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '3px 0 0' }}>
            Günün 3 Odağı (MIT), saatlik zaman bloklama ve esnek alışkanlık zincirleri tek çalışma alanında
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void fetchTasksData(false);
            window.dispatchEvent(new CustomEvent('singularity-refresh'));
          }}
          className="btn-subtle"
          style={{
            fontSize: '12px',
            fontWeight: 700,
            padding: '7px 11px',
            borderRadius: 'var(--radius-md)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            border: '1px solid var(--border)'
          }}
          title="Verileri Yenile"
        >
          <RefreshCw size={13} />
          <span className="hidden-mobile">Yenile</span>
        </button>
      </div>

      {/* Yapışkan 3'lü Sekme Barı & Sekmeler Üstü Aktif Odak Şeridi */}
      <div
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 25,
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          backgroundColor: 'var(--glass-surface)',
          borderBottom: '1px solid var(--border)',
          margin: '0 -16px 16px',
          padding: '10px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px'
        }}
      >
        <div
          role="tablist"
          aria-label="Planlama ve İcra Sekmeleri"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '3px',
            backgroundColor: 'var(--surface-subtle)',
            padding: '3px',
            borderRadius: '10px',
            border: '1px solid var(--border)',
            width: 'fit-content',
            maxWidth: '100%'
          }}
        >
          {TAB_ITEMS.map((tab) => {
            const isActive = activeTab === tab.key;
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectTab(tab.key)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 12px',
                  fontSize: '12px',
                  fontWeight: 800,
                  borderRadius: '7px',
                  border: isActive ? '1px solid var(--border)' : '1px solid transparent',
                  backgroundColor: isActive ? 'var(--surface)' : 'transparent',
                  color: isActive ? tab.activeColor : 'var(--text-muted)',
                  boxShadow: 'none',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  transition: 'all 0.15s ease'
                }}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Sekmeler Üstü Sabit Aktif Odak (Pomodoro) Şeridi */}
        {activeFocusTask && (
          <div
            role="region"
            aria-label="Aktif Odak Sayacı"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
              padding: '8px 12px',
              borderRadius: '10px',
              background: 'var(--surface-subtle)',
              border: '1px solid color-mix(in oklab, var(--emerald) 30%, transparent)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: '1 1 200px' }}>
              <Timer
                size={16}
                style={{
                  color: 'var(--emerald)',
                  flexShrink: 0
                }}
              />
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: 800,
                  color: 'var(--text-main)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
              >
                Aktif Odak: {activeFocusTask.title}
              </span>
              <FocusCountdownTicker task={activeFocusTask} variant="pill" />
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
              <button
                type="button"
                disabled={focusBusy}
                onClick={() => void handleGlobalFocusAction('complete_focus')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '5px 10px',
                  fontSize: '11px',
                  fontWeight: 800,
                  borderRadius: '7px',
                  border: 'none',
                  backgroundColor: 'var(--primary)',
                  color: 'var(--primary-contrast)',
                  boxShadow: 'none',
                  cursor: focusBusy ? 'wait' : 'pointer',
                  whiteSpace: 'nowrap'
                }}
              >
                <CheckCircle2 size={13} />
                <span>Tamamla</span>
              </button>
              <button
                type="button"
                disabled={focusBusy}
                onClick={() => void handleGlobalFocusAction('pause_focus')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '5px 10px',
                  fontSize: '11px',
                  fontWeight: 700,
                  borderRadius: '7px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--text-main)',
                  cursor: focusBusy ? 'wait' : 'pointer',
                  whiteSpace: 'nowrap'
                }}
              >
                <Pause size={13} />
                <span>Duraklat</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ==================== SEKME 1: GÖREVLER & ODAK ==================== */}
      {activeTab === 'tasks' && (
        <>
          {tasksLoading && !tasksData ? (
            <PageLoadingState
              icon="🎯"
              title="Görevler & Odak Merkezi Yükleniyor..."
              description="Günün 3 Odağı (MIT), alt görevler, periyodik işler ve sistem köprüsü taranıyor"
              color="#F59E0B"
            />
          ) : fetchError && !tasksData ? (
            <div className="error-card" style={{ margin: '12px 0' }}>
              <div className="error-icon">⚠️</div>
              <div className="error-title">Görevler Yüklenemedi</div>
              <div className="error-desc">{fetchError}</div>
              <button
                type="button"
                className="btn-retry"
                onClick={() => void fetchTasksData(false)}
              >
                🔄 Yeniden Dene
              </button>
            </div>
          ) : (
            <>
              {fetchError && (
                <div
                  className="card"
                  role="alert"
                  style={{
                    marginBottom: '12px',
                    padding: '10px 14px',
                    borderColor: 'color-mix(in oklab, var(--rose) 30%, transparent)',
                    background: 'var(--rose-bg)',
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
                      onClick={() => void fetchTasksData(false)}
                      className="btn-subtle"
                      style={{
                        padding: '5px 10px',
                        fontSize: '11px',
                        fontWeight: 800,
                        borderRadius: '6px',
                        border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)',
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
              <TasksClient
                initialData={tasksData}
                onRefresh={() => fetchTasksData(true)}
              />
            </>
          )}
        </>
      )}

      {/* ==================== SEKME 2: ZAMAN BLOKLAMA ==================== */}
      {activeTab === 'calendar' && <CalendarClient embedded={true} />}

      {/* ==================== SEKME 3: ALIŞKANLIKLAR ==================== */}
      {activeTab === 'habits' && <HabitsClient embedded={true} />}
    </SharedLayout>
  );
}
