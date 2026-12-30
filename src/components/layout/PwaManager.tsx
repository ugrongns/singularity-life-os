'use client';
import { useState, useEffect } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export default function PwaManager() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [showOnlineToast, setShowOnlineToast] = useState(false);

  useEffect(() => {
    // 1. Service Worker Kaydı (yalnızca canlı üretim alan adında etkin; localhost/geliştirmede eski önbellekleri temizle)
    let swRegistration: ServiceWorkerRegistration | null = null;
    const handleVisibilityUpdate = () => {
      if (document.visibilityState === 'visible' && swRegistration) {
        swRegistration.update().catch(() => {});
      }
    };

    if ('serviceWorker' in navigator) {
      const hostname = window.location.hostname;
      const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1';
      if (process.env.NODE_ENV === 'production' && !isLocalhost) {
        navigator.serviceWorker
          .register('/sw.js', { updateViaCache: 'none' })
          .then((reg) => {
            swRegistration = reg;
            reg.update().catch(() => {});
            console.log('[PWA] Service Worker registered with scope:', reg.scope);
          })
          .catch((err) => console.warn('[PWA] Service Worker registration failed:', err));
        document.addEventListener('visibilitychange', handleVisibilityUpdate);
      } else {
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((r) => r.unregister())))
          .catch(() => {});
        if ('caches' in window) {
          caches
            .keys()
            .then((names) =>
              Promise.all(names.filter((n) => n.startsWith('singularity-cache-')).map((n) => caches.delete(n)))
            )
            .catch(() => {});
        }
      }
    }

    // 2. Install Prompt Olayı
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      // Kullanıcı daha önce kapatmadıysa göster
      const dismissed = localStorage.getItem('pwa_prompt_dismissed');
      if (!dismissed) {
        setShowInstallBanner(true);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    // 3. Online / Offline Dinleyicileri
    const handleOnline = () => {
      setIsOffline(false);
      setShowOnlineToast(true);
      window.dispatchEvent(new CustomEvent('singularity-refresh'));
      setTimeout(() => setShowOnlineToast(false), 3000);
    };

    const handleOffline = () => {
      setIsOffline(true);
    };

    setIsOffline(!navigator.onLine);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityUpdate);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    console.log('[PWA] User response to install:', outcome);
    setDeferredPrompt(null);
    setShowInstallBanner(false);
  };

  const handleDismissBanner = () => {
    setShowInstallBanner(false);
    localStorage.setItem('pwa_prompt_dismissed', 'true');
  };

  return (
    <>
      {/* Çevrimdışı Durum Çubuğu */}
      {isOffline && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0,
          background: '#EF4444', color: 'white',
          paddingTop: 'calc(6px + env(safe-area-inset-top, 0px))',
          paddingBottom: '6px', paddingLeft: '12px', paddingRight: '12px',
          fontSize: '11px', fontWeight: 700,
          textAlign: 'center', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.15)'
        }}>
          <span>⚡</span>
          <span>Çevrimdışı Mod — İnternet bağlantısı yok, bağlantı geri geldiğinde sayfa güncellenecektir.</span>
        </div>
      )}

      {/* Yeniden Çevrimiçi Oldu Bildirimi */}
      {showOnlineToast && (
        <div style={{
          position: 'fixed', top: 'calc(10px + env(safe-area-inset-top, 0px))', left: '50%', transform: 'translateX(-50%)',
          background: '#10B981', color: 'white',
          padding: '8px 18px', borderRadius: 'var(--radius-full)', fontSize: '12px', fontWeight: 700,
          zIndex: 9999, display: 'flex', alignItems: 'center', gap: '6px',
          boxShadow: '0 4px 16px rgba(16,185,129,0.35)'
        }}>
          <span>✅</span>
          <span>Tekrar çevrimiçi oldunuz!</span>
        </div>
      )}

      {/* PWA Ana Ekrana Ekleme Promosyon Bannerı */}
      {showInstallBanner && (
        <div style={{
          position: 'fixed', bottom: 'calc(88px + env(safe-area-inset-bottom, 0px))', left: '16px', right: '16px', maxWidth: '480px', margin: '0 auto',
          background: 'var(--surface)', border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)', padding: '14px 60px 14px 16px',
          boxShadow: '0 12px 36px rgba(0,0,0,0.18)', zIndex: 160,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'var(--text-main)', color: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '18px', flexShrink: 0 }}>
              S
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: '13px' }}>Singularity Uygulamasını Yükleyin</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Ana ekrandan tek tıkla hızlı ve tam ekran açın</div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              onClick={handleInstallClick}
              className="btn-primary"
              style={{ padding: '8px 14px', fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap' }}
            >
              📲 Yükle
            </button>
            <button
              onClick={handleDismissBanner}
              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '16px', cursor: 'pointer', padding: '4px' }}
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </>
  );
}
