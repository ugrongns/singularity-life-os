'use client';
import { useState } from 'react';
import { Home, Wrench, ShieldCheck, Trash2, FileText, PhoneCall, Plus, RefreshCw } from 'lucide-react';

interface HomeMaintenanceRecord {
  id: string;
  item_type: string;
  title: string;
  last_serviced_date: string;
  next_due_date: string;
  interval_months: number;
  cost_estimate: number;
  days_left: number;
  status: 'ok' | 'warning' | 'urgent';
}

interface HomeAppliance {
  id: string;
  name: string;
  brand?: string;
  model?: string;
  purchase_date?: string;
  warranty_months?: number;
  warranty_expiry_date?: string;
  days_left_warranty?: number | null;
  is_warranty_active?: boolean;
  service_phone?: string;
  receipt_url?: string;
}

interface HomeWalletOption {
  id: string;
  name: string;
  type?: string;
  currency?: string;
  balance?: number;
}

interface Props {
  maintenanceRecords: HomeMaintenanceRecord[];
  appliances: HomeAppliance[];
  wallets?: HomeWalletOption[];
  onOpenAddModal: () => void;
  onRefresh: () => void;
  onToast?: (msg: string) => void;
}

export default function HomeOperationsCard({
  maintenanceRecords = [],
  appliances = [],
  wallets = [],
  onOpenAddModal,
  onRefresh,
  onToast
}: Props) {
  const [activeTab, setActiveTab] = useState<'maintenance' | 'appliances'>('maintenance');
  const [loadingActionId, setLoadingActionId] = useState<string | null>(null);
  const [confirmingRecordId, setConfirmingRecordId] = useState<string | null>(null);
  const [confirmDeleteApplianceId, setConfirmDeleteApplianceId] = useState<string | null>(null);
  const [resetWalletId, setResetWalletId] = useState<string>('');
  const [resetCost, setResetCost] = useState<string>('');

  const spendableWallets = wallets.filter((w) => {
    const type = String(w?.type || '');
    const cur = String(w?.currency || 'TRY').toUpperCase();
    return !['loan', 'time_deposit', 'deposit', 'investment', 'gold', 'forex'].includes(type) && (cur === 'TRY' || cur === 'TL');
  });

  const openResetConfirm = (rec: HomeMaintenanceRecord) => {
    setConfirmingRecordId(rec.id);
    setResetCost(rec.cost_estimate && rec.cost_estimate > 0 ? String(rec.cost_estimate) : '');
    setResetWalletId('');
  };

  const handleResetFilter = async (id: string, intervalMonths: number) => {
    if (loadingActionId) return;
    setLoadingActionId(id);
    try {
      const numericCost = resetCost !== '' ? Number(resetCost) : 0;
      const res = await fetch('/api/home-operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset_filter',
          record_id: id,
          months: intervalMonths,
          wallet_id: resetWalletId || undefined,
          cost: resetWalletId && numericCost > 0 ? numericCost : undefined
        })
      });
      const json = await res.json();
      if (json.success) {
        setConfirmingRecordId(null);
        if (onToast) onToast(json.message || '🚰 Bakım yenilendi ve yeni periyot başlatıldı!');
        onRefresh();
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
      } else if (onToast) {
        onToast(`❌ ${json.error || 'Bakım yenilenemedi.'}`);
      }
    } catch {
      if (onToast) onToast('❌ Bakım yenileme hatası.');
    } finally {
      setLoadingActionId(null);
    }
  };

  const handleDeleteAppliance = async (id: string) => {
    if (loadingActionId) return;
    setLoadingActionId(id);
    try {
      const res = await fetch('/api/home-operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_appliance', id })
      });
      const json = await res.json().catch(() => ({ success: false }));
      if (res.ok && json.success) {
        setConfirmDeleteApplianceId(null);
        if (onToast) onToast(json.message || 'Cihaz kaydı silindi.');
        onRefresh();
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
      } else {
        if (onToast) onToast(`❌ ${json.error || 'Cihaz kaydı silinemedi.'}`);
      }
    } catch {
      if (onToast) onToast('❌ Silme hatası.');
    } finally {
      setLoadingActionId(null);
    }
  };

  return (
    <div
      className="card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '16px',
        height: '100%',
        minHeight: '340px'
      }}
    >
      {/* Üst Başlık Barı */}
      <div className="card-header-block" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div className="icon-badge icon-badge-blue">
            <Home size={18} strokeWidth={1.75} />
          </div>
          <div>
            <div style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.6px', color: 'var(--text-muted)' }}>
              Demirbaş & Tesisat
            </div>
            <h2 style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-main)', margin: 0 }}>
              Ev Operasyonları & Garanti
            </h2>
          </div>
        </div>

        <button
          type="button"
          className="btn-primary"
          style={{
            width: 'auto',
            marginTop: 0,
            flexShrink: 0,
            whiteSpace: 'nowrap',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            borderRadius: 'var(--radius-full)',
            padding: '6px 12px',
            fontSize: '11px',
            fontWeight: 800
          }}
          onClick={onOpenAddModal}
        >
          <Plus size={14} />
          <span>Ev Kaydı Ekle</span>
        </button>
      </div>

      {/* Sekmeler (Segmented Control) */}
      <div
        style={{
          display: 'flex',
          gap: '6px',
          background: 'var(--surface-subtle)',
          padding: '4px',
          borderRadius: 'var(--radius-md)',
          border: '1px solid var(--border)'
        }}
      >
        <button
          type="button"
          onClick={() => setActiveTab('maintenance')}
          style={{
            flex: 1,
            padding: '7px 10px',
            fontSize: '11px',
            fontWeight: 800,
            borderRadius: 'var(--radius-sm)',
            border: 'none',
            cursor: 'pointer',
            background: activeTab === 'maintenance' ? 'var(--blue)' : 'transparent',
            color: activeTab === 'maintenance' ? '#FFFFFF' : 'var(--text-muted)',
            transition: 'all 0.15s ease',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px'
          }}
        >
          <Wrench size={13} strokeWidth={2} />
          <span>Periyodik Bakımlar ({maintenanceRecords.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('appliances')}
          style={{
            flex: 1,
            padding: '7px 10px',
            fontSize: '11px',
            fontWeight: 800,
            borderRadius: 'var(--radius-sm)',
            border: 'none',
            cursor: 'pointer',
            background: activeTab === 'appliances' ? 'var(--blue)' : 'transparent',
            color: activeTab === 'appliances' ? '#FFFFFF' : 'var(--text-muted)',
            transition: 'all 0.15s ease',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px'
          }}
        >
          <ShieldCheck size={13} strokeWidth={2} />
          <span>Garanti & Demirbaş ({appliances.length})</span>
        </button>
      </div>

      {/* İçerik Listesi */}
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {activeTab === 'maintenance' ? (
          maintenanceRecords.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--text-muted)', fontSize: '12px', background: 'var(--surface-subtle)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
              <div style={{ fontSize: '32px', marginBottom: '8px' }}>🚰</div>
              <div style={{ fontWeight: 800, color: 'var(--text-main)', marginBottom: '4px' }}>Kayıtlı Ev Bakım Periyodu Yok</div>
              Su arıtma filtresi, kombi bakımı veya havalandırma periyodunuzu ekleyin.
            </div>
          ) : (
            maintenanceRecords.map((rec) => {
              const isUrgent = rec.status === 'urgent' || rec.days_left <= 0;
              const isWarning = rec.status === 'warning' || (rec.days_left > 0 && rec.days_left <= 15);

              return (
                <div
                  key={rec.id}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--surface-subtle)',
                    border: `1px solid ${isUrgent ? 'rgba(244, 63, 94, 0.4)' : isWarning ? 'rgba(245, 158, 11, 0.4)' : 'var(--border)'}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                    <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <Wrench size={14} className="text-muted" />
                      <span>{rec.title}</span>
                    </div>

                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 800,
                        padding: '2px 8px',
                        borderRadius: 'var(--radius-full)',
                        background: isUrgent ? 'var(--rose-bg)' : isWarning ? 'var(--amber-bg)' : 'var(--emerald-bg)',
                        color: isUrgent ? 'var(--rose)' : isWarning ? 'var(--amber)' : 'var(--emerald)',
                        border: `1px solid ${isUrgent ? 'rgba(244, 63, 94, 0.3)' : isWarning ? 'rgba(245, 158, 11, 0.3)' : 'rgba(16, 185, 129, 0.3)'}`
                      }}
                    >
                      {isUrgent ? '⚠️ BAKIM ZAMANI' : isWarning ? '⏳ YAKLAŞTI' : '✓ DURUM İYİ'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', color: 'var(--text-muted)' }}>
                    <span>Son: {rec.last_serviced_date} • Gelecek: {rec.next_due_date}</span>
                    <span className="tabular-nums" style={{ fontWeight: 800, color: isUrgent ? 'var(--rose)' : isWarning ? 'var(--amber)' : 'var(--emerald)' }}>
                      {rec.days_left <= 0 ? 'Bugün Vadesi!' : `${rec.days_left} Gün Kaldı`}
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '6px', borderTop: '1px solid var(--border)' }}>
                    <span className="tabular-nums" style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                      Tahmini: {rec.cost_estimate ? `${Number(rec.cost_estimate).toLocaleString('tr-TR')} ₺` : 'Belirtilmedi'}
                    </span>

                    <button
                      type="button"
                      disabled={loadingActionId === rec.id}
                      onClick={() => confirmingRecordId === rec.id ? setConfirmingRecordId(null) : openResetConfirm(rec)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '11px',
                        padding: '4px 10px',
                        fontWeight: 800,
                        borderRadius: 'var(--radius-full)',
                        background: isUrgent ? 'var(--rose)' : 'var(--surface)',
                        color: isUrgent ? '#FFFFFF' : 'var(--text-main)',
                        border: '1px solid var(--border)',
                        cursor: loadingActionId === rec.id ? 'default' : 'pointer',
                        opacity: loadingActionId === rec.id ? 0.6 : 1
                      }}
                    >
                      <RefreshCw size={12} className={loadingActionId === rec.id ? 'animate-spin' : ''} />
                      <span>{loadingActionId === rec.id ? 'İşleniyor...' : 'Bakım Yapıldı'}</span>
                    </button>
                  </div>

                  {confirmingRecordId === rec.id && (
                    <div
                      style={{
                        marginTop: '4px',
                        padding: '10px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px'
                      }}
                    >
                      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 96px', gap: '6px' }}>
                        <select
                          value={resetWalletId}
                          onChange={e => setResetWalletId(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '6px 8px',
                            fontSize: '11px',
                            border: '1px solid var(--border)',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--surface-subtle)',
                            color: 'var(--text-main)'
                          }}
                        >
                          <option value="">Cüzdandan düşme (Sadece yenile)</option>
                          {spendableWallets.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.type === 'credit_card' ? '💳' : '🏦'} {w.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          placeholder="Tutar (₺)"
                          value={resetCost}
                          onChange={e => setResetCost(e.target.value)}
                          disabled={!resetWalletId}
                          className="tabular-nums"
                          style={{
                            width: '100%',
                            padding: '6px 8px',
                            fontSize: '11px',
                            fontWeight: 700,
                            border: '1px solid var(--border)',
                            borderRadius: 'var(--radius-sm)',
                            background: resetWalletId ? 'var(--surface)' : 'var(--surface-subtle)',
                            color: 'var(--text-main)',
                            opacity: resetWalletId ? 1 : 0.6
                          }}
                        />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => setConfirmingRecordId(null)}
                          className="btn-subtle"
                          style={{ padding: '4px 10px', fontSize: '11px', fontWeight: 700, borderRadius: 'var(--radius-sm)' }}
                        >
                          Vazgeç
                        </button>
                        <button
                          type="button"
                          disabled={loadingActionId === rec.id}
                          onClick={() => handleResetFilter(rec.id, rec.interval_months)}
                          className="btn-primary"
                          style={{ padding: '4px 12px', fontSize: '11px', fontWeight: 800, borderRadius: 'var(--radius-sm)', margin: 0, width: 'auto' }}
                        >
                          {loadingActionId === rec.id ? 'Kaydediliyor...' : 'Onayla'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )
        ) : (
          appliances.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--text-muted)', fontSize: '12px', background: 'var(--surface-subtle)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
              <div style={{ fontSize: '32px', marginBottom: '8px' }}>📺</div>
              <div style={{ fontWeight: 800, color: 'var(--text-main)', marginBottom: '4px' }}>Kayıtlı Beyaz Eşya veya Garanti Yok</div>
              Cihaz garantilerinizi ve faturalarınızı buraya kaydederek takip edebilirsiniz.
            </div>
          ) : (
            appliances.map((app) => (
              <div
                key={app.id}
                style={{
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px'
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {app.name} {app.brand && <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>({app.brand})</span>}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    Satın Alma: {app.purchase_date || '—'} • Garanti: {app.warranty_months || 24} Ay
                  </div>
                  {app.warranty_expiry_date && (
                    <div
                      className="tabular-nums"
                      style={{
                        fontSize: '11px',
                        marginTop: '3px',
                        fontWeight: 700,
                        color: app.is_warranty_active ? 'var(--emerald)' : 'var(--rose)'
                      }}
                    >
                      {app.is_warranty_active
                        ? `✓ Bitiş: ${app.warranty_expiry_date} (${app.days_left_warranty} gün)`
                        : `❌ Garanti Doldu (${app.warranty_expiry_date})`}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexShrink: 0 }}>
                  {app.receipt_url && (
                    <a
                      href={app.receipt_url}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px',
                        padding: '5px 8px',
                        fontSize: '10px',
                        fontWeight: 800,
                        background: 'var(--emerald-bg)',
                        color: 'var(--emerald)',
                        border: '1px solid rgba(16, 185, 129, 0.3)',
                        borderRadius: 'var(--radius-sm)',
                        textDecoration: 'none'
                      }}
                    >
                      <FileText size={11} />
                      <span>Fatura</span>
                    </a>
                  )}

                  {app.service_phone && (
                    <a
                      href={`tel:${app.service_phone}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px',
                        padding: '5px 8px',
                        fontSize: '10px',
                        fontWeight: 800,
                        background: 'var(--blue-bg)',
                        color: 'var(--blue)',
                        border: '1px solid rgba(59, 130, 246, 0.3)',
                        borderRadius: 'var(--radius-sm)',
                        textDecoration: 'none'
                      }}
                    >
                      <PhoneCall size={11} />
                      <span>Servis</span>
                    </a>
                  )}

                  {confirmDeleteApplianceId === app.id ? (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <button
                        type="button"
                        disabled={loadingActionId === app.id}
                        onClick={() => handleDeleteAppliance(app.id)}
                        style={{
                          padding: '4px 8px',
                          fontSize: '10px',
                          fontWeight: 800,
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--rose)',
                          color: '#FFFFFF',
                          border: 'none',
                          cursor: loadingActionId === app.id ? 'default' : 'pointer',
                          opacity: loadingActionId === app.id ? 0.6 : 1
                        }}
                      >
                        {loadingActionId === app.id ? '...' : 'Sil'}
                      </button>
                      <button
                        type="button"
                        disabled={loadingActionId === app.id}
                        onClick={() => setConfirmDeleteApplianceId(null)}
                        className="btn-subtle"
                        style={{
                          padding: '4px 7px',
                          fontSize: '10px',
                          fontWeight: 700,
                          borderRadius: 'var(--radius-sm)'
                        }}
                      >
                        Vazgeç
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={loadingActionId === app.id}
                      onClick={() => setConfirmDeleteApplianceId(app.id)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--text-muted)',
                        cursor: loadingActionId === app.id ? 'default' : 'pointer',
                        padding: '4px',
                        display: 'flex',
                        alignItems: 'center',
                        opacity: loadingActionId === app.id ? 0.4 : 1
                      }}
                      title="Cihazı Sil"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            ))
          )
        )}
      </div>
    </div>
  );
}
