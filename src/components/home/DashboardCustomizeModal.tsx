'use client';

import React, { useState, useEffect } from 'react';
import { X, ArrowUp, ArrowDown, RotateCcw, Check, SlidersHorizontal } from 'lucide-react';
import {
  buildLayoutFromPreset,
  DASHBOARD_PRESETS,
  DashboardColSpan,
  DashboardWidgetConfig,
  DEFAULT_DASHBOARD_LAYOUT,
  WIDGET_CATALOG_MAP
} from '@/lib/dashboard-widgets';

interface DashboardCustomizeModalProps {
  isOpen: boolean;
  currentLayout: DashboardWidgetConfig[];
  onClose: () => void;
  onSave: (nextLayout: DashboardWidgetConfig[]) => Promise<boolean | void>;
}

const SPAN_LABELS: Record<DashboardColSpan, string> = {
  4: '1/3',
  6: '1/2',
  8: '2/3',
  12: 'Tam'
};

export default function DashboardCustomizeModal({
  isOpen,
  currentLayout,
  onClose,
  onSave
}: DashboardCustomizeModalProps) {
  const [draft, setDraft] = useState<DashboardWidgetConfig[]>(currentLayout);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraft(currentLayout.map((item) => ({ ...item })));
      setSaveError(null);
    }
  }, [isOpen, currentLayout]);

  if (!isOpen) return null;

  const enabledCount = draft.filter((w) => w.enabled).length;

  const toggleWidget = (index: number) => {
    setDraft((prev) => {
      const next = prev.map((item, idx) =>
        idx === index ? { ...item, enabled: !item.enabled } : item
      );
      if (!next.some((w) => w.enabled)) return prev;
      return next;
    });
  };

  const moveWidget = (index: number, direction: -1 | 1) => {
    setDraft((prev) => {
      const targetIdx = index + direction;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  };

  const setWidgetSpan = (index: number, colSpan: DashboardColSpan) => {
    setDraft((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, colSpan } : item))
    );
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const ok = await onSave(draft);
      if (ok !== false) {
        onClose();
      } else {
        setSaveError('Düzen kaydedilemedi. Taslağınız korundu, lütfen tekrar deneyin.');
      }
    } catch {
      setSaveError('Sunucuya bağlanılamadı. Taslağınız korundu, lütfen tekrar deneyin.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      onClick={onClose}
      style={{ zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
    >
      <div
        className="card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Ana Sayfa Kokpitini Düzenle"
        style={{
          width: '100%',
          maxWidth: '640px',
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          padding: '20px',
          overflow: 'hidden'
        }}
      >
        {/* Başlık */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', borderBottom: '1px solid var(--border)', paddingBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div className="icon-badge icon-badge-indigo">
              <SlidersHorizontal size={18} />
            </div>
            <div>
              <h2 style={{ fontSize: '16px', fontWeight: 900, margin: 0, color: 'var(--text-main)' }}>
                Ana Sayfa Kokpitini Düzenle
              </h2>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {enabledCount} aktif kart • Kapalı kartların verisi sunucudan çekilmez
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="modal-close-btn"
            aria-label="Kapat"
            style={{ width: '32px', height: '32px', minWidth: '32px', minHeight: '32px' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Hazır Şablonlar */}
        <div>
          <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '6px' }}>
            Hazır Kokpit Şablonları
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '8px' }}>
            {DASHBOARD_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setDraft(buildLayoutFromPreset(preset.id))}
                style={{
                  padding: '8px 10px',
                  borderRadius: '9px',
                  border: '1px solid var(--border)',
                  background: 'var(--surface-subtle)',
                  textAlign: 'left',
                  cursor: 'pointer'
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)' }}>
                  {preset.label}
                </div>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px', lineHeight: 1.3 }}>
                  {preset.description}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Kart Listesi */}
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', paddingRight: '2px' }}>
          {draft.map((item, idx) => {
            const meta = WIDGET_CATALOG_MAP[item.id];
            if (!meta) return null;
            return (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: `1px solid ${item.enabled ? 'rgba(16, 185, 129, 0.35)' : 'var(--border)'}`,
                  background: item.enabled ? 'rgba(16, 185, 129, 0.05)' : 'var(--surface-subtle)',
                  opacity: item.enabled ? 1 : 0.72
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 220px', minWidth: 0 }}>
                  <input
                    type="checkbox"
                    checked={item.enabled}
                    onChange={() => toggleWidget(idx)}
                    aria-label={`${meta.title} kartını aç veya kapat`}
                    style={{ width: '16px', height: '16px', accentColor: '#10B981', cursor: 'pointer', flexShrink: 0 }}
                  />
                  <span style={{ fontSize: '18px', flexShrink: 0 }}>{meta.icon}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)' }}>
                      {meta.title}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {meta.description}
                    </div>
                  </div>
                </div>

                {/* Boyut & Sıralama Kontrolleri */}
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                  {item.enabled && (
                    <div
                      style={{
                        display: 'inline-flex',
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        borderRadius: '7px',
                        padding: '2px',
                        gap: '2px'
                      }}
                    >
                      {meta.allowedColSpans.map((span) => (
                        <button
                          key={span}
                          type="button"
                          onClick={() => setWidgetSpan(idx, span)}
                          style={{
                            padding: '3px 7px',
                            fontSize: '10px',
                            fontWeight: 800,
                            borderRadius: '5px',
                            border: 'none',
                            cursor: 'pointer',
                            background: item.colSpan === span ? 'var(--blue)' : 'transparent',
                            color: item.colSpan === span ? '#FFFFFF' : 'var(--text-muted)'
                          }}
                        >
                          {SPAN_LABELS[span]}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveWidget(idx, -1)}
                    aria-label={`${meta.title} kartını yukarı taşı`}
                    style={{
                      width: '26px',
                      height: '26px',
                      borderRadius: '6px',
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      color: idx === 0 ? 'var(--border)' : 'var(--text-main)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: idx === 0 ? 'not-allowed' : 'pointer'
                    }}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    disabled={idx === draft.length - 1}
                    onClick={() => moveWidget(idx, 1)}
                    aria-label={`${meta.title} kartını aşağı taşı`}
                    style={{
                      width: '26px',
                      height: '26px',
                      borderRadius: '6px',
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      color: idx === draft.length - 1 ? 'var(--border)' : 'var(--text-main)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: idx === draft.length - 1 ? 'not-allowed' : 'pointer'
                    }}
                  >
                    <ArrowDown size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Hata Bildirimi (Taslak Korunur) */}
        {saveError && (
          <div
            role="alert"
            style={{
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid rgba(244, 63, 94, 0.4)',
              background: 'rgba(244, 63, 94, 0.1)',
              color: 'var(--rose)',
              fontSize: '12px',
              fontWeight: 700
            }}
          >
            ⚠️ {saveError}
          </div>
        )}

        {/* Alt Aksiyonlar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', borderTop: '1px solid var(--border)', paddingTop: '12px' }}>
          <button
            type="button"
            onClick={() => setDraft(DEFAULT_DASHBOARD_LAYOUT.map((w) => ({ ...w })))}
            className="btn-subtle"
            style={{ padding: '7px 12px', fontSize: '12px', fontWeight: 700, borderRadius: '8px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
          >
            <RotateCcw size={13} />
            <span>Varsayılana Sıfırla</span>
          </button>

          <div style={{ display: 'inline-flex', gap: '8px' }}>
            <button
              type="button"
              onClick={onClose}
              className="btn-subtle"
              style={{ padding: '8px 14px', fontSize: '12px', fontWeight: 700, borderRadius: '8px' }}
            >
              İptal
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="btn-primary"
              style={{ width: 'auto', marginTop: 0, padding: '8px 16px', fontSize: '12px', fontWeight: 800, borderRadius: '8px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              <Check size={14} />
              <span>{saving ? 'Kaydediliyor...' : 'Düzeni Kaydet'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
