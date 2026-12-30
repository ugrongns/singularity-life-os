'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Wallet, TrendingUp, TrendingDown, ArrowUpRight, ShieldCheck, Sparkles, Eye, EyeOff } from 'lucide-react';

interface HeroNetWorthBentoCardProps {
  netWorthData?: {
    TRY: number;
    USD: number;
    EUR: number;
    GBP: number;
    GOLD_GRAM: string | number;
    BTC: string | number;
    breakdown?: {
      cashAndBanks: number;
      investmentsAndBES: number;
      realEstate: number;
      debts: number;
    };
  } | null;
  monthlySummary?: {
    totalIncome: number;
    totalExpense: number;
    budgetScore?: number | { score: number; grade: string; breakdown?: Record<string, unknown> };
    maxAllowedCap?: number;
    totalBudgetLimit?: number;
  } | null;
  marketRates?: {
    USD_TRY: number;
    EUR_TRY: number;
    GOLD_GRAM_TRY: number;
    BTC_TRY?: number;
  } | null;
  compact?: boolean;
}

type CurrencyType = 'TRY' | 'USD' | 'EUR' | 'GOLD';

export default function HeroNetWorthBentoCard({
  netWorthData,
  monthlySummary,
  marketRates,
  compact = false
}: HeroNetWorthBentoCardProps) {
  const [currency, setCurrency] = useState<CurrencyType>('TRY');
  const [isMasked, setIsMasked] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsMasked(localStorage.getItem('singularity_mask_finance') === 'true');
    }
  }, []);

  const toggleMask = () => {
    setIsMasked((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem('singularity_mask_finance', String(next));
      }
      return next;
    });
  };

  const rawTRY = netWorthData?.TRY ?? 0;
  const cashAssetsTRY = netWorthData?.breakdown?.cashAndBanks ?? 0;
  const investmentsTRY = netWorthData?.breakdown?.investmentsAndBES ?? 0;
  const realEstateTRY = netWorthData?.breakdown?.realEstate ?? 0;
  const totalAssetsTRY = cashAssetsTRY + investmentsTRY + realEstateTRY;
  const debtsTRY = netWorthData?.breakdown?.debts ?? 0;

  // Kur çevrimleri (Yalnızca canlı piyasa kurları; yoksa 0)
  const usdRate = marketRates?.USD_TRY || 0;
  const eurRate = marketRates?.EUR_TRY || 0;
  const goldRate = marketRates?.GOLD_GRAM_TRY || 0;

  let displayNetWorth = '';
  let currencySymbol = '₺';
  let currencyLabel = 'Türk Lirası';

  if (currency === 'TRY') {
    displayNetWorth = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(rawTRY);
    currencySymbol = '₺';
    currencyLabel = 'Türk Lirası';
  } else if (currency === 'USD') {
    const val = usdRate > 0 ? Math.round(rawTRY / usdRate) : 0;
    displayNetWorth = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(val);
    currencySymbol = '$';
    currencyLabel = `USD (Kur: ${usdRate.toFixed(2)} ₺)`;
  } else if (currency === 'EUR') {
    const val = eurRate > 0 ? Math.round(rawTRY / eurRate) : 0;
    displayNetWorth = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(val);
    currencySymbol = '€';
    currencyLabel = `EUR (Kur: ${eurRate.toFixed(2)} ₺)`;
  } else if (currency === 'GOLD') {
    const val = goldRate > 0 ? (rawTRY / goldRate).toFixed(1) : '0';
    displayNetWorth = val;
    currencySymbol = 'Gr';
    currencyLabel = `Gram Altın (${goldRate.toLocaleString('tr-TR')} ₺/Gr)`;
  }

  // Varlık / Borç Oranı
  const totalVolume = totalAssetsTRY + debtsTRY;
  const assetRatio = totalVolume > 0 ? Math.round((totalAssetsTRY / totalVolume) * 100) : 0;
  const debtRatio = totalVolume > 0 ? 100 - assetRatio : 0;

  // KPI Hesaplamaları
  const income = monthlySummary?.totalIncome ?? 0;
  const expense = monthlySummary?.totalExpense ?? 0;
  const netCashFlow = income - expense;
  const rawBudgetScore = monthlySummary?.budgetScore;
  const scoreValue = typeof rawBudgetScore === 'object' && rawBudgetScore !== null
    ? (rawBudgetScore.score ?? 0)
    : (typeof rawBudgetScore === 'number' ? rawBudgetScore : 0);

  // Günlük Harcama Limiti (Ayın kalan günlerine göre)
  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysRemaining = Math.max(daysInMonth - now.getDate() + 1, 1);
  const remainingBudget = Math.max((monthlySummary?.totalBudgetLimit || income || 0) - expense, 0);
  const dailyBudgetGuideline = Math.round(remainingBudget / daysRemaining);

  return (
    <div
      className="card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: compact ? '14px' : '20px',
        padding: compact ? '18px 20px' : undefined,
        height: '100%',
        minHeight: compact ? 'auto' : '260px',
        position: 'relative',
        overflow: 'hidden'
      }}
    >
      {/* Üst Bar: Başlık, Çoklu Döviz Toggle & Detay Butonu */}
      <div className="card-header-block" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div className="icon-badge icon-badge-emerald">
            <Wallet size={18} strokeWidth={1.75} />
          </div>
          <div>
            <div style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.6px', color: 'var(--text-muted)' }}>
              Executive Finans Komuta
            </div>
            <h2 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-main)', margin: 0 }}>
              Konsolide Net Servet
            </h2>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {/* Döviz Geçiş Hapları */}
          <div
            style={{
              display: 'inline-flex',
              padding: '3px',
              background: 'var(--surface-subtle)',
              borderRadius: 'var(--radius-full)',
              border: '1px solid var(--border)'
            }}
          >
            {(['TRY', 'USD', 'EUR', 'GOLD'] as CurrencyType[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCurrency(c)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 'var(--radius-full)',
                  border: 'none',
                  background: currency === c ? 'var(--blue)' : 'transparent',
                  color: currency === c ? '#FFFFFF' : 'var(--text-muted)',
                  fontSize: '11px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
              >
                {c === 'GOLD' ? 'ALTIN' : c}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={toggleMask}
            aria-label={isMasked ? 'Finans tutarlarını göster' : 'Finans tutarlarını gizle'}
            title={isMasked ? 'Tutarları Göster' : 'Tutarları Maskele (Mahremiyet)'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '28px',
              height: '28px',
              borderRadius: 'var(--radius-full)',
              background: isMasked ? 'rgba(99, 102, 241, 0.14)' : 'var(--surface-subtle)',
              border: `1px solid ${isMasked ? 'rgba(99, 102, 241, 0.35)' : 'var(--border)'}`,
              color: isMasked ? 'var(--indigo)' : 'var(--text-muted)',
              cursor: 'pointer',
              flexShrink: 0
            }}
          >
            {isMasked ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>

          <Link
            href="/budget"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              height: '28px',
              padding: '0 10px',
              borderRadius: 'var(--radius-full)',
              background: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              color: 'var(--text-main)',
              fontSize: '11px',
              fontWeight: 700,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
              boxSizing: 'border-box',
              flexShrink: 0
            }}
            title="Bütçe & Varlık Detayları"
          >
            <span>Detay</span>
            <ArrowUpRight size={13} strokeWidth={2} />
          </Link>
        </div>
      </div>

      {/* Net Worth Tutar & Kur Bilgisi */}
      <div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
          <span
            className="tabular-nums currency-nowrap"
            style={{
              fontSize: compact ? 'clamp(22px, 2.8vw, 28px)' : 'clamp(28px, 4vw, 40px)',
              fontWeight: 900,
              letterSpacing: '-1px',
              color: rawTRY >= 0 ? 'var(--text-main)' : 'var(--rose)'
            }}
          >
            {isMasked
              ? `•••••• ${currencySymbol}`
              : currency === 'GOLD'
                ? `${displayNetWorth} ${currencySymbol}`
                : `${currencySymbol} ${displayNetWorth}`}
          </span>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
            {currencyLabel}
          </span>
        </div>

        {/* Varlık & Borç Dağılım Çubuğu */}
        <div style={{ marginTop: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', fontWeight: 700, marginBottom: '6px' }}>
            <span style={{ color: 'var(--emerald)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--emerald)', display: 'inline-block' }} />
              Varlık: {isMasked ? '•••••• ₺' : `${totalAssetsTRY.toLocaleString('tr-TR')} ₺`} (%{assetRatio})
            </span>
            <span style={{ color: 'var(--rose)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--rose)', display: 'inline-block' }} />
              Borç: {isMasked ? '•••••• ₺' : `${debtsTRY.toLocaleString('tr-TR')} ₺`} (%{debtRatio})
            </span>
          </div>
          <div
            style={{
              width: '100%',
              height: '8px',
              borderRadius: 'var(--radius-full)',
              background: totalVolume > 0 ? 'rgba(244, 63, 94, 0.25)' : 'var(--border)',
              overflow: 'hidden',
              display: 'flex'
            }}
          >
            {totalVolume > 0 ? (
              <>
                <div
                  style={{
                    width: `${assetRatio}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #10B981, #059669)',
                    transition: 'width 0.4s ease'
                  }}
                />
                <div
                  style={{
                    width: `${debtRatio}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #F43F5E, #E11D48)',
                    transition: 'width 0.4s ease'
                  }}
                />
              </>
            ) : (
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  background: 'var(--surface-subtle)'
                }}
              />
            )}
          </div>
        </div>
      </div>

      {/* Alt Bölüm: 3 Mini Hızlı FinTech KPI'ı */}
      <div className="networth-kpi-grid">
        {/* KPI 1: Aylık Net Nakit Akışı */}
        <div
          style={{
            padding: '10px 12px',
            background: 'var(--surface-subtle)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border)',
            minWidth: 0
          }}
        >
          <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '2px' }}>
            Aylık Nakit Akışı
          </div>
          <div
            className="tabular-nums currency-nowrap"
            style={{
              fontSize: '14px',
              fontWeight: 800,
              color: netCashFlow >= 0 ? 'var(--emerald)' : 'var(--rose)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}
          >
            {netCashFlow >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
            <span>{isMasked ? '•••• ₺' : `${netCashFlow >= 0 ? '+' : ''}${netCashFlow.toLocaleString('tr-TR')} ₺`}</span>
          </div>
        </div>

        {/* KPI 2: Bütçe Skoru (50/30/20) */}
        <div
          style={{
            padding: '10px 12px',
            background: 'var(--surface-subtle)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border)',
            minWidth: 0
          }}
        >
          <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '2px' }}>
            50/30/20 Bütçe Skoru
          </div>
          <div
            className="tabular-nums"
            style={{
              fontSize: '14px',
              fontWeight: 800,
              color: scoreValue >= 75 ? 'var(--emerald)' : scoreValue >= 50 ? 'var(--amber)' : 'var(--rose)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}
          >
            <ShieldCheck size={14} />
            <span>%{scoreValue} {scoreValue >= 75 ? 'Mükemmel' : scoreValue >= 50 ? 'Dengeli' : 'Geliştirilmeli'}</span>
          </div>
        </div>

        {/* KPI 3: Kalan Günlük Rehber Bütçe */}
        <div
          className="networth-kpi-highlight"
          style={{
            padding: '10px 12px',
            background: 'var(--surface-subtle)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border)',
            minWidth: 0
          }}
        >
          <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '2px' }}>
            Günlük Harcama Limiti
          </div>
          <div
            className="tabular-nums currency-nowrap"
            style={{
              fontSize: '14px',
              fontWeight: 800,
              color: 'var(--blue)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}
          >
            <Sparkles size={14} />
            <span>{isMasked ? '•••• ₺ / gün' : `${dailyBudgetGuideline.toLocaleString('tr-TR')} ₺ / gün`}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
