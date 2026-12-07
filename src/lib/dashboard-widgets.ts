export type DashboardColSpan = 4 | 6 | 8 | 12;

export type DashboardWidgetId =
  | 'today_schedule'
  | 'quick_ingest'
  | 'contextual_feed'
  | 'net_worth'
  | 'upcoming_bills'
  | 'nutrition_fasting'
  | 'wellness_habits'
  | 'shopping_list'
  | 'active_reading'
  | 'quick_notes'
  | 'vehicles_home'
  | 'vision_score';

export type DashboardModuleKey =
  | 'budget'
  | 'market_rates'
  | 'vehicles'
  | 'library'
  | 'fasting'
  | 'wellness'
  | 'shopping'
  | 'home'
  | 'tasks'
  | 'timeBlocks'
  | 'habits'
  | 'nutrition'
  | 'water'
  | 'notes'
  | 'analytics'
  | 'okr';

export interface DashboardWidgetConfig {
  id: DashboardWidgetId;
  enabled: boolean;
  colSpan: DashboardColSpan;
}

export interface DashboardWidgetMeta {
  id: DashboardWidgetId;
  title: string;
  description: string;
  icon: string;
  category: 'Planlama' | 'Finans' | 'Sağlık' | 'Operasyon' | 'Gelişim';
  defaultColSpan: DashboardColSpan;
  allowedColSpans: DashboardColSpan[];
  requiredModules: DashboardModuleKey[];
}

export const WIDGET_CATALOG: DashboardWidgetMeta[] = [
  {
    id: 'today_schedule',
    title: 'Bugünün Programı & MIT',
    description: 'Saatlik zaman blokları, odak görevleri ve satır içi hızlı görev ekleme',
    icon: '🎯',
    category: 'Planlama',
    defaultColSpan: 8,
    allowedColSpans: [6, 8, 12],
    requiredModules: ['tasks', 'timeBlocks']
  },
  {
    id: 'quick_ingest',
    title: 'Hızlı İşlem Merkezi',
    description: 'Sesli komut, fiş/QR, tabak, barkod tarama ve tek tık su/takviye',
    icon: '⚡',
    category: 'Planlama',
    defaultColSpan: 4,
    allowedColSpans: [4, 6],
    requiredModules: []
  },
  {
    id: 'contextual_feed',
    title: 'Akıllı Günlük Akış',
    description: 'Günün saatine göre kritik uyarılar, gecikenler ve alışkanlık hapları',
    icon: '🌅',
    category: 'Planlama',
    defaultColSpan: 6,
    allowedColSpans: [6, 8, 12],
    requiredModules: ['budget', 'wellness', 'fasting', 'library', 'home', 'shopping', 'tasks', 'habits']
  },
  {
    id: 'net_worth',
    title: 'Konsolide Net Servet',
    description: 'TRY/USD/EUR/Altın toplam servet, nakit akışı ve mahremiyet maskesi',
    icon: '💰',
    category: 'Finans',
    defaultColSpan: 6,
    allowedColSpans: [4, 6, 12],
    requiredModules: ['budget', 'market_rates']
  },
  {
    id: 'upcoming_bills',
    title: 'Yaklaşan Ödemeler & Limitler',
    description: 'Vadesi gelen faturalar, en çok dolan bütçe limitleri ve hızlı gider',
    icon: '🧾',
    category: 'Finans',
    defaultColSpan: 6,
    allowedColSpans: [4, 6],
    requiredModules: ['budget']
  },
  {
    id: 'nutrition_fasting',
    title: 'Beslenme, Oruç & Su',
    description: 'Aralıklı oruç sayacı (başlat/bitir), kalori/protein özeti ve hızlı su',
    icon: '🧬',
    category: 'Sağlık',
    defaultColSpan: 6,
    allowedColSpans: [4, 6],
    requiredModules: ['fasting', 'nutrition', 'water']
  },
  {
    id: 'wellness_habits',
    title: 'Takviye & Alışkanlık Rutini',
    description: 'Günlük alışkanlıklara tek tık tik atma ve takviyeleri tamamlama',
    icon: '💊',
    category: 'Sağlık',
    defaultColSpan: 6,
    allowedColSpans: [4, 6],
    requiredModules: ['wellness', 'habits']
  },
  {
    id: 'shopping_list',
    title: 'Market & Alışveriş Sepeti',
    description: 'Alınacaklara anında tik atma ve kart içinden hızlı ürün ekleme',
    icon: '🛒',
    category: 'Operasyon',
    defaultColSpan: 4,
    allowedColSpans: [4, 6],
    requiredModules: ['shopping']
  },
  {
    id: 'active_reading',
    title: 'Aktif Kitap & Okuma',
    description: 'Okunan kitap ilerlemesi, kuyruk durumu ve tek tık okuma seansı',
    icon: '📚',
    category: 'Gelişim',
    defaultColSpan: 4,
    allowedColSpans: [4, 6],
    requiredModules: ['library']
  },
  {
    id: 'quick_notes',
    title: 'Hızlı Not & Sabitlenenler',
    description: 'İkinci Beyin için tek kutudan hızlı not kaydetme ve son notlara erişim',
    icon: '📝',
    category: 'Gelişim',
    defaultColSpan: 4,
    allowedColSpans: [4, 6],
    requiredModules: ['notes']
  },
  {
    id: 'vehicles_home',
    title: 'Araç & Ev Yaklaşanlar',
    description: 'Yaklaşan muayene, sigorta, araç bakımı ve ev operasyon uyarıları',
    icon: '🚗',
    category: 'Operasyon',
    defaultColSpan: 4,
    allowedColSpans: [4, 6],
    requiredModules: ['vehicles', 'home']
  },
  {
    id: 'vision_score',
    title: 'Yaşam Skoru (5x20) & OKR',
    description: 'Bütünsel 5x20 yaşam skoru ve aktif çeyrek OKR hedef ilerlemesi',
    icon: '📊',
    category: 'Gelişim',
    defaultColSpan: 4,
    allowedColSpans: [4, 6],
    requiredModules: ['analytics', 'okr']
  }
];

export const WIDGET_CATALOG_MAP: Record<DashboardWidgetId, DashboardWidgetMeta> =
  WIDGET_CATALOG.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<DashboardWidgetId, DashboardWidgetMeta>);

export interface DashboardPreset {
  id: 'balanced' | 'execution' | 'health_routine' | 'finance_ops';
  label: string;
  description: string;
  widgets: Array<{ id: DashboardWidgetId; colSpan?: DashboardColSpan }>;
}

export const DASHBOARD_PRESETS: DashboardPreset[] = [
  {
    id: 'balanced',
    label: 'Dengeli (Varsayılan)',
    description: 'Program, hızlı işlem, akıllı akış ve net servet',
    widgets: [
      { id: 'today_schedule', colSpan: 8 },
      { id: 'quick_ingest', colSpan: 4 },
      { id: 'contextual_feed', colSpan: 6 },
      { id: 'net_worth', colSpan: 6 }
    ]
  },
  {
    id: 'execution',
    label: 'Günlük İcra & Odak',
    description: 'Görevler, alışkanlıklar, hızlı notlar, okuma ve market',
    widgets: [
      { id: 'today_schedule', colSpan: 8 },
      { id: 'quick_ingest', colSpan: 4 },
      { id: 'wellness_habits', colSpan: 6 },
      { id: 'shopping_list', colSpan: 6 },
      { id: 'active_reading', colSpan: 4 },
      { id: 'quick_notes', colSpan: 4 },
      { id: 'vision_score', colSpan: 4 }
    ]
  },
  {
    id: 'health_routine',
    label: 'Sağlık & Rutin',
    description: 'Beslenme/oruç, su, takviyeler, alışkanlıklar ve program',
    widgets: [
      { id: 'nutrition_fasting', colSpan: 6 },
      { id: 'wellness_habits', colSpan: 6 },
      { id: 'today_schedule', colSpan: 8 },
      { id: 'quick_ingest', colSpan: 4 },
      { id: 'active_reading', colSpan: 6 },
      { id: 'shopping_list', colSpan: 6 }
    ]
  },
  {
    id: 'finance_ops',
    label: 'Finans & Operasyon',
    description: 'Net servet, yaklaşan faturalar, araç/ev ve market sepeti',
    widgets: [
      { id: 'net_worth', colSpan: 6 },
      { id: 'upcoming_bills', colSpan: 6 },
      { id: 'vehicles_home', colSpan: 4 },
      { id: 'shopping_list', colSpan: 4 },
      { id: 'quick_ingest', colSpan: 4 },
      { id: 'today_schedule', colSpan: 8 },
      { id: 'vision_score', colSpan: 4 }
    ]
  }
];

export function buildLayoutFromPreset(presetId: DashboardPreset['id']): DashboardWidgetConfig[] {
  const preset = DASHBOARD_PRESETS.find((p) => p.id === presetId) || DASHBOARD_PRESETS[0];
  const seen = new Set<DashboardWidgetId>();
  const result: DashboardWidgetConfig[] = [];

  for (const entry of preset.widgets) {
    const meta = WIDGET_CATALOG_MAP[entry.id];
    if (!meta || seen.has(entry.id)) continue;
    seen.add(entry.id);
    const colSpan =
      entry.colSpan && meta.allowedColSpans.includes(entry.colSpan)
        ? entry.colSpan
        : meta.defaultColSpan;
    result.push({ id: entry.id, enabled: true, colSpan });
  }

  for (const meta of WIDGET_CATALOG) {
    if (!seen.has(meta.id)) {
      result.push({ id: meta.id, enabled: false, colSpan: meta.defaultColSpan });
    }
  }

  return result;
}

export const DEFAULT_DASHBOARD_LAYOUT: DashboardWidgetConfig[] = buildLayoutFromPreset('balanced');

export function normalizeDashboardLayout(raw: unknown): DashboardWidgetConfig[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_DASHBOARD_LAYOUT.map((item) => ({ ...item }));
  }

  const seen = new Set<DashboardWidgetId>();
  const normalized: DashboardWidgetConfig[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const rawId = (entry as Record<string, unknown>).id;
    if (typeof rawId !== 'string' || !(rawId in WIDGET_CATALOG_MAP)) continue;
    const id = rawId as DashboardWidgetId;
    if (seen.has(id)) continue;
    seen.add(id);

    const meta = WIDGET_CATALOG_MAP[id];
    const rawEnabled = (entry as Record<string, unknown>).enabled;
    const rawSpan = Number((entry as Record<string, unknown>).colSpan) as DashboardColSpan;
    const colSpan = meta.allowedColSpans.includes(rawSpan) ? rawSpan : meta.defaultColSpan;

    normalized.push({
      id,
      enabled: Boolean(rawEnabled),
      colSpan
    });
  }

  // Katalogda olup eski kayıtta bulunmayan yeni widget'ları kapalı olarak sona ekle
  for (const meta of WIDGET_CATALOG) {
    if (!seen.has(meta.id)) {
      normalized.push({
        id: meta.id,
        enabled: false,
        colSpan: meta.defaultColSpan
      });
    }
  }

  // En az 1 kart aktif olmalı; hepsi kapatılmışsa varsayılana dön
  if (!normalized.some((item) => item.enabled)) {
    return DEFAULT_DASHBOARD_LAYOUT.map((item) => ({ ...item }));
  }

  return normalized;
}

export function resolveRequiredModules(layout: DashboardWidgetConfig[]): Set<DashboardModuleKey> {
  const required = new Set<DashboardModuleKey>();
  for (const item of layout) {
    if (!item.enabled) continue;
    const meta = WIDGET_CATALOG_MAP[item.id];
    if (!meta) continue;
    for (const mod of meta.requiredModules) {
      required.add(mod);
    }
  }
  return required;
}

export function getDashboardLayoutSettingKey(userId: string): string {
  return `dashboard_layout_${userId}`;
}
