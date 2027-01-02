'use client';
import { useState, useRef, useEffect } from 'react';
import ModalShell from '@/components/ui/ModalShell';

import NutrientProfileModal from '@/components/modals/NutrientProfileModal';
import { compressImageToDataUrl } from '@/lib/image-compression';

interface BarcodeScanModalProps {
  isOpen: boolean;
  memberId?: string | null;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}

interface BarcodeScanResult {
  id?: string;
  not_found?: boolean;
  product_name: string;
  brand?: string;
  barcode?: string;
  health_score: number;
  risk_level?: string;
  additives_detected?: string[] | string;
  pesticide_risk_summary?: string;
  alternative_suggestions?: string[] | string;
  micronutrient_profile?: string | null;
  macros_per_100g?: {
    calories?: number | string;
    protein?: number | string;
    carbs?: number | string;
    fat?: number | string;
  };
  [key: string]: unknown;
}

interface BarcodeDetectorInstance {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
}

type WindowWithBarcodeAndAudio = Window & {
  BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorInstance;
  webkitAudioContext?: typeof AudioContext;
};

export default function BarcodeScanModal({ isOpen, memberId, onClose, onSuccess }: BarcodeScanModalProps) {
  const [step, setStep] = useState<'upload' | 'live_camera' | 'scanning' | 'result'>('upload');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [result, setResult] = useState<BarcodeScanResult | null>(null);
  const [isNutrientModalOpen, setIsNutrientModalOpen] = useState(false);
  const [selectedNutrientFood, setSelectedNutrientFood] = useState('');
  const [selectedNutrientProfile, setSelectedNutrientProfile] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isDeciding, setIsDeciding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [macroCal, setMacroCal] = useState<string>('0');
  const [macroPro, setMacroPro] = useState<string>('0');
  const [macroCarb, setMacroCarb] = useState<string>('0');
  const [macroFat, setMacroFat] = useState<string>('0');

  const initMacrosFromResult = (data: BarcodeScanResult | null) => {
    const m = data?.macros_per_100g;
    setMacroCal(m && Number.isFinite(Number(m.calories)) ? String(m.calories) : '0');
    setMacroPro(m && Number.isFinite(Number(m.protein)) ? String(m.protein) : '0');
    setMacroCarb(m && Number.isFinite(Number(m.carbs)) ? String(m.carbs) : '0');
    setMacroFat(m && Number.isFinite(Number(m.fat)) ? String(m.fat) : '0');
  };

  useEffect(() => {
    if (!isOpen) {
      stopLiveCamera();
      setErrorMsg(null);
    }
    return () => {
      stopLiveCamera();
    };
  }, [isOpen]);

  const stopLiveCamera = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
  };

  const startLiveCamera = async () => {
    setErrorMsg(null);
    setStep('live_camera');
    try {
      if (!navigator?.mediaDevices?.getUserMedia) {
        setErrorMsg('Tarayıcı güvenlik kuralları gereği canlı kamera yayını sadece HTTPS veya localhost üzerinde çalışır. Yerel IP erişiminde lütfen fotoğraf yükleme veya elle giriş seçeneğini kullanın.');
        setStep('upload');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      streamRef.current = stream;

      timeoutRef.current = setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play();

          // BarcodeDetector API kontrolü (Chrome / Safari / Edge Native Barcode API)
          const win = window as WindowWithBarcodeAndAudio;
          if (win.BarcodeDetector) {
            const barcodeDetector = new win.BarcodeDetector({
              formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'qr_code']
            });

            scanIntervalRef.current = setInterval(async () => {
              if (videoRef.current && videoRef.current.readyState === 4) {
                try {
                  const barcodes = await barcodeDetector.detect(videoRef.current);
                  if (barcodes && barcodes.length > 0) {
                    const code = barcodes[0].rawValue;
                    if (code) {
                      stopLiveCamera();
                      try {
                        const AudioCtx = window.AudioContext || win.webkitAudioContext;
                        if (AudioCtx) {
                          const ctx = new AudioCtx();
                          const osc = ctx.createOscillator();
                          osc.type = 'sine';
                          osc.frequency.setValueAtTime(880, ctx.currentTime);
                          osc.connect(ctx.destination);
                          osc.start();
                          osc.stop(ctx.currentTime + 0.15);
                        }
                      } catch {}
                      handleManualScan(code);
                    }
                  }
                } catch {}
              }
            }, 250);
          } else {
            setErrorMsg('Tarayıcınız canlı kamera ile barkod tanımayı (BarcodeDetector) desteklemiyor. Lütfen fotoğraf yükleme veya manuel barkod girişini kullanın.');
            stopLiveCamera();
            setStep('upload');
          }
        }
      }, 300);
    } catch {
      setErrorMsg('Kameraya erişilemedi. Lütfen fotoğraf yükleme veya manuel barkod girişini kullanın.');
      setStep('upload');
    }
  };

  if (!isOpen) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    stopLiveCamera();
    setErrorMsg(null);
    setStep('scanning');
    try {
      const compressedBase64 = await compressImageToDataUrl(file, { maxDimension: 1800, quality: 0.88 });
      const res = await fetch('/api/health/scan-food', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'packaged_barcode',
          base64: compressedBase64,
          mimeType: 'image/jpeg',
          member_id: memberId || undefined
        })
      });
      const json = await res.json();
      if (json.success) {
        setResult(json.data);
        initMacrosFromResult(json.data);
        setStep('result');
      } else {
        setErrorMsg(json.error || 'Görsel analizi başarısız.');
        setStep('upload');
      }
    } catch {
      setErrorMsg('Görsel analizi başarısız.');
      setStep('upload');
    }
  };

  const handleManualScan = async (barcodeVal?: string) => {
    const targetBarcode = barcodeVal || barcodeInput.trim();
    if (!targetBarcode) {
      setErrorMsg('Lütfen sorgulamak istediğiniz barkod numarasını girin.');
      return;
    }

    stopLiveCamera();
    setErrorMsg(null);
    setStep('scanning');
    try {
      const res = await fetch('/api/health/scan-food', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'packaged_barcode',
          barcode_text: targetBarcode,
          member_id: memberId || undefined
        })
      });
      const json = await res.json();
      if (json.success) {
        setResult(json.data);
        initMacrosFromResult(json.data);
        setStep('result');
      } else {
        setErrorMsg(json.error || 'Barkod analizi başarısız.');
        setStep('upload');
      }
    } catch {
      setErrorMsg('Barkod analizi başarısız.');
      setStep('upload');
    }
  };

  const handleDecision = async (decision: 'consumed' | 'rejected') => {
    if (isDeciding) return;
    setIsDeciding(true);
    setErrorMsg(null);
    try {
      if (decision === 'consumed') {
        const finalProductName = String(result?.product_name || '').trim() || 'Paketli Gıda';
        const nutRes = await fetch('/api/health/nutrition', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: finalProductName,
            meal_type: 'snack',
            member_id: memberId || undefined,
            grams: 100,
            base_calories: Math.max(0, Number(macroCal) || 0),
            base_protein: Math.max(0, Number(macroPro) || 0),
            base_carbs: Math.max(0, Number(macroCarb) || 0),
            base_fat: Math.max(0, Number(macroFat) || 0),
            portion_multiplier: 1.0
          })
        });
        const nutJson = await nutRes.json().catch(() => ({ success: false }));
        if (!nutRes.ok || !nutJson.success) {
          setErrorMsg(nutJson.error || 'Öğün günlük beslenmeye kaydedilemedi.');
          return;
        }
        // Kullanıcı onayıyla paketli gıda analiz karnesini DB'ye kaydet (AI Güvenlik Kalkanı)
        await fetch('/api/health/scan-food', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'save_packaged_scan',
            member_id: memberId || undefined,
            product_name: finalProductName,
            brand: result?.brand,
            barcode: result?.barcode,
            health_score: result?.health_score,
            risk_level: result?.risk_level,
            additives_detected: result?.additives_detected,
            pesticide_risk_summary: result?.pesticide_risk_summary,
            alternative_suggestions: result?.alternative_suggestions,
            micronutrient_profile: result?.micronutrient_profile,
            decision: 'consumed'
          })
        }).catch(() => {});
        onSuccess(`🥗 "${finalProductName}" günlük beslenmenize ve gıda karnesine kaydedildi!`);
      } else {
        // Ön izleme henüz DB'ye yazılmadığı için vazgeçildiğinde çöp kayıt kalmaz
        onSuccess(`🏆 Harika karar! "${result?.product_name}" tüketmekten vazgeçtiniz, veritabanına kaydedilmedi.`);
      }

      window.dispatchEvent(new CustomEvent('singularity-refresh'));
      onClose();
      setResult(null);
      setStep('upload');
    } catch {
      setErrorMsg('İşlem sırasında bağlantı hatası oluştu.');
    } finally {
      setIsDeciding(false);
    }
  };

  return (
    <>
      <ModalShell
        isOpen={isOpen}
        onClose={() => { stopLiveCamera(); onClose(); }}
        ariaLabel="Paketli Gıda ve Pestisit Katkı Analizi"
        contentStyle={{ maxWidth: '520px' }}
      >
        <div className="sheet-handle"></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <div style={{ fontSize: '17px', fontWeight: 700 }}>🏷️ Paketli Gıda & Pestisit / Katkı Analizi</div>
          <button type="button" onClick={() => { stopLiveCamera(); onClose(); }} style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer' }}>✕</button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            style={{
              marginBottom: '10px',
              padding: '9px 12px',
              borderRadius: '8px',
              background: 'rgba(244, 63, 94, 0.1)',
              border: '1px solid rgba(244, 63, 94, 0.35)',
              color: '#F43F5E',
              fontSize: '12px',
              fontWeight: 700
            }}
          >
            ⚠️ {errorMsg}
          </div>
        )}

        {step === 'upload' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
              Barkodu canlı kamerayla tutarak anında okutabilir veya ambalaj fotoğrafını çekebilirsiniz.
            </p>

            {/* Canlı Kamera Butonu */}
            <button
              type="button"
              className="btn-primary"
              onClick={startLiveCamera}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '14px', background: 'var(--primary)', fontWeight: 800 }}
            >
              <span>📹</span>
              <span>Canlı Kamera İle Tara (Bip Sesiyle Otomatik)</span>
            </button>

            {/* Fotoğraf Çek / Yükle */}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              ref={fileInputRef}
              style={{ display: 'none' }}
              onChange={handleFileUpload}
            />

            <button
              type="button"
              className="btn-secondary"
              onClick={() => fileInputRef.current?.click()}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '10px', fontSize: '13px' }}
            >
              <span>📷</span>
              <span>Ambalaj / Etiket Fotoğrafı Çek</span>
            </button>

            <div style={{ position: 'relative', textAlign: 'center', margin: '4px 0' }}>
              <span style={{ background: 'var(--surface)', padding: '0 10px', fontSize: '11px', color: 'var(--text-muted)', position: 'relative', zIndex: 1 }}>veya barkod no girin</span>
              <div style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: '1px', background: 'var(--border)' }}></div>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="text"
                placeholder="Barkod numarası"
                value={barcodeInput}
                onChange={e => setBarcodeInput(e.target.value)}
                style={{ flex: 1, minWidth: 0, padding: '10px', fontSize: '14px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', fontWeight: 700 }}
              />
              <button
                type="button"
                className="btn-primary"
                onClick={() => handleManualScan()}
                style={{ width: 'auto', marginTop: 0, padding: '0 16px', fontSize: '13px', fontWeight: 800, whiteSpace: 'nowrap', flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                🔍 Sorgula
              </button>
            </div>
          </div>
        )}

        {/* Canlı Kamera Akışı */}
        {step === 'live_camera' && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', textAlign: 'center' }}>
            <div style={{ position: 'relative', width: '100%', borderRadius: '12px', overflow: 'hidden', background: '#000', minHeight: '260px' }}>
              <video ref={videoRef} autoPlay playsInline muted style={{ width: '100%', height: '260px', objectFit: 'cover' }} />
              <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: '80%', height: '120px', border: '2px dashed #10B981', borderRadius: '12px', boxShadow: '0 0 0 4000px rgba(0, 0, 0, 0.4)', pointerEvents: 'none' }}>
                <div style={{ width: '100%', height: '2px', background: '#10B981', position: 'absolute', top: '50%', boxShadow: '0 0 8px #10B981' }}></div>
              </div>
            </div>

            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>
              🎯 Barkodu yeşil çerçevenin ortasına getirin...
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              Otomatik algılandığında Bip sesiyle ürün analizi açılacaktır.
            </div>

            <button
              type="button"
              className="btn-secondary"
              onClick={() => { stopLiveCamera(); setStep('upload'); }}
              style={{ padding: '8px 16px', fontSize: '12px' }}
            >
              ← Vazgeç / Manuel Giriş
            </button>
          </div>
        )}

        {step === 'scanning' && (
          <div style={{ textAlign: 'center', padding: '32px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px' }}>
            <div style={{ fontSize: '32px', animation: 'spin 1s linear infinite' }}>🧠</div>
            <div style={{ fontSize: '16px', fontWeight: 800 }}>Yapay Zeka & Biyo-Toksikoloji İncelemesi...</div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Open Food Facts veritabanı ve Gemini AI toksikoloji motoru taranıyor</div>
          </div>
        )}

        {step === 'result' && result && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {result.not_found && (
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: '8px',
                  background: 'rgba(245, 158, 11, 0.12)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  color: '#D97706',
                  fontSize: '12px',
                  fontWeight: 700
                }}
              >
                ⚠️ Bu barkod veritabanlarında bulunamadı. Aşağıdan ürün adını ve makroları düzenleyip onaylayabilir veya etiket fotoğrafı çekebilirsiniz (onaylamadan kaydedilmez).
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <input
                  type="text"
                  aria-label="Ürün Adı"
                  value={result.product_name || ''}
                  onChange={e => setResult({ ...result, product_name: e.target.value })}
                  style={{
                    width: '100%',
                    fontSize: '16px',
                    fontWeight: 800,
                    color: 'var(--text-main)',
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    padding: '4px 8px'
                  }}
                />
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{result.brand} • Barkod: {result.barcode}</div>
              </div>

              <div style={{ textAlign: 'right' }}>
                <span
                  style={{
                    background: result.health_score >= 70 ? 'var(--emerald-bg)' : 'var(--rose-bg)',
                    color: result.health_score >= 70 ? 'var(--emerald)' : 'var(--rose)',
                    fontSize: '16px',
                    fontWeight: 800,
                    padding: '4px 10px',
                    borderRadius: 'var(--radius-full)'
                  }}
                >
                  {result.health_score} / 100
                </span>
              </div>
            </div>

            {/* Katkı Maddeleri ve Riskler */}
            <div style={{ background: result.health_score >= 70 ? 'var(--emerald-bg)' : 'var(--rose-bg)', padding: '12px', borderRadius: 'var(--radius-md)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ fontSize: '12px', fontWeight: 800, color: result.health_score >= 70 ? 'var(--emerald)' : 'var(--rose)' }}>
                🧪 Katkı Maddeleri & E-Kodları:
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-main)', lineHeight: 1.5 }}>
                {result.additives_detected}
              </div>
            </div>

            {/* Pestisit Değerlendirmesi */}
            <div style={{ background: 'var(--surface-subtle)', padding: '10px 12px', borderRadius: 'var(--radius-md)' }}>
              <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)' }}>🌱 Pestisit & Kimyasal Kalıntı Riski:</div>
              <div style={{ fontSize: '12px', marginTop: '2px', lineHeight: 1.4 }}>{result.pesticide_risk_summary}</div>
            </div>

            {/* Temiz Alternatif Önerisi */}
            <div style={{ background: 'var(--blue-bg)', padding: '10px 12px', borderRadius: 'var(--radius-md)' }}>
              <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--blue)' }}>💡 Sağlıklı Alternatif Tavsiyesi:</div>
              <div style={{ fontSize: '12px', color: '#1E3A8A', marginTop: '2px', lineHeight: 1.4 }}>{result.alternative_suggestions}</div>
            </div>

            {/* 360° Vitamin & Mineral Profil Dökümü Butonu */}
            <button
              type="button"
              onClick={() => {
                setSelectedNutrientFood(result.product_name);
                setSelectedNutrientProfile(result.micronutrient_profile || null);
                setIsNutrientModalOpen(true);
              }}
              style={{
                padding: '10px 12px',
                background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.15) 0%, rgba(6, 182, 212, 0.15) 100%)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                borderRadius: 'var(--radius-md)',
                color: '#10B981',
                fontSize: '12px',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px'
              }}
            >
              <span>🔬</span>
              <span>360° Detaylı Vitamin & Mineral Karnesini Gör ➔</span>
            </button>

            {/* Beslenme Makro Onayı (100g / Porsiyon) */}
            <div style={{ background: 'var(--surface-subtle)', padding: '10px 12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
              <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '6px' }}>
                🍽️ Günlük Beslenmeye Eklenecek Makrolar (Düzenlenebilir):
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: '6px' }}>
                <div>
                  <label style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'block' }}>Kalori (kcal)</label>
                  <input type="number" min="0" step="1" value={macroCal} onChange={e => setMacroCal(e.target.value)} style={{ width: '100%', padding: '5px 6px', fontSize: '12px', fontWeight: 700, border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }} />
                </div>
                <div>
                  <label style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'block' }}>Protein (g)</label>
                  <input type="number" min="0" step="0.1" value={macroPro} onChange={e => setMacroPro(e.target.value)} style={{ width: '100%', padding: '5px 6px', fontSize: '12px', fontWeight: 700, border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }} />
                </div>
                <div>
                  <label style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'block' }}>Karb (g)</label>
                  <input type="number" min="0" step="0.1" value={macroCarb} onChange={e => setMacroCarb(e.target.value)} style={{ width: '100%', padding: '5px 6px', fontSize: '12px', fontWeight: 700, border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }} />
                </div>
                <div>
                  <label style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'block' }}>Yağ (g)</label>
                  <input type="number" min="0" step="0.1" value={macroFat} onChange={e => setMacroFat(e.target.value)} style={{ width: '100%', padding: '5px 6px', fontSize: '12px', fontWeight: 700, border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }} />
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '8px', marginTop: '4px' }}>
              <button
                className="btn-primary"
                disabled={isDeciding}
                onClick={() => handleDecision('consumed')}
                style={{ padding: '10px', fontSize: '12px', fontWeight: 800 }}
              >
                ➕ Günlük Beslenmeme Ekle
              </button>
              <button
                className="btn-secondary"
                disabled={isDeciding}
                onClick={() => handleDecision('rejected')}
                style={{ padding: '10px', fontSize: '12px', color: 'var(--rose)', fontWeight: 800 }}
              >
                ❌ Tüketmekten Vazgeç
              </button>
            </div>
          </div>
        )}
      </ModalShell>

      <NutrientProfileModal
        isOpen={isNutrientModalOpen}
        onClose={() => setIsNutrientModalOpen(false)}
        initialFoodName={selectedNutrientFood}
        initialGrams={100}
        initialProfile={selectedNutrientProfile}
        onSuccess={onSuccess}
      />
    </>
  );
}
