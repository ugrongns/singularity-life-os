'use client';
import Link from 'next/link';
import { calculateHolisticPillarPercentage } from '@/lib/module4-utils';
import EditorialScaleBar, { type EditorialScaleTone } from '@/components/ui/EditorialScaleBar';

interface TopAction {
  title: string;
  desc: string;
  impact: string;
  scoreGain: number;
  pillar: string;
  link?: string;
  isCompleted?: boolean;
}

interface PillarData {
  score?: number;
  max?: number;
  label?: string;
}

interface Props {
  scoreData?: {
    total?: number;
    badge?: string;
    breakdown?: {
      finance?: PillarData;
      health?: PillarData;
      wellness?: PillarData;
      mind?: PillarData;
      focus?: PillarData;
    };
    topActions?: TopAction[];
    recommendation?: string;
  };
}

const defaultBreakdown = {
  finance: { score: 0, max: 20, label: 'Finansal Disiplin' },
  health: { score: 0, max: 20, label: 'Biyometri & Beslenme' },
  wellness: { score: 0, max: 20, label: 'Uyku & Wellness' },
  mind: { score: 0, max: 20, label: 'Zihin & İkinci Beyin' },
  focus: { score: 0, max: 20, label: 'Odak & Görevler' }
};

export default function HolisticScoreCard({ scoreData }: Props) {
  const total = Number.isFinite(scoreData?.total) ? scoreData!.total! : 0;
  const badge = scoreData?.badge || '🌱 Başlangıç Aşaması';
  const rawBreakdown = scoreData?.breakdown;
  const breakdown = {
    finance: {
      score: typeof rawBreakdown?.finance?.score === 'number' && Number.isFinite(rawBreakdown.finance.score) ? rawBreakdown.finance.score : defaultBreakdown.finance.score,
      max: typeof rawBreakdown?.finance?.max === 'number' && Number.isFinite(rawBreakdown.finance.max) ? rawBreakdown.finance.max : defaultBreakdown.finance.max,
      label: rawBreakdown?.finance?.label || defaultBreakdown.finance.label
    },
    health: {
      score: typeof rawBreakdown?.health?.score === 'number' && Number.isFinite(rawBreakdown.health.score) ? rawBreakdown.health.score : defaultBreakdown.health.score,
      max: typeof rawBreakdown?.health?.max === 'number' && Number.isFinite(rawBreakdown.health.max) ? rawBreakdown.health.max : defaultBreakdown.health.max,
      label: rawBreakdown?.health?.label || defaultBreakdown.health.label
    },
    wellness: {
      score: typeof rawBreakdown?.wellness?.score === 'number' && Number.isFinite(rawBreakdown.wellness.score) ? rawBreakdown.wellness.score : defaultBreakdown.wellness.score,
      max: typeof rawBreakdown?.wellness?.max === 'number' && Number.isFinite(rawBreakdown.wellness.max) ? rawBreakdown.wellness.max : defaultBreakdown.wellness.max,
      label: rawBreakdown?.wellness?.label || defaultBreakdown.wellness.label
    },
    mind: {
      score: typeof rawBreakdown?.mind?.score === 'number' && Number.isFinite(rawBreakdown.mind.score) ? rawBreakdown.mind.score : defaultBreakdown.mind.score,
      max: typeof rawBreakdown?.mind?.max === 'number' && Number.isFinite(rawBreakdown.mind.max) ? rawBreakdown.mind.max : defaultBreakdown.mind.max,
      label: rawBreakdown?.mind?.label || defaultBreakdown.mind.label
    },
    focus: {
      score: typeof rawBreakdown?.focus?.score === 'number' && Number.isFinite(rawBreakdown.focus.score) ? rawBreakdown.focus.score : defaultBreakdown.focus.score,
      max: typeof rawBreakdown?.focus?.max === 'number' && Number.isFinite(rawBreakdown.focus.max) ? rawBreakdown.focus.max : defaultBreakdown.focus.max,
      label: rawBreakdown?.focus?.label || defaultBreakdown.focus.label
    }
  };
  const topActions = scoreData?.topActions;
  const recommendation = scoreData?.recommendation;

  // Editorial Mat Skor Tonları
  const getScoreTheme = (val: number) => {
    if (val >= 75) return { primary: 'var(--emerald)', bg: 'var(--emerald-bg)', label: 'Sağlıklı Denge' };
    if (val >= 50) return { primary: 'var(--amber)', bg: 'var(--amber-bg)', label: 'Dengeli İlerleme' };
    if (val > 0) return { primary: 'var(--rose)', bg: 'var(--rose-bg)', label: 'Kırılgan / Gelişmeli' };
    return { primary: 'var(--text-muted)', bg: 'var(--surface-subtle)', label: 'Veri Bekleniyor' };
  };

  const theme = getScoreTheme(total);

  // 5 Ana Yaşam Sütunu (5 x 20 Puan = 100)
  const pillars = [
    { key: 'finance', icon: '💰', color: 'var(--emerald)', sublabel: 'Bütçe & Pozitif Varlık', link: '/budget', ...breakdown.finance },
    { key: 'health', icon: '🧬', color: 'var(--blue)', sublabel: 'Su, Öğün & Tartı', link: '/health?tab=nutrition', ...breakdown.health },
    { key: 'wellness', icon: '💊', color: 'var(--indigo)', sublabel: 'Uyku, Ruh Hali & Takviye', link: '/health?tab=wellness', ...breakdown.wellness },
    { key: 'mind', icon: '📚', color: 'var(--text-main)', sublabel: 'Kitap & Seanslar', link: '/library', ...breakdown.mind },
    { key: 'focus', icon: '🎯', color: 'var(--amber)', sublabel: 'MIT, Tamamlama & Pomodoro', link: '/tasks', ...breakdown.focus },
  ];

  // En Güçlü ve En Zayıf Sütun Tespiti
  const sortedPillars = [...pillars].sort((a, b) => {
    const aRatio = a.max > 0 ? a.score / a.max : 0;
    const bRatio = b.max > 0 ? b.score / b.max : 0;
    return bRatio - aRatio;
  });
  const bestPillar = sortedPillars[0];
  const weakestPillar = sortedPillars[sortedPillars.length - 1];
  const isAllZero = total === 0 || pillars.every(p => p.score === 0);

  const actionsToShow = topActions && topActions.length > 0 ? topActions : [];

  const hasLeadingEmoji = (text: string) => /^[\p{Emoji_Presentation}\p{Extended_Pictographic}]/u.test(text.trim());

  return (
    <div className="card" style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* 1. ÜST BAROMETRE (WinningCircle Intelligence Referans Deseni) */}
      <div
        className="card-hero"
        style={{
          borderRadius: 'var(--radius-md)',
          padding: '18px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span className="editorial-eyebrow">YAŞAM BAROMETRESİ • 5 Temel Yaşam Ekseni</span>
          <span style={{
            display: 'inline-flex', alignItems: 'center', gap: '6px',
            fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)',
            whiteSpace: 'nowrap'
          }}>
            <span className="editorial-status-dot" style={{ background: theme.primary }} />
            <span>{badge}</span>
          </span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '20px' }}>
          <div style={{ minWidth: '132px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
            <div className="tabular-nums" style={{ display: 'flex', alignItems: 'baseline', gap: '4px', lineHeight: 1 }}>
              <span style={{ fontSize: '40px', fontWeight: 700, letterSpacing: '-0.03em', color: 'var(--text-main)' }}>
                {total}
              </span>
              <span style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-subtle)' }}>/ 100</span>
            </div>
            <div style={{ fontSize: '12px', fontWeight: 600, color: theme.primary }}>
              {theme.label}
            </div>
          </div>

          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <EditorialScaleBar
              variant="barometer"
              value={total}
              ariaLabel="Bütünsel yaşam skoru barometresi"
            />
          </div>
        </div>

        {!isAllZero && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', paddingTop: '10px', borderTop: '1px solid var(--border)', fontSize: '11.5px', color: 'var(--text-muted)' }}>
            <span>
              En güçlü: <strong style={{ color: 'var(--text-main)' }}>{bestPillar.label}</strong> (%{calculateHolisticPillarPercentage(bestPillar.score, bestPillar.max)})
            </span>
            <span>
              Gelişim alanı: <strong style={{ color: 'var(--text-main)' }}>{weakestPillar.label}</strong> (%{calculateHolisticPillarPercentage(weakestPillar.score, weakestPillar.max)})
            </span>
          </div>
        )}
      </div>

      {/* 2. BEŞ EKSENLİ DENGE MATRİSİ (Hairline Satırlar + DÜŞÜK — YÜKSEK Ölçek) */}
      <div>
        <div className="editorial-section-header">
          <span className="editorial-eyebrow">5 EKSENLİ YAŞAM MATRİSİ</span>
          <span style={{ fontSize: '11px', color: 'var(--text-subtle)', fontWeight: 500 }}>Maksimum 20 Puan / Eksen</span>
        </div>

        <div className="editorial-list">
          {pillars.map((p) => {
            const pct = calculateHolisticPillarPercentage(p.score, p.max);
            const tone: EditorialScaleTone = pct >= 75 ? 'sage' : pct >= 50 ? 'amber' : pct > 0 ? 'terracotta' : 'neutral';
            const dotColor = tone === 'sage' ? 'var(--emerald)' : tone === 'amber' ? 'var(--amber)' : tone === 'terracotta' ? 'var(--rose)' : 'var(--text-subtle)';
            const statusLabel = pct >= 100 ? 'Mükemmel' : pct >= 75 ? 'Güçlü' : pct >= 50 ? 'Dengede' : pct > 0 ? 'Gelişmeli' : 'Kayıt yok';
            return (
              <div
                key={p.key}
                className="editorial-list-row"
                style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 1.2fr) minmax(90px, 1fr) minmax(72px, auto)', gap: '14px', alignItems: 'center' }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {p.label}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {p.sublabel}
                  </div>
                </div>

                <EditorialScaleBar
                  variant="compact"
                  value={pct}
                  tone={tone}
                  ariaLabel={`${p.label} skoru`}
                />

                <div style={{ textAlign: 'right', minWidth: '68px' }}>
                  <div className="tabular-nums" style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-main)' }}>
                    {p.score ?? 0}/{p.max ?? 20}
                  </div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', marginTop: '1px' }}>
                    <span className="editorial-status-dot" style={{ background: dotColor }} />
                    <span>{statusLabel}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. EN YÜKSEK ETKİLİ 3 AKSİYON BENTO KUTUSU */}
      <div style={{
        background: 'var(--surface-subtle)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-lg)',
        padding: '14px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 800 }}>
            <span>⚡</span>
            <span>Skoru Yükseltecek En Yüksek Etkili 3 Aksiyon</span>
          </div>
          <span style={{ fontSize: '10px', background: 'var(--amber-bg)', color: 'var(--amber)', padding: '2px 8px', borderRadius: '4px', fontWeight: 800, whiteSpace: 'nowrap', flexShrink: 0 }}>
            Hızlı Puan Kazanımı
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {actionsToShow.map((action, idx) => (
            <div key={idx} className="analytics-action-item">
              <span style={{
                fontSize: '11px', fontWeight: 900, background: 'var(--surface-subtle)',
                color: 'var(--primary)', width: '22px', height: '22px', borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                border: '1px solid var(--border)'
              }}>
                {idx + 1}
              </span>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 800, fontSize: '12px', color: 'var(--text-main)' }}>
                    {action.title}
                  </span>
                  <span style={{
                    fontSize: '10px', fontWeight: 800, color: 'var(--emerald)',
                    background: 'var(--emerald-bg)', padding: '1px 6px', borderRadius: '4px'
                  }}>
                    {action.impact}
                  </span>
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', lineHeight: '1.35' }}>
                  {action.desc}
                </div>
              </div>

              {action.link && (
                <Link
                  href={action.link}
                  style={{
                    fontSize: '11px', fontWeight: 700, color: 'var(--primary)',
                    textDecoration: 'none', padding: '6px 10px', borderRadius: 'var(--radius-sm)',
                    background: 'var(--surface-subtle)', border: '1px solid var(--border)',
                    whiteSpace: 'nowrap', alignSelf: 'center', display: 'flex', alignItems: 'center', gap: '2px'
                  }}
                >
                  Git ↗
                </Link>
              )}
            </div>
          ))}
        </div>

        {recommendation && (
          <div style={{
            fontSize: '11px', color: 'var(--text-muted)', background: 'var(--surface)',
            padding: '8px 10px', borderRadius: '6px', border: '1px solid var(--border)',
            display: 'flex', alignItems: 'center', gap: '6px'
          }}>
            {!hasLeadingEmoji(recommendation) && <span>💡</span>}
            <span>{recommendation}</span>
          </div>
        )}
      </div>
    </div>
  );
}
