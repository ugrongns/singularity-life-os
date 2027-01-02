'use client';

import React, { useState, useEffect } from 'react';
import { Trash2, ChevronDown, ChevronUp } from 'lucide-react';
import {
  BiologicalGender,
  BiometricReferenceProfile,
  ScaleTimeRange,
  ScaleYAxisMode,
  TIME_RANGE_OPTIONS,
  computeChartYBounds,
  computeGaugePositionPercent,
  evaluateMetricStatus,
  filterLogsByTimeRange,
  getMetricThreshold
} from '@/lib/smart-scale-ranges';

interface ScaleLog {
  id: string;
  measurement_date: string;
  weight_kg: number;
  bmi?: number | null;
  body_fat_percent?: number | null;
  body_fat_mass_kg?: number | null;
  skeletal_muscle_percent?: number | null;
  skeletal_muscle_mass_kg?: number | null;
  muscle_percent?: number | null;
  muscle_mass_kg?: number | null;
  water_percent?: number | null;
  water_mass_kg?: number | null;
  visceral_fat_rating?: number | null;
  bone_mass_kg?: number | null;
  bmr_calories?: number | null;
  protein_percent?: number | null;
  obesity_degree_percent?: number | null;
  metabolic_age?: number | null;
  fat_free_mass_kg?: number | null;
  actual_age?: number | null;
  height_cm?: number | null;
  notes?: string | null;
}

interface ScaleReferenceProfileProp {
  gender: BiologicalGender | null;
  height_cm: number | null;
  age_years: number | null;
}

interface SmartScaleTrendDashboardProps {
  logs: ScaleLog[];
  referenceProfile?: ScaleReferenceProfileProp;
  onSaveReferenceProfile?: (profile: ScaleReferenceProfileProp) => Promise<void> | void;
  onOpenScanModal: () => void;
  onDeleteLog?: (id: string) => Promise<void> | void;
}

type ViewMode = 'single' | 'multi' | 'radar' | 'matrix';
type ChartType = 'line' | 'area' | 'bar' | 'scatter';

const METRIC_OPTIONS = [
  { key: 'weight_kg', label: 'Ağırlık', unit: 'Kg', color: 'var(--emerald)', icon: '⚖️' },
  { key: 'bmi', label: 'BMI', unit: '', color: 'var(--amber)', icon: '📐' },
  { key: 'body_fat_percent', label: 'Vücut Yağ Oranı', unit: '%', color: 'var(--rose)', icon: '💧' },
  { key: 'body_fat_mass_kg', label: 'Vücut Yağ Ağırlığı', unit: 'Kg', color: 'var(--rose)', icon: '⚖️' },
  { key: 'skeletal_muscle_percent', label: 'İskelet Kası %', unit: '%', color: 'var(--blue)', icon: '🦴' },
  { key: 'skeletal_muscle_mass_kg', label: 'İskelet Kası Ağırlığı', unit: 'Kg', color: 'var(--blue)', icon: '🏋️' },
  { key: 'muscle_percent', label: 'Kas Oranı', unit: '%', color: 'var(--indigo)', icon: '💪' },
  { key: 'muscle_mass_kg', label: 'Kas Ağırlığı', unit: 'Kg', color: 'var(--indigo)', icon: '🏋️‍♂️' },
  { key: 'water_percent', label: 'Su Oranı', unit: '%', color: 'var(--blue)', icon: '🌊' },
  { key: 'water_mass_kg', label: 'Vücut Sıvı Ağırlığı', unit: 'Kg', color: 'var(--blue)', icon: '💧' },
  { key: 'visceral_fat_rating', label: 'İç Organ Yağı (V-Yağ)', unit: '', color: 'var(--rose)', icon: '⚠️' },
  { key: 'bone_mass_kg', label: 'Kemik Kütlesi', unit: 'Kg', color: 'var(--text-muted)', icon: '🦴' },
  { key: 'bmr_calories', label: 'Bazal Metabolizma', unit: 'kcal', color: 'var(--amber)', icon: '🔥' },
  { key: 'protein_percent', label: 'Protein Oranı', unit: '%', color: 'var(--emerald)', icon: '🥩' },
  { key: 'obesity_degree_percent', label: 'Obezite Derecesi', unit: '%', color: 'var(--rose)', icon: '📈' },
  { key: 'metabolic_age', label: 'Metabolik Yaş', unit: 'Yaş', color: 'var(--rose)', icon: '🎂' }
];

function parseScaleTimestamp(rawDate: string): number {
  const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(rawDate)
    ? rawDate.replace(' ', 'T')
    : rawDate;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? 0 : ms;
}

function getNumericMetric(log: ScaleLog | undefined, key: string): number | null {
  if (!log) return null;
  const raw = (log as unknown as Record<string, unknown>)[key];
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) && !Number.isNaN(num) ? num : null;
}

export function SmartScaleTrendDashboard({
  logs,
  referenceProfile,
  onSaveReferenceProfile,
  onOpenScanModal,
  onDeleteLog
}: SmartScaleTrendDashboardProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('single');
  const [selectedMetric, setSelectedMetric] = useState('weight_kg');
  const [chartType, setChartType] = useState<ChartType>('line');
  const [timeRange, setTimeRange] = useState<ScaleTimeRange>('all');
  const [yAxisMode, setYAxisMode] = useState<ScaleYAxisMode>('wide');
  const [hoveredPoint, setHoveredPoint] = useState<{ idx: number; val: number; date: string; x: number; y: number } | null>(null);
  const [hoveredMulti, setHoveredMulti] = useState<{ label: string; valueText: string; date: string; x: number; y: number; color: string } | null>(null);
  const [isHistoryOpen, setIsHistoryOpen] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [targetFatPct, setTargetFatPct] = useState<number>(15);

  // Biyometrik referans profili yerel state (DB'den gelir, değişiklikte PATCH ile kaydedilir)
  const [localGender, setLocalGender] = useState<BiologicalGender | null>(referenceProfile?.gender ?? null);
  const [heightInput, setHeightInput] = useState<string>(
    referenceProfile?.height_cm ? String(referenceProfile.height_cm) : ''
  );
  const [ageInput, setAgeInput] = useState<string>(
    referenceProfile?.age_years ? String(referenceProfile.age_years) : ''
  );
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    setLocalGender(referenceProfile?.gender ?? null);
    setHeightInput(referenceProfile?.height_cm ? String(referenceProfile.height_cm) : '');
    setAgeInput(referenceProfile?.age_years ? String(referenceProfile.age_years) : '');
  }, [referenceProfile?.gender, referenceProfile?.height_cm, referenceProfile?.age_years]);

  // Çoklu metrik karşılaştırma state'i
  const [selectedMultiMetrics, setSelectedMultiMetrics] = useState<string[]>([
    'weight_kg', 'body_fat_percent', 'muscle_percent', 'water_percent'
  ]);

  const currentOption = METRIC_OPTIONS.find(m => m.key === selectedMetric) || METRIC_OPTIONS[0];

  // Tarihe göre deterministik sıralanmış loglar (Safari/Chrome uyumlu)
  const sortedLogs = [...logs].sort((a, b) => {
    const diff = parseScaleTimestamp(a.measurement_date) - parseScaleTimestamp(b.measurement_date);
    if (diff !== 0) return diff;
    return a.measurement_date.localeCompare(b.measurement_date);
  });

  // Seçili zaman aralığına göre filtrelenmiş loglar (Grafikler için)
  const filteredLogs = filterLogsByTimeRange(sortedLogs, timeRange);

  const latestLog = sortedLogs[sortedLogs.length - 1];
  const prevLog = sortedLogs[sortedLogs.length - 2];

  // Son ölçümden fallback boy/yaş çıkarımı
  const fallbackHeightFromLogs = [...sortedLogs].reverse().find(l => typeof l.height_cm === 'number' && l.height_cm > 0)?.height_cm ?? null;
  const fallbackAgeFromLogs = [...sortedLogs].reverse().find(l => typeof l.actual_age === 'number' && l.actual_age > 0)?.actual_age ?? null;

  const parsedHeightInput = Number(heightInput);
  const parsedAgeInput = Number(ageInput);

  const effectiveProfile: BiometricReferenceProfile = {
    gender: localGender,
    heightCm:
      heightInput.trim() !== '' && Number.isFinite(parsedHeightInput) && parsedHeightInput >= 80 && parsedHeightInput <= 250
        ? Math.round(parsedHeightInput)
        : fallbackHeightFromLogs,
    ageYears:
      ageInput.trim() !== '' && Number.isFinite(parsedAgeInput) && parsedAgeInput >= 5 && parsedAgeInput <= 120
        ? Math.round(parsedAgeInput)
        : fallbackAgeFromLogs
  };

  const latestWeightKg = getNumericMetric(latestLog, 'weight_kg');
  const activeThreshold = getMetricThreshold(selectedMetric, effectiveProfile, latestWeightKg);

  const handleSelectGender = async (nextGender: BiologicalGender) => {
    setLocalGender(nextGender);
    if (!onSaveReferenceProfile) return;
    setSavingProfile(true);
    try {
      await onSaveReferenceProfile({
        gender: nextGender,
        height_cm: effectiveProfile.heightCm,
        age_years: effectiveProfile.ageYears
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveBiometricInputs = async () => {
    if (!onSaveReferenceProfile) return;
    const hVal = heightInput.trim() === '' ? null : Math.round(Number(heightInput));
    const aVal = ageInput.trim() === '' ? null : Math.round(Number(ageInput));
    setSavingProfile(true);
    try {
      await onSaveReferenceProfile({
        gender: localGender,
        height_cm: hVal !== null && Number.isFinite(hVal) ? hVal : null,
        age_years: aVal !== null && Number.isFinite(aVal) ? aVal : null
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const metricValues = filteredLogs
    .map(l => ({
      date: l.measurement_date,
      value: getNumericMetric(l, selectedMetric)
    }))
    .filter((item): item is { date: string; value: number } => item.value !== null);

  const latestValue = getNumericMetric(latestLog, selectedMetric);
  const prevValue = getNumericMetric(prevLog, selectedMetric);
  const latestEvaluation = latestValue !== null ? evaluateMetricStatus(latestValue, activeThreshold) : null;

  let deltaText = '';
  let deltaColor = 'var(--text-muted)';

  if (latestValue !== null && prevValue !== null) {
    const diff = Math.round((latestValue - prevValue) * 100) / 100;
    if (diff > 0) {
      deltaText = `+${diff} ${currentOption.unit} (Son ölçüme göre)`;
      deltaColor = selectedMetric.includes('fat') ? 'var(--rose)' : 'var(--emerald)';
    } else if (diff < 0) {
      deltaText = `${diff} ${currentOption.unit} (Son ölçüme göre)`;
      deltaColor = selectedMetric.includes('fat') ? 'var(--emerald)' : 'var(--rose)';
    } else {
      deltaText = 'Değişim yok';
    }
  }

  // Y Eksen Skala Hesaplamaları (Geniş: Eşikler Dahil vs Yakın: Veriye Odaklan)
  const rawNumbers = metricValues.map(m => m.value);
  const { yMin, yMax } = computeChartYBounds(rawNumbers, activeThreshold, yAxisMode);
  const yRange = yMax - yMin || 1;

  const ticksCount = 5;
  const yTicks = Array.from({ length: ticksCount }, (_, i) => {
    const val = yMin + (yRange / (ticksCount - 1)) * i;
    return Math.round(val * 10) / 10;
  });

  const svgWidth = 640;
  const svgHeight = 256;
  const paddingLeft = 56;
  const paddingRight = 72;
  const paddingTop = 34;
  const paddingBottom = 44;
  const plotInsetX = 28;

  const chartWidth = svgWidth - paddingLeft - paddingRight;
  const usableWidth = Math.max(40, chartWidth - plotInsetX * 2);
  const chartHeight = svgHeight - paddingTop - paddingBottom;

  const valToY = (v: number) => paddingTop + chartHeight - ((v - yMin) / yRange) * chartHeight;
  const clampY = (y: number) => Math.max(paddingTop, Math.min(paddingTop + chartHeight, y));

  const getPlotX = (idx: number, total: number) => {
    if (total <= 1) return paddingLeft + chartWidth / 2;
    return paddingLeft + plotInsetX + (idx / (total - 1)) * usableWidth;
  };

  const points = metricValues.map((m, idx) => {
    const val = m.value;
    const x = getPlotX(idx, metricValues.length);
    const y = valToY(val);
    const status = evaluateMetricStatus(val, activeThreshold);
    return { x, y, val, date: m.date, status };
  });

  // 5 Bölgeli Yatay Bant Koordinatları (SVG y ekseni yukarıdan aşağı artar)
  const zoneBands = [
    { key: 'critical_high', from: activeThreshold.highCritical, to: yMax, fill: 'color-mix(in oklab, var(--rose) 10%, transparent)' },
    { key: 'high', from: activeThreshold.healthyMax, to: activeThreshold.highCritical, fill: 'color-mix(in oklab, var(--amber) 10%, transparent)' },
    { key: 'healthy', from: activeThreshold.healthyMin, to: activeThreshold.healthyMax, fill: 'color-mix(in oklab, var(--emerald) 14%, transparent)' },
    { key: 'low', from: activeThreshold.lowCritical, to: activeThreshold.healthyMin, fill: 'color-mix(in oklab, var(--amber) 10%, transparent)' },
    { key: 'critical_low', from: yMin, to: activeThreshold.lowCritical, fill: 'color-mix(in oklab, var(--rose) 10%, transparent)' }
  ]
    .map(b => {
      const topVal = Math.min(yMax, b.to);
      const botVal = Math.max(yMin, b.from);
      if (topVal <= botVal) return null;
      const yTop = clampY(valToY(topVal));
      const yBot = clampY(valToY(botVal));
      const h = Math.max(0, yBot - yTop);
      if (h < 0.5) return null;
      return { ...b, y: yTop, height: h };
    })
    .filter((b): b is { key: string; from: number; to: number; fill: string; y: number; height: number } => b !== null);

  const thresholdLines = [
    { key: 'highCritical', val: activeThreshold.highCritical, label: `Kritik ${activeThreshold.highCritical}`, color: 'var(--rose)', dash: '3 3' },
    { key: 'healthyMax', val: activeThreshold.healthyMax, label: `Üst ${activeThreshold.healthyMax}`, color: 'var(--emerald)', dash: '5 3' },
    { key: 'healthyMin', val: activeThreshold.healthyMin, label: `Alt ${activeThreshold.healthyMin}`, color: 'var(--emerald)', dash: '5 3' },
    { key: 'lowCritical', val: activeThreshold.lowCritical, label: `Kritik ${activeThreshold.lowCritical}`, color: 'var(--rose)', dash: '3 3' }
  ].filter(line => line.val >= yMin && line.val <= yMax);

  const linePathD = points.length > 0
    ? points.reduce((acc, p, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`, '')
    : '';

  const areaPathD = points.length > 0
    ? `${linePathD} L ${points[points.length - 1].x} ${paddingTop + chartHeight} L ${points[0].x} ${paddingTop + chartHeight} Z`
    : '';

  const toggleMultiMetric = (key: string) => {
    if (selectedMultiMetrics.includes(key)) {
      if (selectedMultiMetrics.length > 1) {
        setSelectedMultiMetrics(selectedMultiMetrics.filter(k => k !== key));
      }
    } else {
      setSelectedMultiMetrics([...selectedMultiMetrics, key]);
    }
  };

  // RADAR GRAFİK HESAPLAMALARI (Radar Chart Geometry)
  const radarMetrics = [
    { key: 'weight_kg', label: 'Ağırlık', max: 120, unit: 'kg' },
    { key: 'bmi', label: 'BMI', max: 40, unit: '' },
    { key: 'body_fat_percent', label: 'Yağ %', max: 40, unit: '%' },
    { key: 'muscle_percent', label: 'Kas %', max: 80, unit: '%' },
    { key: 'water_percent', label: 'Su %', max: 70, unit: '%' },
    { key: 'protein_percent', label: 'Protein %', max: 30, unit: '%' },
    { key: 'visceral_fat_rating', label: 'V-Yağ', max: 20, unit: '' },
    { key: 'metabolic_age', label: 'Met. Yaş', max: 60, unit: 'yaş' }
  ];

  const radarCenterX = 290;
  const radarCenterY = 170;
  const radarRadius = 92;
  const totalAxes = radarMetrics.length;

  const getRadarCoordinates = (index: number, valueRatio: number) => {
    const angle = (Math.PI * 2 / totalAxes) * index - Math.PI / 2;
    const r = radarRadius * Math.min(1, Math.max(0, valueRatio));
    return {
      x: radarCenterX + r * Math.cos(angle),
      y: radarCenterY + r * Math.sin(angle),
      angle
    };
  };

  const getRadarLabelCoordinates = (index: number, ratio: number) => {
    const angle = (Math.PI * 2 / totalAxes) * index - Math.PI / 2;
    const r = radarRadius * ratio;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const textAnchor: 'start' | 'middle' | 'end' = cos > 0.2 ? 'start' : cos < -0.2 ? 'end' : 'middle';
    const dy = sin > 0.5 ? 8 : sin < -0.5 ? -8 : 0;
    return {
      x: radarCenterX + r * cos,
      y: radarCenterY + r * sin + dy,
      textAnchor
    };
  };

  const latestRadarPoints = radarMetrics.map((rm, idx) => {
    const rawVal = getNumericMetric(latestLog, rm.key);
    const val = rawVal ?? 0;
    const ratio = val / rm.max;
    const th = getMetricThreshold(rm.key, effectiveProfile, latestWeightKg);
    const status = rawVal !== null ? evaluateMetricStatus(rawVal, th) : null;
    return { ...getRadarCoordinates(idx, ratio), val, hasValue: rawVal !== null, rm, status, th };
  });

  const radarHealthyOuterD =
    latestRadarPoints.reduce((acc, p, i) => {
      const pt = getRadarCoordinates(i, p.th.healthyMax / p.rm.max);
      return `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`;
    }, '') + ' Z';

  const radarHealthyInnerD =
    latestRadarPoints.reduce((acc, p, i) => {
      const pt = getRadarCoordinates(i, p.th.healthyMin / p.rm.max);
      return `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`;
    }, '') + ' Z';

  const radarHealthyBandD = `${radarHealthyOuterD} ${radarHealthyInnerD}`;

  const radarPolygonD = latestRadarPoints.reduce((acc, p, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`, '') + ' Z';

  // Matris üst özet sayacı (16 metrik)
  const matrixSummaryCounts = METRIC_OPTIONS.reduce(
    (acc, opt) => {
      const val = getNumericMetric(latestLog, opt.key);
      if (val === null) return acc;
      const th = getMetricThreshold(opt.key, effectiveProfile, latestWeightKg);
      const ev = evaluateMetricStatus(val, th);
      if (ev.zone === 'healthy') acc.healthy += 1;
      else if (ev.zone === 'low' || ev.zone === 'high') acc.borderline += 1;
      else acc.critical += 1;
      return acc;
    },
    { healthy: 0, borderline: 0, critical: 0 }
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Üst Kart: Akıllı Tartı Taraması Butonu & Özeti */}
      <div className="glass-card" style={{ padding: '18px', background: 'var(--surface-hero)', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>⚖️</span> Akıllı Tartı & Biyo-İmpedans Analitiği
          </div>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
            Yapay zeka ekran görüntüsü tarayıcısı ile tartı uygulamanızdaki 16+ metriği anında grafiklere dökün.
          </p>
        </div>

        <button
          type="button"
          className="btn-primary"
          onClick={onOpenScanModal}
          style={{
            width: 'auto',
            marginTop: 0,
            padding: '10px 16px',
            fontWeight: 800,
            background: 'var(--primary)',
            color: 'var(--primary-contrast)',
            boxShadow: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <span>📸</span>
          <span>TARTI EKRANI TARA (AI)</span>
        </button>
      </div>

      {/* Biyometrik Referans Profili Şeridi (Sağlıklı Aralık Kişiselleştirme) */}
      <div
        className="glass-card"
        style={{
          padding: '12px 14px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          border: '1px solid var(--border)'
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span>🎯 Referans Profili (Sağlıklı Eşik Kalibrasyonu)</span>
            {!localGender && (
              <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '999px', background: 'var(--amber-bg)', color: 'var(--amber)' }}>
                Varsayılan: Erkek
              </span>
            )}
          </div>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            Cinsiyet, boy ve yaş bilgisi sağlıklı aralıkları ve alt/üst risk eşiklerini size göre ayarlar.
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ display: 'inline-flex', background: 'var(--surface-subtle)', padding: '2px', borderRadius: '8px', border: '1px solid var(--border)' }}>
            {([
              { id: 'male', label: '♂ Erkek' },
              { id: 'female', label: '♀ Kadın' }
            ] as const).map(opt => {
              const active = localGender === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={savingProfile}
                  onClick={() => void handleSelectGender(opt.id)}
                  style={{
                    padding: '5px 10px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    fontWeight: 800,
                    border: 'none',
                    cursor: savingProfile ? 'wait' : 'pointer',
                    background: active ? 'var(--primary)' : 'transparent',
                    color: active ? 'var(--primary-contrast)' : 'var(--text-muted)'
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
            Boy:
            <input
              type="number"
              min={80}
              max={250}
              placeholder={fallbackHeightFromLogs ? String(fallbackHeightFromLogs) : '175'}
              value={heightInput}
              onChange={e => setHeightInput(e.target.value)}
              style={{
                width: '62px',
                padding: '4px 6px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                background: 'var(--surface-subtle)',
                color: 'var(--text-main)',
                fontSize: '12px',
                fontWeight: 700
              }}
            />
            <span>cm</span>
          </label>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
            Yaş:
            <input
              type="number"
              min={5}
              max={120}
              placeholder={fallbackAgeFromLogs ? String(fallbackAgeFromLogs) : '35'}
              value={ageInput}
              onChange={e => setAgeInput(e.target.value)}
              style={{
                width: '52px',
                padding: '4px 6px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                background: 'var(--surface-subtle)',
                color: 'var(--text-main)',
                fontSize: '12px',
                fontWeight: 700
              }}
            />
          </label>

          {onSaveReferenceProfile && (
            <button
              type="button"
              disabled={savingProfile}
              onClick={() => void handleSaveBiometricInputs()}
              style={{
                padding: '5px 10px',
                borderRadius: '6px',
                fontSize: '11px',
                fontWeight: 800,
                border: '1px solid color-mix(in oklab, var(--emerald) 30%, transparent)',
                background: 'var(--emerald-bg)',
                color: 'var(--emerald)',
                cursor: savingProfile ? 'wait' : 'pointer'
              }}
            >
              {savingProfile ? 'Kaydediliyor...' : 'Kaydet'}
            </button>
          )}
        </div>
      </div>

      {/* Görünüm Modu & Zaman Aralığı Sekme Barı */}
      <div className="glass-card" style={{ padding: '10px 14px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-muted)', marginRight: '2px' }}>Analiz:</span>
          {[
            { id: 'single', label: '📈 Tekli Metrik Trendi' },
            { id: 'multi', label: '🔀 Çoklu Karşılaştırma' },
            { id: 'radar', label: '🕸️ Radar' },
            { id: 'matrix', label: '📊 Metrik Matrisi' }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewMode(tab.id as ViewMode)}
              style={{
                padding: '7px 12px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 800,
                border: 'none',
                cursor: 'pointer',
                background: viewMode === tab.id ? 'var(--primary)' : 'var(--surface-subtle)',
                color: viewMode === tab.id ? 'var(--primary-contrast)' : 'var(--text-main)',
                boxShadow: 'none',
                transition: 'all 0.2s ease'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {(viewMode === 'single' || viewMode === 'multi') && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)' }}>Zaman Aralığı:</span>
            <div style={{ display: 'inline-flex', background: 'var(--surface-subtle)', padding: '2px', borderRadius: '8px', border: '1px solid var(--border)', gap: '2px' }}>
              {TIME_RANGE_OPTIONS.map(opt => {
                const active = timeRange === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setTimeRange(opt.key)}
                    style={{
                      padding: '5px 9px',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: 800,
                      border: 'none',
                      cursor: 'pointer',
                      background: active ? 'var(--primary)' : 'transparent',
                      color: active ? 'var(--primary-contrast)' : 'var(--text-muted)'
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
              ({filteredLogs.length}/{sortedLogs.length})
            </span>
          </div>
        )}
      </div>

      {/* ------------------ 🧬 BIA LBM HEDEF KİLO & PROTEİN KOÇ BANDI ------------------ */}
      {latestLog && latestLog.weight_kg > 0 && (latestLog.fat_free_mass_kg || latestLog.body_fat_percent) && (() => {
        const lbmKg = latestLog.fat_free_mass_kg && latestLog.fat_free_mass_kg > 0
          ? latestLog.fat_free_mass_kg
          : latestLog.weight_kg * (1 - (latestLog.body_fat_percent || 20) / 100);
        const targetWeightKg = lbmKg / (1 - targetFatPct / 100);
        const fatToLoseKg = Math.max(0, latestLog.weight_kg - targetWeightKg);
        const dailyProteinG = Math.round(lbmKg * 1.8);
        return (
          <div
            className="glass-card"
            style={{
              padding: '14px 16px',
              marginBottom: '12px',
              borderLeft: '4px solid var(--emerald)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)' }}>
                  🧬 BIA Vücut Kompozisyonu &amp; LBM Hedef Koçu
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  Sıfır AI kotalı deterministik analiz • Kas kütlesini (LBM) koruyarak yağ yakım hedefi
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '10px', fontWeight: 800, color: 'var(--text-muted)', marginRight: '4px' }}>Hedef Yağ:</span>
                {[12, 15, 18, 20, 22].map(pct => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setTargetFatPct(pct)}
                    style={{
                      padding: '4px 8px',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: 800,
                      border: `1px solid ${targetFatPct === pct ? 'var(--emerald)' : 'var(--border)'}`,
                      background: targetFatPct === pct ? 'var(--emerald-bg)' : 'var(--surface-subtle)',
                      color: targetFatPct === pct ? 'var(--emerald)' : 'var(--text-muted)',
                      cursor: 'pointer'
                    }}
                  >
                    %{pct}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '8px' }}>
              <div style={{ padding: '8px 10px', borderRadius: '8px', background: 'var(--surface-subtle)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>Yağsız Kütle (LBM)</div>
                <div style={{ fontSize: '15px', fontWeight: 900, color: 'var(--blue)' }}>{lbmKg.toFixed(1)} kg</div>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: '8px', background: 'var(--surface-subtle)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>%{targetFatPct} Yağda Hedef Kilo</div>
                <div style={{ fontSize: '15px', fontWeight: 900, color: 'var(--emerald)' }}>{targetWeightKg.toFixed(1)} kg</div>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: '8px', background: 'var(--surface-subtle)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>Verilecek Net Yağ</div>
                <div style={{ fontSize: '15px', fontWeight: 900, color: fatToLoseKg > 0 ? 'var(--amber)' : 'var(--emerald)' }}>
                  {fatToLoseKg > 0 ? `${fatToLoseKg.toFixed(1)} kg` : 'Hedefe Ulaşıldı 🎉'}
                </div>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: '8px', background: 'var(--surface-subtle)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>Günlük Protein Koçu (1.8g/LBM)</div>
                <div style={{ fontSize: '15px', fontWeight: 900, color: 'var(--indigo)' }}>{dailyProteinG} g/gün</div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ------------------ GÖRÜNÜM 1: TEKLİ METRİK TRENDİ ------------------ */}
      {viewMode === 'single' && (
        <div className="glass-card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}>
            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                İzlenecek Metriği Seçin:
              </label>
              <select
                value={selectedMetric}
                onChange={e => setSelectedMetric(e.target.value)}
                style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid var(--border)', fontWeight: 700, fontSize: '14px', background: 'var(--surface-subtle)', color: 'var(--text-main)', cursor: 'pointer' }}
              >
                {METRIC_OPTIONS.map(opt => (
                  <option key={opt.key} value={opt.key}>{opt.icon} {opt.label} ({opt.unit || 'puan'})</option>
                ))}
              </select>
            </div>

            {/* Grafik Türü & Y-Ekseni Aralığı Seçici */}
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <div>
                <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                  Grafik Stili:
                </label>
                <div style={{ display: 'flex', background: 'var(--surface-subtle)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border)', gap: '2px' }}>
                  {[
                    { type: 'line', label: '📈 Çizgi' },
                    { type: 'area', label: '📉 Alan' },
                    { type: 'bar', label: '📊 Sütun' },
                    { type: 'scatter', label: '📍 Nokta' }
                  ].map(item => (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() => setChartType(item.type as ChartType)}
                      style={{
                        padding: '6px 10px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 700,
                        border: 'none',
                        cursor: 'pointer',
                        background: chartType === item.type ? 'var(--primary)' : 'transparent',
                        color: chartType === item.type ? 'var(--primary-contrast)' : 'var(--text-muted)',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                  Dikey Skala:
                </label>
                <div style={{ display: 'flex', background: 'var(--surface-subtle)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border)', gap: '2px' }}>
                  {([
                    { mode: 'wide', label: '🌐 Geniş (Eşikler)' },
                    { mode: 'focused', label: '🔍 Yakın (Veri)' }
                  ] as const).map(item => (
                    <button
                      key={item.mode}
                      type="button"
                      onClick={() => setYAxisMode(item.mode)}
                      style={{
                        padding: '6px 10px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 700,
                        border: 'none',
                        cursor: 'pointer',
                        background: yAxisMode === item.mode ? 'var(--primary)' : 'transparent',
                        color: yAxisMode === item.mode ? 'var(--primary-contrast)' : 'var(--text-muted)',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Anlık Değer & Durum Kartı */}
            <div style={{ textAlign: 'right' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', justifyContent: 'flex-end' }}>
                {latestEvaluation && (
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 800,
                      padding: '3px 8px',
                      borderRadius: '999px',
                      background: latestEvaluation.bgColor,
                      color: latestEvaluation.color,
                      border: `1px solid ${latestEvaluation.borderColor}`
                    }}
                  >
                    {latestEvaluation.shortLabel}
                  </span>
                )}
                <div style={{ fontSize: '24px', fontWeight: 900, color: latestEvaluation?.color || currentOption.color }}>
                  {latestValue !== null ? `${latestValue} ${currentOption.unit}` : 'Veri Yok'}
                </div>
              </div>
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--emerald)', marginTop: '2px' }}>
                Sağlıklı Aralık: {activeThreshold.healthyMin} – {activeThreshold.healthyMax} {currentOption.unit}
              </div>
              <div style={{ fontSize: '11px', fontWeight: 700, color: deltaColor }}>
                {deltaText || (latestValue !== null ? 'Ölçüm Kayıtlı' : 'Ölçüm Bekleniyor')}
              </div>
            </div>
          </div>

          {/* SVG Grafik (İki Yönlü Sağlık Bantları & Eşikler) */}
          {metricValues.length > 0 ? (
            <div style={{ position: 'relative', width: '100%', overflowX: 'auto' }}>
              <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} style={{ width: '100%', height: 'auto', minHeight: '240px', overflow: 'visible' }}>
                <defs>
                  <linearGradient id={`grad-${selectedMetric}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" style={{ stopColor: currentOption.color }} stopOpacity="0.35" />
                    <stop offset="100%" style={{ stopColor: currentOption.color }} stopOpacity="0.0" />
                  </linearGradient>
                  <clipPath id={`clip-${selectedMetric}`}>
                    <rect x={paddingLeft} y={paddingTop} width={chartWidth} height={chartHeight} />
                  </clipPath>
                </defs>

                {/* 5 Bölgeli Yatay Sağlık Bantları */}
                <g clipPath={`url(#clip-${selectedMetric})`}>
                  {zoneBands.map(band => (
                    <rect
                      key={band.key}
                      x={paddingLeft}
                      y={band.y}
                      width={chartWidth}
                      height={band.height}
                      style={{ fill: band.fill }}
                    />
                  ))}
                </g>

                {/* Yatay Y Ekseni Kılavuz Çizgileri */}
                {yTicks.map((tick, i) => {
                  const yPos = valToY(tick);
                  return (
                    <g key={i}>
                      <line x1={paddingLeft} y1={yPos} x2={svgWidth - paddingRight} y2={yPos} style={{ stroke: 'var(--border)' }} strokeDasharray="4 4" strokeOpacity="0.55" />
                      <text x={paddingLeft - 10} y={yPos + 4} textAnchor="end" fontSize="10" fontWeight="600" style={{ fill: 'var(--text-muted)' }}>{tick}</text>
                    </g>
                  );
                })}

                {/* Alt / Üst Sağlıklı ve Kritik Eşik Çizgileri */}
                {thresholdLines.map(line => {
                  const yPos = valToY(line.val);
                  return (
                    <g key={line.key}>
                      <line
                        x1={paddingLeft}
                        y1={yPos}
                        x2={svgWidth - paddingRight}
                        y2={yPos}
                        style={{ stroke: line.color }}
                        strokeWidth="1.25"
                        strokeDasharray={line.dash}
                        strokeOpacity="0.85"
                      />
                      <text
                        x={svgWidth - paddingRight + 6}
                        y={yPos + 3}
                        textAnchor="start"
                        fontSize="9"
                        fontWeight="800"
                        style={{ fill: line.color }}
                      >
                        {line.label}
                      </text>
                    </g>
                  );
                })}

                {(chartType === 'area' || chartType === 'line') && points.length > 1 && (
                  <path d={areaPathD} fill={`url(#grad-${selectedMetric})`} opacity={chartType === 'area' ? 0.9 : 0.3} clipPath={`url(#clip-${selectedMetric})`} />
                )}

                {(chartType === 'line' || chartType === 'area') && points.length > 1 && (
                  <path d={linePathD} fill="none" style={{ stroke: currentOption.color }} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
                )}

                {chartType === 'bar' && points.map((p, idx) => {
                  const barWidth = Math.min(32, (usableWidth / Math.max(1, points.length)) * 0.5);
                  const barHeight = paddingTop + chartHeight - p.y;
                  return (
                    <rect key={idx} x={p.x - barWidth / 2} y={p.y} width={barWidth} height={Math.max(4, barHeight)} rx="4" fill={p.status.color} opacity={idx === points.length - 1 ? 0.95 : 0.72} />
                  );
                })}

                {points.map((p, idx) => {
                  const dateParts = p.date.split(' ');
                  const dateStr = dateParts[0].split('-').slice(1).join('/');
                  const timeStr = dateParts[1] ? dateParts[1].substring(0, 5) : '';
                  const showLabel = points.length <= 7 || idx === 0 || idx === points.length - 1 || hoveredPoint?.idx === idx || idx % Math.ceil(points.length / 6) === 0;

                  return (
                    <g
                      key={idx}
                      style={{ cursor: 'pointer' }}
                      onMouseEnter={() => setHoveredPoint({ idx, val: p.val, date: p.date, x: p.x, y: p.y })}
                      onMouseLeave={() => setHoveredPoint(null)}
                    >
                      <circle cx={p.x} cy={p.y} r={hoveredPoint?.idx === idx ? '7.5' : '5.5'} fill={p.status.color} strokeWidth="2" style={{ stroke: 'var(--surface)', transition: 'all 0.2s ease' }} />
                      {showLabel && hoveredPoint?.idx !== idx && (
                        <text x={p.x} y={p.y - 11} textAnchor="middle" fontSize="10.5" fontWeight="800" fill={p.status.color}>
                          {p.val} {currentOption.unit}
                        </text>
                      )}
                      {showLabel && (
                        <>
                          <text x={p.x} y={paddingTop + chartHeight + 18} textAnchor="middle" fontSize="10" fontWeight="700" style={{ fill: 'var(--text-main)' }}>{dateStr}</text>
                          {timeStr && <text x={p.x} y={paddingTop + chartHeight + 30} textAnchor="middle" fontSize="9" fontWeight="500" style={{ fill: 'var(--text-muted)' }}>{timeStr}</text>}
                        </>
                      )}
                    </g>
                  );
                })}

                {/* Hover Durum Tooltip'i */}
                {hoveredPoint && (() => {
                  const pt = points[hoveredPoint.idx];
                  if (!pt) return null;
                  const boxW = 166;
                  const boxH = 38;
                  const bx = Math.min(svgWidth - paddingRight - boxW, Math.max(paddingLeft, pt.x - boxW / 2));
                  const by = Math.max(4, pt.y - boxH - 12);
                  return (
                    <g pointerEvents="none">
                      <rect x={bx} y={by} width={boxW} height={boxH} rx="7" style={{ fill: 'var(--surface-elevated)' }} stroke={pt.status.color} strokeWidth="1.5" />
                      <text x={bx + boxW / 2} y={by + 15} textAnchor="middle" fontSize="10.5" fontWeight="800" style={{ fill: 'var(--text-main)' }}>
                        {pt.val} {currentOption.unit} • {pt.date.slice(0, 10)}
                      </text>
                      <text x={bx + boxW / 2} y={by + 30} textAnchor="middle" fontSize="9.5" fontWeight="800" fill={pt.status.color}>
                        {pt.status.label}
                      </text>
                    </g>
                  );
                })()}
              </svg>

              {/* İki Yönlü Eşik Lejantı */}
              <div
                style={{
                  marginTop: '10px',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  fontSize: '11px'
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                  <span style={{ color: 'var(--rose)', fontWeight: 700 }}>
                    ● Çok Düşük (&lt;{activeThreshold.lowCritical})
                  </span>
                  <span style={{ color: 'var(--amber)', fontWeight: 700 }}>
                    ● Sınır Alt ({activeThreshold.lowCritical}–{activeThreshold.healthyMin})
                  </span>
                  <span style={{ color: 'var(--emerald)', fontWeight: 800 }}>
                    ● Sağlıklı ({activeThreshold.healthyMin}–{activeThreshold.healthyMax})
                  </span>
                  <span style={{ color: 'var(--amber)', fontWeight: 700 }}>
                    ● Sınır Üst ({activeThreshold.healthyMax}–{activeThreshold.highCritical})
                  </span>
                  <span style={{ color: 'var(--rose)', fontWeight: 700 }}>
                    ● Çok Yüksek (&gt;{activeThreshold.highCritical})
                  </span>
                </div>
                <span style={{ color: 'var(--text-muted)', fontSize: '10.5px', fontWeight: 600 }}>
                  {activeThreshold.basisLabel}
                </span>
              </div>

              {points.length === 1 && (
                <div style={{ textAlign: 'center', marginTop: '10px', padding: '8px 12px', background: 'var(--surface-subtle)', borderRadius: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
                  ℹ️ <strong>Seçili aralıkta 1 ölçüm var ({points[0].val} {currentOption.unit}).</strong> Trend çizgisi için daha geniş bir zaman aralığı seçin veya yeni tartı taraması ekleyin.
                </div>
              )}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)', fontSize: '13px' }}>
              {sortedLogs.length > 0
                ? 'Seçili zaman aralığında bu metrik için ölçüm bulunmuyor. Üstten daha geniş bir aralık (ör. 6A, 1Y veya Tümü) seçebilirsiniz.'
                : 'Bu metrik için henüz ölçüm kaydı bulunmuyor. Tartı ekran görüntünüzü yükleyerek kaydetmeye başlayın!'}
            </div>
          )}
        </div>
      )}

      {/* ------------------ GÖRÜNÜM 2: ÇOKLU ÇİZGİ KARŞILAŞTIRMA ------------------ */}
      {viewMode === 'multi' && (
        <div className="glass-card" style={{ padding: '20px' }}>
          <div style={{ marginBottom: '12px' }}>
            <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, display: 'block', marginBottom: '8px' }}>
              Grafikte Karşılaştırılacak Metrikleri Seçin:
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {METRIC_OPTIONS.map(opt => {
                const isSelected = selectedMultiMetrics.includes(opt.key);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => toggleMultiMetric(opt.key)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '20px',
                      fontSize: '12px',
                      fontWeight: 700,
                      border: isSelected ? `1px solid color-mix(in oklab, ${opt.color} 45%, transparent)` : '1px solid var(--border)',
                      cursor: 'pointer',
                      background: isSelected ? `color-mix(in oklab, ${opt.color} 14%, transparent)` : 'transparent',
                      color: isSelected ? opt.color : 'var(--text-muted)',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    {isSelected ? '✓ ' : '+ '}{opt.icon} {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Seçili Metriklerin Güncel Değer Lejantı (Çakışmasız Okuma) */}
          {filteredLogs.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '12px', padding: '8px 12px', borderRadius: '8px', background: 'var(--surface-subtle)', border: '1px solid var(--border)' }}>
              {selectedMultiMetrics.map(metricKey => {
                const opt = METRIC_OPTIONS.find(m => m.key === metricKey) || METRIC_OPTIONS[0];
                const lastVal = getNumericMetric(latestLog, metricKey);
                const th = getMetricThreshold(metricKey, effectiveProfile, latestWeightKg);
                const status = lastVal !== null ? evaluateMetricStatus(lastVal, th) : null;
                return (
                  <div key={metricKey} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: 700 }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: opt.color, display: 'inline-block' }} />
                    <span style={{ color: 'var(--text-muted)' }}>{opt.label}:</span>
                    <span style={{ color: opt.color, fontWeight: 800 }}>
                      {lastVal !== null ? `${lastVal} ${opt.unit}`.trim() : '—'}
                    </span>
                    {status && (
                      <span style={{ fontSize: '10px', fontWeight: 800, color: status.color }}>
                        ({status.shortLabel})
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Çoklu Normalize Çizgi Grafiği */}
          {filteredLogs.length > 0 ? (
            <div style={{ position: 'relative', width: '100%', overflowX: 'auto' }}>
              <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} style={{ width: '100%', height: 'auto', minHeight: '240px', overflow: 'visible' }}>
                {/* % Kılavuz Çizgileri */}
                {[0, 25, 50, 75, 100].map((pct, idx) => {
                  const yPos = paddingTop + chartHeight - (pct / 100) * chartHeight;
                  return (
                    <g key={idx}>
                      <line x1={paddingLeft} y1={yPos} x2={svgWidth - paddingRight} y2={yPos} style={{ stroke: 'var(--border)' }} strokeDasharray="4 4" strokeOpacity="0.5" />
                      <text x={paddingLeft - 10} y={yPos + 4} textAnchor="end" fontSize="10" fontWeight="600" style={{ fill: 'var(--text-muted)' }}>%{pct}</text>
                    </g>
                  );
                })}

                {/* Her Seçili Metrik İçin Çizgi Çiz (Yalnızca gerçek veri olan noktalar!) */}
                {selectedMultiMetrics.map(metricKey => {
                  const opt = METRIC_OPTIONS.find(m => m.key === metricKey) || METRIC_OPTIONS[0];
                  const validEntries = filteredLogs
                    .map((l, i) => ({ idx: i, val: getNumericMetric(l, metricKey), date: l.measurement_date }))
                    .filter((entry): entry is { idx: number; val: number; date: string } => entry.val !== null);

                  if (validEntries.length === 0) return null;

                  const vals = validEntries.map(e => e.val);
                  const minV = Math.min(...vals);
                  const maxV = Math.max(...vals);
                  const rangeV = maxV - minV;

                  const mPoints = validEntries.map(entry => {
                    const normRatio = rangeV === 0 ? 0.5 : (entry.val - minV) / rangeV;
                    const x = getPlotX(entry.idx, filteredLogs.length);
                    const y = paddingTop + chartHeight - (normRatio * 0.8 + 0.1) * chartHeight;
                    return { x, y, rawV: entry.val, date: entry.date };
                  });

                  const pathD = mPoints.reduce((acc, p, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`, '');

                  return (
                    <g key={metricKey}>
                      {mPoints.length > 1 && (
                        <path d={pathD} fill="none" style={{ stroke: opt.color }} strokeWidth="2.5" strokeLinecap="round" opacity="0.9" />
                      )}
                      {mPoints.map((p, pIdx) => (
                        <circle
                          key={pIdx}
                          cx={p.x}
                          cy={p.y}
                          r="4.5"
                          strokeWidth="1.5"
                          style={{ fill: opt.color, stroke: 'var(--surface)', cursor: 'pointer' }}
                          onMouseEnter={() => setHoveredMulti({
                            label: opt.label,
                            valueText: `${p.rawV} ${opt.unit}`.trim(),
                            date: p.date.split(' ')[0],
                            x: p.x,
                            y: p.y,
                            color: opt.color
                          })}
                          onMouseLeave={() => setHoveredMulti(null)}
                        />
                      ))}
                    </g>
                  );
                })}

                {/* X Eksen Tarihleri */}
                {filteredLogs.map((l, i) => {
                  const showDateTick = filteredLogs.length <= 7 || i === 0 || i === filteredLogs.length - 1 || i % Math.ceil(filteredLogs.length / 6) === 0;
                  if (!showDateTick) return null;
                  const x = getPlotX(i, filteredLogs.length);
                  const dateStr = l.measurement_date.split(' ')[0].split('-').slice(1).join('/');
                  return (
                    <text key={i} x={x} y={paddingTop + chartHeight + 20} textAnchor="middle" fontSize="10" fontWeight="700" style={{ fill: 'var(--text-main)' }}>
                      {dateStr}
                    </text>
                  );
                })}

                {/* Hover Tooltip */}
                {hoveredMulti && (
                  <g pointerEvents="none">
                    <rect
                      x={Math.min(svgWidth - 155, Math.max(paddingLeft, hoveredMulti.x - 68))}
                      y={Math.max(4, hoveredMulti.y - 36)}
                      width="136"
                      height="26"
                      rx="6"
                      style={{ fill: 'var(--surface-elevated)', stroke: hoveredMulti.color }}
                      strokeWidth="1.5"
                    />
                    <text
                      x={Math.min(svgWidth - 155, Math.max(paddingLeft, hoveredMulti.x - 68)) + 68}
                      y={Math.max(4, hoveredMulti.y - 36) + 17}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="800"
                      style={{ fill: 'var(--text-main)' }}
                    >
                      {hoveredMulti.label}: {hoveredMulti.valueText}
                    </text>
                  </g>
                )}
              </svg>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)', fontSize: '13px' }}>Henüz tartı verisi bulunmuyor.</div>
          )}
        </div>
      )}

      {/* ------------------ GÖRÜNÜM 3: VÜCUT KOMPOZİSYONU RADARI (360° Radar Chart) ------------------ */}
      {viewMode === 'radar' && (
        <div className="glass-card" style={{ padding: '20px', textAlign: 'center' }}>
          <div style={{ fontSize: '15px', fontWeight: 800, marginBottom: '4px', color: 'var(--text-main)' }}>
            🕸️ 360° Vücut Kompozisyonu Radarı
          </div>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>
            Son biyo-impedans taramanızın 8 temel parametredeki bütünsel profili
          </p>

          {latestLog ? (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
              <svg viewBox="0 0 580 340" style={{ width: '100%', maxWidth: '580px', height: 'auto', overflow: 'visible' }}>
                {/* Radar Ağ Arka Plan Poligonları (%25, %50, %75, %100) */}
                {[0.25, 0.5, 0.75, 1.0].map((level, lIdx) => {
                  const polyPoints = radarMetrics.map((_, i) => getRadarCoordinates(i, level));
                  const pathD = polyPoints.reduce((acc, p, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`, '') + ' Z';
                  return (
                    <path key={lIdx} d={pathD} fill="none" style={{ stroke: 'var(--border)' }} strokeDasharray={level === 1.0 ? 'none' : '3 3'} strokeOpacity="0.7" />
                  );
                })}

                {/* Sağlıklı Aralık Referans Bandı (Yeşil Halka) */}
                <path
                  d={radarHealthyBandD}
                  fillRule="evenodd"
                  style={{
                    fill: 'color-mix(in oklab, var(--emerald) 14%, transparent)',
                    stroke: 'color-mix(in oklab, var(--emerald) 40%, transparent)'
                  }}
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />

                {/* Eksen Çizgileri & Değerli Dış Etiketler (Çakışmasız Yerleşim) */}
                {radarMetrics.map((rm, i) => {
                  const endPos = getRadarCoordinates(i, 1.0);
                  const labelPos = getRadarLabelCoordinates(i, 1.24);
                  const pt = latestRadarPoints[i];
                  const valLabel = pt.hasValue ? `${pt.val}${rm.unit ? ` ${rm.unit}` : ''}` : '—';
                  return (
                    <g key={i}>
                      <line x1={radarCenterX} y1={radarCenterY} x2={endPos.x} y2={endPos.y} style={{ stroke: 'var(--border)' }} strokeOpacity="0.6" />
                      <text
                        x={labelPos.x}
                        y={labelPos.y}
                        textAnchor={labelPos.textAnchor}
                        fontSize="11"
                        fontWeight="800"
                        style={{ fill: 'var(--text-main)' }}
                      >
                        <tspan x={labelPos.x} dy="0">{rm.label}</tspan>
                        <tspan x={labelPos.x} dy="13" style={{ fill: pt.status?.color || 'var(--emerald)' }} fontSize="10" fontWeight="900">{valLabel}</tspan>
                      </text>
                    </g>
                  );
                })}

                {/* Son Ölçüm Veri Poligonu */}
                <path
                  d={radarPolygonD}
                  style={{
                    fill: 'color-mix(in oklab, var(--blue) 18%, transparent)',
                    stroke: 'var(--blue)'
                  }}
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                />

                {/* Veri Noktaları (Durum Renginde) */}
                {latestRadarPoints.map((p, i) => (
                  <circle key={i} cx={p.x} cy={p.y} r="5.5" style={{ fill: p.status?.color || 'var(--blue)', stroke: 'var(--surface)' }} strokeWidth="2" />
                ))}
              </svg>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)' }}>Radar grafiği oluşturmak için henüz ölçüm kaydı yok.</div>
          )}
          {latestLog && (
            <div style={{ marginTop: '8px', fontSize: '11px', color: 'var(--text-muted)' }}>
              Yeşil halka: referans sağlıklı aralık • Nokta rengi: <strong style={{ color: 'var(--emerald)' }}>Sağlıklı</strong> / <strong style={{ color: 'var(--amber)' }}>Sınırda</strong> / <strong style={{ color: 'var(--rose)' }}>Kritik</strong>
            </div>
          )}
        </div>
      )}

      {/* ------------------ GÖRÜNÜM 4: BİYO-İMPEDANS MATRİSİ (All Metrics Cards + Sparklines) ------------------ */}
      {viewMode === 'matrix' && (
        <div className="glass-card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
            <div>
              <div style={{ fontSize: '15px', fontWeight: 800, marginBottom: '2px', color: 'var(--text-main)' }}>
                📊 Tüm Biyo-İmpedans Metrik Matrisi
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                Son ölçümünüzün 16 metriği, sağlıklı eşik ölçekleri ve mini trend çizgileri
              </p>
            </div>
            {latestLog && (
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', fontSize: '11px', fontWeight: 800 }}>
                <span style={{ padding: '4px 8px', borderRadius: '999px', background: 'var(--emerald-bg)', color: 'var(--emerald)' }}>
                  ✓ {matrixSummaryCounts.healthy} Sağlıklı
                </span>
                <span style={{ padding: '4px 8px', borderRadius: '999px', background: 'var(--amber-bg)', color: 'var(--amber)' }}>
                  ! {matrixSummaryCounts.borderline} Sınırda
                </span>
                <span style={{ padding: '4px 8px', borderRadius: '999px', background: 'var(--rose-bg)', color: 'var(--rose)' }}>
                  ✕ {matrixSummaryCounts.critical} Kritik
                </span>
              </div>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '12px' }}>
            {METRIC_OPTIONS.map(opt => {
              const currentVal = getNumericMetric(latestLog, opt.key);
              const previousVal = getNumericMetric(prevLog, opt.key);
              const th = getMetricThreshold(opt.key, effectiveProfile, latestWeightKg);
              const evalStatus = currentVal !== null ? evaluateMetricStatus(currentVal, th) : null;
              const gaugePct = currentVal !== null ? computeGaugePositionPercent(currentVal, th) : null;
              const allVals = sortedLogs
                .map(l => getNumericMetric(l, opt.key))
                .filter((v): v is number => v !== null);

              let diffText = '—';
              let diffColor = 'var(--text-muted)';
              if (currentVal !== null && previousVal !== null) {
                const diff = Math.round((currentVal - previousVal) * 100) / 100;
                if (diff > 0) {
                  diffText = `▲ +${diff} ${opt.unit}`;
                  diffColor = opt.key.includes('fat') ? 'var(--rose)' : 'var(--emerald)';
                } else if (diff < 0) {
                  diffText = `▼ ${diff} ${opt.unit}`;
                  diffColor = opt.key.includes('fat') ? 'var(--emerald)' : 'var(--rose)';
                } else {
                  diffText = '= Değişim yok';
                }
              }

              // Mini Sparkline SVG Path
              let sparklineD = '';
              if (allVals.length > 1) {
                const sMin = Math.min(...allVals);
                const sMax = Math.max(...allVals);
                const sRange = sMax - sMin || 1;
                const sW = 60;
                const sH = 20;
                sparklineD = allVals.reduce((acc, v, i) => {
                  const sx = (i / (allVals.length - 1)) * sW;
                  const sy = sH - ((v - sMin) / sRange) * (sH - 4) - 2;
                  return `${acc} ${i === 0 ? 'M' : 'L'} ${sx} ${sy}`;
                }, '');
              }

              // 5 segmentli ölçek barı genişlikleri
              const span = Math.max(0.01, th.displayMax - th.displayMin);
              const seg1 = Math.max(0, ((th.lowCritical - th.displayMin) / span) * 100);
              const seg2 = Math.max(0, ((th.healthyMin - th.lowCritical) / span) * 100);
              const seg3 = Math.max(0, ((th.healthyMax - th.healthyMin) / span) * 100);
              const seg4 = Math.max(0, ((th.highCritical - th.healthyMax) / span) * 100);
              const seg5 = Math.max(0, 100 - (seg1 + seg2 + seg3 + seg4));

              return (
                <div
                  key={opt.key}
                  style={{
                    padding: '14px',
                    borderRadius: '12px',
                    background: 'var(--surface-subtle)',
                    border: `1px solid ${evalStatus ? evalStatus.borderColor : 'var(--border)'}`,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '8px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-muted)' }}>
                      {opt.icon} {opt.label}
                    </span>
                    {sparklineD && (
                      <svg width="60" height="20" style={{ overflow: 'visible', flexShrink: 0 }}>
                        <path d={sparklineD} fill="none" style={{ stroke: evalStatus?.color || opt.color }} strokeWidth="2" strokeLinecap="round" />
                      </svg>
                    )}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '6px' }}>
                    <div style={{ fontSize: '20px', fontWeight: 900, color: evalStatus?.color || opt.color }}>
                      {currentVal !== null ? `${currentVal} ${opt.unit}` : '—'}
                    </div>
                    {evalStatus && (
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 800,
                          padding: '2px 7px',
                          borderRadius: '999px',
                          background: evalStatus.bgColor,
                          color: evalStatus.color
                        }}
                      >
                        {evalStatus.shortLabel}
                      </span>
                    )}
                  </div>

                  {/* 5 Segmentli İki Yönlü Sağlık Ölçeği */}
                  <div style={{ position: 'relative', width: '100%', paddingTop: '4px', paddingBottom: '2px' }}>
                    <div style={{ display: 'flex', width: '100%', height: '6px', borderRadius: '999px', overflow: 'hidden', background: 'var(--border)' }}>
                      <div style={{ width: `${seg1}%`, background: 'var(--rose)', opacity: 0.7 }} />
                      <div style={{ width: `${seg2}%`, background: 'var(--amber)', opacity: 0.75 }} />
                      <div style={{ width: `${seg3}%`, background: 'var(--emerald)', opacity: 0.85 }} />
                      <div style={{ width: `${seg4}%`, background: 'var(--amber)', opacity: 0.75 }} />
                      <div style={{ width: `${seg5}%`, background: 'var(--rose)', opacity: 0.7 }} />
                    </div>
                    {gaugePct !== null && (
                      <div
                        style={{
                          position: 'absolute',
                          top: '1px',
                          left: `${gaugePct}%`,
                          transform: 'translateX(-50%)',
                          width: '10px',
                          height: '12px',
                          borderRadius: '3px',
                          background: evalStatus?.color || 'var(--text-main)',
                          border: '2px solid var(--surface)',
                          boxShadow: 'none'
                        }}
                      />
                    )}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '10.5px' }}>
                    <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                      Sağlıklı: {th.healthyMin}–{th.healthyMax}
                    </span>
                    <span style={{ fontWeight: 700, color: diffColor }}>
                      {diffText}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ------------------ KAYITLI TARTI ÖLÇÜMLERİ GEÇMİŞİ & TEKİL SİLME ------------------ */}
      {sortedLogs.length > 0 && onDeleteLog && (
        <div className="glass-card" style={{ padding: '14px 18px' }}>
          <button
            type="button"
            onClick={() => setIsHistoryOpen(!isHistoryOpen)}
            style={{
              width: '100%',
              background: 'none',
              border: 'none',
              padding: 0,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              cursor: 'pointer',
              color: 'var(--text-main)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 800 }}>
              <span>📋</span>
              <span>Kayıtlı Tartı Ölçümleri ({sortedLogs.length})</span>
            </div>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
              <span>{isHistoryOpen ? 'Gizle' : 'Göster'}</span>
              {isHistoryOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </span>
          </button>

          {isHistoryOpen && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '12px', maxHeight: '260px', overflowY: 'auto' }}>
              {[...sortedLogs].reverse().map(log => {
                const isDeleting = deletingId === log.id;
                return (
                  <div
                    key={log.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      backgroundColor: 'var(--surface-subtle)',
                      border: '1px solid var(--border)'
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span className="tabular-nums" style={{ fontSize: '14px', fontWeight: 900, color: 'var(--emerald)' }}>
                          {log.weight_kg} Kg
                        </span>
                        <span className="tabular-nums" style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                          📅 {log.measurement_date}
                        </span>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', fontSize: '11px', color: 'var(--text-muted)' }}>
                        {log.bmi !== null && log.bmi !== undefined && (
                          <span>BMI: <strong style={{ color: 'var(--text-main)' }}>{log.bmi}</strong></span>
                        )}
                        {log.body_fat_percent !== null && log.body_fat_percent !== undefined && (
                          <span>Yağ: <strong style={{ color: 'var(--rose)' }}>%{log.body_fat_percent}</strong></span>
                        )}
                        {log.muscle_percent !== null && log.muscle_percent !== undefined && (
                          <span>Kas: <strong style={{ color: 'var(--indigo)' }}>%{log.muscle_percent}</strong></span>
                        )}
                        {log.water_percent !== null && log.water_percent !== undefined && (
                          <span>Su: <strong style={{ color: 'var(--blue)' }}>%{log.water_percent}</strong></span>
                        )}
                        {log.notes && (
                          <span style={{ fontStyle: 'italic' }}>• {log.notes}</span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={async () => {
                        setDeletingId(log.id);
                        try {
                          await onDeleteLog(log.id);
                        } finally {
                          setDeletingId(null);
                        }
                      }}
                      title="Ölçümü Sil"
                      aria-label={`${log.measurement_date} ölçümünü sil`}
                      style={{
                        minWidth: '34px',
                        minHeight: '34px',
                        padding: '6px',
                        borderRadius: '8px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'var(--surface)',
                        color: 'var(--rose)',
                        cursor: isDeleting ? 'wait' : 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        opacity: isDeleting ? 0.5 : 1
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
