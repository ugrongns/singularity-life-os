'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ShoppingCart, Plus, CheckCircle2, Circle, ArrowUpRight } from 'lucide-react';

interface ShoppingListWidgetCardProps {
  shoppingData?: {
    unchecked?: Array<{ id: string; name: string; quantity?: string | number; unit?: string; estimated_price?: number; category?: string }>;
    summary?: { remaining?: number; total?: number; remainingEstimated?: number };
  } | null;
  onRefreshShopping: () => Promise<void> | void;
  onNotify: (msg: string) => void;
}

export default function ShoppingListWidgetCard({
  shoppingData,
  onRefreshShopping,
  onNotify
}: ShoppingListWidgetCardProps) {
  const [newItemName, setNewItemName] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const unchecked = Array.isArray(shoppingData?.unchecked) ? shoppingData.unchecked : [];
  const remainingCount = shoppingData?.summary?.remaining ?? unchecked.length;
  const remainingEst = Number(shoppingData?.summary?.remainingEstimated || 0);

  const handleToggleItem = async (itemId: string) => {
    if (busyId) return;
    setBusyId(itemId);
    try {
      const res = await fetch('/api/shopping-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle', id: itemId })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        onNotify('🛒 Ürün işaretlendi.');
        await onRefreshShopping();
      } else {
        onNotify(json.error || 'Ürün güncellenemedi.');
      }
    } catch {
      onNotify('Bağlantı hatası oluştu.');
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newItemName.trim();
    if (!trimmed || adding) return;
    setAdding(true);
    try {
      const res = await fetch('/api/shopping-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add', name: trimmed, quantity: 1, unit: 'Adet', category: 'Market' })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setNewItemName('');
        onNotify(`🛒 "${trimmed}" listeye eklendi.`);
        await onRefreshShopping();
      } else {
        onNotify(json.error || 'Ürün eklenemedi.');
      }
    } catch {
      onNotify('Ürün eklenirken hata oluştu.');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="card" style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: '12px', padding: '18px 20px' }}>
      <div className="card-header-block" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div className="icon-badge icon-badge-amber">
            <ShoppingCart size={18} strokeWidth={1.75} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              Market Sepeti
            </h2>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {remainingCount} bekleyen {remainingEst > 0 ? `• ~${remainingEst.toLocaleString('tr-TR')} ₺` : ''}
            </div>
          </div>
        </div>
        <Link
          href="/shopping"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3px',
            fontSize: '11px',
            fontWeight: 700,
            color: 'var(--amber)',
            textDecoration: 'none',
            whiteSpace: 'nowrap'
          }}
        >
          <span>Liste</span>
          <ArrowUpRight size={13} />
        </Link>
      </div>

      {unchecked.length === 0 ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--surface-subtle)',
            border: '1px dashed var(--border)',
            fontSize: '12px',
            color: 'var(--text-muted)',
            textAlign: 'center'
          }}
        >
          Alışveriş listesinde bekleyen ürün yok.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1 }}>
          {unchecked.slice(0, 6).map((item) => {
            const isBusy = busyId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={isBusy}
                onClick={() => void handleToggleItem(item.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  padding: '7px 10px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--surface-subtle)',
                  color: 'var(--text-main)',
                  cursor: isBusy ? 'wait' : 'pointer',
                  textAlign: 'left',
                  opacity: isBusy ? 0.6 : 1
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                  {isBusy ? (
                    <CheckCircle2 size={15} style={{ color: 'var(--emerald)', flexShrink: 0 }} />
                  ) : (
                    <Circle size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                  )}
                  <span style={{ fontSize: '12px', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.name}
                  </span>
                </div>
                {(item.quantity || item.estimated_price) && (
                  <span className="tabular-nums" style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {item.quantity ? `${item.quantity} ${item.unit || ''}`.trim() : ''}
                    {item.estimated_price ? ` • ${Number(item.estimated_price).toLocaleString('tr-TR')} ₺` : ''}
                  </span>
                )}
              </button>
            );
          })}
          {unchecked.length > 6 && (
            <Link href="/shopping" style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'center', textDecoration: 'none' }}>
              +{unchecked.length - 6} ürün daha →
            </Link>
          )}
        </div>
      )}

      {/* Satır İçi Hızlı Ürün Ekleme */}
      <form autoComplete="off"
        onSubmit={handleQuickAdd}
        style={{ display: 'flex', gap: '6px', paddingTop: '8px', borderTop: '1px solid var(--border)' }}
      >
        <input
          type="text"
          value={newItemName}
          onChange={(e) => setNewItemName(e.target.value)}
          placeholder="Hızlı ürün ekle..."
          aria-label="Markete hızlı ürün ekle"
          disabled={adding}
          style={{
            flex: 1,
            minWidth: 0,
            padding: '6px 10px',
            fontSize: '12px',
            borderRadius: '8px',
            border: '1px solid var(--border)',
            background: 'var(--surface)',
            color: 'var(--text-main)'
          }}
        />
        <button
          type="submit"
          disabled={adding || !newItemName.trim()}
          style={{
            padding: '6px 10px',
            borderRadius: '8px',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            background: 'rgba(245, 158, 11, 0.14)',
            color: 'var(--amber)',
            fontSize: '11px',
            fontWeight: 800,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            cursor: adding || !newItemName.trim() ? 'not-allowed' : 'pointer',
            opacity: !newItemName.trim() ? 0.6 : 1,
            whiteSpace: 'nowrap'
          }}
        >
          <Plus size={13} />
          <span>Ekle</span>
        </button>
      </form>
    </div>
  );
}
