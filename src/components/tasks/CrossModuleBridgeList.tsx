'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { CrossModuleAction } from '@/lib/tasks-engine';

export interface CrossModuleBridgeListProps {
  crossModuleActions: CrossModuleAction[];
  scopedCrossModuleActions: CrossModuleAction[];
  importingActionId: string | null;
  compactPrimaryBtnStyle: React.CSSProperties;
  renderLeftAccent: (color: string) => React.ReactNode;
  onResetFilters: () => void;
  onImportAction: (action: CrossModuleAction) => void;
}

export default function CrossModuleBridgeList({
  crossModuleActions,
  scopedCrossModuleActions,
  importingActionId,
  compactPrimaryBtnStyle,
  renderLeftAccent,
  onResetFilters,
  onImportAction
}: CrossModuleBridgeListProps) {
  return (
    <div
      role="tabpanel"
      aria-labelledby="tasks-tab-bridge"
      style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
    >
      <div style={{ fontSize: '12px', color: 'var(--text-muted)', background: 'var(--surface-subtle)', padding: '10px 14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
        🌉 <strong>Modüller Arası Otomatik Görev Köprüsü:</strong> Yaklaşan faturalar, kredi kartı ekstreleri, araç muayene/kasko tarihleri ve dijital kasa evrakları otomatik tespit edilir. Tek tıkla yapılacak görevlerinize aktarabilirsiniz.
      </div>

      {scopedCrossModuleActions.length === 0 ? (
        <div className="card" style={{ padding: '36px', textAlign: 'center', color: 'var(--text-muted)' }}>
          <div style={{ fontSize: '32px', marginBottom: '8px' }}>
            {crossModuleActions.length > 0 ? '🔍' : '🎉'}
          </div>
          <div style={{ fontSize: '14px', fontWeight: 800, color: 'var(--text-main)' }}>
            {crossModuleActions.length > 0
              ? 'Seçili Filtrelerde Sistem Uyarısı Yok'
              : 'Tüm Sistem Hatırlatıcıları Güncel!'}
          </div>
          <div style={{ fontSize: '12px', marginTop: '4px' }}>
            {crossModuleActions.length > 0
              ? 'Farklı yaşam alanlarını görmek için kapsam veya alan filtresini sıfırlayabilirsiniz.'
              : 'Acil bir fatura, araç muayenesi veya evrak bitişi bulunmuyor.'}
          </div>
          {crossModuleActions.length > 0 && (
            <button
              type="button"
              onClick={onResetFilters}
              style={{
                marginTop: '12px',
                fontSize: '11px',
                fontWeight: 700,
                padding: '6px 12px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                background: 'var(--surface-subtle)',
                color: 'var(--text-main)',
                cursor: 'pointer'
              }}
            >
              Filtreleri Sıfırla
            </button>
          )}
        </div>
      ) : (
        scopedCrossModuleActions.map(action => (
          <div
            key={action.id}
            className="card"
            style={{
              position: 'relative',
              overflow: 'hidden',
              padding: '14px 16px 14px 18px',
              display: 'flex',
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px'
            }}
          >
            {renderLeftAccent(action.priority === 'critical' ? 'var(--rose)' : 'var(--amber)')}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0, flex: '1 1 220px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, color: action.priority === 'critical' ? 'var(--rose)' : 'var(--amber)' }}>
                  {action.priority === 'critical' ? '🚨 ACİL' : '⚠️ YAKLAŞAN'}
                </span>
                <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)' }}>
                  {action.title}
                </span>
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {action.subtitle}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, flexWrap: 'wrap' }}>
              <Link
                href={action.action_url}
                className="btn-subtle"
                style={{ fontSize: '11px', padding: '6px 10px', textDecoration: 'none', whiteSpace: 'nowrap' }}
              >
                <span>Modüle Git</span>
                <ArrowRight size={12} />
              </Link>
              <button
                type="button"
                disabled={importingActionId === action.id}
                onClick={() => onImportAction(action)}
                className="btn-primary"
                style={{
                  ...compactPrimaryBtnStyle,
                  fontSize: '11px',
                  padding: '6px 12px',
                  fontWeight: 800,
                  opacity: importingActionId === action.id ? 0.6 : 1
                }}
              >
                <span>{importingActionId === action.id ? '⏳ Aktarılıyor...' : '📥 Göreve Aktar'}</span>
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
