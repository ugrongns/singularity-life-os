'use client';
import { useState, useEffect } from 'react';

interface Account {
  id: string;
  name: string;
  type: string;
  balance: number;
  currency?: string;
}

interface Category {
  id: string;
  name: string;
}

interface RecurringBill {
  id: string;
  name: string;
  type: 'utility' | 'subscription' | 'tax' | 'other';
  billing_day: number | null;
  due_day: number;
  period: 'monthly' | 'yearly' | 'quarterly';
  due_month: number | null;
  amount: number;
  amount_type: 'fixed' | 'variable';
  is_auto_pay: number;
  auto_pay_wallet_id: string | null;
  category_id: string | null;
  last_paid_month: string | null;
  last_paid_date: string | null;
  status: string;
  notes: string | null;
  is_paid_this_month: boolean;
  is_due_this_month: boolean;
  is_billing_open: boolean;
  days_left: number;
  is_overdue: boolean;
  overdue_days?: number;
  next_due_date?: string;
  next_billing_date?: string | null;
  formatted_next_due?: string;
  formatted_next_billing?: string | null;
  wallet_name: string | null;
  category_name: string | null;
  category_icon?: string;
  category_color?: string;
}

interface RecurringBillsCardProps {
  accounts: Account[];
  categories?: Category[];
  onToast?: (msg: string) => void;
  onUpdate?: () => void;
}

export default function RecurringBillsCard({ accounts, categories = [], onToast, onUpdate }: RecurringBillsCardProps) {
  const [bills, setBills] = useState<RecurringBill[]>([]);
  const [summary, setSummary] = useState({
    totalMonthly: 0,
    fixedTotal: 0,
    variableTotal: 0,
    paidThisMonth: 0,
    pendingThisMonth: 0,
    totalCount: 0,
    paidCount: 0,
    pendingCount: 0
  });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [cardErrorMsg, setCardErrorMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'pending' | 'utility' | 'subscription'>('all');

  // Modal States
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<RecurringBill | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<'utility' | 'subscription' | 'tax' | 'other'>('utility');
  const [billingDay, setBillingDay] = useState<number | ''>('');
  const [dueDay, setDueDay] = useState<number | ''>('');
  const [period, setPeriod] = useState<'monthly' | 'yearly' | 'quarterly'>('monthly');
  const [dueMonth, setDueMonth] = useState<number | ''>('');
  const [amount, setAmount] = useState<number | ''>('');
  const [amountType, setAmountType] = useState<'fixed' | 'variable'>('fixed');
  const [isAutoPay, setIsAutoPay] = useState(false);
  const [autoPayWalletId, setAutoPayWalletId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [notes, setNotes] = useState('');
  const [isPaidCurrentPeriod, setIsPaidCurrentPeriod] = useState(false);

  // Ödeme Onay Modalı
  const [payModalBill, setPayModalBill] = useState<RecurringBill | null>(null);
  const [payWalletId, setPayWalletId] = useState('');
  const [createTx, setCreateTx] = useState(true);
  const [customPayAmount, setCustomPayAmount] = useState<number | ''>('');
  const [savingPay, setSavingPay] = useState(false);
  const [payErrorMsg, setPayErrorMsg] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const payableAccounts = accounts.filter(
    a => a.type !== 'loan' && a.type !== 'time_deposit' && (!a.currency || a.currency === 'TRY')
  );

  const currentPeriodLabel = new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric' }).format(new Date());

  const formatTRY = (val: number) =>
    new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(val);

  const fetchBills = async () => {
    try {
      setLoading(true);
      setFetchError(null);
      const res = await fetch('/api/budget/recurring-bills');
      const j = await res.json();
      if (!res.ok || !j.success) {
        setFetchError(j.error || 'Faturalar ve abonelikler yüklenemedi.');
      } else if (j.data) {
        setBills(j.data.bills || []);
        setSummary(j.data.summary || {
          totalMonthly: 0, fixedTotal: 0, variableTotal: 0,
          paidThisMonth: 0, pendingThisMonth: 0,
          totalCount: 0, paidCount: 0, pendingCount: 0
        });
      }
    } catch (err) {
      console.error('Fetch recurring bills error:', err);
      setFetchError('Fatura takvimi servisine bağlanılamadı.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBills();
  }, []);

  const openAddModal = () => {
    setEditingBill(null);
    setName('');
    setType('utility');
    setBillingDay('');
    setDueDay('');
    setPeriod('monthly');
    setDueMonth('');
    setAmount('');
    setAmountType('fixed');
    setIsAutoPay(false);
    setAutoPayWalletId(payableAccounts[0]?.id || '');
    setCategoryId(categories[0]?.id || '');
    setNotes('');
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const openEditModal = (b: RecurringBill) => {
    setEditingBill(b);
    setName(b.name);
    setType(b.type);
    setBillingDay(b.billing_day || '');
    setDueDay(b.due_day);
    setPeriod(b.period);
    setDueMonth(b.due_month || '');
    setAmount(b.amount || '');
    setAmountType(b.amount_type || 'fixed');
    setIsAutoPay(Boolean(b.is_auto_pay));
    setAutoPayWalletId(b.auto_pay_wallet_id || payableAccounts[0]?.id || '');
    setCategoryId(b.category_id || '');
    setNotes(b.notes || '');
    setIsPaidCurrentPeriod(Boolean(b.is_paid_this_month));
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !dueDay) {
      setErrorMsg('Lütfen fatura adını ve son ödeme gününü girin.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    const payload = {
      id: editingBill ? editingBill.id : undefined,
      name: name.trim(),
      type,
      billing_day: billingDay ? Number(billingDay) : null,
      due_day: Number(dueDay),
      period,
      due_month: dueMonth ? Number(dueMonth) : null,
      amount: Number(amount) || 0,
      amount_type: amountType,
      is_auto_pay: isAutoPay ? 1 : 0,
      auto_pay_wallet_id: isAutoPay && autoPayWalletId ? autoPayWalletId : null,
      category_id: categoryId || null,
      notes: notes.trim() || null,
      is_paid_current_period: isPaidCurrentPeriod
    };

    try {
      const url = '/api/budget/recurring-bills';
      const method = editingBill ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const j = await res.json();
      if (j.success) {
        setIsModalOpen(false);
        fetchBills();
        if (onToast) onToast(j.message || '✅ Fatura kaydedildi!');
        if (onUpdate) onUpdate();
      } else {
        setErrorMsg(j.error || 'Kaydetme başarısız.');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error && err.message ? err.message : 'Bağlantı hatası.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string, billName: string) => {
    if (deletingId) return;
    setDeletingId(id);
    setCardErrorMsg(null);
    try {
      const res = await fetch(`/api/budget/recurring-bills?id=${id}`, { method: 'DELETE' });
      const j = await res.json().catch(() => ({ success: false }));
      setConfirmDeleteId(null);
      if (res.ok && j.success) {
        fetchBills();
        if (onToast) onToast(`🗑️ ${billName} silindi.`);
        if (onUpdate) onUpdate();
      } else {
        const errText = j.error || 'Fatura silinemedi.';
        if (onToast) onToast(`❌ ${errText}`);
        else setCardErrorMsg(errText);
      }
    } catch {
      setCardErrorMsg('Silme işlemi başarısız.');
    } finally {
      setDeletingId(null);
    }
  };

  const openPayModal = (b: RecurringBill) => {
    setPayModalBill(b);
    const preferredWallet = b.auto_pay_wallet_id && payableAccounts.some(a => a.id === b.auto_pay_wallet_id)
      ? b.auto_pay_wallet_id
      : (payableAccounts[0]?.id || '');
    setPayWalletId(preferredWallet);
    setCustomPayAmount(b.amount);
    setCreateTx(true);
    setPayErrorMsg(null);
  };

  const handleConfirmPay = async () => {
    if (!payModalBill || savingPay) return;
    setSavingPay(true);
    setPayErrorMsg(null);
    try {
      const res = await fetch('/api/budget/recurring-bills', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: payModalBill.id,
          action: 'mark_paid',
          create_transaction: createTx,
          wallet_id: payWalletId,
          amount: Number(customPayAmount) || payModalBill.amount
        })
      });
      const j = await res.json().catch(() => ({ success: false }));
      if (res.ok && j.success) {
        setPayModalBill(null);
        fetchBills();
        if (onToast) onToast(j.message);
        if (onUpdate) onUpdate();
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
      } else {
        const errText = j.error || 'Ödeme kaydedilemedi.';
        setPayErrorMsg(errText);
        if (onToast) onToast(`❌ ${errText}`);
      }
    } catch {
      setPayErrorMsg('Ödeme kaydedilirken bağlantı hatası oluştu.');
    } finally {
      setSavingPay(false);
    }
  };

  const handleUnmarkPaid = async (b: RecurringBill) => {
    setCardErrorMsg(null);
    try {
      const res = await fetch('/api/budget/recurring-bills', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: b.id, action: 'unmark_paid' })
      });
      const j = await res.json().catch(() => ({ success: false }));
      if (res.ok && j.success) {
        fetchBills();
        if (onToast) onToast(j.message);
        if (onUpdate) onUpdate();
      } else {
        const errText = j.error || 'Ödeme durumu güncellenemedi.';
        if (onToast) onToast(`❌ ${errText}`);
        else setCardErrorMsg(errText);
      }
    } catch {
      setCardErrorMsg('İşlem başarısız.');
    }
  };

  const filteredBills = bills.filter(b => {
    if (filter === 'pending') return Boolean(b.is_due_this_month && !b.is_paid_this_month);
    if (filter === 'utility') return b.type === 'utility';
    if (filter === 'subscription') return b.type === 'subscription';
    return true;
  }).sort((a, b) => {
    // Timeline Disiplini Sıralaması:
    // 1. Gecikmedekiler (en acil en üstte)
    if (a.is_overdue && !b.is_overdue) return -1;
    if (!a.is_overdue && b.is_overdue) return 1;
    if (a.is_overdue && b.is_overdue) return (b.overdue_days || 0) - (a.overdue_days || 0);

    // 2. Bu ay henüz ödenmemiş olanlar (kalan güne göre artan)
    if (!a.is_paid_this_month && b.is_paid_this_month) return -1;
    if (a.is_paid_this_month && !b.is_paid_this_month) return 1;

    // 3. Kalan gün sayısına göre
    return (a.days_left ?? 99) - (b.days_left ?? 99);
  });

  const getBillIcon = (b: RecurringBill) => {
    if (b.type === 'subscription') return '📱';
    if (b.type === 'tax') return '🏛️';
    if (b.name.toLowerCase().includes('elektrik')) return '⚡';
    if (b.name.toLowerCase().includes('su') || b.name.toLowerCase().includes('iski')) return '💧';
    if (b.name.toLowerCase().includes('gaz') || b.name.toLowerCase().includes('igdas')) return '🔥';
    if (b.name.toLowerCase().includes('internet') || b.name.toLowerCase().includes('turk')) return '🌐';
    if (b.name.toLowerCase().includes('aidat') || b.name.toLowerCase().includes('kira')) return '🏠';
    return '🧾';
  };

  return (
    <div className="card" style={{ marginBottom: '24px' }}>
      {/* Başlık ve Eylem Butonu */}
      <div className="card-title-row">
        <div className="card-title">
          <span>🧾</span>
          <span>Periyodik Fatura & Abonelik Takvimi</span>
        </div>
        <button
          onClick={openAddModal}
          className="btn-primary"
          style={{ padding: '6px 14px', fontSize: '12px' }}
        >
          + Fatura / Abonelik Ekle
        </button>
      </div>

      {/* Özet Kartları */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '10px', marginTop: '12px', marginBottom: '16px' }}>
        <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '12px' }}>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>AYLIK TOPLAM YÜK</div>
          <div style={{ fontSize: '16px', fontWeight: 900, color: 'var(--text-main)', marginTop: '2px' }}>
            {formatTRY(summary.totalMonthly)}
          </div>
          <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
            {summary.totalCount} Adet ({formatTRY(summary.fixedTotal)} Sabit + ≈{formatTRY(summary.variableTotal)} Tahmini)
          </div>
        </div>

        <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '12px' }}>
          <div style={{ fontSize: '11px', color: 'var(--emerald)', fontWeight: 700 }}>BU AY ÖDENEN</div>
          <div style={{ fontSize: '16px', fontWeight: 900, color: 'var(--emerald)', marginTop: '2px' }}>
            {formatTRY(summary.paidThisMonth)}
          </div>
          <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>{summary.paidCount} Ödeme Tamamlandı</div>
        </div>

        <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '12px' }}>
          <div style={{ fontSize: '11px', color: summary.pendingThisMonth > 0 ? 'var(--rose)' : 'var(--text-muted)', fontWeight: 700 }}>KALAN / BEKLEYEN</div>
          <div style={{ fontSize: '16px', fontWeight: 900, color: summary.pendingThisMonth > 0 ? 'var(--rose)' : 'var(--text-main)', marginTop: '2px' }}>
            {formatTRY(summary.pendingThisMonth)}
          </div>
          <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>{summary.pendingCount} Bekleyen Ödeme</div>
        </div>
      </div>

      {/* Filtreleme Butonları */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '14px', paddingBottom: '2px' }}>
        <button
          onClick={() => setFilter('all')}
          style={{
            padding: '5px 12px', fontSize: '11px', fontWeight: 700, borderRadius: 'var(--radius-full)',
            border: `1px solid ${filter === 'all' ? 'var(--primary)' : 'var(--border)'}`,
            background: filter === 'all' ? 'var(--primary)' : 'var(--surface-subtle)',
            color: filter === 'all' ? 'var(--primary-contrast)' : 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0
          }}
        >
          Tümü ({bills.length})
        </button>
        <button
          onClick={() => setFilter('pending')}
          style={{
            padding: '5px 12px', fontSize: '11px', fontWeight: 700, borderRadius: 'var(--radius-full)',
            border: `1px solid ${filter === 'pending' ? 'color-mix(in oklab, var(--rose) 35%, transparent)' : 'var(--border)'}`,
            background: filter === 'pending' ? 'var(--rose-bg)' : 'var(--surface-subtle)',
            color: filter === 'pending' ? 'var(--rose)' : 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0
          }}
        >
          Ödenecekler ({summary.pendingCount})
        </button>
        <button
          onClick={() => setFilter('utility')}
          style={{
            padding: '5px 12px', fontSize: '11px', fontWeight: 700, borderRadius: 'var(--radius-full)',
            border: `1px solid ${filter === 'utility' ? 'color-mix(in oklab, var(--blue) 35%, transparent)' : 'var(--border)'}`,
            background: filter === 'utility' ? 'var(--blue-bg)' : 'var(--surface-subtle)',
            color: filter === 'utility' ? 'var(--blue)' : 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0
          }}
        >
          Faturalar
        </button>
        <button
          onClick={() => setFilter('subscription')}
          style={{
            padding: '5px 12px', fontSize: '11px', fontWeight: 700, borderRadius: 'var(--radius-full)',
            border: `1px solid ${filter === 'subscription' ? 'color-mix(in oklab, var(--indigo) 35%, transparent)' : 'var(--border)'}`,
            background: filter === 'subscription' ? 'var(--indigo-bg)' : 'var(--surface-subtle)',
            color: filter === 'subscription' ? 'var(--indigo)' : 'var(--text-muted)', cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0
          }}
        >
          Abonelikler
        </button>
      </div>

      {cardErrorMsg && (
        <div
          role="alert"
          style={{
            marginBottom: '12px',
            padding: '10px 12px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--rose-bg)',
            border: '1px solid var(--rose)',
            color: 'var(--rose)',
            fontSize: '12px',
            fontWeight: 700,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}
        >
          <span>⚠️ {cardErrorMsg}</span>
          <button type="button" onClick={() => setCardErrorMsg(null)} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 800 }}>✕</button>
        </div>
      )}

      {/* Liste */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)', fontSize: '12px' }}>
          Faturalar yükleniyor...
        </div>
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
            onClick={fetchBills}
            className="btn-subtle"
            style={{ padding: '6px 12px', fontSize: '11px', fontWeight: 800 }}
          >
            🔄 Tekrar Dene
          </button>
        </div>
      ) : filteredBills.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '28px 16px', background: 'var(--surface-subtle)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
          <div style={{ fontSize: '28px', marginBottom: '8px' }}>🧾</div>
          <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>Henüz kayıtlı fatura veya abonelik yok</div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
            Elektrik, su, doğalgaz, internet faturalarınızı veya dijital aboneliklerinizi ekleyin.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {filteredBills.map(bill => {
            const icon = getBillIcon(bill);
            const isVariable = bill.amount_type === 'variable';

            return (
              <div
                key={bill.id}
                style={{
                  background: bill.is_paid_this_month
                    ? 'var(--surface-subtle)'
                    : bill.is_overdue
                    ? 'var(--rose-bg)'
                    : (bill.days_left <= 3 ? 'var(--amber-bg)' : 'var(--surface)'),
                  border: `1px solid ${bill.is_paid_this_month ? 'var(--border)' : bill.is_overdue ? 'color-mix(in oklab, var(--rose) 30%, transparent)' : (bill.days_left <= 3 ? 'color-mix(in oklab, var(--amber) 30%, transparent)' : 'var(--border)')}`,
                  borderLeft: `4px solid ${bill.is_paid_this_month ? 'var(--emerald)' : bill.is_overdue ? 'var(--rose)' : (bill.days_left <= 3 ? 'var(--amber)' : 'var(--blue)')}`,
                  borderRadius: 'var(--radius-lg)',
                  padding: '12px 14px',
                  opacity: bill.is_paid_this_month ? 0.75 : 1,
                  transition: 'all 0.15s ease',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}
              >
                {/* Timeline Satırı: İkon + Başlık & Kalan Gün Rozetleri + Tutar & Hızlı Öde */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                  {/* Sol: İkon + İsim + Geri Sayım Rozetleri */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                    <div style={{
                      width: '38px', height: '38px', borderRadius: '10px',
                      background: bill.is_paid_this_month ? 'var(--emerald-bg)' : bill.is_overdue ? 'var(--rose-bg)' : (bill.days_left <= 3 ? 'var(--amber-bg)' : 'var(--surface-subtle)'),
                      display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px',
                      flexShrink: 0
                    }}>
                      {icon}
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '14px', fontWeight: 800, color: 'var(--text-main)' }}>
                          {bill.name}
                        </span>

                        {/* Zaman Çizelgesi Geri Sayım Rozeti */}
                        {bill.is_paid_this_month ? (
                          <span style={{ fontSize: '10px', background: 'var(--emerald-bg)', color: 'var(--emerald)', padding: '2px 8px', borderRadius: 'var(--radius-full)', fontWeight: 800, whiteSpace: 'nowrap' }}>
                            ✓ Ödendi
                          </span>
                        ) : bill.is_overdue ? (
                          <span style={{ fontSize: '10px', background: 'var(--rose-bg)', color: 'var(--rose)', border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)', padding: '2px 8px', borderRadius: 'var(--radius-full)', fontWeight: 800, whiteSpace: 'nowrap' }}>
                            🔴 {bill.overdue_days || Math.abs(bill.days_left)} Gün Gecikmede!
                          </span>
                        ) : bill.days_left === 0 ? (
                          <span style={{ fontSize: '10px', background: 'var(--rose-bg)', color: 'var(--rose)', border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)', padding: '2px 8px', borderRadius: 'var(--radius-full)', fontWeight: 800, whiteSpace: 'nowrap' }}>
                            🚨 Bugün Son Gün!
                          </span>
                        ) : bill.days_left <= 3 ? (
                          <span style={{ fontSize: '10px', background: 'var(--amber-bg)', color: 'var(--amber)', padding: '2px 8px', borderRadius: 'var(--radius-full)', fontWeight: 800, whiteSpace: 'nowrap' }}>
                            ⏳ {bill.days_left} Gün Kaldı
                          </span>
                        ) : (
                          <span style={{ fontSize: '10px', background: 'var(--blue-bg)', color: 'var(--blue)', padding: '2px 8px', borderRadius: 'var(--radius-full)', fontWeight: 700, whiteSpace: 'nowrap' }}>
                            📅 {bill.days_left} Gün Kaldı
                          </span>
                        )}

                        {/* Tür Rozeti */}
                        <span style={{
                          fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px',
                          background: bill.type === 'subscription' ? 'var(--indigo-bg)' : 'var(--blue-bg)',
                          color: bill.type === 'subscription' ? 'var(--indigo)' : 'var(--blue)',
                          whiteSpace: 'nowrap'
                        }}>
                          {bill.type === 'subscription' ? 'Abonelik' : bill.type === 'tax' ? 'Vergi' : 'Fatura'}
                        </span>

                        {Boolean(bill.is_auto_pay) && (
                          <span style={{ fontSize: '10px', background: 'var(--emerald-bg)', color: 'var(--emerald)', padding: '2px 6px', borderRadius: '4px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                            ⚡ Otomatik
                          </span>
                        )}
                      </div>

                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        Son Ödeme: Ayın {bill.due_day}. Günü {bill.formatted_next_due ? `(${bill.formatted_next_due})` : ''}
                      </div>
                    </div>
                  </div>

                  {/* Sağ: Tutar + Tek Tıkla Hızlı Öde Butonu */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, marginLeft: 'auto' }}>
                    <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 900, color: bill.is_paid_this_month ? 'var(--text-muted)' : 'var(--text-main)' }}>
                        {isVariable ? `≈ ${formatTRY(bill.amount)}` : formatTRY(bill.amount)}
                      </div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                        {isVariable ? 'Tahmini' : bill.period === 'yearly' ? 'Yıllık' : 'Aylık'}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                      {bill.is_paid_this_month ? (
                        <button
                          onClick={() => handleUnmarkPaid(bill)}
                          style={{
                            padding: '6px 10px', fontSize: '11px', fontWeight: 700,
                            background: 'var(--surface-subtle)', color: 'var(--text-muted)',
                            border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', cursor: 'pointer',
                            minHeight: '34px'
                          }}
                          title="Ödeme Durumunu Geri Al"
                        >
                          ↩ Geri Al
                        </button>
                      ) : (
                        <button
                          onClick={() => openPayModal(bill)}
                          style={{
                            padding: '6px 12px', fontSize: '11px', fontWeight: 800,
                            background: 'var(--primary)', color: 'var(--primary-contrast)',
                            border: 'none', borderRadius: 'var(--radius-md)', cursor: 'pointer',
                            whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '4px',
                            minHeight: '34px', boxShadow: 'none'
                          }}
                        >
                          <span>✓</span>
                          <span>Öde</span>
                        </button>
                      )}

                      <button
                        onClick={() => openEditModal(bill)}
                        style={{
                          padding: '6px 8px', fontSize: '12px',
                          background: 'var(--surface)', color: 'var(--text-main)',
                          border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', cursor: 'pointer',
                          minHeight: '34px'
                        }}
                        title="Faturayı Düzenle"
                      >
                        ✏️
                      </button>

                      {confirmDeleteId === bill.id ? (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <button
                            type="button"
                            disabled={deletingId === bill.id}
                            onClick={() => handleDelete(bill.id, bill.name)}
                            style={{ padding: '6px 8px', fontSize: '11px', fontWeight: 800, background: 'var(--rose-bg)', color: 'var(--rose)', border: '1px solid color-mix(in oklab, var(--rose) 35%, transparent)', borderRadius: 'var(--radius-md)', cursor: deletingId === bill.id ? 'not-allowed' : 'pointer', minHeight: '34px' }}
                          >
                            {deletingId === bill.id ? '...' : 'Sil'}
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === bill.id}
                            onClick={() => setConfirmDeleteId(null)}
                            style={{ padding: '6px 8px', fontSize: '11px', fontWeight: 700, background: 'var(--surface)', color: 'var(--text-muted)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', cursor: 'pointer', minHeight: '34px' }}
                          >
                            İptal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(bill.id)}
                          style={{
                            padding: '6px 8px', fontSize: '12px',
                            background: 'var(--surface)', color: 'var(--rose)',
                            border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', cursor: 'pointer',
                            minHeight: '34px'
                          }}
                          title="Faturayı Sil"
                        >
                          🗑️
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Alt Meta Satır: Tebliğ, Son Ödeme, Hesap — sadece buradan göster (rozetten değil) */}
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', gap: '12px', flexWrap: 'wrap', paddingLeft: '50px' }}>
                  {/* Tebliğ tarihini sadece rozette göstermiyorsak buraya yaz */}
                  {!bill.formatted_next_billing && bill.billing_day ? (
                    <span>✂️ Tebliğ: <strong>Her ayın {bill.billing_day}'i</strong></span>
                  ) : null}
                  <span>📅 Son Ödeme: <strong>{bill.formatted_next_due || `Her ayın ${bill.due_day}'i`}</strong></span>
                  {bill.wallet_name && (
                    <span>💳 <strong>{bill.wallet_name}</strong></span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ========================================== */}
      {/* ➕ YENİ / DÜZENLEME MODALI */}
      {/* ========================================== */}
      {isModalOpen && (
        <div className="modal-overlay" onClick={() => setIsModalOpen(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()} style={{ maxWidth: '480px', background: 'var(--surface)', color: 'var(--text-main)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-xl)' }}>
            <div className="modal-header">
              <div className="modal-title" style={{ color: 'var(--text-main)' }}>
                {editingBill ? '✏️ Fatura / Abonelik Düzenle' : '➕ Yeni Fatura & Abonelik Ekle'}
              </div>
              <button className="modal-close-btn" onClick={() => setIsModalOpen(false)}>✕</button>
            </div>

            {errorMsg && (
              <div style={{ background: 'var(--rose-bg)', border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)', color: 'var(--rose)', padding: '8px 12px', borderRadius: '8px', fontSize: '12px', marginBottom: '12px' }}>
                {errorMsg}
              </div>
            )}

            <form autoComplete="off" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>FATURA / HİZMET ADI *</label>
                <input
                  type="text"
                  required
                  placeholder="Fatura / abonelik adı"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
                />
              </div>

              {/* Sabit / Değişken Tutar Türü Seçimi */}
              <div>
                <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px', display: 'block' }}>
                  ÖDEME TUTARI TÜRÜ *
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setAmountType('fixed')}
                    style={{
                      padding: '10px',
                      borderRadius: 'var(--radius-md)',
                      border: `1.5px solid ${amountType === 'fixed' ? 'var(--blue)' : 'var(--border)'}`,
                      background: amountType === 'fixed' ? 'var(--blue-bg)' : 'var(--surface-subtle)',
                      color: amountType === 'fixed' ? 'var(--blue)' : 'var(--text-muted)',
                      cursor: 'pointer',
                      textAlign: 'left'
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: '13px' }}>🔒 Sabit Tutar</div>
                    <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>Abonelik, kira, aidat gibi net tutar</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAmountType('variable')}
                    style={{
                      padding: '10px',
                      borderRadius: 'var(--radius-md)',
                      border: `1.5px solid ${amountType === 'variable' ? 'var(--amber)' : 'var(--border)'}`,
                      background: amountType === 'variable' ? 'var(--amber-bg)' : 'var(--surface-subtle)',
                      color: amountType === 'variable' ? 'var(--amber)' : 'var(--text-muted)',
                      cursor: 'pointer',
                      textAlign: 'left'
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: '13px' }}>📊 Değişken Tutar</div>
                    <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>Elektrik, su, doğalgaz vb. tahmini tutar</div>
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>TÜR</label>
                  <select
                    value={type}
                    onChange={e => setType(e.target.value as 'utility' | 'subscription' | 'tax' | 'other')}
                    style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
                  >
                    <option value="utility">⚡ Fatura / Aidat</option>
                    <option value="subscription">📱 Dijital Abonelik</option>
                    <option value="tax">🏛️ Vergi / Harç</option>
                    <option value="other">🏷️ Diğer</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>DÖNGÜ PERİYODU</label>
                  <select
                    value={period}
                    onChange={e => setPeriod(e.target.value as 'monthly' | 'yearly' | 'quarterly')}
                    style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
                  >
                    <option value="monthly">Aylık</option>
                    <option value="yearly">Yıllık</option>
                    <option value="quarterly">3 Aylık</option>
                  </select>
                </div>
              </div>

              {/* Gün Girişleri (Tebliğ ve Son Ödeme) */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                    ✂️ HESAP KESİM / TEBLİĞ GÜNÜ
                  </label>
                  <input
                    type="number"
                    min={1} max={31}
                    placeholder="Gün"
                    value={billingDay}
                    onChange={e => setBillingDay(e.target.value === '' ? '' : Number(e.target.value))}
                    style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
                  />
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>Faturanın kesildiği gün</div>
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--rose)' }}>
                    📅 SON ÖDEME GÜNÜ *
                  </label>
                  <input
                    type="number"
                    required
                    min={1} max={31}
                    placeholder="Gün"
                    value={dueDay}
                    onChange={e => setDueDay(e.target.value === '' ? '' : Number(e.target.value))}
                    style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', borderColor: 'color-mix(in oklab, var(--rose) 35%, transparent)', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
                  />
                  <div style={{ fontSize: '10px', color: 'var(--rose)', marginTop: '2px' }}>Nihai son gün</div>
                </div>
              </div>

              {/* CARİ DÖNEM ÖDEME DURUMU (KULLANICI KONTROLÜ) */}
              <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '12px', marginTop: '4px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                    🗓️ BU DÖNEMİN ({currentPeriodLabel.toUpperCase()}) FATURASI ÖDENDİ Mİ?
                  </label>
                  {isPaidCurrentPeriod && (
                    <span style={{ fontSize: '10px', background: 'var(--emerald-bg)', color: 'var(--emerald)', padding: '1px 6px', borderRadius: '4px', fontWeight: 800 }}>
                      ✓ Bu Ay Ödendi
                    </span>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <button
                    type="button"
                    className={`choice-pill ${!isPaidCurrentPeriod ? 'selected' : ''}`}
                    onClick={() => setIsPaidCurrentPeriod(false)}
                    style={{
                      padding: '10px 8px', fontSize: '12px', fontWeight: 700,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px'
                    }}
                  >
                    <span>🔴</span>
                    <span>Hayır, Borçlu (Bekliyor)</span>
                  </button>
                  <button
                    type="button"
                    className={`choice-pill ${isPaidCurrentPeriod ? 'selected' : ''}`}
                    onClick={() => setIsPaidCurrentPeriod(true)}
                    style={{
                      padding: '10px 8px', fontSize: '12px', fontWeight: 700,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px'
                    }}
                  >
                    <span>🟢</span>
                    <span>Evet, Bu Ay Ödendi</span>
                  </button>
                </div>

                <div style={{ fontSize: '11px', color: isPaidCurrentPeriod ? 'var(--emerald)' : 'var(--text-muted)', marginTop: '8px', lineHeight: '1.4' }}>
                  {isPaidCurrentPeriod
                    ? '✓ Bu dönemin faturası ödenmiş sayılacak, bekleyen borçlara eklenmeyecek ve takvim bir sonraki aydan itibaren başlayacaktır.'
                    : '⏳ Fatura bu ay henüz ödenmemiş olarak işaretlenir; bekleyen faturalar ve yaklaşan ödemeler listesine dahil edilir.'}
                </div>
              </div>

              {/* Tutar */}
              <div>
                <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                  {amountType === 'variable' ? '📊 TAHMİNİ / YAKLAŞIK TUTAR (₺) *' : '🔒 SABİT TUTAR (₺) *'}
                </label>
                <input
                  type="number"
                  required
                  placeholder={amountType === 'variable' ? 'Örn: 450 (Tahmini ortalama fatura tutarı)' : 'Örn: 299 (Sabit çekilecek net tutar)'}
                  value={amount}
                  onChange={e => setAmount(e.target.value === '' ? '' : Number(e.target.value))}
                  style={{ width: '100%', padding: '10px 12px', fontSize: '14px', fontWeight: 800, border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
                />
                <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {amountType === 'variable'
                    ? 'Sayaca/kullanıma göre fatura kesilene kadar bütçe planında tahmini yük olarak hesaplanır.'
                    : 'Her dönem sabit olarak tahsil edilen kesin tutar olarak kaydedilir.'}
                </div>
              </div>

              {/* Otomatik Ödeme Talimatı */}
              <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '12px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                  <input
                    type="checkbox"
                    checked={isAutoPay}
                    onChange={e => setIsAutoPay(e.target.checked)}
                    style={{ width: '16px', height: '16px' }}
                  />
                  <span>⚡ Bu Fatura Otomatik Ödeme Talimatında</span>
                </label>

                {isAutoPay && (
                  <div style={{ marginTop: '10px' }}>
                    <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>OTOMATİK ÇEKİLECEĞİ HESAP / KART</label>
                    <select
                      value={autoPayWalletId}
                      onChange={e => setAutoPayWalletId(e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                    >
                      {payableAccounts.map(a => (
                        <option key={a.id} value={a.id}>
                          {a.type === 'credit_card' ? '💳' : '🏦'} {a.name} ({formatTRY(a.balance)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>NOTLAR</label>
                <input
                  type="text"
                  placeholder="Abone no, sözleşme bitişi vb."
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '12px' }}>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  style={{ flex: 1, padding: '10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', background: 'var(--surface-subtle)', color: 'var(--text-main)', fontWeight: 700, cursor: 'pointer' }}
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{ flex: 2, padding: '10px', borderRadius: 'var(--radius-md)', border: 'none', background: 'var(--primary)', color: 'var(--primary-contrast)', fontWeight: 800, cursor: 'pointer', boxShadow: 'none' }}
                >
                  {saving ? 'Kaydediliyor...' : editingBill ? 'Güncelle' : 'Kaydet & Takvime Ekle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* 💳 ÖDEME ONAY MODALI */}
      {/* ========================================== */}
      {payModalBill && (
        <div className="modal-overlay" onClick={() => setPayModalBill(null)}>
          <div className="modal-card" onClick={e => e.stopPropagation()} style={{ maxWidth: '420px', background: 'var(--surface)', color: 'var(--text-main)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-xl)' }}>
            <div className="modal-header">
              <div className="modal-title" style={{ color: 'var(--text-main)' }}>✓ Fatura Ödemesi Onayı</div>
              <button className="modal-close-btn" onClick={() => setPayModalBill(null)}>✕</button>
            </div>

            {payErrorMsg && (
              <div role="alert" style={{ background: 'var(--rose-bg)', border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)', color: 'var(--rose)', padding: '8px 12px', borderRadius: '8px', fontSize: '12px', fontWeight: 700, marginBottom: '12px' }}>
                {payErrorMsg}
              </div>
            )}

            <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '14px', marginBottom: '14px' }}>
              <div style={{ fontSize: '14px', fontWeight: 800, color: 'var(--emerald)' }}>{payModalBill.name}</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                Son Ödeme: {payModalBill.formatted_next_due || `Ayın ${payModalBill.due_day}. günü`}
              </div>
              {payModalBill.amount_type === 'variable' && (
                <div style={{ fontSize: '11px', background: 'var(--amber-bg)', border: '1px solid color-mix(in oklab, var(--amber) 30%, transparent)', color: 'var(--amber)', padding: '6px 10px', borderRadius: '6px', marginTop: '8px' }}>
                  📊 <strong>Değişken Tutar:</strong> Tahmini tutar ≈ {formatTRY(payModalBill.amount)}. Gelen faturadaki kesin tutarı aşağıya yazabilirsiniz.
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                  {payModalBill.amount_type === 'variable' ? 'ÖDENEN GERÇEK / NET FATURA TUTARI (₺) *' : 'ÖDENEN NET TUTAR (₺) *'}
                </label>
                <input
                  type="number"
                  value={customPayAmount}
                  onChange={e => setCustomPayAmount(e.target.value === '' ? '' : Number(e.target.value))}
                  style={{ width: '100%', padding: '10px 12px', fontSize: '14px', fontWeight: 800, border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
                />
              </div>

              <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '12px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                  <input
                    type="checkbox"
                    checked={createTx}
                    onChange={e => setCreateTx(e.target.checked)}
                    style={{ width: '16px', height: '16px' }}
                  />
                  <span>Hesabımdan Para Çıkışı Olarak Kaydet</span>
                </label>

                {createTx && (
                  <div style={{ marginTop: '10px' }}>
                    <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>ÖDEMENİN YAPILDIĞI HESAP</label>
                    <select
                      value={payWalletId}
                      onChange={e => setPayWalletId(e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                    >
                      {payableAccounts.map(a => (
                        <option key={a.id} value={a.id}>
                          {a.type === 'credit_card' ? '💳' : '🏦'} {a.name} ({formatTRY(a.balance)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '8px' }}>
                <button
                  type="button"
                  onClick={() => setPayModalBill(null)}
                  style={{ flex: 1, padding: '10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', background: 'var(--surface-subtle)', color: 'var(--text-main)', fontWeight: 700, cursor: 'pointer' }}
                >
                  İptal
                </button>
                <button
                  type="button"
                  disabled={savingPay}
                  onClick={handleConfirmPay}
                  style={{ flex: 2, padding: '10px', borderRadius: 'var(--radius-md)', border: 'none', background: 'var(--primary)', color: 'var(--primary-contrast)', fontWeight: 800, cursor: 'pointer', boxShadow: 'none' }}
                >
                  {savingPay ? 'İşleniyor...' : '✓ Ödemeyi Onayla & İşle'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


