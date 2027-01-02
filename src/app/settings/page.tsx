'use client';
import PageLoadingState from '@/components/ui/PageLoadingState';
import { useState, useEffect } from 'react';
import SharedLayout from '@/components/layout/SharedLayout';
import BackupStatusCard from '@/components/settings/BackupStatusCard';
import SecuritySettingsCard from '@/components/settings/SecuritySettingsCard';
import FamilyMembersCard from '@/components/settings/FamilyMembersCard';
import TelegramBotCard from '@/components/settings/TelegramBotCard';
import AnalyticsSettingsCard from '@/components/settings/AnalyticsSettingsCard';

type SettingsTab = 'all' | 'appearance' | 'family' | 'security' | 'telegram' | 'analytics' | 'backup' | 'privacy';
type ThemeMode = 'light' | 'dark' | 'system';

interface TabConfig {
  id: SettingsTab;
  label: string;
  icon: string;
  desc: string;
}

const SETTINGS_TABS: TabConfig[] = [
  { id: 'all', label: 'Tüm Tercihler', icon: '⚙️', desc: 'Tüm ayarları tek ekranda inceleyin' },
  { id: 'appearance', label: 'Görünüm & Tema', icon: '◐', desc: 'Editorial taş, koyu veya sistem' },
  { id: 'family', label: 'Aile & Üyeler', icon: '👥', desc: 'Ortak yaşam & davet kodları' },
  { id: 'security', label: 'Güvenlik & PIN', icon: '🔐', desc: 'PIN kodu & master parola' },
  { id: 'telegram', label: 'Telegram Botu', icon: '🤖', desc: 'Hızlı harcama & bildirim asistanı' },
  { id: 'analytics', label: 'Analitik & TÜFE', icon: '📊', desc: 'Enflasyon referans oranı tercihi' },
  { id: 'backup', label: 'Yedekleme & DB', icon: '💾', desc: 'Supabase bulut yedekleme' },
  { id: 'privacy', label: 'Gizlilik & Altyapı', icon: '🛡️', desc: 'Veri güvenliği & mimari' },
];

interface BackupSummaryData {
  last_backup: {
    name: string;
    size_kb: number;
    created_at: string;
    is_encrypted?: boolean;
  } | null;
  backup_count: number;
  backups: Array<{
    name: string;
    size_kb: number;
    created_at: string;
    is_encrypted?: boolean;
  }>;
  db_size_kb: number;
}

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('all');
  const [themeMode, setThemeMode] = useState<ThemeMode>('light');
  const [data, setData] = useState<BackupSummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [backupRetrying, setBackupRetrying] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('singularity_theme');
      if (stored === 'dark' || stored === 'light' || stored === 'system') {
        setThemeMode(stored);
      } else {
        setThemeMode('light');
      }
    } catch {
      setThemeMode('light');
    }
    const syncStoredTheme = () => {
      try {
        const stored = localStorage.getItem('singularity_theme');
        if (stored === 'dark' || stored === 'light' || stored === 'system') {
          setThemeMode(stored);
        }
      } catch {
        // yoksay
      }
    };
    window.addEventListener('singularity-theme-change', syncStoredTheme);
    return () => window.removeEventListener('singularity-theme-change', syncStoredTheme);
  }, []);

  const handleSelectThemeMode = (nextMode: ThemeMode) => {
    setThemeMode(nextMode);
    try {
      localStorage.setItem('singularity_theme', nextMode);
    } catch {
      // yoksay
    }
    const resolved =
      nextMode === 'system'
        ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
        : nextMode;
    document.documentElement.setAttribute('data-theme', resolved);
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute('content', nextMode === 'system' ? 'light dark' : resolved);
    window.dispatchEvent(new CustomEvent('singularity-theme-change'));
  };

  const renderAppearanceCard = () => {
    const options: Array<{ id: ThemeMode; title: string; desc: string; swatch: string; accent: string }> = [
      { id: 'light', title: 'Editorial Taş (Açık)', desc: 'Sıcak alabaster zemin, hairline ayırıcılar ve mat semantik tonlar', swatch: '#F4F3EE', accent: '#1A1917' },
      { id: 'dark', title: 'OLED Koyu', desc: 'Düşük parlaklıkta sakin antrasit editorial koyu yüzey', swatch: '#0B0C10', accent: '#F3F2EE' },
      { id: 'system', title: 'Sistem Tercihi', desc: 'İşletim sisteminin açık/koyu mod ayarını otomatik takip eder', swatch: 'linear-gradient(135deg, #F4F3EE 50%, #0B0C10 50%)', accent: '#6F6A62' },
    ];
    return (
      <div className="card">
        <div className="editorial-section-header" style={{ marginBottom: '4px' }}>
          <div>
            <div className="editorial-eyebrow">Görünüm &amp; Tema</div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-main)', marginTop: '2px' }}>
              Arayüz Renk Modu
            </div>
          </div>
          <span style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>
            {themeMode === 'light' ? 'Editorial Taş' : themeMode === 'dark' ? 'OLED Koyu' : 'Sistem'}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '10px' }}>
          {options.map((opt) => {
            const selected = themeMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={selected}
                onClick={() => handleSelectThemeMode(opt.id)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: '8px',
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-md)',
                  border: `1px solid ${selected ? 'var(--primary)' : 'var(--border)'}`,
                  background: selected ? 'var(--surface-active)' : 'var(--surface-subtle)',
                  color: 'var(--text-main)',
                  textAlign: 'left',
                  cursor: 'pointer',
                  transition: 'border-color 0.15s ease, background-color 0.15s ease',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                  <span
                    style={{
                      width: '28px',
                      height: '18px',
                      borderRadius: '4px',
                      background: opt.swatch,
                      border: '1px solid var(--border-strong)',
                      display: 'inline-block',
                    }}
                  />
                  {selected && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10.5px', fontWeight: 600, color: 'var(--emerald)' }}>
                      <span className="editorial-status-dot" style={{ background: 'var(--emerald)' }} />
                      Aktif
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>{opt.title}</div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.4 }}>{opt.desc}</div>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const fetchData = async (isRetry = false) => {
    if (isRetry) setBackupRetrying(true);
    setBackupError(null);
    try {
      const backupRes = await fetch('/api/backup');
      const backupJ = await backupRes.json();

      if (backupRes.ok && backupJ?.success) {
        setData(backupJ.data);
      } else {
        setBackupError(backupJ?.error || 'Yedekleme durumu alınamadı.');
      }
    } catch (err) {
      console.error(err);
      setBackupError('Yedekleme verileri alınırken bağlantı hatası oluştu.');
    } finally {
      setLoading(false);
      setBackupRetrying(false);
    }
  };

  useEffect(() => {
    fetchData();

    const handleRefresh = () => {
      fetchData();
    };
    window.addEventListener('singularity-refresh', handleRefresh);
    return () => window.removeEventListener('singularity-refresh', handleRefresh);
  }, []);

  if (loading) {
    return (
      <SharedLayout>
        <PageLoadingState
          icon="⚙️"
          title="Ayarlar & Sistem Durumu Yükleniyor..."
          description="Aile profilleri, Telegram botu, güvenlik tercihleri ve yedekleme durumu kontrol ediliyor"
          color="#6B7280"
        />
      </SharedLayout>
    );
  }

  const renderPrivacyCard = () => (
    <div className="card" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
      <div className="card-title-row">
        <div className="card-title">
          <span>🛡️</span>
          <span>Gizlilik & Bulut Depolama Mimarisi</span>
        </div>
      </div>
      <div style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: '1.6' }}>
        <p style={{ margin: '0 0 14px' }}>
          <strong>Singularity Life OS</strong>, tüm finansal, sağlık, kütüphane ve kişisel verilerinizi kurumsal düzeyde şifrelenmiş <strong>Supabase Cloud PostgreSQL</strong> altyapısında saklar.
        </p>
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '12px',
          marginBottom: '14px'
        }}>
          <div style={{ background: 'var(--surface-subtle)', padding: '12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
            <div style={{ fontWeight: 800, color: 'var(--text-main)', fontSize: '12px', marginBottom: '4px' }}>⚡ Vercel Edge Serverless</div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Düşük gecikmeli, yüksek performanslı API rota yönetimi ve uç bilişim.</div>
          </div>
          <div style={{ background: 'var(--surface-subtle)', padding: '12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
            <div style={{ fontWeight: 800, color: 'var(--text-main)', fontSize: '12px', marginBottom: '4px' }}>🐘 PostgreSQL & Drizzle</div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Tam tip güvenli, ACID uyumlu ilişkisel veri modeli ve performanslı sorgular.</div>
          </div>
          <div style={{ background: 'var(--surface-subtle)', padding: '12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
            <div style={{ fontWeight: 800, color: 'var(--text-main)', fontSize: '12px', marginBottom: '4px' }}>🔐 PBKDF2 & SHA-256</div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>100.000 iterasyonlu salt korumalı parola hashleme ve 6 haneli PIN şifrelemesi.</div>
          </div>
          <div style={{ background: 'var(--surface-subtle)', padding: '12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
            <div style={{ fontWeight: 800, color: 'var(--text-main)', fontSize: '12px', marginBottom: '4px' }}>🚫 Sıfır Takip / Telemetri</div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Hiçbir üçüncü taraf izleyici veya analitik kütüphanesi barındırmaz.</div>
          </div>
        </div>
      </div>
    </div>
  );

  const renderBackupErrorCard = () => (
    <div className="error-card" role="alert">
      <div className="error-icon">⚠️</div>
      <div className="error-title">Yedekleme verileri yüklenemedi</div>
      <div className="error-desc">
        {backupError || 'Supabase yedekleme durumuna şu anda ulaşılamıyor.'}
      </div>
      <button
        type="button"
        className="btn-retry"
        disabled={backupRetrying}
        onClick={() => void fetchData(true)}
      >
        {backupRetrying ? 'Yenileniyor...' : '🔄 Tekrar Dene'}
      </button>
    </div>
  );

  return (
    <SharedLayout>
      {/* Başlık Alanı */}
      <div style={{ padding: '0 4px 14px' }}>
        <h1 style={{ fontSize: '20px', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span>⚙️</span>
          <span>Sistem Tercihleri & Güvenlik</span>
        </h1>
        <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
          Aile yönetimi, 6 haneli hızlı PIN, Telegram bot asistanı ve Supabase bulut veritabanı senkronizasyonu
        </p>
      </div>

      {/* Mobilde Yatay Kategori Hapları */}
      <div className="settings-pills-mobile" role="tablist" aria-label="Ayarlar Kategorileri">
        {SETTINGS_TABS.map(tab => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`settings-pill-btn ${isActive ? 'active' : ''}`}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 2 Sütunlu Masaüstü / Tek Sütunlu Mobil Düzende System Preferences */}
      <div className="settings-layout-grid">
        {/* Sol Navigasyon Sidebarı (Masaüstü) */}
        <aside className="settings-sidebar-desktop" aria-label="Ayar Kategorileri">
          <div className="settings-nav-sidebar" style={{ width: '100%' }}>
            <div style={{ padding: '6px 10px 10px', fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '0.5px' }}>
              SİSTEM TERCİHLERİ
            </div>
            {SETTINGS_TABS.map(tab => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`settings-nav-item ${isActive ? 'active' : ''}`}
                  style={{ textAlign: 'left', cursor: 'pointer', width: '100%' }}
                >
                  <span style={{ fontSize: '16px' }}>{tab.icon}</span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: '13px', fontWeight: isActive ? 800 : 600 }}>{tab.label}</div>
                    <div style={{ fontSize: '10px', color: isActive ? 'inherit' : 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {tab.desc}
                    </div>
                  </div>
                  {isActive && (
                    <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--primary)' }} />
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Sağ İçerik Alanı */}
        <main style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {activeTab === 'all' && (
            <>
              {renderAppearanceCard()}
              <FamilyMembersCard />
              <SecuritySettingsCard />
              <TelegramBotCard />
              <AnalyticsSettingsCard />
              {data ? (
                <BackupStatusCard
                  last_backup={data.last_backup}
                  backup_count={data.backup_count || 0}
                  backups={data.backups || []}
                  db_size_kb={data.db_size_kb || 0}
                />
              ) : (
                renderBackupErrorCard()
              )}
              {renderPrivacyCard()}
            </>
          )}

          {activeTab === 'appearance' && (
            <div>
              {renderAppearanceCard()}
            </div>
          )}

          {activeTab === 'family' && (
            <div>
              <FamilyMembersCard />
            </div>
          )}

          {activeTab === 'security' && (
            <div>
              <SecuritySettingsCard />
            </div>
          )}

          {activeTab === 'telegram' && (
            <div>
              <TelegramBotCard />
            </div>
          )}

          {activeTab === 'analytics' && (
            <div>
              <AnalyticsSettingsCard />
            </div>
          )}

          {activeTab === 'backup' && (
            <div>
              {data ? (
                <BackupStatusCard
                  last_backup={data.last_backup}
                  backup_count={data.backup_count || 0}
                  backups={data.backups || []}
                  db_size_kb={data.db_size_kb || 0}
                />
              ) : (
                renderBackupErrorCard()
              )}
            </div>
          )}

          {activeTab === 'privacy' && (
            <div>
              {renderPrivacyCard()}
            </div>
          )}
        </main>
      </div>
    </SharedLayout>
  );
}
