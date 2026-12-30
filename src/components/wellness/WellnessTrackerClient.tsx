'use client';

import UnifiedHealthHubClient from '@/components/health/UnifiedHealthHubClient';

interface WellnessTrackerClientProps {
  isBoostRoute?: boolean;
}

export default function WellnessTrackerClient({ isBoostRoute = false }: WellnessTrackerClientProps) {
  return <UnifiedHealthHubClient initialTab="wellness" isBoostRoute={isBoostRoute} />;
}
