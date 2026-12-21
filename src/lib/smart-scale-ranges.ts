import { getTodayTurkeyDate, shiftTurkeyDate } from '@/lib/date-utils';

export type BiologicalGender = 'male' | 'female';

export type ScaleZone =
  | 'critical_low'
  | 'low'
  | 'healthy'
  | 'high'
  | 'critical_high';

export type ScaleTimeRange = '7d' | '30d' | '90d' | '180d' | '365d' | 'all';

export type ScaleYAxisMode = 'wide' | 'focused';

export interface BiometricReferenceProfile {
  gender: BiologicalGender | null;
  heightCm: number | null;
  ageYears: number | null;
}

export interface MetricThreshold {
  /** Kritik düşük sınır (bu değerin altı: critical_low) */
  lowCritical: number;
  /** Sağlıklı aralık alt sınırı (lowCritical..healthyMin arası: low) */
  healthyMin: number;
  /** Sağlıklı aralık üst sınırı (healthyMin..healthyMax arası: healthy) */
  healthyMax: number;
  /** Kritik yüksek sınır (healthyMax..highCritical arası: high; üstü: critical_high) */
  highCritical: number;
  /** Grafikte referans gösterimi için önerilen görsel alt tavan */
  displayMin: number;
  /** Grafikte referans gösterimi için önerilen görsel üst tavan */
  displayMax: number;
  /** Eşik kaynağı / kısa açıklama (Türkçe) */
  basisLabel: string;
}

export interface MetricEvaluation {
  zone: ScaleZone;
  label: string;
  shortLabel: string;
  color: string;
  bgColor: string;
  borderColor: string;
}

export const ZONE_META: Record<ScaleZone, MetricEvaluation> = {
  critical_low: {
    zone: 'critical_low',
    label: 'Çok Düşük (Risk)',
    shortLabel: 'Çok Düşük',
    color: '#EF4444',
    bgColor: 'rgba(239, 68, 68, 0.14)',
    borderColor: 'rgba(239, 68, 68, 0.35)'
  },
  low: {
    zone: 'low',
    label: 'Sınırda Düşük',
    shortLabel: 'Düşük',
    color: '#F59E0B',
    bgColor: 'rgba(245, 158, 11, 0.14)',
    borderColor: 'rgba(245, 158, 11, 0.35)'
  },
  healthy: {
    zone: 'healthy',
    label: 'Sağlıklı Aralıkta',
    shortLabel: 'Sağlıklı',
    color: '#10B981',
    bgColor: 'rgba(16, 185, 129, 0.14)',
    borderColor: 'rgba(16, 185, 129, 0.35)'
  },
  high: {
    zone: 'high',
    label: 'Sınırda Yüksek',
    shortLabel: 'Yüksek',
    color: '#F59E0B',
    bgColor: 'rgba(245, 158, 11, 0.14)',
    borderColor: 'rgba(245, 158, 11, 0.35)'
  },
  critical_high: {
    zone: 'critical_high',
    label: 'Çok Yüksek (Risk)',
    shortLabel: 'Çok Yüksek',
    color: '#EF4444',
    bgColor: 'rgba(239, 68, 68, 0.14)',
    borderColor: 'rgba(239, 68, 68, 0.35)'
  }
};

export const TIME_RANGE_OPTIONS: { key: ScaleTimeRange; label: string; days: number | null }[] = [
  { key: '7d', label: '7G', days: 7 },
  { key: '30d', label: '30G', days: 30 },
  { key: '90d', label: '90G', days: 90 },
  { key: '180d', label: '6A', days: 180 },
  { key: '365d', label: '1Y', days: 365 },
  { key: 'all', label: 'Tümü', days: null }
];

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function resolveEffectiveProfile(profile: BiometricReferenceProfile) {
  const gender: BiologicalGender = profile.gender === 'female' ? 'female' : 'male';
  const heightCm =
    typeof profile.heightCm === 'number' && Number.isFinite(profile.heightCm) && profile.heightCm >= 80 && profile.heightCm <= 250
      ? profile.heightCm
      : gender === 'female'
        ? 165
        : 175;
  const ageYears =
    typeof profile.ageYears === 'number' && Number.isFinite(profile.ageYears) && profile.ageYears >= 5 && profile.ageYears <= 120
      ? profile.ageYears
      : 35;
  return { gender, heightCm, ageYears };
}

/**
 * 16 biyo-impedans metriğinin tamamı için iki yönlü (5 bölgeli) sağlık eşiklerini döndürür.
 * Referanslar: WHO BMI, Gallagher / ACE vücut yağ oranları, standart BIA kas/su/kemik ve Mifflin-St Jeor BMR.
 */
export function getMetricThreshold(
  metricKey: string,
  profile: BiometricReferenceProfile,
  latestWeightKg?: number | null
): MetricThreshold {
  const { gender, heightCm, ageYears } = resolveEffectiveProfile(profile);
  const heightM = heightCm / 100;
  const idealMidWeight = 21.7 * heightM * heightM;
  const refWeight =
    typeof latestWeightKg === 'number' && Number.isFinite(latestWeightKg) && latestWeightKg > 20
      ? latestWeightKg
      : idealMidWeight;
  const genderLabel = gender === 'female' ? 'Kadın' : 'Erkek';

  switch (metricKey) {
    case 'weight_kg': {
      const lowCritical = round1(16.5 * heightM * heightM);
      const healthyMin = round1(18.5 * heightM * heightM);
      const healthyMax = round1(24.9 * heightM * heightM);
      const highCritical = round1(30.0 * heightM * heightM);
      return {
        lowCritical,
        healthyMin,
        healthyMax,
        highCritical,
        displayMin: round1(Math.max(30, lowCritical - 6)),
        displayMax: round1(highCritical + 10),
        basisLabel: `${heightCm} cm boy için WHO BMI 18.5–24.9`
      };
    }

    case 'bmi':
      return {
        lowCritical: 16.5,
        healthyMin: 18.5,
        healthyMax: 24.9,
        highCritical: 30.0,
        displayMin: 14,
        displayMax: 35,
        basisLabel: 'WHO standart BMI aralığı (18.5–24.9)'
      };

    case 'body_fat_percent': {
      // Gallagher / ACE yaş & cinsiyet referansları
      const ageShift = ageYears >= 60 ? 4 : ageYears >= 40 ? 2 : 0;
      if (gender === 'female') {
        const healthyMin = 21 + Math.round(ageShift * 0.5);
        const healthyMax = 33 + ageShift;
        return {
          lowCritical: 14,
          healthyMin,
          healthyMax,
          highCritical: healthyMax + 6,
          displayMin: 10,
          displayMax: healthyMax + 12,
          basisLabel: `${genderLabel} (${ageYears} yaş) BIA referansı`
        };
      }
      const healthyMin = 10 + Math.round(ageShift * 0.5);
      const healthyMax = 20 + ageShift;
      return {
        lowCritical: 6,
        healthyMin,
        healthyMax,
        highCritical: healthyMax + 5,
        displayMin: 4,
        displayMax: healthyMax + 11,
        basisLabel: `${genderLabel} (${ageYears} yaş) BIA referansı`
      };
    }

    case 'body_fat_mass_kg': {
      const fatPct = getMetricThreshold('body_fat_percent', profile, latestWeightKg);
      const lowCritical = round1((refWeight * fatPct.lowCritical) / 100);
      const healthyMin = round1((refWeight * fatPct.healthyMin) / 100);
      const healthyMax = round1((refWeight * fatPct.healthyMax) / 100);
      const highCritical = round1((refWeight * fatPct.highCritical) / 100);
      return {
        lowCritical,
        healthyMin,
        healthyMax,
        highCritical,
        displayMin: round1(Math.max(2, lowCritical - 3)),
        displayMax: round1(highCritical + 6),
        basisLabel: `${round1(refWeight)} kg ağırlık & ${genderLabel} yağ % referansı`
      };
    }

    case 'skeletal_muscle_percent':
      if (gender === 'female') {
        return {
          lowCritical: 24,
          healthyMin: 30,
          healthyMax: 40,
          highCritical: 48,
          displayMin: 20,
          displayMax: 52,
          basisLabel: 'Kadın iskelet kası oranı referansı'
        };
      }
      return {
        lowCritical: 33,
        healthyMin: 40,
        healthyMax: 52,
        highCritical: 60,
        displayMin: 28,
        displayMax: 64,
        basisLabel: 'Erkek iskelet kası oranı referansı'
      };

    case 'skeletal_muscle_mass_kg': {
      const skmPct = getMetricThreshold('skeletal_muscle_percent', profile, latestWeightKg);
      const lowCritical = round1((refWeight * skmPct.lowCritical) / 100);
      const healthyMin = round1((refWeight * skmPct.healthyMin) / 100);
      const healthyMax = round1((refWeight * skmPct.healthyMax) / 100);
      const highCritical = round1((refWeight * skmPct.highCritical) / 100);
      return {
        lowCritical,
        healthyMin,
        healthyMax,
        highCritical,
        displayMin: round1(Math.max(10, lowCritical - 4)),
        displayMax: round1(highCritical + 5),
        basisLabel: `${round1(refWeight)} kg ağırlık için iskelet kası referansı`
      };
    }

    case 'muscle_percent':
      if (gender === 'female') {
        return {
          lowCritical: 55,
          healthyMin: 63,
          healthyMax: 76,
          highCritical: 84,
          displayMin: 50,
          displayMax: 88,
          basisLabel: 'Kadın toplam kas oranı referansı'
        };
      }
      return {
        lowCritical: 65,
        healthyMin: 73,
        healthyMax: 86,
        highCritical: 92,
        displayMin: 60,
        displayMax: 95,
        basisLabel: 'Erkek toplam kas oranı referansı'
      };

    case 'muscle_mass_kg': {
      const mPct = getMetricThreshold('muscle_percent', profile, latestWeightKg);
      const lowCritical = round1((refWeight * mPct.lowCritical) / 100);
      const healthyMin = round1((refWeight * mPct.healthyMin) / 100);
      const healthyMax = round1((refWeight * mPct.healthyMax) / 100);
      const highCritical = round1((refWeight * mPct.highCritical) / 100);
      return {
        lowCritical,
        healthyMin,
        healthyMax,
        highCritical,
        displayMin: round1(Math.max(20, lowCritical - 5)),
        displayMax: round1(highCritical + 5),
        basisLabel: `${round1(refWeight)} kg ağırlık için kas kütlesi referansı`
      };
    }

    case 'water_percent':
      if (gender === 'female') {
        return {
          lowCritical: 40,
          healthyMin: 45,
          healthyMax: 60,
          highCritical: 65,
          displayMin: 35,
          displayMax: 70,
          basisLabel: 'Kadın vücut sıvı oranı referansı (%45–60)'
        };
      }
      return {
        lowCritical: 45,
        healthyMin: 50,
        healthyMax: 65,
        highCritical: 70,
        displayMin: 40,
        displayMax: 75,
        basisLabel: 'Erkek vücut sıvı oranı referansı (%50–65)'
      };

    case 'water_mass_kg': {
      const wPct = getMetricThreshold('water_percent', profile, latestWeightKg);
      const lowCritical = round1((refWeight * wPct.lowCritical) / 100);
      const healthyMin = round1((refWeight * wPct.healthyMin) / 100);
      const healthyMax = round1((refWeight * wPct.healthyMax) / 100);
      const highCritical = round1((refWeight * wPct.highCritical) / 100);
      return {
        lowCritical,
        healthyMin,
        healthyMax,
        highCritical,
        displayMin: round1(Math.max(15, lowCritical - 4)),
        displayMax: round1(highCritical + 5),
        basisLabel: `${round1(refWeight)} kg ağırlık için sıvı kütlesi referansı`
      };
    }

    case 'visceral_fat_rating':
      return {
        lowCritical: 0.5,
        healthyMin: 1,
        healthyMax: 9,
        highCritical: 15,
        displayMin: 0,
        displayMax: 20,
        basisLabel: 'BIA iç organ yağ indeksi (1–9 optimal, 15+ risk)'
      };

    case 'bone_mass_kg': {
      // Tanita / BIA standart cinsiyet & kilo bazlı kemik kütlesi referansı
      const targetBone =
        gender === 'female'
          ? refWeight < 50
            ? 1.95
            : refWeight <= 75
              ? 2.4
              : 2.95
          : refWeight < 65
            ? 2.65
            : refWeight <= 95
              ? 3.29
              : 3.69;
      return {
        lowCritical: round1(targetBone - 0.8),
        healthyMin: round1(targetBone - 0.4),
        healthyMax: round1(targetBone + 0.6),
        highCritical: round1(targetBone + 1.2),
        displayMin: round1(Math.max(1.0, targetBone - 1.2)),
        displayMax: round1(targetBone + 1.6),
        basisLabel: `${genderLabel} (${round1(refWeight)} kg) BIA kemik kütlesi`
      };
    }

    case 'bmr_calories': {
      // Mifflin-St Jeor tahmini BMR etrafında iki yönlü bant
      const estimatedBmr =
        10 * refWeight + 6.25 * heightCm - 5 * ageYears + (gender === 'female' ? -161 : 5);
      const safeBmr = Math.max(1000, Math.round(estimatedBmr));
      const lowCritical = Math.round(safeBmr * 0.8);
      const healthyMin = Math.round(safeBmr * 0.9);
      const healthyMax = Math.round(safeBmr * 1.15);
      const highCritical = Math.round(safeBmr * 1.3);
      return {
        lowCritical,
        healthyMin,
        healthyMax,
        highCritical,
        displayMin: Math.max(800, lowCritical - 150),
        displayMax: highCritical + 200,
        basisLabel: `Mifflin-St Jeor tahmini (~${safeBmr} kcal)`
      };
    }

    case 'protein_percent':
      return {
        lowCritical: 13,
        healthyMin: 16,
        healthyMax: 20,
        highCritical: 24,
        displayMin: 10,
        displayMax: 28,
        basisLabel: 'BIA vücut protein oranı (%16–20 optimal)'
      };

    case 'obesity_degree_percent':
      return {
        lowCritical: -20,
        healthyMin: -10,
        healthyMax: 10,
        highCritical: 20,
        displayMin: -30,
        displayMax: 35,
        basisLabel: 'İdeal kiloya göre sapma (-%10 ile +%10 sağlıklı)'
      };

    case 'metabolic_age': {
      const lowCritical = Math.max(12, ageYears - 20);
      const healthyMin = Math.max(15, ageYears - 12);
      const healthyMax = ageYears;
      const highCritical = ageYears + 6;
      return {
        lowCritical,
        healthyMin,
        healthyMax,
        highCritical,
        displayMin: Math.max(10, lowCritical - 4),
        displayMax: highCritical + 8,
        basisLabel: `Gerçek yaşınız (${ageYears}) ve altı optimal`
      };
    }

    default:
      return {
        lowCritical: 0,
        healthyMin: 20,
        healthyMax: 80,
        highCritical: 100,
        displayMin: 0,
        displayMax: 100,
        basisLabel: 'Genel referans aralığı'
      };
  }
}

/** Verilen bir ölçüm değerini 5 bölgeli sağlık skalasında sınıflandırır. */
export function evaluateMetricStatus(
  value: number,
  threshold: MetricThreshold
): MetricEvaluation {
  if (value < threshold.lowCritical) return ZONE_META.critical_low;
  if (value < threshold.healthyMin) return ZONE_META.low;
  if (value <= threshold.healthyMax) return ZONE_META.healthy;
  if (value <= threshold.highCritical) return ZONE_META.high;
  return ZONE_META.critical_high;
}

/**
 * Tekli grafik Y ekseni sınırlarını hesaplar.
 * - 'wide': Kullanıcı verileri + sağlıklı/kritik eşik bantlarını birlikte kadraja alır.
 * - 'focused': Yalnızca ölçüm değerlerine yakınlaşır (%15 tampon ile).
 */
export function computeChartYBounds(
  values: number[],
  threshold: MetricThreshold,
  mode: ScaleYAxisMode
): { yMin: number; yMax: number } {
  const hasValues = values.length > 0;
  const dataMin = hasValues ? Math.min(...values) : threshold.healthyMin;
  const dataMax = hasValues ? Math.max(...values) : threshold.healthyMax;

  if (mode === 'wide') {
    const rawMin = Math.min(dataMin, threshold.displayMin);
    const rawMax = Math.max(dataMax, threshold.displayMax);
    const span = Math.max(1, rawMax - rawMin);
    const pad = span * 0.06;
    return {
      yMin: Math.floor((rawMin - pad) * 10) / 10,
      yMax: Math.ceil((rawMax + pad) * 10) / 10
    };
  }

  let deltaRaw = dataMax - dataMin;
  if (deltaRaw === 0) {
    deltaRaw = dataMin === 0 ? 10 : Math.abs(dataMin * 0.1);
  }
  return {
    yMin: Math.floor((dataMin - deltaRaw * 0.15) * 10) / 10,
    yMax: Math.ceil((dataMax + deltaRaw * 0.15) * 10) / 10
  };
}

/**
 * Ölçüm kayıtlarını Europe/Istanbul tarihine göre seçili zaman aralığına filtreler.
 */
export function filterLogsByTimeRange<T extends { measurement_date: string }>(
  sortedLogs: T[],
  range: ScaleTimeRange,
  todayOverride?: string
): T[] {
  if (range === 'all') return sortedLogs;
  const option = TIME_RANGE_OPTIONS.find(o => o.key === range);
  if (!option || option.days === null) return sortedLogs;

  const today = todayOverride || getTodayTurkeyDate();
  const cutoffDate = shiftTurkeyDate(today, -(option.days - 1));
  return sortedLogs.filter(log => {
    const datePart = (log.measurement_date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return true;
    return datePart >= cutoffDate;
  });
}

/**
 * 5 segmentli mini ölçek çubuğu için bir değerin [0..100] yüzde pozisyonunu hesaplar.
 */
export function computeGaugePositionPercent(
  value: number,
  threshold: MetricThreshold
): number {
  const minVal = threshold.displayMin;
  const maxVal = threshold.displayMax;
  if (maxVal <= minVal) return 50;
  const pct = ((value - minVal) / (maxVal - minVal)) * 100;
  return Math.max(2, Math.min(98, Math.round(pct * 10) / 10));
}
