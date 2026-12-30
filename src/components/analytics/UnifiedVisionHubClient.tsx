'use client';

import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { BarChart3, Target, RefreshCw } from 'lucide-react';
import SharedLayout from '@/components/layout/SharedLayout';
import HolisticScoreCard from '@/components/analytics/HolisticScoreCard';
import FireAnalyticsCard from '@/components/analytics/FireAnalyticsCard';
import LifeCalendarHeatmap from '@/components/analytics/LifeCalendarHeatmap';
import PageLoadingState from '@/components/ui/PageLoadingState';

const OkrClient = dynamic(() => import('@/components/okr/OkrClient'), {
  loading: () => (
    <PageLoadingState
      icon="🎯"
      title="OKR & Yaşam Vizyonu Yükleniyor..."
      description="Çeyreklik hedefler, anahtar sonuçlar ve check-in geçmişi hazırlanıyor"
      color="#10B981"
    />
  )
});

export type VisionHubTab = 'analytics' | 'okr';

export interface UnifiedVisionHubClientProps {
  initialTab?: VisionHubTab;
}

function parseVisionTab(raw: string | null): VisionHubTab | null {
  if (raw === 'analytics' || raw === 'okr') return raw;
  return null;
}

const TAB_ITEMS: Array<{
  key: VisionHubTab;
  label: string;
  icon: typeof BarChart3;
  activeColor: string;
}> = [
  { key: 'analytics', label: 'Yaşam Skoru & FIRE', icon: BarChart3, activeColor: '#8B5CF6' },
  { key: 'okr', label: 'OKR & Çeyrek Vizyonu', icon: Target, activeColor: '#10B981' }
];

interface AnalyticsPayload {
  holisticScore?: React.ComponentProps<typeof HolisticScoreCard>['scoreData'];
  fireMetrics?: React.ComponentProps<typeof FireAnalyticsCard>['fireMetrics'];
  inflationMetrics?: React.ComponentProps<typeof FireAnalyticsCard>['inflationMetrics'];
  [key: string]: unknown;
}

export default function UnifiedVisionHubClient({
  initialTab = 'analytics'
}: UnifiedVisionHubClientProps) {
  const [activeTab, setActiveTab] = useState<VisionHubTab>(initialTab);
  const [analyticsData, setAnalyticsData] = useState<AnalyticsPayload | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(initialTab === 'analytics');
  const [analyticsLoadedOnce, setAnalyticsLoadedOnce] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const paramTab = parseVisionTab(params.get('tab'));
    if (paramTab) {
      setActiveTab(paramTab);
    }
  }, []);

  const handleSelectTab = useCallback((nextTab: VisionHubTab) => {
    setActiveTab(nextTab);
    if (
      typeof window !== 'undefined' &&
      (window.location.pathname === '/analytics' || window.location.pathname === '/okr')
    ) {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', nextTab);
      window.history.replaceState(null, '', `${url.pathname}?${url.searchParams.toString()}`);
    }
  }, []);

  const fetchAnalytics = useCallback(async (force = false) => {
    if (!force && analyticsLoadedOnce) return;
    setAnalyticsLoading(true);
    setFetchError(null);
    try {
      const res = await fetch('/api/analytics');
      const json = await res.json();
      if (res.ok && json?.success) {
        setAnalyticsData(json.data);
        setAnalyticsLoadedOnce(true);
      } else {
        setFetchError(json?.error || 'Analitik verileri yüklenemedi.');
      }
    } catch (err: unknown) {
      console.error('UnifiedVisionHub analytics fetch error:', err);
      setFetchError(err instanceof Error && err.message ? err.message : 'Analitik verileri yüklenirken hata oluştu.');
    } finally {
      setAnalyticsLoading(false);
    }
  }, [analyticsLoadedOnce]);

  useEffect(() => {
    if (activeTab === 'analytics') {
      void fetchAnalytics();
    }
  }, [activeTab, fetchAnalytics]);

  useEffect(() => {
    const handleRefresh = () => {
      if (activeTab === 'analytics') {
        void fetchAnalytics(true);
      }
    };
    window.addEventListener('singularity-refresh', handleRefresh);
    return () => window.removeEventListener('singularity-refresh', handleRefresh);
  }, [activeTab, fetchAnalytics]);

  return (
    <SharedLayout>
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
            📊 Vizyon &amp; Analitik Merkezi
          </h1>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '3px 0 0' }}>
            5x20 Bütünsel Yaşam Skoru, FIRE projeksiyonu ve çeyreklik OKR hedefleri tek strateji ekranında
          </p>
        </div>

        {activeTab === 'analytics' && (
          <button
            type="button"
            onClick={() => void fetchAnalytics(true)}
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
            title="Verileri Güncelle"
          >
            <RefreshCw size={13} />
            <span className="hidden-mobile">Yenile</span>
          </button>
        )}
      </div>

      {/* Yapışkan 2'li Sekme Barı */}
      <div
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 25,
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          backgroundColor: 'var(--glass-surface)',
          borderBottom: '1px solid var(--border)',
          margin: '0 -16px 18px',
          padding: '10px 16px'
        }}
      >
        <div
          role="tablist"
          aria-label="Vizyon ve Analitik Sekmeleri"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '3px',
            backgroundColor: 'var(--surface-subtle)',
            padding: '3px',
            borderRadius: '10px',
            border: '1px solid var(--border)',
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
                  boxShadow: isActive ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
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
      </div>

      {/* ==================== SEKME 1: YAŞAM SKORU & FIRE ==================== */}
      {activeTab === 'analytics' && (
        <>
          {analyticsLoading && !analyticsData ? (
            <PageLoadingState
              icon="📊"
              title="Yaşam Skoru & FIRE Analitiği Yükleniyor..."
              description="365 günlük katkı matrisi, radar dengesi ve finansal projeksiyon hesaplanıyor"
              color="#10B981"
            />
          ) : (
            <>
              <div style={{ marginBottom: '20px' }}>
                <LifeCalendarHeatmap />
              </div>

              {fetchError && !analyticsData ? (
                <div className="card" style={{ textAlign: 'center', padding: '48px 24px', margin: '20px 0' }}>
                  <div style={{ fontSize: '42px', marginBottom: '12px' }}>⚠️</div>
                  <h2 style={{ fontSize: '17px', fontWeight: 800, margin: '0 0 8px 0', color: 'var(--text-main)' }}>
                    Analitik Verileri Alınamadı
                  </h2>
                  <p style={{ fontSize: '13px', color: 'var(--text-muted)', maxWidth: '420px', margin: '0 auto 20px', lineHeight: 1.5 }}>
                    {fetchError}
                  </p>
                  <button
                    type="button"
                    onClick={() => void fetchAnalytics(true)}
                    className="btn-primary"
                    style={{ padding: '10px 20px', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '8px', margin: '0 auto' }}
                  >
                    <span>🔄</span>
                    <span>Tekrar Dene</span>
                  </button>
                </div>
              ) : !analyticsData || (!analyticsData.holisticScore && !analyticsData.fireMetrics) ? (
                <div className="card" style={{ textAlign: 'center', padding: '48px 24px', margin: '20px 0' }}>
                  <div style={{ fontSize: '42px', marginBottom: '12px' }}>📊</div>
                  <h2 style={{ fontSize: '17px', fontWeight: 800, margin: '0 0 8px 0', color: 'var(--text-main)' }}>
                    Analitik Verileri Henüz Hazır Değil
                  </h2>
                  <p style={{ fontSize: '13px', color: 'var(--text-muted)', maxWidth: '420px', margin: '0 auto 20px', lineHeight: 1.5 }}>
                    Bütünsel Yaşam Skoru ve FIRE projeksiyonunuzun hesaplanabilmesi için finans, sağlık, kütüphane veya planlama modüllerine ilk kayıtlarınızı ekleyin.
                  </p>
                  <button
                    type="button"
                    onClick={() => void fetchAnalytics(true)}
                    className="btn-primary"
                    style={{ padding: '10px 20px', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '8px', margin: '0 auto' }}
                  >
                    <span>🔄</span>
                    <span>Tekrar Dene</span>
                  </button>
                </div>
              ) : (
                <div className="analytics-executive-grid">
                  <div>
                    {analyticsData?.holisticScore && <HolisticScoreCard scoreData={analyticsData.holisticScore} />}
                  </div>
                  <div>
                    {analyticsData?.fireMetrics && (
                      <FireAnalyticsCard
                        fireMetrics={analyticsData.fireMetrics}
                        inflationMetrics={analyticsData.inflationMetrics}
                        onRefresh={() => void fetchAnalytics(true)}
                      />
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* ==================== SEKME 2: OKR & ÇEYREK VİZYONU ==================== */}
      {activeTab === 'okr' && <OkrClient embedded={true} />}
    </SharedLayout>
  );
}
