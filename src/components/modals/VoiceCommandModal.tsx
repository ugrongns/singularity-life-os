'use client';
import { useState, useEffect, useRef } from 'react';
import ModalShell from '@/components/ui/ModalShell';

interface VoiceCommandModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}

interface ActionItem {
  type: string;
  title: string;
  icon: string;
  details: Record<string, unknown>;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type WindowWithSpeechRecognition = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

export default function VoiceCommandModal({ isOpen, onClose, onSuccess }: VoiceCommandModalProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [step, setStep] = useState<'input' | 'analyzing' | 'confirm'>('input');
  const [actions, setActions] = useState<ActionItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const getExpenseCategoryLabel = (categoryId?: unknown): string => {
    switch (categoryId) {
      case 'cat-ulasim':
      case 'cat-arac':
        return 'Ulaşım & Yakıt';
      case 'cat-fatura':
        return 'Faturalar';
      case 'cat-eeglence':
        return 'Eğlence & Yeme';
      case 'cat-saglik':
        return 'Sağlık';
      case 'cat-diger':
        return 'Diğer';
      default:
        return 'Market & Gıda';
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const win = window as WindowWithSpeechRecognition;
      const SpeechRecognition = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recog = new SpeechRecognition();
        recog.lang = 'tr-TR';
        recog.continuous = false;
        recog.interimResults = true;

        recog.onresult = (event) => {
          let current = '';
          for (let i = 0; i < event.results.length; i++) {
            current += event.results[i][0].transcript;
          }
          setTranscript(current);
        };

        recog.onerror = (event) => {
          console.warn('Speech recognition error:', event.error);
          setIsRecording(false);
        };

        recog.onend = () => {
          setIsRecording(false);
        };

        recognitionRef.current = recog;
      }
    }
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        try { recognitionRef.current?.stop(); } catch {}
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      try {
        recognitionRef.current?.abort();
      } catch {
        try { recognitionRef.current?.stop(); } catch {}
      }
      setIsRecording(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const toggleRecording = () => {
    setErrorMsg(null);
    if (!recognitionRef.current) {
      setErrorMsg('Bu tarayıcıda ses tanıma desteklenmiyor. Lütfen komutunuzu aşağıdaki kutuya yazın.');
      return;
    }
    if (isRecording) {
      recognitionRef.current?.stop();
      setIsRecording(false);
    } else {
      setTranscript('');
      try {
        recognitionRef.current?.start();
        setIsRecording(true);
      } catch (err) {
        console.warn('Recording start error:', err);
        setErrorMsg('Mikrofon başlatılamadı. Lütfen tarayıcı izinlerini kontrol edin.');
      }
    }
  };

  const handleAnalyzeText = async (customText?: string) => {
    const textToAnalyze = customText || transcript;
    if (!textToAnalyze.trim()) return;

    setErrorMsg(null);
    setStep('analyzing');
    try {
      const res = await fetch('/api/voice-command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: textToAnalyze })
      });
      const json = await res.json().catch(() => ({ success: false }));
      if (res.ok && json.success && Array.isArray(json.actions) && json.actions.length > 0) {
        setActions(json.actions);
        setStep('confirm');
      } else {
        setErrorMsg(json.error || 'Sesli komut çözümlenemedi. Lütfen tekrar deneyin.');
        setStep('input');
      }
    } catch {
      setErrorMsg('Sesli komut çözümlenemedi. Bağlantınızı kontrol edin.');
      setStep('input');
    }
  };

  const handleExecuteActions = async () => {
    if (isSubmitting) return;
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/voice-command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'execute', actions })
      });
      const json = await res.json().catch(() => ({ success: false }));
      if (res.ok && json.success) {
        onSuccess(`🎙️ ${json.message}`);
        handleClose();
      } else {
        setErrorMsg(json.error || 'İşlemler kaydedilemedi. Lütfen bakiye ve bilgilerinizi kontrol edin.');
      }
    } catch {
      setErrorMsg('İşlemler kaydedilirken bağlantı hatası oluştu.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemoveAction = (index: number) => {
    setActions(actions.filter((_, i) => i !== index));
  };

  const handleClose = () => {
    if (isRecording) recognitionRef.current?.stop();
    setIsRecording(false);
    setStep('input');
    setTranscript('');
    setActions([]);
    setErrorMsg(null);
    onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={handleClose}
      ariaLabel="Sesli Komut Asistanı"
      contentStyle={{ maxWidth: '520px' }}
    >
        <div className="sheet-handle"></div>

        {/* Modal Başlığı */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '22px' }}>🎙️</span>
            <div>
              <div style={{ fontSize: '17px', fontWeight: 800 }}>Sesli Çoklu Komut Girişi</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Tek cümlede harcama, su, kitap ve market kaydı</div>
            </div>
          </div>
          <button onClick={handleClose} style={{ background: 'none', border: 'none', fontSize: '18px', color: 'var(--text-muted)', cursor: 'pointer' }}>
            ✕
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            style={{
              background: 'var(--rose-bg)',
              border: '1px solid var(--rose)',
              color: 'var(--rose)',
              padding: '9px 12px',
              borderRadius: 'var(--radius-md)',
              fontSize: '12px',
              fontWeight: 700,
              marginBottom: '12px'
            }}
          >
            ⚠️ {errorMsg}
          </div>
        )}

        {/* 1. ADIM: SES KAYDI VEYA METİN GİRİŞİ */}
        {step === 'input' && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px', textAlign: 'center' }}>
            {/* Animasyonlu Mikrofon Butonu */}
            <div
              onClick={toggleRecording}
              style={{
                width: '80px', height: '80px', borderRadius: '50%',
                background: isRecording ? '#EF4444' : 'linear-gradient(135deg, #10B981, #059669)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: isRecording ? '0 0 0 12px rgba(239, 68, 68, 0.25)' : '0 6px 20px rgba(16, 185, 129, 0.4)',
                cursor: 'pointer', fontSize: '36px', color: 'white',
                transition: 'all 0.3s ease',
                animation: isRecording ? 'pulse 1.5s infinite' : 'none'
              }}
            >
              {isRecording ? '⏹️' : '🎙️'}
            </div>

            <div>
              <div style={{ fontWeight: 700, fontSize: '15px' }}>
                {isRecording ? '🔴 Dinliyor... Şimdi konuşun' : 'Mikrofona dokunun ve konuşun'}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                veya aşağıdaki kutucuğa komutunuzu yazın
              </div>
            </div>

            {/* Metin Giriş Alanı */}
            <div style={{ width: '100%' }}>
              <textarea
                value={transcript}
                onChange={e => setTranscript(e.target.value)}
                placeholder="Kısa komut veya not yazın"
                style={{
                  width: '100%', height: '80px', padding: '12px',
                  borderRadius: 'var(--radius-md)', border: '1px solid var(--border)',
                  fontSize: '13px', lineHeight: '1.5', resize: 'none', background: 'var(--surface-subtle)'
                }}
              />
            </div>

            {/* Ayrıştır Butonu */}
            {transcript && (
              <button
                className="btn-primary"
                onClick={() => handleAnalyzeText()}
                style={{ width: '100%', padding: '12px', fontSize: '14px', fontWeight: 700 }}
              >
                🧠 Komutu Analiz Et & Ayrıştır
              </button>
            )}
          </div>
        )}

        {/* 2. ADIM: ANALİZ EDİLİYOR */}
        {step === 'analyzing' && (
          <div style={{ textAlign: 'center', padding: '36px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
            <div style={{ fontSize: '36px', animation: 'spin 1s linear infinite' }}>🧠</div>
            <div style={{ fontSize: '16px', fontWeight: 700 }}>Sesli Komut Çözümleniyor...</div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Cümledeki harcamalar, su miktarları ve okuma sayfaları ayrıştırılıyor.</div>
          </div>
        )}

        {/* 3. ADIM: ONAY & DAĞITIM EKRANI */}
        {step === 'confirm' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              Ayrıştırılan <strong>{actions.length} adet işlem</strong> tespit edildi:
            </div>

            {/* Ayrıştırılan İşlemler Listesi */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {actions.map((act, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ fontSize: '22px' }}>{act.icon}</span>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '13px' }}>{act.title}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>
                        {act.type === 'expense' && `Kategori: ${getExpenseCategoryLabel(act.details.category_id)} • Tutar: ${act.details.amount} ₺`}
                        {act.type === 'water' && `Miktar: ${act.details.amount_ml} ml • Günlük hedefe aktarılır`}
                        {act.type === 'reading' && `İlerleme: +${act.details.pages} sayfa • WPM ve bitiş tarihi güncellenir`}
                        {act.type === 'shopping' && `Market Listesine: ${act.details.name}`}
                        {act.type === 'supplement' && 'Günlük vitamin & takviyeler tamamlandı'}
                        {act.type === 'task' && `Görevler & Odak • Vade: ${act.details.due_date || 'Bugün'}${act.details.is_mit ? ' • 🔥 MIT Odak' : ''}`}
                      </div>
                    </div>
                  </div>
                  <button onClick={() => handleRemoveAction(i)} style={{ background: 'none', border: 'none', color: '#EF4444', cursor: 'pointer', fontSize: '14px', padding: '4px' }}>
                    🗑️
                  </button>
                </div>
              ))}
            </div>

            {/* Aksiyon Butonları */}
            <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
              <button className="btn-subtle" onClick={() => setStep('input')} style={{ padding: '10px 14px', fontSize: '12px' }}>
                ← Geri Dön
              </button>
              <button
                className="btn-primary"
                onClick={handleExecuteActions}
                disabled={isSubmitting || actions.length === 0}
                style={{ flex: 1, padding: '12px', fontSize: '13px', fontWeight: 700 }}
              >
                {isSubmitting ? '⏳ Kaydediliyor...' : `✅ ${actions.length} İşlemi Onayla & Modüllere Dağıt`}
              </button>
            </div>
          </div>
        )}
    </ModalShell>
  );
}
