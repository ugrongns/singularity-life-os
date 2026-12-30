'use client';
import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, BarcodeFormat, DecodeHintType } from '@zxing/library';
import { useModalAccessibility } from '@/components/ui/ModalShell';

interface LiveBarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (isbn: string) => void;
  onSearchByTitle?: (query: string) => void;
  onFetchStoreLink?: (url: string) => void;
  onCaptureCoverAI?: () => void;
}

export default function LiveBarcodeScannerModal({
  isOpen,
  onClose,
  onDetected,
  onSearchByTitle,
  onFetchStoreLink,
  onCaptureCoverAI
}: LiveBarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const readerRef = useRef<BrowserMultiFormatReader | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const animFrameRef = useRef<number | null>(null);
  const isCancelledRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [manualIsbn, setManualIsbn] = useState('');
  const [titleQuery, setTitleQuery] = useState('');
  const [storeLinkUrl, setStoreLinkUrl] = useState('');
  const [activeFallbackPanel, setActiveFallbackPanel] = useState<'none' | 'manual' | 'title' | 'link'>('none');
  const [nonIsbnCandidate, setNonIsbnCandidate] = useState<string | null>(null);

  const isBookIsbnCode = (raw: string): boolean => {
    const clean = (raw || '').replace(/[^0-9X]/gi, '').trim();
    if (clean.length === 10) return true;
    if (clean.length === 13 && (clean.startsWith('978') || clean.startsWith('979'))) return true;
    return false;
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Titreşim veya Sesli Bip Bildirimi
  const playBeep = () => {
    try {
      if (typeof window !== 'undefined' && 'navigator' in window && navigator.vibrate) {
        navigator.vibrate(120);
      }
      const win = window as Window & { webkitAudioContext?: typeof AudioContext };
      const AudioCtx = window.AudioContext || win.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        ctx.close().catch(() => {});
      };
      osc.start();
      osc.stop(ctx.currentTime + 0.14);
      setTimeout(() => {
        if (ctx.state !== 'closed') {
          ctx.close().catch(() => {});
        }
      }, 250);
    } catch {
      // Audio context fallthrough
    }
  };

  const stopCamera = () => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (readerRef.current) {
      try {
        readerRef.current.reset();
      } catch {}
      readerRef.current = null;
    }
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
    setIsScanning(false);
  };

  const handleDetectedCode = (code: string) => {
    playBeep();
    stopCamera();
    onDetected(code.trim());
  };

  // Fotoğraftan / Kapaktan Barkod Okuma (İkincil yedek)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessingImage(true);
    setErrorMsg(null);

    const objUrl = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.onload = async () => {
        URL.revokeObjectURL(objUrl);
        try {
          // 1. Native BarcodeDetector (Chrome/Android)
          const winDetector = (window as Window & {
            BarcodeDetector?: new (opts: { formats: string[] }) => {
              detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
            };
          }).BarcodeDetector;
          if (winDetector) {
            try {
              const detector = new winDetector({
                formats: ['ean_13', 'ean_8', 'code_128', 'upc_a']
              });
              const barcodes = await detector.detect(img);
              if (barcodes && barcodes.length > 0) {
                const preferred = barcodes.find((b) => b?.rawValue && isBookIsbnCode(b.rawValue)) || barcodes[0];
                if (preferred?.rawValue) {
                  handleDetectedCode(preferred.rawValue);
                  setIsProcessingImage(false);
                  return;
                }
              }
            } catch {}
          }

          // 2. ZXing MultiFormat Reader
          const hints = new Map();
          hints.set(DecodeHintType.POSSIBLE_FORMATS, [
            BarcodeFormat.EAN_13,
            BarcodeFormat.EAN_8,
            BarcodeFormat.CODE_128,
            BarcodeFormat.UPC_A
          ]);
          const zxingReader = new BrowserMultiFormatReader(hints);
          const result = await zxingReader.decodeFromImageElement(img);
          if (result && result.getText()) {
            handleDetectedCode(result.getText());
            setIsProcessingImage(false);
            return;
          }
        } catch (scanErr) {
          console.warn('Barkod algılanamadı:', scanErr);
          setErrorMsg('Görselde barkod okunamadı. Lütfen barkodu kameraya daha net tutun veya ISBN numarasını elle girin.');
        } finally {
          setIsProcessingImage(false);
          if (fileInputRef.current) {
            fileInputRef.current.value = '';
          }
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        setIsProcessingImage(false);
        setErrorMsg('Görsel işlenirken bir sorun oluştu.');
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      };
      img.src = objUrl;
    } catch {
      URL.revokeObjectURL(objUrl);
      setIsProcessingImage(false);
      setErrorMsg('Görsel işlenirken bir sorun oluştu.');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const startScanner = async () => {
    setErrorMsg(null);
    setIsScanning(true);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Tarayıcı güvenlik kuralları gereği canlı kamera yayını HTTPS veya localhost gerektirir. Telefondan bağlanırken lütfen https:// adresini kullanın veya kameraya izin verin.');
      setIsScanning(false);
      return;
    }

    const hints = new Map();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.CODE_128,
      BarcodeFormat.UPC_A
    ]);

    const reader = new BrowserMultiFormatReader(hints);
    readerRef.current = reader;

    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });

      if (!mountedRef.current || isCancelledRef.current) {
        mediaStream.getTracks().forEach((track) => track.stop());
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

        // 1. Native BarcodeDetector (Chrome/Android anlık lazer tarama)
        if ('BarcodeDetector' in window) {
          const LiveDetector = (window as Window & {
            BarcodeDetector?: new (opts: { formats: string[] }) => {
              detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
            };
          }).BarcodeDetector;
          if (LiveDetector) {
            try {
              const detector = new LiveDetector({
                formats: ['ean_13', 'ean_8', 'code_128', 'upc_a']
              });
              const scanFrame = async () => {
                if (!mountedRef.current || isCancelledRef.current || !videoRef.current) return;
                try {
                  const barcodes = await detector.detect(videoRef.current);
                  if (barcodes && barcodes.length > 0) {
                    const bookBarcode = barcodes.find((b) => b?.rawValue && isBookIsbnCode(b.rawValue));
                    if (bookBarcode?.rawValue) {
                      setNonIsbnCandidate(null);
                      handleDetectedCode(bookBarcode.rawValue);
                      return;
                    }
                    const fallbackVal = barcodes[0]?.rawValue;
                    if (fallbackVal && fallbackVal.length >= 9) {
                      setNonIsbnCandidate(fallbackVal.trim());
                    }
                  }
                } catch {}
                if (mountedRef.current && !isCancelledRef.current) {
                  animFrameRef.current = requestAnimationFrame(scanFrame);
                }
              };
              animFrameRef.current = requestAnimationFrame(scanFrame);
              return;
            } catch {
              // Fallback to ZXing
            }
          }
        }

        // 2. ZXing Browser Stream Loop
        reader.decodeFromStream(mediaStream, videoRef.current, (result) => {
          if (result) {
            const text = result.getText();
            if (text && text.length >= 9) {
              if (isBookIsbnCode(text)) {
                setNonIsbnCandidate(null);
                handleDetectedCode(text);
              } else {
                setNonIsbnCandidate(text.trim());
              }
            }
          }
        });
      } else {
        stopCamera();
      }
    } catch (err: unknown) {
      console.error('Camera Access Error:', err);
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setErrorMsg('Kamera izni reddedildi. Canlı tarama yapabilmek için lütfen tarayıcınızın adres çubuğundaki kilit/ayar simgesinden kamera iznini onaylayın.');
      } else {
        setErrorMsg('Kameraya erişilemedi. Lütfen kamera izinlerinizi kontrol edin veya HTTPS bağlantısı kullandığınızdan emin olun.');
      }
      setIsScanning(false);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      isCancelledRef.current = true;
      stopCamera();
      setErrorMsg(null);
      setActiveFallbackPanel('none');
      setTitleQuery('');
      setStoreLinkUrl('');
      setManualIsbn('');
      return;
    }

    isCancelledRef.current = false;
    startScanner();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        isCancelledRef.current = true;
        stopCamera();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      isCancelledRef.current = true;
      window.removeEventListener('keydown', handleKeyDown);
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Kamera tarayıcısı yalnızca modal açılışında başlatılır
  }, [isOpen, onClose]);

  const dialogRef = useRef<HTMLDivElement>(null);

  useModalAccessibility(dialogRef, {
    isOpen,
    onClose: () => {
      stopCamera();
      onClose();
    },
  });

  if (!isOpen) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Canlı Barkod Tarayıcı"
      tabIndex={-1}
      style={{
      position: 'fixed', inset: 0, zIndex: 2000, outline: 'none',
      background: 'rgba(0, 0, 0, 0.95)', backdropFilter: 'blur(10px)', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'space-between', padding: '16px'
    }}>
      {/* Gizli Fotoğraf Girişi (Barkod bulunamadığında veya kapak için) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleFileUpload}
      />

      {/* Üst Başlık ve Kapatma */}
      <div style={{
        width: '100%', maxWidth: '480px', display: 'flex',
        alignItems: 'center', justifyContent: 'space-between', zIndex: 10,
        paddingTop: '8px'
      }}>
        <div style={{ color: '#FFFFFF', fontSize: '17px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '22px' }}>📷</span> Canlı Barkod & ISBN Tarayıcı
        </div>
        <button
          onClick={() => {
            isCancelledRef.current = true;
            stopCamera();
            onClose();
          }}
          style={{
            background: 'rgba(255, 255, 255, 0.15)', border: 'none', color: '#FFFFFF',
            width: '38px', height: '38px', borderRadius: '50%', cursor: 'pointer',
            fontSize: '18px', display: 'flex', alignItems: 'center', justifyContent: 'center'
          }}
        >
          ✕
        </button>
      </div>

      {/* Ana Kamera Görünümü & Lazer Çerçevesi */}
      <div style={{
        position: 'relative', width: '100%', maxWidth: '480px', height: 'clamp(280px, 50vh, 440px)',
        borderRadius: '24px', overflow: 'hidden', border: '2px solid rgba(16, 185, 129, 0.4)',
        background: '#090D16', display: 'flex', alignItems: 'center', justifyContent: 'center',
        boxShadow: '0 20px 50px rgba(0, 0, 0, 0.8)'
      }}>
        <video
          ref={videoRef}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          muted
          playsInline
        />

        {/* Canlı Lazer Tarama Kutusu */}
        {isScanning && !errorMsg && (
          <div style={{
            position: 'absolute', width: '280px', height: '160px',
            border: '2px dashed #10B981', borderRadius: '16px',
            boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.65)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            pointerEvents: 'none'
          }}>
            {/* Lazer Işığı */}
            <div style={{
              width: '100%', height: '3px', background: '#10B981',
              boxShadow: '0 0 12px #10B981, 0 0 4px #FFFFFF',
              animation: 'laserScan 2s infinite ease-in-out'
            }} />
          </div>
        )}

        {/* Görsel İşlenirken Loading Durumu */}
        {isProcessingImage && (
          <div style={{
            position: 'absolute', inset: 0, background: 'rgba(9, 13, 22, 0.85)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            gap: '12px', zIndex: 5
          }}>
            <div style={{ fontSize: '36px' }} className="loading-pulse">🔍</div>
            <div style={{ fontSize: '15px', fontWeight: 600, color: '#FFFFFF' }}>Barkod Taranıyor...</div>
          </div>
        )}

        {/* Kamera İzni / Başlatma Hatası Durumunda Yardımcı Panel */}
        {errorMsg && (
          <div style={{
            position: 'absolute', inset: '16px', background: 'rgba(15, 23, 42, 0.95)',
            borderRadius: '18px', padding: '20px', color: '#FFFFFF', textAlign: 'center',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            gap: '12px', border: '1px solid rgba(239, 68, 68, 0.3)', zIndex: 10
          }}>
            <span style={{ fontSize: '32px' }}>📷</span>
            <div style={{ fontSize: '14px', fontWeight: 600, color: '#FCA5A5', lineHeight: 1.4 }}>
              {errorMsg}
            </div>
            <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
              <button
                type="button"
                onClick={startScanner}
                style={{
                  background: '#10B981', color: '#FFFFFF', border: 'none',
                  padding: '8px 16px', borderRadius: '8px', fontWeight: 600, fontSize: '13px',
                  cursor: 'pointer'
                }}
              >
                🔄 Tekrar Dene
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                style={{
                  background: 'rgba(255, 255, 255, 0.15)', color: '#FFFFFF', border: 'none',
                  padding: '8px 14px', borderRadius: '8px', fontWeight: 600, fontSize: '13px',
                  cursor: 'pointer'
                }}
              >
                🖼️ Fotoğraf Seç
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Alt Bilgi & İkincil Butonlar */}
      <div style={{
        width: '100%', maxWidth: '460px', display: 'flex', flexDirection: 'column',
        alignItems: 'center', gap: '10px', zIndex: 10, paddingBottom: '12px'
      }}>
        {nonIsbnCandidate && isScanning && !errorMsg && (
          <div style={{
            width: '100%',
            background: 'rgba(245, 158, 11, 0.16)',
            border: '1px solid rgba(245, 158, 11, 0.45)',
            borderRadius: '12px',
            padding: '8px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            flexWrap: 'wrap'
          }}>
            <span style={{ color: '#FDE68A', fontSize: '12px', lineHeight: 1.35, flex: 1 }}>
              ⚠️ Dizi/Süreli yayın barkodu (<strong>{nonIsbnCandidate}</strong>) algılandı. Lütfen <strong>978 / 979</strong> ile başlayan ISBN barkoduna odaklayın.
            </span>
            <button
              type="button"
              onClick={() => handleDetectedCode(nonIsbnCandidate)}
              style={{
                background: '#F59E0B',
                color: '#0F172A',
                border: 'none',
                borderRadius: '8px',
                padding: '5px 10px',
                fontSize: '11px',
                fontWeight: 800,
                cursor: 'pointer',
                whiteSpace: 'nowrap'
              }}
            >
              Yine de Kullan
            </button>
          </div>
        )}

        {isScanning && !errorMsg ? (
          <p style={{ margin: 0, color: '#10B981', fontSize: '13px', fontWeight: 600, textAlign: 'center' }}>
            ✨ Kitap arkasındaki barkodu yeşil lazer çizgisine hizalayın
          </p>
        ) : null}

        {/* İkincil Seçenekler & Kesintisiz Geçiş Şeridi */}
        <div style={{ display: 'flex', gap: '8px', width: '100%', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            style={{
              background: 'rgba(255, 255, 255, 0.08)', color: '#CBD5E1',
              border: '1px solid rgba(255, 255, 255, 0.15)', padding: '8px 12px',
              borderRadius: '10px', fontSize: '12px', fontWeight: 600,
              cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px'
            }}
          >
            🖼️ Fotoğraftan Barkod
          </button>

          <button
            type="button"
            onClick={() => setActiveFallbackPanel(prev => prev === 'manual' ? 'none' : 'manual')}
            style={{
              background: activeFallbackPanel === 'manual' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255, 255, 255, 0.08)',
              color: activeFallbackPanel === 'manual' ? '#34D399' : '#CBD5E1',
              border: activeFallbackPanel === 'manual' ? '1px solid rgba(16, 185, 129, 0.45)' : '1px solid rgba(255, 255, 255, 0.15)',
              padding: '8px 12px', borderRadius: '10px', fontSize: '12px', fontWeight: 600,
              cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px'
            }}
          >
            ✍️ Elle ISBN
          </button>

          {onSearchByTitle && (
            <button
              type="button"
              onClick={() => setActiveFallbackPanel(prev => prev === 'title' ? 'none' : 'title')}
              style={{
                background: activeFallbackPanel === 'title' ? 'rgba(99, 102, 241, 0.25)' : 'rgba(255, 255, 255, 0.08)',
                color: activeFallbackPanel === 'title' ? '#A5B4FC' : '#CBD5E1',
                border: activeFallbackPanel === 'title' ? '1px solid rgba(99, 102, 241, 0.5)' : '1px solid rgba(255, 255, 255, 0.15)',
                padding: '8px 12px', borderRadius: '10px', fontSize: '12px', fontWeight: 600,
                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px'
              }}
            >
              🔍 Başlık / Yazar Ara
            </button>
          )}

          {onFetchStoreLink && (
            <button
              type="button"
              onClick={() => setActiveFallbackPanel(prev => prev === 'link' ? 'none' : 'link')}
              style={{
                background: activeFallbackPanel === 'link' ? 'rgba(14, 165, 233, 0.22)' : 'rgba(255, 255, 255, 0.08)',
                color: activeFallbackPanel === 'link' ? '#7DD3FC' : '#CBD5E1',
                border: activeFallbackPanel === 'link' ? '1px solid rgba(14, 165, 233, 0.5)' : '1px solid rgba(255, 255, 255, 0.15)',
                padding: '8px 12px', borderRadius: '10px', fontSize: '12px', fontWeight: 600,
                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px'
              }}
            >
              🔗 Mağaza Linki
            </button>
          )}

          {onCaptureCoverAI && (
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onCaptureCoverAI();
              }}
              style={{
                background: 'rgba(139, 92, 246, 0.18)', color: '#DDD6FE',
                border: '1px solid rgba(139, 92, 246, 0.45)', padding: '8px 12px',
                borderRadius: '10px', fontSize: '12px', fontWeight: 600,
                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px'
              }}
            >
              📸 Kapaktan AI Oku
            </button>
          )}
        </div>

        {/* Elle ISBN Giriş Kutusu */}
        {activeFallbackPanel === 'manual' && (
          <div style={{
            width: '100%', background: '#1E293B', padding: '10px', borderRadius: '14px',
            border: '1px solid rgba(255, 255, 255, 0.1)', display: 'flex', gap: '8px'
          }}>
            <input
              type="text"
              autoComplete="off"
              placeholder="ISBN numarası"
              value={manualIsbn}
              onChange={(e) => setManualIsbn(e.target.value)}
              style={{
                flex: 1, background: '#0F172A', border: '1px solid #334155',
                color: '#FFFFFF', borderRadius: '8px', padding: '8px 12px',
                fontSize: '14px', outline: 'none'
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && manualIsbn.trim()) {
                  handleDetectedCode(manualIsbn);
                }
              }}
            />
            <button
              type="button"
              disabled={!manualIsbn.trim()}
              onClick={() => {
                if (manualIsbn.trim()) handleDetectedCode(manualIsbn);
              }}
              style={{
                background: manualIsbn.trim() ? '#10B981' : '#475569',
                color: '#FFFFFF', border: 'none', borderRadius: '8px',
                padding: '8px 14px', fontWeight: 600, fontSize: '13px',
                cursor: manualIsbn.trim() ? 'pointer' : 'not-allowed'
              }}
            >
              Sorgula
            </button>
          </div>
        )}

        {/* Başlık / Yazar Arama Kutusu (Kesintisiz Geçiş) */}
        {activeFallbackPanel === 'title' && onSearchByTitle && (
          <div style={{
            width: '100%', background: '#1E293B', padding: '10px', borderRadius: '14px',
            border: '1px solid rgba(99, 102, 241, 0.35)', display: 'flex', gap: '8px'
          }}>
            <input
              type="text"
              autoComplete="off"
              placeholder="Kitap adı veya yazar yazın"
              value={titleQuery}
              onChange={(e) => setTitleQuery(e.target.value)}
              style={{
                flex: 1, background: '#0F172A', border: '1px solid #334155',
                color: '#FFFFFF', borderRadius: '8px', padding: '8px 12px',
                fontSize: '14px', outline: 'none'
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && titleQuery.trim().length >= 2) {
                  stopCamera();
                  onSearchByTitle(titleQuery.trim());
                }
              }}
            />
            <button
              type="button"
              disabled={titleQuery.trim().length < 2}
              onClick={() => {
                if (titleQuery.trim().length >= 2) {
                  stopCamera();
                  onSearchByTitle(titleQuery.trim());
                }
              }}
              style={{
                background: titleQuery.trim().length >= 2 ? '#6366F1' : '#475569',
                color: '#FFFFFF', border: 'none', borderRadius: '8px',
                padding: '8px 14px', fontWeight: 600, fontSize: '13px',
                cursor: titleQuery.trim().length >= 2 ? 'pointer' : 'not-allowed'
              }}
            >
              Ara
            </button>
          </div>
        )}

        {/* Mağaza Linki Yapıştırma Kutusu (Kesintisiz Geçiş) */}
        {activeFallbackPanel === 'link' && onFetchStoreLink && (
          <div style={{
            width: '100%', background: '#1E293B', padding: '10px', borderRadius: '14px',
            border: '1px solid rgba(14, 165, 233, 0.35)', display: 'flex', gap: '8px'
          }}>
            <input
              type="url"
              autoComplete="off"
              placeholder="https://..."
              value={storeLinkUrl}
              onChange={(e) => setStoreLinkUrl(e.target.value)}
              style={{
                flex: 1, background: '#0F172A', border: '1px solid #334155',
                color: '#FFFFFF', borderRadius: '8px', padding: '8px 12px',
                fontSize: '14px', outline: 'none'
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && storeLinkUrl.trim()) {
                  stopCamera();
                  onFetchStoreLink(storeLinkUrl.trim());
                }
              }}
            />
            <button
              type="button"
              disabled={!storeLinkUrl.trim()}
              onClick={() => {
                if (storeLinkUrl.trim()) {
                  stopCamera();
                  onFetchStoreLink(storeLinkUrl.trim());
                }
              }}
              style={{
                background: storeLinkUrl.trim() ? '#0EA5E9' : '#475569',
                color: '#FFFFFF', border: 'none', borderRadius: '8px',
                padding: '8px 14px', fontWeight: 600, fontSize: '13px',
                cursor: storeLinkUrl.trim() ? 'pointer' : 'not-allowed'
              }}
            >
              Getir
            </button>
          </div>
        )}
      </div>

      <style jsx>{`
        @keyframes laserScan {
          0% { transform: translateY(-70px); opacity: 0.4; }
          50% { transform: translateY(70px); opacity: 1; }
          100% { transform: translateY(-70px); opacity: 0.4; }
        }
      `}</style>
    </div>
  );
}
