import { describe, it, expect, beforeEach } from 'vitest';
import {
  ALL_SIDEBAR_MODULE_HREFS,
  ALWAYS_PINNED_HREF,
  DEFAULT_PINNED_HREFS,
  getOtherModulesOpenStorageKey,
  getPinnedModulesStorageKey,
  loadOtherModulesOpen,
  loadPinnedSidebarHrefs,
  normalizePinnedSidebarHrefs,
  partitionSidebarPages,
  saveOtherModulesOpen,
  savePinnedSidebarHrefs,
  togglePinnedSidebarHref,
} from '@/lib/sidebar-preferences';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe('sidebar-preferences', () => {
  beforeEach(() => {
    const mockStorage = createMemoryStorage();
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: mockStorage },
      configurable: true,
      writable: true,
    });
  });

  it('returns default 6 pinned and 4 other modules', () => {
    const pages = ALL_SIDEBAR_MODULE_HREFS.map((href) => ({ href }));
    const { pinnedPages, otherPages } = partitionSidebarPages(pages, DEFAULT_PINNED_HREFS);

    expect(pinnedPages.map((p) => p.href)).toEqual([...DEFAULT_PINNED_HREFS]);
    expect(pinnedPages).toHaveLength(6);
    expect(otherPages.map((p) => p.href)).toEqual(['/vehicles', '/shopping', '/vault', '/analytics']);
    expect(otherPages).toHaveLength(4);
  });

  it('always keeps home ("/") pinned and removes invalid/duplicate entries', () => {
    const result = normalizePinnedSidebarHrefs(['/vault', '/unknown', '/vault', '/notes', 123]);
    expect(result).toEqual(['/', '/vault', '/notes']);
  });

  it('falls back to defaults for non-array values', () => {
    expect(normalizePinnedSidebarHrefs(null)).toEqual([...DEFAULT_PINNED_HREFS]);
    expect(normalizePinnedSidebarHrefs('bad')).toEqual([...DEFAULT_PINNED_HREFS]);
  });

  it('toggles modules without allowing home ("/") to be unpinned', () => {
    const afterHomeToggle = togglePinnedSidebarHref(DEFAULT_PINNED_HREFS, ALWAYS_PINNED_HREF);
    expect(afterHomeToggle).toContain('/');
    expect(afterHomeToggle).toHaveLength(DEFAULT_PINNED_HREFS.length);

    const pinnedVault = togglePinnedSidebarHref(DEFAULT_PINNED_HREFS, '/vault');
    expect(pinnedVault).toContain('/vault');

    const unpinnedVault = togglePinnedSidebarHref(pinnedVault, '/vault');
    expect(unpinnedVault).not.toContain('/vault');

    const ignoredUnknown = togglePinnedSidebarHref(DEFAULT_PINNED_HREFS, '/does-not-exist');
    expect(ignoredUnknown).toEqual([...DEFAULT_PINNED_HREFS]);
  });

  it('persists pinned modules and open state per user and recovers from corrupt JSON', () => {
    savePinnedSidebarHrefs('user-a', ['/', '/budget', '/vault']);
    saveOtherModulesOpen('user-a', true);

    expect(loadPinnedSidebarHrefs('user-a')).toEqual(['/', '/budget', '/vault']);
    expect(loadOtherModulesOpen('user-a')).toBe(true);

    // Farklı kullanıcı kendi varsayılanlarını görür
    expect(loadPinnedSidebarHrefs('user-b')).toEqual([...DEFAULT_PINNED_HREFS]);
    expect(loadOtherModulesOpen('user-b')).toBe(false);

    // Bozuk JSON güvenli biçimde varsayılana döner
    window.localStorage.setItem(getPinnedModulesStorageKey('user-c'), '{invalid-json');
    expect(loadPinnedSidebarHrefs('user-c')).toEqual([...DEFAULT_PINNED_HREFS]);

    // Anahtar adları kullanıcıya özeldir
    expect(getPinnedModulesStorageKey('user-a')).not.toBe(getPinnedModulesStorageKey('user-b'));
    expect(getOtherModulesOpenStorageKey('user-a')).not.toBe(getOtherModulesOpenStorageKey('user-b'));
  });
});
