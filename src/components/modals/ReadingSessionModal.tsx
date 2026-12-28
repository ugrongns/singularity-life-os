'use client';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import ModalShell from '@/components/ui/ModalShell';
import { validateReadingSessionPages } from '@/lib/module3-utils';
import PageCalibrationModal from '@/components/modals/PageCalibrationModal';
import { Clock, Camera, X } from 'lucide-react';

interface Book {
  id: string;
  title: string;
  current_page: number;
  total_pages: number;
  words_per_page?: number;
  status?: string;
  is_lent_out?: number;
}

function filterSessionBooks(bookList: Book[]): Book[] {
  return bookList.filter(
    (b) => b.status !== 'to_buy' && b.status !== 'completed'
  );
}

function getDefaultBookId(eligibleList: Book[], preferredId?: string): string {
  if (preferredId && eligibleList.some((b) => b.id === preferredId)) {
    return preferredId;
  }
  const activeReading =
    eligibleList.find((b) => b.status === 'reading' && !b.is_lent_out) ||
    eligibleList.find((b) => b.status === 'reading');
  return activeReading?.id || eligibleList[0]?.id || '';
}

interface ReadingSessionModalProps {
  isOpen: boolean;
  onClose: () => void;
  books: Book[];
  preselectedBookId?: string;
  onSuccess: (msg: string) => void;
}

export default function ReadingSessionModal({
  isOpen,
  onClose,
  books,
  preselectedBookId,
  onSuccess
}: ReadingSessionModalProps) {
  const eligibleBooks = useMemo(() => filterSessionBooks(books), [books]);

  const { readingGroup, wishlistGroup } = useMemo(() => {
    const reading = eligibleBooks
      .filter((b) => b.status === 'reading')
      .sort((a, b) => a.title.localeCompare(b.title, 'tr'));
    const wishlist = eligibleBooks
      .filter((b) => b.status !== 'reading')
      .sort((a, b) => a.title.localeCompare(b.title, 'tr'));
    return { readingGroup: reading, wishlistGroup: wishlist };
  }, [eligibleBooks]);

  const [selectedBookId, setSelectedBookId] = useState(() =>
    getDefaultBookId(eligibleBooks, preselectedBookId)
  );
  const activeBook =
    eligibleBooks.find((b) => b.id === selectedBookId) || eligibleBooks[0];

  const [inputMode, setInputMode] = useState<'count' | 'range' | 'percent'>('count');
  const [pagesReadInput, setPagesReadInput] = useState('');
  const [percentInput, setPercentInput] = useState('');
  const [startPage, setStartPage] = useState(String(activeBook?.current_page || 0));
  const [endPage, setEndPage] = useState(
    String(
      activeBook?.total_pages && activeBook.total_pages > 0
        ? Math.min(activeBook.total_pages, (activeBook?.current_page || 0) + 15)
        : (activeBook?.current_page || 0) + 15
    )
  );
  const [durationMinutes, setDurationMinutes] = useState('');
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const timerStartedAtRef = useRef<number | null>(null);
  const accumulatedSecondsRef = useRef<number>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isCalibrationOpen, setIsCalibrationOpen] = useState(false);
  const [overrideWordsPerPage, setOverrideWordsPerPage] = useState<Record<string, number>>({});

  const wasOpenRef = useRef(false);
  const prevPreselectedRef = useRef<string | undefined>(preselectedBookId);

  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    const preselectedChanged = preselectedBookId !== prevPreselectedRef.current;
    wasOpenRef.current = isOpen;
    prevPreselectedRef.current = preselectedBookId;

    if (!isOpen) {
      timerStartedAtRef.current = null;
      accumulatedSecondsRef.current = 0;
      setTimerRunning(false);
      return;
    }

    if (justOpened) {
      const nextBookId = getDefaultBookId(eligibleBooks, preselectedBookId);
      const nextBook =
        eligibleBooks.find((b) => b.id === nextBookId) || eligibleBooks[0];
      setSelectedBookId(nextBookId);
      setInputMode('count');
      setPagesReadInput('');
      setPercentInput('');
      setDurationMinutes('');
      timerStartedAtRef.current = null;
      accumulatedSecondsRef.current = 0;
      setElapsedSeconds(0);
      setTimerRunning(false);
      setErrorMsg(null);
      if (nextBook) {
        const curr = nextBook.current_page || 0;
        const tot = nextBook.total_pages > 0 ? nextBook.total_pages : 9999;
        setStartPage(String(curr));
        setEndPage(String(Math.min(tot, curr + 15)));
      }
      return;
    }

    if (preselectedChanged && preselectedBookId) {
      setSelectedBookId(getDefaultBookId(eligibleBooks, preselectedBookId));
      return;
    }

    if (
      eligibleBooks.length > 0 &&
      (!selectedBookId || !eligibleBooks.some((b) => b.id === selectedBookId))
    ) {
      setSelectedBookId(getDefaultBookId(eligibleBooks, preselectedBookId));
    }
  }, [isOpen, preselectedBookId, eligibleBooks, selectedBookId]);

  // Gerçek zaman damgası (Date.now() delta) bazlı kronometre: arka plan sekmesi veya ekran kilidinde sapmaz
  useEffect(() => {
    if (!timerRunning) return;
    if (timerStartedAtRef.current === null) {
      timerStartedAtRef.current = Date.now();
    }
    const syncElapsed = () => {
      const startedAt = timerStartedAtRef.current;
      if (startedAt === null) return;
      const totalSec = accumulatedSecondsRef.current + (Date.now() - startedAt) / 1000;
      setElapsedSeconds(Math.max(0, Math.floor(totalSec)));
    };
    syncElapsed();
    const id = window.setInterval(syncElapsed, 500);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncElapsed();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [timerRunning]);

  const handleToggleTimer = () => {
    if (timerRunning) {
      if (timerStartedAtRef.current !== null) {
        accumulatedSecondsRef.current += (Date.now() - timerStartedAtRef.current) / 1000;
        timerStartedAtRef.current = null;
      }
      setElapsedSeconds(Math.max(0, Math.floor(accumulatedSecondsRef.current)));
      setTimerRunning(false);
    } else {
      timerStartedAtRef.current = Date.now();
      setTimerRunning(true);
    }
  };

  const handleTransferTimer = () => {
    let totalSec = accumulatedSecondsRef.current;
    if (timerRunning && timerStartedAtRef.current !== null) {
      totalSec += (Date.now() - timerStartedAtRef.current) / 1000;
      accumulatedSecondsRef.current = totalSec;
      timerStartedAtRef.current = null;
    }
    setElapsedSeconds(Math.max(0, Math.floor(totalSec)));
    setTimerRunning(false);
    setDurationMinutes(String(Math.max(0.5, Math.round((totalSec / 60) * 2) / 2)));
  };

  const handleResetTimer = () => {
    timerStartedAtRef.current = null;
    accumulatedSecondsRef.current = 0;
    setTimerRunning(false);
    setElapsedSeconds(0);
  };

  const formatTimer = (totalSec: number) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && !isCalibrationOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isCalibrationOpen, onClose]);

  const activeBookId = activeBook?.id;
  const activeBookCurrentPage = activeBook?.current_page ?? 0;
  const activeBookTotalPages =
    activeBook?.total_pages && activeBook.total_pages > 0
      ? activeBook.total_pages
      : 9999;
  const pagesReadInputRef = useRef(pagesReadInput);
  pagesReadInputRef.current = pagesReadInput;

  useEffect(() => {
    if (activeBookId) {
      setStartPage(String(activeBookCurrentPage));
      const pCount = parseInt(pagesReadInputRef.current, 10) || 15;
      setEndPage(
        String(Math.min(activeBookTotalPages, activeBookCurrentPage + pCount))
      );
    }
  }, [selectedBookId, activeBookId, activeBookCurrentPage, activeBookTotalPages]);

  if (!isOpen) return null;

  const handleBookChange = (bId: string) => {
    setSelectedBookId(bId);
    setPercentInput('');
    setErrorMsg(null);
    const b = eligibleBooks.find((item) => item.id === bId);
    if (b) {
      const maxP = b.total_pages > 0 ? b.total_pages : 9999;
      setStartPage(String(b.current_page));
      if (inputMode === 'percent') {
        setPagesReadInput('');
        setEndPage(String(b.current_page));
      } else {
        const pCount = parseInt(pagesReadInput, 10) || 15;
        setEndPage(String(Math.min(maxP, b.current_page + pCount)));
      }
    }
  };

  const handlePagesReadInput = (val: string) => {
    setPagesReadInput(val);
    const count = parseInt(val, 10) || 0;
    const sPage = parseInt(startPage, 10) || 0;
    const maxP =
      activeBook?.total_pages && activeBook.total_pages > 0
        ? activeBook.total_pages
        : 9999;
    setEndPage(String(Math.min(maxP, sPage + count)));
  };

  const handleStartPageInput = (val: string) => {
    setStartPage(val);
    const sPage = parseInt(val, 10) || 0;
    if (inputMode === 'count') {
      const count = parseInt(pagesReadInput, 10) || 0;
      const maxP =
        activeBook?.total_pages && activeBook.total_pages > 0
          ? activeBook.total_pages
          : 9999;
      setEndPage(String(Math.min(maxP, sPage + count)));
    }
  };

  const handleEndPageInput = (val: string) => {
    setEndPage(val);
    const ePage = parseInt(val, 10) || 0;
    const sPage = parseInt(startPage, 10) || 0;
    if (ePage >= sPage) {
      setPagesReadInput(String(ePage - sPage));
    }
  };

  const handlePercentInput = (val: string) => {
    setPercentInput(val);
    const pct = Math.min(100, Math.max(0, parseFloat(val) || 0));
    const total = activeBook?.total_pages || 0;
    const curr = activeBook?.current_page || 0;
    const targetEnd =
      total > 0 ? Math.min(total, Math.round((total * pct) / 100)) : curr;
    setStartPage(String(curr));
    setEndPage(String(targetEnd));
    setPagesReadInput(String(Math.max(0, targetEnd - curr)));
  };

  const parsedStartNum = Math.max(0, parseInt(startPage, 10) || 0);
  const enteredCountNum = Math.max(0, parseInt(pagesReadInput, 10) || 0);
  const clampedCountTargetEnd =
    activeBook?.total_pages && activeBook.total_pages > 0
      ? Math.min(activeBook.total_pages, parsedStartNum + enteredCountNum)
      : parsedStartNum + enteredCountNum;
  const effectivePagesRead =
    inputMode === 'count'
      ? Math.max(0, clampedCountTargetEnd - parsedStartNum)
      : Math.max(0, (parseInt(endPage, 10) || 0) - parsedStartNum);

  const parsedDurationNum = parseFloat(durationMinutes);
  const hasValidDuration =
    Number.isFinite(parsedDurationNum) && parsedDurationNum > 0;
  const hasPerformancePreview = effectivePagesRead > 0 && hasValidDuration;

  const wordsPerPage =
    overrideWordsPerPage[selectedBookId || activeBook?.id || ''] ||
    activeBook?.words_per_page ||
    250;
  const estimatedWpm = hasPerformancePreview
    ? Math.round((effectivePagesRead * wordsPerPage) / parsedDurationNum)
    : null;
  const minutesPerPage = hasPerformancePreview
    ? (parsedDurationNum / effectivePagesRead).toFixed(1)
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const targetBookId = selectedBookId || activeBook?.id;
    if (!targetBookId) {
      setErrorMsg('Okuma seansı kaydetmek için önce okunacak bir kitap seçin.');
      return;
    }

    const validationMode: 'count' | 'range' =
      inputMode === 'percent' ? 'range' : inputMode;
    const validation = validateReadingSessionPages(
      validationMode,
      startPage,
      validationMode === 'count' ? pagesReadInput : endPage
    );
    if (!validation.valid) {
      setErrorMsg(validation.error || 'Geçersiz sayfa aralığı');
      return;
    }

    const parsedDur = parseFloat(durationMinutes);
    if (!Number.isFinite(parsedDur) || parsedDur <= 0) {
      setErrorMsg('Okuma süresi 0 dakikadan büyük olmalıdır.');
      return;
    }

    setIsSubmitting(true);
    try {
      const computedStart = parseInt(startPage, 10) || 0;
      const rawEnd =
        inputMode === 'count'
          ? computedStart + validation.pagesRead
          : parseInt(endPage, 10);
      const computedEnd =
        activeBook?.total_pages && activeBook.total_pages > 0
          ? Math.min(activeBook.total_pages, rawEnd)
          : rawEnd;

      const res = await fetch('/api/library/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          book_id: targetBookId,
          start_page: computedStart,
          end_page: computedEnd,
          duration_minutes: parsedDur
        })
      });
      const json = await res.json();
      if (json.success) {
        setPagesReadInput('');
        setPercentInput('');
        setDurationMinutes('');
        setElapsedSeconds(0);
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
        onSuccess(json.message);
        onClose();
      } else {
        setErrorMsg(json.error || 'Seans kaydedilemedi.');
      }
    } catch {
      setErrorMsg('Bağlantı hatası: Seans kaydedilemedi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <ModalShell
        isOpen={isOpen}
        onClose={onClose}
        ariaLabel="Okuma Seansı Kaydet"
        overlayStyle={{ zIndex: 1000 }}
        contentStyle={{ maxWidth: '540px', maxHeight: '92vh', overflowY: 'auto' }}
      >
        <div className="sheet-handle" />

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '14px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                backgroundColor: 'rgba(99, 102, 241, 0.12)',
                color: '#6366F1',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <Clock size={16} color="#6366F1" />
            </div>
            <div>
              <h3
                style={{
                  fontSize: '16px',
                  fontWeight: 800,
                  margin: 0,
                  color: 'var(--text-main)'
                }}
              >
                Okuma Seansı Kaydet
              </h3>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                Okunan sayfayı güncelleyin ve WPM hızınızı kalibre edin
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              width: '30px',
              height: '30px',
              background: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: 'var(--text-muted)'
            }}
          >
            <X size={15} />
          </button>
        </div>

        <form autoComplete="off"
          onSubmit={handleSubmit}
          style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
        >
          {/* Canlı Okuma Kronometresi */}
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--radius-md)',
              background: timerRunning
                ? 'rgba(16, 185, 129, 0.1)'
                : 'var(--surface-subtle)',
              border: `1px solid ${timerRunning ? 'rgba(16, 185, 129, 0.4)' : 'var(--border)'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 800,
                  color: 'var(--text-muted)'
                }}
              >
                ⏱️ CANLI KRONOMETRE
              </span>
              <span
                className="tabular-nums"
                style={{
                  fontSize: '18px',
                  fontWeight: 900,
                  color: timerRunning ? '#10B981' : 'var(--text-main)'
                }}
              >
                {formatTimer(elapsedSeconds)}
              </span>
            </div>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <button
                type="button"
                onClick={handleToggleTimer}
                style={{
                  padding: '5px 10px',
                  borderRadius: '7px',
                  border: '1px solid var(--border)',
                  background: timerRunning
                    ? 'rgba(245, 158, 11, 0.14)'
                    : 'var(--surface)',
                  color: timerRunning ? '#F59E0B' : '#10B981',
                  fontSize: '11px',
                  fontWeight: 800,
                  cursor: 'pointer'
                }}
              >
                {timerRunning ? '⏸ Duraklat' : '▶ Başlat'}
              </button>
              {elapsedSeconds > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleTransferTimer}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '7px',
                      border: '1px solid rgba(99, 102, 241, 0.4)',
                      background: 'rgba(99, 102, 241, 0.12)',
                      color: '#6366F1',
                      fontSize: '11px',
                      fontWeight: 800,
                      cursor: 'pointer'
                    }}
                  >
                    ✓ Süreyi Aktar
                  </button>
                  <button
                    type="button"
                    onClick={handleResetTimer}
                    style={{
                      padding: '5px 8px',
                      borderRadius: '7px',
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      color: 'var(--text-muted)',
                      fontSize: '11px',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    ↺
                  </button>
                </>
              )}
            </div>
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
                fontWeight: 600
              }}
            >
              ⚠️ {errorMsg}
            </div>
          )}

          {/* Kitap Seçici (Yalnızca Okunuyor + Okunacak Rafı) */}
          <div>
            <label
              style={{
                fontSize: '11px',
                color: 'var(--text-muted)',
                fontWeight: 700
              }}
            >
              KİTAP SEÇİN *
            </label>
            <select
              value={selectedBookId}
              onChange={(e) => handleBookChange(e.target.value)}
              disabled={eligibleBooks.length === 0}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '10px 12px',
                fontSize: '13px',
                fontWeight: 700,
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                marginTop: '4px',
                background: 'var(--surface-subtle)',
                color: 'var(--text-main)'
              }}
            >
              {eligibleBooks.length === 0 ? (
                <option value="">
                  Okunacak aktif veya bekleyen kitap bulunmuyor
                </option>
              ) : (
                <>
                  {readingGroup.length > 0 && (
                    <optgroup
                      label={`📖 Şu An Okunanlar (${readingGroup.length})`}
                    >
                      {readingGroup.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.title} (Sayfa {b.current_page}/{b.total_pages}
                          {b.is_lent_out ? ' • Emanette' : ''})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {wishlistGroup.length > 0 && (
                    <optgroup
                      label={`📌 Okunacak Rafı — Yeni Başla (${wishlistGroup.length})`}
                    >
                      {wishlistGroup.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.title} ({b.total_pages} sayfa
                          {b.is_lent_out ? ' • Emanette' : ''})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </>
              )}
            </select>
          </div>

          {/* Giriş Modu Seçimi: Okunan Sayfa Sayısı vs Sayfa Aralığı vs % Yüzde */}
          <div
            style={{
              background: 'var(--surface-subtle)',
              padding: '4px',
              borderRadius: 'var(--radius-md)',
              display: 'flex',
              gap: '4px',
              border: '1px solid var(--border)'
            }}
          >
            <button
              type="button"
              className={`choice-pill ${inputMode === 'count' ? 'selected' : ''}`}
              onClick={() => setInputMode('count')}
              style={{
                flex: 1,
                padding: '8px',
                fontSize: '12px',
                fontWeight: 700,
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
                background:
                  inputMode === 'count' ? 'var(--surface)' : 'transparent',
                color: inputMode === 'count' ? '#6366F1' : 'var(--text-muted)',
                boxShadow:
                  inputMode === 'count' ? '0 1px 4px rgba(0,0,0,0.1)' : 'none'
              }}
            >
              📄 Kaç Sayfa?
            </button>
            <button
              type="button"
              className={`choice-pill ${inputMode === 'range' ? 'selected' : ''}`}
              onClick={() => setInputMode('range')}
              style={{
                flex: 1,
                padding: '8px',
                fontSize: '12px',
                fontWeight: 700,
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
                background:
                  inputMode === 'range' ? 'var(--surface)' : 'transparent',
                color: inputMode === 'range' ? '#6366F1' : 'var(--text-muted)',
                boxShadow:
                  inputMode === 'range' ? '0 1px 4px rgba(0,0,0,0.1)' : 'none'
              }}
            >
              📑 Aralık
            </button>
            <button
              type="button"
              className={`choice-pill ${inputMode === 'percent' ? 'selected' : ''}`}
              onClick={() => setInputMode('percent')}
              style={{
                flex: 1,
                padding: '8px',
                fontSize: '12px',
                fontWeight: 700,
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
                background:
                  inputMode === 'percent' ? 'var(--surface)' : 'transparent',
                color:
                  inputMode === 'percent' ? '#6366F1' : 'var(--text-muted)',
                boxShadow:
                  inputMode === 'percent' ? '0 1px 4px rgba(0,0,0,0.1)' : 'none'
              }}
            >
              % Yüzde (E-Kitap)
            </button>
          </div>

          {inputMode === 'percent' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label
                style={{
                  fontSize: '11px',
                  color: 'var(--text-muted)',
                  fontWeight: 700
                }}
              >
                KİTAPTAKİ GÜNCEL YÜZDE (% İLERLEME) *
              </label>
              <input
                type="number"
                inputMode="decimal"
                min="1"
                max="100"
                placeholder="0"
                value={percentInput}
                onChange={(e) => handlePercentInput(e.target.value)}
                required
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '10px 12px',
                  fontSize: '18px',
                  fontWeight: 900,
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--surface-subtle)',
                  color: '#6366F1'
                }}
              />
              <div
                style={{
                  fontSize: '11px',
                  color: 'var(--text-muted)',
                  fontWeight: 700
                }}
              >
                Sayfa {startPage} → Sayfa {endPage} (
                {Math.max(
                  0,
                  (parseInt(endPage, 10) || 0) - (parseInt(startPage, 10) || 0)
                )}{' '}
                yeni sayfa)
              </div>
            </div>
          ) : inputMode === 'count' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div>
                <label
                  style={{
                    fontSize: '11px',
                    color: 'var(--text-muted)',
                    fontWeight: 700
                  }}
                >
                  OKUNAN SAYFA SAYISI *
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  placeholder="0"
                  value={pagesReadInput}
                  onChange={(e) => handlePagesReadInput(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '10px 12px',
                    fontSize: '18px',
                    fontWeight: 900,
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-md)',
                    marginTop: '4px',
                    background: 'var(--surface-subtle)',
                    color: '#6366F1'
                  }}
                />
              </div>

              {/* Hızlı Sayfa Paketleri */}
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {[5, 10, 15, 20, 30, 45, 60].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handlePagesReadInput(String(p))}
                    style={{
                      padding: '6px 10px',
                      fontSize: '11px',
                      fontWeight: 800,
                      borderRadius: '6px',
                      border:
                        pagesReadInput === String(p)
                          ? '1px solid #6366F1'
                          : '1px solid var(--border)',
                      background:
                        pagesReadInput === String(p)
                          ? 'rgba(99, 102, 241, 0.12)'
                          : 'var(--surface-subtle)',
                      color:
                        pagesReadInput === String(p)
                          ? '#6366F1'
                          : 'var(--text-main)',
                      cursor: 'pointer'
                    }}
                  >
                    +{p} Sayfa
                  </button>
                ))}
              </div>

              <div
                style={{
                  fontSize: '11px',
                  color: 'var(--text-muted)',
                  marginTop: '2px'
                }}
              >
                {effectivePagesRead > 0 ? (
                  <>
                    📍 Kaldığınız sayfa ({parsedStartNum}) üzerine{' '}
                    <strong>+{effectivePagesRead} sayfa</strong> eklenerek
                    sayfanız <strong>{clampedCountTargetEnd}</strong>
                    {activeBook?.total_pages &&
                    clampedCountTargetEnd >= activeBook.total_pages
                      ? ' (Kitap tamamlanacak 🏆)'
                      : ''}{' '}
                    yapılacaktır.
                  </>
                ) : (
                  <>
                    📍 Şu an <strong>{parsedStartNum}.</strong> sayfadasınız
                    {activeBook?.total_pages
                      ? ` (Toplam ${activeBook.total_pages} sayfa)`
                      : ''}
                    . Okuduğunuz sayfa adedini girin.
                  </>
                )}
              </div>
            </div>
          ) : (
            /* Mod B: Sayfa Aralığı Girişi (Başlangıç -> Bitiş) */
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '10px'
              }}
            >
              <div>
                <label
                  style={{
                    fontSize: '11px',
                    color: 'var(--text-muted)',
                    fontWeight: 700
                  }}
                >
                  BAŞLANGIÇ SAYFASI *
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={startPage}
                  onChange={(e) => handleStartPageInput(e.target.value)}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '10px 12px',
                    fontSize: '15px',
                    fontWeight: 700,
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-md)',
                    marginTop: '4px',
                    background: 'var(--surface-subtle)',
                    color: 'var(--text-main)'
                  }}
                />
              </div>
              <div>
                <label
                  style={{
                    fontSize: '11px',
                    color: 'var(--text-muted)',
                    fontWeight: 700
                  }}
                >
                  BİTİŞ SAYFASI *
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={endPage}
                  onChange={(e) => handleEndPageInput(e.target.value)}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '10px 12px',
                    fontSize: '15px',
                    fontWeight: 800,
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-md)',
                    marginTop: '4px',
                    background: 'var(--surface-subtle)',
                    color: '#6366F1'
                  }}
                />
              </div>
            </div>
          )}

          {/* Harcanan Süre (Dakika) */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              marginTop: '4px'
            }}
          >
            <div>
              <label
                style={{
                  fontSize: '11px',
                  color: 'var(--text-muted)',
                  fontWeight: 700
                }}
              >
                HARCANAN SÜRE (DAKİKA) *
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.5"
                min="0.5"
                placeholder="0"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                required
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '10px 12px',
                  fontSize: '16px',
                  fontWeight: 800,
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-md)',
                  marginTop: '4px',
                  background: 'var(--surface-subtle)',
                  color: 'var(--text-main)'
                }}
              />
            </div>

            {/* Hızlı Dakika Paketleri */}
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {[10, 15, 20, 25, 30, 45, 60].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDurationMinutes(String(m))}
                  style={{
                    padding: '6px 10px',
                    fontSize: '11px',
                    fontWeight: 800,
                    borderRadius: '6px',
                    border:
                      durationMinutes === String(m)
                        ? '1px solid #6366F1'
                        : '1px solid var(--border)',
                    background:
                      durationMinutes === String(m)
                        ? 'rgba(99, 102, 241, 0.12)'
                        : 'var(--surface-subtle)',
                    color:
                      durationMinutes === String(m)
                        ? '#6366F1'
                        : 'var(--text-main)',
                    cursor: 'pointer'
                  }}
                >
                  ⏱️ {m} Dk
                </button>
              ))}
            </div>
          </div>

          {/* Anlık Seans Hızı & Süre İstatistiği Önizlemesi */}
          <div
            style={{
              background:
                'linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.08) 100%)',
              border: '1px solid rgba(99, 102, 241, 0.3)',
              padding: '12px 14px',
              borderRadius: 'var(--radius-md)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}
          >
            <div>
              <div
                style={{
                  fontSize: '10px',
                  color: '#6366F1',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em'
                }}
              >
                BU SEANS HESAPLANAN PERFORMANS
              </div>
              <div
                style={{
                  fontSize: '14px',
                  fontWeight: 800,
                  color: 'var(--text-main)',
                  marginTop: '2px'
                }}
              >
                📖 {effectivePagesRead > 0 ? effectivePagesRead : '—'} Sayfa • ⏱️{' '}
                {hasValidDuration ? parsedDurationNum : '—'} Dk
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div
                className="tabular-nums"
                style={{ fontSize: '16px', fontWeight: 900, color: '#6366F1' }}
              >
                ⚡ {estimatedWpm !== null ? `~${estimatedWpm} WPM` : '— WPM'}
              </div>
              <div
                style={{
                  fontSize: '11px',
                  color: 'var(--text-muted)',
                  fontWeight: 600
                }}
              >
                {minutesPerPage !== null
                  ? `(${minutesPerPage} dk / sayfa)`
                  : 'Sayfa ve süre girin'}
              </div>
            </div>
          </div>

          {/* Sayfa Yoğunluğu & Kalibre Et Butonu */}
          <div
            style={{
              background: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              padding: '8px 12px',
              borderRadius: 'var(--radius-md)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '6px'
            }}
          >
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              Sayfa Yoğunluğu:{' '}
              <strong style={{ color: 'var(--text-main)' }}>
                {wordsPerPage} kelime/sayfa
              </strong>
            </div>
            <button
              type="button"
              onClick={() => setIsCalibrationOpen(true)}
              disabled={!activeBook}
              style={{
                background: 'none',
                border: 'none',
                color: '#6366F1',
                fontSize: '11px',
                fontWeight: 800,
                cursor: activeBook ? 'pointer' : 'not-allowed',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '2px 4px'
              }}
            >
              <Camera size={13} color="#6366F1" />
              <span>Sayfayı Tara & Kalibre Et</span>
            </button>
          </div>

          <button
            type="submit"
            className="btn-primary"
            disabled={isSubmitting || eligibleBooks.length === 0}
            style={{
              height: '42px',
              padding: '10px',
              fontSize: '13px',
              fontWeight: 800,
              background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
              boxShadow: '0 4px 12px rgba(16, 185, 129, 0.3)',
              borderRadius: '8px',
              border: 'none',
              color: '#fff',
              cursor:
                isSubmitting || eligibleBooks.length === 0
                  ? 'not-allowed'
                  : 'pointer'
            }}
          >
            {isSubmitting
              ? 'Seans Kaydediliyor...'
              : '✓ Seansı Kaydet & Sayfayı İlerlet'}
          </button>
        </form>
      </ModalShell>

      {isCalibrationOpen && activeBook && (
        <PageCalibrationModal
          isOpen={isCalibrationOpen}
          onClose={() => setIsCalibrationOpen(false)}
          bookId={selectedBookId || activeBook.id}
          bookTitle={activeBook.title}
          currentWordsPerPage={wordsPerPage}
          onCalibrated={(newCount) => {
            const bId = selectedBookId || activeBook.id;
            setOverrideWordsPerPage((prev) => ({ ...prev, [bId]: newCount }));
          }}
          onSuccess={(msg) => {
            onSuccess(msg);
          }}
        />
      )}
    </>
  );
}
