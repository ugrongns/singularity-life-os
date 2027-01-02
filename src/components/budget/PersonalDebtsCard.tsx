'use client';
import { useState, useEffect } from 'react';

import { MarketRates } from '@/lib/market-data';

interface Account {
  id: string;
  name: string;
  type: string;
  balance: number;
  currency?: string;
}

interface PersonalDebtRecord {
  id: string;
  type: 'debt' | 'receivable';
  person_name: string;
  description?: string;
  index_type: 'TRY' | 'GOLD' | 'USD' | 'EUR';
  index_amount: number;
  interest_rate: number;
  interest_period: string;
  due_date?: string;
  status: 'active' | 'partial' | 'closed';
  paid_amount: number;
  current_tl_value: number;
  maturity_tl_value: number;
  remaining_tl: number;
  days_left: number | null;
  is_overdue: boolean;
  wallet_name?: string;
}

interface PersonalDebtsCardProps {
  accounts: Account[];
  onToast: (msg: string) => void;
  onUpdate?: () => void;
  marketRates?: MarketRates | null;
}

export default function PersonalDebtsCard({ accounts, onToast, onUpdate, marketRates }: PersonalDebtsCardProps) {
  const [records, setRecords] = useState<PersonalDebtRecord[]>([]);
  const [summary, setSummary] = useState({ totalDebt: 0, totalReceivable: 0, netPosition: 0 });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [liveRates, setLiveRates] = useState<MarketRates | null>(marketRates || null);

  useEffect(() => {
    if (marketRates) setLiveRates(marketRates);
  }, [marketRates]);

  // Modal States
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isPayOpen, setIsPayOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<PersonalDebtRecord | null>(null);
  const [payAmount, setPayAmount] = useState<number | ''>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form States
  const [txType, setTxType] = useState<'debt' | 'receivable'>('debt');
  const [personName, setPersonName] = useState('');
  const [description, setDescription] = useState('');
  const [indexType, setIndexType] = useState<'TRY' | 'GOLD' | 'USD' | 'EUR'>('TRY');
  const [indexAmount, setIndexAmount] = useState<number | ''>('');
  const [interestRate, setInterestRate] = useState<number | ''>('');
  const [interestPeriod, setInterestPeriod] = useState<'yearly' | 'monthly'>('yearly');
  const [dueDate, setDueDate] = useState('');
  const [connectedWalletId, setConnectedWalletId] = useState('');

  const USD_RATE = liveRates?.USD_TRY || 0;
  const EUR_RATE = liveRates?.EUR_TRY || 0;
  const GOLD_RATE = liveRates?.GOLD_GRAM_TRY || 0;

  const formatTRY = (v: number) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(v);

  const indexLabel = (type: string, amount: number) => {
    switch (type) {
      case 'GOLD': return `${amount} gr Altın ≈ ${formatTRY(amount * GOLD_RATE)}`;
      case 'USD':  return `$${amount.toLocaleString('tr-TR')} ≈ ${formatTRY(amount * USD_RATE)}`;
      case 'EUR':  return `€${amount.toLocaleString('tr-TR')} ≈ ${formatTRY(amount * EUR_RATE)}`;
      default:     return formatTRY(amount);
    }
  };

  const fetchRecords = async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res = await fetch('/api/budget/personal-debts');
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFetchError(json.error || 'Borç ve alacak kayıtları yüklenemedi.');
      } else {
        setRecords(json.data.records);
        setSummary(json.data.summary);
        if (json.data.rates) {
          setLiveRates(json.data.rates);
        }
      }
    } catch {
      setFetchError('Borç/alacak servisine bağlanılamadı.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchRecords(); }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!personName.trim() || !indexAmount || Number(indexAmount) <= 0) {
      setError('Kişi adı ve 0\'dan büyük geçerli bir tutar zorunludur.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/budget/personal-debts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: txType,
          person_name: personName.trim(),
          description: description.trim() || null,
          index_type: indexType,
          index_amount: Number(indexAmount),
          interest_rate: Number(interestRate) || 0,
          interest_period: interestPeriod,
          due_date: dueDate || null,
          connected_wallet_id: connectedWalletId || null
        })
      });
      const json = await res.json();
      if (json.success) {
        setIsAddOpen(false);
        onToast(json.message);
        fetchRecords();
        if (onUpdate) onUpdate();
        setPersonName('');
        setIndexAmount('');
        setDescription('');
        setInterestRate('');
        setDueDate('');
      } else {
        setError(json.error || 'İşlem başarısız.');
      }
    } catch {
      setError('Sunucu hatası.');
    } finally {
      setSaving(false);
    }
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecord || !payAmount || Number(payAmount) <= 0) {
      setError('Lütfen 0\'dan büyük geçerli bir ödeme tutarı girin.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/budget/personal-debts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: selectedRecord.id, payment_amount: Number(payAmount) })
      });
      const json = await res.json();
      if (json.success) {
        setIsPayOpen(false);
        onToast(json.message);
        fetchRecords();
        if (onUpdate) onUpdate();
        setPayAmount('');
      } else {
        setError(json.error);
      }
    } catch {
      setError('Sunucu hatası.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/budget/personal-debts?id=${id}`, { method: 'DELETE' });
      const json = await res.json();
      setConfirmDeleteId(null);
      if (res.ok && json.success) {
        onToast(json.message);
        fetchRecords();
        if (onUpdate) onUpdate();
      } else {
        onToast('❌ ' + (json.error || 'Silme işlemi başarısız.'));
      }
    } catch {
      onToast('❌ Silme işlemi sırasında bağlantı hatası oluştu.');
    } finally {
      setDeletingId(null);
    }
  };

  const bankAccounts = accounts.filter(
    a => (a.type === 'bank' || a.type === 'cash' || a.type === 'kmh') && (!a.currency || a.currency === 'TRY')
  );
  const activeDebts = records.filter(r => r.type === 'debt' && r.status !== 'closed');
  const activeReceivables = records.filter(r => r.type === 'receivable' && r.status !== 'closed');
  const closed = records.filter(r => r.status === 'closed');

  const RecordRow = ({ r }: { r: PersonalDebtRecord }) => (
    <div style={{
      background: 'var(--surface-subtle)', border: `1px solid ${r.is_overdue ? 'color-mix(in oklab, var(--rose) 35%, transparent)' : 'var(--border)'}`,
      borderRadius: 'var(--radius-md)', padding: '12px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start'
    }}>
      <div style={{ flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '13px', fontWeight: 800 }}>{r.type === 'debt' ? '🔴' : '🟢'} {r.person_name}</span>
          {r.is_overdue && <span style={{ fontSize: '9px', background: 'var(--rose-bg)', color: 'var(--rose)', padding: '1px 6px', borderRadius: '4px', fontWeight: 800 }}>⚠️ Vadesi Geçti!</span>}
          {r.status === 'partial' && <span style={{ fontSize: '9px', background: 'var(--amber-bg)', color: 'var(--amber)', padding: '1px 6px', borderRadius: '4px', fontWeight: 800 }}>Kısmi Ödeme</span>}
        </div>

        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
          {indexLabel(r.index_type, r.index_amount)}
          {r.interest_rate ? ` • Faiz: %${r.interest_rate} ${r.interest_period === 'monthly' ? 'aylık' : 'yıllık'}` : ''}
          {r.due_date ? ` • Vade: ${r.due_date}` : ''}
          {r.days_left !== null && !r.is_overdue ? ` (${r.days_left} gün kaldı)` : ''}
          {r.description ? ` • ${r.description}` : ''}
        </div>

        {r.interest_rate ? (
          <div style={{ fontSize: '10px', marginTop: '3px', color: 'var(--text-muted)' }}>
            Bugünkü Değer: {formatTRY(r.current_tl_value)} → Vade Sonu Değeri: <strong>{formatTRY(r.maturity_tl_value)}</strong>
          </div>
        ) : null}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0, marginLeft: '12px' }}>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>Kalan</div>
          <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 900, color: r.type === 'debt' ? 'var(--rose)' : 'var(--emerald)' }}>
            {r.type === 'debt' ? '-' : '+'}{formatTRY(r.remaining_tl)}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '4px' }}>
          <button
            onClick={() => { setSelectedRecord(r); setPayAmount(''); setError(null); setIsPayOpen(true); }}
            style={{ background: 'var(--indigo-bg)', color: 'var(--indigo)', border: '1px solid color-mix(in oklab, var(--indigo) 30%, transparent)', borderRadius: '6px', padding: '4px 8px', fontSize: '10px', fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' }}
          >
            {r.type === 'debt' ? '💸 Öde' : '💰 Tahsil'}
          </button>
          {confirmDeleteId === r.id ? (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <button
                type="button"
                disabled={deletingId === r.id}
                onClick={() => handleDelete(r.id)}
                style={{ background: 'var(--rose-bg)', color: 'var(--rose)', border: '1px solid color-mix(in oklab, var(--rose) 35%, transparent)', borderRadius: '6px', padding: '4px 7px', fontSize: '10px', fontWeight: 800, cursor: deletingId === r.id ? 'not-allowed' : 'pointer' }}
              >
                {deletingId === r.id ? '...' : 'Sil'}
              </button>
              <button
                type="button"
                disabled={deletingId === r.id}
                onClick={() => setConfirmDeleteId(null)}
                style={{ background: 'var(--surface)', color: 'var(--text-muted)', border: '1px solid var(--border)', borderRadius: '6px', padding: '4px 7px', fontSize: '10px', fontWeight: 700, cursor: 'pointer' }}
              >
                İptal
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDeleteId(r.id)} aria-label={`${r.person_name} kaydını sil`} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '13px', opacity: 0.5 }}>🗑️</button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="card" style={{ marginTop: '20px' }}>
      {/* Başlık */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
        <div>
          <div style={{ fontSize: '16px', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span>🤝</span> Kişisel Borç & Alacak Takibi
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
            Altın, döviz ve faiz endeksli kişisel borç/alacak yönetimi
          </div>
        </div>
        <button
          onClick={() => { setIsAddOpen(true); setError(null); setTxType('debt'); setPersonName(''); setIndexAmount(''); setDescription(''); setInterestRate(''); setDueDate(''); }}
          style={{ background: 'var(--emerald-bg)', color: 'var(--emerald)', border: '1px solid color-mix(in oklab, var(--emerald) 30%, transparent)', borderRadius: 'var(--radius-full)', padding: '6px 14px', fontSize: '11px', fontWeight: 800, cursor: 'pointer' }}
        >
          ＋ Yeni Kayıt
        </button>
      </div>

      {/* Özet Satırı */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '16px' }}>
        <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '10px 12px' }}>
          <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>🔴 Borçlarım</div>
          <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 900, color: 'var(--rose)', marginTop: '3px' }}>{formatTRY(summary.totalDebt)}</div>
        </div>
        <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '10px 12px' }}>
          <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>🟢 Alacaklarım</div>
          <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 900, color: 'var(--emerald)', marginTop: '3px' }}>{formatTRY(summary.totalReceivable)}</div>
        </div>
        <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '10px 12px' }}>
          <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>📊 Net Pozisyon</div>
          <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 900, color: summary.netPosition >= 0 ? 'var(--emerald)' : 'var(--rose)', marginTop: '3px' }}>{summary.netPosition >= 0 ? '+' : ''}{formatTRY(summary.netPosition)}</div>
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-muted)', fontSize: '13px' }}>Yükleniyor...</div>
      ) : fetchError ? (
        <div
          role="alert"
          style={{
            padding: '14px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--rose-bg)',
            border: '1px solid var(--rose)',
            color: 'var(--rose)',
            fontSize: '12px',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            flexWrap: 'wrap'
          }}
        >
          <span>⚠️ {fetchError}</span>
          <button
            type="button"
            onClick={fetchRecords}
            className="btn-subtle"
            style={{ padding: '6px 12px', fontSize: '11px', fontWeight: 800 }}
          >
            🔄 Tekrar Dene
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Borçlar */}
          {activeDebts.length > 0 && (
            <div>
              <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--rose)', marginBottom: '8px' }}>🔴 Kişilere Borçlarım</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {activeDebts.map(r => <RecordRow key={r.id} r={r} />)}
              </div>
            </div>
          )}

          {/* Alacaklar */}
          {activeReceivables.length > 0 && (
            <div>
              <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--emerald)', marginBottom: '8px' }}>🟢 Kişilerden Alacaklarım</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {activeReceivables.map(r => <RecordRow key={r.id} r={r} />)}
              </div>
            </div>
          )}

          {activeDebts.length === 0 && activeReceivables.length === 0 && (
            <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--text-muted)', background: 'var(--surface-subtle)', borderRadius: 'var(--radius-md)' }}>
              <div style={{ fontSize: '24px', marginBottom: '8px' }}>🤝</div>
              <div style={{ fontSize: '13px', fontWeight: 700 }}>Henüz kişisel borç veya alacak kaydı yok.</div>
            </div>
          )}

          {/* Kapatılmış Kayıtlar */}
          {closed.length > 0 && (
            <details>
              <summary style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', cursor: 'pointer', paddingBottom: '6px' }}>
                ✅ Kapatılmış Kayıtlar ({closed.length} adet)
              </summary>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px', opacity: 0.6 }}>
                {closed.map(r => <RecordRow key={r.id} r={r} />)}
              </div>
            </details>
          )}
        </div>
      )}

      {/* Yeni Kayıt Modalı */}
      {isAddOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-xl)', padding: '24px', maxWidth: '500px', width: '100%', maxHeight: '90vh', overflowY: 'auto', boxShadow: 'var(--shadow-xl)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>🤝 Borç / Alacak Kaydı Ekle</h2>
              <button onClick={() => setIsAddOpen(false)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)' }}>✕</button>
            </div>

            {error && <div style={{ background: 'var(--rose-bg)', border: '1px solid color-mix(in oklab, var(--rose) 35%, transparent)', color: 'var(--rose)', padding: '10px 12px', borderRadius: '8px', fontSize: '12px', fontWeight: 700, marginBottom: '12px' }}>{error}</div>}

            {/* Tür Seçici */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', background: 'var(--surface-subtle)', padding: '4px', borderRadius: 'var(--radius-md)' }}>
              {(['debt', 'receivable'] as const).map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTxType(t)}
                  style={{
                    flex: 1,
                    padding: '8px',
                    fontSize: '12px',
                    fontWeight: 800,
                    borderRadius: '6px',
                    border: txType === t ? `1px solid color-mix(in oklab, ${t === 'debt' ? 'var(--rose)' : 'var(--emerald)'} 35%, transparent)` : '1px solid transparent',
                    background: txType === t ? (t === 'debt' ? 'var(--rose-bg)' : 'var(--emerald-bg)') : 'transparent',
                    color: txType === t ? (t === 'debt' ? 'var(--rose)' : 'var(--emerald)') : 'var(--text-muted)',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                >
                  {t === 'debt' ? '🔴 Borç Aldım' : '🟢 Borç Verdim'}
                </button>
              ))}
            </div>

            <form autoComplete="off" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{txType === 'debt' ? 'Borç Aldığım Kişi *' : 'Borç Verdiğim Kişi *'}</label>
                <input type="text" required placeholder="Ad Soyad" value={personName} onChange={e => setPersonName(e.target.value)} style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px' }} />
              </div>

              <div>
                <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Açıklama / Neden (İsteğe Bağlı)</label>
                <input type="text" placeholder="Açıklama" value={description} onChange={e => setDescription(e.target.value)} style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px' }} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Endeks / Para Birimi *</label>
                  <select value={indexType} onChange={e => setIndexType(e.target.value as 'TRY' | 'GOLD' | 'USD' | 'EUR')} style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)' }}>
                    <option value="TRY">₺ Türk Lirası</option>
                    <option value="GOLD">🥇 Gram Altın</option>
                    <option value="USD">💵 Dolar (USD)</option>
                    <option value="EUR">💶 Euro (EUR)</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    {indexType === 'GOLD' ? 'Gram Miktarı *' : indexType === 'TRY' ? 'Tutar (₺) *' : `Miktar (${indexType}) *`}
                  </label>
                  <input type="number" required min="0.01" step="0.01" placeholder={indexType === 'GOLD' ? 'Örn: 10' : 'Örn: 15000'} value={indexAmount} onChange={e => setIndexAmount(e.target.value === '' ? '' : Number(e.target.value))} style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px' }} />
                </div>
              </div>

              {/* Canlı TL Karşılığı Önizleme */}
              {indexAmount && indexType !== 'TRY' && (
                <div style={{ background: 'var(--indigo-bg)', border: '1px solid color-mix(in oklab, var(--indigo) 30%, transparent)', borderRadius: '8px', padding: '8px 12px', fontSize: '12px', fontWeight: 700, color: 'var(--indigo)' }}>
                  💡 Bugünkü TL Karşılığı:{' '}
                  {indexType === 'GOLD' && `${Number(indexAmount)} gr × ${GOLD_RATE.toLocaleString('tr-TR')} ₺/gr = ${(Number(indexAmount) * GOLD_RATE).toLocaleString('tr-TR')} ₺`}
                  {indexType === 'USD' && `$${Number(indexAmount)} × ${USD_RATE} ₺ = ${(Number(indexAmount) * USD_RATE).toLocaleString('tr-TR')} ₺`}
                  {indexType === 'EUR' && `€${Number(indexAmount)} × ${EUR_RATE} ₺ = ${(Number(indexAmount) * EUR_RATE).toLocaleString('tr-TR')} ₺`}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Faiz Oranı (%)</label>
                  <input type="number" step="0.01" placeholder="0.0" value={interestRate} onChange={e => setInterestRate(e.target.value === '' ? '' : Number(e.target.value))} style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px' }} />
                </div>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Faiz Dönemi</label>
                  <select value={interestPeriod} onChange={e => setInterestPeriod(e.target.value as 'yearly' | 'monthly')} style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)' }}>
                    <option value="yearly">Yıllık</option>
                    <option value="monthly">Aylık</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>📅 Vade / Ödeme Tarihi</label>
                  <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px' }} />
                </div>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Bağlı Hesap</label>
                  <select value={connectedWalletId} onChange={e => setConnectedWalletId(e.target.value)} style={{ width: '100%', padding: '10px 12px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)' }}>
                    <option value="">— Bağlanmasın —</option>
                    {bankAccounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                <button type="button" onClick={() => setIsAddOpen(false)} className="btn-subtle" style={{ flex: 1, padding: '12px', fontWeight: 700 }}>İptal</button>
                <button type="submit" disabled={saving} style={{ flex: 2, padding: '12px', fontWeight: 800, background: 'var(--primary)', color: 'var(--primary-contrast)', border: 'none', borderRadius: 'var(--radius-md)', cursor: 'pointer', fontSize: '13px', boxShadow: 'none' }}>
                  {saving ? 'Kaydediliyor...' : txType === 'debt' ? '🔴 Borcu Kaydet' : '🟢 Alacağı Kaydet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Ödeme / Tahsilat Modalı */}
      {isPayOpen && selectedRecord && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-xl)', padding: '24px', maxWidth: '400px', width: '100%', boxShadow: 'var(--shadow-xl)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                {selectedRecord.type === 'debt' ? '💸 Borç Öde' : '💰 Alacak Tahsil Et'}
              </h2>
              <button onClick={() => setIsPayOpen(false)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ background: 'var(--surface-subtle)', padding: '12px', borderRadius: 'var(--radius-md)', marginBottom: '16px', fontSize: '12px' }}>
              <div style={{ fontWeight: 800 }}>{selectedRecord.person_name}</div>
              <div style={{ color: 'var(--text-muted)', marginTop: '4px' }}>
                Kalan borç: <strong>{formatTRY(selectedRecord.remaining_tl)}</strong>
                {selectedRecord.maturity_tl_value !== selectedRecord.current_tl_value && ` (Vade Sonu: ${formatTRY(selectedRecord.maturity_tl_value)})`}
              </div>
            </div>

            {error && <div style={{ background: 'var(--rose-bg)', border: '1px solid color-mix(in oklab, var(--rose) 35%, transparent)', color: 'var(--rose)', padding: '10px', borderRadius: '8px', fontSize: '12px', fontWeight: 700, marginBottom: '12px' }}>{error}</div>}

            <form autoComplete="off" onSubmit={handlePay} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Ödenen / Tahsil Edilen Tutar (₺) *</label>
                <input type="number" step="0.01" min="0.01" required placeholder="0.00" value={payAmount} onChange={e => setPayAmount(e.target.value === '' ? '' : Number(e.target.value))} style={{ width: '100%', padding: '12px', fontSize: '18px', fontWeight: 800, border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px' }} />
              </div>

              <div style={{ display: 'flex', gap: '6px' }}>
                <button type="button" onClick={() => setPayAmount(selectedRecord.remaining_tl)} style={{ flex: 1, padding: '6px', fontSize: '10px', fontWeight: 800, background: 'var(--emerald-bg)', border: '1px solid color-mix(in oklab, var(--emerald) 35%, transparent)', borderRadius: '6px', cursor: 'pointer', color: 'var(--emerald)' }}>
                  ✅ Tamamını Öde
                </button>
                <button type="button" onClick={() => setPayAmount(Math.round(selectedRecord.remaining_tl / 2))} style={{ flex: 1, padding: '6px', fontSize: '10px', fontWeight: 800, background: 'var(--indigo-bg)', border: '1px solid color-mix(in oklab, var(--indigo) 30%, transparent)', borderRadius: '6px', cursor: 'pointer', color: 'var(--indigo)' }}>
                  ½ Yarısını Öde
                </button>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" onClick={() => setIsPayOpen(false)} className="btn-subtle" style={{ flex: 1, padding: '10px', fontWeight: 700 }}>İptal</button>
                <button type="submit" disabled={saving} className="btn-primary" style={{ flex: 2, padding: '10px', fontWeight: 800, fontSize: '13px' }}>
                  {saving ? 'İşleniyor...' : selectedRecord.type === 'debt' ? '💸 Ödemeyi Kaydet' : '💰 Tahsilatı Kaydet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
