'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Flame, Clock, Droplets, Camera, ArrowUpRight, Play, Square } from 'lucide-react';

interface NutritionFastingWidgetCardProps {
  nutritionData?: {
    summary?: {
      consumed?: { calories?: number; protein_g?: number };
      targets?: { calories?: number; protein_g?: number };
    };
  } | null;
  fastingData?: {
    isActive?: boolean;
    is_active?: boolean;
    protocol?: string;
    activeSession?: { protocol?: string } | null;
  } | null;
  waterData?: { consumed_ml?: number; target_ml?: number; percentage?: number } | null;
  onQuickWaterDelta: (deltaMl: number) => Promise<void> | void;
  onToggleFasting: (action: 'start' | 'end') => Promise<void> | void;
  onOpenFoodScan: () => void;
}

export default function NutritionFastingWidgetCard({
  nutritionData,
  fastingData,
  waterData,
  onQuickWaterDelta,
  onToggleFasting,
  onOpenFoodScan
}: NutritionFastingWidgetCardProps) {
  const [fastingBusy, setFastingBusy] = useState(false);
  const [waterBusy, setWaterBusy] = useState(false);

  const summary = nutritionData?.summary;
  const calConsumed = Math.round(Number(summary?.consumed?.calories || 0));
  const calTarget = Math.round(Number(summary?.targets?.calories || 2000));
  const calPct = calTarget > 0 ? Math.min(100, Math.round((calConsumed / calTarget) * 100)) : 0;
  const protConsumed = Math.round(Number(summary?.consumed?.protein_g || 0));
  const protTarget = Math.round(Number(summary?.targets?.protein_g || 120));

  const isFastingActive = Boolean(fastingData?.isActive || fastingData?.is_active || fastingData?.activeSession);
  const protocol = fastingData?.protocol || fastingData?.activeSession?.protocol || '16:8';

  const waterConsumed = Number(waterData?.consumed_ml ?? 0);
  const waterTarget = Number(waterData?.target_ml ?? 2500);
  const waterPct = waterTarget > 0 ? Math.min(100, Math.round((waterConsumed / waterTarget) * 100)) : 0;

  const handleFastingClick = async () => {
    if (fastingBusy) return;
    setFastingBusy(true);
    try {
      await onToggleFasting(isFastingActive ? 'end' : 'start');
    } finally {
      setFastingBusy(false);
    }
  };

  const handleWaterClick = async (delta: number) => {
    if (waterBusy) return;
    setWaterBusy(true);
    try {
      await onQuickWaterDelta(delta);
    } finally {
      setWaterBusy(false);
    }
  };

  return (
    <div className="card" style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: '12px', padding: '18px 20px' }}>
      <div className="card-header-block" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div className="icon-badge icon-badge-rose">
            <Flame size={18} strokeWidth={1.75} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              Beslenme, Oruç &amp; Su
            </h2>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              Günlük yakıt ve hidrasyon kokpiti
            </div>
          </div>
        </div>
        <Link
          href="/health?tab=nutrition"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '11px', fontWeight: 700, color: 'var(--blue)', textDecoration: 'none', whiteSpace: 'nowrap' }}
        >
          <span>Sağlık</span>
          <ArrowUpRight size={13} />
        </Link>
      </div>

      {/* Kalori & Protein + Tabak Tara */}
      <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'var(--surface-subtle)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div>
            <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 900, color: 'var(--text-main)' }}>
              {calConsumed} <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>/ {calTarget} kcal</span>
            </div>
            <div className="tabular-nums" style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              Protein: <strong style={{ color: 'var(--indigo)' }}>{protConsumed}g</strong> / {protTarget}g
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenFoodScan}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '6px 10px',
              borderRadius: '8px',
              border: '1px solid color-mix(in oklab, var(--amber) 35%, transparent)',
              background: 'var(--amber-bg)',
              color: 'var(--amber)',
              fontSize: '11px',
              fontWeight: 800,
              cursor: 'pointer',
              whiteSpace: 'nowrap'
            }}
          >
            <Camera size={13} />
            <span>Tabak Tara</span>
          </button>
        </div>
        <div style={{ height: '6px', background: 'var(--border)', borderRadius: '999px', overflow: 'hidden' }}>
          <div style={{ width: `${calPct}%`, height: '100%', background: 'var(--emerald)', borderRadius: '999px' }} />
        </div>
      </div>

      {/* Aralıklı Oruç Satırı */}
      <div
        style={{
          padding: '10px 12px',
          borderRadius: '10px',
          background: isFastingActive ? 'var(--amber-bg)' : 'var(--surface-subtle)',
          border: `1px solid ${isFastingActive ? 'color-mix(in oklab, var(--amber) 35%, transparent)' : 'var(--border)'}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
          <Clock size={15} style={{ color: isFastingActive ? 'var(--amber)' : 'var(--text-muted)', flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)' }}>
              {isFastingActive ? `Oruç Aktif (${protocol})` : 'Aralıklı Oruç Hazır'}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {isFastingActive ? 'Süre canlı olarak takip ediliyor' : 'Tek tıkla 16:8 oturumu başlat'}
            </div>
          </div>
        </div>
        <button
          type="button"
          disabled={fastingBusy}
          onClick={() => void handleFastingClick()}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '5px 10px',
            borderRadius: '7px',
            border: isFastingActive ? '1px solid color-mix(in oklab, var(--rose) 35%, transparent)' : 'none',
            background: isFastingActive ? 'var(--rose-bg)' : 'var(--primary)',
            color: isFastingActive ? 'var(--rose)' : 'var(--primary-contrast)',
            fontSize: '11px',
            fontWeight: 800,
            cursor: fastingBusy ? 'wait' : 'pointer',
            whiteSpace: 'nowrap',
            boxShadow: 'none'
          }}
        >
          {isFastingActive ? <Square size={11} /> : <Play size={11} />}
          <span>{isFastingActive ? 'Bitir' : 'Başlat'}</span>
        </button>
      </div>

      {/* Hızlı Su Satırı */}
      <div
        style={{
          marginTop: 'auto',
          padding: '10px 12px',
          borderRadius: '10px',
          background: 'var(--surface-subtle)',
          border: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', fontWeight: 800 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: 'var(--blue)' }}>
            <Droplets size={14} />
            <span>Su: {waterConsumed} / {waterTarget} ml</span>
          </span>
          <span className="tabular-nums" style={{ color: 'var(--blue)' }}>%{waterPct}</span>
        </div>
        <div style={{ display: 'flex', gap: '6px' }}>
          {waterConsumed > 0 && (
            <button
              type="button"
              disabled={waterBusy}
              onClick={() => void handleWaterClick(-250)}
              style={{ padding: '4px 8px', fontSize: '11px', fontWeight: 700, borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-muted)', cursor: 'pointer' }}
            >
              -250
            </button>
          )}
          <button
            type="button"
            disabled={waterBusy}
            onClick={() => void handleWaterClick(250)}
            style={{ flex: 1, padding: '4px 8px', fontSize: '11px', fontWeight: 800, borderRadius: '6px', border: '1px solid color-mix(in oklab, var(--blue) 30%, transparent)', background: 'var(--surface)', color: 'var(--blue)', cursor: 'pointer' }}
          >
            +250 ml
          </button>
          <button
            type="button"
            disabled={waterBusy}
            onClick={() => void handleWaterClick(500)}
            style={{ flex: 1, padding: '4px 8px', fontSize: '11px', fontWeight: 800, borderRadius: '6px', border: '1px solid color-mix(in oklab, var(--blue) 30%, transparent)', background: 'var(--surface)', color: 'var(--blue)', cursor: 'pointer' }}
          >
            +500 ml
          </button>
        </div>
      </div>
    </div>
  );
}
