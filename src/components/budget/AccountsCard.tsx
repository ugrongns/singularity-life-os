'use client';
import { useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import ScopeToggle from '@/components/ui/ScopeToggle';

const TimeDepositCloseModal = dynamic(() => import('@/components/modals/TimeDepositCloseModal'), { ssr: false });
const ReconcileModal = dynamic(() => import('@/components/modals/ReconcileModal'), { ssr: false });
const LoanAmortizationModal = dynamic(() => import('@/components/modals/LoanAmortizationModal'), { ssr: false });
import {
  computeLoanFormSummary,
  LOAN_CATEGORY_CONFIG,
  type LoanCategory,
  type LoanCalcMode
} from '@/lib/debt-simulators';
import { addMonthsSafe, parseLocalYYYYMMDD } from '@/lib/bill-schedule';
import { getTodayTurkeyDate, parseTurkeyCalendarDate } from '@/lib/date-utils';

interface Account {
  id: string;
  name: string;
  type: string;
  balance: number;
  credit_limit?: number;
  cutoff_day?: number;
  due_day?: number;
  loan_original_amount?: number;
  loan_total_repayment?: number;
  monthly_installment_amount?: number;
  total_installments?: number;
  first_installment_date?: string;
  deposited_account_id?: string;
  currency: string;
  color?: string;
  assets_count?: number;
  assets_summary?: string;
  maturity_date?: string;
  interest_rate?: number;
  interest_type?: string;
  interest_rate_contractual?: number;
  interest_rate_late?: number;
  min_payment_percent?: number;
  overdraft_limit?: number;
  user_id?: string | null;
  is_joint?: boolean;
  is_family_shared?: number | boolean;
  owner_name?: string;
  owner_avatar?: string;
  is_mine?: boolean;
  can_edit?: boolean;
}

interface AccountsCardProps {
  accounts: Account[];
  familyMembers?: Array<{
    id: string;
    user_id?: string | null;
    name: string;
    avatar: string;
    role: string;
    is_current_user?: boolean;
  }>;
  onUpdate?: (msg?: string) => void;
  onOpenCardStatement?: (accId: string) => void;
  marketRates?: {
    USD_TRY?: number;
    EUR_TRY?: number;
    GBP_TRY?: number;
    GOLD_GRAM_TRY?: number;
    GOLD_CEYREK_TRY?: number;
    BTC_TRY?: number;
  } | null;
}

export default function AccountsCard({ accounts, familyMembers, onUpdate, onOpenCardStatement, marketRates }: AccountsCardProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAcc, setEditingAcc] = useState<Account | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState('bank');
  const [balance, setBalance] = useState<number | ''>('');
  const [creditLimit, setCreditLimit] = useState<number | ''>('');
  const [cutoffDay, setCutoffDay] = useState<number | ''>('');
  const [dueDay, setDueDay] = useState<number | ''>('');
  const [currency, setCurrency] = useState('TRY');

  // Hesap Sahipliği ve Aile Paylaşımı
  const [ownerUserId, setOwnerUserId] = useState<string>('');
  const [isFamilyShared, setIsFamilyShared] = useState<boolean>(true);
  
  // Kredi Borçlanma Parametreleri
  const [loanMode, setLoanMode] = useState<'new' | 'existing'>('new');
  const [loanCategory, setLoanCategory] = useState<LoanCategory>('consumer');
  const [loanCalcMode, setLoanCalcMode] = useState<LoanCalcMode>('from_rate');
  const [loanOrigAmt, setLoanOrigAmt] = useState<number | ''>('');
  const [loanMonthlyRate, setLoanMonthlyRate] = useState<number | ''>('');
  const [loanMonthlyInstInput, setLoanMonthlyInstInput] = useState<number | ''>('');
  const [loanTotalRepay, setLoanTotalRepay] = useState<number | ''>('');
  const [totalInstallments, setTotalInstallments] = useState<number | ''>(24);
  const [loanPaidInstallments, setLoanPaidInstallments] = useState<number | ''>('');
  const [loanUpfrontFee, setLoanUpfrontFee] = useState<number | ''>('');
  const [firstInstallmentDate, setFirstInstallmentDate] = useState<string>('');
  const [depositedAccId, setDepositedAccId] = useState<string>('');

  // Vadeli Mevduat Parametreleri
  const [maturityDate, setMaturityDate] = useState<string>('');
  const [interestRate, setInterestRate] = useState<number | ''>('');
  const [interestType, setInterestType] = useState<string>('simple');

  // Kredi Kartı & KMH Faiz / Limit Parametreleri
  const [interestRateContractual, setInterestRateContractual] = useState<number | ''>('');
  const [interestRateLate, setInterestRateLate] = useState<number | ''>('');
  const [overdraftLimit, setOverdraftLimit] = useState<number | ''>('');

  // Vadeli Kapatma Modalı
  const [isCloseModalOpen, setIsCloseModalOpen] = useState(false);
  const [selectedCloseAccountId, setSelectedCloseAccountId] = useState('');

  // Bakiye Mutabakatı Modalı
  const [reconcileAcc, setReconcileAcc] = useState<Account | null>(null);
  const [isReconcileModalOpen, setIsReconcileModalOpen] = useState(false);

  // Kredi İtfa & Erken Kapama Modalı
  const [loanModalAcc, setLoanModalAcc] = useState<Account | null>(null);

  // Segmented Control (Hesap Türü Sekmesi)
  type AccountTab = 'all' | 'cash_bank' | 'time_deposit' | 'fx_gold' | 'credit_card' | 'kmh_loan';
  const [selectedTab, setSelectedTab] = useState<AccountTab>('all');

  const openReconcileModal = (acc: Account) => {
    setReconcileAcc(acc);
    setIsReconcileModalOpen(true);
  };

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Varsayılan ilk taksit tarihini Türkiye takvimine göre gelecek aya ayarla
  const getDefaultInstallmentDate = (deferMonths = 0) => {
    const todayTr = parseTurkeyCalendarDate(getTodayTurkeyDate());
    return addMonthsSafe(todayTr, 1 + deferMonths, 15);
  };

  useEffect(() => {
    setFirstInstallmentDate(prev => prev || getDefaultInstallmentDate(0));
    const bankAccounts = accounts.filter(
      a => (a.type === 'bank' || a.type === 'cash') && (a.currency || 'TRY') === currency
    );
    if (bankAccounts.length > 0) {
      setDepositedAccId(prev => prev || bankAccounts[0].id);
    }
  }, [accounts, isModalOpen, currency]);

  const loanSummary = useMemo(() => {
    return computeLoanFormSummary({
      principal: Number(loanOrigAmt) || 0,
      totalInstallments: Number(totalInstallments) || 0,
      paidInstallments: loanMode === 'existing' ? (Number(loanPaidInstallments) || 0) : 0,
      loanCategory,
      calcMode: loanCalcMode,
      monthlyRatePercent: loanMonthlyRate === '' ? undefined : Number(loanMonthlyRate),
      monthlyInstallmentInput: loanMonthlyInstInput === '' ? undefined : Number(loanMonthlyInstInput),
      totalRepaymentInput: loanTotalRepay === '' ? undefined : Number(loanTotalRepay),
      upfrontFee: loanMode === 'new' && loanUpfrontFee !== '' ? Number(loanUpfrontFee) : 0
    });
  }, [
    loanOrigAmt,
    totalInstallments,
    loanMode,
    loanPaidInstallments,
    loanCategory,
    loanCalcMode,
    loanMonthlyRate,
    loanMonthlyInstInput,
    loanTotalRepay,
    loanUpfrontFee
  ]);

  const estimatedLoanEndDate = useMemo(() => {
    if (!loanSummary.isValid || !firstInstallmentDate) return null;
    const base = parseLocalYYYYMMDD(firstInstallmentDate);
    if (!base) return null;
    return addMonthsSafe(base, Math.max(0, loanSummary.remainingInstallments - 1));
  }, [loanSummary.isValid, loanSummary.remainingInstallments, firstInstallmentDate]);

  const setDeferredMonth = (monthsCount: number) => {
    setFirstInstallmentDate(getDefaultInstallmentDate(monthsCount));
  };

  const openAddModal = () => {
    setEditingAcc(null);
    setName('');
    setType('bank');
    setBalance('');
    setCreditLimit('');
    setCutoffDay('');
    setDueDay('');
    setLoanMode('new');
    setLoanCategory('consumer');
    setLoanCalcMode('from_rate');
    setLoanOrigAmt('');
    setLoanMonthlyRate('');
    setLoanMonthlyInstInput('');
    setLoanTotalRepay('');
    setTotalInstallments(12);
    setLoanPaidInstallments('');
    setLoanUpfrontFee('');
    setFirstInstallmentDate(getDefaultInstallmentDate(0));
    const firstTryBankOrCashId = accounts.find(
      a => (a.type === 'bank' || a.type === 'cash') && (a.currency || 'TRY') === 'TRY'
    )?.id;
    setDepositedAccId(firstTryBankOrCashId || '');
    setMaturityDate('');
    setInterestRate('');
    setInterestType('simple');
    setInterestRateContractual('');
    setInterestRateLate('');
    setOverdraftLimit(20000);
    setCurrency('TRY');

    const currentUser = familyMembers?.find(m => m.is_current_user);
    setOwnerUserId(currentUser?.user_id || '');
    setIsFamilyShared(true);

    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const openEditModal = (acc: Account) => {
    setEditingAcc(acc);
    setName(acc.name);
    setType(acc.type);
    setBalance(acc.balance);
    setCreditLimit(acc.credit_limit || '');
    setCutoffDay(acc.cutoff_day || '');
    setDueDay(acc.due_day || '');
    setLoanOrigAmt(acc.loan_original_amount ?? '');
    setLoanTotalRepay(acc.loan_total_repayment ?? '');
    setLoanMonthlyInstInput(acc.monthly_installment_amount ?? '');
    setTotalInstallments(acc.total_installments ?? 12);
    setFirstInstallmentDate(acc.first_installment_date || '');
    setDepositedAccId(acc.deposited_account_id || '');
    setLoanCategory(
      acc.interest_type === 'mortgage'
        ? 'mortgage'
        : acc.interest_type === 'vehicle'
          ? 'vehicle'
          : 'consumer'
    );
    setLoanMonthlyRate(acc.interest_rate ?? '');
    setLoanPaidInstallments('');
    setLoanUpfrontFee('');
    setMaturityDate(acc.maturity_date || '');
    setInterestRate(acc.interest_rate || '');
    setInterestType(acc.interest_type || 'simple');
    setInterestRateContractual(acc.interest_rate_contractual ?? '');
    setInterestRateLate(acc.interest_rate_late ?? '');
    setOverdraftLimit(acc.overdraft_limit ?? '');
    setCurrency(acc.currency || 'TRY');

    setOwnerUserId(acc.user_id || (acc.is_joint ? 'joint' : ''));
    setIsFamilyShared(acc.is_family_shared !== 0 && acc.is_family_shared !== false);

    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Hesap adı zorunludur.');
      return;
    }

    if (type === 'loan' && !editingAcc) {
      if (!loanSummary.isValid) {
        setErrorMsg(loanSummary.validationError || 'Lütfen geçerli anapara, vade ve faiz/taksit bilgisini girin.');
        return;
      }
      if (loanMode === 'new' && loanSummary.upfrontFee > 0 && loanSummary.upfrontFee >= loanSummary.principal) {
        setErrorMsg('Masraf / sigorta tutarı çekilen anaparadan küçük olmalıdır.');
        return;
      }
      if (loanMode === 'existing' && (Number(loanPaidInstallments) || 0) >= (Number(totalInstallments) || 1)) {
        setErrorMsg('Ödenen taksit sayısı toplam vadeden küçük olmalıdır.');
        return;
      }
    }

    setSaving(true);
    setErrorMsg(null);

    try {
      const loanPayload =
        type === 'loan'
          ? editingAcc
            ? {
                balance: Number(balance) || 0,
                credit_limit: editingAcc.credit_limit || Number(loanTotalRepay) || Number(balance) || 0,
                loan_original_amount: Number(loanOrigAmt) || editingAcc.loan_original_amount || 0,
                loan_total_repayment: Number(loanTotalRepay) || editingAcc.loan_total_repayment || 0,
                monthly_installment_amount: Number(loanMonthlyInstInput) || editingAcc.monthly_installment_amount || 0,
                total_installments: Number(totalInstallments) || editingAcc.total_installments || 1,
                first_installment_date: firstInstallmentDate || editingAcc.first_installment_date,
                interest_rate: loanMonthlyRate === '' ? null : Number(loanMonthlyRate),
                interest_type: loanCategory,
                loan_category: loanCategory
              }
            : {
                balance: loanSummary.remainingDebt,
                credit_limit: loanSummary.totalRepayment,
                loan_mode: loanMode,
                loan_category: loanCategory,
                paid_installments: loanMode === 'existing' ? (Number(loanPaidInstallments) || 0) : 0,
                loan_original_amount: loanSummary.principal,
                loan_total_repayment: loanSummary.totalRepayment,
                monthly_installment_amount: loanSummary.monthlyInstallment,
                total_installments: loanSummary.totalInstallments,
                first_installment_date: firstInstallmentDate,
                deposited_account_id: loanMode === 'new' ? (depositedAccId || '') : '',
                interest_rate: loanSummary.monthlyContractualRatePercent,
                interest_type: loanCategory,
                loan_upfront_fee: loanMode === 'new' ? loanSummary.upfrontFee : 0
              }
          : {};

      const res = await fetch('/api/budget/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingAcc?.id,
          name: name.trim(),
          type,
          balance: type === 'loan' ? loanPayload.balance : (Number(balance) || 0),
          credit_limit: type === 'credit_card' ? (Number(creditLimit) || 0) : type === 'loan' ? loanPayload.credit_limit : undefined,
          cutoff_day: type === 'credit_card' ? (Number(cutoffDay) || undefined) : undefined,
          due_day: type === 'credit_card' ? (Number(dueDay) || undefined) : undefined,
          deposited_account_id: type === 'time_deposit' ? depositedAccId : type === 'loan' ? loanPayload.deposited_account_id : undefined,
          maturity_date: type === 'time_deposit' ? maturityDate : undefined,
          interest_rate: type === 'time_deposit' ? (Number(interestRate) || 0) : type === 'loan' ? loanPayload.interest_rate : undefined,
          interest_type: type === 'time_deposit' ? interestType : type === 'loan' ? loanPayload.interest_type : undefined,
          interest_rate_contractual: (type === 'credit_card' || type === 'kmh') ? (Number(interestRateContractual) || 0) : undefined,
          interest_rate_late: type === 'credit_card' ? (Number(interestRateLate) || 0) : undefined,
          overdraft_limit: type === 'kmh' ? (Number(overdraftLimit) || 0) : undefined,
          ...loanPayload,
          currency,
          owner_user_id: ownerUserId === 'joint' ? 'joint' : (ownerUserId || undefined),
          is_family_shared: isFamilyShared ? 1 : 0
        })
      });

      const json = await res.json();
      if (json.success) {
        setIsModalOpen(false);
        if (onUpdate) onUpdate(json.message);
      } else {
        setErrorMsg(json.error || 'İşlem başarısız.');
      }
    } catch {
      setErrorMsg('Sunucu hatası.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (accId: string, accName: string) => {
    if (!confirm(`"${accName}" hesabını silmek istediğinize emin misiniz?`)) return;

    try {
      const res = await fetch(`/api/budget/accounts?id=${accId}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        if (onUpdate) onUpdate(json.message);
      } else {
        if (onUpdate) {
          onUpdate('❌ ' + (json.error || 'Silme işlemi başarısız.'));
        } else {
          setErrorMsg(json.error || 'Silme işlemi başarısız.');
        }
      }
    } catch {
      if (onUpdate) {
        onUpdate('❌ Sunucu hatası oluştu.');
      } else {
        setErrorMsg('Sunucu hatası.');
      }
    }
  };

  const formatMoney = (val: number, curr = 'TRY') => {
    const symbol = curr === 'USD' ? '$' : curr === 'EUR' ? '€' : curr === 'GOLD' ? 'gr' : '₺';
    return `${(Number(val) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${symbol}`;
  };

  // Döviz Kurları Dönüştürücü (Yalnızca canlı piyasa kurları)
  const getRate = (curr: string) => {
    if (curr === 'TRY' || !curr) return 1.0;
    if (!marketRates) return 0;
    if (curr === 'USD') return marketRates.USD_TRY || 0;
    if (curr === 'EUR') return marketRates.EUR_TRY || 0;
    if (curr === 'GBP') return marketRates.GBP_TRY || 0;
    if (curr === 'GOLD') return marketRates.GOLD_GRAM_TRY || 0;
    return 1.0;
  };

  // Toplam Varlık, Borç ve Net Likidite Hesabı (Döviz Kurları ile TL Cinsinden)
  const totalAssets = accounts
    .filter(a => a.type !== 'credit_card' && a.type !== 'loan')
    .reduce((sum, a) => {
      const bal = Number(a.balance) || 0;
      const rate = getRate(a.currency);
      // KMH hesabı eksi bakiyedeyse varlık değil borçtur
      if (a.type === 'kmh' && bal < 0) return sum;
      return sum + (bal * rate);
    }, 0);

  const totalDebts = accounts
    .reduce((sum, a) => {
      const bal = Number(a.balance) || 0;
      const rate = getRate(a.currency);
      if (a.type === 'credit_card' || a.type === 'loan') {
        return sum + (bal * rate);
      }
      if (a.type === 'kmh' && bal < 0) {
        return sum + (Math.abs(bal) * rate);
      }
      return sum;
    }, 0);

  const netLiquidity = totalAssets - totalDebts;

  // Segmented Sekme Filtreleme Mantığı
  const filteredTabAccounts = accounts.filter(acc => {
    if (selectedTab === 'all') return true;
    if (selectedTab === 'cash_bank') return (acc.type === 'bank' || acc.type === 'cash') && acc.currency === 'TRY';
    if (selectedTab === 'time_deposit') return acc.type === 'time_deposit';
    if (selectedTab === 'fx_gold') return acc.currency !== 'TRY' || acc.type === 'vault';
    if (selectedTab === 'credit_card') return acc.type === 'credit_card';
    if (selectedTab === 'kmh_loan') return acc.type === 'kmh' || acc.type === 'loan';
    return true;
  });

  const tabCounts = {
    all: accounts.length,
    cash_bank: accounts.filter(a => (a.type === 'bank' || a.type === 'cash') && a.currency === 'TRY').length,
    time_deposit: accounts.filter(a => a.type === 'time_deposit').length,
    fx_gold: accounts.filter(a => a.currency !== 'TRY' || a.type === 'vault').length,
    credit_card: accounts.filter(a => a.type === 'credit_card').length,
    kmh_loan: accounts.filter(a => a.type === 'kmh' || a.type === 'loan').length,
  };

  return (
    <div className="card">
      <div className="card-title-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div className="card-title">
          <span>🏦</span>
          <span>Varlık & Borç Hesapları</span>
        </div>
        <button
          onClick={openAddModal}
          className="btn-primary"
          style={{ padding: '6px 14px', fontSize: '12px', height: '34px' }}
        >
          + Yeni Hesap / Kredi Ekle
        </button>
      </div>

      {/* 📊 Finansal Özet KPI Çubuğu (Revolut / Wise Estetiği) */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
        gap: '10px',
        margin: '12px 0 14px 0'
      }}>
        <div style={{
          background: 'var(--surface-subtle)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)',
          padding: '10px 12px'
        }}>
          <div style={{ fontSize: '10px', color: 'var(--emerald)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.3px' }}>
            🟢 Toplam Varlık
          </div>
          <div className="tabular-nums" style={{ fontSize: '16px', fontWeight: 900, color: 'var(--emerald)', marginTop: '3px' }}>
            {formatMoney(totalAssets)}
          </div>
        </div>

        <div style={{
          background: 'var(--surface-subtle)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)',
          padding: '10px 12px'
        }}>
          <div style={{ fontSize: '10px', color: 'var(--rose)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.3px' }}>
            🔴 Toplam Borç
          </div>
          <div className="tabular-nums" style={{ fontSize: '16px', fontWeight: 900, color: 'var(--rose)', marginTop: '3px' }}>
            {formatMoney(totalDebts)}
          </div>
        </div>

        <div style={{
          background: 'var(--surface-subtle)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)',
          padding: '10px 12px'
        }}>
          <div style={{ fontSize: '10px', color: netLiquidity >= 0 ? 'var(--blue)' : 'var(--rose)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.3px' }}>
            🔵 Net Likidite
          </div>
          <div className="tabular-nums" style={{ fontSize: '16px', fontWeight: 900, color: netLiquidity >= 0 ? 'var(--blue)' : 'var(--rose)', marginTop: '3px' }}>
            {formatMoney(netLiquidity)}
          </div>
        </div>
      </div>

      {/* 🎛️ Revolut Tarzı Segmented Control Sekme Çubuğu */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '4px',
        background: 'var(--surface-subtle)',
        padding: '4px',
        borderRadius: 'var(--radius-lg)',
        border: '1px solid var(--border)',
        marginBottom: '14px'
      }}>
        {[
          { key: 'all', label: 'Tümü', icon: '🗂️', count: tabCounts.all },
          { key: 'cash_bank', label: 'Vadesiz', icon: '🏦', count: tabCounts.cash_bank },
          { key: 'time_deposit', label: 'Vadeli', icon: '⏳', count: tabCounts.time_deposit },
          { key: 'fx_gold', label: 'Döviz/Altın', icon: '🥇', count: tabCounts.fx_gold },
          { key: 'credit_card', label: 'Kredi Kartı', icon: '💳', count: tabCounts.credit_card },
          { key: 'kmh_loan', label: 'KMH / Kredi', icon: '⚡', count: tabCounts.kmh_loan },
        ].map(tab => {
          const isSelected = selectedTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSelectedTab(tab.key as AccountTab)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '6px 12px',
                borderRadius: 'var(--radius-md)',
                border: 'none',
                background: isSelected ? 'var(--surface)' : 'transparent',
                color: isSelected ? 'var(--text-main)' : 'var(--text-muted)',
                boxShadow: 'none',
                fontSize: '11px',
                fontWeight: isSelected ? 800 : 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease',
                flexShrink: 0
              }}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
              <span style={{
                fontSize: '10px',
                fontWeight: 700,
                padding: '1px 5px',
                borderRadius: 'var(--radius-full)',
                background: isSelected ? 'var(--surface-active)' : 'transparent',
                color: isSelected ? 'var(--text-main)' : 'var(--text-muted)'
              }}>
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {filteredTabAccounts.length === 0 ? (
          <div style={{
            textAlign: 'center',
            padding: '28px 16px',
            background: 'var(--surface-subtle)',
            borderRadius: 'var(--radius-lg)',
            border: '1px solid var(--border)',
            fontSize: '12px',
            color: 'var(--text-muted)'
          }}>
            Bu sekmede henüz kayıtlı hesap bulunmuyor.
          </div>
        ) : filteredTabAccounts.map(acc => {
          const isCreditCard = acc.type === 'credit_card';
          const isLoan = acc.type === 'loan';
          const isTimeDeposit = acc.type === 'time_deposit';

          const isMatured = isTimeDeposit && acc.maturity_date && new Date(acc.maturity_date) <= new Date();

          const icon = isCreditCard ? '💳' :
            isLoan ? '🏛️' :
            isTimeDeposit ? '⏳' :
            acc.type === 'cash' ? '💵' :
            acc.type === 'vault' ? '🥇' : '🏦';

          const creditLimit = acc.credit_limit || 0;
          const availableLimit = Math.max(0, creditLimit - acc.balance);
          const utilizationRate = creditLimit > 0 ? Math.round((acc.balance / creditLimit) * 100) : 0;
          
          return (
            <div
              key={acc.id}
              style={{
                display: 'flex', flexDirection: 'column', gap: '8px',
                background: 'var(--surface-subtle)', border: '1px solid var(--border)',
                borderLeft: isCreditCard || isLoan ? '4px solid var(--rose)' : '4px solid var(--emerald)',
                borderRadius: 'var(--radius-md)', padding: '12px 14px'
              }}
            >
              {/* 1. KATMAN: HESAP BİLGİSİ, SAHİPLİK ROZETİ VE BÜYÜK BAKİYE */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                {/* Sol: İkon + İsim + Rozetler */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                  <span style={{ fontSize: '22px', flexShrink: 0 }}>{icon}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '14px', fontWeight: 800, color: 'var(--text-main)' }}>
                        {acc.name}
                      </span>
                      {acc.owner_name && (
                        <span style={{
                          fontSize: '10px',
                          fontWeight: 700,
                          padding: '1px 6px',
                          borderRadius: '4px',
                          background: acc.is_joint 
                            ? 'var(--emerald-bg)' 
                            : (acc.is_mine ? 'var(--blue-bg)' : 'var(--rose-bg)'),
                          color: acc.is_joint 
                            ? 'var(--emerald)' 
                            : (acc.is_mine ? 'var(--blue)' : 'var(--rose)'),
                          border: `1px solid ${acc.is_joint 
                            ? 'color-mix(in oklab, var(--emerald) 25%, transparent)' 
                            : (acc.is_mine ? 'color-mix(in oklab, var(--blue) 25%, transparent)' : 'color-mix(in oklab, var(--rose) 25%, transparent)')}`
                        }}>
                          {acc.owner_avatar} {acc.owner_name}
                        </span>
                      )}
                      {isCreditCard && !acc.name.toLowerCase().includes('kredi kart') && (
                        <span style={{ fontSize: '10px', background: 'var(--rose-bg)', color: 'var(--rose)', padding: '1px 6px', borderRadius: '4px', fontWeight: 700 }}>
                          Kredi Kartı
                        </span>
                      )}
                      {isLoan && (
                        <span style={{ fontSize: '10px', background: 'var(--amber-bg)', color: 'var(--amber)', padding: '1px 6px', borderRadius: '4px', fontWeight: 700 }}>
                          🏛️ {acc.interest_type === 'mortgage' ? 'Konut Kredisi' : acc.interest_type === 'vehicle' ? 'Taşıt Kredisi' : 'İhtiyaç Kredisi'}
                        </span>
                      )}
                      {isTimeDeposit && (
                        <span style={{ fontSize: '10px', background: 'var(--emerald-bg)', color: 'var(--emerald)', padding: '1px 6px', borderRadius: '4px', fontWeight: 700 }}>
                          ⏳ Vadeli Mevduat
                        </span>
                      )}
                      {isMatured && (
                        <span style={{ fontSize: '10px', background: 'var(--rose-bg)', color: 'var(--rose)', padding: '1px 6px', borderRadius: '4px', fontWeight: 800 }}>
                          ⚠️ Vade Sonu Geldi!
                        </span>
                      )}
                    </div>

                    {!isCreditCard && !isLoan && !isTimeDeposit && (
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        Vadesiz Mevduat & Nakit Bakiye
                      </div>
                    )}
                  </div>
                </div>

                {/* Sağ: Tutar (Asla kırılmaz: whiteSpace: nowrap) */}
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>
                    {isCreditCard || isLoan ? 'Kalan Borç' : 'Bakiye'}
                  </div>
                  <div
                    className="tabular-nums"
                    style={{
                      fontSize: '16px', fontWeight: 900, whiteSpace: 'nowrap',
                      color: isCreditCard || isLoan ? 'var(--rose)' : (acc.type === 'kmh' && acc.balance < 0 ? 'var(--rose)' : 'var(--emerald)')
                    }}
                  >
                    {formatMoney(acc.balance, acc.currency)}
                  </div>
                  {acc.currency !== 'TRY' && (
                    <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>
                      ≈ {formatMoney(acc.balance * getRate(acc.currency), 'TRY')}
                    </div>
                  )}
                </div>
              </div>

              {/* 2. KATMAN: KREDİ KARTI RENK GEÇİŞLİ (EMERALD -> AMBER -> ROSE) LİMİT BARI & DETAYLAR */}
              {isCreditCard && (
                <div style={{
                  background: 'var(--surface)', border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-lg)', padding: '10px 12px', marginTop: '2px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', color: 'var(--text-muted)', marginBottom: '6px', flexWrap: 'wrap', gap: '4px' }}>
                    <span>Limit: <strong style={{ color: 'var(--text-main)' }}>{formatMoney(creditLimit, acc.currency)}</strong></span>
                    <span>Kullanılabilir: <strong style={{ color: 'var(--emerald)' }}>{formatMoney(availableLimit, acc.currency)}</strong></span>
                    {creditLimit > 0 && (
                      <span style={{
                        fontWeight: 800,
                        padding: '1px 6px',
                        borderRadius: '4px',
                        background: utilizationRate >= 75 ? 'var(--rose-bg)' : utilizationRate >= 50 ? 'var(--amber-bg)' : 'var(--emerald-bg)',
                        color: utilizationRate >= 75 ? 'var(--rose)' : utilizationRate >= 50 ? 'var(--amber)' : 'var(--emerald)'
                      }}>
                        %{utilizationRate} Dolu
                      </span>
                    )}
                  </div>

                  {creditLimit > 0 && (
                    <div style={{
                      height: '7px',
                      background: 'var(--surface-subtle)',
                      border: '1px solid var(--border)',
                      borderRadius: '9999px',
                      overflow: 'hidden',
                      position: 'relative'
                    }}>
                      <div style={{
                        height: '100%',
                        width: `${Math.min(100, Math.max(0, utilizationRate))}%`,
                        background: 'linear-gradient(90deg, var(--scale-sage) 0%, var(--scale-taupe) 50%, var(--scale-rose) 100%)',
                        borderRadius: '9999px',
                        transition: 'width 0.4s ease'
                      }} />
                    </div>
                  )}

                  {/* Kesim & Son Ödeme Hatırlatması */}
                  {(acc.cutoff_day || acc.due_day) && (
                    <div style={{ display: 'flex', gap: '10px', fontSize: '10px', color: 'var(--text-muted)', marginTop: '6px', flexWrap: 'wrap' }}>
                      {acc.cutoff_day && <span>✂️ Hesap Kesim: <strong>Ayın {acc.cutoff_day}. Günü</strong></span>}
                      {acc.due_day && <span>📅 Son Ödeme: <strong>Ayın {acc.due_day}. Günü</strong></span>}
                    </div>
                  )}
                </div>
              )}

              {isLoan && (
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', background: 'var(--surface)', padding: '8px 12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
                  Çekilen: {formatMoney(acc.loan_original_amount || 0, acc.currency)} • Taksit: <strong>{formatMoney(acc.monthly_installment_amount || 0, acc.currency)} / ay</strong>
                  {acc.interest_rate !== undefined && acc.interest_rate !== null && Number(acc.interest_rate) > 0 && (
                    <> • Faiz: <strong>%{Number(acc.interest_rate).toLocaleString('tr-TR', { maximumFractionDigits: 2 })}/ay</strong></>
                  )}
                  {' '}• Taksit Tarihi: <strong>{acc.first_installment_date || 'Belirtilmedi'}</strong>
                </div>
              )}

              {isTimeDeposit && (
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', background: 'var(--surface)', padding: '8px 12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
                  Yıllık Faiz Oranı: <strong>%{acc.interest_rate}</strong> • Vade Tarihi: <strong>{acc.maturity_date || 'Belirtilmedi'}</strong>
                </div>
              )}

              {/* 3. KATMAN: MOBİL UYUMLU, TAM GENİŞLİKTE EŞİT BÖLÜNMÜŞ FOOTER AKSİYON BUTONLARI */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(80px, 1fr))',
                gap: '6px',
                borderTop: '1px solid var(--border)',
                paddingTop: '8px',
                marginTop: '4px',
                width: '100%'
              }}>
                {isCreditCard && onOpenCardStatement && (
                  <button
                    onClick={() => onOpenCardStatement(acc.id)}
                    title="Ekstre Detaylarını Gör"
                    style={{
                      background: 'var(--indigo-bg)',
                      border: '1px solid color-mix(in oklab, var(--indigo) 30%, transparent)',
                      color: 'var(--indigo)',
                      padding: '6px 8px',
                      borderRadius: 'var(--radius-md)',
                      fontSize: '11px',
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '4px',
                      minHeight: '36px'
                    }}
                  >
                    <span>📄</span>
                    <span>Ekstre</span>
                  </button>
                )}

                {isTimeDeposit && (
                  <button
                    onClick={() => { setSelectedCloseAccountId(acc.id); setIsCloseModalOpen(true); }}
                    title="Vadeyi Kapat ve Parayı Aktar"
                    style={{
                      background: 'var(--emerald-bg)',
                      border: '1px solid color-mix(in oklab, var(--emerald) 30%, transparent)',
                      color: 'var(--emerald)',
                      padding: '6px 8px',
                      borderRadius: 'var(--radius-md)',
                      fontSize: '11px',
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '4px',
                      minHeight: '36px'
                    }}
                  >
                    <span>💵</span>
                    <span>Kapat</span>
                  </button>
                )}

                {!isLoan && !isTimeDeposit && acc.can_edit !== false && (
                  <button
                    onClick={() => openReconcileModal(acc)}
                    title="Bakiye Mutabakatı Yap (Banka / Cüzdan ile Eşitle)"
                    style={{
                      background: 'var(--emerald-bg)',
                      border: '1px solid color-mix(in oklab, var(--emerald) 30%, transparent)',
                      color: 'var(--emerald)',
                      padding: '6px 8px',
                      borderRadius: 'var(--radius-md)',
                      fontSize: '11px',
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '4px',
                      minHeight: '36px'
                    }}
                  >
                    <span>⚖️</span>
                    <span>Mutabakat</span>
                  </button>
                )}

                {acc.type === 'loan' && (
                  <button
                    onClick={() => setLoanModalAcc(acc)}
                    style={{
                      background: 'var(--blue-bg)',
                      border: '1px solid color-mix(in oklab, var(--blue) 30%, transparent)',
                      borderRadius: 'var(--radius-md)',
                      padding: '6px 8px',
                      cursor: 'pointer',
                      fontSize: '11px',
                      fontWeight: 700,
                      color: 'var(--blue)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '4px',
                      minHeight: '36px'
                    }}
                    title="Fransız İtfa Tablosu ve Erken Kapama Simülatörü"
                  >
                    <span>📊</span>
                    <span>İtfa & Erken Kapama</span>
                  </button>
                )}

                {acc.can_edit !== false && (
                  <>
                    <button
                      onClick={() => openEditModal(acc)}
                      style={{
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-md)',
                        padding: '6px 8px',
                        cursor: 'pointer',
                        fontSize: '11px',
                        fontWeight: 700,
                        color: 'var(--text-main)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '4px',
                        minHeight: '36px'
                      }}
                      title="Hesabı Düzenle"
                    >
                      <span>✏️</span>
                      <span>Düzenle</span>
                    </button>

                    <button
                      onClick={() => handleDelete(acc.id, acc.name)}
                      style={{
                        background: 'var(--rose-bg)',
                        border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)',
                        borderRadius: 'var(--radius-md)',
                        padding: '6px 8px',
                        cursor: 'pointer',
                        fontSize: '11px',
                        fontWeight: 700,
                        color: 'var(--rose)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '4px',
                        minHeight: '36px'
                      }}
                      title="Hesabı Sil"
                    >
                      <span>🗑️</span>
                      <span>Sil</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Hesap / Kredi Ekle & Düzenle Modalı */}
      {isModalOpen && (
        <div className="modal-overlay" onClick={() => setIsModalOpen(false)}>
          <div className="bottom-sheet" onClick={e => e.stopPropagation()} style={{ maxWidth: '520px' }}>
            <div className="sheet-handle"></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', gap: '8px' }}>
              <div style={{ fontSize: '16px', fontWeight: 800 }}>
                {editingAcc ? '✏️ Hesabı Düzenle' : '➕ Yeni Hesap / Kredi Ekle'}
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Kapat"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  fontSize: '18px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  padding: '4px 8px',
                  borderRadius: 'var(--radius-sm)',
                  lineHeight: 1
                }}
              >
                ✕
              </button>
            </div>

            <form autoComplete="off" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>HESAP / KREDİ ADI *</label>
                <input
                  type="text"
                  required
                  placeholder="Hesap veya kredi adı"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>HESAP TÜRÜ *</label>
                  <select
                    value={type}
                    onChange={e => {
                      const val = e.target.value;
                      setType(val);
                      if (val === 'loan' && currency === 'GOLD') {
                        setCurrency('TRY');
                      }
                    }}
                    disabled={Boolean(editingAcc)}
                    style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                  >
                    <option value="bank">🏦 Banka Vadesiz</option>
                    <option value="kmh">⚡ KMH / Ek Hesap (Hazır Kredi)</option>
                    <option value="time_deposit">⏳ Vadeli Mevduat Hesabı</option>
                    <option value="credit_card">💳 Kredi Kartı</option>
                    <option value="loan">🏛️ Kredi / İhtiyaç Kredisi</option>
                    <option value="cash">💵 Nakit Cüzdan</option>
                    <option value="vault">🔐 Kasa / Fiziksel Varlık</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>PARA BİRİMİ</label>
                  <select
                    value={currency}
                    onChange={e => {
                      const nextCurrency = e.target.value;
                      setCurrency(nextCurrency);
                      if (type === 'loan') {
                        const matchingAccounts = accounts.filter(
                          a => (a.type === 'bank' || a.type === 'cash') && (a.currency || 'TRY') === nextCurrency
                        );
                        if (!matchingAccounts.some(a => a.id === depositedAccId)) {
                          setDepositedAccId(matchingAccounts[0]?.id || '');
                        }
                      }
                    }}
                    style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                  >
                    <option value="TRY">₺ TRY</option>
                    <option value="USD">$ USD</option>
                    <option value="EUR">€ EUR</option>
                    {type !== 'loan' && <option value="GOLD">🥇 Altın</option>}
                  </select>
                </div>
              </div>

              {/* KMH Özel Formu */}
              {type === 'kmh' && (
                <div style={{ background: 'var(--blue-bg)', border: '1px solid color-mix(in oklab, var(--blue) 30%, transparent)', padding: '14px', borderRadius: 'var(--radius-md)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--blue)' }}>
                    ⚡ KMH / Ek Hesap (Hazır Kredi) Parametreleri
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--blue)' }}>TAHSİS EDİLEN KMH LİMİTİ (₺)</label>
                      <input
                        type="number"
                        placeholder="0"
                        value={overdraftLimit}
                        onChange={e => setOverdraftLimit(e.target.value === '' ? '' : Number(e.target.value))}
                        style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid color-mix(in oklab, var(--blue) 30%, transparent)', borderRadius: 'var(--radius-md)', marginTop: '4px' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--blue)' }}>AYLIK AKDİ FAİZ ORANI (%)</label>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="0.0"
                        value={interestRateContractual}
                        onChange={e => setInterestRateContractual(e.target.value === '' ? '' : Number(e.target.value))}
                        style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid color-mix(in oklab, var(--blue) 30%, transparent)', borderRadius: 'var(--radius-md)', marginTop: '4px' }}
                      />
                    </div>
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--blue)', opacity: 0.9 }}>
                    ℹ️ Ek hesaptan harcama yapıldığında bakiye eksiye düşer ve ay sonu faiz simülasyonu çalışır.
                  </div>
                </div>
              )}

              {/* Krediye Özel Form Alanları */}
              {type === 'loan' && (
                <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--amber)', padding: '14px', borderRadius: 'var(--radius-md)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--amber)' }}>
                      🏛️ Kredi Borçlanma & Otomatik Geri Ödeme Planı
                    </div>
                    <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>
                      {LOAN_CATEGORY_CONFIG[loanCategory].taxLabel}
                    </span>
                  </div>

                  {editingAcc ? (
                    /* Mevcut Krediyi Güvenli Düzenleme Görünümü */
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>KALAN BORÇ BAKİYESİ *</label>
                          <input
                            type="number"
                            step="0.01"
                            required
                            value={balance}
                            onChange={e => setBalance(e.target.value === '' ? '' : Number(e.target.value))}
                            style={{ width: '100%', padding: '10px 12px', fontSize: '13px', fontWeight: 700, border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>KREDİ TÜRÜ</label>
                          <select
                            value={loanCategory}
                            onChange={e => setLoanCategory(e.target.value as LoanCategory)}
                            style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                          >
                            <option value="consumer">İhtiyaç Kredisi</option>
                            <option value="vehicle">Taşıt Kredisi</option>
                            <option value="mortgage">Konut Kredisi (Vergisiz)</option>
                          </select>
                        </div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>AYLIK AKDİ FAİZ (%)</label>
                          <input
                            type="number"
                            step="0.01"
                            placeholder="0.00"
                            value={loanMonthlyRate}
                            onChange={e => setLoanMonthlyRate(e.target.value === '' ? '' : Number(e.target.value))}
                            style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>SONRAKİ / İLK TAKSİT TARİHİ</label>
                          <input
                            type="date"
                            value={firstInstallmentDate}
                            onChange={e => setFirstInstallmentDate(e.target.value)}
                            style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Yeni veya Devam Eden Kredi Ekleme Akışı */
                    <>
                      {/* 1. Mod Seçici: Yeni Kredi / Devam Eden Kredi */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', background: 'var(--surface)', padding: '4px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
                        <button
                          type="button"
                          onClick={() => setLoanMode('new')}
                          style={{
                            padding: '8px 10px',
                            fontSize: '12px',
                            fontWeight: 800,
                            borderRadius: '6px',
                            border: 'none',
                            cursor: 'pointer',
                            background: loanMode === 'new' ? 'var(--primary)' : 'transparent',
                            color: loanMode === 'new' ? 'var(--primary-contrast)' : 'var(--text-muted)'
                          }}
                        >
                          🆕 Yeni Kredi
                        </button>
                        <button
                          type="button"
                          onClick={() => setLoanMode('existing')}
                          style={{
                            padding: '8px 10px',
                            fontSize: '12px',
                            fontWeight: 800,
                            borderRadius: '6px',
                            border: 'none',
                            cursor: 'pointer',
                            background: loanMode === 'existing' ? 'var(--primary)' : 'transparent',
                            color: loanMode === 'existing' ? 'var(--primary-contrast)' : 'var(--text-muted)'
                          }}
                        >
                          🔄 Devam Eden Kredi
                        </button>
                      </div>

                      {loanMode === 'existing' && (
                        <div style={{ background: 'var(--blue-bg)', border: '1px solid color-mix(in oklab, var(--blue) 30%, transparent)', color: 'var(--text-main)', padding: '8px 10px', borderRadius: '8px', fontSize: '11px', fontWeight: 600 }}>
                          ℹ️ <strong>Banka hesabına nakit girişi yapılmayacaktır.</strong> Yalnızca kalan taksitler borç bakiyesine ve gelecek ödeme planına eklenir.
                        </div>
                      )}

                      {/* 2. Kredi Türü & Hesaplama Yöntemi */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>KREDİ TÜRÜ *</label>
                          <select
                            value={loanCategory}
                            onChange={e => setLoanCategory(e.target.value as LoanCategory)}
                            style={{ width: '100%', padding: '10px 10px', fontSize: '12px', fontWeight: 600, border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                          >
                            <option value="consumer">İhtiyaç Kredisi</option>
                            <option value="vehicle">Taşıt Kredisi</option>
                            <option value="mortgage">Konut Kredisi (Vergisiz)</option>
                          </select>
                        </div>

                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>HESAPLAMA YÖNTEMİ</label>
                          <select
                            value={loanCalcMode}
                            onChange={e => setLoanCalcMode(e.target.value as LoanCalcMode)}
                            style={{ width: '100%', padding: '10px 10px', fontSize: '12px', fontWeight: 600, border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                          >
                            <option value="from_rate">📊 Faiz Oranından Hesapla</option>
                            <option value="from_installment">💳 Aylık Taksitten Hesapla</option>
                            <option value="from_total">🧾 Toplam Geri Ödemeden</option>
                          </select>
                        </div>
                      </div>

                      {/* 3. Temel Tutar & Faiz/Taksit Girdileri */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                            {loanMode === 'existing' ? 'ÇEKİLEN ANAPARA *' : 'ÇEKİLEN ANAPARA (Nakit) *'}
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min={1}
                            required
                            placeholder="0"
                            value={loanOrigAmt}
                            onChange={e => setLoanOrigAmt(e.target.value === '' ? '' : Number(e.target.value))}
                            style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                          />
                        </div>

                        {loanCalcMode === 'from_rate' && (
                          <div>
                            <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>AYLIK AKDİ FAİZ ORANI (%) *</label>
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              required
                              placeholder="0.00"
                              value={loanMonthlyRate}
                              onChange={e => setLoanMonthlyRate(e.target.value === '' ? '' : Number(e.target.value))}
                              style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                            />
                          </div>
                        )}

                        {loanCalcMode === 'from_installment' && (
                          <div>
                            <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>AYLIK TAKSİT TUTARI *</label>
                            <input
                              type="number"
                              step="0.01"
                              min={1}
                              required
                              placeholder="0"
                              value={loanMonthlyInstInput}
                              onChange={e => setLoanMonthlyInstInput(e.target.value === '' ? '' : Number(e.target.value))}
                              style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                            />
                          </div>
                        )}

                        {loanCalcMode === 'from_total' && (
                          <div>
                            <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>GERİ ÖDENECEK TOPLAM *</label>
                            <input
                              type="number"
                              step="0.01"
                              min={1}
                              required
                              placeholder="0"
                              value={loanTotalRepay}
                              onChange={e => setLoanTotalRepay(e.target.value === '' ? '' : Number(e.target.value))}
                              style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                            />
                          </div>
                        )}
                      </div>

                      {/* 4. Vade, Ödenen Taksit (Devam Eden) veya Opsiyonel Masraf/Sigorta (Yeni) */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', alignItems: 'end' }}>
                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>TOPLAM VADE (Ay) *</label>
                          <input
                            type="number"
                            min={1}
                            max={360}
                            required
                            placeholder="0"
                            value={totalInstallments}
                            onChange={e => setTotalInstallments(e.target.value === '' ? '' : Number(e.target.value))}
                            style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                          />
                        </div>

                        {loanMode === 'existing' ? (
                          <div>
                            <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>ÖDENEN TAKSİT</label>
                            <input
                              type="number"
                              min={0}
                              max={Math.max(0, (Number(totalInstallments) || 1) - 1)}
                              placeholder="0"
                              value={loanPaidInstallments}
                              onChange={e => setLoanPaidInstallments(e.target.value === '' ? '' : Number(e.target.value))}
                              style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                            />
                          </div>
                        ) : (
                          <div>
                            <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>MASRAF / SİGORTA (Opsiyonel)</label>
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              placeholder="0"
                              value={loanUpfrontFee}
                              onChange={e => setLoanUpfrontFee(e.target.value === '' ? '' : Number(e.target.value))}
                              style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                            />
                          </div>
                        )}
                      </div>

                      {/* 5. Aktarım Hesabı (Yalnızca Yeni Kredide) & Taksit Tarihi */}
                      <div style={{ display: 'grid', gridTemplateColumns: loanMode === 'new' ? '1fr 1fr' : '1fr', gap: '10px' }}>
                        {loanMode === 'new' && (
                          <div>
                            <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>NAKTİN AKTARILACAĞI HESAP</label>
                            <select
                              value={depositedAccId}
                              onChange={e => setDepositedAccId(e.target.value)}
                              style={{ width: '100%', padding: '10px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                            >
                              <option value="">🚫 Hesaba aktarım yapma</option>
                              {accounts
                                .filter(a => (a.type === 'bank' || a.type === 'cash') && (a.currency || 'TRY') === currency)
                                .map(a => (
                                  <option key={a.id} value={a.id}>🏦 {a.name}</option>
                                ))}
                            </select>
                          </div>
                        )}

                        <div>
                          <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--amber)' }}>
                            📅 {loanMode === 'existing' ? 'SONRAKİ TAKSİT TARİHİ *' : 'İLK TAKSİT TARİHİ *'}
                          </label>
                          <input
                            type="date"
                            required
                            value={firstInstallmentDate}
                            onChange={e => setFirstInstallmentDate(e.target.value)}
                            style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--amber)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                          />
                        </div>
                      </div>

                      {/* Hızlı Erteleme Butonları (Yalnızca Yeni Kredide) */}
                      {loanMode === 'new' && (
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => setDeferredMonth(0)}
                            style={{ padding: '4px 8px', fontSize: '10px', fontWeight: 800, background: 'var(--amber-bg)', border: '1px solid color-mix(in oklab, var(--amber) 30%, transparent)', color: 'var(--amber)', borderRadius: '4px', cursor: 'pointer' }}
                          >
                            ⚡ Gelecek Ay
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeferredMonth(1)}
                            style={{ padding: '4px 8px', fontSize: '10px', fontWeight: 800, background: 'var(--amber-bg)', border: '1px solid color-mix(in oklab, var(--amber) 30%, transparent)', color: 'var(--amber)', borderRadius: '4px', cursor: 'pointer' }}
                          >
                            ⏳ 1 Ay Ertelemeli
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeferredMonth(2)}
                            style={{ padding: '4px 8px', fontSize: '10px', fontWeight: 800, background: 'var(--amber-bg)', border: '1px solid color-mix(in oklab, var(--amber) 30%, transparent)', color: 'var(--amber)', borderRadius: '4px', cursor: 'pointer' }}
                          >
                            ⏳ 2 Ay Ertelemeli
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeferredMonth(3)}
                            style={{ padding: '4px 8px', fontSize: '10px', fontWeight: 800, background: 'var(--amber-bg)', border: '1px solid color-mix(in oklab, var(--amber) 30%, transparent)', color: 'var(--amber)', borderRadius: '4px', cursor: 'pointer' }}
                          >
                            ⏳ 3 Ay Ertelemeli
                          </button>
                        </div>
                      )}

                      {/* 6. Canlı Hesaplama Özet Şeridi */}
                      {loanSummary.validationError && (
                        <div style={{ background: 'var(--rose-bg)', border: '1px solid color-mix(in oklab, var(--rose) 35%, transparent)', color: 'var(--rose)', padding: '8px 10px', borderRadius: '8px', fontSize: '11px', fontWeight: 700 }}>
                          ⚠️ {loanSummary.validationError}
                        </div>
                      )}
                      {loanSummary.isValid && (
                        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', fontWeight: 800, color: 'var(--text-main)' }}>
                            <span>📊 Canlı Kredi Özeti</span>
                            <span style={{ color: 'var(--amber)' }}>
                              Aylık %{loanSummary.monthlyContractualRatePercent.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} • EYMO %{loanSummary.effectiveAnnualCostRatePercent.toLocaleString('tr-TR', { maximumFractionDigits: 2 })}
                            </span>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px', fontSize: '11px' }}>
                            <div>
                              <div style={{ color: 'var(--text-muted)', fontSize: '10px', fontWeight: 700 }}>AYLIK TAKSİT</div>
                              <div className="tabular-nums" style={{ fontSize: '14px', fontWeight: 900, color: 'var(--text-main)' }}>
                                {formatMoney(loanSummary.monthlyInstallment, currency)}
                              </div>
                            </div>
                            <div>
                              <div style={{ color: 'var(--text-muted)', fontSize: '10px', fontWeight: 700 }}>
                                {loanMode === 'existing' ? 'KALAN BORÇ (BAKİYE)' : 'GERİ ÖDENECEK TOPLAM'}
                              </div>
                              <div className="tabular-nums" style={{ fontSize: '14px', fontWeight: 900, color: 'var(--rose)' }}>
                                {formatMoney(loanSummary.remainingDebt, currency)}
                              </div>
                            </div>
                            <div>
                              <div style={{ color: 'var(--text-muted)', fontSize: '10px', fontWeight: 700 }}>
                                {loanSummary.upfrontFee > 0 ? 'TOPLAM MALİYET (FAİZ+VERGİ+MASRAF)' : 'TOPLAM FAİZ + VERGİ'}
                              </div>
                              <div className="tabular-nums" style={{ fontSize: '12px', fontWeight: 800, color: 'var(--amber)' }}>
                                {formatMoney(loanSummary.totalCostWithFees, currency)}
                              </div>
                            </div>
                            <div>
                              <div style={{ color: 'var(--text-muted)', fontSize: '10px', fontWeight: 700 }}>KALAN TAKSİT & BİTİŞ</div>
                              <div className="tabular-nums" style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)' }}>
                                {loanSummary.remainingInstallments}/{loanSummary.totalInstallments} ay
                                {estimatedLoanEndDate ? ` • ${estimatedLoanEndDate}` : ''}
                              </div>
                            </div>
                          </div>
                          {loanSummary.upfrontFee > 0 && loanMode === 'new' && (
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', borderTop: '1px solid var(--border)', paddingTop: '6px' }}>
                              Masraf/Sigorta düşüldüğünde net ele geçen tutar: <strong style={{ color: 'var(--text-main)' }}>{formatMoney(loanSummary.netDisbursedAmount, currency)}</strong>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {type === 'time_deposit' && (
                <div style={{ background: 'var(--emerald-bg)', border: '1px solid var(--emerald)', padding: '14px', borderRadius: 'var(--radius-md)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--emerald)' }}>
                    ⏳ Vadeli Mevduat Hesabı Detayları
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--emerald)' }}>YATIRILAN ANAPARA *</label>
                      <input
                        type="number"
                        required
                        placeholder="0"
                        value={balance}
                        disabled={Boolean(editingAcc)}
                        onChange={e => setBalance(e.target.value === '' ? '' : Number(e.target.value))}
                        style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                      />
                    </div>

                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--emerald)' }}>YILLIK FAİZ ORANI (%) *</label>
                      <input
                        type="number"
                        step="0.01"
                        required
                        placeholder="0"
                        value={interestRate}
                        onChange={e => setInterestRate(e.target.value === '' ? '' : Number(e.target.value))}
                        style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--emerald)' }}>VADE BİTİŞ TARİHİ *</label>
                      <input
                        type="date"
                        required
                        value={maturityDate}
                        onChange={e => setMaturityDate(e.target.value)}
                        style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                      />
                    </div>

                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--emerald)' }}>FAİZ TİPİ</label>
                      <select
                        value={interestType}
                        onChange={e => setInterestType(e.target.value)}
                        style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                      >
                        <option value="simple">Basit Faiz</option>
                        <option value="compound">Bileşik Faiz</option>
                      </select>
                    </div>
                  </div>

                  {!editingAcc && (
                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--emerald)' }}>PARANIN ÇEKİLECEĞİ VADESİZ HESAP *</label>
                      <select
                        value={depositedAccId}
                        onChange={e => setDepositedAccId(e.target.value)}
                        style={{ width: '100%', padding: '10px 12px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                        required
                      >
                        <option value="">-- Bir Vadesiz Hesap Seçin --</option>
                        {accounts.filter(a => a.type === 'bank' || a.type === 'cash').map(a => (
                          <option key={a.id} value={a.id}>🏦 {a.name} (Bakiye: {formatMoney(a.balance, a.currency)})</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {type !== 'loan' && type !== 'time_deposit' && (
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    {type === 'credit_card' ? 'GÜNCEL EKSTRE BORCU (₺)' : 'BAKİYE / VARLIK (₺)'}
                  </label>
                  <input
                    type="number"
                    placeholder="0"
                    value={balance}
                    onChange={e => setBalance(e.target.value === '' ? '' : Number(e.target.value))}
                    style={{ width: '100%', padding: '10px 12px', fontSize: '14px', fontWeight: 700, border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px' }}
                  />
                </div>
              )}

              {type === 'credit_card' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {Number(balance) > Number(creditLimit) && Number(creditLimit) > 0 && (
                    <div style={{ background: 'var(--amber-bg)', border: '1px solid color-mix(in oklab, var(--amber) 35%, transparent)', color: 'var(--amber)', padding: '10px 12px', borderRadius: '8px', fontSize: '11px', fontWeight: 700 }}>
                      ⚠️ Kart Limiti Aşıldı (₺{(Number(balance) - Number(creditLimit)).toLocaleString('tr-TR')} Aşım). Faiz yansıması veya aşım izni nedeniyle borç kart limitini aşmış görünüyor.
                    </div>
                  )}

                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>KART LİMİTİ (₺)</label>
                    <input
                      type="number"
                      placeholder="0"
                      value={creditLimit}
                      onChange={e => setCreditLimit(e.target.value === '' ? '' : Number(e.target.value))}
                      style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px' }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>✂️ HESAP KESİM GÜNÜ</label>
                      <input
                        type="number"
                        min={1} max={31}
                        placeholder="Gün"
                        value={cutoffDay}
                        onChange={e => setCutoffDay(e.target.value === '' ? '' : Number(e.target.value))}
                        style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px' }}
                      />
                    </div>

                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>📅 SON ÖDEME GÜNÜ</label>
                      <input
                        type="number"
                        min={1} max={31}
                        placeholder="Gün"
                        value={dueDay}
                        onChange={e => setDueDay(e.target.value === '' ? '' : Number(e.target.value))}
                        style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px' }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>📈 AKDİ FAİZ ORANI (%/AY)</label>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="4.25"
                        value={interestRateContractual}
                        onChange={e => setInterestRateContractual(e.target.value === '' ? '' : Number(e.target.value))}
                        style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px' }}
                      />
                    </div>

                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>🚨 GECİKME FAİZİ ORANI (%/AY)</label>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="4.55"
                        value={interestRateLate}
                        onChange={e => setInterestRateLate(e.target.value === '' ? '' : Number(e.target.value))}
                        style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px' }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Hesap Sahibi & Aile Paylaşım Seçimi */}
              <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    👤 HESAP SAHİBİ *
                  </label>
                  <select
                    value={ownerUserId}
                    onChange={e => {
                      const val = e.target.value;
                      setOwnerUserId(val);
                      if (val === 'joint') {
                        setIsFamilyShared(true);
                      }
                    }}
                    style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
                  >
                    {familyMembers && familyMembers.length > 0 ? (
                      <>
                        {familyMembers.filter(m => m.user_id).map(m => (
                          <option key={m.user_id} value={m.user_id!}>
                            {m.avatar} {m.name} {m.is_current_user ? '(Ben)' : ''}
                          </option>
                        ))}
                        <option value="joint">👥 Ortak Aile Hesabı (Tüm Aile)</option>
                      </>
                    ) : (
                      <>
                        <option value="">👤 Kendim</option>
                        <option value="joint">👥 Ortak Aile Hesabı</option>
                      </>
                    )}
                  </select>
                </div>

                <div style={{ paddingTop: '4px' }}>
                  <ScopeToggle
                    isShared={ownerUserId === 'joint' ? true : isFamilyShared}
                    onChange={setIsFamilyShared}
                    disabled={ownerUserId === 'joint'}
                    sharedDescription={ownerUserId === 'joint' ? 'Ortak aile hesabı her zaman tüm aileyle paylaşılır' : 'Aile bütçesinde paylaşılır'}
                    personalDescription="Yalnızca size özel hesap"
                    compact
                  />
                </div>
              </div>

              <div
                className="modal-sticky-footer"
                style={{
                  position: 'sticky',
                  bottom: 0,
                  background: 'var(--surface)',
                  paddingTop: '12px',
                  paddingBottom: '4px',
                  marginTop: '4px',
                  borderTop: '1px solid var(--border)',
                  zIndex: 10
                }}
              >
                {errorMsg && (
                  <div style={{ background: 'var(--rose-bg)', border: '1px solid color-mix(in oklab, var(--rose) 35%, transparent)', color: 'var(--rose)', padding: '10px 12px', borderRadius: '8px', fontSize: '12px', fontWeight: 700, marginBottom: '10px' }}>
                    {errorMsg}
                  </div>
                )}
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="btn-subtle"
                    style={{ flex: 1, padding: '10px', fontSize: '13px', fontWeight: 600 }}
                  >
                    İptal
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="btn-primary"
                    style={{ flex: 2, padding: '10px', fontSize: '13px', fontWeight: 700 }}
                  >
                    {saving ? 'Kaydediliyor...' : editingAcc ? 'Güncelle' : 'Kaydet'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Vadeli Mevduat Kapatma Modalı */}
      {/* Bakiye Mutabakat Modalı */}
      <ReconcileModal
        isOpen={isReconcileModalOpen}
        account={reconcileAcc}
        onClose={() => setIsReconcileModalOpen(false)}
        onSuccess={(msg) => {
          if (onUpdate) onUpdate(msg);
        }}
      />

      <TimeDepositCloseModal
        isOpen={isCloseModalOpen}
        onClose={() => setIsCloseModalOpen(false)}
        accountId={selectedCloseAccountId}
        accounts={accounts}
        onSuccess={(msg) => {
          if (onUpdate) onUpdate(msg);
        }}
      />

      <LoanAmortizationModal
        isOpen={Boolean(loanModalAcc)}
        account={loanModalAcc}
        onClose={() => setLoanModalAcc(null)}
      />
    </div>
  );
}
