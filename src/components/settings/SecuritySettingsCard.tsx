'use client';
import { useState, useEffect } from 'react';
import ModalShell from '@/components/ui/ModalShell';

const AVATAR_LIST = ['👑', '👤', '🚀', '🦁', '🦉', '⚡', '🌟', '🧘‍♂️', '💻', '🏎️', '💎', '🛡️'];

interface SecurityUser {
  id: string;
  full_name?: string;
  email?: string;
  username?: string;
  avatar_emoji?: string;
  role?: string;
  has_pin?: boolean;
  family_id?: string | null;
  is_master_account?: boolean;
}

export default function SecuritySettingsCard() {
  const [currentUser, setCurrentUser] = useState<SecurityUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'profile' | 'password' | 'pin'>('profile');

  // Profil State
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [avatarEmoji, setAvatarEmoji] = useState('👑');

  // Parola Değiştirme State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // PIN Değiştirme State
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');

  // Hesabı Kalıcı Olarak Silme & Verileri Sıfırlama State
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [showResetModal, setShowResetModal] = useState(false);
  const [resetScope, setResetScope] = useState<'personal' | 'family'>('personal');
  const [resetPassword, setResetPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Status message
  const [statusMsg, setStatusMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [saving, setSaving] = useState(false);

  const fetchSession = async () => {
    setFetchError(null);
    try {
      const res = await fetch('/api/auth/session');
      const json = await res.json();
      if (res.ok && json.success && json.data?.user) {
        const u = json.data.user;
        setCurrentUser(u);
        setFullName(u.full_name || '');
        setEmail(u.email || '');
        setAvatarEmoji(u.avatar_emoji || '👑');
      } else {
        setFetchError(json?.error || 'Oturum ve güvenlik bilgileri alınamadı.');
      }
    } catch {
      setFetchError('Güvenlik bilgileri yüklenirken bağlantı hatası oluştu.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSession();
  }, []);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setStatusMsg({ text: 'Ad Soyad alanı boş bırakılamaz.', type: 'error' });
      return;
    }
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/auth/update-security', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_profile',
          full_name: fullName,
          email,
          avatar_emoji: avatarEmoji
        })
      });
      const json = await res.json();
      if (json.success) {
        setStatusMsg({ text: '✅ ' + json.message, type: 'success' });
        fetchSession();
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
      } else {
        setStatusMsg({ text: '❌ ' + json.error, type: 'error' });
      }
    } catch {
      setStatusMsg({ text: '❌ Bağlantı hatası.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || !newPassword) {
      setStatusMsg({ text: 'Mevcut ve yeni parola zorunludur.', type: 'error' });
      return;
    }
    if (newPassword.length < 6) {
      setStatusMsg({ text: 'Yeni parola en az 6 karakter olmalıdır.', type: 'error' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setStatusMsg({ text: 'Yeni parolalar birbiriyle eşleşmiyor.', type: 'error' });
      return;
    }
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/auth/update-security', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'change_password',
          current_password: currentPassword,
          new_password: newPassword
        })
      });
      const json = await res.json();
      if (json.success) {
        setStatusMsg({ text: '✅ ' + json.message, type: 'success' });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
      } else {
        setStatusMsg({ text: '❌ ' + json.error, type: 'error' });
      }
    } catch {
      setStatusMsg({ text: '❌ Bağlantı hatası.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    const credential = currentPin.trim();
    if (!credential) {
      setStatusMsg({ text: 'Lütfen mevcut 6 haneli PIN kodunuzu veya Master Parolanızı girin.', type: 'error' });
      return;
    }
    if (!newPin || newPin.length !== 6 || !/^\d{6}$/.test(newPin)) {
      setStatusMsg({ text: 'Yeni PIN tam olarak 6 haneli rakamlardan oluşmalıdır.', type: 'error' });
      return;
    }
    if (newPin.trim() === credential) {
      setStatusMsg({ text: 'Yeni 6 Haneli PIN, mevcut PIN veya Master Parolanızla aynı olamaz!', type: 'error' });
      return;
    }
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/auth/update-security', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'change_pin',
          current_pin: credential,
          master_password: credential,
          new_pin: newPin
        })
      });
      const json = await res.json();
      if (json.success) {
        setStatusMsg({ text: '✅ ' + json.message, type: 'success' });
        setCurrentPin('');
        setNewPin('');
      } else {
        setStatusMsg({ text: '❌ ' + json.error, type: 'error' });
      }
    } catch {
      setStatusMsg({ text: '❌ Bağlantı hatası.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleResetData = () => {
    setResetScope(currentUser?.is_master_account ? 'family' : 'personal');
    setResetPassword('');
    setResetError(null);
    setShowResetModal(true);
  };

  const handleConfirmResetData = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPassword) {
      setResetError('Lütfen verileri sıfırlamak için Master Parolanızı girin.');
      return;
    }

    try {
      setSaving(true);
      setResetError(null);
      const res = await fetch('/api/auth/reset-user-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope: resetScope, password: resetPassword })
      });
      const json = await res.json().catch(() => ({ success: false }));
      if (res.ok && json.success) {
        const currentTheme = localStorage.getItem('singularity_theme');
        localStorage.clear();
        sessionStorage.clear();
        if (currentTheme) {
          localStorage.setItem('singularity_theme', currentTheme);
        }
        setShowResetModal(false);
        setStatusMsg({ text: json.message || 'Veriler başarıyla sıfırlandı.', type: 'success' });
        window.location.replace('/');
      } else {
        setResetError(json.error || 'Sıfırlama başarısız.');
      }
    } catch {
      setResetError('Sunucuya bağlanılamadı. Lütfen tekrar deneyin.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletePassword) {
      setDeleteError('Lütfen hesabınızı silmek için master parolanızı girin.');
      return;
    }

    setDeletingAccount(true);
    setDeleteError(null);
    try {
      const res = await fetch('/api/auth/delete-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: deletePassword })
      });
      const json = await res.json().catch(() => ({ success: false }));
      if (res.ok && json.success) {
        localStorage.clear();
        sessionStorage.clear();
        setShowDeleteModal(false);
        window.location.replace('/');
      } else {
        setDeleteError(json.error || 'Hesap silinemedi.');
      }
    } catch {
      setDeleteError('Sunucuya bağlanılamadı. Lütfen tekrar deneyin.');
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleLock = () => {
    window.dispatchEvent(new CustomEvent('singularity-lock-screen'));
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (e) {
      console.error(e);
    }
    window.location.href = '/';
  };

  if (loading) {
    return <div className="card" style={{ padding: '20px', textAlign: 'center' }}>Güvenlik ayarları yükleniyor...</div>;
  }

  if (fetchError && !currentUser) {
    return (
      <div className="card" role="alert" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'flex-start' }}>
        <div style={{ fontSize: '14px', fontWeight: 800, color: 'var(--rose)' }}>
          ⚠️ Güvenlik Bilgileri Yüklenemedi
        </div>
        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{fetchError}</div>
        <button
          type="button"
          className="btn-subtle"
          onClick={() => { setLoading(true); void fetchSession(); }}
          style={{ padding: '7px 14px', fontSize: '12px', fontWeight: 700, border: '1px solid var(--border)' }}
        >
          🔄 Tekrar Dene
        </button>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-title-row">
        <div className="card-title">
          <span>🔐</span>
          <span>Kullanıcı Güvenliği & Profil</span>
        </div>
      </div>

      {currentUser && (
        <div className="card-action-bar">
          <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: 'var(--radius-full)', background: 'var(--emerald-bg)', color: 'var(--emerald)' }}>
            ● {currentUser.role === 'admin' ? 'Master Yönetici' : 'Kullanıcı'}
          </span>
        </div>
      )}

      {/* Kullanıcı Rozeti */}
      {currentUser && (
        <div style={{
          display: 'flex', flexDirection: 'column', gap: '14px',
          background: 'var(--surface-subtle)', border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)', padding: '16px', marginBottom: '16px'
        }}>
          {/* Üst Kısım: Kullanıcı Bilgisi */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              width: '44px', height: '44px', borderRadius: '14px', fontSize: '24px',
              background: 'var(--surface)', border: '1px solid var(--border)', display: 'flex',
              alignItems: 'center', justifyContent: 'center', boxShadow: 'var(--shadow-sm)'
            }}>
              {currentUser.avatar_emoji || '👑'}
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: '15px', color: 'var(--text-main)' }}>
                {currentUser.full_name}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                @{currentUser.username} • {currentUser.email || 'E-posta eklenmedi'}
              </div>
            </div>
          </div>

          {/* Alt Kısım: Yatay Düzende Aksiyon Butonları */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', width: '100%' }}>
            <button
              type="button"
              disabled={saving}
              onClick={handleResetData}
              title="Hesabınızdaki tüm cüzdan, harcama ve kişisel verileri sıfırlar"
              style={{
                flex: '1 1 auto', padding: '8px 12px', fontSize: '11px', fontWeight: 800,
                background: 'var(--amber-bg)', border: '1px solid var(--border)', color: 'var(--amber)',
                borderRadius: 'var(--radius-md)', cursor: 'pointer', textAlign: 'center'
              }}
            >
              🔄 Verilerimi Sıfırla
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleLock}
              className="btn-subtle"
              style={{ flex: '1 1 auto', padding: '8px 12px', fontSize: '11px', fontWeight: 700, border: '1px solid var(--border)', textAlign: 'center' }}
            >
              🔒 Kilitle
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleLogout}
              style={{
                flex: '1 1 auto', padding: '8px 12px', fontSize: '11px', fontWeight: 800,
                background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-main)',
                borderRadius: 'var(--radius-md)', cursor: 'pointer', textAlign: 'center'
              }}
            >
              🚪 Çıkış Yap
            </button>
            <button
              type="button"
              disabled={saving || deletingAccount}
              onClick={() => { setDeletePassword(''); setShowDeleteModal(true); }}
              title="Hesabınızı ve tüm verilerinizi kalıcı olarak siler"
              style={{
                flex: '1 1 auto', padding: '8px 12px', fontSize: '11px', fontWeight: 800,
                background: 'var(--rose-bg)', border: '1px solid var(--border)', color: 'var(--rose)',
                borderRadius: 'var(--radius-md)', cursor: 'pointer', textAlign: 'center'
              }}
            >
              🚨 Hesabımı Sil
            </button>
          </div>
        </div>
      )}

      {/* Alt Sekmeler */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', borderBottom: '1px solid var(--border)', paddingBottom: '10px' }}>
        <button
          type="button"
          onClick={() => { setActiveTab('profile'); setStatusMsg(null); }}
          style={{
            padding: '8px 14px', fontSize: '12px', fontWeight: 700, borderRadius: 'var(--radius-md)',
            border: activeTab === 'profile' ? '1px solid var(--primary)' : '1px solid var(--border)',
            background: activeTab === 'profile' ? 'var(--primary)' : 'var(--surface-subtle)',
            color: activeTab === 'profile' ? 'var(--primary-contrast)' : 'var(--text-muted)', cursor: 'pointer',
            transition: 'all 0.2s ease'
          }}
        >
          👤 Profil Bilgileri
        </button>
        <button
          type="button"
          onClick={() => { setActiveTab('password'); setStatusMsg(null); }}
          style={{
            padding: '8px 14px', fontSize: '12px', fontWeight: 700, borderRadius: 'var(--radius-md)',
            border: activeTab === 'password' ? '1px solid var(--primary)' : '1px solid var(--border)',
            background: activeTab === 'password' ? 'var(--primary)' : 'var(--surface-subtle)',
            color: activeTab === 'password' ? 'var(--primary-contrast)' : 'var(--text-muted)', cursor: 'pointer',
            transition: 'all 0.2s ease'
          }}
        >
          🔑 Master Parola Değiştir
        </button>
        <button
          type="button"
          onClick={() => { setActiveTab('pin'); setStatusMsg(null); }}
          style={{
            padding: '8px 14px', fontSize: '12px', fontWeight: 700, borderRadius: 'var(--radius-md)',
            border: activeTab === 'pin' ? '1px solid var(--primary)' : '1px solid var(--border)',
            background: activeTab === 'pin' ? 'var(--primary)' : 'var(--surface-subtle)',
            color: activeTab === 'pin' ? 'var(--primary-contrast)' : 'var(--text-muted)', cursor: 'pointer',
            transition: 'all 0.2s ease'
          }}
        >
          🔢 6 Haneli PIN Değiştir
        </button>
      </div>

      {statusMsg && (
        <div style={{
          padding: '10px 12px', borderRadius: 'var(--radius-md)', fontSize: '12px', fontWeight: 600, marginBottom: '14px',
          background: statusMsg.type === 'success' ? 'var(--emerald-bg)' : 'var(--rose-bg)',
          border: `1px solid ${statusMsg.type === 'success' ? 'var(--emerald)' : 'var(--rose)'}`,
          color: statusMsg.type === 'success' ? 'var(--emerald)' : 'var(--rose)'
        }}>
          {statusMsg.text}
        </div>
      )}

      {/* TAB 1: PROFİL BİLGİLERİ */}
      {activeTab === 'profile' && (
        <form autoComplete="off" onSubmit={handleUpdateProfile} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>AD SOYAD</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={e => setFullName(e.target.value)}
              style={{ width: '100%', padding: '8px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
            />
          </div>

          <div>
            <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>E-POSTA ADRESİ</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              style={{ width: '100%', padding: '8px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
            />
          </div>

          <div>
            <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>AVATAR EMOJİSİ</label>
            <div style={{ display: 'flex', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
              {AVATAR_LIST.map(emo => (
                <button
                  key={emo}
                  type="button"
                  onClick={() => setAvatarEmoji(emo)}
                  style={{
                    width: '36px', height: '36px', borderRadius: '10px', fontSize: '18px',
                    border: avatarEmoji === emo ? '2px solid var(--emerald)' : '1px solid var(--border)',
                    background: avatarEmoji === emo ? 'var(--emerald-bg)' : 'var(--surface-subtle)',
                    cursor: 'pointer'
                  }}
                >
                  {emo}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="btn-primary"
            style={{ marginTop: '8px', padding: '10px', fontSize: '13px', fontWeight: 700 }}
          >
            {saving ? 'Kaydediliyor...' : '💾 Profil Bilgilerini Kaydet'}
          </button>
        </form>
      )}

      {/* TAB 2: MASTER PAROLA DEĞİŞTİRME */}
      {activeTab === 'password' && (
        <form autoComplete="off" onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>MEVCUT MASTER PAROLA *</label>
            <input
              type="password"
              required
              placeholder="••••••••"
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              style={{ width: '100%', padding: '8px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
            />
          </div>

          <div>
            <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>YENİ MASTER PAROLA *</label>
            <input
              type="password"
              required
              placeholder="En az 6 karakter"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              style={{ width: '100%', padding: '8px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
            />
          </div>

          <div>
            <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>YENİ MASTER PAROLA TEKRAR *</label>
            <input
              type="password"
              required
              placeholder="Yeni parolayı tekrar girin"
              value={confirmNewPassword}
              onChange={e => setConfirmNewPassword(e.target.value)}
              style={{ width: '100%', padding: '8px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="btn-primary"
            style={{ marginTop: '8px', padding: '10px', fontSize: '13px', fontWeight: 700, background: 'var(--emerald)' }}
          >
            {saving ? 'Güncelleniyor...' : '🔑 Master Parolayı Güncelle'}
          </button>
        </form>
      )}

      {/* TAB 3: 6 HANELİ PIN DEĞİŞTİRME */}
      {activeTab === 'pin' && (
        <form autoComplete="off" onSubmit={handleChangePin} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>MEVCUT 6 HANELİ PIN (VEYA MASTER PAROLA) *</label>
            <input
              type="password"
              placeholder="Mevcut PIN kodunuz veya Master Parolanız"
              value={currentPin}
              onChange={e => setCurrentPin(e.target.value)}
              style={{ width: '100%', padding: '8px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
            />
          </div>

          <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '14px', textAlign: 'center' }}>
            <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-main)' }}>🔢 YENİ 6 HANELİ HIZLI PIN *</label>
            <input
              type="password"
              maxLength={6}
              required
              placeholder="••••••"
              value={newPin}
              onChange={e => setNewPin(e.target.value.replace(/\D/g, ''))}
              style={{
                width: '100%', padding: '10px', fontSize: '20px', letterSpacing: '8px',
                textAlign: 'center', fontWeight: 800, border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)', marginTop: '6px', background: 'var(--surface)', color: 'var(--text-main)'
              }}
            />
            <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px' }}>
              Ekran kilitlendiğinde 1 saniyede açmak için bu yeni PIN kullanılacaktır.
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="btn-primary"
            style={{ marginTop: '8px', padding: '10px', fontSize: '13px', fontWeight: 700, background: 'var(--emerald)' }}
          >
            {saving ? 'Güncelleniyor...' : '🔢 6 Haneli PIN Kodunu Güncelle'}
          </button>
        </form>
      )}

      {/* VERİLERİ SIFIRLAMA PAROLA ONAY MODALI */}
      <ModalShell
        isOpen={showResetModal}
        onClose={() => { if (!saving) setShowResetModal(false); }}
        ariaLabel="Verileri Güvenle Sıfırla"
        overlayStyle={{ background: 'rgba(0,0,0,0.7)', zIndex: 9999, padding: '16px', alignItems: 'center', justifyContent: 'center' }}
        contentClassName="modal-card"
        contentStyle={{
          background: 'var(--surface)', border: '1px solid var(--amber)',
          borderRadius: 'var(--radius-lg)', maxWidth: '440px', width: '100%',
          padding: '24px', boxShadow: 'var(--shadow-lg)'
        }}
      >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--amber)', marginBottom: '12px' }}>
              <span style={{ fontSize: '26px' }}>🧹</span>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>Verileri Güvenle Sıfırla</h3>
            </div>

            {currentUser?.is_master_account && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
                <button
                  type="button"
                  onClick={() => setResetScope('personal')}
                  style={{
                    padding: '8px', fontSize: '12px', fontWeight: 800, borderRadius: 'var(--radius-md)', cursor: 'pointer',
                    border: resetScope === 'personal' ? '1.5px solid var(--blue)' : '1px solid var(--border)',
                    background: resetScope === 'personal' ? 'var(--blue-bg)' : 'var(--surface-subtle)',
                    color: resetScope === 'personal' ? 'var(--blue)' : 'var(--text-muted)'
                  }}
                >
                  👤 Sadece Kişisel
                </button>
                <button
                  type="button"
                  onClick={() => setResetScope('family')}
                  style={{
                    padding: '8px', fontSize: '12px', fontWeight: 800, borderRadius: 'var(--radius-md)', cursor: 'pointer',
                    border: resetScope === 'family' ? '1.5px solid var(--rose)' : '1px solid var(--border)',
                    background: resetScope === 'family' ? 'var(--rose-bg)' : 'var(--surface-subtle)',
                    color: resetScope === 'family' ? 'var(--rose)' : 'var(--text-muted)'
                  }}
                >
                  🏠 Tüm Aile Verileri
                </button>
              </div>
            )}

            <div style={{ background: 'var(--amber-bg)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '12px', fontSize: '12px', color: 'var(--text-main)', lineHeight: '1.5', marginBottom: '14px' }}>
              {resetScope === 'family'
                ? '⚠️ Ailenize ait tüm ortak kayıtlar (Araç, Ev, Bütçe, Kasa, Görev) ve kişisel verileriniz sıfırlanacaktır.'
                : 'ℹ️ Sadece size ait kişisel kayıtlar (Sağlık, Kütüphane, Bireysel Notlar) sıfırlanır; aile ortak havuzu korunur.'}
            </div>

            {resetError && (
              <div style={{ background: 'var(--rose-bg)', border: '1px solid var(--rose)', color: 'var(--rose)', padding: '9px 12px', borderRadius: 'var(--radius-md)', fontSize: '12px', fontWeight: 700, marginBottom: '12px' }}>
                ⚠️ {resetError}
              </div>
            )}

            <form autoComplete="off" onSubmit={handleConfirmResetData} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)' }}>
                  ONAYLAMAK İÇİN MASTER PAROLANIZI GİRİN:
                </label>
                <div style={{ position: 'relative', marginTop: '6px' }}>
                  <input
                    type={showResetPassword ? 'text' : 'password'}
                    required
                    placeholder="Mevcut Master Parolanız"
                    value={resetPassword}
                    onChange={e => setResetPassword(e.target.value)}
                    style={{
                      width: '100%', padding: '10px 40px 10px 12px', fontSize: '14px',
                      border: '1px solid var(--border)', borderRadius: 'var(--radius-md)',
                      background: 'var(--surface-subtle)', color: 'var(--text-main)'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPassword(!showResetPassword)}
                    style={{
                      position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)',
                      background: 'none', border: 'none', cursor: 'pointer', fontSize: '16px', padding: 0
                    }}
                    title={showResetPassword ? 'Şifreyi Gizle' : 'Şifreyi Göster'}
                  >
                    {showResetPassword ? '🙈' : '👁️'}
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setShowResetModal(false)}
                  className="btn-subtle"
                  style={{ flex: 1, padding: '10px', fontSize: '12px', fontWeight: 700 }}
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={saving || !resetPassword}
                  style={{
                    flex: 1.5, padding: '10px', fontSize: '12px', fontWeight: 800,
                    background: 'var(--amber)', color: '#111827', border: 'none',
                    borderRadius: 'var(--radius-md)', cursor: 'pointer'
                  }}
                >
                  {saving ? 'Sıfırlanıyor...' : '🧹 Verileri Sıfırla'}
                </button>
              </div>
            </form>
      </ModalShell>

      {/* HESAP KALICI SİLME ONAY MODALI */}
      <ModalShell
        isOpen={showDeleteModal}
        onClose={() => { if (!deletingAccount) setShowDeleteModal(false); }}
        ariaLabel="Hesabı Kalıcı Olarak Sil"
        overlayStyle={{ background: 'rgba(0,0,0,0.7)', zIndex: 9999, padding: '16px', alignItems: 'center', justifyContent: 'center' }}
        contentClassName="modal-card"
        contentStyle={{
          background: 'var(--surface)', border: '1px solid var(--rose)',
          borderRadius: 'var(--radius-lg)', maxWidth: '440px', width: '100%',
          padding: '24px', boxShadow: 'var(--shadow-lg)'
        }}
      >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--rose)', marginBottom: '12px' }}>
              <span style={{ fontSize: '28px' }}>🚨</span>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>Hesabı Kalıcı Olarak Sil</h3>
            </div>

            <div style={{ background: 'var(--rose-bg)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '12px', fontSize: '12px', color: 'var(--rose)', lineHeight: '1.5', marginBottom: '16px' }}>
              <strong>⚠️ DİKKAT: Bu işlem kesinlikle geri alınamaz!</strong>
              <div style={{ marginTop: '4px' }}>
                Hesabınız, cüzdanlarınız, işlemleriniz, araçlarınız, sağlık verileriniz ve kütüphaneniz veritabanından kalıcı olarak silinecektir.
              </div>
            </div>

            {deleteError && (
              <div style={{ background: 'var(--rose-bg)', border: '1px solid var(--rose)', color: 'var(--rose)', padding: '9px 12px', borderRadius: 'var(--radius-md)', fontSize: '12px', fontWeight: 700, marginBottom: '12px' }}>
                ⚠️ {deleteError}
              </div>
            )}

            <form autoComplete="off" onSubmit={handleDeleteAccount} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)' }}>
                  ONAYLAMAK İÇİN MASTER PAROLANIZI GİRİN:
                </label>
                <div style={{ position: 'relative', marginTop: '6px' }}>
                  <input
                    type={showDeletePassword ? 'text' : 'password'}
                    required
                    placeholder="Mevcut Master Parolanız"
                    value={deletePassword}
                    onChange={e => setDeletePassword(e.target.value)}
                    style={{
                      width: '100%', padding: '10px 40px 10px 12px', fontSize: '14px',
                      border: '1px solid var(--border)', borderRadius: 'var(--radius-md)',
                      background: 'var(--surface-subtle)', color: 'var(--text-main)'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowDeletePassword(!showDeletePassword)}
                    style={{
                      position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)',
                      background: 'none', border: 'none', cursor: 'pointer', fontSize: '16px',
                      padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center'
                    }}
                    title={showDeletePassword ? 'Şifreyi Gizle' : 'Şifreyi Göster'}
                  >
                    {showDeletePassword ? '🙈' : '👁️'}
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => setShowDeleteModal(false)}
                  className="btn-subtle"
                  style={{ flex: 1, padding: '10px', fontSize: '12px', fontWeight: 700 }}
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={deletingAccount || !deletePassword}
                  style={{
                    flex: 1.5, padding: '10px', fontSize: '12px', fontWeight: 800,
                    background: 'var(--rose)', color: 'white', border: 'none',
                    borderRadius: 'var(--radius-md)', cursor: 'pointer'
                  }}
                >
                  {deletingAccount ? 'Siliniyor...' : '🚨 Hesabımı Tamamen Sil'}
                </button>
              </div>
            </form>
      </ModalShell>

    </div>
  );
}
