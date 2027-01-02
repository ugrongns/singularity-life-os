'use client';
import React, { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { calculateFastingProgress } from '@/lib/module3-utils';
const FastingHistoryModal = dynamic(() => import('./FastingHistoryModal'), { ssr: false });
import {
  Clock,
  Zap,
  Sparkles,
  Play,
  Square
} from 'lucide-react';

interface FastingProps {
  fastingData: {
    isActive: boolean;
    protocol: string;
    elapsedText?: string;
    remainingText?: string;
    progressPercent?: number;
    currentPhase?: string;
    phaseColor?: string;
    phaseDescription?: string;
    startTime?: string;
    targetEndTime?: string;
  };
  memberId?: string | null;
  onToggleFasting: (action: 'start' | 'end', protocol?: string) => void;
}

const FASTING_PROTOCOLS = [
  { id: '16:8', label: '16:8 Standart', hours: 16, tag: 'Popüler' },
  { id: '18:6', label: '18:6 İleri Düzey', hours: 18, tag: 'Yağ Yakımı' },
  { id: '20:4', label: '20:4 Savaşçı', hours: 20, tag: 'Derin' },
  { id: 'OMAD', label: '23:1 OMAD', hours: 23, tag: 'Tek Öğün' },
  { id: '24h', label: '24s Otofaji', hours: 24, tag: 'Yenilenme' }
];

export default function FastingTimerCard({ fastingData, memberId, onToggleFasting }: FastingProps) {
  const [selectedProtocol, setSelectedProtocol] = useState(fastingData.protocol || '16:8');
  const [isToggling, setIsToggling] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  useEffect(() => {
    if (fastingData.protocol) {
      setSelectedProtocol(fastingData.protocol);
    }
  }, [fastingData.protocol, memberId]);

  const [liveMetrics, setLiveMetrics] = useState(() =>
    fastingData.isActive && fastingData.startTime
      ? calculateFastingProgress(fastingData.startTime, fastingData.targetEndTime)
      : null
  );

  useEffect(() => {
    if (!fastingData.isActive || !fastingData.startTime) {
      setLiveMetrics(null);
      return;
    }

    const updateTimer = () => {
      setLiveMetrics(calculateFastingProgress(fastingData.startTime, fastingData.targetEndTime));
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        updateTimer();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [fastingData.isActive, fastingData.startTime, fastingData.targetEndTime]);


  // SVG Radial Circle Hesaplaması
  const radius = 68;
  const strokeWidth = 10;
  const normalizedRadius = radius - strokeWidth / 2;
  const circumference = normalizedRadius * 2 * Math.PI;
  const progressPercent = Math.min(100, Math.max(0, liveMetrics?.progressPercent ?? fastingData.progressPercent ?? 0));
  const strokeDashoffset = circumference - (progressPercent / 100) * circumference;

  const handleAction = async (action: 'start' | 'end') => {
    setIsToggling(true);
    await onToggleFasting(action, selectedProtocol);
    setIsToggling(false);
  };

  const currentColor = liveMetrics?.phaseColor || fastingData.phaseColor || 'var(--indigo)';

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px', height: '100%' }}>
      {/* 1. Başlık Çubuğu */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              backgroundColor: 'var(--indigo-bg)',
              color: 'var(--indigo)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <Clock size={18} color="var(--indigo)" />
          </div>
          <div>
            <h2 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              Aralıklı Oruç & Otofaji Sayacı
            </h2>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              Zero Fasting & Biyolojik Faz Algoritması
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            onClick={() => setIsHistoryOpen(true)}
            style={{
              fontSize: '11px',
              fontWeight: 700,
              padding: '4px 10px',
              borderRadius: '999px',
              backgroundColor: 'var(--surface-subtle)',
              color: 'var(--text-main)',
              border: '1px solid var(--border)',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              transition: 'all 0.2s'
            }}
            title="Geçmiş & Ötofaji Analitiği"
          >
            <span>📜</span>
            <span>Geçmiş & Ötofaji</span>
          </button>

          <span
            style={{
              fontSize: '11px',
              fontWeight: 800,
              padding: '4px 10px',
              borderRadius: '999px',
              backgroundColor: fastingData.isActive ? 'var(--emerald-bg)' : 'var(--surface-subtle)',
              color: fastingData.isActive ? 'var(--emerald)' : 'var(--text-muted)',
              border: `1px solid ${fastingData.isActive ? 'color-mix(in oklab, var(--emerald) 30%, transparent)' : 'var(--border)'}`,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px'
            }}
          >
            <span
              style={{
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                backgroundColor: fastingData.isActive ? 'var(--emerald)' : 'var(--text-muted)',
                boxShadow: 'none'
              }}
            />
            {fastingData.isActive ? `Aktif (${fastingData.protocol || '16:8'})` : 'Pasif'}
          </span>
        </div>
      </div>

      {fastingData.isActive ? (
        /* AKTİF ORUÇ GÖRÜNÜMÜ */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', flex: 1, justifyContent: 'space-between' }}>
          {/* Dairesel SVG Sayaç */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '10px 0',
              position: 'relative'
            }}
          >
            <div style={{ position: 'relative', width: `${radius * 2}px`, height: `${radius * 2}px` }}>
              <svg
                height={radius * 2}
                width={radius * 2}
                style={{ transform: 'rotate(-90deg)', transformOrigin: '50% 50%' }}
              >
                <defs>
                  <linearGradient id="fastingRingGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" style={{ stopColor: 'var(--indigo)' }} />
                    <stop offset="100%" style={{ stopColor: 'var(--rose)' }} />
                  </linearGradient>
                </defs>

                {/* Arka Plan İzi */}
                <circle
                  stroke="var(--border)"
                  fill="transparent"
                  strokeWidth={strokeWidth}
                  r={normalizedRadius}
                  cx={radius}
                  cy={radius}
                />

                {/* Dinamik İlerleme Çemberi */}
                <circle
                  stroke="url(#fastingRingGradient)"
                  fill="transparent"
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${circumference} ${circumference}`}
                  style={{
                    strokeDashoffset,
                    transition: 'stroke-dashoffset 0.6s cubic-bezier(0.4, 0, 0.2, 1)'
                  }}
                  strokeLinecap="round"
                  r={normalizedRadius}
                  cx={radius}
                  cy={radius}
                />
              </svg>

              {/* Daire İçi Sayaç Metni */}
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  pointerEvents: 'none'
                }}
              >
                <span style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-muted)' }}>
                  Geçen Süre
                </span>
                <div className="tabular-nums" style={{ fontSize: '18px', fontWeight: 900, color: 'var(--text-main)', marginTop: '1px' }}>
                  {liveMetrics?.elapsedText || fastingData.elapsedText || '00:00:00'}
                </div>
                <div
                  style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    color: 'var(--indigo)',
                    marginTop: '2px'
                  }}
                >
                  %{progressPercent}
                </div>
              </div>
            </div>
          </div>

          {/* İki Sütunlu Metrik Kutusu: Geçen vs Hedefe Kalan */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '10px',
              backgroundColor: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
              padding: '12px'
            }}
          >
            <div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>Geçen Süre</div>
              <div className="tabular-nums" style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-main)', marginTop: '2px' }}>
                {liveMetrics?.elapsedText || fastingData.elapsedText || '00:00:00'}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>Hedefe Kalan</div>
              <div className="tabular-nums" style={{ fontSize: '16px', fontWeight: 800, color: 'var(--indigo)', marginTop: '2px' }}>
                {liveMetrics?.remainingText || fastingData.remainingText || 'Tamamlandı'}
              </div>
            </div>
          </div>

          {/* Metabolik Faz Kartı */}
          <div
            style={{
              backgroundColor: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Sparkles size={14} color={currentColor} />
              <span style={{ fontSize: '13px', fontWeight: 800, color: currentColor }}>
                {liveMetrics?.currentPhase || fastingData.currentPhase || 'Metabolik Faz Analizi'}
              </span>
            </div>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: 0, lineHeight: 1.45 }}>
              {liveMetrics?.phaseDescription || fastingData.phaseDescription || 'Hücreler glikojen depolarını boşaltıyor ve yağ yakım moduna geçiş yapıyor.'}
            </p>
          </div>

          {/* Orucu Bitir Butonu */}
          <button
            type="button"
            onClick={() => handleAction('end')}
            disabled={isToggling}
            style={{
              width: '100%',
              padding: '11px',
              fontSize: '12px',
              fontWeight: 800,
              backgroundColor: 'var(--rose-bg)',
              color: 'var(--rose)',
              border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)',
              borderRadius: 'var(--radius-md)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              transition: 'all 0.15s ease'
            }}
          >
            <Square size={14} color="var(--rose)" />
            <span>{isToggling ? 'İşleniyor...' : '🛑 Orucu Tamamla & Yeme Penceresini Aç'}</span>
          </button>
        </div>
      ) : (
        /* PASİF / PROTOKOL SEÇİMİ GÖRÜNÜMÜ */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', flex: 1, justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '10px' }}>
              Hedefinize uygun aralıklı oruç protokolünü seçerek yeni bir seans başlatın:
            </div>

            {/* Segmented Protokol Izgarası */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}>
              {FASTING_PROTOCOLS.map((proto, idx) => {
                const isSelected = selectedProtocol === proto.id;
                const isLast = idx === FASTING_PROTOCOLS.length - 1;

                return (
                  <button
                    key={proto.id}
                    type="button"
                    onClick={() => setSelectedProtocol(proto.id)}
                    style={{
                      gridColumn: isLast ? '1 / -1' : 'auto',
                      padding: isLast ? '10px 14px' : '10px 8px',
                      borderRadius: '8px',
                      border: isSelected ? '1px solid var(--indigo)' : '1px solid var(--border)',
                      backgroundColor: isSelected ? 'var(--indigo-bg)' : 'var(--surface-subtle)',
                      color: isSelected ? 'var(--indigo)' : 'var(--text-main)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: isLast ? 'row' : 'column',
                      justifyContent: isLast ? 'space-between' : 'center',
                      alignItems: 'center',
                      gap: '3px',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span style={{ fontSize: '13px', fontWeight: 800 }}>
                      {isLast ? `${proto.id} (24 Saat Tam Oruç)` : proto.id}
                    </span>
                    <span style={{ fontSize: '10px', color: isSelected ? 'var(--indigo)' : 'var(--text-muted)', fontWeight: isLast ? 700 : 500 }}>
                      {proto.tag}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Protokol Açıklama Kartı */}
          <div
            style={{
              backgroundColor: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px'
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Zap size={14} color="var(--amber)" />
              <span>Seçili Protokol: {selectedProtocol}</span>
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
              {selectedProtocol === '16:8' && '16 saat oruç, 8 saat yemek penceresi. Yağ yakımı ve kan şekeri optimizasyonu için altın standart.'}
              {selectedProtocol === '18:6' && '18 saat oruç, 6 saat yemek penceresi. Hızlandırılmış ketozis ve glikojen boşalımı sağlar.'}
              {selectedProtocol === '20:4' && '20 saat oruç, 4 saat yemek. Savaşçı diyeti; otofaji sürecini erken tetikler.'}
              {selectedProtocol === 'OMAD' && 'Günde tek öğün (23:1). Yüksek insülin duyarlılığı ve maksimum kalori kontrolü.'}
              {selectedProtocol === '24h' && '24 saat tam oruç. Kök hücre yenilenmesi ve tam hücresel temizlik (otofaji).'}
            </div>
          </div>

          {/* Başlat Butonu */}
          <button
            type="button"
            className="btn-primary"
            onClick={() => handleAction('start')}
            disabled={isToggling}
            style={{
              width: '100%',
              minHeight: '44px',
              padding: '12px',
              fontSize: '13px',
              fontWeight: 800,
              background: 'var(--primary)',
              boxShadow: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              borderRadius: '8px',
              border: 'none',
              color: 'var(--primary-contrast)',
              cursor: 'pointer'
            }}
          >
            <Play size={15} fill="currentColor" />
            <span>{isToggling ? 'Başlatılıyor...' : `${selectedProtocol} Orucu Başlat`}</span>
          </button>
        </div>
      )}

      {/* Geçmiş & Ötofaji Analitiği Modalı */}
      <FastingHistoryModal
        isOpen={isHistoryOpen}
        memberId={memberId}
        onClose={() => setIsHistoryOpen(false)}
      />
    </div>
  );
}
