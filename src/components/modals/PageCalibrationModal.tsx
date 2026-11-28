'use client';
import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';

interface PageCalibrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  bookId?: string;
  bookTitle?: string;
  currentWordsPerPage?: number;
  onCalibrated: (newWordsPerPage: number) => void;
  onSuccess?: (msg: string) => void;
}

export default function PageCalibrationModal({
  isOpen,
  onClose,
  bookId,
  bookTitle,
  currentWordsPerPage = 250,
  onCalibrated,
  onSuccess
}: PageCalibrationModalProps) {
  const [mounted, setMounted] = useState(false);
  const [step, setStep] = useState<'upload' | 'camera' | 'scanning' | 'confirm'>('upload');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isCameraReady, setIsCameraReady] = useState<boolean>(false);

  const [calibratedCount, setCalibratedCount] = useState<number>(currentWordsPerPage);
  const [sampleText, setSampleText] = useState<string>('');
  const [fullText, setFullText] = useState<string>('');
  const [showFullText, setShowFullText] = useState<boolean>(false);
  const [isLowConfidence, setIsLowConfidence] = useState<boolean>(false);
  const [unreadableCount, setUnreadableCount] = useState<number>(0);
  const [detectedModel, setDetectedModel] = useState<string>('Gemini Flash');

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef<boolean>(false);
  const isCancelledRef = useRef<boolean>(false);

  const stopCamera = useCallback(() => {
    isCancelledRef.current = true;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
      } catch {}
      videoRef.current.srcObject = null;
    }
    setIsCameraReady(false);
  }, []);

  useEffect(() => {
    setMounted(true);
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      setMounted(false);
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setStep('upload');
      setPreviewUrl(null);
      setErrorMsg(null);
      setSampleText('');
      setFullText('');
      setShowFullText(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }, [isOpen, stopCamera]);

  const handleCloseModal = () => {
    stopCamera();
    setPreviewUrl(null);
    setSampleText('');
    setFullText('');
    setErrorMsg(null);
    setStep('upload');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    onClose();
  };

  const processBase64PageImage = async (base64Data: string) => {
    setErrorMsg(null);
    setPreviewUrl(base64Data);
    setStep('scanning');

    try {
      const res = await fetch('/api/library/scan-page', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_base64: base64Data,
          mime_type: 'image/jpeg'
        })
      });

      if (!res.ok) {
        if (res.status === 413) {
          throw new Error('Görsel boyutu çok yüksek. Lütfen tekrar deneyin.');
        }
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Sunucu hatası (${res.status})`);
      }

      const json = await res.json();
      if (json.success && json.data) {
        const count = json.data.word_count || 250;
        setCalibratedCount(count);
        setSampleText(json.data.sample_text || '');
        setFullText(json.data.full_text || '');
        setIsLowConfidence(Boolean(json.is_low_confidence));
        setUnreadableCount(json.unreadable_count || 0);
        setDetectedModel(
          json.model_name
            ? `Gemini (${json.model_name})`
            : json.source === 'ai'
            ? 'Gemini Flash'
            : 'Standart Heuristic'
        );
        setStep('confirm');
      } else {
        throw new Error(json.error || 'Sayfa analizi başarısız oldu.');
      }
    } catch (err: any) {
      setPreviewUrl(null);
      setErrorMsg(
        err.message ||
          'Sayfa fotoğrafı okunamadı. Lütfen ışığın iyi olduğu bir ortamda tekrar deneyin.'
      );
      setStep('upload');
    }
  };

  const startInAppCamera = async () => {
    setErrorMsg(null);
    setIsCameraReady(false);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setErrorMsg(
        'Canlı kamera yalnızca güvenli (HTTPS veya localhost) bağlantılarda desteklenir. Lütfen "Galeriden / Dosyadan Seç" butonunu kullanın.'
      );
      return;
    }

    stopCamera();
    isCancelledRef.current = false;
    setStep('camera');

    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        },
        audio: false
      });

      if (!mountedRef.current || isCancelledRef.current) {
        mediaStream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = mediaStream;

      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        videoRef.current.setAttribute('playsinline', 'true');
        await videoRef.current.play();

        if (!mountedRef.current || isCancelledRef.current) {
          stopCamera();
          return;
        }
        setIsCameraReady(true);
      } else {
        stopCamera();
      }
    } catch (err: any) {
      stopCamera();
      setStep('upload');
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setErrorMsg(
          'Kamera izni reddedildi. Lütfen tarayıcı ayarlarından kameraya izin verin veya "Galeriden / Dosyadan Seç" seçeneğini kullanın.'
        );
      } else {
        setErrorMsg(
          'Kameraya erişilemedi. Lütfen kamera izinlerinizi kontrol edin veya "Galeriden / Dosyadan Seç" seçeneğini kullanın.'
        );
      }
    }
  };

  const handleCaptureFromVideo = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setErrorMsg('Kamera görüntüsü henüz hazır değil. Lütfen 1 saniye bekleyip tekrar basın.');
      return;
    }

    try {
      const base64Data = captureVideoFrame(video);
      // Kare yakalandığı anda donanım kamerasını ve tamponları anında serbest bırak
      stopCamera();
      await processBase64PageImage(base64Data);
    } catch (err: any) {
      stopCamera();
      setStep('upload');
      setErrorMsg(err?.message || 'Kamera görüntüsü yakalanamadı. Lütfen tekrar deneyin.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    stopCamera();
    setErrorMsg(null);
    setStep('scanning');

    try {
      // Bellek dostu ObjectURL + Canvas sıkıştırma (max 1200px, 0.75 JPEG)
      const base64Data = await compressImage(file);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      await processBase64PageImage(base64Data);
    } catch (err: any) {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setPreviewUrl(null);
      setErrorMsg(
        err.message ||
          'Görsel sıkıştırılırken hata oluştu. Lütfen daha düşük boyutlu bir fotoğraf deneyin.'
      );
      setStep('upload');
    }
  };

  const handleApplyCalibration = async () => {
    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const finalCount = Math.max(50, Math.min(1000, Number(calibratedCount) || 250));

      if (bookId) {
        const res = await fetch('/api/library', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update_words_per_page',
            book_id: bookId,
            words_per_page: finalCount
          })
        });

        const json = await res.json();
        if (!json.success) {
          throw new Error(json.error || 'Kalibrasyon kaydedilemedi.');
        }
      }

      window.dispatchEvent(new CustomEvent('singularity-refresh'));
      onCalibrated(finalCount);
      if (onSuccess) {
        onSuccess(
          `🎯 "${bookTitle || 'Kitap'}" için sayfa yoğunluğu ${finalCount} kelime/sayfa olarak kalibre edildi!`
        );
      }
      handleCloseModal();
    } catch (err: any) {
      setErrorMsg(err.message || 'Kaydetme işlemi başarısız.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen || !mounted) return null;

  const getDensityBadge = (count: number) => {
    if (count < 220) return { label: 'Geniş Dizgi / Seyrek Metin', color: 'var(--blue)' };
    if (count <= 280) return { label: 'Standart Edebi Metin', color: 'var(--emerald)' };
    if (count <= 350) return { label: 'Yoğun Metin / İnce Punto', color: 'var(--amber)' };
    return { label: 'Çok Yoğun / Çift Sütun / Akademik', color: 'var(--indigo)' };
  };

  const density = getDensityBadge(calibratedCount);

  // Portal ile doğrudan document.body üzerine render (Ebeveyn modal flex/backdrop-filter çakışmalarını sıfırlar)
  return createPortal(
    <div
      className="modal-overlay"
      onClick={handleCloseModal}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: '100%',
        height: '100%',
        maxWidth: '100vw',
        background: 'rgba(0, 0, 0, 0.70)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: 0,
        margin: 0,
        boxSizing: 'border-box'
      }}
    >
      <div
        className="bottom-sheet"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '480px',
          maxHeight: '92vh',
          overflowY: 'auto',
          margin: '0 auto',
          padding: '16px 16px calc(env(safe-area-inset-bottom, 20px) + 16px) 16px',
          boxSizing: 'border-box',
          background: 'var(--surface)',
          borderRadius: '24px 24px 0 0',
          boxShadow: '0 -8px 30px rgba(0, 0, 0, 0.3)'
        }}
      >
        <div className="sheet-handle" style={{ marginBottom: '10px' }}></div>

        {/* Modal Başlık */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '10px',
            marginBottom: '12px'
          }}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontSize: '16px',
                fontWeight: 800,
                color: 'var(--text-main)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <span>🔬</span>
              <span>Sayfa Kelime Kalibrasyonu</span>
            </div>
            {bookTitle && (
              <div
                style={{
                  fontSize: '11px',
                  color: 'var(--text-muted)',
                  marginTop: '2px',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  maxWidth: '300px'
                }}
                title={bookTitle}
              >
                "{bookTitle}"
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            style={{
              background: 'none',
              border: 'none',
              fontSize: '18px',
              cursor: 'pointer',
              color: 'var(--text-muted)',
              padding: '2px 6px',
              flexShrink: 0
            }}
          >
            ✕
          </button>
        </div>

        {errorMsg && (
          <div
            style={{
              background: 'var(--rose-bg)',
              border: '1px solid var(--rose)',
              color: 'var(--rose)',
              padding: '10px 12px',
              borderRadius: 'var(--radius-md)',
              fontSize: '12px',
              fontWeight: 600,
              marginBottom: '12px'
            }}
          >
            ⚠️ {errorMsg}
          </div>
        )}

        {/* Gizli Dosya Seçici (capture="environment" OLMADAN, tarayıcıyı arka plana atmaz) */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          style={{ display: 'none' }}
        />

        {/* AŞAMA 1: YÜKLEME & KAMERA SEÇİMİ */}
        {step === 'upload' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div
              style={{
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                fontSize: '12px',
                color: 'var(--text-muted)',
                lineHeight: '1.4'
              }}
            >
              📖 Kitabınızın tam dolu standart 1 sayfasının fotoğrafını çekin. Yapay zekâ (Gemini
              OCR) sayfadaki kelimeleri sayarak net sayfa yoğunluğunu hesaplar.{' '}
              <strong>WPM</strong> ve <strong>Kalan Süre (ETA)</strong> tahminleriniz kitaba özel
              milimetrik doğrulanır.
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'var(--surface-subtle)',
                padding: '8px 12px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border)'
              }}
            >
              <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>
                Mevcut Yoğunluk:
              </span>
              <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--indigo)' }}>
                ⚡ {currentWordsPerPage} kelime/sayfa
              </span>
            </div>

            {/* Birincil: Uygulama İçi Canlı Kamera (Bellek Dostu WebRTC) */}
            <div
              onClick={startInAppCamera}
              style={{
                border: '2px dashed var(--indigo)',
                borderRadius: 'var(--radius-lg)',
                padding: '20px 16px',
                textAlign: 'center',
                cursor: 'pointer',
                background: 'var(--indigo-bg)',
                transition: 'all 0.2s ease',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <div style={{ fontSize: '30px' }}>📸</div>
              <div style={{ fontSize: '14px', fontWeight: 800, color: 'var(--indigo)' }}>
                Kamerayı Aç & Sayfayı Çek
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', maxWidth: '290px' }}>
                Bellek dostu uygulama içi kamerayla standart dolu bir sayfayı düz tutarak çekin.
              </div>
            </div>

            {/* İkincil: Galeriden veya Dosyadan Seç */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={{
                width: '100%',
                padding: '10px 14px',
                fontSize: '12px',
                fontWeight: 700,
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border)',
                background: 'var(--surface-subtle)',
                color: 'var(--text-main)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px'
              }}
            >
              <span>🖼️</span>
              <span>Galeriden / Dosyadan Seç</span>
            </button>

            {/* Hızlı Manuel Şablonlar */}
            <div style={{ marginTop: '2px' }}>
              <div
                style={{
                  fontSize: '10px',
                  color: 'var(--text-muted)',
                  fontWeight: 700,
                  marginBottom: '6px',
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px'
                }}
              >
                VEYA STANDART ŞABLONLARDAN BİRİNİ SEÇİN:
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                {[
                  { label: 'Seyrek / Büyük Punto', count: 200 },
                  { label: 'Standart Roman (Varsayılan)', count: 250 },
                  { label: 'Yoğun Edebi / Felsefe', count: 300 },
                  { label: 'Akademik / İnce Punto', count: 350 }
                ].map((preset) => (
                  <button
                    key={preset.count}
                    type="button"
                    onClick={() => {
                      setCalibratedCount(preset.count);
                      setSampleText('Manuel şablon seçimi yapıldı.');
                      setFullText('');
                      setIsLowConfidence(false);
                      setUnreadableCount(0);
                      setStep('confirm');
                    }}
                    style={{
                      padding: '8px 10px',
                      fontSize: '11px',
                      fontWeight: 700,
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--border)',
                      background: 'var(--surface-subtle)',
                      color: 'var(--text-main)',
                      cursor: 'pointer',
                      textAlign: 'left'
                    }}
                  >
                    <div>{preset.label}</div>
                    <div
                      style={{
                        fontSize: '12px',
                        fontWeight: 900,
                        color: 'var(--indigo)',
                        marginTop: '2px'
                      }}
                    >
                      {preset.count} kelime
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* AŞAMA 1.5: UYGULAMA İÇİ CANLI KAMERA VİZÖRÜ */}
        {step === 'camera' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div
              style={{
                position: 'relative',
                width: '100%',
                height: 'clamp(280px, 48vh, 400px)',
                borderRadius: '18px',
                overflow: 'hidden',
                background: '#090D16',
                border: '2px solid var(--indigo)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <video
                ref={videoRef}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                muted
                playsInline
              />

              {/* Sayfa Hizalama Rehber Çerçevesi */}
              <div
                style={{
                  position: 'absolute',
                  inset: '16px 24px',
                  border: '2px dashed rgba(99, 102, 241, 0.85)',
                  borderRadius: '12px',
                  pointerEvents: 'none',
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'center',
                  paddingBottom: '8px'
                }}
              >
                <span
                  style={{
                    background: 'rgba(9, 13, 22, 0.78)',
                    color: '#FFFFFF',
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '4px 10px',
                    borderRadius: '999px'
                  }}
                >
                  📄 Sayfayı çerçeveye tam sığdırın
                </span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.8fr', gap: '10px' }}>
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setStep('upload');
                }}
                style={{
                  padding: '12px 10px',
                  fontSize: '13px',
                  fontWeight: 700,
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border)',
                  background: 'var(--surface-subtle)',
                  color: 'var(--text-main)',
                  cursor: 'pointer'
                }}
              >
                ✕ Vazgeç
              </button>

              <button
                type="button"
                onClick={handleCaptureFromVideo}
                disabled={!isCameraReady}
                style={{
                  padding: '12px 14px',
                  fontSize: '14px',
                  fontWeight: 800,
                  borderRadius: 'var(--radius-md)',
                  border: 'none',
                  background: isCameraReady
                    ? 'linear-gradient(135deg, #4F46E5, #6366F1)'
                    : 'var(--border)',
                  color: '#FFFFFF',
                  cursor: isCameraReady ? 'pointer' : 'not-allowed',
                  boxShadow: isCameraReady ? '0 3px 12px rgba(79, 70, 229, 0.4)' : 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}
              >
                <span>📸</span>
                <span>{isCameraReady ? 'Fotoğrafı Çek & Analiz Et' : 'Kamera Hazırlanıyor...'}</span>
              </button>
            </div>
          </div>
        )}

        {/* AŞAMA 2: AI TARAMA & ANALİZ SÜRÜYOR */}
        {step === 'scanning' && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '32px 16px',
              textAlign: 'center',
              gap: '12px'
            }}
          >
            <div
              className="spinner"
              style={{
                width: '40px',
                height: '40px',
                border: '3px solid var(--border)',
                borderTopColor: 'var(--indigo)',
                borderRadius: '50%',
                animation: 'spin 0.8s linear infinite'
              }}
            />
            {previewUrl && (
              <img
                src={previewUrl}
                alt="Taranan sayfa"
                style={{
                  width: '65px',
                  height: '90px',
                  objectFit: 'cover',
                  borderRadius: '6px',
                  opacity: 0.8,
                  border: '1px solid var(--indigo)'
                }}
              />
            )}
            <div>
              <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-main)' }}>
                Gemini AI Sayfayı İnceliyor...
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                Metin transkribe ediliyor ve kelimeler sayılıyor.
              </div>
            </div>
          </div>
        )}

        {/* AŞAMA 3: KULLANICI ONAY & DÜZENLEME FORMU */}
        {step === 'confirm' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {/* Önizleme Kartı */}
            <div
              style={{
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                padding: '8px 10px',
                display: 'flex',
                gap: '10px',
                alignItems: 'center'
              }}
            >
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Önizleme"
                  style={{
                    width: '42px',
                    height: '58px',
                    objectFit: 'cover',
                    borderRadius: '6px',
                    flexShrink: 0,
                    border: '1px solid var(--border)'
                  }}
                />
              ) : (
                <div
                  style={{
                    width: '42px',
                    height: '58px',
                    background: 'var(--indigo-bg)',
                    borderRadius: '6px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '20px',
                    flexShrink: 0
                  }}
                >
                  📄
                </div>
              )}

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontSize: '10px',
                      background: isLowConfidence ? 'var(--amber-bg)' : 'var(--emerald-bg)',
                      color: isLowConfidence ? 'var(--amber)' : 'var(--emerald)',
                      fontWeight: 800,
                      padding: '2px 6px',
                      borderRadius: '4px'
                    }}
                  >
                    {isLowConfidence ? '⚠️ Düşük Güvenilirlik' : '✅ Yüksek Güvenilirlik'}
                  </span>
                  <span style={{ fontSize: '10px', color: density.color, fontWeight: 700 }}>
                    • {density.label}
                  </span>
                </div>

                <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '3px' }}>
                  Model: <strong>{detectedModel}</strong>{' '}
                  {unreadableCount > 0 ? `(${unreadableCount} okunamadı)` : ''}
                </div>
              </div>
            </div>

            {/* Kelime Sayısı Ayarlama / Onaylama Alanı */}
            <div
              style={{
                background: 'var(--indigo-bg)',
                border: '1px solid var(--indigo)',
                borderRadius: 'var(--radius-md)',
                padding: '10px 12px',
                textAlign: 'center'
              }}
            >
              <div
                style={{
                  fontSize: '10px',
                  fontWeight: 800,
                  color: 'var(--indigo)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px'
                }}
              >
                HESAPLANAN SAYFA BAŞI KELİME
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  gap: '10px',
                  marginTop: '6px'
                }}
              >
                <button
                  type="button"
                  onClick={() => setCalibratedCount((prev) => Math.max(50, prev - 10))}
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '8px',
                    border: '1px solid var(--indigo)',
                    background: 'var(--surface)',
                    fontSize: '15px',
                    fontWeight: 800,
                    cursor: 'pointer',
                    color: 'var(--indigo)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  -10
                </button>

                <input
                  type="number"
                  inputMode="numeric"
                  min={50}
                  max={1000}
                  value={calibratedCount}
                  onChange={(e) => setCalibratedCount(parseInt(e.target.value) || 0)}
                  style={{
                    width: '95px',
                    textAlign: 'center',
                    fontSize: '22px',
                    fontWeight: 900,
                    padding: '4px 6px',
                    borderRadius: '8px',
                    border: '2px solid var(--indigo)',
                    background: 'var(--surface)',
                    color: 'var(--text-main)'
                  }}
                />

                <button
                  type="button"
                  onClick={() => setCalibratedCount((prev) => Math.min(1000, prev + 10))}
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '8px',
                    border: '1px solid var(--indigo)',
                    background: 'var(--surface)',
                    fontSize: '15px',
                    fontWeight: 800,
                    cursor: 'pointer',
                    color: 'var(--indigo)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  +10
                </button>
              </div>

              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                Kelime / Standart Sayfa
              </div>
            </div>

            {/* Metin Doğrulama Önizlemesi */}
            {sampleText && (
              <div
                style={{
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-md)',
                  padding: '8px 10px'
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 700,
                      color: 'var(--text-muted)'
                    }}
                  >
                    📖 OKUNAN İLK KELİMELER:
                  </span>
                  {fullText && (
                    <button
                      type="button"
                      onClick={() => setShowFullText(!showFullText)}
                      style={{
                        background: 'none',
                        border: 'none',
                        fontSize: '10px',
                        color: 'var(--blue)',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      {showFullText ? 'Gizle' : 'Tümünü Gör'}
                    </button>
                  )}
                </div>

                <div
                  style={{
                    fontSize: '11px',
                    fontStyle: 'italic',
                    color: 'var(--text-main)',
                    marginTop: '3px',
                    lineHeight: '1.4'
                  }}
                >
                  "{sampleText}..."
                </div>

                {showFullText && fullText && (
                  <div
                    style={{
                      marginTop: '6px',
                      paddingTop: '6px',
                      borderTop: '1px dashed var(--border)',
                      fontSize: '10px',
                      color: 'var(--text-muted)',
                      maxHeight: '90px',
                      overflowY: 'auto',
                      whiteSpace: 'pre-wrap'
                    }}
                  >
                    {fullText}
                  </div>
                )}
              </div>
            )}

            {/* Butonlar: Taşmayan ve Ezilmeyen Grid Düzeni */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1.6fr',
                gap: '10px',
                marginTop: '4px',
                width: '100%',
                boxSizing: 'border-box'
              }}
            >
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setPreviewUrl(null);
                  setSampleText('');
                  setFullText('');
                  setShowFullText(false);
                  if (fileInputRef.current) {
                    fileInputRef.current.value = '';
                  }
                  setStep('upload');
                }}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '12px 8px',
                  fontSize: '13px',
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border)',
                  background: 'var(--surface-subtle)',
                  color: 'var(--text-main)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '4px'
                }}
              >
                <span>🔄</span>
                <span>Yeniden Çek</span>
              </button>

              <button
                type="button"
                onClick={handleApplyCalibration}
                disabled={isSubmitting}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '12px 10px',
                  fontSize: '13px',
                  fontWeight: 800,
                  whiteSpace: 'nowrap',
                  borderRadius: 'var(--radius-md)',
                  border: 'none',
                  background: 'linear-gradient(135deg, #4F46E5, #6366F1)',
                  color: '#FFFFFF',
                  cursor: isSubmitting ? 'not-allowed' : 'pointer',
                  boxShadow: '0 3px 12px rgba(79, 70, 229, 0.4)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}
              >
                <span>✅</span>
                <span>{isSubmitting ? 'Kaydediliyor...' : `Onayla (${calibratedCount} wpp)`}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

// Canlı Video Karesini Bellek Dostu Yakalama (Max 1200px, 0.75 kalite)
function captureVideoFrame(video: HTMLVideoElement): string {
  const canvas = document.createElement('canvas');
  let width = video.videoWidth;
  let height = video.videoHeight;
  const MAX = 1200;

  if (width > height && width > MAX) {
    height = Math.round((height * MAX) / width);
    width = MAX;
  } else if (height > MAX) {
    width = Math.round((width * MAX) / height);
    height = MAX;
  }

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.width = 0;
    canvas.height = 0;
    throw new Error('Görüntü işleme bağlamı (Canvas 2D) oluşturulamadı.');
  }

  ctx.drawImage(video, 0, 0, width, height);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.75);

  // Canvas RAM tamponunu anında serbest bırak
  canvas.width = 0;
  canvas.height = 0;

  return dataUrl;
}

// Dosyadan Görsel Sıkıştırma Yardımcısı (FileReader KULLANMADAN, URL.createObjectURL + Max 1200px, 0.75 kalite)
function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      try {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        const MAX = 1200;

        if (width > height && width > MAX) {
          height = Math.round((height * MAX) / width);
          width = MAX;
        } else if (height > MAX) {
          width = Math.round((width * MAX) / height);
          height = MAX;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          canvas.width = 0;
          canvas.height = 0;
          reject(new Error('Görsel sıkıştırma bağlamı oluşturulamadı.'));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.75);

        // Canvas ve Image bellek referanslarını anında temizle
        canvas.width = 0;
        canvas.height = 0;
        img.src = '';

        resolve(dataUrl);
      } catch (err) {
        reject(err);
      }
    };

    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };

    img.src = objectUrl;
  });
}
