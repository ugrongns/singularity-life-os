'use client';

import React, { useState, useEffect } from 'react';
import {
  ReadingAnalyticsSummary,
  EnrichedReadingSession
} from '@/lib/reading-analytics';
import {
  TrendingUp,
  Zap,
  BookOpen,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  Clock,
  Trash2
} from 'lucide-react';

interface ReadingProgressTrendCardProps {
  bookId?: string;
  onOpenSession?: () => void;
  onUpdate?: (msg?: string) => void;
}

export default function ReadingProgressTrendCard({
  bookId,
  onOpenSession,
  onUpdate
}: ReadingProgressTrendCardProps) {
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<ReadingAnalyticsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);

  const handleDeleteSession = async (session: EnrichedReadingSession) => {
    if (deletingSessionId) return;
    setDeletingSessionId(session.sessionId);
    try {
      const res = await fetch(`/api/library/sessions?id=${encodeURIComponent(session.sessionId)}`, {
        method: 'DELETE'
      });
      const json = await res.json();
      if (res.ok && json.success) {
        fetchAnalytics();
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
        if (onUpdate) onUpdate(json.message || '🗑️ Okuma seansı silindi.');
      } else if (onUpdate) {
        onUpdate(json.error || 'Seans silinemedi.');
      }
    } catch {
      if (onUpdate) onUpdate('Seans silinirken bağlantı hatası oluştu.');
    } finally {
      setDeletingSessionId(null);
    }
  };

  const fetchAnalytics = () => {
    setLoading(true);
    setError(null);
    const query = bookId ? `?book_id=${encodeURIComponent(bookId)}` : '';
    fetch(`/api/library/analytics${query}`)
      .then(async res => {
        const json = await res.json();
        if (res.ok && json.success && json.data) {
          setSummary(json.data);
        } else {
          setError(json.error ?? 'Okuma analitiği alınamadı.');
        }
      })
      .catch(err => setError(err.message ?? 'Bağlantı hatası.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchAnalytics();

    const handleRefresh = () => fetchAnalytics();
    window.addEventListener('singularity-refresh', handleRefresh);
    return () => window.removeEventListener('singularity-refresh', handleRefresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bookId değişiminde ve refresh olayında tetiklenir
  }, [bookId]);

  if (loading) {
    return (
      <div className="card" style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
        <div style={{ fontSize: '24px', marginBottom: '8px' }}>📖</div>
        <div style={{ fontSize: '13px', fontWeight: 700 }}>Okuma Hızı & Seans Analitiği Yükleniyor...</div>
      </div>
    );
  }

  if (error || !summary || summary.totalSessions === 0) {
    return (
      <div
        className="card"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          padding: '16px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <TrendingUp size={18} style={{ color: 'var(--text-muted)' }} />
          <h2 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
            Kitap Okuma Hızı (WPM) & Seans Zaman Serisi
          </h2>
        </div>
        <div
          role={error ? 'alert' : undefined}
          style={{
            padding: '24px 16px',
            textAlign: 'center',
            color: error ? 'var(--rose)' : 'var(--text-muted)',
            background: error ? 'var(--rose-bg)' : 'var(--surface-subtle)',
            borderRadius: 'var(--radius-md)',
            border: error ? '1px solid var(--rose)' : '1px dashed var(--border)',
            fontSize: '12px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '10px'
          }}
        >
          <span>{error ? `⚠️ ${error}` : 'Henüz kayıtlı okuma seansı bulunmuyor. Yeni bir seans tamamladığınızda WPM gelişim grafiğiniz burada oluşacaktır. 📚'}</span>
          {error && (
            <button
              type="button"
              onClick={fetchAnalytics}
              className="btn-subtle"
              style={{ padding: '6px 14px', fontSize: '11px', fontWeight: 800 }}
            >
              🔄 Tekrar Dene
            </button>
          )}
        </div>
      </div>
    );
  }

  // Seanslar: Filtreye göre süzülmüş
  const displayedSessions = selectedCategory
    ? summary.sessions.filter(s => s.category === selectedCategory)
    : summary.sessions;

  // Çizgi Grafiği Noktaları (Kronolojik: Eskiden yeniye son 15 seans - İki Kademeli Deterministik Sıralama)
  const chartSessions = [...summary.sessions]
    .sort((a, b) => {
      const timeA = new Date(a.createdAt || a.sessionDate).getTime();
      const timeB = new Date(b.createdAt || b.sessionDate).getTime();
      if (timeA !== timeB) return timeA - timeB;
      return a.sessionId.localeCompare(b.sessionId);
    })
    .slice(-15);

  const wpmValues = chartSessions.map(s => s.wpm);
  const minWpm = Math.max(60, Math.min(...wpmValues, 180) - 20);
  const maxWpm = Math.max(...wpmValues, 300) + 20;

  // SVG Boyutları
  const svgWidth = 540;
  const svgHeight = 150;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 26;
  const plotWidth = svgWidth - padLeft - padRight;
  const plotHeight = svgHeight - padTop - padBottom;

  const getY = (wpm: number) => {
    const clamped = Math.max(minWpm, Math.min(maxWpm, wpm));
    return padTop + plotHeight - ((clamped - minWpm) / (maxWpm - minWpm)) * plotHeight;
  };

  const getX = (index: number, total: number) => {
    if (total <= 1) return padLeft + plotWidth / 2;
    return padLeft + (index / (total - 1)) * plotWidth;
  };

  // Çizgi ve Alan Path Koordinatları
  const points = chartSessions.map((s, i) => ({
    x: getX(i, chartSessions.length),
    y: getY(s.wpm),
    session: s
  }));

  const linePathD = points.length > 0
    ? points.reduce((acc, p, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`, '')
    : '';

  const areaPathD = points.length > 0
    ? `${linePathD} L ${points[points.length - 1].x} ${padTop + plotHeight} L ${points[0].x} ${padTop + plotHeight} Z`
    : '';

  const isAccelerating = summary.accelerationPercent >= 0;

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* 1. Başlık Çubuğu */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              backgroundColor: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <TrendingUp size={16} />
          </div>
          <div>
            <h2 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
              Okuma Hızı (WPM) & Seans Zaman Serisi
            </h2>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              Seans Seans Hızlanma Eğrisi ve Kategori Bazında Okuma Temposu
            </div>
          </div>
        </div>

        {onOpenSession && (
          <button
            type="button"
            onClick={onOpenSession}
            style={{
              fontSize: '11px',
              fontWeight: 700,
              padding: '5px 10px',
              borderRadius: '999px',
              backgroundColor: 'var(--surface-subtle)',
              color: 'var(--text-main)',
              border: '1px solid var(--border)',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}
          >
            <span>➕</span>
            <span>Seans Ekle</span>
          </button>
        )}
      </div>

      {/* 2. 3'lü Bento KPI Rozetleri */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
          gap: '10px'
        }}
      >
        {/* Gelişim Oranı */}
        <div
          style={{
            background: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-md)',
            padding: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text-muted)', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.05em' }}>
            {isAccelerating ? <ArrowUpRight size={14} style={{ color: 'var(--emerald)' }} /> : <ArrowDownRight size={14} style={{ color: 'var(--amber)' }} />}
            <span>GELİŞİM ORANI</span>
          </div>
          <div className="tabular-nums" style={{ fontSize: '20px', fontWeight: 700, color: isAccelerating ? 'var(--emerald)' : 'var(--amber)' }}>
            {isAccelerating ? `+${summary.accelerationPercent}%` : `${summary.accelerationPercent}%`}
          </div>
          <div style={{ fontSize: '10px', color: 'var(--text-subtle)' }}>
            {isAccelerating ? 'Okuma hızınız arttı' : 'Okuma temposu stabil'}
          </div>
        </div>

        {/* Güncel WPM (Son 7 Seans) */}
        <div
          style={{
            background: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-md)',
            padding: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text-muted)', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.05em' }}>
            <Zap size={13} style={{ color: 'var(--blue)' }} /> GÜNCEL TEMPO (SON 7)
          </div>
          <div className="tabular-nums" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-main)' }}>
            {summary.recentWpm} <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>WPM</span>
          </div>
          <div style={{ fontSize: '10px', color: 'var(--text-subtle)' }}>
            Tüm zamanlar: {summary.allTimeWpm} WPM
          </div>
        </div>

        {/* Toplam Hacim */}
        <div
          style={{
            background: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-md)',
            padding: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text-muted)', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.05em' }}>
            <BookOpen size={13} style={{ color: 'var(--text-muted)' }} /> TOPLAM HACİM
          </div>
          <div className="tabular-nums" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-main)' }}>
            {summary.totalPagesRead} <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Sayfa</span>
          </div>
          <div style={{ fontSize: '10px', color: 'var(--text-subtle)' }}>
            {summary.totalMinutesRead} dk • {summary.totalSessions} Seans
          </div>
        </div>
      </div>

      {/* 3. Native Saf SVG Çizgi Grafiği */}
      <div
        style={{
          background: 'var(--surface-subtle)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-md)',
          padding: '14px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <TrendingUp size={14} style={{ color: 'var(--blue)' }} />
            <span>Seans Bazında WPM Eğrisi</span>
          </div>
          <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
            Son {chartSessions.length} Seansın Hız Seyri
          </div>
        </div>

        {/* SVG Grafiği */}
        <div style={{ width: '100%', overflowX: 'auto' }}>
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            style={{ width: '100%', height: 'auto', display: 'block' }}
          >
            <defs>
              <linearGradient id="wpmGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" style={{ stopColor: 'var(--blue)', stopOpacity: 0.22 }} />
                <stop offset="100%" style={{ stopColor: 'var(--blue)', stopOpacity: 0 }} />
              </linearGradient>
            </defs>

            {/* Yatay Kılavuz Çizgileri */}
            {[minWpm, Math.round((minWpm + maxWpm) / 2), maxWpm].map((val, idx) => {
              const y = getY(val);
              return (
                <g key={idx}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={svgWidth - padRight}
                    y2={y}
                    stroke="var(--border)"
                    strokeDasharray="3 3"
                    strokeWidth="1"
                    opacity={0.5}
                  />
                  <text
                    x={padLeft - 6}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="9"
                    fill="var(--text-muted)"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Alan Dolgusu */}
            {areaPathD && (
              <path d={areaPathD} fill="url(#wpmGradient)" />
            )}

            {/* Çizgi Eğrisi */}
            {linePathD && (
              <path
                d={linePathD}
                fill="none"
                style={{ stroke: 'var(--blue)' }}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Veri Noktaları (Nokta + Tooltip) */}
            {points.map((p) => (
              <g key={p.session.sessionId}>
                <title>{`${p.session.bookTitle}\n${p.session.sessionDate}\n${p.session.wpm} WPM (${p.session.pagesRead} sayfa / ${p.session.durationMinutes} dk)`}</title>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r="4"
                  style={{ fill: 'var(--blue)', stroke: 'var(--surface-subtle)' }}
                  strokeWidth="2"
                />
                {/* WPM Değeri Etiketi */}
                <text
                  x={p.x}
                  y={p.y - 7}
                  textAnchor="middle"
                  fontSize="8"
                  fontWeight="bold"
                  fill="var(--text-main)"
                >
                  {p.session.wpm}
                </text>
                {/* Tarih Etiketi */}
                <text
                  x={p.x}
                  y={svgHeight - 8}
                  textAnchor="middle"
                  fontSize="8"
                  fill="var(--text-muted)"
                >
                  {p.session.sessionDate.slice(5)}
                </text>
              </g>
            ))}
          </svg>
        </div>
      </div>

      {/* 4. Kategori Hız Rozetleri */}
      {summary.categories.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Layers size={14} style={{ color: 'var(--text-muted)' }} />
            <span>Kategori Bazında Okuma Hızı</span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            <button
              type="button"
              onClick={() => setSelectedCategory(null)}
              style={{
                fontSize: '11px',
                fontWeight: 600,
                padding: '4px 10px',
                borderRadius: '6px',
                border: selectedCategory === null ? '1px solid var(--primary)' : '1px solid var(--border)',
                background: selectedCategory === null ? 'var(--primary)' : 'var(--surface-subtle)',
                color: selectedCategory === null ? 'var(--primary-contrast)' : 'var(--text-muted)',
                cursor: 'pointer'
              }}
            >
              Tüm Kategoriler ({summary.totalSessions})
            </button>
            {summary.categories.map(c => {
              const isSelected = selectedCategory === c.category;
              return (
                <button
                  key={c.category}
                  type="button"
                  onClick={() => setSelectedCategory(isSelected ? null : c.category)}
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    padding: '4px 10px',
                    borderRadius: '6px',
                    border: `1px solid ${isSelected ? 'var(--border-strong)' : 'var(--border)'}`,
                    background: isSelected ? 'var(--surface-active)' : 'var(--surface-subtle)',
                    color: isSelected ? 'var(--text-main)' : 'var(--text-main)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <span>{c.category}:</span>
                  <span style={{ color: 'var(--blue)', fontWeight: 700 }}>{c.avgWpm} WPM</span>
                  <span style={{ fontSize: '9px', color: 'var(--text-muted)' }}>({c.totalPages}s)</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 4.5. Günün Saat Dilimine Göre Okuma Verimi */}
      {summary.timeOfDayBreakdown && summary.timeOfDayBreakdown.some(t => t.sessionCount > 0) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
            <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)' }}>
              🕒 Günün Saat Dilimine Göre Okuma Verimi
            </div>
            {summary.bestTimeSlotLabel && (
              <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--emerald)', background: 'var(--emerald-bg)', padding: '3px 8px', borderRadius: '999px' }}>
                ⚡ En Verimli: {summary.bestTimeSlotLabel}
              </span>
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px' }}>
            {summary.timeOfDayBreakdown.map(slot => (
              <div
                key={slot.slot}
                style={{
                  padding: '10px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border)',
                  background: 'var(--surface-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '3px'
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>
                  {slot.icon} {slot.label}
                </div>
                <div className="tabular-nums" style={{ fontSize: '14px', fontWeight: 700, color: slot.avgWpm > 0 ? 'var(--blue)' : 'var(--text-muted)' }}>
                  {slot.avgWpm > 0 ? `${slot.avgWpm} WPM` : '—'}
                </div>
                <div style={{ fontSize: '10px', color: 'var(--text-subtle)' }}>
                  {slot.totalPages} sayfa • {slot.sessionCount} seans
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. Son Seanslar Listesi */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Clock size={14} color="var(--text-muted)" />
          <span>Son Okuma Seansları ({displayedSessions.length})</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '280px', overflowY: 'auto' }}>
          {displayedSessions.slice(0, 10).map((s: EnrichedReadingSession) => (
            <div
              key={s.sessionId}
              style={{
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                padding: '10px 12px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '10px'
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {s.bookTitle}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>{s.sessionDate}</span>
                  <span>•</span>
                  <span>{s.category}</span>
                  <span>•</span>
                  <span>{s.pagesRead} sayfa / {s.durationMinutes} dk</span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                <div
                  className="tabular-nums"
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: 'var(--blue)',
                    background: 'var(--blue-bg)',
                    padding: '4px 8px',
                    borderRadius: '6px',
                    border: '1px solid color-mix(in oklab, var(--blue) 22%, transparent)'
                  }}
                >
                  {s.wpm} WPM
                </div>

                <button
                  type="button"
                  aria-label={`${s.bookTitle} okuma seansını sil`}
                  title="Okuma seansını sil ve sayfayı geri al"
                  disabled={deletingSessionId === s.sessionId}
                  onClick={() => void handleDeleteSession(s)}
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    background: 'var(--surface)',
                    color: 'var(--text-muted)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: deletingSessionId === s.sessionId ? 'wait' : 'pointer',
                    opacity: deletingSessionId === s.sessionId ? 0.5 : 1,
                    transition: 'all 0.15s ease'
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
