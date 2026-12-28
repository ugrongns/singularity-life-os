import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';

const mockGetAuthUser = vi.fn();
const mockSelect = vi.fn();
const mockInsert = vi.fn();

vi.mock('@/lib/auth', () => ({
  getAuthUser: (...args: unknown[]) => mockGetAuthUser(...args)
}));

vi.mock('@/db', () => ({
  initDatabase: vi.fn().mockResolvedValue(undefined),
  db: {
    select: (...args: unknown[]) => mockSelect(...args),
    insert: (...args: unknown[]) => mockInsert(...args)
  }
}));

import {
  WIDGET_CATALOG,
  DASHBOARD_PRESETS,
  DEFAULT_DASHBOARD_LAYOUT,
  buildLayoutFromPreset,
  normalizeDashboardLayout,
  resolveRequiredModules,
  getDashboardLayoutSettingKey
} from '@/lib/dashboard-widgets';
import { GET as getLayout, PUT as putLayout } from '@/app/api/dashboard/layout/route';

function createSelectChain(rows: unknown[]) {
  return {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        limit: vi.fn().mockResolvedValue(rows)
      })
    })
  };
}

describe('🎛️ Özelleştirilebilir Ana Sayfa (Widget Kataloğu, Seçici Composite & Layout API)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('12 etkileşimli widget ve 4 hazır şablon tanımlı olmalı; normalizeDashboardLayout bozuk/eksik girdileri güvenle onarmalıdır', () => {
    expect(WIDGET_CATALOG.length).toBe(12);
    expect(DASHBOARD_PRESETS.length).toBe(4);
    expect(DEFAULT_DASHBOARD_LAYOUT.length).toBe(12);

    // Boş veya tümü kapalı liste varsayılana düşmeli
    const fromEmpty = normalizeDashboardLayout([]);
    expect(fromEmpty.filter((w) => w.enabled).length).toBe(4);

    const fromAllDisabled = normalizeDashboardLayout(
      WIDGET_CATALOG.map((w) => ({ id: w.id, enabled: false, colSpan: w.defaultColSpan }))
    );
    expect(fromAllDisabled.some((w) => w.enabled)).toBe(true);

    // Geçersiz ID ve desteklenmeyen genişlik temizlenmeli; eksik yeni widget'lar kapalı eklenmeli
    const repaired = normalizeDashboardLayout([
      { id: 'shopping_list', enabled: true, colSpan: 12 }, // 12 desteklenmiyor -> 4 olmalı
      { id: 'shopping_list', enabled: false, colSpan: 6 }, // mükerrer atlanmalı
      { id: 'unknown_widget', enabled: true, colSpan: 6 }  // bilinmeyen atlanmalı
    ]);
    expect(repaired.length).toBe(12);
    expect(repaired[0]).toEqual({ id: 'shopping_list', enabled: true, colSpan: 4 });
    expect(repaired.filter((w) => w.enabled).length).toBe(1);
  });

  it('resolveRequiredModules yalnızca aktif kartların gerektirdiği modülleri döndürmelidir (seçici composite optimizasyonu)', () => {
    const minimalLayout = normalizeDashboardLayout([
      { id: 'shopping_list', enabled: true, colSpan: 4 },
      { id: 'quick_notes', enabled: true, colSpan: 4 },
      { id: 'quick_ingest', enabled: true, colSpan: 4 }
    ]);

    const modules = resolveRequiredModules(minimalLayout);
    expect(modules.has('shopping')).toBe(true);
    expect(modules.has('notes')).toBe(true);
    expect(modules.has('budget')).toBe(false);
    expect(modules.has('market_rates')).toBe(false);
    expect(modules.has('vehicles')).toBe(false);
    expect(modules.has('analytics')).toBe(false);
    expect(modules.has('okr')).toBe(false);

    const financePreset = buildLayoutFromPreset('finance_ops');
    const financeModules = resolveRequiredModules(financePreset);
    expect(financeModules.has('budget')).toBe(true);
    expect(financeModules.has('market_rates')).toBe(true);
    expect(financeModules.has('vehicles')).toBe(true);
    expect(financeModules.has('home')).toBe(true);
  });

  it('GET /api/dashboard/layout ve PUT /api/dashboard/layout oturumsuz istekleri 401 ile engellemeli ve kullanıcı bazlı kaydetmelidir', async () => {
    mockGetAuthUser.mockResolvedValue(null);
    const unauthGet = await getLayout();
    expect(unauthGet.status).toBe(401);

    const unauthPut = await putLayout(
      new Request('http://localhost/api/dashboard/layout', {
        method: 'PUT',
        body: JSON.stringify({ presetId: 'execution' })
      })
    );
    expect(unauthPut.status).toBe(401);

    // Oturumlu GET (kayıtlı düzen okuma)
    mockGetAuthUser.mockResolvedValue({ id: 'usr-42', family_id: 'fam-42' });
    mockSelect.mockReturnValueOnce(
      createSelectChain([
        {
          key: getDashboardLayoutSettingKey('usr-42'),
          value: JSON.stringify([{ id: 'shopping_list', enabled: true, colSpan: 6 }])
        }
      ])
    );
    const okGet = await getLayout();
    const okGetJson = await okGet.json();
    expect(okGet.status).toBe(200);
    expect(okGetJson.data.layout[0]).toEqual({ id: 'shopping_list', enabled: true, colSpan: 6 });

    // Oturumlu PUT geçersiz şablon -> 400
    const badPut = await putLayout(
      new Request('http://localhost/api/dashboard/layout', {
        method: 'PUT',
        body: JSON.stringify({ presetId: 'nonexistent' })
      })
    );
    expect(badPut.status).toBe(400);

    // Oturumlu PUT geçerli şablon -> 200 ve kullanıcı anahtarıyla upsert
    const onConflictSpy = vi.fn().mockResolvedValue(undefined);
    const valuesSpy = vi.fn(() => ({ onConflictDoUpdate: onConflictSpy }));
    mockInsert.mockReturnValue({ values: valuesSpy });

    const okPut = await putLayout(
      new Request('http://localhost/api/dashboard/layout', {
        method: 'PUT',
        body: JSON.stringify({ presetId: 'health_routine' })
      })
    );
    expect(okPut.status).toBe(200);
    expect(valuesSpy).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'dashboard_layout_usr-42' })
    );
  });

  it('Ana sayfa bileşenleri mahremiyet maskesini, satır içi hızlı eklemeyi ve seçici composite sorgusunu içermelidir', () => {
    const root = path.resolve(__dirname, '..');
    const netWorth = fs.readFileSync(path.join(root, 'src/components/home/HeroNetWorthBentoCard.tsx'), 'utf8');
    const schedule = fs.readFileSync(path.join(root, 'src/components/home/TodayScheduleBentoCard.tsx'), 'utf8');
    const composite = fs.readFileSync(path.join(root, 'src/app/api/dashboard/composite/route.ts'), 'utf8');
    const homePage = fs.readFileSync(path.join(root, 'src/app/page.tsx'), 'utf8');

    expect(netWorth).toContain('singularity_mask_finance');
    expect(netWorth).toContain('••••••');
    expect(schedule).toContain('onQuickAddTask');
    expect(schedule).toContain('Bugüne hızlı görev ekle');
    expect(composite).toContain('resolveRequiredModules');
    expect(homePage).toContain('DashboardCustomizeModal');
    expect(homePage).toContain('Kokpiti Düzenle');
  });

  it('Ana sayfa hata dayanıklılığı (503 yenileme şeridi, modal taslak koruma, dynamic import) ve hesap silme/sıfırlama temizliği aktif olmalıdır', () => {
    const root = path.resolve(__dirname, '..');
    const homePage = fs.readFileSync(path.join(root, 'src/app/page.tsx'), 'utf8');
    const modal = fs.readFileSync(path.join(root, 'src/components/home/DashboardCustomizeModal.tsx'), 'utf8');
    const deleteAccount = fs.readFileSync(path.join(root, 'src/app/api/auth/delete-account/route.ts'), 'utf8');
    const resetUserData = fs.readFileSync(path.join(root, 'src/app/api/auth/reset-user-data/route.ts'), 'utf8');

    // P1 #1: Hata durumunda modal kapanmamalı ve taslağı korumalı
    expect(modal).toContain('if (ok !== false)');
    expect(modal).toContain('role="alert"');
    expect(homePage).toContain('handleSaveLayout = async (nextLayout: DashboardWidgetConfig[]): Promise<boolean>');

    // P1 #2: Oturum açıkken 503/yenileme hatası görünür olmalı
    expect(homePage).toContain('Oturum Açıkken Oluşan Yenileme / 503 Bağlantı Hatası Şeridi');
    expect(homePage).toContain('role="alert"');

    // P1 #3: Hesap silme ve sıfırlamada dashboard_layout_${userId} yetim kalmamalı
    expect(deleteAccount).toContain('getDashboardLayoutSettingKey(userId)');
    expect(resetUserData).toContain('getDashboardLayoutSettingKey(userId)');

    // P2 #3: Ağır modaller dynamic(..., { ssr: false }) ile yüklenmeli
    expect(homePage).toContain("dynamic(() => import('@/components/home/DashboardCustomizeModal'), { ssr: false })");
    expect(homePage).toContain("dynamic(() => import('@/components/modals/ReadingSessionModal'), { ssr: false })");
  });
});
