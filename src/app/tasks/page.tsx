'use client';

import dynamic from 'next/dynamic';
import SharedLayout from '@/components/layout/SharedLayout';
import PageLoadingState from '@/components/ui/PageLoadingState';

const UnifiedPlanningHubClient = dynamic(
  () => import('@/components/tasks/UnifiedPlanningHubClient'),
  {
    loading: () => (
      <SharedLayout>
        <PageLoadingState
          icon="🎯"
          title="Planlama & İcra Merkezi Yükleniyor..."
          description="Günün 3 Odağı (MIT), saatlik zaman bloklama ve alışkanlık motoru hazırlanıyor"
          color="#F59E0B"
        />
      </SharedLayout>
    )
  }
);

export default function TasksPage() {
  return <UnifiedPlanningHubClient initialTab="tasks" />;
}
