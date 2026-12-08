import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const root = path.resolve(__dirname, '..');

describe('♿ Merkezi Modal Erişilebilirlik Kalkanı (ModalShell)', () => {
  it('ModalShell.tsx role="dialog", aria-modal="true", Escape kapatma ve odak yönetimini içermelidir', () => {
    const shellSrc = fs.readFileSync(
      path.join(root, 'src/components/ui/ModalShell.tsx'),
      'utf8'
    );

    expect(shellSrc).toContain('role="dialog"');
    expect(shellSrc).toContain('aria-modal="true"');
    expect(shellSrc).toContain("event.key === 'Escape'");
    expect(shellSrc).toContain("event.key === 'Tab'");
    expect(shellSrc).toContain('previousActiveElement');
    expect(shellSrc).toContain('activeModalStack');
  });

  it('src/components/modals altındaki tüm modal dosyaları ModalShell veya role="dialog" kontratına sahip olmalıdır', () => {
    const modalsDir = path.join(root, 'src/components/modals');
    const files = fs
      .readdirSync(modalsDir)
      .filter((name) => name.endsWith('.tsx'))
      .sort();

    expect(files.length).toBeGreaterThanOrEqual(35);

    const missingAccessibility: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(path.join(modalsDir, file), 'utf8');
      const usesModalShell =
        content.includes("from '@/components/ui/ModalShell'") ||
        content.includes('from "../ui/ModalShell"');
      const hasInlineDialogContract =
        content.includes('role="dialog"') && content.includes('aria-modal="true"');

      if (!usesModalShell && !hasInlineDialogContract) {
        missingAccessibility.push(file);
      }
    }

    expect(missingAccessibility).toEqual([]);
  });

  it('Diğer klasörlerdeki çekirdek modal/çekmece bileşenleri de erişilebilir diyalog kontratına sahip olmalıdır', () => {
    const extraModals = [
      'src/components/auth/LockScreenModal.tsx',
      'src/components/auth/OnboardingModal.tsx',
      'src/components/health/FastingHistoryModal.tsx',
      'src/components/home/DashboardCustomizeModal.tsx',
      'src/components/library/QuotesDrawer.tsx',
      'src/components/vehicle/MaintenanceHistoryModal.tsx',
    ];

    for (const relPath of extraModals) {
      const content = fs.readFileSync(path.join(root, relPath), 'utf8');
      const ok =
        content.includes("from '@/components/ui/ModalShell'") ||
        (content.includes('role="dialog"') && content.includes('aria-modal="true"'));
      expect(ok, `${relPath} erişilebilir modal kontratı eksik`).toBe(true);
    }
  });

  it('LockScreenModal ve OnboardingModal yanlışlıkla Escape veya backdrop tıklamasıyla kapanmamalıdır', () => {
    for (const relPath of [
      'src/components/auth/LockScreenModal.tsx',
      'src/components/auth/OnboardingModal.tsx',
    ]) {
      const content = fs.readFileSync(path.join(root, relPath), 'utf8');
      expect(content).toContain('closeOnEscape={false}');
      expect(content).toContain('closeOnBackdropClick={false}');
    }
  });
});
