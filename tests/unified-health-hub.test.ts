import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const root = path.resolve(__dirname, '..');

describe('🧬 Birleşik Sağlık & Yaşam Merkezi (Health + Wellness Consolidation)', () => {
  it('SharedLayout sol menüsünde tek Sağlık & Yaşam modülü yer almalı ve /wellness ile /boost aktif kabul edilmelidir', () => {
    const sharedLayout = fs.readFileSync(path.join(root, 'src/components/layout/SharedLayout.tsx'), 'utf8');
    expect(sharedLayout).toContain("label: 'Sağlık & Yaşam'");
    expect(sharedLayout).not.toContain("label: 'Wellness & Rutin'");
    expect(sharedLayout).toContain("page.href === '/health' && (pathname === '/wellness' || pathname === '/boost')");
  });

  it('UnifiedHealthHubClient içinde HomeWorkoutTrackerCard yalnızca 1 kez (body sekmesinde) render edilmeli ve mükerrer su/bildirim çağrısı olmamalıdır', () => {
    const hubSrc = fs.readFileSync(path.join(root, 'src/components/health/UnifiedHealthHubClient.tsx'), 'utf8');

    const workoutRenderCount = (hubSrc.match(/<HomeWorkoutTrackerCard\b/g) || []).length;
    expect(workoutRenderCount).toBe(1);
    expect(hubSrc).toContain('hideWaterBar={true}');
    expect(hubSrc).not.toContain("fetch('/api/notifications')");
    expect(hubSrc).toContain("activeTab === 'nutrition'");
    expect(hubSrc).toContain("activeTab === 'wellness'");
    expect(hubSrc).toContain("activeTab === 'body'");
    expect(hubSrc).toContain("params.get('strava')");
  });

  it('HealthSubNav 3 sekmeli anlık geçiş ve tekilleştirilmiş hızlı su kokpitini içermelidir', () => {
    const subNavSrc = fs.readFileSync(path.join(root, 'src/components/layout/HealthSubNav.tsx'), 'utf8');
    expect(subNavSrc).toContain('Beslenme & Oruç');
    expect(subNavSrc).toContain('Rutin & Takviye');
    expect(subNavSrc).toContain('Antrenman & Vücut');
    expect(subNavSrc).toContain('+250 ml');
    expect(subNavSrc).toContain('+500 ml');
    expect(subNavSrc).toContain('-250');
  });

  it('Eski /wellness ve /boost rotaları ile CommandPalette derin bağlantıları korunmalıdır', () => {
    const wellnessClient = fs.readFileSync(path.join(root, 'src/components/wellness/WellnessTrackerClient.tsx'), 'utf8');
    const healthPage = fs.readFileSync(path.join(root, 'src/app/health/page.tsx'), 'utf8');
    const commandPalette = fs.readFileSync(path.join(root, 'src/components/modals/CommandPaletteModal.tsx'), 'utf8');

    expect(healthPage).toContain('UnifiedHealthHubClient');
    expect(healthPage).toContain('initialTab="nutrition"');
    expect(wellnessClient).toContain('UnifiedHealthHubClient');
    expect(wellnessClient).toContain('initialTab="wellness"');
    expect(commandPalette).toContain('/health?tab=nutrition');
    expect(commandPalette).toContain('/health?tab=wellness');
    expect(commandPalette).toContain('/health?tab=body');
  });
});
