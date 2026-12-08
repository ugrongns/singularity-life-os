'use client';

import React, { useState, useEffect, useRef } from 'react';
import ModalShell from '@/components/ui/ModalShell';
import { getTodayTurkeyDate } from '@/lib/date-utils';

interface SetItem {
  set_number: number;
  weight_kg: string;
  reps: string;
  resistance_level?: string;
}

interface ExerciseEntry {
  exercise_name: string;
  category: string;
  equipment: string;
  sets: SetItem[];
}

interface HomeWorkoutModalProps {
  isOpen: boolean;
  memberId?: string | null;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}

type SportType = 'cycling' | 'running' | 'walking' | 'swimming' | 'strength' | 'hiit' | 'other';

const SPORTS: { type: SportType; label: string; icon: string }[] = [
  { type: 'cycling', label: 'Bisiklet', icon: '🚴' },
  { type: 'running', label: 'Koşu', icon: '🏃' },
  { type: 'walking', label: 'Yürüyüş', icon: '🚶' },
  { type: 'swimming', label: 'Yüzme', icon: '🏊' },
  { type: 'strength', label: 'Kuvvet', icon: '🏋️' },
  { type: 'hiit', label: 'Kardiyo / Diğer', icon: '⚡' },
];

const PRESET_EXERCISES = [
  { name: 'Incline Dumbbell Bench Press', category: 'gogus', equipment: 'bench', icon: '🛋️' },
  { name: 'Flat Dumbbell Bench Press', category: 'gogus', equipment: 'bench', icon: '🛋️' },
  { name: 'Dumbbell Fly', category: 'gogus', equipment: 'bench', icon: '🛋️' },
  { name: 'Seated Dumbbell Shoulder Press', category: 'omuz', equipment: 'bench', icon: '🛋️' },
  { name: 'Incline Dumbbell Biceps Curl', category: 'kol', equipment: 'bench', icon: '🛋️' },
  { name: 'One-Arm Dumbbell Row', category: 'sirt', equipment: 'bench', icon: '🛋️' },
  { name: 'Dumbbell Goblet Squat', category: 'bacak', equipment: 'dumbbell', icon: '🏋️‍♂️' },
  { name: 'Dumbbell Romanian Deadlift', category: 'bacak', equipment: 'dumbbell', icon: '🏋️‍♂️' },
  { name: 'Dumbbell Lunge', category: 'bacak', equipment: 'dumbbell', icon: '🏋️‍♂️' },
  { name: 'Dumbbell Lateral Raise', category: 'omuz', equipment: 'dumbbell', icon: '🏋️‍♂️' },
  { name: 'Band Face Pull', category: 'omuz', equipment: 'band', icon: '🎗️' },
  { name: 'Band Lat Pulldown / Row', category: 'sirt', equipment: 'band', icon: '🎗️' },
  { name: 'Balance Board Squat', category: 'bacak', equipment: 'balance_board', icon: '🛹' }
];

export default function HomeWorkoutModal({ isOpen, memberId, onClose, onSuccess }: HomeWorkoutModalProps) {
  const [sportType, setSportType] = useState<SportType>('cycling');
  const [title, setTitle] = useState('');
  const [workoutDate, setWorkoutDate] = useState(() => getTodayTurkeyDate());
  const [durationInput, setDurationInput] = useState('');
  const [distanceKm, setDistanceKm] = useState('');
  const [calories, setCalories] = useState('');
  const [avgSpeedKmh, setAvgSpeedKmh] = useState('');
  const [maxSpeedKmh, setMaxSpeedKmh] = useState('');
  const [avgPace, setAvgPace] = useState('');
  const [avgHeartRate, setAvgHeartRate] = useState('');
  const [maxHeartRate, setMaxHeartRate] = useState('');
  const [vo2Max, setVo2Max] = useState('');
  const [elevationGainM, setElevationGainM] = useState('');
  const [stepCount, setStepCount] = useState('');
  const [cadenceSpm, setCadenceSpm] = useState('');
  const [sweatLossMl, setSweatLossMl] = useState('');
  
  // Yüzme alanları
  const [swimPoolLengthM, setSwimPoolLengthM] = useState('25');
  const [swimTotalLengths, setSwimTotalLengths] = useState('');
  const [swimStrokeCount, setSwimStrokeCount] = useState('');
  const [swimAvgSwolf, setSwimAvgSwolf] = useState('');
  const [swimStyle, setSwimStyle] = useState('Serbest stil');

  // Ham telemetri verileri (JSON)
  const [heartRateZones, setHeartRateZones] = useState<any>(null);
  const [splitsData, setSplitsData] = useState<any>(null);
  const [runningDynamics, setRunningDynamics] = useState<any>(null);

  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Kuvvet egzersizleri
  const [exerciseEntries, setExerciseEntries] = useState<ExerciseEntry[]>([]);
  const [exerciseHistoryMap, setExerciseHistoryMap] = useState<Record<string, { prWeightKg: number; lastSets: SetItem[] }>>({});
  const [savedRoutines, setSavedRoutines] = useState<Array<{ id: string; title: string; exercises: ExerciseEntry[] }>>([]);
  const [savingRoutine, setSavingRoutine] = useState(false);

  // Dinlenme sayacı
  const [restSeconds, setRestSeconds] = useState<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const url = memberId ? `/api/health/workouts?member_id=${encodeURIComponent(memberId)}` : '/api/health/workouts';
    fetch(url)
      .then(res => res.json())
      .then(json => {
        if (!json.success || !Array.isArray(json.data)) return;
        const map: Record<string, { prWeightKg: number; lastSets: SetItem[] }> = {};
        for (const workout of json.data) {
          for (const ex of workout.exercises || []) {
            const name = ex.exercise_name;
            if (!name) continue;
            const sets: SetItem[] = Array.isArray(ex.sets)
              ? ex.sets.map((s: any, idx: number) => ({
                  set_number: Number(s.set_number) || idx + 1,
                  weight_kg: String(s.weight_kg ?? ''),
                  reps: String(s.reps ?? '')
                }))
              : [];
            const sessionMax = Math.max(
              Number(ex.max_weight_kg || 0),
              ...sets.map(s => Number(s.weight_kg) || 0)
            );
            if (!map[name]) {
              map[name] = { prWeightKg: sessionMax, lastSets: sets };
            } else if (sessionMax > map[name].prWeightKg) {
              map[name].prWeightKg = sessionMax;
            }
          }
        }
        setExerciseHistoryMap(map);
      })
      .catch(() => {});

    fetch('/api/health/workout-routines')
      .then(res => res.json())
      .then(json => {
        if (json.success && Array.isArray(json.data)) {
          setSavedRoutines(json.data);
        }
      })
      .catch(() => {});
  }, [isOpen, memberId]);

  const resetForm = () => {
    setSportType('cycling');
    setTitle('');
    setWorkoutDate(getTodayTurkeyDate());
    setDurationInput('');
    setDistanceKm('');
    setCalories('');
    setAvgSpeedKmh('');
    setMaxSpeedKmh('');
    setAvgPace('');
    setAvgHeartRate('');
    setMaxHeartRate('');
    setVo2Max('');
    setElevationGainM('');
    setStepCount('');
    setCadenceSpm('');
    setSweatLossMl('');
    setSwimPoolLengthM('25');
    setSwimTotalLengths('');
    setSwimStrokeCount('');
    setSwimAvgSwolf('');
    setSwimStyle('Serbest stil');
    setHeartRateZones(null);
    setSplitsData(null);
    setRunningDynamics(null);
    setNotes('');
    setScanMessage(null);
    setExerciseEntries([]);
    setRestSeconds(null);
  };

  useEffect(() => {
    if (!isOpen) {
      resetForm();
    }
  }, [isOpen]);

  useEffect(() => {
    let timer: any = null;
    if (restSeconds !== null && restSeconds > 0) {
      timer = setInterval(() => {
        setRestSeconds(prev => (prev !== null && prev > 0 ? prev - 1 : 0));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [restSeconds]);

  const handleSportChange = (type: SportType) => {
    setSportType(type);
    const titles: Record<SportType, string> = {
      cycling: 'Bisiklet Sürüşü',
      running: 'Koşu Antrenmanı',
      walking: 'Açık Hava Yürüyüşü',
      swimming: 'Havuzda Yüzme',
      strength: 'Evde Kuvvet Antrenmanı',
      hiit: 'Kardiyo / HIIT',
      other: 'Antrenman'
    };
    setTitle(titles[type] || 'Antrenman');
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setScanning(true);
    setScanMessage(null);

    const formData = new FormData();
    for (let i = 0; i < files.length; i++) {
      formData.append('files', files[i]);
    }

    try {
      const res = await fetch('/api/health/workouts/ocr', {
        method: 'POST',
        body: formData
      });
      const json = await res.json();

      if (json.success && json.data) {
        const d = json.data;
        if (d.sport_type && SPORTS.some(s => s.type === d.sport_type)) {
          setSportType(d.sport_type as SportType);
        }
        if (d.title) setTitle(d.title);
        if (d.date) setWorkoutDate(d.date);
        if (d.duration_text) {
          setDurationInput(d.duration_text);
        } else if (d.duration_minutes) {
          setDurationInput(`${Math.round(Number(d.duration_minutes))}:00`);
        }
        if (d.distance_km !== undefined) setDistanceKm(String(d.distance_km));
        if (d.calories !== undefined) setCalories(String(d.calories));
        if (d.avg_speed_kmh !== undefined) setAvgSpeedKmh(String(d.avg_speed_kmh));
        if (d.max_speed_kmh !== undefined) setMaxSpeedKmh(String(d.max_speed_kmh));
        if (d.avg_pace) setAvgPace(d.avg_pace);
        if (d.avg_heart_rate !== undefined) setAvgHeartRate(String(d.avg_heart_rate));
        if (d.max_heart_rate !== undefined) setMaxHeartRate(String(d.max_heart_rate));
        if (d.vo2_max !== undefined) setVo2Max(String(d.vo2_max));
        if (d.elevation_gain_m !== undefined) setElevationGainM(String(d.elevation_gain_m));
        if (d.step_count !== undefined) setStepCount(String(d.step_count));
        if (d.cadence_spm !== undefined) setCadenceSpm(String(d.cadence_spm));
        if (d.sweat_loss_ml !== undefined) setSweatLossMl(String(d.sweat_loss_ml));

        // Yüzme alanları
        if (d.swim_pool_length_m !== undefined) setSwimPoolLengthM(String(d.swim_pool_length_m));
        if (d.swim_total_lengths !== undefined) setSwimTotalLengths(String(d.swim_total_lengths));
        if (d.swim_stroke_count !== undefined) setSwimStrokeCount(String(d.swim_stroke_count));
        if (d.swim_avg_swolf !== undefined) setSwimAvgSwolf(String(d.swim_avg_swolf));
        if (d.swim_style) setSwimStyle(d.swim_style);

        // Telemetri
        if (d.heart_rate_zones) setHeartRateZones(d.heart_rate_zones);
        if (d.splits_data) setSplitsData(d.splits_data);
        if (d.running_dynamics) setRunningDynamics(d.running_dynamics);

        setScanMessage(`✨ ${d.device_source || 'Akıllı Saat'} ekran görüntüsü başarıyla ayrıştırıldı ve forma aktarıldı!`);
      } else {
        alert(json.error || 'Görsel analiz edilemedi.');
      }
    } catch (err) {
      console.error(err);
      alert('Görsel yükleme ve analiz hatası.');
    } finally {
      setScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sportType === 'strength' && exerciseEntries.length === 0) {
      alert('Lütfen en az bir egzersiz ekleyin.');
      return;
    }

    const parseNum = (val: any): number | null => {
      if (val === undefined || val === null || val === '') return null;
      if (typeof val === 'number') return isNaN(val) ? null : val;
      const cleaned = String(val).replace(',', '.').trim();
      const n = parseFloat(cleaned);
      return isNaN(n) ? null : n;
    };

    const parseIntNum = (val: any): number | null => {
      const n = parseNum(val);
      return n !== null ? Math.round(n) : null;
    };

    setSubmitting(true);
    try {
      const distVal = parseNum(distanceKm) ?? 0;
      const distMeters = sportType === 'swimming'
        ? distVal
        : (distVal > 0 ? Number((distVal * 1000).toFixed(2)) : null);
      const distCm = distMeters !== null ? Math.round(distMeters * 100) : null;
      const distKm = sportType === 'swimming'
        ? Number((distVal / 1000).toFixed(3))
        : distVal;
      const formattedDist = distanceKm
        ? (sportType === 'swimming' ? `${distVal} m` : `${distVal} km`)
        : null;

      let durSec: number | null = null;
      let durCenti: number | null = null;
      if (durationInput && durationInput.includes(':')) {
        const parts = durationInput.split(':').map(p => parseFloat(p.replace(',', '.')));
        if (parts.length === 3) durSec = Number((parts[0] * 3600 + parts[1] * 60 + parts[2]).toFixed(2));
        else if (parts.length === 2) durSec = Number((parts[0] * 60 + parts[1]).toFixed(2));
      } else if (durationInput) {
        const dMin = parseNum(durationInput);
        durSec = dMin ? Number((dMin * 60).toFixed(2)) : null;
      }
      if (durSec !== null) {
        durCenti = Math.round(durSec * 100);
      }

      const payload: any = {
        action: 'create',
        member_id: memberId || undefined,
        sport_type: sportType,
        title,
        date: workoutDate,
        duration_minutes: durationInput,
        duration_seconds: durSec,
        duration_centiseconds: durCenti,
        formatted_duration: durationInput,
        distance_km: distKm,
        distance_meters: distMeters,
        distance_cm: distCm,
        formatted_distance: formattedDist,
        calories: parseNum(calories) ?? 0,
        avg_speed_kmh: parseNum(avgSpeedKmh),
        max_speed_kmh: parseNum(maxSpeedKmh),
        avg_pace: avgPace || null,
        avg_heart_rate: parseIntNum(avgHeartRate),
        max_heart_rate: parseIntNum(maxHeartRate),
        vo2_max: parseNum(vo2Max),
        elevation_gain_m: parseNum(elevationGainM),
        step_count: parseIntNum(stepCount),
        cadence_spm: parseIntNum(cadenceSpm),
        sweat_loss_ml: parseIntNum(sweatLossMl),
        swim_pool_length_m: sportType === 'swimming' ? parseIntNum(swimPoolLengthM) : null,
        swim_total_lengths: sportType === 'swimming' ? parseIntNum(swimTotalLengths) : null,
        swim_stroke_count: sportType === 'swimming' ? parseIntNum(swimStrokeCount) : null,
        swim_avg_swolf: sportType === 'swimming' ? parseIntNum(swimAvgSwolf) : null,
        swim_style: sportType === 'swimming' ? swimStyle : null,
        heart_rate_zones: heartRateZones,
        splits_data: splitsData,
        running_dynamics: runningDynamics,
        notes,
        exercises: sportType === 'strength' ? exerciseEntries : []
      };

      const res = await fetch('/api/health/workouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const json = await res.json();
      if (json.success) {
        let msg = json.message || '🏅 Antrenman başarıyla kaydedildi!';
        if (json.sweat_loss_ml) {
          msg += ` (💧 ${json.sweat_loss_ml} ml ter kaybı hidrasyon hedefinize eklendi)`;
        }
        onSuccess(msg);
        resetForm();
        onClose();
      } else {
        alert(json.error || 'Kayıt başarısız.');
      }
    } catch {
      alert('Kayıt hatası.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Ev Antrenmanı ve Spor Kaydı"
      contentStyle={{ maxWidth: '680px', maxHeight: '92vh', overflowY: 'auto' }}
    >
        <div className="sheet-handle"></div>

        {/* Modal Başlık Satırı */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>🏅</span> Antrenman Kaydet & Tara
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              fontSize: '20px',
              cursor: 'pointer',
              color: 'var(--text-muted)'
            }}
          >
            ✕
          </button>
        </div>

        {/* AI OCR Hızlı Tarama Butonu */}
        <div style={{ marginBottom: '14px' }}>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleImageUpload}
            accept="image/*"
            multiple
            style={{ display: 'none' }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={scanning}
            style={{
              width: '100%',
              padding: '12px 14px',
              borderRadius: '10px',
              border: '1px dashed var(--primary)',
              background: 'var(--indigo-bg)',
              color: 'var(--primary)',
              fontSize: '13px',
              fontWeight: 800,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              cursor: scanning ? 'not-allowed' : 'pointer',
              transition: 'all 0.2s'
            }}
          >
            <span>{scanning ? '⏳' : '📸'}</span>
            <span>
              {scanning
                ? 'AI Vision Ekran Görüntüsünü İnceliyor (Gemini AI Vision)...'
                : 'Ekran Görüntüsü Yükle (Samsung Health / Strava / Garmin)'}
            </span>
          </button>

          {scanMessage && (
            <div style={{ marginTop: '8px', padding: '8px 12px', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid var(--emerald)', color: 'var(--emerald)', fontSize: '12px', fontWeight: 700 }}>
              {scanMessage}
            </div>
          )}
        </div>

        {/* Spor Türü Tab Bar */}
        <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '10px', marginBottom: '8px' }}>
          {SPORTS.map(s => {
            const isActive = sportType === s.type;
            return (
              <button
                key={s.type}
                type="button"
                onClick={() => handleSportChange(s.type)}
                style={{
                  padding: '7px 12px',
                  borderRadius: '20px',
                  fontSize: '12px',
                  fontWeight: isActive ? 800 : 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  border: isActive ? '1px solid var(--primary)' : '1px solid var(--border)',
                  background: isActive ? 'var(--indigo-bg)' : 'var(--surface-subtle)',
                  color: isActive ? 'var(--primary)' : 'var(--text-main)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <span>{s.icon}</span>
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Antrenman Adı & Tarih */}
          <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>Antrenman Başlığı:</label>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                required
                style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: '13px', fontWeight: 700, border: '1px solid var(--border)', borderRadius: '8px', marginTop: '2px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
              />
            </div>
            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>Tarih:</label>
              <input
                type="date"
                value={workoutDate}
                onChange={e => setWorkoutDate(e.target.value)}
                required
                style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: '8px', marginTop: '2px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
              />
            </div>
          </div>

          {/* Dinamik Metrik Alanları (Kardiyo / Bisiklet / Koşu / Yürüyüş / Yüzme) */}
          {sportType !== 'strength' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', background: 'var(--surface-subtle)', border: '1px solid var(--border)', padding: '12px', borderRadius: '10px' }}>
              <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                Performans & Telemetri Metrikleri
              </div>

              {/* Süre, Mesafe, Kalori */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px' }}>
                <div>
                  <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>⏱️ Süre (Örn: 46:24):</label>
                  <input
                    type="text"
                    value={durationInput}
                    onChange={e => setDurationInput(e.target.value)}
                    placeholder="46:24"
                    required
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px', fontSize: '13px', fontWeight: 800, border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }}
                  />
                  {durationInput && (
                    <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {(() => {
                        let sec: number | null = null;
                        if (durationInput.includes(':')) {
                          const parts = durationInput.split(':').map(p => parseFloat(p.replace(',', '.')));
                          if (parts.length === 3) sec = parts[0] * 3600 + parts[1] * 60 + parts[2];
                          else if (parts.length === 2) sec = parts[0] * 60 + parts[1];
                        } else {
                          const n = parseFloat(durationInput.replace(',', '.'));
                          if (!isNaN(n)) sec = n * 60;
                        }
                        if (sec !== null && !isNaN(sec)) {
                          const centi = Math.round(sec * 100);
                          return `⚡ ${sec.toFixed(2)} sn (${centi.toLocaleString('tr-TR')} salise)`;
                        }
                        return null;
                      })()}
                    </div>
                  )}
                </div>
                <div>
                  <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>
                    {sportType === 'swimming' ? '🏊 Mesafe (Metre):' : '📍 Mesafe (Km):'}
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step={sportType === 'swimming' ? '1' : '0.01'}
                    value={distanceKm}
                    onChange={e => setDistanceKm(e.target.value)}
                    placeholder={sportType === 'swimming' ? '425' : '9.70'}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px', fontSize: '13px', fontWeight: 800, border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--emerald)' }}
                  />
                  {distanceKm && (
                    <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {(() => {
                        const n = parseFloat(distanceKm.replace(',', '.'));
                        if (!isNaN(n) && n > 0) {
                          const meters = sportType === 'swimming' ? n : n * 1000;
                          const cm = Math.round(meters * 100);
                          return `📏 ${meters.toLocaleString('tr-TR')} m (${cm.toLocaleString('tr-TR')} cm)`;
                        }
                        return null;
                      })()}
                    </div>
                  )}
                </div>
                <div>
                  <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>🔥 Kalori (kcal):</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={calories}
                    onChange={e => setCalories(e.target.value)}
                    placeholder="350"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px', fontSize: '13px', fontWeight: 800, border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--rose)' }}
                  />
                </div>
              </div>

              {/* Hız, Pace, Nabız */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px' }}>
                <div>
                  <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>⚡ Ort. Hız (km/sa):</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    value={avgSpeedKmh}
                    onChange={e => setAvgSpeedKmh(e.target.value)}
                    placeholder="15.2"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>
                    {sportType === 'swimming' ? '⏱️ Pace (/100m):' : '⏱️ Pace (/km):'}
                  </label>
                  <input
                    type="text"
                    value={avgPace}
                    onChange={e => setAvgPace(e.target.value)}
                    placeholder={sportType === 'swimming' ? "05'13\" /100 m" : "04'30\" /km"}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>❤️ Ort. Nabız (BPM):</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={avgHeartRate}
                    onChange={e => setAvgHeartRate(e.target.value)}
                    placeholder="128"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }}
                  />
                </div>
              </div>

              {/* Yüzmeye Özel Alanlar */}
              {sportType === 'swimming' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px', borderTop: '1px dashed var(--border)', paddingTop: '8px' }}>
                  <div>
                    <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>Havuz Boyu:</label>
                    <select
                      value={swimPoolLengthM}
                      onChange={e => setSwimPoolLengthM(e.target.value)}
                      style={{ width: '100%', boxSizing: 'border-box', padding: '8px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }}
                    >
                      <option value="25">25 Metre</option>
                      <option value="50">50 Metre</option>
                      <option value="0">Açık Su</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>Toplam Tur:</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={swimTotalLengths}
                      onChange={e => setSwimTotalLengths(e.target.value)}
                      placeholder="17"
                      style={{ width: '100%', boxSizing: 'border-box', padding: '8px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>Toplam Kulaç:</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={swimStrokeCount}
                      onChange={e => setSwimStrokeCount(e.target.value)}
                      placeholder="464"
                      style={{ width: '100%', boxSizing: 'border-box', padding: '8px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>SWOLF Skoru:</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={swimAvgSwolf}
                      onChange={e => setSwimAvgSwolf(e.target.value)}
                      placeholder="105"
                      style={{ width: '100%', boxSizing: 'border-box', padding: '8px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }}
                    />
                  </div>
                </div>
              )}

              {/* Koşu & Yürüyüşe Özel Alanlar (Adım, Ter Kaybı, VO2 Max) */}
              {(sportType === 'running' || sportType === 'walking' || sportType === 'cycling') && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px', borderTop: '1px dashed var(--border)', paddingTop: '8px' }}>
                  {(sportType === 'running' || sportType === 'walking') && (
                    <div>
                      <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>👟 Adım Sayısı:</label>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={stepCount}
                        onChange={e => setStepCount(e.target.value)}
                        placeholder="6476"
                        style={{ width: '100%', boxSizing: 'border-box', padding: '8px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }}
                      />
                    </div>
                  )}
                  <div>
                    <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>🫁 VO2 Max:</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      value={vo2Max}
                      onChange={e => setVo2Max(e.target.value)}
                      placeholder="39.6"
                      style={{ width: '100%', boxSizing: 'border-box', padding: '8px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>💧 Ter Kaybı (ml):</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={sweatLossMl}
                      onChange={e => setSweatLossMl(e.target.value)}
                      placeholder="244"
                      style={{ width: '100%', boxSizing: 'border-box', padding: '8px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>⛰️ Tırmanış (m):</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={elevationGainM}
                      onChange={e => setElevationGainM(e.target.value)}
                      placeholder="340"
                      style={{ width: '100%', boxSizing: 'border-box', padding: '8px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Kuvvet / Ağırlık Alanları */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {/* Kayıtlı Rutin Şablonları Barı */}
              {savedRoutines.length > 0 && (
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', padding: '8px 10px', borderRadius: '10px', background: 'var(--surface-subtle)', border: '1px solid var(--border)' }}>
                  <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)' }}>📋 Şablon Yükle:</span>
                  {savedRoutines.map(r => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setTitle(r.title);
                        setExerciseEntries((r.exercises || []).map(ex => ({
                          ...ex,
                          sets: (ex.sets || []).map(s => ({ ...s }))
                        })));
                      }}
                      style={{
                        padding: '4px 9px',
                        borderRadius: '999px',
                        border: '1px solid rgba(99, 102, 241, 0.35)',
                        background: 'var(--indigo-bg)',
                        color: 'var(--indigo)',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      {r.title}
                    </button>
                  ))}
                </div>
              )}

              {/* Dinlenme Barı */}
              <div style={{ background: 'var(--indigo-bg)', border: '1px solid var(--indigo)', padding: '10px 14px', borderRadius: 'var(--radius-md)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: '160px' }}>
                  <span style={{ fontSize: '18px' }}>⏱️</span>
                  <div>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>Set Arası Dinlenme:</div>
                    <div style={{ fontSize: '13px', fontWeight: 800, color: restSeconds !== null && restSeconds === 0 ? 'var(--rose)' : 'var(--indigo)' }}>
                      {restSeconds !== null ? (restSeconds === 0 ? '🔔 DİNLENME BİTTİ!' : `${Math.floor(restSeconds / 60)} dk ${restSeconds % 60} sn`) : 'Başlatılmadı'}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '4px' }}>
                  <button type="button" onClick={() => setRestSeconds(60)} style={{ padding: '5px 10px', fontSize: '11px', fontWeight: 800, borderRadius: '6px', border: '1px solid var(--indigo)', background: 'var(--indigo)', color: '#FFF', cursor: 'pointer' }}>60s</button>
                  <button type="button" onClick={() => setRestSeconds(90)} style={{ padding: '5px 10px', fontSize: '11px', fontWeight: 800, borderRadius: '6px', border: '1px solid var(--indigo)', background: 'var(--indigo)', color: '#FFF', cursor: 'pointer' }}>90s</button>
                  <button type="button" onClick={() => setRestSeconds(120)} style={{ padding: '5px 10px', fontSize: '11px', fontWeight: 800, borderRadius: '6px', border: '1px solid var(--indigo)', background: 'var(--indigo)', color: '#FFF', cursor: 'pointer' }}>120s</button>
                </div>
              </div>

              {/* Egzersiz Listesi */}
              {exerciseEntries.map((ex, exIndex) => {
                const hist = exerciseHistoryMap[ex.exercise_name];
                const prWeight = hist?.prWeightKg || 0;
                const currentMax = Math.max(0, ...ex.sets.map(s => Number(s.weight_kg) || 0));
                const isNewPr = prWeight > 0 && currentMax > prWeight;
                return (
                <div 
                  key={exIndex}
                  style={{
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border)',
                    borderRadius: '12px',
                    padding: '12px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '8px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: 1, minWidth: '180px' }}>
                      <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-muted)' }}>#{exIndex + 1}</span>
                      <select
                        value={ex.exercise_name}
                        onChange={e => {
                          const nextName = e.target.value;
                          const nextHist = exerciseHistoryMap[nextName];
                          const updated = [...exerciseEntries];
                          updated[exIndex].exercise_name = nextName;
                          if (nextHist && nextHist.lastSets.length > 0) {
                            updated[exIndex].sets = nextHist.lastSets.map(s => ({ ...s }));
                          }
                          setExerciseEntries(updated);
                        }}
                        style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid var(--border)', fontWeight: 800, fontSize: '12px', width: '100%', background: 'var(--surface)', color: 'var(--text-main)' }}
                      >
                        {PRESET_EXERCISES.map(p => (
                          <option key={p.name} value={p.name}>{p.icon} {p.name}</option>
                        ))}
                      </select>
                    </div>
                    {prWeight > 0 && (
                      <span style={{
                        fontSize: '10px',
                        fontWeight: 800,
                        padding: '3px 7px',
                        borderRadius: '999px',
                        background: isNewPr ? 'rgba(239, 68, 68, 0.14)' : 'rgba(245, 158, 11, 0.14)',
                        color: isNewPr ? '#DC2626' : '#D97706'
                      }}>
                        {isNewPr ? `🔥 Yeni PR! (${currentMax} kg)` : `🏆 PR: ${prWeight} kg`}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setExerciseEntries(exerciseEntries.filter((_, i) => i !== exIndex))}
                      style={{ background: 'none', border: 'none', color: 'var(--rose)', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                    >
                      🗑️
                    </button>
                  </div>

                  {/* Setler */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {ex.sets.map((s, sIndex) => (
                      <div key={sIndex} style={{ display: 'grid', gridTemplateColumns: '28px minmax(0, 1fr) minmax(0, 1fr) 28px', gap: '6px', alignItems: 'center' }}>
                        <span style={{ fontSize: '12px', fontWeight: 800, textAlign: 'center', color: 'var(--text-muted)' }}>{s.set_number}</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.5"
                          value={s.weight_kg}
                          onChange={e => {
                            const updated = [...exerciseEntries];
                            updated[exIndex].sets[sIndex].weight_kg = e.target.value;
                            setExerciseEntries(updated);
                          }}
                          placeholder="Ağırlık (kg)"
                          style={{ minWidth: 0, width: '100%', boxSizing: 'border-box', padding: '6px', fontSize: '12px', fontWeight: 800, borderRadius: '6px', border: '1px solid var(--border)', color: 'var(--emerald)', background: 'var(--surface)', textAlign: 'center' }}
                        />
                        <input
                          type="number"
                          inputMode="numeric"
                          value={s.reps}
                          onChange={e => {
                            const updated = [...exerciseEntries];
                            updated[exIndex].sets[sIndex].reps = e.target.value;
                            setExerciseEntries(updated);
                          }}
                          placeholder="Tekrar"
                          style={{ minWidth: 0, width: '100%', boxSizing: 'border-box', padding: '6px', fontSize: '12px', fontWeight: 800, borderRadius: '6px', border: '1px solid var(--border)', color: 'var(--primary)', background: 'var(--surface)', textAlign: 'center' }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const updated = [...exerciseEntries];
                            updated[exIndex].sets = updated[exIndex].sets.filter((_, i) => i !== sIndex);
                            setExerciseEntries(updated);
                          }}
                          style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const updated = [...exerciseEntries];
                        const lastSet = updated[exIndex].sets[updated[exIndex].sets.length - 1];
                        updated[exIndex].sets.push({
                          set_number: updated[exIndex].sets.length + 1,
                          weight_kg: lastSet ? lastSet.weight_kg : '15',
                          reps: lastSet ? lastSet.reps : '10'
                        });
                        setExerciseEntries(updated);
                      }}
                      style={{ marginTop: '4px', padding: '5px 8px', fontSize: '11px', fontWeight: 800, borderRadius: '6px', border: '1px solid var(--primary)', background: 'transparent', color: 'var(--primary)', cursor: 'pointer', width: 'fit-content' }}
                    >
                      + Set Ekle
                    </button>
                  </div>
                </div>
                );
              })}

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    const defaultEx = PRESET_EXERCISES[0];
                    const hist = exerciseHistoryMap[defaultEx.name];
                    const initialSets = hist && hist.lastSets.length > 0
                      ? hist.lastSets.map(s => ({ ...s }))
                      : [{ set_number: 1, weight_kg: '', reps: '' }];
                    setExerciseEntries([...exerciseEntries, { exercise_name: defaultEx.name, category: defaultEx.category, equipment: defaultEx.equipment, sets: initialSets }]);
                  }}
                  style={{ flex: 1, padding: '8px', fontSize: '12px', fontWeight: 800, borderRadius: '8px', border: '1px dashed var(--primary)', background: 'var(--indigo-bg)', color: 'var(--primary)', cursor: 'pointer' }}
                >
                  ➕ Yeni Hareket Ekle
                </button>
                {exerciseEntries.length > 0 && (
                  <button
                    type="button"
                    disabled={savingRoutine}
                    onClick={async () => {
                      const routineName = window.prompt('Bu antrenman rutin şablonuna bir ad verin:', title || 'Kuvvet Rutinim');
                      if (!routineName || !routineName.trim()) return;
                      setSavingRoutine(true);
                      try {
                        const res = await fetch('/api/health/workout-routines', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ action: 'create', title: routineName.trim(), sport_type: 'strength', exercises: exerciseEntries })
                        });
                        const json = await res.json();
                        if (json.success) {
                          const listRes = await fetch('/api/health/workout-routines');
                          const listJson = await listRes.json();
                          if (listJson.success) setSavedRoutines(listJson.data || []);
                          alert(json.message);
                        }
                      } finally {
                        setSavingRoutine(false);
                      }
                    }}
                    style={{ padding: '8px 12px', fontSize: '12px', fontWeight: 800, borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface-subtle)', color: 'var(--text-main)', cursor: 'pointer' }}
                  >
                    💾 Şablon Kaydet
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Notlar */}
          <div>
            <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>Notlar & Değerlendirme:</label>
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Örn: Parkur tempolu tamamlandı. Rüzgar hafifti, nabız aralığı korundu."
              rows={2}
              style={{ width: '100%', boxSizing: 'border-box', padding: '8px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: '8px', marginTop: '2px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
            />
          </div>

          <button
            type="submit"
            className="btn-primary"
            disabled={submitting}
            style={{ padding: '12px', fontSize: '14px', fontWeight: 800, background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)', marginTop: '4px' }}
          >
            {submitting ? 'Kaydediliyor...' : '💾 Antrenmanı Günlüğe Kaydet'}
          </button>
        </form>
    </ModalShell>
  );
}
