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
          icon="🧬"
          title="Sağlık & Yaşam Merkezi Yükleniyor..."
          description="Beslenme makroları, aralıklı oruç, takviye rutinleri ve biyometrik veriler hazırlanıyor"
          color="#EF4444"
        />
      </SharedLayout>
    )
  }
);

export default function HealthPage() {
  return <UnifiedHealthHubClient initialTab="nutrition" />;
}
