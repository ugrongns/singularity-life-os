'use client';

import dynamic from 'next/dynamic';
import SharedLayout from '@/components/layout/SharedLayout';
import PageLoadingState from '@/components/ui/PageLoadingState';

const UnifiedVisionHubClient = dynamic(
  () => import('@/components/analytics/UnifiedVisionHubClient'),
  {
    loading: () => (
      <SharedLayout>
        <PageLoadingState
          icon="📊"
          title="Vizyon & Analitik Merkezi Yükleniyor..."
          description="365 günlük katkı matrisi, yaşam skoru, FIRE ve OKR hedefleri hazırlanıyor"
          color="#10B981"
        />
      </SharedLayout>
    )
  }
);

export default function AnalyticsPage() {
  return <UnifiedVisionHubClient initialTab="analytics" />;
}
