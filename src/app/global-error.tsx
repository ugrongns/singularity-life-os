'use client';

import { useEffect, useState } from 'react';
import { isChunkOrDeploySkewError } from '@/lib/error-utils';

const AUTO_RELOAD_STORAGE_KEY = 'singularity_chunk_reload_at';
const AUTO_RELOAD_COOLDOWN_MS = 15_000;

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isSkewError = isChunkOrDeploySkewError(error);
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    if (!isSkewError || typeof window === 'undefined') return;
    try {
      const lastReload = Number(window.sessionStorage.getItem(AUTO_RELOAD_STORAGE_KEY) || '0');
      const now = Date.now();
      if (!Number.isFinite(lastReload) || now - lastReload > AUTO_RELOAD_COOLDOWN_MS) {
        window.sessionStorage.setItem(AUTO_RELOAD_STORAGE_KEY, String(now));
        setReloading(true);
        window.location.reload();
      }
    } catch {
      // sessionStorage erişilemezse kullanıcı manuel yenileyebilir
    }
  }, [isSkewError]);

  const handleHardReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    } else {
      reset();
    }
  };

  return (
    <html lang="tr">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          textAlign: 'center',
          backgroundColor: '#0f172a',
          color: '#f8fafc',
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        }}
      >
        <h1 style={{ fontSize: '28px', margin: '0 0 12px' }}>
          {isSkewError ? '🔄 Uygulama Güncellendi' : '⚠️ Bir Hata Oluştu'}
        </h1>
        <p style={{ color: '#94a3b8', margin: '0 0 24px', maxWidth: '460px', lineHeight: 1.5, fontSize: '15px' }}>
          {reloading
            ? 'Yeni sürüm dosyaları yükleniyor, sayfa otomatik olarak yenileniyor...'
            : isSkewError
              ? 'Uygulamanın yeni bir sürümü yayınlandı veya tarayıcı önbelleği eskidi. Devam etmek için sayfayı yenileyin.'
              : (error.message || 'Beklenmeyen bir hata meydana geldi.')}
        </p>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            type="button"
            onClick={handleHardReload}
            style={{
              padding: '10px 20px',
              borderRadius: '10px',
              border: 'none',
              backgroundColor: '#10b981',
              color: '#ffffff',
              fontWeight: 700,
              cursor: 'pointer',
              fontSize: '14px',
            }}
          >
            Sayfayı Yenile
          </button>
          {!isSkewError && (
            <button
              type="button"
              onClick={() => reset()}
              style={{
                padding: '10px 20px',
                borderRadius: '10px',
                border: '1px solid #334155',
                backgroundColor: 'transparent',
                color: '#e2e8f0',
                fontWeight: 600,
                cursor: 'pointer',
                fontSize: '14px',
              }}
            >
              Yeniden Dene
            </button>
          )}
        </div>
      </body>
    </html>
  );
}
