'use client';

import React from 'react';
import { calculateDaysOverdue, formatDateSafe } from '@/lib/financial-utils';

interface Account {
  id: string;
  name: string;
  type: string;
  balance: number;
  credit_limit?: number;
  due_day?: number;
  cutoff_day?: number;
  interest_rate_contractual?: number;
  interest_rate_late?: number;
  overdraft_limit?: number;
  currency: string;
  is_overdue?: boolean;
  overdue_amount?: number;
  days_overdue?: number;
  estimated_late_interest?: number;
  next_due_date?: string;
  days_until_due?: number;
  current_cycle_spending?: number;
  closed_statement_debt?: number;
  closed_due_date?: string;
  active_due_date?: string;
}

interface BudgetRiskCardProps {
  accounts: Account[];
  onUpdate?: () => void;
  onOpenCardStatement?: (accId: string) => void;
  onOpenTransfer?: (cardId?: string) => void;
}

export const BudgetRiskCard: React.FC<BudgetRiskCardProps> = ({
  accounts,
  onOpenCardStatement,
  onOpenTransfer
}) => {
  const today = new Date();
  const currentDay = today.getDate();

  // 1. Gecikmedeki Kredi Kartları
  const overdueCards = accounts.filter(acc => {
    if (acc.type !== 'credit_card' || acc.balance <= 0) return false;
    if (typeof acc.is_overdue === 'boolean') {
      return acc.is_overdue && (acc.overdue_amount || 0) > 0;
    }
    return false;
  }).map(acc => {
    const overdueAmount = acc.overdue_amount ?? acc.balance;
    const daysOverdue = acc.days_overdue ?? calculateDaysOverdue(acc.due_day || 1, today);
    const lateRatePercent = acc.interest_rate_late || 4.55;
    const dailyRate = (lateRatePercent / 100) / 30;
    const estimatedInterest = acc.estimated_late_interest ?? Math.round(overdueAmount * dailyRate * daysOverdue);
    return {
      ...acc,
      overdueAmount,
      daysOverdue,
      lateRatePercent,
      estimatedInterest
    };
  });

  // 2. Yaklaşan Son Ödemesi Olan Kartlar (Gecikmede olmayan, kesilmiş ekstre borcu bulunan ve önümüzdeki 15 gün içinde vadesi gelen kartlar)
  const upcomingCards = accounts.filter(acc => {
    if (acc.type !== 'credit_card' || acc.balance <= 0) return false;
    // Gecikmede olanları tekrar sayma
    if (acc.is_overdue) return false;
    if (!acc.due_day) return false;

    if (typeof acc.closed_statement_debt === 'number') {
      if (acc.closed_statement_debt <= 0) return false;
      const daysDiff = typeof acc.days_until_due === 'number' ? acc.days_until_due : 999;
      return daysDiff >= 0 && daysDiff <= 15;
    }

    if (typeof acc.days_until_due === 'number') {
      return acc.days_until_due >= 0 && acc.days_until_due <= 15;
    }

    const daysInCurrentMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    const effectiveDueDay = Math.min(acc.due_day, daysInCurrentMonth);
    let daysDiff = effectiveDueDay - currentDay;
    if (daysDiff < 0) {
      // Gelecek ayın son ödeme günü
      const daysInNextMonth = new Date(today.getFullYear(), today.getMonth() + 2, 0).getDate();
      const nextDueDay = Math.min(acc.due_day, daysInNextMonth);
      daysDiff = (daysInCurrentMonth - currentDay) + nextDueDay;
    }
    return daysDiff >= 0 && daysDiff <= 15;
  }).map(acc => {
    let daysDiff = typeof acc.days_until_due === 'number' ? acc.days_until_due : 0;
    if (typeof acc.days_until_due !== 'number') {
      const daysInCurrentMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
      const effectiveDueDay = Math.min(acc.due_day || currentDay, daysInCurrentMonth);
      daysDiff = effectiveDueDay - currentDay;
      if (daysDiff < 0) {
        const daysInNextMonth = new Date(today.getFullYear(), today.getMonth() + 2, 0).getDate();
        const nextDueDay = Math.min(acc.due_day || 0, daysInNextMonth);
        daysDiff = (daysInCurrentMonth - currentDay) + nextDueDay;
      }
    }
    const statementAmount = typeof acc.closed_statement_debt === 'number' && acc.closed_statement_debt > 0
      ? acc.closed_statement_debt
      : acc.balance;
    return {
      ...acc,
      daysUntilDue: daysDiff,
      statementAmount
    };
  }).sort((a, b) => a.daysUntilDue - b.daysUntilDue);

  // 3. Kullanılan KMH (Ek Hesaplar)
  const usedKmhAccounts = accounts.filter(acc => {
    return acc.type === 'kmh' && acc.balance < 0;
  }).map(acc => {
    const usedAmount = Math.abs(acc.balance);
    const monthlyRatePercent = acc.interest_rate_contractual || 5.0;
    const estimatedMonthlyInterest = Math.round(usedAmount * (monthlyRatePercent / 100));
    return {
      ...acc,
      usedAmount,
      monthlyRatePercent,
      estimatedMonthlyInterest
    };
  });

  const totalRisks = overdueCards.length + usedKmhAccounts.length;
  const hasActionableItems = totalRisks > 0 || upcomingCards.length > 0;

  return (
    <div className="card" style={{ marginBottom: '20px' }}>
      <div className="card-title-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="card-title">
          <span>🚨</span>
          <span>Kredi Kartı Risk & Faiz Takip Motoru</span>
        </div>
        <span style={{
          fontSize: '11px',
          fontWeight: 800,
          padding: '3px 10px',
          borderRadius: 'var(--radius-full)',
          background: totalRisks > 0 ? 'var(--rose-bg)' : (upcomingCards.length > 0 ? 'var(--amber-bg)' : 'var(--emerald-bg)'),
          color: totalRisks > 0 ? 'var(--rose)' : (upcomingCards.length > 0 ? 'var(--amber)' : 'var(--emerald)'),
          border: `1px solid ${totalRisks > 0 ? 'color-mix(in oklab, var(--rose) 30%, transparent)' : (upcomingCards.length > 0 ? 'color-mix(in oklab, var(--amber) 30%, transparent)' : 'color-mix(in oklab, var(--emerald) 30%, transparent)')}`
        }}>
          {totalRisks > 0
            ? `● ${totalRisks} Riskli İşlem`
            : upcomingCards.length > 0
            ? `⏳ ${upcomingCards.length} Yaklaşan Ödeme`
            : '● Tüm Ödemeler Düzenli'}
        </span>
      </div>

      {!hasActionableItems ? (
        <div style={{
          background: 'var(--surface-subtle)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)',
          padding: '16px',
          textAlign: 'center',
          fontSize: '13px',
          color: 'var(--text-muted)'
        }}>
          ✨ Gecikmede kart borcu veya faiz işleyen KMH hesabı bulunmuyor. Tüm finansal akışınız güvende!
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {/* 1. Geciken Kartlar (Timeline Önceliği 1: Kritik Kırmızı) */}
          {overdueCards.map(card => (
            <div
              key={card.id}
              style={{
                background: 'var(--rose-bg)',
                border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)',
                borderLeft: '4px solid var(--rose)',
                borderRadius: 'var(--radius-lg)',
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '10px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{
                  width: '36px', height: '36px', borderRadius: '10px',
                  background: 'var(--surface)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '18px', flexShrink: 0, border: '1px solid var(--border)'
                }}>
                  💳
                </div>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '13px', color: 'var(--rose)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span>{card.name}</span>
                    <span style={{
                      fontSize: '10px',
                      fontWeight: 800,
                      background: 'var(--surface)',
                      color: 'var(--rose)',
                      border: '1px solid color-mix(in oklab, var(--rose) 35%, transparent)',
                      padding: '2px 8px',
                      borderRadius: 'var(--radius-full)'
                    }}>
                      🔴 {card.daysOverdue} Gün Gecikmede!
                    </span>
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    Son Ödeme: {card.closed_due_date ? formatDateSafe(card.closed_due_date) : `Ayın ${card.due_day}. Günü`} • Gecikme Faizi: %{card.lateRatePercent}/ay
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginLeft: 'auto' }}>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>Geciken Borç</div>
                  <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 900, color: 'var(--rose)' }}>
                    ₺{card.overdueAmount.toLocaleString('tr-TR', { minimumFractionDigits: 2 })}
                  </div>
                  <div style={{ fontSize: '10px', color: 'var(--rose)', fontWeight: 800 }}>
                    ⚡ +₺{card.estimatedInterest.toLocaleString('tr-TR')} faiz
                  </div>
                </div>

                {onOpenTransfer && (
                  <button
                    onClick={() => onOpenTransfer(card.id)}
                    title="Borcu Hemen Öde"
                    style={{
                      background: 'var(--primary)',
                      color: 'var(--primary-contrast)',
                      border: 'none',
                      padding: '7px 12px',
                      borderRadius: 'var(--radius-md)',
                      fontSize: '11px',
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      whiteSpace: 'nowrap',
                      boxShadow: 'none'
                    }}
                  >
                    <span>⚡</span>
                    <span>Hemen Öde</span>
                  </button>
                )}
              </div>
            </div>
          ))}

          {/* 2. Yaklaşan Son Ödemeli Kartlar (Timeline Önceliği 2: Amber / Countdown) */}
          {upcomingCards.map(card => {
            const isUrgent = card.daysUntilDue <= 3;
            const badgeBg = card.daysUntilDue === 0 ? 'var(--rose-bg)' : isUrgent ? 'var(--surface)' : 'var(--blue-bg)';
            const badgeColor = card.daysUntilDue === 0 ? 'var(--rose)' : isUrgent ? 'var(--amber)' : 'var(--blue)';
            const badgeBorder = card.daysUntilDue === 0
              ? 'color-mix(in oklab, var(--rose) 35%, transparent)'
              : isUrgent
              ? 'color-mix(in oklab, var(--amber) 35%, transparent)'
              : 'color-mix(in oklab, var(--blue) 30%, transparent)';

            return (
              <div
                key={card.id}
                style={{
                  background: isUrgent ? 'var(--amber-bg)' : 'var(--surface-subtle)',
                  border: `1px solid ${isUrgent ? 'color-mix(in oklab, var(--amber) 30%, transparent)' : 'var(--border)'}`,
                  borderLeft: `4px solid ${isUrgent ? 'var(--amber)' : 'var(--blue)'}`,
                  borderRadius: 'var(--radius-lg)',
                  padding: '12px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{
                    width: '36px', height: '36px', borderRadius: '10px',
                    background: 'var(--surface)', border: '1px solid var(--border)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '18px', flexShrink: 0
                  }}>
                    💳
                  </div>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '13px', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span>{card.name}</span>
                      <span style={{
                        fontSize: '10px',
                        fontWeight: 800,
                        background: badgeBg,
                        color: badgeColor,
                        border: `1px solid ${badgeBorder}`,
                        padding: '2px 8px',
                        borderRadius: 'var(--radius-full)'
                      }}>
                        {card.daysUntilDue === 0 ? '🚨 Bugün Son Gün!' : `⏳ ${card.daysUntilDue} Gün Kaldı`}
                      </span>
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      Son Ödeme: {card.next_due_date ? formatDateSafe(card.next_due_date) : `Ayın ${card.due_day}. Günü`}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginLeft: 'auto' }}>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>Ekstre Borcu</div>
                    <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 900, color: 'var(--text-main)' }}>
                      ₺{card.statementAmount.toLocaleString('tr-TR', { minimumFractionDigits: 2 })}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '4px' }}>
                    {onOpenCardStatement && (
                      <button
                        onClick={() => onOpenCardStatement(card.id)}
                        title="Ekstre Detayını İncele"
                        style={{
                          background: 'var(--surface)',
                          border: '1px solid var(--border)',
                          color: 'var(--text-main)',
                          padding: '6px 10px',
                          borderRadius: 'var(--radius-md)',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        📄 Ekstre
                      </button>
                    )}

                    {onOpenTransfer && (
                      <button
                        onClick={() => onOpenTransfer(card.id)}
                        title="Kart Borcunu Öde"
                        style={{
                          background: 'var(--primary)',
                          color: 'var(--primary-contrast)',
                          border: 'none',
                          padding: '6px 12px',
                          borderRadius: 'var(--radius-md)',
                          fontSize: '11px',
                          fontWeight: 800,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          whiteSpace: 'nowrap',
                          boxShadow: 'none'
                        }}
                      >
                        <span>Öde</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {/* 3. Kullanılan KMH Hesapları */}
          {usedKmhAccounts.map(kmh => (
            <div
              key={kmh.id}
              style={{
                background: 'var(--blue-bg)',
                border: '1px solid color-mix(in oklab, var(--blue) 30%, transparent)',
                borderLeft: '4px solid var(--blue)',
                borderRadius: 'var(--radius-lg)',
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '10px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{
                  width: '36px', height: '36px', borderRadius: '10px',
                  background: 'var(--surface)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '18px', flexShrink: 0
                }}>
                  ⚡
                </div>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '13px', color: 'var(--blue)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span>{kmh.name}</span>
                    <span style={{ fontSize: '10px', background: 'var(--surface)', border: '1px solid color-mix(in oklab, var(--blue) 30%, transparent)', color: 'var(--blue)', padding: '2px 8px', borderRadius: 'var(--radius-full)', fontWeight: 700 }}>
                      KMH Kullanılıyor
                    </span>
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    KMH Limiti: ₺{(kmh.overdraft_limit || 0).toLocaleString('tr-TR')} • Aylık Faiz: %{kmh.monthlyRatePercent}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginLeft: 'auto' }}>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>Kullanılan Bakiye</div>
                  <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 900, color: 'var(--blue)' }}>
                    ₺{kmh.usedAmount.toLocaleString('tr-TR', { minimumFractionDigits: 2 })}
                  </div>
                  <div style={{ fontSize: '10px', color: 'var(--blue)', fontWeight: 800 }}>
                    ⏳ Ay Sonu Faiz: ~₺{kmh.estimatedMonthlyInterest.toLocaleString('tr-TR')}
                  </div>
                </div>

                {onOpenTransfer && (
                  <button
                    onClick={() => onOpenTransfer(kmh.id)}
                    title="KMH Hesabına Para Aktar"
                    style={{
                      background: 'var(--primary)',
                      color: 'var(--primary-contrast)',
                      border: 'none',
                      padding: '7px 12px',
                      borderRadius: 'var(--radius-md)',
                      fontSize: '11px',
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      whiteSpace: 'nowrap',
                      boxShadow: 'none'
                    }}
                  >
                    <span>Kapat</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
