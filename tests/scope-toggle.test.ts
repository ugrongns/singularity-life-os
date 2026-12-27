import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Standart Görsel Kapsam Anahtarı (ScopeToggle)', () => {
  it('ScopeToggle erişilebilir radiogroup ve Ortak/Kişisel seçeneklerini içerir', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../src/components/ui/ScopeToggle.tsx'),
      'utf8'
    );
    expect(src).toContain('role="radiogroup"');
    expect(src).toContain('role="radio"');
    expect(src).toContain('aria-checked={isShared}');
    expect(src).toContain('aria-checked={!isShared}');
    expect(src).toContain('Ortak');
    expect(src).toContain('Kişisel');
  });

  it('tüm Ortak/Kişisel kapsamlı formlar paylaşımlı ScopeToggle bileşenini kullanır', () => {
    const files = [
      '../src/components/modals/AddTaskModal.tsx',
      '../src/components/modals/AddToBuyModal.tsx',
      '../src/components/budget/SavingsGoalsCard.tsx',
      '../src/components/budget/AccountsCard.tsx',
      '../src/components/calendar/CalendarClient.tsx',
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
      expect(content).toContain("import ScopeToggle from '@/components/ui/ScopeToggle'");
      expect(content).toContain('<ScopeToggle');
    }
  });
});
