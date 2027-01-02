import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { clampScalePercent } from '@/lib/editorial-scale';

const root = path.resolve(__dirname, '..');

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (/\.(ts|tsx|css)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe('Editorial Taş / Alabaster Tema & Ölçek Çubuğu Sözleşmesi', () => {
  it('globals.css Editorial Taş açık ve OLED koyu tokenlarını ve editorial yardımcı sınıflarını tanımlar', () => {
    const css = fs.readFileSync(path.join(root, 'src/styles/globals.css'), 'utf8');

    // Açık Editorial Taş token'ları
    expect(css).toContain('--bg: #F4F3EE;');
    expect(css).toContain('--surface: #FAF9F6;');
    expect(css).toContain('--surface-chrome: #F7F6F3;');
    expect(css).toContain('--surface-hero: #EFECE6;');
    expect(css).toContain('--text-main: #1A1917;');
    expect(css).toContain('--emerald: #3F7356;');
    expect(css).toContain('--rose: #A44E52;');

    // Koyu OLED Editorial token'ları
    expect(css).toContain('--bg: #0B0C10;');
    expect(css).toContain('--surface: #12141B;');

    // Editorial yardımcı sınıfları
    expect(css).toContain('.editorial-eyebrow');
    expect(css).toContain('.editorial-section-header');
    expect(css).toContain('.editorial-list-row');
    expect(css).toContain('.editorial-status-dot');
    expect(css).toContain('.header-avatar-btn');
    expect(css).toContain('@media (forced-colors: active)');
  });

  it('layout.tsx color-scheme meta etiketini ve varsayılan Editorial light temasını içerir', () => {
    const layout = fs.readFileSync(path.join(root, 'src/app/layout.tsx'), 'utf8');
    expect(layout).toContain('<meta name="color-scheme" content="light dark" />');
    expect(layout).toContain("var t='light'");
    expect(layout).toContain("color: '#F4F3EE'");
    expect(layout).toContain("color: '#0B0C10'");
  });

  it('clampScalePercent sınır değerleri (0, 41, 100, negatif, taşma, NaN) güvenli kelepçeler', () => {
    expect(clampScalePercent(0)).toBe(0);
    expect(clampScalePercent(41)).toBe(41);
    expect(clampScalePercent(100)).toBe(100);
    expect(clampScalePercent(-12)).toBe(0);
    expect(clampScalePercent(145.6)).toBe(100);
    expect(clampScalePercent(Number.NaN)).toBe(0);
    expect(clampScalePercent(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampScalePercent(62.34)).toBe(62.3);
  });

  it('src/components ve globals.css içinde eski neon yeşil CTA gradienti kalmamalıdır', () => {
    const targets = [
      ...walkFiles(path.join(root, 'src/components')),
      path.join(root, 'src/styles/globals.css'),
    ];
    const neonGradientRegex = /linear-gradient\(135deg,\s*#10B981(?:\s+0%)?,\s*#059669(?:\s+100%)?\)/i;
    const offenders: string[] = [];

    for (const file of targets) {
      const content = fs.readFileSync(file, 'utf8');
      if (neonGradientRegex.test(content)) {
        offenders.push(path.relative(root, file));
      }
    }

    expect(offenders).toEqual([]);
  });
});
