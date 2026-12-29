'use client';

import { useEffect, useState } from 'react';
import { isChunkOrDeploySkewError } from '@/lib/error-utils';

const AUTO_RELOAD_STORAGE_KEY = 'singularity_chunk_reload_at';
const AUTO_RELOAD_COOLDOWN_MS = 15_000;

export default function Error({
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
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', padding: '20px', textAlign: 'center' }}>
      <h1 style={{ fontSize: '32px', marginBottom: '10px' }}>
        {isSkewError ? '🔄 Uygulama Güncellendi' : '⚠️ Bir Hata Oluştu'}
      </h1>
      <p style={{ color: '#6B7280', marginBottom: '20px', maxWidth: '460px', lineHeight: 1.5 }}>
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
          className="btn-primary"
          style={{ padding: '10px 20px', borderRadius: '8px', width: 'auto' }}
        >
          Sayfayı Yenile
        </button>
        {!isSkewError && (
          <button
            type="button"
            onClick={() => reset()}
            className="btn-subtle"
            style={{ padding: '10px 20px', borderRadius: '8px', border: '1px solid var(--border)' }}
          >
            Yeniden Dene
          </button>
        )}
      </div>
    </div>
  );
}
