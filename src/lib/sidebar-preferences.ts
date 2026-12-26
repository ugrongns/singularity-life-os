/**
 * Sol Menü Kişiselleştirme Tercihleri
 * 10 çekirdek modülü hiçbir özelliği kaldırmadan "Sabitlenenler" + katlanabilir
 * "Diğer Modüller" grubu olarak yönetir. Veriler kullanıcı bazlı localStorage'da tutulur.
 */

export const ALL_SIDEBAR_MODULE_HREFS = [
  '/',
  '/tasks',
  '/health',
  '/library',
  '/notes',
  '/budget',
  '/vehicles',
  '/shopping',
  '/vault',
  '/analytics',
] as const;

export type SidebarModuleHref = (typeof ALL_SIDEBAR_MODULE_HREFS)[number];

export const ALWAYS_PINNED_HREF: SidebarModuleHref = '/';

export const DEFAULT_PINNED_HREFS: readonly SidebarModuleHref[] = [
  '/',
  '/tasks',
  '/budget',
  '/health',
  '/library',
  '/notes',
] as const;

const VALID_HREF_SET = new Set<string>(ALL_SIDEBAR_MODULE_HREFS);

export function getPinnedModulesStorageKey(userId?: string | null): string {
  const safeUser = typeof userId === 'string' && userId.trim() ? userId.trim() : 'default';
  return `singularity_pinned_nav_v1_${safeUser}`;
}

export function getOtherModulesOpenStorageKey(userId?: string | null): string {
  const safeUser = typeof userId === 'string' && userId.trim() ? userId.trim() : 'default';
  return `singularity_other_nav_open_v1_${safeUser}`;
}

/**
 * Ham href listesini doğrular: geçersiz/eski rotaları atar, tekrarları temizler
 * ve Ana Sayfa'nın ('/') her zaman en başta sabit kalmasını garanti eder.
 */
export function normalizePinnedSidebarHrefs(raw: unknown): SidebarModuleHref[] {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_PINNED_HREFS];
  }

  const seen = new Set<SidebarModuleHref>([ALWAYS_PINNED_HREF]);
  const normalized: SidebarModuleHref[] = [ALWAYS_PINNED_HREF];

  for (const item of raw) {
    if (typeof item !== 'string') continue;
    if (!VALID_HREF_SET.has(item)) continue;
    const href = item as SidebarModuleHref;
    if (seen.has(href)) continue;
    seen.add(href);
    normalized.push(href);
  }

  return normalized;
}

export function loadPinnedSidebarHrefs(userId?: string | null): SidebarModuleHref[] {
  if (typeof window === 'undefined') return [...DEFAULT_PINNED_HREFS];
  try {
    const raw = window.localStorage.getItem(getPinnedModulesStorageKey(userId));
    if (!raw) return [...DEFAULT_PINNED_HREFS];
    const parsed = JSON.parse(raw);
    return normalizePinnedSidebarHrefs(parsed);
  } catch {
    return [...DEFAULT_PINNED_HREFS];
  }
}

export function savePinnedSidebarHrefs(
  userId: string | null | undefined,
  hrefs: readonly string[]
): SidebarModuleHref[] {
  const normalized = normalizePinnedSidebarHrefs(hrefs);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(getPinnedModulesStorageKey(userId), JSON.stringify(normalized));
    } catch {
      // Depolama kotası veya gizli mod hatalarında sessizce devam et
    }
  }
  return normalized;
}

/**
 * Verilen modülü sabitlenenlere ekler veya çıkarır.
 * Ana Sayfa ('/') hiçbir zaman çıkarılamaz.
 */
export function togglePinnedSidebarHref(
  current: readonly string[],
  targetHref: string
): SidebarModuleHref[] {
  const normalized = normalizePinnedSidebarHrefs(current);
  if (!VALID_HREF_SET.has(targetHref) || targetHref === ALWAYS_PINNED_HREF) {
    return normalized;
  }

  const href = targetHref as SidebarModuleHref;
  if (normalized.includes(href)) {
    return normalized.filter((item) => item !== href);
  }
  return [...normalized, href];
}

export function loadOtherModulesOpen(userId?: string | null): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(getOtherModulesOpenStorageKey(userId)) === 'true';
  } catch {
    return false;
  }
}

export function saveOtherModulesOpen(userId: string | null | undefined, isOpen: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getOtherModulesOpenStorageKey(userId), String(isOpen));
  } catch {
    // sessizce geç
  }
}

/**
 * Modül listesini sabitlenenler ve diğer modüller olarak ikiye ayırır.
 */
export function partitionSidebarPages<T extends { href: string }>(
  pages: readonly T[],
  pinnedHrefs: readonly string[]
): { pinnedPages: T[]; otherPages: T[] } {
  const normalized = normalizePinnedSidebarHrefs(pinnedHrefs);
  const pinnedSet = new Set<string>(normalized);
  const byHref = new Map<string, T>();
  for (const p of pages) {
    byHref.set(p.href, p);
  }

  const pinnedPages: T[] = [];
  for (const href of normalized) {
    const page = byHref.get(href);
    if (page) pinnedPages.push(page);
  }

  const otherPages = pages.filter((p) => !pinnedSet.has(p.href));
  return { pinnedPages, otherPages };
}
