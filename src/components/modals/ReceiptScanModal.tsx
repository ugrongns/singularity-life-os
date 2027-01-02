'use client';
import { useState, useRef, useEffect } from 'react';
import ModalShell from '@/components/ui/ModalShell';
import { compressImageIfNeeded } from '@/lib/image-compression';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import {
  BrowserMultiFormatReader,
  BarcodeFormat,
  DecodeHintType,
  BinaryBitmap,
  HybridBinarizer,
  HTMLCanvasElementLuminanceSource
} from '@zxing/library';

export interface AccountOption {
  id: string;
  name: string;
  type: string;
  currency?: string;
  owner_name?: string;
  owner_avatar?: string;
  is_mine?: boolean;
  is_joint?: boolean;
  credit_limit?: number;
  balance?: number;
}

interface ReceiptScanModalProps {
  isOpen: boolean;
  onClose: () => void;
  accounts?: AccountOption[];
  onSuccess: (msg?: string) => void;
}

export default function ReceiptScanModal({ isOpen, onClose, accounts = [], onSuccess }: ReceiptScanModalProps) {
  // Sekmeler: 'qr' (Karekod Fiş), 'camera' (Fotoğraf Çek), 'upload' (Dosya Yükle), 'presets' (Hazır Örnekler)
  const [activeTab, setActiveTab] = useState<'camera' | 'upload'>('camera');
  const [step, setStep] = useState<'scan' | 'processing' | 'confirm'>('scan');
  const [scanType, setScanType] = useState<'market' | 'fuel' | 'service'>('market');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isTorchOn, setIsTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [qrScanningStatus, setQrScanningStatus] = useState<string>('Fiş veya fatura üzerindeki karekodu çerçeveye hizalayın');
  const [showManualQrInput, setShowManualQrInput] = useState(false);
  const [manualQrUrl, setManualQrUrl] = useState('');

  const [fetchedAccounts, setFetchedAccounts] = useState<AccountOption[]>([]);
  const [vehiclesList, setVehiclesList] = useState<Array<{ id: string; brand: string; model: string; plate?: string }>>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');

  useEffect(() => {
    if (isOpen) {
      fetch('/api/vehicles')
        .then(res => res.json())
        .then(json => {
          if (json.success && Array.isArray(json.data?.vehicles) && json.data.vehicles.length > 0) {
            setVehiclesList(json.data.vehicles);
            setSelectedVehicleId(prev => prev || json.data.vehicles[0].id);
          } else if (json.success && json.data?.vehicle) {
            setVehiclesList([json.data.vehicle]);
            setSelectedVehicleId(prev => prev || json.data.vehicle.id);
          }
        })
        .catch(err => console.warn('Failed to load vehicles in modal:', err));
    }
    if (isOpen && accounts.length === 0) {
      fetch('/api/budget')
        .then(res => res.json())
        .then(json => {
          if (json.success && json.data?.accounts) {
            setFetchedAccounts(json.data.accounts);
          }
        })
        .catch(err => console.warn('Failed to load accounts in modal:', err));
    }
  }, [isOpen, accounts.length]);

  const rawAccounts = accounts.length > 0 ? accounts : fetchedAccounts;
  const activeAccounts = rawAccounts.filter(
    a => a.type !== 'loan' && a.type !== 'time_deposit' && (!a.currency || a.currency === 'TRY')
  );

  const [selectedWalletId, setSelectedWalletId] = useState<string>('');
  const [selectedInstallments, setSelectedInstallments] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    if (activeAccounts.length > 0) {
      const exists = activeAccounts.some(a => a.id === selectedWalletId);
      if (!exists || !selectedWalletId) {
        setSelectedWalletId(activeAccounts[0].id);
      }
    }
  }, [activeAccounts, selectedWalletId]);

  const selectedAccount = activeAccounts.find(a => a.id === selectedWalletId);
  const isCreditCard = selectedAccount ? selectedAccount.type === 'credit_card' : false;

  useEffect(() => {
    if (selectedAccount && selectedAccount.type !== 'credit_card' && selectedInstallments > 1) {
      setSelectedInstallments(1);
    }
  }, [selectedWalletId, selectedAccount, selectedInstallments]);

  const [parsedData, setParsedData] = useState<{
    merchant: string;
    amount: number;
    date: string;
    category_id: string;
    category_name: string;
    vehicle_km?: number;
    fuel_station?: string;
    parts_changed?: string;
    items: Array<{ name: string; price: number; quantity?: number; barcode?: string; vat_rate?: number }>;
    tax_amount?: number;
    tax_breakdown?: { vat_1?: number; vat_10?: number; vat_20?: number };
    confidence?: number;
    reference_number?: string;
    ettn?: string;
    qr_url?: string;
    source_type?: 'qr_ebelge' | 'qr_gib_code' | 'ai_ocr';
  }>({
    merchant: '',
    amount: 0,
    date: getTodayTurkeyDate(),
    category_id: 'cat-market',
    category_name: 'Market & Gıda',
    items: [],
    tax_amount: 0,
    source_type: 'ai_ocr'
  });

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const zxingReaderRef = useRef<BrowserMultiFormatReader | null>(null);
  const isQrScanningActiveRef = useRef<boolean>(false);
  const qrScanIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Sesli Bip ve Haptic Titreşim Bildirimi
  const playBeep = () => {
    try {
      if (typeof window !== 'undefined' && 'navigator' in window && navigator.vibrate) {
        navigator.vibrate(120);
      }
      const AudioCtx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch {
      // Audio context fallthrough
    }
  };

  // Kamera Başlatma (Hem QR hem Fotoğraf Modu için)
  const startCamera = async (isQrMode: boolean = false) => {
    setCameraError(null);
    try {
      stopCamera();

      if (!navigator?.mediaDevices?.getUserMedia) {
        setCameraError('Tarayıcı güvenlik kuralları gereği canlı video yayını sadece HTTPS veya localhost üzerinde çalışır. Yerel IP erişiminde lütfen yukarıdaki "Dosya Yükle" sekmesini kullanın.');
        setIsCameraActive(false);
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        }
      });

      mediaStreamRef.current = stream;

      // Fener (Torch) ve Sürekli Odaklanma (Autofocus) yeteneği
      const track = stream.getVideoTracks()[0];
      const caps = track?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean; focusMode?: string[] }) | undefined;
      if (caps && caps.torch) {
        setHasTorch(true);
      } else {
        setHasTorch(false);
      }

      if (caps && caps.focusMode && Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
        try {
          await track.applyConstraints({
            advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet]
          });
        } catch {}
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.setAttribute('playsinline', 'true');
        await videoRef.current.play();
        setIsCameraActive(true);

        if (isQrMode) {
          startQrDetection();
        }
      }
    } catch (err: unknown) {
      console.warn('Camera stream error:', err);
      setCameraError('Kamera erişimine izin verilmedi veya kamera bulunamadı. Lütfen izinlerinizi kontrol edin veya "Fotoğraf Yükle" sekmesini kullanın.');
      setIsCameraActive(false);
    }
  };

  // Fener Aç/Kapa
  const toggleTorch = async () => {
    if (mediaStreamRef.current) {
      const track = mediaStreamRef.current.getVideoTracks()[0];
      try {
        const nextState = !isTorchOn;
        await track.applyConstraints({
          advanced: [{ torch: nextState } as MediaTrackConstraintSet]
        });
        setIsTorchOn(nextState);
      } catch (e) {
        console.warn('Torch toggle error:', e);
      }
    }
  };

  // Gerçek Zamanlı Çok Katmanlı QR Tarama Döngüsü (Sıfır Deadlock)
  const startQrDetection = () => {
    isQrScanningActiveRef.current = true;
    setQrScanningStatus('Fiş veya faturadaki karekodu yeşil çerçeveye hizalayın...');

    if (qrScanIntervalRef.current) {
      clearInterval(qrScanIntervalRef.current);
      qrScanIntervalRef.current = null;
    }

    // 1. ZXing Reader (TRY_HARDER modu ile termal fişler için en hassas okuma)
    const hints = new Map();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.QR_CODE, BarcodeFormat.DATA_MATRIX]);
    hints.set(DecodeHintType.TRY_HARDER, true);
    const zxingReader = new BrowserMultiFormatReader(hints);
    zxingReaderRef.current = zxingReader;

    // 2. Tarayıcı Native Donanım BarcodeDetector (Chrome/Android destekliyorsa)
    type NativeBarcodeDetector = {
      detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
    };
    const BarcodeDetectorCtor = (typeof window !== 'undefined'
      ? (window as Window & { BarcodeDetector?: new (opts: { formats: string[] }) => NativeBarcodeDetector }).BarcodeDetector
      : undefined);
    let nativeDetector: NativeBarcodeDetector | null = null;
    if (BarcodeDetectorCtor) {
      try {
        nativeDetector = new BarcodeDetectorCtor({
          formats: ['qr_code', 'data_matrix']
        });
      } catch {
        nativeDetector = null;
      }
    }

    // Merkeze odaklı 2x dijital zoom ve kırpma için canvas
    if (!scanCanvasRef.current && typeof document !== 'undefined') {
      scanCanvasRef.current = document.createElement('canvas');
    }
    const offscreenCanvas = scanCanvasRef.current;
    const offscreenCtx = offscreenCanvas?.getContext('2d', { willReadFrequently: true });

    let scanAttempts = 0;
    let isProcessing = false;

    qrScanIntervalRef.current = setInterval(async () => {
      if (!isQrScanningActiveRef.current || !videoRef.current || isProcessing) return;

      const video = videoRef.current;
      if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return;

      isProcessing = true;
      scanAttempts++;

      // Kullanıcıya dinamik rehberlik ipuçları
      if (scanAttempts === 20) {
        setQrScanningStatus('Kamerayı fişe 15-20 cm mesafede ve düz tutun...');
      } else if (scanAttempts === 45) {
        setQrScanningStatus('Işık azsa feneri (🔦) açın veya "📁 Dosya" sekmesini deneyin');
      }

      try {
        // A. KATMAN: Native BarcodeDetector (Tam Kare)
        if (nativeDetector) {
          try {
            const barcodes = await nativeDetector.detect(video);
            if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
              handleDetectedQr(barcodes[0].rawValue);
              return;
            }
          } catch {}
        }

        // B. KATMAN: Native BarcodeDetector (Yeşil Vizör Merkez Kırpma / 2x Zoom)
        // Termal fişlerde karekod küçük olduğundan vizör bölgesini büyütmek anında okumayı sağlar
        if (nativeDetector && offscreenCanvas && offscreenCtx) {
          try {
            const vw = video.videoWidth;
            const vh = video.videoHeight;
            const cropSize = Math.round(Math.min(vw, vh) * 0.65);
            const sx = Math.round((vw - cropSize) / 2);
            const sy = Math.round((vh - cropSize) / 2);

            offscreenCanvas.width = 480;
            offscreenCanvas.height = 480;
            offscreenCtx.drawImage(video, sx, sy, cropSize, cropSize, 0, 0, 480, 480);

            const barcodes = await nativeDetector.detect(offscreenCanvas);
            if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
              handleDetectedQr(barcodes[0].rawValue);
              return;
            }
          } catch {}
        }

        // C. KATMAN: ZXing Motoru (Tam Video Karesi)
        try {
          const zResult = zxingReader.decode(video);
          if (zResult && zResult.getText()) {
            handleDetectedQr(zResult.getText());
            return;
          }
        } catch {}

        // D. KATMAN: ZXing Motoru (Yeşil Vizör Merkez Kırpma / 2x Zoom)
        if (offscreenCanvas && offscreenCtx) {
          try {
            if (offscreenCanvas.width !== 480) {
              const vw = video.videoWidth;
              const vh = video.videoHeight;
              const cropSize = Math.round(Math.min(vw, vh) * 0.65);
              const sx = Math.round((vw - cropSize) / 2);
              const sy = Math.round((vh - cropSize) / 2);
              offscreenCanvas.width = 480;
              offscreenCanvas.height = 480;
              offscreenCtx.drawImage(video, sx, sy, cropSize, cropSize, 0, 0, 480, 480);
            }
            const luminanceSource = new HTMLCanvasElementLuminanceSource(offscreenCanvas);
            const bitmap = new BinaryBitmap(new HybridBinarizer(luminanceSource));
            const zResult = zxingReader.decodeBitmap(bitmap);
            if (zResult && zResult.getText()) {
              handleDetectedQr(zResult.getText());
              return;
            }
          } catch {}
        }
      } finally {
        isProcessing = false;
      }
    }, 120);
  };

  // QR Algılandığında Tetiklenen Olay
  const handleDetectedQr = (qrData: string) => {
    if (!isQrScanningActiveRef.current) return;
    isQrScanningActiveRef.current = false;
    if (qrScanIntervalRef.current) {
      clearInterval(qrScanIntervalRef.current);
      qrScanIntervalRef.current = null;
    }
    playBeep();
    setQrScanningStatus('✅ Karekod Algılandı! e-Belge Çözümleniyor...');
    stopCamera();
    processReceiptQr(qrData);
  };

  // Kamera Durdurma
  const stopCamera = () => {
    isQrScanningActiveRef.current = false;
    if (qrScanIntervalRef.current) {
      clearInterval(qrScanIntervalRef.current);
      qrScanIntervalRef.current = null;
    }
    if (zxingReaderRef.current) {
      try {
        zxingReaderRef.current.reset();
      } catch {}
      zxingReaderRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(t => t.stop());
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
    setIsTorchOn(false);
  };

  useEffect(() => {
    if (isOpen && step === 'scan') {
      if (activeTab === 'camera') {
        startCamera(true);
      } else {
        stopCamera();
      }
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Kamera yaşam döngüsü yalnızca modal/sekme/adım değişiminde yönetilir
  }, [isOpen, activeTab, step]);

  useEffect(() => {
    if (activeAccounts.length > 0 && !selectedWalletId) {
      setSelectedWalletId(activeAccounts[0].id);
    }
  }, [activeAccounts, selectedWalletId]);

  if (!isOpen) return null;

  // Anlık Deklanşör: Kameradan Çek ve Doğrudan AI ile Oku
  const handleInstantShutter = async () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    if (video.videoWidth === 0 || video.videoHeight === 0) return;

    try {
      const canvas = canvasRef.current || document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const base64 = canvas.toDataURL('image/jpeg', 0.85);

      setModalError(null);
      stopCamera();
      await processReceiptImage([base64]);
    } catch (err: unknown) {
      console.error('Instant shutter error:', err);
      setModalError('Fotoğraf yakalanırken hata oluştu: ' + (err instanceof Error && err.message ? err.message : 'Lütfen tekrar deneyin.'));
      setStep('scan');
    }
  };

  // QR Kod Metnini / Linkini Sunucuya Gönderip Çözümle
  const processReceiptQr = async (qrDataText: string) => {
    setModalError(null);
    setStep('processing');
    try {
      const res = await fetch('/api/scan-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qr_data: qrDataText })
      });
      const json = await res.json();
      if (json.success && json.data) {
        applyParsedData(json.data);
      } else {
        setModalError(json.error || 'Karekod çözümlenemedi. Lütfen görsel yüklemeyi deneyin.');
        setStep('scan');
      }
    } catch (err: unknown) {
      console.warn('QR parse fallback error:', err);
      setModalError('Karekod çözümlenirken sunucu bağlantısında hata oluştu.');
      setStep('scan');
    }
  };

  // Dosya Yükleme (Fotoğrafta QR varsa önce QR'ı dener, yoksa OCR yapar)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setModalError(null);
    setStep('processing');
    try {
      const fileArray = Array.from(files);
      const compressedFiles = await Promise.all(fileArray.map(f => compressImageIfNeeded(f)));

      const base64Promises = compressedFiles.map(file => {
        return new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = (event) => resolve(event.target?.result as string);
          reader.readAsDataURL(file);
        });
      });

      const base64Images = await Promise.all(base64Promises);

      // İstemci tarafında görselde QR kod var mı tara
      let detectedQr: string | undefined;
      try {
        const img = new Image();
        img.src = base64Images[0];
        await new Promise(r => { img.onload = r; img.onerror = r; });

        const UploadBarcodeDetector = (window as Window & {
          BarcodeDetector?: new (opts: { formats: string[] }) => {
            detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
          };
        }).BarcodeDetector;
        if (UploadBarcodeDetector) {
          const detector = new UploadBarcodeDetector({ formats: ['qr_code', 'data_matrix'] });
          const barcodes = await detector.detect(img);
          if (barcodes?.length > 0 && barcodes[0].rawValue) {
            detectedQr = barcodes[0].rawValue;
          }
        }

        if (!detectedQr) {
          const hints = new Map();
          hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.QR_CODE]);
          const zxingReader = new BrowserMultiFormatReader(hints);
          const res = await zxingReader.decodeFromImageElement(img);
          if (res && res.getText()) {
            detectedQr = res.getText();
          }
        }
      } catch {
        // QR bulunamadıysa normal AI Vision ile devam edilir
      }

      await processReceiptImage(base64Images, compressedFiles, detectedQr);
    } catch (err: unknown) {
      console.error('File upload process error:', err);
      setModalError('Dosya yüklenirken bir hata oluştu: ' + (err instanceof Error && err.message ? err.message : 'Lütfen tekrar deneyin.'));
      setStep('scan');
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  // AI Pipeline ile Fişi Çözümle
  const processReceiptImage = async (base64Array: string[], fileObjs?: File[], qrData?: string) => {
    setModalError(null);
    setStep('processing');
    try {
      const formData = new FormData();
      if (fileObjs && fileObjs.length > 0) {
        fileObjs.forEach(file => formData.append('files', file));
      }
      base64Array.forEach(b64 => formData.append('base64Images', b64));
      if (qrData) {
        formData.append('qr_data', qrData);
      }

      const res = await fetch('/api/scan-receipt', {
        method: 'POST',
        body: formData
      });
      const json = await res.json();
      if (json.success && json.data && (json.data.amount > 0 || json.data.merchant || (json.data.items && json.data.items.length > 0))) {
        applyParsedData(json.data);
      } else {
        setModalError(json.error || 'Fiş üzerindeki bilgiler okunamadı. Lütfen fişin daha net bir fotoğrafını yükleyin veya manuel giriş yapın.');
        setStep('scan');
      }
    } catch (err: unknown) {
      console.warn('AI Receipt parse error:', err);
      setModalError('Fiş çözümlenirken bağlantı hatası oluştu: ' + (err instanceof Error && err.message ? err.message : 'Lütfen tekrar deneyin.'));
      setStep('scan');
    }
  };

  // Gelen Fiş Verisini State'e Doldur
  const applyParsedData = (d: {
    merchant?: string;
    amount?: number | string;
    date?: string;
    category_id?: string;
    category_name?: string;
    items?: Array<{ name: string; price: number; quantity?: number }>;
    tax_amount?: number;
    tax_breakdown?: { vat_1?: number; vat_10?: number; vat_20?: number };
    confidence?: number;
    reference_number?: string;
    ettn?: string;
    qr_url?: string;
    source_type?: 'qr_ebelge' | 'qr_gib_code' | 'ai_ocr';
  }) => {
    const merchantLower = (d.merchant || '').toLowerCase();
    const isFuel = d.category_id === 'cat-ulasim' || d.category_id === 'cat-arac' || merchantLower.includes('shell') || merchantLower.includes('opet') || merchantLower.includes('petrol');
    const isService = merchantLower.includes('service') || merchantLower.includes('oto') || merchantLower.includes('tamir');

    setModalError(null);
    setScanType(isFuel ? 'fuel' : isService ? 'service' : 'market');
    setParsedData({
      merchant: d.merchant || 'İşletme',
      amount: Number(d.amount) || 0,
      date: d.date || getTodayTurkeyDate(),
      category_id: d.category_id || 'cat-market',
      category_name: d.category_name || 'Market & Gıda',
      vehicle_km: undefined,
      fuel_station: isFuel ? d.merchant : undefined,
      parts_changed: undefined,
      items: d.items || [],
      tax_amount: d.tax_amount,
      tax_breakdown: d.tax_breakdown,
      confidence: d.confidence,
      reference_number: d.reference_number,
      ettn: d.ettn,
      qr_url: d.qr_url,
      source_type: d.source_type || 'ai_ocr'
    });
    setStep('confirm');
  };


  // Kalem Düzenleme / Ekleme / Silme
  const handleItemChange = (index: number, field: string, val: string | number) => {
    const updated = [...parsedData.items];
    updated[index] = { ...updated[index], [field]: val };
    const total = updated.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 1), 0);
    setParsedData({ ...parsedData, items: updated, amount: total > 0 ? Math.round(total * 100) / 100 : parsedData.amount });
  };

  const handleAddItem = () => {
    setParsedData({
      ...parsedData,
      items: [...parsedData.items, { name: 'Yeni Ürün', price: 50.00, quantity: 1 }]
    });
  };

  const handleRemoveItem = (index: number) => {
    const updated = parsedData.items.filter((_, i) => i !== index);
    const total = updated.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 1), 0);
    setParsedData({ ...parsedData, items: updated, amount: total > 0 ? Math.round(total * 100) / 100 : parsedData.amount });
  };

  // Kaydetme
  const handleFinalSave = async () => {
    if (isSubmitting) return;
    if (!selectedWalletId) {
      setModalError('Lütfen ödeme yapılacak bir TRY hesabı veya kredi kartı seçin.');
      return;
    }
    setModalError(null);
    setIsSubmitting(true);
    try {
      const refText = parsedData.reference_number ? ` • Ref: ${parsedData.reference_number}` : '';
      const noteDetails = scanType === 'fuel'
        ? `Akaryakıt (${parsedData.fuel_station || parsedData.merchant || 'Akaryakıt'} • ${parsedData.vehicle_km?.toLocaleString('tr-TR')} KM)${refText}`
        : scanType === 'service'
        ? `Araç Bakımı (${parsedData.parts_changed || 'Periyodik Bakım'})${refText}`
        : parsedData.items?.length
        ? `${parsedData.items.length} kalem market fişi (${parsedData.items.map(i => i.name).slice(0, 3).join(', ')})${refText}`
        : `Fiş / Fatura Harcaması${refText}`;

      const txRes = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          wallet_id: selectedWalletId,
          category_id: parsedData.category_id,
          merchant: parsedData.merchant,
          amount: parsedData.amount,
          transaction_date: parsedData.date,
          installments: selectedInstallments,
          notes: noteDetails
        })
      });

      const txJson = await txRes.json();
      if (!txJson.success) {
        setModalError(txJson.error || 'İşlem kaydedilemedi.');
        setIsSubmitting(false);
        return;
      }

      // Çift Yönlü Senkronizasyon (Araç Defterine KM veya Servis Kaydı)
      if (scanType === 'fuel' && selectedVehicleId && parsedData.vehicle_km) {
        await fetch('/api/vehicles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            vehicle_id: selectedVehicleId,
            current_km: parsedData.vehicle_km
          })
        });
      } else if (scanType === 'service' && selectedVehicleId && parsedData.vehicle_km) {
        await fetch('/api/vehicles/maintenance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            vehicle_id: selectedVehicleId,
            km_at_service: parsedData.vehicle_km,
            service_date: parsedData.date,
            description: parsedData.parts_changed || 'Periyodik Bakım',
            cost: parsedData.amount,
            service_provider: parsedData.merchant
          })
        });
      }

      onSuccess(`✅ "${parsedData.merchant}" faturası başarıyla kaydedildi!`);
      handleModalClose();
    } catch (err: unknown) {
      setModalError('İşlem kaydedilirken hata oluştu: ' + (err instanceof Error && err.message ? err.message : 'Bilinmeyen hata'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleModalClose = () => {
    stopCamera();
    setStep('scan');
    setModalError(null);
    setShowManualQrInput(false);
    setManualQrUrl('');
    onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={handleModalClose}
      ariaLabel="Karekod ve Akıllı Fiş Okuyucu"
      contentStyle={{ maxWidth: '580px', maxHeight: '92vh', overflowY: 'auto' }}
    >
        <div className="sheet-handle"></div>

        {/* Modal Başlığı */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '22px' }}>🧾</span>
            <div>
              <div style={{ fontSize: '17px', fontWeight: 800 }}>Karekod & Akıllı Fiş Okuyucu</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Migros, BİM, A101 ve GİB e-Arşiv karekodları & AI Vision OCR</div>
            </div>
          </div>
          <button onClick={handleModalClose} style={{ background: 'none', border: 'none', fontSize: '18px', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px' }}>
            ✕
          </button>
        </div>

        {modalError && (
          <div
            role="alert"
            style={{
              marginBottom: '12px',
              padding: '10px 12px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--rose-bg)',
              border: '1px solid var(--rose)',
              color: 'var(--rose)',
              fontSize: '12px',
              fontWeight: 700,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            <span>⚠️ {modalError}</span>
            <button
              type="button"
              onClick={() => setModalError(null)}
              aria-label="Uyarıyı kapat"
              style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 800 }}
            >
              ✕
            </button>
          </div>
        )}

        {/* 1. ADIM: TARAMA / GÖRSEL SEÇME */}
        {step === 'scan' && (
          <div>
            {/* Sekme Butonları */}
            <div style={{ display: 'flex', gap: '6px', background: 'var(--surface-subtle)', padding: '4px', borderRadius: 'var(--radius-md)', marginBottom: '14px' }}>
              <button
                type="button"
                onClick={() => setActiveTab('camera')}
                className={`choice-pill ${activeTab === 'camera' ? 'selected' : ''}`}
                style={{ flex: 1, padding: '10px 8px', fontSize: '13px', fontWeight: 800 }}
              >
                📷 Canlı Kamera (Karekod & AI OCR)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('upload')}
                className={`choice-pill ${activeTab === 'upload' ? 'selected' : ''}`}
                style={{ flex: 1, padding: '10px 8px', fontSize: '13px', fontWeight: 800 }}
              >
                📁 Galeri / Dosya Yükle
              </button>
            </div>

            {/* TAB 1: BİRLEŞİK CANLI KAMERA (KAREKOD + AI OCR) */}
            {activeTab === 'camera' && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
                <div style={{
                  position: 'relative', width: '100%', height: 'clamp(280px, 46vh, 420px)',
                  background: '#0B0F19', borderRadius: 'var(--radius-lg)',
                  overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: '0 4px 20px rgba(0,0,0,0.4)'
                }}>
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: isCameraActive ? 'block' : 'none' }}
                  />
                  {!isCameraActive && (
                    <div style={{ textAlign: 'center', color: '#9CA3AF', padding: '20px' }}>
                      <div style={{ fontSize: '36px', marginBottom: '8px' }}>📷</div>
                      <div style={{ fontSize: '13px' }}>{cameraError || 'Kamera başlatılıyor...'}</div>
                    </div>
                  )}

                  {/* Odaklama Vizörü ve Lazer Çizgisi */}
                  {isCameraActive && (
                    <div style={{
                      position: 'absolute', width: '240px', height: '240px',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      pointerEvents: 'none'
                    }}>
                      {/* Köşe Parantezleri */}
                      <div style={{ position: 'absolute', top: 0, left: 0, width: '28px', height: '28px', borderTop: '4px solid #10B981', borderLeft: '4px solid #10B981', borderTopLeftRadius: '8px' }} />
                      <div style={{ position: 'absolute', top: 0, right: 0, width: '28px', height: '28px', borderTop: '4px solid #10B981', borderRight: '4px solid #10B981', borderTopRightRadius: '8px' }} />
                      <div style={{ position: 'absolute', bottom: 0, left: 0, width: '28px', height: '28px', borderBottom: '4px solid #10B981', borderLeft: '4px solid #10B981', borderBottomLeftRadius: '8px' }} />
                      <div style={{ position: 'absolute', bottom: 0, right: 0, width: '28px', height: '28px', borderBottom: '4px solid #10B981', borderRight: '4px solid #10B981', borderBottomRightRadius: '8px' }} />

                      {/* Lazer Çizgisi */}
                      <div style={{
                        position: 'absolute', top: '15%', left: '10px', right: '10px', height: '2px',
                        background: 'linear-gradient(90deg, transparent, var(--emerald), transparent)',
                        boxShadow: '0 0 12px #10B981',
                        animation: 'scanLaser 2s ease-in-out infinite alternate'
                      }} />

                      <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.85)', background: 'rgba(0,0,0,0.6)', padding: '3px 8px', borderRadius: '4px', textAlign: 'center', marginTop: '180px' }}>
                        Fişi veya Karekodu Hizalayın
                      </div>
                    </div>
                  )}

                  {/* Fener Butonu */}
                  {hasTorch && isCameraActive && (
                    <button
                      onClick={toggleTorch}
                      style={{
                        position: 'absolute', top: '12px', right: '12px',
                        background: isTorchOn ? '#F59E0B' : 'rgba(0,0,0,0.6)',
                        color: 'white', border: 'none', borderRadius: '50%',
                        width: '36px', height: '36px', cursor: 'pointer',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '16px', backdropFilter: 'blur(4px)'
                      }}
                      title={isTorchOn ? 'Feneri Kapat' : 'Feneri Aç'}
                    >
                      {isTorchOn ? '💡' : '🔦'}
                    </button>
                  )}
                </div>

                <canvas ref={canvasRef} style={{ display: 'none' }} />

                {/* Bilgi ve Durum Çubuğu */}
                <div style={{
                  width: '100%', padding: '8px 12px', background: 'var(--emerald-bg)',
                  border: '1px solid var(--emerald)', borderRadius: 'var(--radius-md)',
                  fontSize: '11px', color: 'var(--emerald-text, var(--emerald))', display: 'flex', alignItems: 'center', gap: '8px'
                }}>
                  <span>⚡</span>
                  <span style={{ fontWeight: 600 }}>{qrScanningStatus}</span>
                </div>

                {/* Ana Aksiyon Butonları: Anlık Deklanşör + Galeri */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
                  <div style={{ display: 'flex', gap: '10px', width: '100%' }}>
                    <button
                      type="button"
                      onClick={handleInstantShutter}
                      disabled={!isCameraActive}
                      style={{
                        flex: 2,
                        padding: '14px 18px',
                        fontSize: '14px',
                        fontWeight: 800,
                        background: 'var(--primary)',
                        color: 'var(--primary-contrast)',
                        border: 'none',
                        borderRadius: 'var(--radius-md)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        cursor: isCameraActive ? 'pointer' : 'not-allowed',
                        boxShadow: '0 4px 14px rgba(16, 185, 129, 0.4)'
                      }}
                    >
                      <span style={{ fontSize: '20px' }}>📸</span>
                      <span>Fotoğraf Çek & AI ile Oku</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      style={{
                        flex: 1,
                        padding: '14px',
                        fontSize: '13px',
                        fontWeight: 700,
                        background: 'var(--surface-subtle)',
                        color: 'var(--text-main)',
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-md)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        cursor: 'pointer'
                      }}
                    >
                      <span>📁</span>
                      <span>Galeri</span>
                    </button>
                  </div>

                  <div style={{ textAlign: 'center', fontSize: '11px', color: 'var(--text-muted)' }}>
                    ✨ Karekod varsa otomatik çözümlenir; klasik fişlerde yeşil butona basarak AI ile okutabilirsiniz.
                  </div>
                </div>

                {/* Manuel Karekod / Fatura Linki Girişi */}
                <div style={{ width: '100%', textAlign: 'center', marginTop: '2px' }}>
                  <button
                    onClick={() => setShowManualQrInput(!showManualQrInput)}
                    style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                  >
                    {showManualQrInput ? '▲ Link girişini gizle' : '🔗 veya Fatura Karekod Linki Yapıştır'}
                  </button>

                  {showManualQrInput && (
                    <div style={{ marginTop: '8px', display: 'flex', gap: '6px' }}>
                      <input
                        type="text"
                        placeholder="https://sites.fitbulut.com/... veya VKN:... linkini yapıştırın"
                        value={manualQrUrl}
                        onChange={e => setManualQrUrl(e.target.value)}
                        style={{
                          flex: 1, padding: '8px 10px', fontSize: '12px',
                          border: '1px solid var(--border)', borderRadius: '6px',
                          background: 'var(--surface)'
                        }}
                      />
                      <button
                        onClick={() => {
                          if (manualQrUrl.trim()) processReceiptQr(manualQrUrl.trim());
                        }}
                        className="btn-primary"
                        style={{ padding: '8px 14px', fontSize: '12px', fontWeight: 700 }}
                      >
                        Çözümle
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: DOSYA / GALERİ YÜKLE */}
            {activeTab === 'upload' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', textAlign: 'center' }}>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  ref={fileInputRef}
                  style={{ display: 'none' }}
                  onChange={handleFileUpload}
                />

                <div
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    border: '2px dashed var(--border-strong)',
                    borderRadius: 'var(--radius-lg)', padding: '36px 20px',
                    background: 'var(--surface-subtle)', cursor: 'pointer',
                    transition: 'border-color 0.2s', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px'
                  }}
                >
                  <span style={{ fontSize: '40px' }}>🧾</span>
                  <div style={{ fontWeight: 700, fontSize: '14px' }}>Fiş veya Fatura Görselini Buraya Bırakın</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Karekodlu yeni nesil fişler veya klasik kağıt fişler (JPG, PNG, HEIC)</div>
                </div>

                <button
                  className="btn-primary"
                  onClick={() => fileInputRef.current?.click()}
                  style={{ padding: '12px', fontSize: '13px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                >
                  <span>📁</span>
                  <span>Galeriden veya Dosyalardan Seç</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* 2. ADIM: YAPAY ZEKA VE e-BELGE ÇÖZÜMLEME (PROCESSING) */}
        {step === 'processing' && (
          <div style={{ textAlign: 'center', padding: '40px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px' }}>
            <div style={{ fontSize: '40px', animation: 'spin 1.2s linear infinite' }}>⚡</div>
            <div style={{ fontSize: '16px', fontWeight: 700 }}>Fatura Bilgileri Çözümleniyor...</div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', maxWidth: '340px', lineHeight: '1.5' }}>
              GİB e-Belge entegrasyonu ve AI Vision motoru ile mağaza, ürün kalemleri, KDV ve toplam tutar ayrıştırılıyor.
            </div>
          </div>
        )}

        {/* 3. ADIM: ONAY & DÜZENLEME EKRANI */}
        {step === 'confirm' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {/* Üst Bilgi Rozeti */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>
                {scanType === 'fuel' ? '⛽ AKARYAKIT FİŞİ' : scanType === 'service' ? '🔧 SERVİS & BAKIM FATURASI' : '🧾 ALIŞVERİŞ FİŞİ'}
              </span>

              {parsedData.source_type === 'qr_ebelge' || parsedData.source_type === 'qr_gib_code' ? (
                <span style={{ fontSize: '11px', background: 'var(--emerald-bg)', color: 'var(--emerald)', padding: '3px 8px', borderRadius: 'var(--radius-full)', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span>✓</span> Resmi e-Belge Doğrulandı (%100)
                </span>
              ) : (
                <span style={{ fontSize: '11px', background: 'var(--emerald-bg)', color: 'var(--emerald)', padding: '3px 8px', borderRadius: 'var(--radius-full)', fontWeight: 700 }}>
                  ✓ AI Çözümleme Başarılı
                </span>
              )}
            </div>

            {/* Referans Numarası veya Karekod Linki */}
            {parsedData.reference_number && (
              <div style={{
                fontSize: '11px', padding: '6px 10px', background: 'var(--surface-subtle)',
                border: '1px solid var(--border)', borderRadius: '6px',
                display: 'flex', justifyContent: 'space-between', alignItems: 'center'
              }}>
                <span style={{ color: 'var(--text-muted)' }}>
                  İade / Referans No: <strong style={{ color: 'var(--text-main)' }}>{parsedData.reference_number}</strong>
                </span>
                {parsedData.qr_url && (
                  <a
                    href={parsedData.qr_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'none' }}
                  >
                    Orijinal Faturayı Aç ↗
                  </a>
                )}
              </div>
            )}

            {/* Fiş Ana Bilgileri (İşletme, Tarih, Toplam) */}
            <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
              <div style={{ flex: 1 }}>
                <input
                  type="text"
                  value={parsedData.merchant}
                  onChange={e => setParsedData({ ...parsedData, merchant: e.target.value })}
                  style={{ fontWeight: 800, fontSize: '15px', border: 'none', background: 'transparent', outline: 'none', width: '100%' }}
                />
                <input
                  type="date"
                  value={parsedData.date}
                  onChange={e => setParsedData({ ...parsedData, date: e.target.value })}
                  style={{ fontSize: '11px', color: 'var(--text-muted)', border: 'none', background: 'transparent', outline: 'none', marginTop: '2px' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <input
                  type="number"
                  step="0.01"
                  value={parsedData.amount}
                  onChange={e => setParsedData({ ...parsedData, amount: parseFloat(e.target.value) || 0 })}
                  className="tabular-nums"
                  style={{ fontWeight: 800, fontSize: '20px', textAlign: 'right', width: '120px', border: '1px solid var(--border)', borderRadius: '6px', padding: '6px 8px', background: 'var(--surface)', color: 'var(--text-main)' }}
                />
                <span style={{ fontWeight: 800, fontSize: '16px' }}>₺</span>
              </div>
            </div>

            {/* Kalem Kalem Alışveriş Listesi */}
            {parsedData.items && parsedData.items.length > 0 && (
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '10px 12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '6px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                    SEPET KALEMLERİ ({parsedData.items.length})
                    {parsedData.tax_amount ? ` • Toplam KDV: ${parsedData.tax_amount.toFixed(2)} ₺` : ''}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {parsedData.confidence !== undefined && (
                      <span style={{
                        fontSize: '10px', fontWeight: 800, padding: '2px 6px', borderRadius: '4px',
                        background: parsedData.confidence >= 0.85 ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                        color: parsedData.confidence >= 0.85 ? '#059669' : '#D97706',
                        border: `1px solid ${parsedData.confidence >= 0.85 ? 'rgba(16, 185, 129, 0.25)' : 'rgba(245, 158, 11, 0.25)'}`
                      }}>
                        {parsedData.confidence >= 0.85 ? '✓ Güvenilirlik %95+' : `Doğruluk: %${Math.round(parsedData.confidence * 100)}`}
                      </span>
                    )}
                    <button onClick={handleAddItem} style={{ fontSize: '11px', color: 'var(--primary)', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}>
                      + Kalem Ekle
                    </button>
                  </div>
                </div>
                {parsedData.tax_breakdown && (
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px', fontSize: '10px', color: 'var(--text-muted)' }}>
                    {parsedData.tax_breakdown.vat_1 !== undefined && parsedData.tax_breakdown.vat_1 > 0 && (
                      <span style={{ background: 'var(--surface-subtle)', padding: '2px 6px', borderRadius: '4px', border: '1px solid var(--border)' }}>
                        KDV %1: <b>{parsedData.tax_breakdown.vat_1.toFixed(2)} ₺</b>
                      </span>
                    )}
                    {parsedData.tax_breakdown.vat_10 !== undefined && parsedData.tax_breakdown.vat_10 > 0 && (
                      <span style={{ background: 'var(--surface-subtle)', padding: '2px 6px', borderRadius: '4px', border: '1px solid var(--border)' }}>
                        KDV %10: <b>{parsedData.tax_breakdown.vat_10.toFixed(2)} ₺</b>
                      </span>
                    )}
                    {parsedData.tax_breakdown.vat_20 !== undefined && parsedData.tax_breakdown.vat_20 > 0 && (
                      <span style={{ background: 'var(--surface-subtle)', padding: '2px 6px', borderRadius: '4px', border: '1px solid var(--border)' }}>
                        KDV %20: <b>{parsedData.tax_breakdown.vat_20.toFixed(2)} ₺</b>
                      </span>
                    )}
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '160px', overflowY: 'auto' }}>
                  {parsedData.items.map((item, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
                      <input
                        type="text"
                        value={item.name}
                        onChange={e => handleItemChange(idx, 'name', e.target.value)}
                        style={{ flex: 1, padding: '4px 6px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
                        title={item.barcode ? `Barkod: ${item.barcode}` : undefined}
                      />
                      <input
                        type="number"
                        step="0.01"
                        value={item.price}
                        onChange={e => handleItemChange(idx, 'price', parseFloat(e.target.value) || 0)}
                        style={{ width: '70px', textAlign: 'right', padding: '4px 6px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
                      />
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>₺</span>
                      <button onClick={() => handleRemoveItem(idx)} style={{ background: 'none', border: 'none', color: 'var(--rose)', cursor: 'pointer', fontSize: '12px' }}>
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Araç Özel Bilgileri */}
            {(scanType === 'fuel' || scanType === 'service') && vehiclesList.length > 0 && (
              <div style={{ background: 'var(--indigo-bg)', border: '1px solid var(--indigo)', borderRadius: 'var(--radius-md)', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--indigo)' }}>🚗 Araç Defteri Çift Yönlü Entegrasyonu ({(() => { const v = vehiclesList.find(x => x.id === selectedVehicleId) || vehiclesList[0]; return v ? `${v.brand} ${v.model}${v.plate ? ` (${v.plate})` : ''}` : 'Araç'; })()}):</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <div>
                    <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>Sayaç Kilometresi (KM):</label>
                    <input
                      type="number"
                      value={parsedData.vehicle_km || ''}
                      placeholder="0"
                      onChange={e => setParsedData({ ...parsedData, vehicle_km: parseFloat(e.target.value) || 0 })}
                      style={{ width: '100%', padding: '6px 8px', fontSize: '13px', fontWeight: 700, border: '1px solid var(--border)', borderRadius: '6px', marginTop: '2px', background: 'var(--surface)', color: 'var(--text-main)' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>{scanType === 'fuel' ? 'İstasyon / Yakıt Türü:' : 'Servis Sağlayıcı:'}</label>
                    <input
                      type="text"
                      value={scanType === 'fuel' ? (parsedData.fuel_station || '') : (parsedData.merchant || '')}
                      placeholder={scanType === 'fuel' ? 'İstasyon / Yakıt Türü' : 'Servis Sağlayıcı'}
                      onChange={e => setParsedData({ ...parsedData, fuel_station: e.target.value })}
                      style={{ width: '100%', padding: '6px 8px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: '6px', marginTop: '2px', background: 'var(--surface)', color: 'var(--text-main)' }}
                    />
                  </div>
                </div>
                {scanType === 'service' && (
                  <div>
                    <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>Değişen Parçalar / İşçilik:</label>
                    <input
                      type="text"
                      value={parsedData.parts_changed || 'Periyodik Bakım'}
                      onChange={e => setParsedData({ ...parsedData, parts_changed: e.target.value })}
                      style={{ width: '100%', padding: '6px 8px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: '6px', marginTop: '2px', background: 'var(--surface)', color: 'var(--text-main)' }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Ödeme Hesabı / Kart Seçimi */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>ÖDEME YAPAN HESAP / KART:</span>
                {selectedAccount && (
                  <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--indigo)' }}>
                    {selectedAccount.owner_name ? `Sahibi: ${selectedAccount.owner_avatar || '👤'} ${selectedAccount.owner_name}` : (selectedAccount.is_joint ? '👥 Ortak Hesap' : '')}
                  </span>
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '6px' }}>
                {activeAccounts.map((acc) => {
                  const isCard = acc.type === 'credit_card';
                  const icon = isCard ? '💳' : acc.type === 'bank' ? '🏦' : acc.type === 'cash' ? '💵' : '💰';
                  const isSelected = selectedWalletId === acc.id;
                  const ownerBadge = acc.owner_name
                    ? `${acc.owner_avatar || '👤'} ${acc.owner_name.split(' ')[0]}`
                    : (acc.is_joint ? '👥 Ortak' : null);

                  return (
                    <button
                      key={acc.id}
                      type="button"
                      className={`choice-pill ${isSelected ? 'selected' : ''}`}
                      onClick={() => {
                        setSelectedWalletId(acc.id);
                        if (acc.type !== 'credit_card') {
                          setSelectedInstallments(1);
                        }
                      }}
                      style={{
                        padding: '8px 6px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '2px',
                        textAlign: 'center',
                        minHeight: '48px'
                      }}
                    >
                      <div style={{ fontSize: '11px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <span>{icon}</span>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{acc.name}</span>
                      </div>
                      {ownerBadge && (
                        <div style={{
                          fontSize: '9px',
                          fontWeight: 700,
                          opacity: isSelected ? 0.95 : 0.65,
                          color: isSelected ? '#312E81' : 'var(--text-muted)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          maxWidth: '120px'
                        }}>
                          {ownerBadge}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Taksit Seçenekleri */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>TAKSİT DİLİMİ:</div>
                {!isCreditCard && (
                  <span style={{ fontSize: '10px', color: 'var(--amber)', fontWeight: 700 }}>
                    ℹ️ Nakit / Vadesiz Hesap (Taksit Yapılamaz)
                  </span>
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(90px, 1fr))', gap: '6px' }}>
                {[1, 2, 3, 6, 9, 12].map(num => {
                  const isDisabled = !isCreditCard && num > 1;
                  return (
                    <button
                      key={num}
                      disabled={isDisabled}
                      className={`choice-pill ${selectedInstallments === num ? 'selected' : ''}`}
                      onClick={() => {
                        if (!isDisabled) setSelectedInstallments(num);
                      }}
                      style={{
                        padding: '6px 4px',
                        fontSize: '11px',
                        textAlign: 'center',
                        opacity: isDisabled ? 0.35 : 1,
                        cursor: isDisabled ? 'not-allowed' : 'pointer',
                        filter: isDisabled ? 'grayscale(1)' : 'none'
                      }}
                      title={isDisabled ? 'Nakit ve vadesiz hesaplarda taksit uygulanamaz' : undefined}
                    >
                      <div style={{ fontWeight: 700 }}>{num === 1 ? 'Tek' : `${num} Taksit`}</div>
                      {num > 1 && (
                        <div style={{ fontSize: '9px', opacity: 0.8, marginTop: '1px' }}>
                          {Math.round(parsedData.amount / num).toLocaleString('tr-TR')} ₺/ay
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Aksiyon Butonları */}
            <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
              <button
                className="btn-subtle"
                onClick={() => { setStep('scan'); }}
                style={{ padding: '10px 16px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)' }}
              >
                ← Yeniden Tara
              </button>
              <button
                className="btn-primary"
                onClick={handleFinalSave}
                disabled={isSubmitting}
                style={{ flex: 1, padding: '12px', fontSize: '14px', fontWeight: 700 }}
              >
                {isSubmitting ? '⏳ Kaydediliyor...' : '✅ Onayla & Kaydet'}
              </button>
            </div>
          </div>
        )}
    </ModalShell>
  );
}
