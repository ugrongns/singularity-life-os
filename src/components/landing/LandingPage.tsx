'use client';
import { useState, useRef } from 'react';
import { seedClientSessionCache } from '@/components/layout/SharedLayout';

const AVATARS = ['👑', '👤', '🚀', '🦁', '🦉', '⚡', '🌟', '🧘‍♂️', '💻', '🏎️', '💎', '🛡️'];

const CORE_9_MODULES = [
  {
    icon: '💰',
    title: 'Finans & Bütçe Yönetimi',
    badge: 'Executive Bento',
    color: 'var(--emerald)',
    features: ['Çoklu Cüzdan & Kredi Kartı', 'Canlı Kameralı Fiş AI OCR', 'Otomatik Taksit Defteri', 'Kategorik Bütçe Limiti']
  },
  {
    icon: '🚗',
    title: 'Araç & Garaj Operasyonu',
    badge: 'Tesla App Telemetri',
    color: 'var(--amber)',
    features: ['Akaryakıt & KM Defteri', 'Periyodik Bakım Hatırlatıcı', 'Kasko & Sigorta Takibi', 'Ev Bakım & Filtre Servisleri']
  },
  {
    icon: '🧬',
    title: 'Sağlık & Beslenme',
    badge: 'Apple Health Grade',
    color: 'var(--rose)',
    features: ['16:8 Aralıklı Oruç Sayacı', 'Gıda E-Kodu Zarar Karnesi', 'Makro Besin Hedefleri', 'Tabak Tarama AI Vizörü']
  },
  {
    icon: '🧘',
    title: 'Wellness & Rutinler',
    badge: 'Whoop / Strava Entegre',
    color: 'var(--blue)',
    features: ['Sabah/Akşam Takviye Rutini', 'Uyku Kalitesi & Ruh Hali', 'Strava Çoklu Spor Telemetrisi', 'Akıllı Tartı Biyometri']
  },
  {
    icon: '📚',
    title: 'Kütüphane & İkinci Beyin',
    badge: 'Literal / Readwise',
    color: 'var(--indigo)',
    features: ['ISBN Barkod Okuyucu', 'WPM Okuma Hızı Kalibrasyonu', 'Alıntı & Not Drawer\'ı', 'Yıllık Okuma Hedefi']
  },
  {
    icon: '🗂️',
    title: 'Dijital Kasa & Belgeler',
    badge: '1Password Estetiği',
    color: 'var(--emerald)',
    features: ['Kimlik, Pasaport, Tapu & Garanti', '3 Kademeli Süre Rozetleri', 'Pinch-to-Zoom Touch Lightbox', 'Kamera AI Belge Tarama']
  },
  {
    icon: '🛒',
    title: 'Akıllı Market Listesi',
    badge: 'Markette Tek El Modu',
    color: 'var(--amber)',
    features: ['Reyon Bazlı Gruplandırma', 'Hızlı Seri Ürün Girişi', 'Canlı Sepet Bütçesi', 'Tek Tıkla Kasada Öde']
  },
  {
    icon: '📊',
    title: 'Yaşam Skoru & FIRE Analitiği',
    badge: 'Trinity %4 Modeli',
    color: 'var(--rose)',
    features: ['0-100 Barometre Yaşam Skoru', '5 Eksenli Yaşam Dengesi Matrisi', 'En Yüksek Etkili 3 Aksiyon', 'Lean / Regular / Fat FIRE']
  },
  {
    icon: '🔐',
    title: 'Askeri Düzey Güvenlik',
    badge: 'Supabase Cloud RLS',
    color: 'var(--indigo)',
    features: ['PBKDF2-SHA256 Şifreleme', '6 Haneli Hızlı PIN Kilit Ekranı', 'AES-256-GCM Şifreli Yedekleme', 'Telegram Bot Asistanı']
  }
];

const FAQS = [
  {
    q: 'Verilerim nerede saklanıyor?',
    a: 'Verileriniz Supabase Cloud altyapısı üzerinde çalışan şifreli bir PostgreSQL veritabanında saklanır. Row-Level Security (RLS) kural setleri sayesinde her kullanıcı ve aile yalnızca kendi verilerine erişebilir.'
  },
  {
    q: 'Hesap güvenliğim nasıl sağlanıyor?',
    a: 'Master parolanız PBKDF2-SHA256 (100.000 iterasyon) ile, PIN kodunuz ise bağımsız tuzlama (salt) yöntemiyle şifrelenir. Düz metin parola asla sunucuya kaydedilmez.'
  },
  {
    q: 'Mobil cihazımda uygulama olarak çalışır mı?',
    a: 'Evet, Safari veya Chrome menüsünden "Ana Ekrana Ekle" (PWA) diyerek bağımsız bir iOS / Android uygulaması gibi tam ekran, çevrimdışı önbellekleme ve dokunmatik jestlerle kullanabilirsiniz.'
  },
  {
    q: 'Yedeklerimi dışa aktarabilir miyim?',
    a: 'Ayarlar sayfasından tek tıkla tüm sisteminizi standart JSON veya AES-256-GCM ile şifrelenmiş dosya formatında indirebilir ve istediğiniz zaman tek tıkla geri yükleyebilirsiniz.'
  }
];

export default function LandingPage() {
  const authCardRef = useRef<HTMLDivElement>(null);
  const loginInputRef = useRef<HTMLInputElement>(null);
  const registerInputRef = useRef<HTMLInputElement>(null);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  const focusAuthCard = (mode: 'login' | 'register') => {
    setAuthMode(mode);
    setErrorMsg(null);
    authCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => {
      if (mode === 'login') {
        loginInputRef.current?.focus();
      } else {
        registerInputRef.current?.focus();
      }
    }, 180);
  };

  // Giriş Formu State
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Kayıt Formu State
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');
  const [quickPin, setQuickPin] = useState('');
  const [avatarEmoji, setAvatarEmoji] = useState('👑');
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [faqOpenIdx, setFaqOpenIdx] = useState<number | null>(null);

  // 1. Giriş Yap
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginIdentifier.trim() || !loginPassword) {
      setErrorMsg('Lütfen kullanıcı adı / e-posta ve parolanızı girin.');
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
          identifier: loginIdentifier.trim(),
          password: loginPassword
        })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        seedClientSessionCache({
          is_initialized: true,
          is_authenticated: true,
          user: json.data?.user || null
        });
        window.location.replace('/');
      } else {
        setErrorMsg('❌ ' + (json.error || 'Giriş başarısız. Bilgilerinizi kontrol edin.'));
      }
    } catch {
      setErrorMsg('Bağlantı hatası.');
    } finally {
      setLoading(false);
    }
  };

  // 2. Yeni Kayıt Ol
  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!fullName.trim() || !username.trim() || !email.trim()) {
      setErrorMsg('Lütfen adınızı, kullanıcı adınızı ve e-posta adresinizi girin.');
      return;
    }
    if (!email.includes('@') || !email.includes('.')) {
      setErrorMsg('Lütfen geçerli bir e-posta adresi girin.');
      return;
    }
    if (!registerPassword || registerPassword.length < 8) {
      setErrorMsg('Master parola en az 8 karakter olmalıdır.');
      return;
    }
    if (quickPin.length !== 6 || !/^\d{6}$/.test(quickPin)) {
      setErrorMsg('Hızlı PIN 6 haneli rakamlardan oluşmalıdır.');
      return;
    }
    if (registerPassword.trim() === quickPin.trim()) {
      setErrorMsg('Master Parola ve 6 Haneli Hızlı PIN aynı olamaz!');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName.trim(),
          username: username.trim(),
          email: email.trim(),
          invite_code: inviteCode.trim() ? inviteCode.trim().toUpperCase() : undefined,
          password: registerPassword,
          quick_pin: quickPin,
          avatar_emoji: avatarEmoji
        })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        seedClientSessionCache({
          is_initialized: true,
          is_authenticated: true,
          user: json.data?.user || null
        });
        window.location.replace('/');
      } else {
        setErrorMsg('❌ ' + (json.error || 'Kayıt sırasında bir hata oluştu.'));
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
      color: 'var(--text-main)',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      overflowX: 'hidden'
    }}>
      {/* 1. ÜST NAVİGASYON ÇUBUĞU */}
      <header style={{
        padding: '12px 16px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '10px',
        borderBottom: '1px solid var(--border)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        position: 'sticky',
        top: 0,
        zIndex: 100,
        background: 'var(--surface-chrome)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0, flexShrink: 1 }}>
          <div style={{
            width: '32px', height: '32px', borderRadius: '8px',
            background: 'var(--primary)',
            color: 'var(--primary-contrast)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontWeight: 800, fontSize: '18px', flexShrink: 0
          }}>
            ∞
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: '14px', letterSpacing: '-0.02em', color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Singularity <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>OS</span>
            </div>
            <div lang="en" style={{ fontSize: '9px', fontWeight: 600, letterSpacing: '0.08em', color: 'var(--text-subtle)', whiteSpace: 'nowrap' }}>
              V2.4 • CLOUD EDITION
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => focusAuthCard('login')}
            style={{
              padding: '7px 11px', borderRadius: '8px', fontSize: '12px', fontWeight: 600,
              whiteSpace: 'nowrap',
              color: authMode === 'login' ? 'var(--text-main)' : 'var(--text-muted)',
              background: authMode === 'login' ? 'var(--surface-active)' : 'transparent',
              border: authMode === 'login' ? '1px solid var(--border-strong)' : '1px solid transparent',
              cursor: 'pointer'
            }}
          >
            Giriş Yap
          </button>
          <button
            type="button"
            onClick={() => focusAuthCard('register')}
            style={{
              padding: '7px 12px', borderRadius: '8px', fontSize: '12px', fontWeight: 600,
              whiteSpace: 'nowrap',
              color: 'var(--primary-contrast)', background: 'var(--primary)',
              border: '1px solid var(--primary)', cursor: 'pointer'
            }}
          >
            Kayıt Ol
          </button>
        </div>
      </header>

      {/* 2. SPLIT-SCREEN HERO & BENTO VİTRİN DÜZENİ */}
      <main className="landing-split-layout">
        {/* SOL PANEL: ÜRÜN VİZYONU & 9 MODÜLLÜ BENTO VİTRİNİ */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '32px', minWidth: 0 }}>
          {/* Hero Tanıtım Metni */}
          <div>
            <div style={{
              display: 'inline-flex', alignItems: 'center', gap: '8px',
              padding: '6px 14px', borderRadius: '9999px', background: 'var(--emerald-bg)',
              border: '1px solid color-mix(in oklab, var(--emerald) 26%, transparent)', color: 'var(--emerald)', fontSize: '12px',
              fontWeight: 600, marginBottom: '20px'
            }}>
              <span>✨ 2026 Nesil Bütünsel Yaşam & Finans İşletim Sistemi</span>
            </div>

            <h1 style={{
              fontSize: 'clamp(32px, 5.5vw, 48px)', fontWeight: 900, lineHeight: 1.15,
              margin: '0 0 16px', letterSpacing: '-1.5px'
            }}>
              Kişisel & Aile Yaşamınızı <br />
              <span style={{
                background: 'linear-gradient(135deg, var(--emerald), var(--blue))',
                WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent'
              }}>
                Tek Bir Kumanda Merkezinde
              </span> Birleştirin
            </h1>

            <p style={{
              fontSize: '15px', color: 'var(--text-muted)', lineHeight: 1.6, margin: 0,
              maxWidth: '680px'
            }}>
              Finans, portföy, araç filosu, sağlık, oruç, takviyeler, market sepeti, kütüphane ve 1Password kalitesinde dijital kasa. Hayatınızın tüm parçaları parmaklarınızın ucunda.
            </p>
          </div>

          {/* 9 MODÜLÜN İNTERAKTİF BENTO GRID VİTRİNİ */}
          <div>
            <div style={{
              fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)',
              letterSpacing: '0.08em', marginBottom: '14px',
              display: 'flex', alignItems: 'center', gap: '8px',
              paddingBottom: '8px', borderBottom: '1px solid var(--border)'
            }}>
              <span>SINGULARITY LIFE OS — 9 TEMEL YAŞAM MODÜLÜ</span>
            </div>

            <div className="landing-bento-grid">
              {CORE_9_MODULES.map((m, idx) => (
                <div
                  key={idx}
                  style={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-lg)',
                    padding: '18px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                    boxShadow: 'var(--shadow-sm)',
                    transition: 'border-color 0.2s ease, transform 0.2s ease'
                  }}
                  onMouseEnter={e => {
                    e.currentTarget.style.borderColor = 'var(--border-strong)';
                    e.currentTarget.style.transform = 'translateY(-2px)';
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.borderColor = 'var(--border)';
                    e.currentTarget.style.transform = 'translateY(0)';
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <div style={{
                      width: '36px', height: '36px', borderRadius: '8px',
                      background: 'var(--surface-subtle)', color: m.color,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: '18px', border: '1px solid var(--border)'
                    }}>
                      {m.icon}
                    </div>
                    <span style={{
                      fontSize: '10px', fontWeight: 600, padding: '2px 8px', borderRadius: '6px',
                      background: 'var(--surface-subtle)', color: 'var(--text-muted)', border: '1px solid var(--border)',
                      display: 'inline-flex', alignItems: 'center', gap: '5px', whiteSpace: 'nowrap'
                    }}>
                      <span className="editorial-status-dot" style={{ background: m.color }} />
                      {m.badge}
                    </span>
                  </div>

                  <div>
                    <h3 style={{ fontSize: '15px', fontWeight: 800, margin: '0 0 4px', color: 'var(--text-main)' }}>
                      {m.title}
                    </h3>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: 'auto' }}>
                    {m.features.map((f, fIdx) => (
                      <div key={fIdx} style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ color: m.color, fontWeight: 900, fontSize: '10px' }}>✓</span>
                        <span>{f}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* SIKÇA SORULAN SORULAR (FAQ) */}
          <div style={{
            background: 'var(--surface-subtle)',
            border: '1px solid var(--surface-subtle)',
            borderRadius: '24px',
            padding: '24px'
          }}>
            <h3 style={{ fontSize: '17px', fontWeight: 800, margin: '0 0 16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>❓</span>
              <span>Sıkça Sorulan Sorular</span>
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {FAQS.map((faq, idx) => {
                const isOpen = faqOpenIdx === idx;
                return (
                  <div
                    key={idx}
                    style={{
                      background: 'var(--surface-subtle)',
                      border: '1px solid var(--surface-subtle)',
                      borderRadius: '14px',
                      overflow: 'hidden'
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setFaqOpenIdx(isOpen ? null : idx)}
                      style={{
                        width: '100%', padding: '14px 16px',
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        background: 'none', border: 'none', color: 'var(--text-main)',
                        fontSize: '13px', fontWeight: 700, textAlign: 'left', cursor: 'pointer'
                      }}
                    >
                      <span>{faq.q}</span>
                      <span style={{ color: '#10B981', fontSize: '16px', transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
                        ▼
                      </span>
                    </button>
                    {isOpen && (
                      <div style={{ padding: '0 16px 14px', fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.6 }}>
                        {faq.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* SAĞ PANEL: SABİT (STICKY) EDİTORİAL GİRİŞ / KAYIT KARTI */}
        <div ref={authCardRef} id="landing-auth-card" className="landing-sticky-auth" style={{ scrollMarginTop: '84px' }}>
          <div style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-lg)',
            padding: '26px 24px',
            boxShadow: 'var(--shadow-hero)'
          }}>
            {/* Sekmeli Mod Seçici (Giriş Yap vs Kayıt Ol) */}
            <div style={{
              display: 'flex', gap: '4px', background: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              padding: '3px', borderRadius: '10px', marginBottom: '20px'
            }}>
              <button
                type="button"
                onClick={() => { setAuthMode('login'); setErrorMsg(null); }}
                style={{
                  flex: 1, padding: '9px 8px', fontSize: '12.5px', fontWeight: 600,
                  borderRadius: '7px', border: 'none', cursor: 'pointer',
                  background: authMode === 'login' ? 'var(--primary)' : 'transparent',
                  color: authMode === 'login' ? 'var(--primary-contrast)' : 'var(--text-muted)',
                  transition: 'all 0.15s ease'
                }}
              >
                Giriş Yap
              </button>
              <button
                type="button"
                onClick={() => { setAuthMode('register'); setErrorMsg(null); }}
                style={{
                  flex: 1, padding: '9px 8px', fontSize: '12.5px', fontWeight: 600,
                  borderRadius: '7px', border: 'none', cursor: 'pointer',
                  background: authMode === 'register' ? 'var(--primary)' : 'transparent',
                  color: authMode === 'register' ? 'var(--primary-contrast)' : 'var(--text-muted)',
                  transition: 'all 0.15s ease'
                }}
              >
                Yeni Hesap
              </button>
            </div>

            {errorMsg && (
              <div style={{
                background: 'var(--rose-bg)', border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)',
                color: 'var(--rose)', padding: '10px 12px', borderRadius: '8px', fontSize: '12px',
                fontWeight: 600, marginBottom: '16px', lineHeight: 1.4
              }}>
                {errorMsg}
              </div>
            )}

            {/* A. GİRİŞ YAP FORMU */}
            {authMode === 'login' && (
              <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>E-POSTA VEYA KULLANICI ADI</label>
                  <input
                    ref={loginInputRef}
                    type="text"
                    required
                    value={loginIdentifier}
                    onChange={e => setLoginIdentifier(e.target.value)}
                    placeholder="john@example.com veya johndoe"
                    style={{
                      width: '100%', padding: '12px 14px', fontSize: '14px', marginTop: '6px',
                      borderRadius: '12px', border: '1px solid var(--border)',
                      background: 'var(--surface-subtle)', color: 'var(--text-main)', outline: 'none'
                    }}
                  />
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>MASTER PAROLA</label>
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword(!showLoginPassword)}
                      style={{ background: 'none', border: 'none', color: '#10B981', fontSize: '11px', cursor: 'pointer' }}
                    >
                      {showLoginPassword ? 'Gizle' : 'Göster'}
                    </button>
                  </div>
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={e => setLoginPassword(e.target.value)}
                    placeholder="Master parolanız"
                    style={{
                      width: '100%', padding: '12px 14px', fontSize: '14px', marginTop: '6px',
                      borderRadius: '12px', border: '1px solid var(--border)',
                      background: 'var(--surface-subtle)', color: 'var(--text-main)', outline: 'none'
                    }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    padding: '14px', fontSize: '14px', fontWeight: 800,
                    background: 'var(--primary)',
                    border: 'none', borderRadius: '12px', color: 'var(--primary-contrast)', cursor: 'pointer',
                    boxShadow: '0 4px 14px rgba(16,185,129,0.35)', marginTop: '4px'
                  }}
                >
                  {loading ? 'Oturum Açılıyor...' : 'Oturum Aç'}
                </button>
              </form>
            )}

            {/* B. YENİ KAYIT OL FORMU */}
            {authMode === 'register' && (
              <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>AD SOYAD *</label>
                  <input
                    ref={registerInputRef}
                    type="text"
                    required
                    value={fullName}
                    onChange={e => setFullName(e.target.value)}
                    placeholder="Örn: John Doe"
                    style={{
                      width: '100%', padding: '10px 12px', fontSize: '13px', marginTop: '4px',
                      borderRadius: '10px', border: '1px solid var(--border)',
                      background: 'var(--surface-subtle)', color: 'var(--text-main)', outline: 'none'
                    }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>KULLANICI ADI *</label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={e => setUsername(e.target.value.toLowerCase())}
                      placeholder="johndoe"
                      style={{
                        width: '100%', padding: '10px 12px', fontSize: '13px', marginTop: '4px',
                        borderRadius: '10px', border: '1px solid var(--border)',
                        background: 'var(--surface-subtle)', color: 'var(--text-main)', outline: 'none'
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>E-POSTA *</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="john@example.com"
                      style={{
                        width: '100%', padding: '10px 12px', fontSize: '13px', marginTop: '4px',
                        borderRadius: '10px', border: '1px solid var(--border)',
                        background: 'var(--surface-subtle)', color: 'var(--text-main)', outline: 'none'
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>MASTER PAROLA (En az 8 Krk) *</label>
                    <button
                      type="button"
                      onClick={() => setShowRegisterPassword(!showRegisterPassword)}
                      style={{ background: 'none', border: 'none', color: '#10B981', fontSize: '11px', cursor: 'pointer' }}
                    >
                      {showRegisterPassword ? 'Gizle' : 'Göster'}
                    </button>
                  </div>
                  <input
                    type={showRegisterPassword ? 'text' : 'password'}
                    required
                    value={registerPassword}
                    onChange={e => setRegisterPassword(e.target.value)}
                    placeholder="Güçlü master parola"
                    style={{
                      width: '100%', padding: '10px 12px', fontSize: '13px', marginTop: '4px',
                      borderRadius: '10px', border: '1px solid var(--border)',
                      background: 'var(--surface-subtle)', color: 'var(--text-main)', outline: 'none'
                    }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>6 HANELİ HIZLI PIN *</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={quickPin}
                    onChange={e => setQuickPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    style={{
                      width: '100%', padding: '10px 12px', fontSize: '16px', marginTop: '4px',
                      borderRadius: '10px', border: '1px solid var(--border)',
                      background: 'var(--surface-subtle)', color: 'var(--text-main)', outline: 'none',
                      letterSpacing: '4px', textAlign: 'center', fontWeight: 900
                    }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>AİLE DAVET KODU (OPSİYONEL)</label>
                  <input
                    type="text"
                    value={inviteCode}
                    onChange={e => setInviteCode(e.target.value.toUpperCase())}
                    placeholder="Örn: FAM-123456"
                    style={{
                      width: '100%', padding: '10px 12px', fontSize: '13px', marginTop: '4px',
                      borderRadius: '10px', border: '1px solid var(--border)',
                      background: 'var(--surface-subtle)', color: 'var(--text-main)', outline: 'none',
                      letterSpacing: '0.5px'
                    }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>AVATAR EMOJİSİ</label>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                    {AVATARS.slice(0, 8).map(em => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setAvatarEmoji(em)}
                        style={{
                          width: '32px', height: '32px', borderRadius: '8px', fontSize: '16px',
                          border: avatarEmoji === em ? '2px solid #10B981' : '1px solid var(--border)',
                          background: avatarEmoji === em ? 'rgba(16, 185, 129, 0.2)' : 'var(--surface-subtle)',
                          cursor: 'pointer'
                        }}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    padding: '13px', fontSize: '13px', fontWeight: 800,
                    background: 'var(--primary)',
                    border: 'none', borderRadius: '12px', color: 'var(--primary-contrast)', cursor: 'pointer',
                    boxShadow: '0 4px 14px rgba(16,185,129,0.35)', marginTop: '4px'
                  }}
                >
                  {loading ? 'Hesap Oluşturuluyor...' : 'Ücretsiz Hesabımı Başlat'}
                </button>
              </form>
            )}

            <div style={{
              fontSize: '11px', color: '#64748B', textAlign: 'center', marginTop: '16px',
              lineHeight: 1.4, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px'
            }}>
              <span>🛡️</span>
              <span>Supabase RLS & PBKDF2-SHA256 Güvencesi</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
