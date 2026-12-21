import { describe, it, expect } from 'vitest';
import {
  BiometricReferenceProfile,
  computeChartYBounds,
  computeGaugePositionPercent,
  evaluateMetricStatus,
  filterLogsByTimeRange,
  getMetricThreshold
} from '@/lib/smart-scale-ranges';

const ALL_METRIC_KEYS = [
  'weight_kg',
  'bmi',
  'body_fat_percent',
  'body_fat_mass_kg',
  'skeletal_muscle_percent',
  'skeletal_muscle_mass_kg',
  'muscle_percent',
  'muscle_mass_kg',
  'water_percent',
  'water_mass_kg',
  'visceral_fat_rating',
  'bone_mass_kg',
  'bmr_calories',
  'protein_percent',
  'obesity_degree_percent',
  'metabolic_age'
];

const MALE_PROFILE: BiometricReferenceProfile = {
  gender: 'male',
  heightCm: 180,
  ageYears: 34
};

const FEMALE_PROFILE: BiometricReferenceProfile = {
  gender: 'female',
  heightCm: 165,
  ageYears: 34
};

describe('smart-scale-ranges — İki Yönlü Sağlık Eşikleri ve Grafik Aralıkları', () => {
  it('16 metriğin tamamında sıralı ve geçerli iki yönlü eşik bantları üretir', () => {
    for (const profile of [MALE_PROFILE, FEMALE_PROFILE]) {
      for (const key of ALL_METRIC_KEYS) {
        const th = getMetricThreshold(key, profile, 75);
        expect(th.displayMin).toBeLessThanOrEqual(th.lowCritical);
        expect(th.lowCritical).toBeLessThan(th.healthyMin);
        expect(th.healthyMin).toBeLessThan(th.healthyMax);
        expect(th.healthyMax).toBeLessThan(th.highCritical);
        expect(th.highCritical).toBeLessThanOrEqual(th.displayMax);
        expect(th.basisLabel.length).toBeGreaterThan(3);
      }
    }
  });

  it('BMI için 5 bölgeyi (critical_low, low, healthy, high, critical_high) doğru sınıflandırır', () => {
    const bmiTh = getMetricThreshold('bmi', MALE_PROFILE, 75);
    expect(evaluateMetricStatus(15.2, bmiTh).zone).toBe('critical_low');
    expect(evaluateMetricStatus(17.5, bmiTh).zone).toBe('low');
    expect(evaluateMetricStatus(22.0, bmiTh).zone).toBe('healthy');
    expect(evaluateMetricStatus(27.5, bmiTh).zone).toBe('high');
    expect(evaluateMetricStatus(32.1, bmiTh).zone).toBe('critical_high');
  });

  it('cinsiyete göre vücut yağ oranı ve su oranı sağlıklı aralıklarını ayrıştırır', () => {
    const maleFat = getMetricThreshold('body_fat_percent', MALE_PROFILE, 80);
    const femaleFat = getMetricThreshold('body_fat_percent', FEMALE_PROFILE, 60);
    expect(femaleFat.healthyMin).toBeGreaterThan(maleFat.healthyMin);
    expect(femaleFat.healthyMax).toBeGreaterThan(maleFat.healthyMax);

    const maleWater = getMetricThreshold('water_percent', MALE_PROFILE, 80);
    const femaleWater = getMetricThreshold('water_percent', FEMALE_PROFILE, 60);
    expect(maleWater.healthyMin).toBe(50);
    expect(femaleWater.healthyMin).toBe(45);
  });

  it('ağırlık sağlıklı aralığını boydan (WHO BMI 18.5–24.9) hesaplar', () => {
    const th180 = getMetricThreshold('weight_kg', MALE_PROFILE, 78);
    // 1.80^2 = 3.24 -> 18.5*3.24 = 59.94 -> 59.9, 24.9*3.24 = 80.676 -> 80.7
    expect(th180.healthyMin).toBeCloseTo(59.9, 1);
    expect(th180.healthyMax).toBeCloseTo(80.7, 1);
    expect(evaluateMetricStatus(75, th180).zone).toBe('healthy');
    expect(evaluateMetricStatus(105, th180).zone).toBe('critical_high');
    expect(evaluateMetricStatus(50, th180).zone).toBe('critical_low');
  });

  it('metabolik yaşı kullanıcının gerçek yaşına göre değerlendirir', () => {
    const th = getMetricThreshold('metabolic_age', { gender: 'male', heightCm: 178, ageYears: 36 }, 78);
    expect(evaluateMetricStatus(32, th).zone).toBe('healthy');
    expect(evaluateMetricStatus(36, th).zone).toBe('healthy');
    expect(evaluateMetricStatus(40, th).zone).toBe('high');
    expect(evaluateMetricStatus(45, th).zone).toBe('critical_high');
  });

  it('Y ekseni "wide" modunda eşik bantlarını kadraja dahil eder, "focused" modunda verilere yakınlaşır', () => {
    const bmiTh = getMetricThreshold('bmi', MALE_PROFILE, 75);
    const narrowData = [22.1, 22.4, 22.3];

    const wideBounds = computeChartYBounds(narrowData, bmiTh, 'wide');
    expect(wideBounds.yMin).toBeLessThanOrEqual(bmiTh.lowCritical);
    expect(wideBounds.yMax).toBeGreaterThanOrEqual(bmiTh.highCritical);

    const focusedBounds = computeChartYBounds(narrowData, bmiTh, 'focused');
    expect(focusedBounds.yMax - focusedBounds.yMin).toBeLessThan(wideBounds.yMax - wideBounds.yMin);
    expect(focusedBounds.yMin).toBeLessThan(22.1);
    expect(focusedBounds.yMax).toBeGreaterThan(22.4);
  });

  it('zaman aralığı filtresi (7G, 30G, 90G, 6A, 1Y, Tümü) doğru kayıtları döndürür', () => {
    const logs = [
      { measurement_date: '2025-10-01 08:00' },
      { measurement_date: '2026-06-15 08:00' },
      { measurement_date: '2026-10-15 08:00' },
      { measurement_date: '2026-12-01 08:00' },
      { measurement_date: '2026-12-18 08:00' },
      { measurement_date: '2026-12-21 08:00' }
    ];

    expect(filterLogsByTimeRange(logs, '7d', '2026-12-21')).toHaveLength(2);
    expect(filterLogsByTimeRange(logs, '30d', '2026-12-21')).toHaveLength(3);
    expect(filterLogsByTimeRange(logs, '90d', '2026-12-21')).toHaveLength(4);
    expect(filterLogsByTimeRange(logs, '365d', '2026-12-21')).toHaveLength(5);
    expect(filterLogsByTimeRange(logs, 'all', '2026-12-21')).toHaveLength(6);
  });

  it('5 segmentli mini gösterge pozisyonunu [2, 98] aralığında güvenli sınırlar', () => {
    const bmiTh = getMetricThreshold('bmi', MALE_PROFILE, 75);
    expect(computeGaugePositionPercent(5, bmiTh)).toBe(2);
    expect(computeGaugePositionPercent(60, bmiTh)).toBe(98);
    const midPct = computeGaugePositionPercent(22, bmiTh);
    expect(midPct).toBeGreaterThan(20);
    expect(midPct).toBeLessThan(80);
  });
});
