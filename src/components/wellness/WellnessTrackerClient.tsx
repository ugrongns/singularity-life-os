'use client';

import dynamic from 'next/dynamic';
import SharedLayout from '@/components/layout/SharedLayout';
import PageLoadingState from '@/components/ui/PageLoadingState';

const UnifiedHealthHubClient = dynamic(
  () => import('@/components/health/UnifiedHealthHubClient'),
  {
    loading: () => (
      <SharedLayout>
        <PageLoadingState
          icon="✨"
          title="Sağlık & Yaşam Ritmi Yükleniyor..."
          description="Takviye rutinleri, uyku döngüsü ve biyometrik takip panosu hazırlanıyor"
          color="#8B5CF6"
        />
      </SharedLayout>
    )
  }
);

interface WellnessTrackerClientProps {
  isBoostRoute?: boolean;
}

export default function WellnessTrackerClient({ isBoostRoute = false }: WellnessTrackerClientProps) {
  return <UnifiedHealthHubClient initialTab="wellness" isBoostRoute={isBoostRoute} />;
}
