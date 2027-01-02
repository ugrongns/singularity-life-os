'use client';

import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import {
  Trophy,
  RefreshCw,
  Plus,
  Trash2
} from 'lucide-react';
const HomeWorkoutModal = dynamic(() => import('@/components/modals/HomeWorkoutModal'), { ssr: false });

export interface SetData {
  set_number?: number;
  weight_kg: string | number;
  reps: string | number;
}

export interface ExerciseLog {
  id: string;
  exercise_name: string;
  category: string;
  equipment: string;
  sets: SetData[];
  max_weight_kg: number;
  total_reps: number;
}

export interface WorkoutSession {
  id: string;
  title: string;
  sport_type?: string;
  date: string;
  start_time?: string;
  duration_minutes: number;
  duration_seconds?: number;
  formatted_duration?: string;
  total_volume_kg: number;
  distance_km?: number;
  distance_meters?: number;
  formatted_distance?: string;
  calories?: number;
  avg_speed_kmh?: number;
  max_speed_kmh?: number;
  avg_pace?: string;
  avg_heart_rate?: number;
  max_heart_rate?: number;
  vo2_max?: number;
  elevation_gain_m?: number;
  step_count?: number;
  cadence_spm?: number;
  sweat_loss_ml?: number;
  swim_pool_length_m?: number;
  swim_total_lengths?: number;
  swim_stroke_count?: number;
  swim_avg_swolf?: number;
  swim_best_swolf?: number;
  swim_style?: string;
  source?: string;
  notes?: string;
  exercises: ExerciseLog[];
}

const SPORT_CONFIGS: Record<string, { icon: string; label: string; color: string; bg: string }> = {
  cycling: { icon: '🚴', label: 'Bisiklet', color: 'var(--blue)', bg: 'var(--blue-bg)' },
  running: { icon: '🏃', label: 'Koşu', color: 'var(--emerald)', bg: 'var(--emerald-bg)' },
  walking: { icon: '🚶', label: 'Yürüyüş', color: 'var(--amber)', bg: 'var(--amber-bg)' },
  swimming: { icon: '🏊', label: 'Yüzme', color: 'var(--blue)', bg: 'var(--blue-bg)' },
  strength: { icon: '🏋️', label: 'Kuvvet', color: 'var(--indigo)', bg: 'var(--indigo-bg)' },
  hiit: { icon: '⚡', label: 'Kardiyo', color: 'var(--rose)', bg: 'var(--rose-bg)' },
  other: { icon: '🏅', label: 'Antrenman', color: 'var(--text-muted)', bg: 'var(--surface-active)' }
};

interface HomeWorkoutTrackerCardProps {
  memberId?: string | null;
}

export default function HomeWorkoutTrackerCard({ memberId = null }: HomeWorkoutTrackerCardProps) {
  const [workouts, setWorkouts] = useState<WorkoutSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [syncingStrava, setSyncingStrava] = useState(false);
  const [stravaConnected, setStravaConnected] = useState<boolean | null>(null);

  const fetchWorkouts = useCallback(async () => {
    try {
      setLoading(true);
      setFetchError(null);
      const query = memberId ? `?member_id=${encodeURIComponent(memberId)}` : '';
      const res = await fetch(`/api/health/workouts${query}`);
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        setWorkouts(json.data);
      } else {
        setFetchError(json.error || 'Antrenman verileri yüklenemedi.');
      }
    } catch (err) {
      console.error('Workouts fetch error:', err);
      setFetchError('Antrenman verileri alınırken bağlantı hatası oluştu.');
    } finally {
      setLoading(false);
    }
  }, [memberId]);

  const checkStravaStatus = async () => {
    try {
      const res = await fetch('/api/health/workouts/strava/sync');
      const json = await res.json();
      if (json.success && json.data) {
        setStravaConnected(json.data.isConnected);
      }
    } catch {
      setStravaConnected(false);
    }
  };

  useEffect(() => {
    fetchWorkouts();
  }, [fetchWorkouts]);

  useEffect(() => {
    checkStravaStatus();
  }, []);

  const handleStravaSync = async () => {
    setSyncingStrava(true);
    try {
      const res = await fetch('/api/health/workouts/strava/sync', { method: 'POST' });
      const json = await res.json();
      if (json.success) {
        fetchWorkouts();
      } else {
        if (json.error?.includes('bağlı değil')) {
          if (confirm('Strava hesabınız henüz bağlı değil. Şimdi Strava ile bağlanmak ister misiniz?')) {
            window.location.href = '/api/health/workouts/strava/auth';
          }
        } else {
          alert(json.error || 'Senkronizasyon hatası.');
        }
      }
    } catch {
      alert('Strava bağlantı hatası.');
    } finally {
      setSyncingStrava(false);
    }
  };

  const handleDeleteWorkout = async (workoutId: string) => {
    if (!confirm('Bu antrenman kaydını silmek istediğinize emin misiniz?')) return;
    try {
      const res = await fetch('/api/health/workouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', workout_id: workoutId })
      });
      const json = await res.json();
      if (json.success) {
        fetchWorkouts();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Performans Metrikleri
  const totalKm = workouts.reduce((sum, w) => sum + (w.distance_km || 0), 0).toFixed(1);
  const totalCalories = workouts.reduce((sum, w) => sum + (w.calories || 0), 0);
  const totalMinutes = workouts.reduce((sum, w) => sum + (w.duration_minutes || 0), 0);

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px', height: '100%' }}>
      {/* 1. ÜST BAŞLIK VE HIZLI EYLEMLER */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              backgroundColor: 'var(--rose-bg)',
              color: 'var(--rose)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <Trophy size={18} color="var(--rose)" />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Antrenman & Spor Günlüğü
            </h2>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Strava, Samsung Health & Çoklu Spor Takibi
            </div>
          </div>
        </div>

        {/* Strava Rozeti & Yeni Antrenman */}
        <div className="workout-header-actions">
          {/* Strava Bağlantı / Eşitleme Butonu */}
          <button
            type="button"
            disabled={syncingStrava}
            onClick={handleStravaSync}
            style={{
              height: '36px',
              padding: '0 12px',
              fontSize: '12px',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              backgroundColor: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              borderRadius: '8px',
              color: 'var(--text-main)',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              boxSizing: 'border-box'
            }}
            title="Strava'dan son aktiviteleri otomatik çek"
          >
            <RefreshCw size={14} className={syncingStrava ? 'animate-spin' : ''} />
            <span>
              {stravaConnected ? 'Strava Eşitle' : 'Strava Bağla'}
            </span>
            {stravaConnected && (
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--emerald)', display: 'inline-block' }} />
            )}
          </button>

          {/* Yeni Antrenman / OCR Butonu */}
          <button
            type="button"
            className="btn-primary"
            onClick={() => setIsModalOpen(true)}
            style={{
              height: '36px',
              padding: '0 14px',
              fontSize: '12px',
              fontWeight: 800,
              background: 'var(--primary)',
              boxShadow: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              borderRadius: '8px',
              border: 'none',
              color: 'var(--primary-contrast)',
              whiteSpace: 'nowrap',
              boxSizing: 'border-box',
              cursor: 'pointer'
            }}
          >
            <Plus size={14} />
            <span>Yeni Seans / OCR</span>
          </button>
        </div>
      </div>

      {/* 2. PERFORMANS KPI ÖZET ŞERİDİ */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
          gap: '8px'
        }}
      >
        <div style={{ backgroundColor: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '10px', padding: '10px', textAlign: 'center' }}>
          <div style={{ fontSize: '10px', fontWeight: 800, color: 'var(--text-muted)' }}>TOPLAM MESAFE</div>
          <div className="tabular-nums" style={{ fontSize: '16px', fontWeight: 900, color: 'var(--emerald)', marginTop: '2px' }}>
            {totalKm} <span style={{ fontSize: '11px', fontWeight: 600 }}>km</span>
          </div>
        </div>

        <div style={{ backgroundColor: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '10px', padding: '10px', textAlign: 'center' }}>
          <div style={{ fontSize: '10px', fontWeight: 800, color: 'var(--text-muted)' }}>YAKILAN ENERJİ</div>
          <div className="tabular-nums" style={{ fontSize: '16px', fontWeight: 900, color: 'var(--rose)', marginTop: '2px' }}>
            {totalCalories} <span style={{ fontSize: '11px', fontWeight: 600 }}>kcal</span>
          </div>
        </div>

        <div style={{ backgroundColor: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '10px', padding: '10px', textAlign: 'center' }}>
          <div style={{ fontSize: '10px', fontWeight: 800, color: 'var(--text-muted)' }}>AKTİF SÜRE</div>
          <div className="tabular-nums" style={{ fontSize: '16px', fontWeight: 900, color: 'var(--indigo)', marginTop: '2px' }}>
            {Math.floor(totalMinutes / 60)}s {totalMinutes % 60}d
          </div>
        </div>

        <div style={{ backgroundColor: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '10px', padding: '10px', textAlign: 'center' }}>
          <div style={{ fontSize: '10px', fontWeight: 800, color: 'var(--text-muted)' }}>TOPLAM SEANS</div>
          <div className="tabular-nums" style={{ fontSize: '16px', fontWeight: 900, color: 'var(--text-main)', marginTop: '2px' }}>
            {workouts.length}
          </div>
        </div>
      </div>

      {/* 3. ANTRENMAN SEANSLARI LİSTESİ */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1, overflowY: 'auto' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '30px', fontSize: '13px', color: 'var(--text-muted)' }}>
            Antrenman verileri yükleniyor...
          </div>
        ) : fetchError ? (
          <div
            role="alert"
            style={{
              textAlign: 'center',
              padding: '24px 16px',
              backgroundColor: 'var(--rose-bg)',
              borderRadius: 'var(--radius-lg)',
              border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '10px'
            }}
          >
            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--rose)' }}>
              ⚠️ {fetchError}
            </div>
            <button
              type="button"
              onClick={() => void fetchWorkouts()}
              style={{
                padding: '7px 14px',
                fontSize: '12px',
                fontWeight: 700,
                borderRadius: '8px',
                border: '1px solid color-mix(in oklab, var(--rose) 30%, transparent)',
                background: 'var(--surface)',
                color: 'var(--rose)',
                cursor: 'pointer'
              }}
            >
              🔄 Tekrar Dene
            </button>
          </div>
        ) : workouts.length === 0 ? (
          <div
            style={{
              textAlign: 'center',
              padding: '32px 16px',
              backgroundColor: 'var(--surface-subtle)',
              borderRadius: 'var(--radius-lg)',
              border: '1px solid var(--border)'
            }}
          >
            <div style={{ fontSize: '32px', marginBottom: '8px' }}>🏃</div>
            <div style={{ fontSize: '14px', fontWeight: 800, color: 'var(--text-main)' }}>
              Kayıtlı Antrenman Bulunmuyor
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: '14px' }}>
              Koşu, bisiklet, yüzme veya kuvvet antrenmanı ekleyin; Strava hesabınızı bağlayın veya Samsung Health ekran görüntüsü tarayın.
            </div>
            <button
              type="button"
              className="btn-primary"
              onClick={() => setIsModalOpen(true)}
              style={{ padding: '8px 16px', fontSize: '12px', fontWeight: 800 }}
            >
              + İlk Antrenmanı Kaydet
            </button>
          </div>
        ) : (
          workouts.map(wk => {
            const sportInfo = SPORT_CONFIGS[wk.sport_type || 'other'] || SPORT_CONFIGS.other;
            const isStrength = wk.sport_type === 'strength';
            const isSwim = wk.sport_type === 'swimming';

            return (
              <div
                key={wk.id}
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  borderRadius: '12px',
                  padding: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}
              >
                {/* Başlık & Kaynak & Aksiyon */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <div
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '8px',
                        backgroundColor: sportInfo.bg,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '16px',
                        flexShrink: 0
                      }}
                    >
                      {sportInfo.icon}
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {wk.title}
                        </span>
                        {wk.source && wk.source !== 'manual' && (
                          <span
                            style={{
                              fontSize: '9px',
                              fontWeight: 800,
                              padding: '2px 6px',
                              borderRadius: '4px',
                              backgroundColor: wk.source === 'strava' ? 'var(--amber-bg)' : 'var(--indigo-bg)',
                              color: wk.source === 'strava' ? 'var(--amber)' : 'var(--indigo)'
                            }}
                          >
                            {wk.source === 'strava' ? 'STRAVA' : 'AI VISION'}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        📅 {wk.date} {wk.start_time ? `• ${wk.start_time}` : ''} • ⏱️ {wk.formatted_duration || `${wk.duration_minutes || 0} dk`}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteWorkout(wk.id)}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px' }}
                    title="Sil"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                {/* BRANŞA ÖZEL SPOR METRİKLERİ PANELLERİ */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', fontSize: '11px' }}>
                  {/* Mesafe */}
                  {wk.distance_km !== undefined && wk.distance_km > 0 && (
                    <span style={{ backgroundColor: 'var(--surface)', padding: '3px 8px', borderRadius: '6px', border: '1px solid var(--border)', fontWeight: 700 }}>
                      📍 <strong>{wk.formatted_distance || `${wk.distance_km} km`}</strong>
                    </span>
                  )}

                  {/* Kalori */}
                  {wk.calories !== undefined && wk.calories > 0 && (
                    <span style={{ backgroundColor: 'var(--surface)', padding: '3px 8px', borderRadius: '6px', border: '1px solid var(--border)', fontWeight: 700, color: 'var(--rose)' }}>
                      🔥 {wk.calories} kcal
                    </span>
                  )}

                  {/* Ortalama Hız */}
                  {wk.avg_speed_kmh !== undefined && wk.avg_speed_kmh > 0 && (
                    <span style={{ backgroundColor: 'var(--surface)', padding: '3px 8px', borderRadius: '6px', border: '1px solid var(--border)', fontWeight: 700 }}>
                      ⚡ Ort: {wk.avg_speed_kmh} km/s
                    </span>
                  )}

                  {/* Pace (Koşu) */}
                  {wk.avg_pace && (
                    <span style={{ backgroundColor: 'var(--surface)', padding: '3px 8px', borderRadius: '6px', border: '1px solid var(--border)', fontWeight: 700, color: 'var(--emerald)' }}>
                      ⏱️ Pace: {wk.avg_pace}
                    </span>
                  )}

                  {/* Kalp Atış Hızı */}
                  {wk.avg_heart_rate !== undefined && wk.avg_heart_rate > 0 && (
                    <span style={{ backgroundColor: 'var(--surface)', padding: '3px 8px', borderRadius: '6px', border: '1px solid var(--border)', fontWeight: 700, color: 'var(--rose)' }}>
                      ❤️ {wk.avg_heart_rate} bpm
                    </span>
                  )}

                  {/* Yüzme Havuz & Kulaç */}
                  {isSwim && wk.swim_stroke_count !== undefined && (
                    <span style={{ backgroundColor: 'var(--surface)', padding: '3px 8px', borderRadius: '6px', border: '1px solid var(--border)', fontWeight: 700, color: 'var(--blue)' }}>
                      🏊 SWOLF: {wk.swim_avg_swolf || '-'} • {wk.swim_stroke_count} Kulaç
                    </span>
                  )}

                  {/* Kuvvet Antrenmanı Tonajı */}
                  {isStrength && wk.total_volume_kg > 0 && (
                    <span style={{ backgroundColor: 'var(--surface)', padding: '3px 8px', borderRadius: '6px', border: '1px solid var(--border)', fontWeight: 700, color: 'var(--indigo)' }}>
                      🏋️ Hacim: {wk.total_volume_kg} kg
                    </span>
                  )}
                </div>

                {/* Kuvvet Egzersizleri Listesi */}
                {isStrength && wk.exercises && wk.exercises.length > 0 && (
                  <div style={{ backgroundColor: 'var(--surface)', padding: '6px 10px', borderRadius: '8px', border: '1px solid var(--border)', marginTop: '2px' }}>
                    <div style={{ fontSize: '10px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '4px' }}>
                      Kaldırılan Ağırlıklar ({wk.exercises.length} Egzersiz)
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                      {wk.exercises.map((ex, idx) => (
                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-main)' }}>
                          <span>{ex.exercise_name}</span>
                          <span className="tabular-nums" style={{ color: 'var(--indigo)', fontWeight: 700 }}>
                            {ex.sets?.length || 0} Set • Max {ex.max_weight_kg || 0} kg
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* ANTRENMAN MODALI */}
      <HomeWorkoutModal
        isOpen={isModalOpen}
        memberId={memberId}
        onClose={() => setIsModalOpen(false)}
        onSuccess={() => {
          fetchWorkouts();
          setIsModalOpen(false);
        }}
      />
    </div>
  );
}
