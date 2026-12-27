import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';

describe('HomeWorkoutModal (Antrenman Kaydet & Tara) UI/UX ve AI Onay Kalkanı Kontratları', () => {
  const modalSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/components/modals/HomeWorkoutModal.tsx'),
    'utf8'
  );

  it('Spor sekme şeridi mobilde dikey ezilmeyi önlemek için flexShrink: 0 ve no-scrollbar içermelidir', () => {
    const tabBarStart = modalSrc.indexOf('Spor Türü Tab Bar');
    const formStart = modalSrc.indexOf('<form autoComplete="off" onSubmit={handleSubmit}');
    expect(tabBarStart).toBeGreaterThan(-1);
    expect(formStart).toBeGreaterThan(tabBarStart);

    const tabBarBlock = modalSrc.slice(tabBarStart, formStart);
    expect(tabBarBlock).toContain('className="no-scrollbar"');
    expect(tabBarBlock).toContain('flexShrink: 0');
    expect(tabBarBlock).toContain("minHeight: '36px'");
  });

  it('İlk açılışta ve sıfırlamada varsayılan başlık boş olmamalı ve özel başlığı koruyacak akıllı geçiş kullanmalıdır', () => {
    expect(modalSrc).toContain("useState(DEFAULT_SPORT_TITLES.cycling)");
    expect(modalSrc).toContain("setTitle(DEFAULT_SPORT_TITLES.cycling)");
    expect(modalSrc).toContain("DEFAULT_SPORT_TITLE_SET.has(trimmed)");
  });

  it('Bisiklette Pace gizlenmeli; Maks. Hız, Maks. Nabız, Kadans ve AI ek telemetri onay şeridi görünür olmalıdır', () => {
    expect(modalSrc).toContain("sportType === 'cycling'");
    expect(modalSrc).toContain('workout-maxspeed-input');
    expect(modalSrc).toContain('workout-maxhr-input');
    expect(modalSrc).toContain('workout-cadence-input');
    expect(modalSrc).toContain("(sportType === 'running' || sportType === 'walking' || sportType === 'swimming')");
    expect(modalSrc).toContain('Ek OCR Telemetrisi');
    expect(modalSrc).toContain('workout-strength-duration');
  });

  it('Erişilebilir kapatma butonu, modal-sticky-footer ve uygulama içi hata kutusu kullanmalı; ham alert içermemelidir', () => {
    expect(modalSrc).toContain('className="modal-close-btn"');
    expect(modalSrc).toContain('aria-label="Kapat"');
    expect(modalSrc).toContain('className="modal-sticky-footer"');
    expect(modalSrc).toContain('role="alert"');
    expect(modalSrc).not.toMatch(/\balert\s*\(/);
  });
});
