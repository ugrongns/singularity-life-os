'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { BookOpen, Clock, Zap, Trophy, Edit3, Check, Bookmark, ChevronLeft, ChevronRight, Target, Sparkles, AlertTriangle } from 'lucide-react';
import { getTodayTurkeyDate, shiftTurkeyDate, diffTurkeyCalendarDays } from '@/lib/date-utils';
import type { ReadingCoachState, ReadingQueueRunway } from '@/lib/reading-coach';
import BookCoverImage from '@/components/library/BookCoverImage';

interface HeroBook {
  id: string;
  title: string;
  author: string;
  total_pages: number;
  current_page: number;
  cover_url?: string;
  target_finish_date?: string | null;
  eta?: {
    remainingPages: number;
    hoursLeft: number;
    minutesLeft: number;
    text: string;
    progressPercent: number;
  };
}

interface LibraryHeroProps {
  profile: {
    yearly_target_books: number;
    monthly_target_books?: number;
    daily_target_pages?: number;
    evaluation_window_days?: number;
    completedBooksCount: number;
    targetProgressPercent: number;
    calibrated_avg_wpm: number;
    avgMinutesPerPage: string;
  };
  coach?: ReadingCoachState;
  queueRunway?: ReadingQueueRunway;
  activeBook?: HeroBook;
  activeBooks?: HeroBook[];
  onOpenSession: (bookId?: string) => void;
  onOpenQuotes: () => void;
  onOpenBookDetail?: (book: HeroBook) => void;
  onUpdate?: (msg?: string) => void;
}

export default function LibraryHeroCard({
  profile,
  coach,
  queueRunway,
  activeBook,
  activeBooks,
  onOpenSession,
  onOpenQuotes,
  onOpenBookDetail,
  onUpdate
}: LibraryHeroProps) {
  const readingList: HeroBook[] = useMemo(
    () =>
      activeBooks && activeBooks.length > 0
        ? activeBooks
        : activeBook
        ? [activeBook]
        : [],
    [activeBooks, activeBook]
  );

  const [selectedBookId, setSelectedBookId] = useState<string>(readingList[0]?.id || '');

  useEffect(() => {
    if (readingList.length === 0) {
      if (selectedBookId) setSelectedBookId('');
      return;
    }
    if (!selectedBookId || !readingList.some(b => b.id === selectedBookId)) {
      setSelectedBookId(readingList[0].id);
    }
  }, [readingList, selectedBookId]);

  const currentBook = readingList.find(b => b.id === selectedBookId) || readingList[0];
  const currentBookIndex = currentBook ? readingList.findIndex(b => b.id === currentBook.id) : -1;

  const [isEditingTarget, setIsEditingTarget] = useState(false);
  const [targetInput, setTargetInput] = useState(String(profile.yearly_target_books || 24));
  const [monthlyTargetInput, setMonthlyTargetInput] = useState(String(profile.monthly_target_books || 2));
  const [dailyTargetInput, setDailyTargetInput] = useState(String(profile.daily_target_pages || 30));
  const [windowDaysInput, setWindowDaysInput] = useState(String(profile.evaluation_window_days || 7));
  const [customCoachTarget, setCustomCoachTarget] = useState('');
  const [savingCoachAction, setSavingCoachAction] = useState(false);
  const [savingTarget, setSavingTarget] = useState(false);
  const todayTr = getTodayTurkeyDate();
  const currentYear = todayTr.slice(0, 4);
  const [targetFinishDate, setTargetFinishDate] = useState<string>(
    currentBook?.target_finish_date || shiftTurkeyDate(todayTr, 14)
  );
  const [savingFinishDate, setSavingFinishDate] = useState(false);

  useEffect(() => {
    setTargetFinishDate(currentBook?.target_finish_date || shiftTurkeyDate(getTodayTurkeyDate(), 14));
  }, [currentBook?.id, currentBook?.target_finish_date]);

  useEffect(() => {
    setTargetInput(String(profile.yearly_target_books || 24));
    setMonthlyTargetInput(String(profile.monthly_target_books || 2));
    setDailyTargetInput(String(profile.daily_target_pages || 30));
    setWindowDaysInput(String(profile.evaluation_window_days || 7));
  }, [profile.yearly_target_books, profile.monthly_target_books, profile.daily_target_pages, profile.evaluation_window_days]);

  const percent = currentBook
    ? (currentBook.eta?.progressPercent ?? (currentBook.total_pages > 0 ? Math.min(100, Math.round((currentBook.current_page / currentBook.total_pages) * 100)) : 0))
    : 0;
  const remaining = currentBook
    ? (currentBook.eta?.remainingPages ?? Math.max(0, currentBook.total_pages - currentBook.current_page))
    : 0;
  const etaText = currentBook?.eta?.text || '';

  const handleCycleBook = (dir: -1 | 1) => {
    if (readingList.length <= 1) return;
    const nextIdx = (currentBookIndex + dir + readingList.length) % readingList.length;
    setSelectedBookId(readingList[nextIdx].id);
  };

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedYearly = parseInt(targetInput, 10);
    const parsedMonthly = parseInt(monthlyTargetInput, 10);
    const parsedDaily = parseInt(dailyTargetInput, 10);
    const parsedWindow = parseInt(windowDaysInput, 10);

    if (!Number.isFinite(parsedYearly) || parsedYearly < 1 || parsedYearly > 500) {
      if (onUpdate) onUpdate('⚠️ Yıllık hedef 1 ile 500 arasında olmalıdır.');
      return;
    }
    if (!Number.isFinite(parsedMonthly) || parsedMonthly < 1 || parsedMonthly > 100) {
      if (onUpdate) onUpdate('⚠️ Aylık hedef 1 ile 100 arasında olmalıdır.');
      return;
    }
    if (!Number.isFinite(parsedDaily) || parsedDaily < 1 || parsedDaily > 500) {
      if (onUpdate) onUpdate('⚠️ Günlük sayfa hedefi 1 ile 500 arasında olmalıdır.');
      return;
    }
    if (!Number.isFinite(parsedWindow) || parsedWindow < 3 || parsedWindow > 90) {
      if (onUpdate) onUpdate('⚠️ Değerlendirme süresi 3 ile 90 gün arasında olmalıdır.');
      return;
    }

    setSavingTarget(true);
    try {
      const res = await fetch('/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_targets',
          yearly_target_books: parsedYearly,
          monthly_target_books: parsedMonthly,
          daily_target_pages: parsedDaily,
          evaluation_window_days: parsedWindow
        })
      });
      const json = await res.json();
      if (json.success) {
        setIsEditingTarget(false);
        if (onUpdate) onUpdate(json.message);
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
      } else if (onUpdate) {
        onUpdate(json.error || 'Hedef güncellenemedi.');
      }
    } catch {
      if (onUpdate) onUpdate('Hedef güncellenirken bağlantı hatası oluştu.');
    } finally {
      setSavingTarget(false);
    }
  };

  const handleApplyCoachDailyTarget = async (newDailyPages: number) => {
    if (!Number.isFinite(newDailyPages) || newDailyPages < 1 || newDailyPages > 500) {
      if (onUpdate) onUpdate('⚠️ Günlük sayfa hedefi 1 ile 500 arasında olmalıdır.');
      return;
    }
    setSavingCoachAction(true);
    try {
      const res = await fetch('/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_targets',
          daily_target_pages: Math.round(newDailyPages)
        })
      });
      const json = await res.json();
      if (json.success) {
        setCustomCoachTarget('');
        if (onUpdate) onUpdate(json.message);
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
      } else if (onUpdate) {
        onUpdate(json.error || 'Hedef güncellenemedi.');
      }
    } catch {
      if (onUpdate) onUpdate('Bağlantı hatası oluştu.');
    } finally {
      setSavingCoachAction(false);
    }
  };

  const handleDismissCoach = async () => {
    setSavingCoachAction(true);
    try {
      const res = await fetch('/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'dismiss_coach' })
      });
      const json = await res.json();
      if (json.success) {
        if (onUpdate) onUpdate(json.message);
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
      }
    } catch {
      if (onUpdate) onUpdate('Bağlantı hatası oluştu.');
    } finally {
      setSavingCoachAction(false);
    }
  };

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* 1. Üst Bar: Başlık ve Alıntı Defteri Butonu */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              backgroundColor: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <BookOpen size={18} />
          </div>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
              Dijital Kütüphane & Okuma Analitiği
            </h2>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              Literal.club & Apple Books Standardında Odaklanmış Okuma
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenQuotes}
          style={{
            height: '34px',
            padding: '6px 14px',
            fontSize: '12px',
            fontWeight: 600,
            color: 'var(--text-main)',
            backgroundColor: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            whiteSpace: 'nowrap',
            transition: 'background-color 0.15s ease, border-color 0.15s ease'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--surface-active)';
            e.currentTarget.style.borderColor = 'var(--border-strong)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--surface-subtle)';
            e.currentTarget.style.borderColor = 'var(--border)';
          }}
        >
          <Bookmark size={14} style={{ color: 'var(--text-muted)' }} />
          <span>Alıntı & Çıkarım Defteri</span>
          <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>➔</span>
        </button>
      </div>

      {/* 2. Hero Bento Grid: Sol: "Şu An Okunuyor" Vitrini (1.2fr) | Sağ: Hedef & WPM KPI'ları (1fr) */}
      <div className="library-hero-bento">
        {/* SOL: "ŞU AN OKUNUYOR" (NOW READING) VİTRİN KARTI */}
        {currentBook ? (
          <div
            style={{
              background: 'var(--surface-hero)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-lg)',
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '14px',
              position: 'relative',
              overflow: 'hidden',
              width: '100%',
              maxWidth: '100%',
              minWidth: 0,
              boxSizing: 'border-box'
            }}
          >
            {/* Çoklu Aktif Kitap Geçiş Şeridi (Birden fazla kitap okunuyorsa) */}
            {readingList.length > 1 && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  paddingBottom: '8px',
                  borderBottom: '1px solid var(--border)',
                  flexWrap: 'wrap'
                }}
              >
                <div
                  role="tablist"
                  aria-label="Şu an okunan kitaplar"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    flexWrap: 'wrap',
                    flex: 1,
                    minWidth: 0
                  }}
                >
                  {readingList.map((b) => {
                    const isSelected = b.id === currentBook.id;
                    const bPct = b.eta?.progressPercent ?? (b.total_pages > 0 ? Math.min(100, Math.round((b.current_page / b.total_pages) * 100)) : 0);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => setSelectedBookId(b.id)}
                        title={`${b.title} (Sayfa ${b.current_page}/${b.total_pages})`}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '999px',
                          fontSize: '11px',
                          fontWeight: isSelected ? 700 : 500,
                          border: isSelected ? '1px solid var(--border-strong)' : '1px solid var(--border)',
                          background: isSelected ? 'var(--surface-active)' : 'var(--surface)',
                          color: isSelected ? 'var(--text-main)' : 'var(--text-muted)',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          maxWidth: '180px',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {b.title}
                        </span>
                        <span className="tabular-nums" style={{ fontSize: '10px', opacity: 0.8, flexShrink: 0 }}>
                          %{bPct}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                  <button
                    type="button"
                    aria-label="Önceki aktif kitap"
                    onClick={() => handleCycleBook(-1)}
                    style={{
                      width: '26px',
                      height: '26px',
                      borderRadius: '6px',
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      color: 'var(--text-main)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer'
                    }}
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <span className="tabular-nums" style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', padding: '0 2px' }}>
                    {currentBookIndex + 1}/{readingList.length}
                  </span>
                  <button
                    type="button"
                    aria-label="Sonraki aktif kitap"
                    onClick={() => handleCycleBook(1)}
                    style={{
                      width: '26px',
                      height: '26px',
                      borderRadius: '6px',
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      color: 'var(--text-main)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer'
                    }}
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', width: '100%', minWidth: 0 }}>
              {/* Kitap Kapağı Vitrini */}
              <div
                onClick={() => onOpenBookDetail && onOpenBookDetail(currentBook)}
                style={{
                  width: '74px',
                  height: '108px',
                  borderRadius: '8px',
                  overflow: 'hidden',
                  flexShrink: 0,
                  cursor: onOpenBookDetail ? 'pointer' : 'default',
                  boxShadow: 'var(--shadow-md)',
                  border: '1px solid var(--border)',
                  position: 'relative',
                  transition: 'transform 0.2s ease'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-2px) scale(1.02)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.transform = 'none'; }}
              >
                <BookCoverImage
                  src={currentBook.cover_url}
                  alt={currentBook.title}
                  eager
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  fallback={
                    <div
                      style={{
                        width: '100%',
                        height: '100%',
                        background: 'var(--primary)',
                        color: 'var(--primary-contrast)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '32px'
                      }}
                    >
                      📖
                    </div>
                  }
                />
              </div>

              {/* Kitap Bilgileri & Rozet */}
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 'var(--radius-full)',
                      backgroundColor: 'var(--surface)',
                      border: '1px solid var(--border)',
                      color: 'var(--text-muted)',
                      letterSpacing: '0.05em',
                      textTransform: 'uppercase',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    Şu An Okunuyor
                  </span>
                  {etaText && (
                    <span
                      className="tabular-nums"
                      style={{
                        fontSize: '10px',
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: 'var(--radius-full)',
                        backgroundColor: 'var(--emerald-bg)',
                        color: 'var(--emerald)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      <Clock size={11} />
                      <span>{etaText} kaldı</span>
                    </span>
                  )}
                </div>

                <h3
                  onClick={() => onOpenBookDetail && onOpenBookDetail(currentBook)}
                  style={{
                    fontSize: '15px',
                    fontWeight: 700,
                    margin: '4px 0 0',
                    color: 'var(--text-main)',
                    lineHeight: '1.25',
                    cursor: onOpenBookDetail ? 'pointer' : 'default',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                    wordBreak: 'break-word'
                  }}
                  title={currentBook.title}
                >
                  {currentBook.title}
                </h3>

                <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {currentBook.author}
                </div>

                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {remaining > 0 ? (
                    <span><strong>{remaining}</strong> sayfa kaldı</span>
                  ) : (
                    <span style={{ color: 'var(--emerald)', fontWeight: 700 }}>Kitap tamamlanmak üzere! 🎉</span>
                  )}
                </div>
              </div>
            </div>

            {/* İlerleme Çubuğu & Sayfa Göstergesi */}
            <div style={{ width: '100%', minWidth: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', fontWeight: 600, marginBottom: '6px' }}>
                <span className="tabular-nums" style={{ color: 'var(--text-main)' }}>
                  Sayfa {currentBook.current_page} / {currentBook.total_pages}
                </span>
                <span className="tabular-nums" style={{ color: 'var(--primary)', fontWeight: 700 }}>
                  %{percent}
                </span>
              </div>

              <div style={{ height: '6px', backgroundColor: 'var(--border)', borderRadius: '999px', overflow: 'hidden', width: '100%' }}>
                <div
                  style={{
                    width: `${percent}%`,
                    height: '100%',
                    backgroundColor: 'var(--primary)',
                    borderRadius: '999px',
                    transition: 'width 0.4s ease'
                  }}
                />
              </div>
            </div>

            {/* 🎯 Hedef Tarihli Bitiş Simülatörü */}
            {remaining > 0 && (() => {
              const daysLeft = Math.max(1, diffTurkeyCalendarDays(targetFinishDate, todayTr) ?? 14);
              const pagesPerDay = Math.ceil(remaining / daysLeft);
              const avgMinsPerPage = parseFloat(profile.avgMinutesPerPage || '1.4') || 1.4;
              const minsPerDay = Math.max(1, Math.round(pagesPerDay * avgMinsPerPage));

              const handleFinishDateChange = async (nextDate: string) => {
                setTargetFinishDate(nextDate);
                if (!currentBook?.id || !nextDate) return;
                setSavingFinishDate(true);
                try {
                  const res = await fetch('/api/library', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      action: 'update_target_date',
                      book_id: currentBook.id,
                      target_finish_date: nextDate
                    })
                  });
                  const json = await res.json();
                  if (json.success && onUpdate) {
                    onUpdate(json.message);
                  }
                } finally {
                  setSavingFinishDate(false);
                }
              };

              return (
                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: '10px',
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '8px',
                    fontSize: '11px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontWeight: 700, color: 'var(--text-muted)' }}>🎯 Hedef Bitiş:</span>
                    <input
                      type="date"
                      value={targetFinishDate}
                      min={todayTr}
                      disabled={savingFinishDate}
                      onChange={e => void handleFinishDateChange(e.target.value)}
                      style={{
                        padding: '3px 6px',
                        borderRadius: '6px',
                        border: '1px solid var(--border)',
                        background: 'var(--surface-subtle)',
                        color: 'var(--text-main)',
                        fontSize: '11px',
                        fontWeight: 600
                      }}
                    />
                  </div>
                  <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                    Günde <span style={{ color: 'var(--emerald)', fontWeight: 700 }}>{pagesPerDay} sayfa</span> (~{minsPerDay} dk) • {daysLeft} gün
                  </div>
                </div>
              );
            })()}

            {/* Hızlı Aksiyon Butonları */}
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', width: '100%', minWidth: 0, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => onOpenSession(currentBook.id)}
                style={{
                  flex: '1 1 auto',
                  width: 'auto',
                  marginTop: 0,
                  minWidth: '140px',
                  height: '36px',
                  padding: '6px 12px',
                  fontSize: '12px',
                  fontWeight: 600,
                  background: 'var(--primary)',
                  boxShadow: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  borderRadius: '8px',
                  border: '1px solid var(--primary)',
                  color: 'var(--primary-contrast)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap'
                }}
              >
                <Clock size={14} />
                <span>Okuma Seansı Kaydet</span>
              </button>

              {onOpenBookDetail && (
                <button
                  type="button"
                  onClick={() => onOpenBookDetail(currentBook)}
                  style={{
                    flex: '0 0 auto',
                    height: '36px',
                    padding: '6px 12px',
                    fontSize: '12px',
                    fontWeight: 600,
                    backgroundColor: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    color: 'var(--text-main)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    whiteSpace: 'nowrap'
                  }}
                >
                  <span>Detay</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          /* Aktif Kitap Yoksa Gösterilen Zarif Boş Durum */
          <div
            style={{
              background: 'var(--surface-subtle)',
              border: '1px dashed var(--border)',
              borderRadius: 'var(--radius-lg)',
              padding: '24px 16px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              gap: '10px',
              width: '100%',
              minWidth: 0,
              boxSizing: 'border-box'
            }}
          >
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '12px',
                backgroundColor: 'var(--surface)',
                border: '1px solid var(--border)',
                color: 'var(--text-muted)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '24px'
              }}
            >
              📖
            </div>
            <div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-main)' }}>
                Şu An Aktif Okunan Kitap Yok
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', maxWidth: '320px' }}>
                Aşağıdaki raflarınızdan bir kitabı &quot;Okunuyor&quot; durumuna getirin veya seans kaydederek tempoyu başlatın.
              </div>
            </div>
          </div>
        )}

        {/* SAĞ: KPI, HEDEF, KUYRUK VE KOÇ KARTLARI (Alt Alta Yığın) */}
        <div className="library-hero-side">
          <div className="library-kpi-grid">
            {/* KPI 1: YILLIK OKUMA HEDEFİ */}
            <div
              style={{
                backgroundColor: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '8px',
                minWidth: 0,
                boxSizing: 'border-box'
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '10.5px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>
                    <Trophy size={12} style={{ color: 'var(--emerald)' }} />
                    <span>{currentYear} Hedefi</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsEditingTarget(!isEditingTarget)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      fontSize: '10px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '2px',
                      padding: '2px'
                    }}
                    title="Yıllık hedefi güncelle"
                  >
                    <Edit3 size={11} />
                    <span>{isEditingTarget ? 'Kapat' : 'Değiştir'}</span>
                  </button>
                </div>

                {isEditingTarget ? (
                  <form autoComplete="off" onSubmit={handleSaveTarget} style={{ display: 'flex', gap: '4px', alignItems: 'center', marginTop: '6px', flexWrap: 'wrap' }}>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={500}
                      value={targetInput}
                      onChange={e => setTargetInput(e.target.value)}
                      style={{
                        width: '54px',
                        padding: '4px 6px',
                        fontSize: '13px',
                        fontWeight: 700,
                        border: '1px solid var(--border-strong)',
                        borderRadius: '6px',
                        background: 'var(--surface)',
                        color: 'var(--text-main)'
                      }}
                    />
                    <button
                      type="submit"
                      disabled={savingTarget}
                      style={{
                        padding: '4px 8px',
                        fontSize: '11px',
                        fontWeight: 600,
                        borderRadius: '6px',
                        border: 'none',
                        background: 'var(--primary)',
                        color: 'var(--primary-contrast)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '3px'
                      }}
                    >
                      <Check size={11} />
                      <span>{savingTarget ? '...' : 'Kaydet'}</span>
                    </button>
                  </form>
                ) : (
                  <div style={{ marginTop: '6px' }}>
                    <div className="tabular-nums" style={{ fontSize: '19px', fontWeight: 700, color: 'var(--text-main)', lineHeight: '1.1' }}>
                      {profile.completedBooksCount} <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>/ {profile.yearly_target_books}</span>
                    </div>
                    <div style={{ fontSize: '10px', color: 'var(--text-subtle)', marginTop: '2px', whiteSpace: 'nowrap' }}>
                      Kitap Tamamlandı
                    </div>
                  </div>
                )}
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>
                  <span>İlerleme</span>
                  <span className="tabular-nums" style={{ color: 'var(--emerald)', fontWeight: 700 }}>%{profile.targetProgressPercent}</span>
                </div>
                <div style={{ height: '5px', backgroundColor: 'var(--border)', borderRadius: '999px', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${profile.targetProgressPercent}%`,
                      height: '100%',
                      backgroundColor: 'var(--emerald)',
                      borderRadius: '999px',
                      transition: 'width 0.4s ease'
                    }}
                  />
                </div>
              </div>
            </div>

            {/* KPI 2: OKUMA HIZI & WPM KALİBRASYONU */}
            <div
              style={{
                backgroundColor: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '8px',
                minWidth: 0,
                boxSizing: 'border-box'
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '10.5px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>
                  <Zap size={12} style={{ color: 'var(--blue)' }} />
                  <span>Okuma Hızı</span>
                </div>

                <div style={{ marginTop: '6px' }}>
                  <div className="tabular-nums" style={{ fontSize: '19px', fontWeight: 700, color: 'var(--text-main)', lineHeight: '1.1' }}>
                    {profile.calibrated_avg_wpm} <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>WPM</span>
                  </div>
                  <div style={{ fontSize: '10px', color: 'var(--text-subtle)', marginTop: '2px', whiteSpace: 'nowrap' }}>
                    Ortalama Kelime / Dk
                  </div>
                </div>
              </div>

              <div
                style={{
                  backgroundColor: 'var(--surface)',
                  border: '1px solid var(--border)',
                  padding: '4px 7px',
                  borderRadius: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '10px',
                  gap: '4px',
                  flexWrap: 'wrap'
                }}
              >
                <span style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>Sayfa Başı:</span>
                <span className="tabular-nums" style={{ fontWeight: 700, color: 'var(--text-main)', whiteSpace: 'nowrap' }}>
                  ~{profile.avgMinutesPerPage} dk
                </span>
              </div>
            </div>
          </div>

          {/* GÜNLÜK SAYFA + AYLIK KİTAP HEDEF ŞERİDİ */}
          <div className="library-kpi-grid">
            {/* Günlük Sayfa & Süre */}
            <div
              style={{
                backgroundColor: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '6px',
                minWidth: 0,
                boxSizing: 'border-box'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '10.5px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  <Target size={12} style={{ color: 'var(--blue)' }} />
                  Bugünkü Okuma
                </span>
                <span className="tabular-nums" style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)' }}>
                  ⏱ {coach?.todayMinutes ?? 0} dk
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '4px', flexWrap: 'wrap' }}>
                <span className="tabular-nums" style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)' }}>
                  {coach?.todayPages ?? 0} <span style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)' }}>/ {coach?.dailyTargetPages ?? profile.daily_target_pages ?? 30} sayfa</span>
                </span>
                <span className="tabular-nums" style={{ fontSize: '11px', fontWeight: 700, color: 'var(--blue)' }}>
                  %{coach?.todayProgressPercent ?? 0}
                </span>
              </div>
              <div style={{ height: '5px', backgroundColor: 'var(--border)', borderRadius: '999px', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${coach?.todayProgressPercent ?? 0}%`,
                    height: '100%',
                    backgroundColor: 'var(--blue)',
                    borderRadius: '999px',
                    transition: 'width 0.4s ease'
                  }}
                />
              </div>
            </div>

            {/* Aylık Kitap Hedefi */}
            <div
              style={{
                backgroundColor: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '6px',
                minWidth: 0,
                boxSizing: 'border-box'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '10.5px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  <BookOpen size={12} style={{ color: 'var(--amber)' }} />
                  Bu Ayın Hedefi
                </span>
                <button
                  type="button"
                  onClick={() => setIsEditingTarget(!isEditingTarget)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-muted)',
                    fontSize: '10px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '3px',
                    padding: 0
                  }}
                >
                  <Edit3 size={11} />
                  <span>{isEditingTarget ? 'Kapat' : 'Hedefleri Düzenle'}</span>
                </button>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '4px', flexWrap: 'wrap' }}>
                <span className="tabular-nums" style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)' }}>
                  {coach?.monthlyCompletedCount ?? 0} <span style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)' }}>/ {coach?.monthlyTargetBooks ?? profile.monthly_target_books ?? 2} kitap</span>
                </span>
                <span className="tabular-nums" style={{ fontSize: '11px', fontWeight: 700, color: 'var(--amber)' }}>
                  %{coach?.monthlyProgressPercent ?? 0}
                </span>
              </div>
              <div style={{ height: '5px', backgroundColor: 'var(--border)', borderRadius: '999px', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${coach?.monthlyProgressPercent ?? 0}%`,
                    height: '100%',
                    backgroundColor: 'var(--amber)',
                    borderRadius: '999px',
                    transition: 'width 0.4s ease'
                  }}
                />
              </div>
            </div>
          </div>

          {/* OKUMA KUYRUĞU SÜRESİ (MADDE 1 + MADDE 5) */}
          {queueRunway && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--surface-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '10px',
                flexWrap: 'wrap',
                minWidth: 0,
                boxSizing: 'border-box'
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0, flex: '1 1 200px' }}>
                <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-main)' }}>
                  📚 Okuma Kuyruğu: {queueRunway.unreadBookCount} okunmamış kitap ({queueRunway.unreadPages.toLocaleString('tr-TR')} sayfa
                  {queueRunway.totalRemainingHours > 0 ? ` • ~${queueRunway.totalRemainingHours.toLocaleString('tr-TR')} sa okuma` : ''})
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  {queueRunway.unreadPages > 0 ? (
                    <>
                      {queueRunway.calculationMode === 'wpm_minutes' ? (
                        <>
                          <strong className="tabular-nums">{queueRunway.effectiveWpm}</strong> WPM hızın ve günde ort.{' '}
                          <strong className="tabular-nums">{queueRunway.dailyPaceMinutes}</strong> dk temponla mevcut kitaplığın seni{' '}
                        </>
                      ) : (
                        <>
                          <strong className="tabular-nums">{queueRunway.effectiveWpm}</strong> WPM hızın ve güncel temponla (
                          <strong className="tabular-nums">{queueRunway.dailyPacePages}</strong> sf/gün) mevcut kitaplığın seni{' '}
                        </>
                      )}
                      <strong className="tabular-nums" style={{ color: queueRunway.status === 'saturated' ? 'var(--rose)' : 'var(--blue)' }}>
                        {queueRunway.estimatedMonths} ay ({queueRunway.estimatedDays} gün)
                      </strong>{' '}
                      idare eder • Tahmini bitiş: <strong>{queueRunway.estimatedClearDate}</strong>
                    </>
                  ) : (
                    'Rafında okunmayı bekleyen kitap kalmadı.'
                  )}
                </div>
              </div>

              <div style={{ flexShrink: 0 }}>
                {queueRunway.status === 'saturated' ? (
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 700,
                      padding: '4px 9px',
                      borderRadius: 'var(--radius-full)',
                      backgroundColor: 'var(--rose-bg)',
                      color: 'var(--rose)',
                      border: '1px solid color-mix(in oklab, var(--rose) 28%, transparent)',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    🛑 6+ Aylık Stok Dolu — Yeni Alım Önerilmez
                  </span>
                ) : queueRunway.status === 'buy_window_open' ? (
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 700,
                      padding: '4px 9px',
                      borderRadius: 'var(--radius-full)',
                      backgroundColor: 'var(--blue-bg)',
                      color: 'var(--blue)',
                      border: '1px solid color-mix(in oklab, var(--blue) 28%, transparent)',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    🛒 Alım Penceresi Açık ({queueRunway.toBuyCount} alınacak)
                  </span>
                ) : (
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 700,
                      padding: '4px 9px',
                      borderRadius: 'var(--radius-full)',
                      backgroundColor: 'var(--emerald-bg)',
                      color: 'var(--emerald)',
                      border: '1px solid color-mix(in oklab, var(--emerald) 25%, transparent)',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    ✅ Dengeli Stok
                  </span>
                )}
              </div>
            </div>
          )}

          {/* ADAPTİF OKUMA KOÇU UYARI KARTI (±%20 SAPMA) */}
          {coach && !coach.isDismissed && coach.status !== 'on_track' && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--surface-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                minWidth: 0,
                boxSizing: 'border-box'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', minWidth: 0 }}>
                  {coach.status === 'above' ? (
                    <Sparkles size={16} style={{ color: 'var(--emerald)', marginTop: '2px', flexShrink: 0 }} />
                  ) : (
                    <AlertTriangle size={16} style={{ color: 'var(--amber)', marginTop: '2px', flexShrink: 0 }} />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                      {coach.status === 'above'
                        ? `Son ${coach.evaluationWindowDays} gün boyunca hedefinin ortalama ${coach.deltaPages} sayfa (%${coach.deviationPercent}) üzerinde okudun! (Ort: ${coach.windowAvgPages} sf/gün)`
                        : `Son ${coach.evaluationWindowDays} gün boyunca hedefinin ortalama ${Math.abs(coach.deltaPages)} sayfa (%${Math.abs(coach.deviationPercent)}) altında okuyorsun (Ort: ${coach.windowAvgPages} sf/gün), daha çok okumalısın.`}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {coach.status === 'above'
                        ? 'Günlük sayfa hedefini aşağıdaki önerilerden biriyle veya kendi belirleyeceğin bir değerle güncelleyebilirsin:'
                        : 'Ritmi yakalamak için hemen kısa bir okuma seansı açabilir veya bu periyotluk erteleyebilirsin.'}
                    </div>
                  </div>
                </div>
              </div>

              {coach.status === 'above' && coach.suggestions ? (
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    disabled={savingCoachAction}
                    onClick={() => handleApplyCoachDailyTarget(coach.suggestions!.conservative)}
                    style={{ padding: '6px 10px', borderRadius: '7px', border: '1px solid var(--border)', backgroundColor: 'var(--emerald-bg)', color: 'var(--emerald)', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Temkinli: {coach.suggestions.conservative} sf
                  </button>
                  <button
                    type="button"
                    disabled={savingCoachAction}
                    onClick={() => handleApplyCoachDailyTarget(coach.suggestions!.average)}
                    style={{ padding: '6px 12px', borderRadius: '7px', border: 'none', backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Ortalaman (Merkez): {coach.suggestions.average} sf
                  </button>
                  <button
                    type="button"
                    disabled={savingCoachAction}
                    onClick={() => handleApplyCoachDailyTarget(coach.suggestions!.stretch)}
                    style={{ padding: '6px 10px', borderRadius: '7px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text-main)', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Meydan Okuma: {coach.suggestions.stretch} sf
                  </button>

                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={customCoachTarget}
                      onChange={e => setCustomCoachTarget(e.target.value)}
                      placeholder="Özel sf"
                      style={{ width: '74px', padding: '5px 8px', fontSize: '11px', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-main)' }}
                    />
                    <button
                      type="button"
                      disabled={savingCoachAction || !customCoachTarget}
                      onClick={() => handleApplyCoachDailyTarget(parseInt(customCoachTarget, 10))}
                      style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text-main)', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
                    >
                      Uygula
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={savingCoachAction}
                    onClick={handleDismissCoach}
                    style={{ marginLeft: 'auto', padding: '6px 10px', borderRadius: '6px', border: 'none', background: 'transparent', color: 'var(--text-muted)', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Şimdilik Kalsın
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => onOpenSession(currentBook?.id)}
                    style={{ padding: '6px 12px', borderRadius: '7px', border: '1px solid color-mix(in oklab, var(--amber) 35%, transparent)', backgroundColor: 'var(--amber-bg)', color: 'var(--amber)', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    📖 Okuma Seansı Başlat
                  </button>
                  <button
                    type="button"
                    disabled={savingCoachAction}
                    onClick={handleDismissCoach}
                    style={{ padding: '6px 10px', borderRadius: '6px', border: 'none', background: 'transparent', color: 'var(--text-muted)', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Şimdilik Kalsın
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* GENİŞLETİLEBİLİR ÜÇLÜ HEDEF & TAKİP SÜRESİ FORMU */}
      {isEditingTarget && (
        <form autoComplete="off"
          onSubmit={handleSaveTarget}
          style={{
            marginTop: 0,
            padding: '12px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px'
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '3px' }}>
                GÜNLÜK SAYFA HEDEFİ
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={dailyTargetInput}
                onChange={e => setDailyTargetInput(e.target.value)}
                style={{ width: '100%', padding: '6px 8px', fontSize: '12px', fontWeight: 700, borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-main)' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '3px' }}>
                AYLIK KİTAP HEDEFİ
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={monthlyTargetInput}
                onChange={e => setMonthlyTargetInput(e.target.value)}
                style={{ width: '100%', padding: '6px 8px', fontSize: '12px', fontWeight: 700, borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-main)' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '3px' }}>
                YILLIK KİTAP HEDEFİ
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={targetInput}
                onChange={e => setTargetInput(e.target.value)}
                style={{ width: '100%', padding: '6px 8px', fontSize: '12px', fontWeight: 700, borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-main)' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '3px' }}>
                DEĞERLENDİRME SÜRESİ (GÜN)
              </label>
              <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                {[7, 14, 21, 30].map(d => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setWindowDaysInput(String(d))}
                    style={{
                      padding: '5px 7px',
                      fontSize: '11px',
                      fontWeight: 700,
                      borderRadius: '6px',
                      border: Number(windowDaysInput) === d ? '1px solid var(--border-strong)' : '1px solid var(--border)',
                      background: Number(windowDaysInput) === d ? 'var(--surface-active)' : 'var(--surface)',
                      color: Number(windowDaysInput) === d ? 'var(--text-main)' : 'var(--text-muted)',
                      cursor: 'pointer'
                    }}
                  >
                    {d}
                  </button>
                ))}
                <input
                  type="number"
                  min={3}
                  max={90}
                  value={windowDaysInput}
                  onChange={e => setWindowDaysInput(e.target.value)}
                  style={{ width: '52px', padding: '5px 6px', fontSize: '11px', fontWeight: 700, borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-main)' }}
                />
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              💡 Günde <strong>{Number(dailyTargetInput) || 0}</strong> sayfa ile ayda yaklaşık <strong>{Math.max(1, Math.round(((Number(dailyTargetInput) || 0) * 30) / 250))}</strong>, yılda <strong>{Math.max(1, Math.round(((Number(dailyTargetInput) || 0) * 365) / 250))}</strong> ortalama kitap bitirebilirsiniz.
            </span>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                onClick={() => setIsEditingTarget(false)}
                style={{ padding: '6px 12px', fontSize: '11px', fontWeight: 700, borderRadius: '6px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                İptal
              </button>
              <button
                type="submit"
                disabled={savingTarget}
                style={{ padding: '6px 14px', fontSize: '11px', fontWeight: 600, borderRadius: '6px', border: 'none', background: 'var(--primary)', color: 'var(--primary-contrast)', cursor: 'pointer' }}
              >
                {savingTarget ? 'Kaydediliyor...' : '✓ Hedefleri Kaydet'}
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
