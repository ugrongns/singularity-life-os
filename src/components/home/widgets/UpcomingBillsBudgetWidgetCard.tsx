'use client';

import React from 'react';
import Link from 'next/link';
import { ReceiptText, Plus, ArrowUpRight, AlertCircle } from 'lucide-react';

interface UpcomingBillsBudgetWidgetCardProps {
  budgetData?: {
    upcomingPayments?: Array<{
      id: string;
      title: string;
      amount: number;
      days_left?: number;
      due_date?: string;
    }>;
    categories?: Array<{
      id: string;
      name: string;
      type?: string;
      monthly_budget_limit?: number;
      monthly_limit?: number;
      spent_this_month?: number;
      spent?: number;
    }>;
  } | null;
  onOpenManualExpense: () => void;
}

export default function UpcomingBillsBudgetWidgetCard({
  budgetData,
  onOpenManualExpense
}: UpcomingBillsBudgetWidgetCardProps) {
  const upcoming = Array.isArray(budgetData?.upcomingPayments)
    ? budgetData.upcomingPayments.slice(0, 4)
    : [];

  const topLimits = (Array.isArray(budgetData?.categories) ? budgetData.categories : [])
    .filter((c) => c.type !== 'income' && Number(c.monthly_budget_limit ?? c.monthly_limit ?? 0) > 0)
    .map((c) => {
      const limit = Number(c.monthly_budget_limit ?? c.monthly_limit ?? 0);
      const spent = Number(c.spent_this_month ?? c.spent ?? 0);
      const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
      return { ...c, limit, spent, pct };
    })
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 3);

  return (
    <div className="card" style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: '12px', padding: '18px 20px' }}>
      <div className="card-header-block" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div className="icon-badge icon-badge-emerald">
            <ReceiptText size={18} strokeWidth={1.75} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              Yaklaşan Ödemeler &amp; Limitler
            </h2>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              Vadesi gelen faturalar ve kategori durumu
            </div>
          </div>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={onOpenManualExpense}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '5px 9px',
              borderRadius: '8px',
              border: '1px solid color-mix(in oklab, var(--emerald) 35%, transparent)',
              background: 'var(--emerald-bg)',
              color: 'var(--emerald)',
              fontSize: '11px',
              fontWeight: 800,
              cursor: 'pointer',
              whiteSpace: 'nowrap'
            }}
          >
            <Plus size={12} />
            <span>Hızlı Gider</span>
          </button>
          <Link
            href="/budget"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textDecoration: 'none' }}
          >
            <span>Bütçe</span>
            <ArrowUpRight size={13} />
          </Link>
        </div>
      </div>

      {/* Yaklaşan Ödemeler */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
          Yaklaşan Ödemeler ({upcoming.length})
        </div>
        {upcoming.length === 0 ? (
          <div style={{ padding: '10px 12px', borderRadius: '8px', background: 'var(--surface-subtle)', border: '1px dashed var(--border)', fontSize: '12px', color: 'var(--text-muted)' }}>
            Yaklaşan acil fatura veya ödeme bulunmuyor.
          </div>
        ) : (
          upcoming.map((p) => {
            const isUrgent = p.days_left !== undefined && p.days_left <= 3;
            return (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  padding: '7px 10px',
                  borderRadius: '8px',
                  background: isUrgent ? 'var(--rose-bg)' : 'var(--surface-subtle)',
                  border: `1px solid ${isUrgent ? 'color-mix(in oklab, var(--rose) 30%, transparent)' : 'var(--border)'}`
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                  {isUrgent && <AlertCircle size={13} style={{ color: 'var(--rose)', flexShrink: 0 }} />}
                  <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.title}
                  </span>
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                  {p.days_left !== undefined && (
                    <span style={{ fontSize: '10px', fontWeight: 800, color: isUrgent ? 'var(--rose)' : 'var(--text-muted)' }}>
                      {p.days_left <= 0 ? 'Bugün' : `${p.days_left} gün`}
                    </span>
                  )}
                  <span className="tabular-nums" style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)' }}>
                    {Number(p.amount || 0).toLocaleString('tr-TR')} ₺
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* En Çok Dolan Bütçe Limitleri */}
      {topLimits.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: 'auto', paddingTop: '6px', borderTop: '1px solid var(--border)' }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Bütçe Limit Takibi
          </div>
          {topLimits.map((cat) => {
            const barColor = cat.pct >= 100 ? 'var(--rose)' : cat.pct >= 80 ? 'var(--amber)' : 'var(--emerald)';
            return (
              <div key={cat.id} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', fontWeight: 700 }}>
                  <span style={{ color: 'var(--text-main)' }}>{cat.name}</span>
                  <span className="tabular-nums" style={{ color: barColor }}>
                    {cat.spent.toLocaleString('tr-TR')} / {cat.limit.toLocaleString('tr-TR')} ₺ (%{cat.pct})
                  </span>
                </div>
                <div style={{ height: '5px', borderRadius: '999px', background: 'var(--border)', overflow: 'hidden' }}>
                  <div style={{ width: `${Math.min(100, cat.pct)}%`, height: '100%', background: barColor, borderRadius: '999px' }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
