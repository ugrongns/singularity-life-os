'use client';
import { ReactNode, useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  Wallet,
  Car,
  BookOpen,
  Activity,
  ShoppingCart,
  FolderLock,
  BarChart3,
  Settings,
  Lock,
  Sun,
  Moon,
  Mic,
  Menu,
  X,
  Plus,
  ReceiptText,
  CreditCard,
  Camera,
  ScanLine,
  CheckSquare,
  Search,
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  PinOff,
  SlidersHorizontal,
  ChevronDown,
  ChevronRight,
  RotateCcw
} from 'lucide-react';
import {
  ALWAYS_PINNED_HREF,
  DEFAULT_PINNED_HREFS,
  type SidebarModuleHref,
  loadOtherModulesOpen,
  loadPinnedSidebarHrefs,
  partitionSidebarPages,
  saveOtherModulesOpen,
  savePinnedSidebarHrefs,
  togglePinnedSidebarHref
} from '@/lib/sidebar-preferences';
import NotificationHub from './NotificationHub';
import PwaManager from './PwaManager';
import LandingPage from '@/components/landing/LandingPage';
import ModalShell from '@/components/ui/ModalShell';

// Ağır global modaller yalnızca açıldıklarında yüklenir (ilk sayfa JS paketini küçültür)
const ReceiptScanModal = dynamic(() => import('@/components/modals/ReceiptScanModal'), { ssr: false });
const BarcodeScanModal = dynamic(() => import('@/components/modals/BarcodeScanModal'), { ssr: false });
const PlateScanModal = dynamic(() => import('@/components/modals/PlateScanModal'), { ssr: false });
const ManualExpenseModal = dynamic(() => import('@/components/modals/ManualExpenseModal'), { ssr: false });
const VoiceCommandModal = dynamic(() => import('@/components/modals/VoiceCommandModal'), { ssr: false });
const FeatureShowcaseModal = dynamic(() => import('@/components/modals/FeatureShowcaseModal'), { ssr: false });
const AddTaskModal = dynamic(() => import('@/components/modals/AddTaskModal'), { ssr: false });
const CommandPaletteModal = dynamic(() => import('@/components/modals/CommandPaletteModal'), { ssr: false });
const OnboardingModal = dynamic(() => import('@/components/auth/OnboardingModal'), { ssr: false });
const LockScreenModal = dynamic(() => import('@/components/auth/LockScreenModal'), { ssr: false });

interface LayoutUser {
  id: string;
  full_name: string;
  username?: string;
  email?: string;
  avatar_emoji?: string;
  role?: string;
  is_master_account?: boolean;
  family_id?: string | null;
  [key: string]: unknown;
}

interface LayoutNotificationItem {
  id: string;
  title: string;
  subtitle: string;
  module: string;
  icon: string;
  days_left: number;
  priority: 'critical' | 'warning' | 'info';
  due_date: string;
}

interface LayoutNotificationsData {
  notifications: LayoutNotificationItem[];
  critical: number;
  warning: number;
}

interface QuickAccountItem {
  id: string;
  name: string;
  type: string;
  balance: number;
  currency?: string;
  credit_limit?: number;
  overdraft_limit?: number;
  is_active?: number;
  owner_name?: string;
  owner_avatar?: string;
  is_joint?: boolean;
}

interface QuickCategoryItem {
  id: string;
  name: string;
  type?: string;
  icon?: string;
}

interface SharedLayoutProps {
  children: ReactNode;
  notifications?: LayoutNotificationsData;
  skipSessionFetch?: boolean;
}

// Sayfa geçişlerinde (route navigation) tekrar tekrar beyaz ekran ve oturum/bildirim sorgusu oluşmasını önleyen istemci önbellekleri (60 sn TTL)
const CLIENT_CACHE_TTL_MS = 60_000;
let _clientSessionCache: { isInitialized: boolean; isAuthenticated: boolean; user: LayoutUser | null; fetchedAt: number } | null = null;
let _clientNotifCache: { data: LayoutNotificationsData; fetchedAt: number } | null = null;
let _inFlightNotifPromise: Promise<LayoutNotificationsData | null> | null = null;

/**
 * Ana Sayfa composite yanıtından gelen oturum verisiyle SharedLayout istemci önbelleğini besler
 * (mükerrer /api/auth/session isteğini önler).
 */
export function seedClientSessionCache(session: {
  is_initialized?: boolean;
  is_authenticated?: boolean;
  user?: LayoutUser | null;
}) {
  _clientSessionCache = {
    isInitialized: session.is_initialized ?? true,
    isAuthenticated: Boolean(session.is_authenticated),
    user: session.user || null,
    fetchedAt: Date.now()
  };
}

async function fetchNotificationsCached(): Promise<LayoutNotificationsData | null> {
  if (_clientNotifCache && Date.now() - _clientNotifCache.fetchedAt < CLIENT_CACHE_TTL_MS) {
    return _clientNotifCache.data;
  }
  if (!_inFlightNotifPromise) {
    _inFlightNotifPromise = fetch('/api/notifications')
      .then((res) => res.json())
      .then((json) => {
        if (json?.success && json.data) {
          const data = {
            notifications: json.data.notifications || [],
            critical: json.data.critical || 0,
            warning: json.data.warning || 0
          };
          _clientNotifCache = { data, fetchedAt: Date.now() };
          return data;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        _inFlightNotifPromise = null;
      });
  }
  return _inFlightNotifPromise;
}

export default function SharedLayout({ children, notifications, skipSessionFetch = false }: SharedLayoutProps) {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [pinnedHrefs, setPinnedHrefs] = useState<SidebarModuleHref[]>([...DEFAULT_PINNED_HREFS]);
  const [isOtherModulesOpen, setIsOtherModulesOpen] = useState(false);
  const [isEditingSidebar, setIsEditingSidebar] = useState(false);
  const [isQuickMenuOpen, setIsQuickMenuOpen] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<'receipt' | 'barcode' | 'plate' | 'manual' | 'voice' | 'showcase' | 'task' | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Auth & Lock State
  const [authSession, setAuthSession] = useState<{
    isInitialized: boolean;
    isAuthenticated: boolean;
    user: LayoutUser | null;
    loading: boolean;
  }>(() => ({
    isInitialized: _clientSessionCache ? _clientSessionCache.isInitialized : true,
    isAuthenticated: _clientSessionCache ? _clientSessionCache.isAuthenticated : skipSessionFetch,
    user: _clientSessionCache ? _clientSessionCache.user : null,
    loading: skipSessionFetch ? false : !_clientSessionCache
  }));

  const [isScreenLocked, setIsScreenLocked] = useState(() => {
    return typeof window !== 'undefined' && sessionStorage.getItem('singularity_locked') === 'true';
  });
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [cachedNotifs, setCachedNotifs] = useState<LayoutNotificationsData>(
    () => notifications || _clientNotifCache?.data || { notifications: [], critical: 0, warning: 0 }
  );

  // Hızlı işlem modalları için hesap + kategori + aile üyesi verisi (ihtiyaca göre lazy yüklenir)
  const [quickData, setQuickData] = useState<{
    accounts: QuickAccountItem[];
    categories: QuickCategoryItem[];
    members: Array<{ id: string; name: string; avatar: string }>;
  }>({ accounts: [], categories: [], members: [] });
  const quickBudgetLoadedRef = useRef(false);
  const quickMembersLoadedRef = useRef(false);

  const loadQuickData = async (scope: 'budget' | 'members' = 'budget', force = false) => {
    if (scope === 'members') {
      if (quickMembersLoadedRef.current && !force) return;
      try {
        const res = await fetch('/api/family-members');
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setQuickData((prev) => ({
            ...prev,
            members: json.data.map((m: { id: string; name: string; avatar?: string }) => ({
              id: m.id,
              name: m.name,
              avatar: m.avatar || '👤'
            }))
          }));
          quickMembersLoadedRef.current = true;
        }
      } catch {
        // sessizce geç — modal boş liste gösterecek
      }
      return;
    }

    if (quickBudgetLoadedRef.current && !force) return;
    try {
      const res = await fetch('/api/budget');
      const json = await res.json();
      if (json.success && json.data) {
        const budgetMembers = json.data.monthlySummary?.familyMembers || [];
        setQuickData((prev) => ({
          accounts: json.data.accounts || [],
          categories: json.data.categories || [],
          members: budgetMembers.length > 0 ? budgetMembers : prev.members
        }));
        quickBudgetLoadedRef.current = true;
        if (budgetMembers.length > 0) quickMembersLoadedRef.current = true;
      }
    } catch {
      // sessizce geç — modal boş gösterecek
    }
  };

  const checkSession = async () => {
    try {
      const res = await fetch('/api/auth/session', {
        cache: 'no-store',
        credentials: 'same-origin'
      });
      const json = await res.json();
      if (json.success && json.data) {
        const nextState = {
          isInitialized: json.data.is_initialized,
          isAuthenticated: json.data.is_authenticated,
          user: json.data.user,
          fetchedAt: Date.now()
        };
        _clientSessionCache = nextState;
        if (json.data.is_locked) {
          setIsScreenLocked(true);
          if (typeof window !== 'undefined') {
            sessionStorage.setItem('singularity_locked', 'true');
          }
        }
        setAuthSession({
          isInitialized: nextState.isInitialized,
          isAuthenticated: nextState.isAuthenticated,
          user: nextState.user,
          loading: false
        });
      } else {
        setAuthSession({
          isInitialized: true,
          isAuthenticated: false,
          user: null,
          loading: false
        });
      }
    } catch {
      setAuthSession({
        isInitialized: true,
        isAuthenticated: false,
        user: null,
        loading: false
      });
    }
  };

  useEffect(() => {
    setMounted(true);
    // 60sn içinde doğrulanmış oturum varsa (veya Ana Sayfa composite oturumu sağlayacaksa) mükerrer /api/auth/session çağrısını atla
    if (!skipSessionFetch && (!_clientSessionCache || Date.now() - _clientSessionCache.fetchedAt >= CLIENT_CACHE_TTL_MS)) {
      checkSession();
    }
    // Bildirim prop'u verilmediyse arka planda (sayfayı bloklamadan) 60sn önbellekli çek
    if (!notifications) {
      void fetchNotificationsCached().then((data) => {
        if (data) setCachedNotifs(data);
      });
    }
    // Tema ve sol menü tercihini yükle (layout.tsx ile aynı sistem tercihi kuralı)
    const storedTheme = localStorage.getItem('singularity_theme') as 'dark' | 'light' | null;
    const savedTheme =
      storedTheme === 'light' || storedTheme === 'dark'
        ? storedTheme
        : window.matchMedia('(prefers-color-scheme: light)').matches
          ? 'light'
          : 'dark';
    setTheme(savedTheme);
    document.documentElement.setAttribute('data-theme', savedTheme);
    const savedSidebarCollapsed = localStorage.getItem('singularity_sidebar_collapsed') === 'true';
    setIsSidebarCollapsed(savedSidebarCollapsed);

    const onLockScreenEvent = () => {
      setIsScreenLocked(true);
      _clientSessionCache = null;
      _clientNotifCache = null;
      setCachedNotifs({ notifications: [], critical: 0, warning: 0 });
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('singularity_locked', 'true');
      }
      void fetch('/api/auth/lock', { method: 'POST' }).catch(() => {});
    };

    const onOpenModalEvent = (e: Event) => {
      const modal = (e as CustomEvent<{ modal?: typeof activeModal }>).detail?.modal;
      if (modal) {
        if (modal === 'task') void loadQuickData('members');
        else if (modal === 'receipt' || modal === 'manual') void loadQuickData('budget');
        setActiveModal(modal);
      }
    };

    const onRefreshEvent = () => {
      quickBudgetLoadedRef.current = false;
      quickMembersLoadedRef.current = false;
      _clientNotifCache = null;
      void fetchNotificationsCached().then((data) => {
        if (data) setCachedNotifs(data);
      });
    };

    window.addEventListener('singularity-lock-screen', onLockScreenEvent);
    window.addEventListener('singularity-open-modal', onOpenModalEvent);
    window.addEventListener('singularity-refresh', onRefreshEvent);

    return () => {
      window.removeEventListener('singularity-lock-screen', onLockScreenEvent);
      window.removeEventListener('singularity-open-modal', onOpenModalEvent);
      window.removeEventListener('singularity-refresh', onRefreshEvent);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Global olay dinleyicileri yalnızca bileşen mount olduğunda bağlanır
  }, []);

  // Kullanıcı bazlı sol menü sabitleme ve katlanabilir grup tercihlerini yükle
  useEffect(() => {
    if (!mounted) return;
    const userId = authSession.user?.id || null;
    setPinnedHrefs(loadPinnedSidebarHrefs(userId));
    setIsOtherModulesOpen(loadOtherModulesOpen(userId));
  }, [mounted, authSession.user?.id]);

  // Dışarıdan (ör. Ana Sayfa composite) gelen bildirimleri istemci önbelleğiyle senkronize tut
  useEffect(() => {
    if (notifications && (notifications.notifications.length > 0 || notifications.critical > 0 || notifications.warning > 0)) {
      _clientNotifCache = { data: notifications, fetchedAt: Date.now() };
      setCachedNotifs(notifications);
    }
  }, [notifications]);

  // Modaller veya Drawer açıkken arkadaki sayfanın kaymasını engelle
  useEffect(() => {
    if (activeModal || isQuickMenuOpen || isMobileDrawerOpen || isScreenLocked || isCommandPaletteOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [activeModal, isQuickMenuOpen, isMobileDrawerOpen, isScreenLocked, isCommandPaletteOpen]);

  const toggleSidebar = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('singularity_sidebar_collapsed', String(next));
      if (next) setIsEditingSidebar(false);
      return next;
    });
  };

  const handleTogglePin = (href: string) => {
    const userId = authSession.user?.id || null;
    setPinnedHrefs((prev) => {
      const next = togglePinnedSidebarHref(prev, href);
      return savePinnedSidebarHrefs(userId, next);
    });
  };

  const handleResetPinned = () => {
    const userId = authSession.user?.id || null;
    const saved = savePinnedSidebarHrefs(userId, DEFAULT_PINNED_HREFS);
    setPinnedHrefs(saved);
    showToast('📌 Sol menü varsayılan sıraya döndürüldü.');
  };

  const handleToggleOtherModules = () => {
    const userId = authSession.user?.id || null;
    setIsOtherModulesOpen((prev) => {
      const next = !prev;
      saveOtherModulesOpen(userId, next);
      return next;
    });
  };

  // Klavye Ergonomisi: Ctrl+K / Cmd+K Komut Paleti, Ctrl+B / Cmd+B Sol Menü & ESC kapatma
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      const isEditableTarget =
        Boolean(target) &&
        (target?.tagName === 'INPUT' ||
          target?.tagName === 'TEXTAREA' ||
          target?.tagName === 'SELECT' ||
          target?.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsQuickMenuOpen(false);
        setIsMobileDrawerOpen(false);
        setIsCommandPaletteOpen(prev => !prev);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        if (isEditableTarget) return;
        e.preventDefault();
        toggleSidebar();
        return;
      }
      if (e.key === 'Escape') {
        if (isCommandPaletteOpen) {
          setIsCommandPaletteOpen(false);
        } else if (activeModal) {
          setActiveModal(null);
        } else if (isQuickMenuOpen) {
          setIsQuickMenuOpen(false);
        } else if (isMobileDrawerOpen) {
          setIsMobileDrawerOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeModal, isQuickMenuOpen, isMobileDrawerOpen, isCommandPaletteOpen]);

  const handleQuickWater = async () => {
    try {
      const res = await fetch('/api/health/water', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'log_water', amount_ml: 250 })
      });
      const json = await res.json();
      if (json.success) {
        showToast('💧 +250 ml su tüketimi kaydedildi!');
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
      } else {
        showToast(json.error || 'Su kaydı eklenemedi.');
      }
    } catch {
      showToast('Su kaydı eklenirken bağlantı hatası oluştu.');
    }
  };

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    localStorage.setItem('singularity_theme', nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
  };

  const handleLock = () => {
    setIsScreenLocked(true);
    _clientSessionCache = null;
    _clientNotifCache = null;
    setCachedNotifs({ notifications: [], critical: 0, warning: 0 });
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('singularity_locked', 'true');
    }
    void fetch('/api/auth/lock', { method: 'POST' }).catch(() => {});
    showToast('🔒 Ekran kilitlendi. Açmak için PIN kodunuzu girin.');
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const sidebarPages = [
    { href: '/',          icon: Home,         color: 'blue',    label: 'Ana Sayfa' },
    { href: '/tasks',     icon: CheckSquare,  color: 'emerald', label: 'Planlama & İcra' },
    { href: '/health',    icon: Activity,     color: 'rose',    label: 'Sağlık & Yaşam' },
    { href: '/library',   icon: BookOpen,     color: 'amber',   label: 'Kütüphane' },
    { href: '/notes',     icon: FileText,     color: 'indigo',  label: 'Notlar & İkinci Beyin' },
    { href: '/budget',    icon: Wallet,       color: 'emerald', label: 'Finans & Bütçe' },
    { href: '/vehicles',  icon: Car,          color: 'cyan',    label: 'Araç & Ev' },
    { href: '/shopping',  icon: ShoppingCart, color: 'amber',   label: 'Market Listesi' },
    { href: '/vault',     icon: FolderLock,   color: 'indigo',  label: 'Dijital Kasa' },
    { href: '/analytics', icon: BarChart3,    color: 'purple',  label: 'Vizyon & Analitik' },
  ];

  const isRouteActiveForPage = (href: string) =>
    pathname === href ||
    (href !== '/' && pathname.startsWith(href)) ||
    (href === '/health' && (pathname === '/wellness' || pathname === '/boost')) ||
    (href === '/tasks' && (pathname === '/calendar' || pathname === '/habits')) ||
    (href === '/analytics' && pathname === '/okr');

  const { pinnedPages, otherPages } = partitionSidebarPages(sidebarPages, pinnedHrefs);
  const isOtherRouteActive = otherPages.some((p) => isRouteActiveForPage(p.href));
  const showOtherExpanded = isOtherModulesOpen || isOtherRouteActive || isEditingSidebar;
  const pinnedHrefSet = new Set<string>(pinnedPages.map((p) => p.href));

  if (!mounted || authSession.loading) {
    return null;
  }

  // Sistem henüz initialize edilmemişse OnboardingModal gösterilir
  if (!authSession.isInitialized) {
    return (
      <>
        <LandingPage />
        <OnboardingModal
          isOpen={true}
          onSuccess={(newUser) => {
            const nextState = { isInitialized: true, isAuthenticated: true, user: newUser, fetchedAt: Date.now() };
            _clientSessionCache = nextState;
            setAuthSession({ isInitialized: true, isAuthenticated: true, user: newUser, loading: false });
            showToast(`🎉 Hoş geldiniz, ${newUser.full_name}!`);
          }}
        />
      </>
    );
  }

  // Oturum açılmamışsa Tanıtım, Giriş Yap & Kaydol Sayfası (LandingPage) gösterilir
  if (!authSession.isAuthenticated) {
    return <LandingPage />;
  }

  return (
    <>
      {/* Desktop Sidebar Navigation (260px ↔ 72px Açılır Kapanır Sol Menü) */}
      <aside className={`sidebar-nav ${isSidebarCollapsed ? 'collapsed' : ''}`} aria-label="Masaüstü Navigasyon">
        <div className="sidebar-header-row">
          <div
            className="sidebar-brand"
            onClick={() => setActiveModal('showcase')}
            title="Singularity Özellik Vitrini"
          >
            <div className="icon-badge" style={{ width: '36px', height: '36px', borderRadius: '10px' }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- Yerel SVG uygulama logosu */}
              <img src="/icon.svg" alt="Singularity" style={{ width: '22px', height: '22px' }} />
            </div>
            {!isSidebarCollapsed && (
              <div className="sidebar-brand-text" style={{ minWidth: 0 }}>
                <div className="brand-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>Singularity OS</span>
                  <span style={{ fontSize: '10px', background: 'var(--emerald-bg)', color: 'var(--emerald)', padding: '1px 6px', borderRadius: '4px', fontWeight: 800 }}>
                    v2.1
                  </span>
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Kişisel & Aile Yönetimi</div>
              </div>
            )}
          </div>
          <button
            type="button"
            className="sidebar-toggle-btn"
            onClick={toggleSidebar}
            title={isSidebarCollapsed ? 'Menüyü Genişlet (Ctrl+B)' : 'Menüyü Daralt (Ctrl+B)'}
            aria-label={isSidebarCollapsed ? 'Sol Menüyü Genişlet' : 'Sol Menüyü Daralt'}
            aria-expanded={!isSidebarCollapsed}
          >
            {isSidebarCollapsed ? <PanelLeftOpen size={17} strokeWidth={1.75} /> : <PanelLeftClose size={17} strokeWidth={1.75} />}
          </button>
        </div>

        {/* Global Arama & Komut Paleti Tetikleyici */}
        <button
          type="button"
          className="sidebar-search-btn"
          onClick={() => setIsCommandPaletteOpen(true)}
          title="Ara veya Komut Çalıştır (Ctrl+K)"
          aria-label="Global Arama ve Komut Paleti (Ctrl+K)"
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
            <Search size={15} />
            {!isSidebarCollapsed && <span>Ara veya komut...</span>}
          </span>
          {!isSidebarCollapsed && (
            <kbd
              style={{
                fontSize: '10px',
                fontWeight: 800,
                padding: '2px 5px',
                borderRadius: '5px',
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                color: 'var(--text-main)'
              }}
            >
              Ctrl+K
            </kbd>
          )}
        </button>

        {/* Hızlı Ekle / Tara Butonu */}
        <button
          className="sidebar-quick-btn"
          onClick={() => setIsQuickMenuOpen(!isQuickMenuOpen)}
          title={isSidebarCollapsed ? 'Hızlı İşlem / Tara' : undefined}
          aria-label="Hızlı İşlem / Tara Menüsü"
        >
          <Plus size={16} strokeWidth={2.4} />
          {!isSidebarCollapsed && <span>Hızlı İşlem / Tara</span>}
        </button>

        {/* Modül Linkleri (Sabitlenenler + Katlanabilir Diğer Modüller) */}
        <div className="sidebar-menu-list">
          {!isSidebarCollapsed && (
            <div className="sidebar-section-header">
              <span>Modüller</span>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                {isEditingSidebar && (
                  <button
                    type="button"
                    className="sidebar-reset-btn"
                    onClick={handleResetPinned}
                    title="Varsayılan düzene sıfırla"
                    aria-label="Sol menüyü varsayılan düzene sıfırla"
                  >
                    <RotateCcw size={12} strokeWidth={2} />
                  </button>
                )}
                <button
                  type="button"
                  className={`sidebar-edit-btn ${isEditingSidebar ? 'editing' : ''}`}
                  onClick={() => setIsEditingSidebar((prev) => !prev)}
                  aria-pressed={isEditingSidebar}
                  title={isEditingSidebar ? 'Düzenlemeyi bitir' : 'Sabitlenen modülleri düzenle'}
                >
                  <SlidersHorizontal size={12} strokeWidth={2} />
                  <span>{isEditingSidebar ? 'Bitti' : 'Düzenle'}</span>
                </button>
              </div>
            </div>
          )}

          {pinnedPages.map((page) => {
            const isActive = isRouteActiveForPage(page.href);
            const IconComponent = page.icon;
            const isLockedHome = page.href === ALWAYS_PINNED_HREF;
            return (
              <div key={page.href} className={`sidebar-item-row ${isEditingSidebar && !isSidebarCollapsed ? 'editing' : ''}`}>
                <Link
                  href={page.href}
                  className={`sidebar-item ${isActive ? 'active' : ''}`}
                  title={isSidebarCollapsed ? page.label : undefined}
                  aria-label={isSidebarCollapsed ? page.label : undefined}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <div className={`icon-badge icon-badge-${page.color}`}>
                    <IconComponent size={18} strokeWidth={1.75} />
                  </div>
                  {!isSidebarCollapsed && <span className="sidebar-item-label">{page.label}</span>}
                </Link>
                {isEditingSidebar && !isSidebarCollapsed && !isLockedHome && (
                  <button
                    type="button"
                    className="sidebar-pin-btn pinned"
                    onClick={() => handleTogglePin(page.href)}
                    title={`${page.label} modülünü "Diğer Modüller"e taşı`}
                    aria-label={`${page.label} sabitlemesini kaldır`}
                  >
                    <PinOff size={14} strokeWidth={2} />
                  </button>
                )}
              </div>
            );
          })}

          {otherPages.length > 0 && (
            isSidebarCollapsed ? (
              <>
                <div className="sidebar-collapsed-divider" role="separator" aria-label="Diğer Modüller" />
                {otherPages.map((page) => {
                  const isActive = isRouteActiveForPage(page.href);
                  const IconComponent = page.icon;
                  return (
                    <Link
                      key={page.href}
                      href={page.href}
                      className={`sidebar-item ${isActive ? 'active' : ''}`}
                      title={page.label}
                      aria-label={page.label}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      <div className={`icon-badge icon-badge-${page.color}`}>
                        <IconComponent size={18} strokeWidth={1.75} />
                      </div>
                    </Link>
                  );
                })}
              </>
            ) : (
              <div className="sidebar-other-group">
                <button
                  type="button"
                  className={`sidebar-other-toggle ${isOtherRouteActive ? 'has-active' : ''}`}
                  onClick={handleToggleOtherModules}
                  aria-expanded={showOtherExpanded}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    {showOtherExpanded ? <ChevronDown size={14} strokeWidth={2.2} /> : <ChevronRight size={14} strokeWidth={2.2} />}
                    <span>Diğer Modüller</span>
                  </span>
                  <span className="sidebar-other-count">{otherPages.length}</span>
                </button>
                {showOtherExpanded && (
                  <div className="sidebar-other-list">
                    {otherPages.map((page) => {
                      const isActive = isRouteActiveForPage(page.href);
                      const IconComponent = page.icon;
                      return (
                        <div key={page.href} className={`sidebar-item-row ${isEditingSidebar ? 'editing' : ''}`}>
                          <Link
                            href={page.href}
                            className={`sidebar-item ${isActive ? 'active' : ''}`}
                            aria-current={isActive ? 'page' : undefined}
                          >
                            <div className={`icon-badge icon-badge-${page.color}`}>
                              <IconComponent size={18} strokeWidth={1.75} />
                            </div>
                            <span className="sidebar-item-label">{page.label}</span>
                          </Link>
                          {isEditingSidebar && (
                            <button
                              type="button"
                              className="sidebar-pin-btn"
                              onClick={() => handleTogglePin(page.href)}
                              title={`${page.label} modülünü üste sabitle`}
                              aria-label={`${page.label} modülünü sabitle`}
                            >
                              <Pin size={14} strokeWidth={2} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )
          )}
        </div>

        {/* Sidebar Alt Butonlar */}
        <div className="sidebar-footer">
          <Link
            href="/settings"
            className={`sidebar-item ${pathname === '/settings' ? 'active' : ''}`}
            title={isSidebarCollapsed ? 'Ayarlar & Yedekleme' : undefined}
            aria-label={isSidebarCollapsed ? 'Ayarlar & Yedekleme' : undefined}
            aria-current={pathname === '/settings' ? 'page' : undefined}
          >
            <div className="icon-badge icon-badge-slate">
              <Settings size={18} strokeWidth={1.75} />
            </div>
            {!isSidebarCollapsed && <span>Ayarlar & Yedekleme</span>}
          </Link>
          <button
            className="sidebar-item"
            onClick={handleLock}
            style={{ width: '100%', background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left' }}
            title={isSidebarCollapsed ? 'Ekranı Kilitle' : undefined}
            aria-label="Ekranı Kilitle"
          >
            <div className="icon-badge icon-badge-rose">
              <Lock size={18} strokeWidth={1.75} />
            </div>
            {!isSidebarCollapsed && <span>Ekranı Kilitle</span>}
          </button>
        </div>
      </aside>

      {/* Main Layout Content Canvas */}
      <div className={`layout-content-wrapper ${isSidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
        <div className="app-container">
          {/* Toast Notification */}
          {toastMsg && (
            <div className="toast-glass" role="status" aria-live="polite">
              {toastMsg}
            </div>
          )}

          {/* Header */}
          <header className="app-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: '1 1 auto', overflow: 'hidden' }}>
              <button
                className="mobile-hamburger-btn"
                onClick={() => setIsMobileDrawerOpen(true)}
                aria-label="Tüm Menüyü Aç"
                style={{
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-md)',
                  width: '44px',
                  height: '44px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: 'var(--text-main)',
                  flexShrink: 0
                }}
              >
                <Menu size={20} strokeWidth={1.75} />
              </button>

              <div
                className="brand-badge"
                onClick={() => setActiveModal('showcase')}
                style={{ cursor: 'pointer', userSelect: 'none', display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: '1 1 auto', overflow: 'hidden' }}
                title="Singularity Özellik Vitrini"
              >
                <div className="icon-badge header-brand-icon" style={{ width: '36px', height: '36px', borderRadius: '10px', flexShrink: 0 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- Yerel SVG uygulama logosu */}
                  <img src="/icon.svg" alt="Singularity" className="header-brand-logo" style={{ width: '22px', height: '22px' }} />
                </div>
                <div style={{ minWidth: 0, overflow: 'hidden', flex: '1 1 auto' }}>
                  <div className="brand-title header-brand-title" style={{ display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap', overflow: 'hidden' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      Singularity<span className="header-brand-sub"> Life OS</span>
                    </span>
                    <span className="header-version-badge" style={{ fontSize: '10px', background: 'var(--emerald-bg)', color: 'var(--emerald)', padding: '1px 6px', borderRadius: '4px', fontWeight: 800, flexShrink: 0 }}>
                      v2.1
                    </span>
                  </div>
                  <div className="header-subtitle" style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                    Kişisel & Aile Yönetim Merkezi
                  </div>
                </div>
              </div>
            </div>

            <div className="header-actions" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
              {/* 🔍 Global Arama & Komut Paleti Butonu */}
              <button
                className="header-action-btn"
                onClick={() => setIsCommandPaletteOpen(true)}
                style={{
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  borderRadius: '50%',
                  width: '44px',
                  height: '44px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: 'var(--text-main)',
                  transition: 'all 0.15s'
                }}
                title="Ara veya Komut Çalıştır (Ctrl+K)"
                aria-label="Global Arama ve Komut Paleti"
              >
                <Search size={18} strokeWidth={1.75} />
              </button>

              {/* 🌙 / ☀️ Dark/Light Tema Butonu */}
              <button
                className="header-action-btn"
                onClick={toggleTheme}
                style={{
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  borderRadius: '50%',
                  width: '44px',
                  height: '44px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: 'var(--text-main)',
                  transition: 'all 0.15s'
                }}
                title={theme === 'dark' ? 'Aydınlık Moda Geç' : 'Karanlık Moda Geç'}
                aria-label="Tema Değiştir"
              >
                {theme === 'dark' ? <Sun size={18} strokeWidth={1.75} /> : <Moon size={18} strokeWidth={1.75} />}
              </button>

              {/* Hızlı Sesli Komut Butonu */}
              <button
                className="header-action-btn"
                onClick={() => setActiveModal('voice')}
                style={{
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  borderRadius: '50%',
                  width: '44px',
                  height: '44px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: 'var(--text-main)',
                  transition: 'all 0.15s'
                }}
                title="Sesli Çoklu Komut"
                aria-label="Sesli Çoklu Komut"
              >
                <Mic size={18} strokeWidth={1.75} />
              </button>

              {(() => {
                const activeNotifs = notifications || cachedNotifs;
                return (
                  <NotificationHub
                    notifications={activeNotifs.notifications}
                    critical={activeNotifs.critical}
                    warning={activeNotifs.warning}
                  />
                );
              })()}

              {/* Kilit Butonu */}
              <button
                className="header-action-btn"
                onClick={handleLock}
                style={{
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  borderRadius: '50%',
                  width: '44px',
                  height: '44px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: 'var(--text-main)'
                }}
                title="Ekranı Kilitle"
                aria-label="Ekranı Kilitle"
              >
                <Lock size={18} strokeWidth={1.75} />
              </button>
            </div>
          </header>

          {/* Page Content */}
          <main style={{ flex: 1, paddingBottom: '40px', minWidth: 0 }}>
            {children}
          </main>
        </div>
      </div>

      {/* Quick Action Drawer / Menu (FAB Menüsü) */}
      <ModalShell
        isOpen={isQuickMenuOpen}
        onClose={() => setIsQuickMenuOpen(false)}
        ariaLabel="Hızlı İşlem ve Akıllı Tarama Menüsü"
        overlayStyle={{ zIndex: 998 }}
        contentClassName="bottom-sheet quick-action-sheet"
        contentStyle={{
          maxWidth: '440px',
          padding: '20px 20px calc(24px + env(safe-area-inset-bottom, 0px))',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px'
        }}
      >
            <div className="sheet-handle" />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '10px', borderBottom: '1px solid var(--border)' }}>
              <div>
                <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ color: 'var(--emerald)' }}>⚡</span> Hızlı İşlem & Akıllı Tarama
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Anında sesle kaydet veya yapay zeka ile tara</div>
              </div>
              <button
                onClick={() => setIsQuickMenuOpen(false)}
                className="modal-close-btn"
                aria-label="Kapat"
                style={{ width: '32px', height: '32px', minWidth: '32px', minHeight: '32px' }}
              >
                <X size={16} strokeWidth={1.75} />
              </button>
            </div>

            {/* Sayfaya Duyarlı Önerilen Hızlı İşlem */}
            {(() => {
              const contextual = pathname.startsWith('/budget')
                ? { label: 'Hızlı Harcama / Gelir Ekle', desc: 'Bütçe sayfası için önerilen işlem', icon: '💸', action: () => { void loadQuickData('budget'); setIsQuickMenuOpen(false); setActiveModal('manual'); } }
                : pathname.startsWith('/library')
                ? { label: 'Kitap Barkodu / ISBN Tara', desc: 'Kütüphane için önerilen işlem', icon: '📚', action: () => { setIsQuickMenuOpen(false); setActiveModal('barcode'); } }
                : pathname.startsWith('/vehicles')
                ? { label: 'Akaryakıt / Servis Fişi Tara', desc: 'Araç & Ev için önerilen işlem', icon: '🧾', action: () => { void loadQuickData('budget'); setIsQuickMenuOpen(false); setActiveModal('receipt'); } }
                : pathname.startsWith('/health') || pathname.startsWith('/wellness') || pathname.startsWith('/boost')
                ? { label: '+250 ml Su Ekle', desc: 'Sağlık & Yaşam için önerilen işlem', icon: '💧', action: () => { setIsQuickMenuOpen(false); handleQuickWater(); } }
                : { label: 'Yeni Görev / MIT Ekle', desc: 'Hızlı planlama için önerilen işlem', icon: '✅', action: () => { void loadQuickData('members'); setIsQuickMenuOpen(false); setActiveModal('task'); } };

              return (
                <button
                  onClick={contextual.action}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-md)',
                    background: 'rgba(59, 130, 246, 0.1)',
                    border: '1px solid rgba(59, 130, 246, 0.35)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    cursor: 'pointer',
                    textAlign: 'left'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                    <span style={{ fontSize: '20px' }}>{contextual.icon}</span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)' }}>
                        ⚡ {contextual.label}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{contextual.desc}</div>
                    </div>
                  </div>
                  <span style={{ fontSize: '10px', fontWeight: 800, color: '#3B82F6', background: 'rgba(59, 130, 246, 0.14)', padding: '3px 8px', borderRadius: '999px', flexShrink: 0 }}>
                    Önerilen
                  </span>
                </button>
              );
            })()}

            {/* Sesli Komut Hero Banner */}
            <button
              onClick={() => { setIsQuickMenuOpen(false); setActiveModal('voice'); }}
              style={{
                width: '100%',
                padding: '14px 16px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--emerald-bg)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                color: 'var(--emerald)',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
                cursor: 'pointer',
                textAlign: 'left',
                boxShadow: '0 2px 10px rgba(16, 185, 129, 0.12)',
                transition: 'all 0.15s ease'
              }}
            >
              <div className="icon-badge icon-badge-emerald" style={{ width: '42px', height: '42px', minWidth: '42px', minHeight: '42px' }}>
                <Mic size={22} strokeWidth={1.75} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)' }}>Sesli Çoklu Komut Girişi</div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Doğal dille harcama, fiş veya not aktar</div>
              </div>
            </button>

            {/* Yeni Görev / Odak Belirle Hızlı Butonu */}
            <button
              onClick={() => {
                void loadQuickData('members');
                setIsQuickMenuOpen(false);
                setActiveModal('task');
              }}
              style={{
                width: '100%',
                padding: '12px 16px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                color: 'var(--text-main)',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                cursor: 'pointer',
                textAlign: 'left'
              }}
            >
              <div className="icon-badge icon-badge-emerald" style={{ width: '38px', height: '38px', minWidth: '38px', minHeight: '38px' }}>
                <CheckSquare size={18} strokeWidth={2} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '13px', fontWeight: 800 }}>Yeni Görev / Odak Belirle</div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Günün 3 odağı (MIT) veya alt görevler</div>
              </div>
            </button>

            {/* 4'lü Hızlı Eylem Grid'i */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <button
                onClick={() => { void loadQuickData('budget'); setIsQuickMenuOpen(false); setActiveModal('receipt'); }}
                className="btn-subtle"
                style={{
                  padding: '14px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '8px',
                  borderRadius: 'var(--radius-md)',
                  minHeight: '84px',
                  minWidth: '44px'
                }}
              >
                <div className="icon-badge icon-badge-blue">
                  <ReceiptText size={20} strokeWidth={1.75} />
                </div>
                <span style={{ fontSize: '12px', fontWeight: 600 }}>Fiş / Fatura Tara</span>
              </button>

              <button
                onClick={() => { void loadQuickData('budget'); setIsQuickMenuOpen(false); setActiveModal('manual'); }}
                className="btn-subtle"
                style={{
                  padding: '14px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '8px',
                  borderRadius: 'var(--radius-md)',
                  minHeight: '84px',
                  minWidth: '44px'
                }}
              >
                <div className="icon-badge icon-badge-indigo">
                  <CreditCard size={20} strokeWidth={1.75} />
                </div>
                <span style={{ fontSize: '12px', fontWeight: 600 }}>Hızlı Harcama</span>
              </button>

              <button
                onClick={() => { setIsQuickMenuOpen(false); setActiveModal('plate'); }}
                className="btn-subtle"
                style={{
                  padding: '14px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '8px',
                  borderRadius: 'var(--radius-md)',
                  minHeight: '84px',
                  minWidth: '44px'
                }}
              >
                <div className="icon-badge icon-badge-amber">
                  <Camera size={20} strokeWidth={1.75} />
                </div>
                <span style={{ fontSize: '12px', fontWeight: 600 }}>Tabak Tara</span>
              </button>

              <button
                onClick={() => { setIsQuickMenuOpen(false); setActiveModal('barcode'); }}
                className="btn-subtle"
                style={{
                  padding: '14px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '8px',
                  borderRadius: 'var(--radius-md)',
                  minHeight: '84px',
                  minWidth: '44px'
                }}
              >
                <div className="icon-badge icon-badge-cyan">
                  <ScanLine size={20} strokeWidth={1.75} />
                </div>
                <span style={{ fontSize: '12px', fontWeight: 600 }}>Barkod Tara</span>
              </button>
            </div>
      </ModalShell>

      {/* Mobile Bottom Dock Navigation (5 Eşit Sütunlu Grid - Kusursuz Merkezde +) */}
      <nav className="bottom-dock" aria-label="Alt Navigasyon">
        {/* 1. Ana Sayfa */}
        {(() => {
          const isActive = pathname === '/';
          return (
            <Link
              href="/"
              className="dock-nav-item"
              style={{ color: isActive ? 'var(--emerald)' : 'var(--text-muted)' }}
              aria-current={isActive ? 'page' : undefined}
            >
              <Home size={20} strokeWidth={1.75} />
              <span style={{ fontSize: '10px', fontWeight: isActive ? 700 : 500 }}>Ana</span>
              {isActive && <div className="dock-active-pill" />}
            </Link>
          );
        })()}

        {/* 2. Finans & Bütçe */}
        {(() => {
          const isActive = pathname.startsWith('/budget');
          return (
            <Link
              href="/budget"
              className="dock-nav-item"
              style={{ color: isActive ? 'var(--emerald)' : 'var(--text-muted)' }}
              aria-current={isActive ? 'page' : undefined}
            >
              <Wallet size={20} strokeWidth={1.75} />
              <span style={{ fontSize: '10px', fontWeight: isActive ? 700 : 500 }}>Finans</span>
              {isActive && <div className="dock-active-pill" />}
            </Link>
          );
        })()}

        {/* 3. Ortadaki Hızlı Ekle / Tara Butonu (FAB) */}
        <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <button
            id="quick-scan-btn"
            onClick={() => setIsQuickMenuOpen(!isQuickMenuOpen)}
            aria-label="Hızlı İşlem / Ekle"
            style={{
              width: '46px',
              height: '46px',
              borderRadius: '50%',
              background: isQuickMenuOpen ? 'var(--text-main)' : 'linear-gradient(135deg, #10B981, #059669)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 4px 14px rgba(16,185,129,0.45)',
              cursor: 'pointer',
              color: isQuickMenuOpen ? 'var(--bg)' : 'white',
              border: '3px solid var(--surface)',
              transition: 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), background 0.2s',
              transform: isQuickMenuOpen ? 'rotate(45deg)' : 'none',
              padding: 0,
              margin: 0
            }}
          >
            <Plus size={22} strokeWidth={2.4} />
          </button>
        </div>

        {/* 4. Sağlık & Beslenme */}
        {(() => {
          const isActive = pathname.startsWith('/health') || pathname === '/wellness' || pathname === '/boost';
          return (
            <Link
              href="/health"
              className="dock-nav-item"
              style={{ color: isActive ? 'var(--emerald)' : 'var(--text-muted)' }}
              aria-current={isActive ? 'page' : undefined}
            >
              <Activity size={20} strokeWidth={1.75} />
              <span style={{ fontSize: '10px', fontWeight: isActive ? 700 : 500 }}>Sağlık</span>
              {isActive && <div className="dock-active-pill" />}
            </Link>
          );
        })()}

        {/* 5. Menü (Drawer) */}
        <button
          onClick={() => setIsMobileDrawerOpen(true)}
          className="dock-nav-item"
          style={{ color: isMobileDrawerOpen ? 'var(--emerald)' : 'var(--text-muted)' }}
          aria-label="Tüm Menüyü Aç"
        >
          <Menu size={20} strokeWidth={1.75} />
          <span style={{ fontSize: '10px', fontWeight: isMobileDrawerOpen ? 700 : 500 }}>Menü</span>
          {isMobileDrawerOpen && <div className="dock-active-pill" />}
        </button>
      </nav>

      {/* Mobil Yan Çekmece Menüsü (Full Mobile Navigation Drawer) */}
      <ModalShell
        isOpen={isMobileDrawerOpen}
        onClose={() => setIsMobileDrawerOpen(false)}
        ariaLabel="Mobil Navigasyon Menüsü"
        overlayStyle={{ zIndex: 999 }}
        contentClassName="drawer-content"
        contentStyle={{
          position: 'fixed',
          top: 0,
          left: 0,
          bottom: 0,
          width: '290px',
          maxWidth: '85vw',
          background: 'var(--surface)',
          boxShadow: 'var(--shadow-xl)',
          display: 'flex',
          flexDirection: 'column',
          padding: '20px 16px',
          overflowY: 'auto',
          borderRight: '1px solid var(--border)',
          animation: 'drawerSlideRight 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards'
        }}
      >
            {/* Drawer Başlık & Kapatma */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border)', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div className="icon-badge" style={{ width: '36px', height: '36px', borderRadius: '10px' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- Yerel SVG uygulama logosu */}
                  <img src="/icon.svg" alt="Singularity" style={{ width: '22px', height: '22px' }} />
                </div>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '15px', color: 'var(--text-main)' }}>Singularity Life OS</div>
                  <div style={{ fontSize: '10px', color: 'var(--emerald)', fontWeight: 700 }}>Tüm Modüller & Menü</div>
                </div>
              </div>
              <button
                onClick={() => setIsMobileDrawerOpen(false)}
                className="modal-close-btn"
                aria-label="Kapat"
                style={{ width: '32px', height: '32px', minWidth: '32px', minHeight: '32px' }}
              >
                <X size={16} strokeWidth={1.75} />
              </button>
            </div>

            {/* Modül Linkleri Listesi (Sabitlenenler + Katlanabilir Diğer Modüller) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
              <div className="sidebar-section-header" style={{ paddingTop: 0 }}>
                <span>Modüller</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  {isEditingSidebar && (
                    <button
                      type="button"
                      className="sidebar-reset-btn"
                      onClick={handleResetPinned}
                      title="Varsayılan düzene sıfırla"
                      aria-label="Sol menüyü varsayılan düzene sıfırla"
                    >
                      <RotateCcw size={12} strokeWidth={2} />
                    </button>
                  )}
                  <button
                    type="button"
                    className={`sidebar-edit-btn ${isEditingSidebar ? 'editing' : ''}`}
                    onClick={() => setIsEditingSidebar((prev) => !prev)}
                    aria-pressed={isEditingSidebar}
                  >
                    <SlidersHorizontal size={12} strokeWidth={2} />
                    <span>{isEditingSidebar ? 'Bitti' : 'Düzenle'}</span>
                  </button>
                </div>
              </div>

              {pinnedPages.map((page) => {
                const isActive = isRouteActiveForPage(page.href);
                const IconComponent = page.icon;
                const isLockedHome = page.href === ALWAYS_PINNED_HREF;
                return (
                  <div key={page.href} className={`sidebar-item-row ${isEditingSidebar ? 'editing' : ''}`}>
                    <Link
                      href={page.href}
                      onClick={() => setIsMobileDrawerOpen(false)}
                      className={`sidebar-item ${isActive ? 'active' : ''}`}
                      style={{ flex: 1, minWidth: 0 }}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      <div className={`icon-badge icon-badge-${page.color}`}>
                        <IconComponent size={18} strokeWidth={1.75} />
                      </div>
                      <span className="sidebar-item-label">{page.label}</span>
                    </Link>
                    {isEditingSidebar && !isLockedHome && (
                      <button
                        type="button"
                        className="sidebar-pin-btn pinned"
                        onClick={() => handleTogglePin(page.href)}
                        title={`${page.label} sabitlemesini kaldır`}
                        aria-label={`${page.label} sabitlemesini kaldır`}
                      >
                        <PinOff size={14} strokeWidth={2} />
                      </button>
                    )}
                  </div>
                );
              })}

              {otherPages.length > 0 && (
                <div className="sidebar-other-group">
                  <button
                    type="button"
                    className={`sidebar-other-toggle ${isOtherRouteActive ? 'has-active' : ''}`}
                    onClick={handleToggleOtherModules}
                    aria-expanded={showOtherExpanded}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      {showOtherExpanded ? <ChevronDown size={14} strokeWidth={2.2} /> : <ChevronRight size={14} strokeWidth={2.2} />}
                      <span>Diğer Modüller</span>
                    </span>
                    <span className="sidebar-other-count">{otherPages.length}</span>
                  </button>
                  {showOtherExpanded && (
                    <div className="sidebar-other-list">
                      {otherPages.map((page) => {
                        const isActive = isRouteActiveForPage(page.href);
                        const IconComponent = page.icon;
                        const isPinned = pinnedHrefSet.has(page.href);
                        return (
                          <div key={page.href} className={`sidebar-item-row ${isEditingSidebar ? 'editing' : ''}`}>
                            <Link
                              href={page.href}
                              onClick={() => setIsMobileDrawerOpen(false)}
                              className={`sidebar-item ${isActive ? 'active' : ''}`}
                              style={{ flex: 1, minWidth: 0 }}
                              aria-current={isActive ? 'page' : undefined}
                            >
                              <div className={`icon-badge icon-badge-${page.color}`}>
                                <IconComponent size={18} strokeWidth={1.75} />
                              </div>
                              <span className="sidebar-item-label">{page.label}</span>
                            </Link>
                            {isEditingSidebar && (
                              <button
                                type="button"
                                className={`sidebar-pin-btn ${isPinned ? 'pinned' : ''}`}
                                onClick={() => handleTogglePin(page.href)}
                                title={`${page.label} modülünü üste sabitle`}
                                aria-label={`${page.label} modülünü sabitle`}
                              >
                                {isPinned ? <PinOff size={14} strokeWidth={2} /> : <Pin size={14} strokeWidth={2} />}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Drawer Alt İşlemler (Ayarlar & Kilit) */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '12px', marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <Link
                href="/settings"
                onClick={() => setIsMobileDrawerOpen(false)}
                style={{
                  display: 'flex', alignItems: 'center', gap: '12px',
                  padding: '10px 12px', borderRadius: 'var(--radius-md)',
                  textDecoration: 'none', color: 'var(--text-main)',
                  fontSize: '13px', fontWeight: 600,
                  background: pathname === '/settings' ? 'var(--surface-subtle)' : 'transparent'
                }}
              >
                <div className="icon-badge icon-badge-slate">
                  <Settings size={18} strokeWidth={1.75} />
                </div>
                <span>Ayarlar & Yedekleme</span>
              </Link>
              <button
                onClick={() => { setIsMobileDrawerOpen(false); handleLock(); }}
                style={{
                  display: 'flex', alignItems: 'center', gap: '12px',
                  padding: '10px 12px', borderRadius: 'var(--radius-md)',
                  border: 'none', background: 'transparent',
                  color: 'var(--text-main)', fontSize: '13px', fontWeight: 600,
                  cursor: 'pointer', textAlign: 'left', width: '100%'
                }}
              >
                <div className="icon-badge icon-badge-rose">
                  <Lock size={18} strokeWidth={1.75} />
                </div>
                <span>Ekranı Kilitle</span>
              </button>
            </div>
      </ModalShell>

      {/* Global Modals (Yalnızca açıkken mount edilir ve chunk indirilir) */}
      {activeModal === 'voice' && (
        <VoiceCommandModal
          isOpen={true}
          onClose={() => setActiveModal(null)}
          onSuccess={(msg) => {
            showToast(msg || '✅ Sesli işlem kaydedildi!');
            window.dispatchEvent(new CustomEvent('singularity-refresh'));
          }}
        />
      )}
      {activeModal === 'showcase' && (
        <FeatureShowcaseModal
          isOpen={true}
          onClose={() => setActiveModal(null)}
        />
      )}
      {activeModal === 'receipt' && (
        <ReceiptScanModal
          isOpen={true}
          onClose={() => setActiveModal(null)}
          accounts={quickData.accounts}
          onSuccess={(msg) => {
            showToast(msg || '✅ Fiş kaydedildi!');
            window.dispatchEvent(new CustomEvent('singularity-refresh'));
          }}
        />
      )}
      {activeModal === 'manual' && (
        <ManualExpenseModal
          isOpen={true}
          onClose={() => setActiveModal(null)}
          accounts={quickData.accounts}
          categories={quickData.categories}
          onSuccess={(msg) => {
            showToast(msg || '✅ Harcama kaydedildi!');
            window.dispatchEvent(new CustomEvent('singularity-refresh'));
          }}
        />
      )}
      {activeModal === 'plate' && (
        <PlateScanModal
          isOpen={true}
          onClose={() => setActiveModal(null)}
          onSuccess={(msg) => {
            showToast(msg || '✅ Öğün kaydedildi!');
            window.dispatchEvent(new CustomEvent('singularity-refresh'));
          }}
        />
      )}
      {activeModal === 'barcode' && (
        <BarcodeScanModal
          isOpen={true}
          onClose={() => setActiveModal(null)}
          onSuccess={(msg) => {
            showToast(msg || '✅ Barkod kaydedildi!');
            window.dispatchEvent(new CustomEvent('singularity-refresh'));
          }}
        />
      )}
      {activeModal === 'task' && (
        <AddTaskModal
          isOpen={true}
          onClose={() => setActiveModal(null)}
          members={quickData.members}
          onSuccess={(msg) => {
            showToast(msg || '🎯 Görev kaydedildi!');
            window.dispatchEvent(new CustomEvent('singularity-refresh'));
          }}
        />
      )}
      {isCommandPaletteOpen && (
        <CommandPaletteModal
          isOpen={true}
          onClose={() => setIsCommandPaletteOpen(false)}
          pathname={pathname}
          onTriggerAction={(actionKey) => {
            if (actionKey === 'task') void loadQuickData('members');
            else if (actionKey === 'receipt' || actionKey === 'manual') void loadQuickData('budget');
            setActiveModal(actionKey);
          }}
          onQuickWater={handleQuickWater}
          onToggleTheme={toggleTheme}
        />
      )}
      <PwaManager />

      {/* Kimlik Doğrulama & Onboarding Modalleri */}
      {!authSession.loading && !authSession.isInitialized && (
        <OnboardingModal
          isOpen={true}
          onSuccess={(newUser) => {
            setAuthSession({ isInitialized: true, isAuthenticated: true, user: newUser, loading: false });
            showToast(`🎉 Hoş geldiniz, ${newUser.full_name}!`);
          }}
        />
      )}
      {isScreenLocked && authSession.isAuthenticated && (
        <LockScreenModal
          isOpen={true}
          user={authSession.user}
          onSuccess={(user) => {
            setIsScreenLocked(false);
            _clientSessionCache = null;
            if (typeof window !== 'undefined') {
              sessionStorage.removeItem('singularity_locked');
              window.dispatchEvent(new CustomEvent('singularity-refresh'));
            }
            if (user) {
              setAuthSession(prev => ({ ...prev, isAuthenticated: true, user }));
            }
            showToast(`✅ Kilit açıldı! Hoş geldin, ${user?.full_name || 'Kullanıcı'}.`);
          }}
        />
      )}
    </>
  );
}
