'use client';
import { useState } from 'react';
import Link from 'next/link';
import { seedClientSessionCache } from '@/components/layout/SharedLayout';

export default function LoginPage() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setErrorMsg('Lütfen e-posta adresinizi (veya kullanıcı adınızı) ve master parolanızı girin.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password
        })
      });

      const json = await res.json();
      if (res.ok && json.success) {
        seedClientSessionCache({
          is_initialized: true,
          is_authenticated: true,
          user: json.data?.user || null
        });
        let target = '/';
        if (typeof window !== 'undefined') {
          const rawRedirect = new URLSearchParams(window.location.search).get('redirect')?.trim() || '';
          if (
            rawRedirect.startsWith('/') &&
            !rawRedirect.includes('//') &&
            !rawRedirect.includes('\\') &&
            !rawRedirect.toLowerCase().includes('http')
          ) {
            target = rawRedirect;
          }
        }
        window.location.replace(target);
      } else {
        setErrorMsg('❌ ' + (json.error || 'Giriş başarısız. Lütfen bilgilerinizi kontrol edin.'));
      }
    } catch {
      setErrorMsg('Bağlantı hatası.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: 'var(--bg)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px 16px',
      color: 'var(--text-main)',
      fontFamily: 'system-ui, -apple-system, sans-serif'
    }}>
      <div style={{
        maxWidth: '440px',
        width: '100%',
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-lg)',
        padding: '36px 28px',
        boxShadow: 'var(--shadow-hero)'
      }}>
        
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          <div style={{
            width: '52px', height: '52px', borderRadius: '14px',
            background: 'var(--primary)',
            color: 'var(--primary-contrast)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            fontWeight: 800, fontSize: '28px',
            marginBottom: '14px'
          }}>
            ∞
          </div>

          <h1 style={{ fontSize: '20px', fontWeight: 700, margin: '0 0 6px', letterSpacing: '-0.02em', color: 'var(--text-main)' }}>
            Singularity Life OS'a Giriş Yap
          </h1>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>
            E-posta adresiniz ve Master Parolanız ile oturum açın
          </p>
        </div>

        {errorMsg && (
          <div style={{
            background: 'var(--rose-bg)', border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)',
            color: 'var(--rose)', padding: '10px 14px', borderRadius: '8px', fontSize: '12px',
            fontWeight: 600, marginBottom: '18px', textAlign: 'center', lineHeight: '1.4'
          }}>
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              E-POSTA ADRESİ VEYA KULLANICI ADI *
            </label>
            <input
              type="text"
              required
              autoFocus
              placeholder="john.doe@example.com veya johndoe"
              value={identifier}
              onChange={e => setIdentifier(e.target.value)}
              style={{
                width: '100%', padding: '13px 14px', fontSize: '14px', marginTop: '6px',
                borderRadius: '12px', border: '1px solid var(--border)',
                background: 'var(--surface-subtle)', color: 'var(--text-main)'
              }}
            />
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                MASTER PAROLA *
              </label>
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{ background: 'none', border: 'none', color: '#34D399', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
              >
                {showPassword ? 'Gizle' : 'Göster'}
              </button>
            </div>
            <input
              type={showPassword ? 'text' : 'password'}
              required
              placeholder="••••••••"
              value={password}
              onChange={e => setPassword(e.target.value)}
              style={{
                width: '100%', padding: '13px 14px', fontSize: '14px', marginTop: '6px',
                borderRadius: '12px', border: '1px solid var(--border)',
                background: 'var(--surface-subtle)', color: 'var(--text-main)'
              }}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{
              marginTop: '8px', padding: '14px', borderRadius: '14px', border: 'none',
              background: 'var(--primary)', color: 'var(--primary-contrast)',
              fontSize: '14px', fontWeight: 900, cursor: 'pointer',
              boxShadow: '0 4px 20px rgba(16,185,129,0.4)', transition: 'all 0.2s ease'
            }}
          >
            {loading ? 'Giriş Yapılıyor...' : '🚀 Giriş Yap ➔'}
          </button>
        </form>

        {/* Kayıt Ol Linki */}
        <div style={{ textAlign: 'center', marginTop: '28px', paddingTop: '18px', borderTop: '1px solid var(--surface-subtle)' }}>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Hesabınız yok mu? </span>
          <Link
            href="/auth/register"
            style={{ fontSize: '12px', color: '#34D399', fontWeight: 800, textDecoration: 'none' }}
          >
            Yeni Hesap Oluşturun ➔
          </Link>
        </div>

      </div>
    </div>
  );
}
