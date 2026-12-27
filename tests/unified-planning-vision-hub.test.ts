import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const root = path.resolve(__dirname, '..');

describe('🎯 Birleşik Planlama & İcra + Vizyon & Analitik Merkezleri (Seçenek 2A)', () => {
  it('SharedLayout sol menüsü 10 çekirdek modüle sadeleşmeli ve eski rotalar aktif kabul edilmelidir', () => {
    const sharedLayout = fs.readFileSync(path.join(root, 'src/components/layout/SharedLayout.tsx'), 'utf8');

    expect(sharedLayout).toContain("label: 'Planlama & İcra'");
    expect(sharedLayout).toContain("label: 'Vizyon & Analitik'");
    expect(sharedLayout).not.toContain("label: 'Zaman Bloklama'");
    expect(sharedLayout).not.toContain("label: 'Alışkanlıklar'");
    expect(sharedLayout).not.toContain("label: 'OKR & Vizyon'");
    expect(sharedLayout).toContain("href === '/tasks' && (pathname === '/calendar' || pathname === '/habits')");
    expect(sharedLayout).toContain("href === '/analytics' && pathname === '/okr'");
  });

  it('UnifiedPlanningHubClient 3 sekmeyi ve sekmeler üstü sabit Aktif Odak (Pomodoro) şeridini içermelidir', () => {
    const planningHub = fs.readFileSync(path.join(root, 'src/components/tasks/UnifiedPlanningHubClient.tsx'), 'utf8');
    const tickerSrc = fs.readFileSync(path.join(root, 'src/components/tasks/FocusCountdownTicker.tsx'), 'utf8');
    const calendarClient = fs.readFileSync(path.join(root, 'src/components/calendar/CalendarClient.tsx'), 'utf8');

    expect(planningHub).toContain("key: 'tasks'");
    expect(planningHub).toContain("key: 'calendar'");
    expect(planningHub).toContain("key: 'habits'");
    expect(planningHub).toContain('FocusCountdownTicker');
    expect(tickerSrc).toContain('computeFocusCountdown');
    expect(planningHub).toContain('singularity-focus-changed');
    expect(planningHub).toContain('<CalendarClient embedded={true} />');
    expect(planningHub).toContain('<HabitsClient embedded={true} />');
    expect(calendarClient).toContain('singularity-focus-changed');
  });

  it('TasksClient içinde Periyodik İşler isimlendirmesi ve tek tık Bugüne Blokla aksiyonu bulunmalıdır', () => {
    const tasksClient = [
      fs.readFileSync(path.join(root, 'src/components/tasks/TasksClient.tsx'), 'utf8'),
      fs.readFileSync(path.join(root, 'src/components/tasks/TaskCardItem.tsx'), 'utf8')
    ].join('\n');
    expect(tasksClient).toContain('Periyodik İşler');
    expect(tasksClient).not.toContain("label: '🔄 Rutinler'");
    expect(tasksClient).toContain("action: 'schedule_from_task'");
    expect(tasksClient).toContain('zaman bloğuna yerleştir');
  });

  it('UnifiedVisionHubClient ve OkrClient 2 sekmeli strateji yapısını ve OKR -> Görev Aç köprüsünü sağlamalıdır', () => {
    const visionHub = fs.readFileSync(path.join(root, 'src/components/analytics/UnifiedVisionHubClient.tsx'), 'utf8');
    const okrClient = fs.readFileSync(path.join(root, 'src/components/okr/OkrClient.tsx'), 'utf8');

    expect(visionHub).toContain("key: 'analytics'");
    expect(visionHub).toContain("key: 'okr'");
    expect(visionHub).toContain('<OkrClient embedded={true} />');
    expect(okrClient).toContain('AddTaskModal');
    expect(okrClient).toContain('mapVisionPillarToTaskPillar');
    expect(okrClient).toContain('Görev Aç');
  });

  it('Eski /calendar, /habits, /okr rotaları ve CommandPalette derin linkleri geriye dönük korunmalıdır', () => {
    const calendarPage = fs.readFileSync(path.join(root, 'src/app/calendar/page.tsx'), 'utf8');
    const habitsPage = fs.readFileSync(path.join(root, 'src/app/habits/page.tsx'), 'utf8');
    const okrPage = fs.readFileSync(path.join(root, 'src/app/okr/page.tsx'), 'utf8');
    const cmdPalette = fs.readFileSync(path.join(root, 'src/components/modals/CommandPaletteModal.tsx'), 'utf8');

    expect(calendarPage).toContain('initialTab="calendar"');
    expect(habitsPage).toContain('initialTab="habits"');
    expect(okrPage).toContain('initialTab="okr"');
    expect(cmdPalette).toContain('/tasks?tab=calendar');
    expect(cmdPalette).toContain('/tasks?tab=habits');
    expect(cmdPalette).toContain('/analytics?tab=okr');
  });
});
