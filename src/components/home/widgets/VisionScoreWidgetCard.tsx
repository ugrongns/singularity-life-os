'use client';

import React from 'react';
import Link from 'next/link';
import { BarChart3, Target, ArrowUpRight } from 'lucide-react';
import { calculateKeyResultProgress } from '@/lib/okr-engine';

interface VisionScoreWidgetCardProps {
  analyticsData?: {
    holisticScore?: {
      total?: number;
      grade?: string;
    };
  } | null;
  okrData?: {
    objectives?: Array<{ id: string; title: string; period?: string }>;
    keyResults?: Array<{
      id: string;
      objective_id: string;
      start_value: number;
      current_value: number;
      target_value: number;
      kr_type?: string;
    }>;
  } | null;
}

export default function VisionScoreWidgetCard({
  analyticsData,
  okrData
}: VisionScoreWidgetCardProps) {
  const score = Math.round(Number(analyticsData?.holisticScore?.total || 0));
  const objectives = Array.isArray(okrData?.objectives) ? okrData.objectives : [];
  const keyResults = Array.isArray(okrData?.keyResults) ? okrData.keyResults : [];

  const avgOkrPct =
    keyResults.length > 0
      ? Math.round(
          keyResults.reduce(
            (acc, kr) => acc + calculateKeyResultProgress(kr as Parameters<typeof calculateKeyResultProgress>[0]),
            0
          ) / keyResults.length
        )
      : 0;

  return (
    <div className="card" style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '12px', padding: '18px 20px' }}>
      <div className="card-header-block" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div className="icon-badge icon-badge-purple">
            <BarChart3 size={18} strokeWidth={1.75} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              Yaşam Skoru &amp; OKR
            </h2>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              5x20 Denge &amp; Çeyrek Hedefleri
            </div>
          </div>
        </div>
        <Link
          href="/analytics"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '11px', fontWeight: 700, color: 'var(--indigo)', textDecoration: 'none', whiteSpace: 'nowrap' }}
        >
          <span>Vizyon</span>
          <ArrowUpRight size={13} />
        </Link>
      </div>

      {/* 5x20 Skor Özeti */}
      <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--surface-subtle)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
        <div>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Bütünsel Yaşam Skoru
          </div>
          <div className="tabular-nums" style={{ fontSize: '24px', fontWeight: 900, color: score >= 70 ? 'var(--emerald)' : score >= 40 ? 'var(--amber)' : 'var(--text-main)', lineHeight: 1.1, marginTop: '2px' }}>
            {score} <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>/ 100</span>
          </div>
        </div>
        <Link
          href="/analytics?tab=analytics"
          style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface)', fontSize: '11px', fontWeight: 700, color: 'var(--text-main)', textDecoration: 'none', whiteSpace: 'nowrap' }}
        >
          Analiz →
        </Link>
      </div>

      {/* OKR İlerleme Özeti */}
      <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'var(--surface-subtle)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12px', fontWeight: 800, color: 'var(--text-main)' }}>
            <Target size={14} style={{ color: 'var(--emerald)' }} />
            <span>OKR Hedefleri ({objectives.length})</span>
          </span>
          <span className="tabular-nums" style={{ fontSize: '12px', fontWeight: 800, color: 'var(--emerald)' }}>
            %{avgOkrPct}
          </span>
        </div>
        <div style={{ height: '6px', background: 'var(--border)', borderRadius: '999px', overflow: 'hidden' }}>
          <div style={{ width: `${Math.min(100, avgOkrPct)}%`, height: '100%', background: 'var(--emerald)', borderRadius: '999px' }} />
        </div>
        <Link
          href="/analytics?tab=okr"
          style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textDecoration: 'none', marginTop: '2px' }}
        >
          Çeyrek hedeflerine check-in yap →
        </Link>
      </div>
    </div>
  );
}
