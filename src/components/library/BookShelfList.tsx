'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  LayoutGrid,
  List,
  Plus,
  Clock,
  Settings,
  BookOpen,
  ExternalLink,
  CheckCircle2,
  ShoppingCart,
  Globe,
  ChevronDown,
  Check
} from 'lucide-react';
import BookCoverImage from '@/components/library/BookCoverImage';
import { getBookLanguageShortCode, normalizeBookLanguage } from '@/lib/book-languages';

const BookDetailModal = dynamic(() => import('@/components/modals/BookDetailModal'), { ssr: false });

export interface Book {
  id: string;
  title: string;
  author: string;
  translator?: string;
  publisher?: string;
  total_pages: number;
  current_page: number;
  status: string;
  format?: string;
  shelf_location?: string;
  words_per_page?: number;
  cover_url?: string;
  rating?: number;
  category?: string;
  language?: string;
  start_date?: string;
  finish_date?: string;
  purchased_date?: string;
  purchased_from?: string;
  purchase_price?: number;
  purchase_url?: string;
  priority?: 'high' | 'medium' | 'low';
  estimated_price?: number;
  is_family_shared?: number;
  notes?: string;
  is_lent_out?: number;
  lent_to_name?: string;
  lent_date?: string;
  stats?: {
    wpm?: number;
    hasSessionData?: boolean;
    totalDurationText?: string;
    sessionCount?: number;
    avgMinutesPerPage?: string;
  };
}

interface BookShelfProps {
  books: Book[];
  onQuickPageUpdate?: (bookId: string, newPage: number) => void;
  onOpenAddBookModal: () => void;
  onOpenAddToBuyModal?: () => void;
  onOpenMarkPurchasedModal?: (book: Book) => void;
  onOpenSessionForBook?: (bookId: string) => void;
  onToggleLent?: (bookId: string, isLent: boolean) => void;
  onUpdate?: (msg?: string) => void;
}

const PRIORITY_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2 };

export default function BookShelfList({
  books,
  onOpenAddBookModal,
  onOpenAddToBuyModal,
  onOpenMarkPurchasedModal,
  onOpenSessionForBook,
  onUpdate
}: BookShelfProps) {
  const [activeTab, setActiveTab] = useState<'reading' | 'all' | 'completed' | 'wishlist' | 'to_buy' | 'lent'>('reading');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [languageFilter, setLanguageFilter] = useState<string>('all');
  const [isLanguageMenuOpen, setIsLanguageMenuOpen] = useState(false);
  const languageMenuRef = useRef<HTMLDivElement | null>(null);
  const [selectedBookDetail, setSelectedBookDetail] = useState<Book | null>(null);
  const [hoveredBookId, setHoveredBookId] = useState<string | null>(null);

  const ownedBooks = books.filter(b => b.status !== 'to_buy');
  const readingBooks = ownedBooks.filter(b => b.status === 'reading' && !b.is_lent_out);
  const completedBooks = ownedBooks.filter(b => b.status === 'completed');
  const wishlistBooks = ownedBooks.filter(b => b.status === 'wishlist');
  const toBuyBooks = books
    .filter(b => b.status === 'to_buy')
    .sort((a, b) => (PRIORITY_ORDER[a.priority || 'medium'] ?? 1) - (PRIORITY_ORDER[b.priority || 'medium'] ?? 1));
  const lentBooks = ownedBooks.filter(b => b.is_lent_out === 1);

  const rawCurrentList = activeTab === 'all'
    ? ownedBooks
    : activeTab === 'reading'
    ? readingBooks
    : activeTab === 'completed'
    ? completedBooks
    : activeTab === 'wishlist'
    ? wishlistBooks
    : activeTab === 'to_buy'
    ? toBuyBooks
    : lentBooks;

  const languageSource = activeTab === 'to_buy' ? toBuyBooks : ownedBooks;
  const availableLanguages = Array.from(
    new Set(languageSource.map(b => normalizeBookLanguage(b.language)))
  ).sort((a, b) => {
    if (a === 'Türkçe') return -1;
    if (b === 'Türkçe') return 1;
    return a.localeCompare(b, 'tr');
  });

  const hasSelectedLanguage = languageFilter === 'all' || availableLanguages.includes(languageFilter);

  useEffect(() => {
    if (!hasSelectedLanguage) {
      setLanguageFilter('all');
    }
  }, [hasSelectedLanguage]);

  useEffect(() => {
    if (!isLanguageMenuOpen) return;

    const handleMouseDown = (event: MouseEvent) => {
      if (languageMenuRef.current && !languageMenuRef.current.contains(event.target as Node)) {
        setIsLanguageMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsLanguageMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isLanguageMenuOpen]);

  const currentList = languageFilter === 'all'
    ? rawCurrentList
    : rawCurrentList.filter(b => normalizeBookLanguage(b.language) === languageFilter);

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* 1. ÜST BAŞLIK, GÖRÜNÜM SEÇİCİ & KİTAP EKLE BUTONU */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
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
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <BookOpen size={18} color="#6366F1" />
          </div>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              Kitaplığım & Okuma Rafları
            </h2>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              Toplam {ownedBooks.length} Eser • {completedBooks.length} Tamamlandı
              {languageFilter !== 'all' ? ` • Filtre: ${languageFilter}` : ''}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: '100%' }}>
          {/* Dil Filtresi */}
          <div
            ref={languageMenuRef}
            style={{
              position: 'relative',
              display: 'inline-flex',
              alignItems: 'center',
              height: '34px',
              flexShrink: 0
            }}
          >
            <button
              type="button"
              className="library-lang-select"
              onClick={() => setIsLanguageMenuOpen(prev => !prev)}
              aria-haspopup="listbox"
              aria-expanded={isLanguageMenuOpen}
              aria-label="Dile göre filtrele"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                height: '34px',
                padding: '0 10px',
                boxSizing: 'border-box',
                backgroundColor: languageFilter === 'all' ? 'var(--surface-subtle)' : 'rgba(99, 102, 241, 0.12)',
                border: languageFilter === 'all' ? '1px solid var(--border)' : '1px solid rgba(99, 102, 241, 0.4)',
                color: languageFilter === 'all' ? 'var(--text-main)' : '#6366F1',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 700,
                whiteSpace: 'nowrap',
                cursor: 'pointer'
              }}
            >
              <Globe
                size={13}
                style={{
                  flexShrink: 0,
                  color: languageFilter === 'all' ? 'var(--text-muted)' : '#6366F1'
                }}
              />
              <span>{languageFilter === 'all' ? 'Tüm Diller' : languageFilter}</span>
              <ChevronDown
                size={13}
                style={{
                  flexShrink: 0,
                  color: languageFilter === 'all' ? 'var(--text-muted)' : '#6366F1',
                  transform: isLanguageMenuOpen ? 'rotate(180deg)' : 'none',
                  transition: 'transform 0.15s ease'
                }}
              />
            </button>

            {isLanguageMenuOpen && (
              <div
                role="listbox"
                aria-label="Dil seçenekleri"
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 6px)',
                  left: 0,
                  minWidth: '150px',
                  zIndex: 40,
                  backgroundColor: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '4px',
                  boxShadow: '0 10px 24px rgba(0, 0, 0, 0.12)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '2px'
                }}
              >
                {[
                  { value: 'all', label: 'Tüm Diller' },
                  ...availableLanguages.map(lang => ({ value: lang, label: lang }))
                ].map(opt => {
                  const isSelected = languageFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        setLanguageFilter(opt.value);
                        setIsLanguageMenuOpen(false);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        width: '100%',
                        padding: '7px 10px',
                        borderRadius: '7px',
                        border: 'none',
                        backgroundColor: isSelected ? 'rgba(99, 102, 241, 0.1)' : 'transparent',
                        color: isSelected ? '#6366F1' : 'var(--text-main)',
                        fontSize: '12px',
                        fontWeight: isSelected ? 700 : 500,
                        textAlign: 'left',
                        whiteSpace: 'nowrap',
                        cursor: 'pointer'
                      }}
                    >
                      <span>{opt.label}</span>
                      {isSelected && <Check size={13} style={{ flexShrink: 0 }} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Görünüm Değiştirici: Izgara (⊞) vs Liste (☰) */}
          <div
            role="group"
            aria-label="Görünüm modu"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              height: '34px',
              boxSizing: 'border-box',
              backgroundColor: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              borderRadius: '8px',
              padding: '2px',
              flexShrink: 0
            }}
          >
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Izgara görünümü"
              aria-pressed={viewMode === 'grid'}
              style={{
                background: viewMode === 'grid' ? 'var(--surface)' : 'transparent',
                border: 'none',
                color: viewMode === 'grid' ? '#6366F1' : 'var(--text-muted)',
                height: '100%',
                padding: '0 8px',
                borderRadius: '6px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '4px',
                fontSize: '11px',
                fontWeight: 700,
                boxShadow: viewMode === 'grid' ? '0 1px 4px rgba(0,0,0,0.1)' : 'none',
                transition: 'all 0.15s ease'
              }}
              title="Kapak Izgarası (Vitrin)"
            >
              <LayoutGrid size={14} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="Liste görünümü"
              aria-pressed={viewMode === 'list'}
              style={{
                background: viewMode === 'list' ? 'var(--surface)' : 'transparent',
                border: 'none',
                color: viewMode === 'list' ? '#6366F1' : 'var(--text-muted)',
                height: '100%',
                padding: '0 8px',
                borderRadius: '6px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '4px',
                fontSize: '11px',
                fontWeight: 700,
                boxShadow: viewMode === 'list' ? '0 1px 4px rgba(0,0,0,0.1)' : 'none',
                transition: 'all 0.15s ease'
              }}
              title="Detaylı Liste"
            >
              <List size={14} />
            </button>
          </div>

          {/* Hızlı Alınacak Ekle Butonu */}
          {onOpenAddToBuyModal && (
            <button
              type="button"
              onClick={onOpenAddToBuyModal}
              style={{
                height: '34px',
                boxSizing: 'border-box',
                flexShrink: 0,
                padding: '0 11px',
                fontSize: '12px',
                fontWeight: activeTab === 'to_buy' ? 800 : 700,
                background: activeTab === 'to_buy'
                  ? 'linear-gradient(135deg, #0EA5E9 0%, #6366F1 100%)'
                  : 'var(--surface-subtle)',
                border: activeTab === 'to_buy' ? '1px solid transparent' : '1px solid var(--border)',
                color: activeTab === 'to_buy' ? '#ffffff' : 'var(--text-main)',
                boxShadow: activeTab === 'to_buy' ? '0 4px 12px rgba(14, 165, 233, 0.25)' : 'none',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                borderRadius: '8px',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                maxWidth: '100%'
              }}
            >
              <ShoppingCart size={14} />
              <span>Alınacak Ekle</span>
            </button>
          )}

          {/* Yeni Kitap Ekle Butonu */}
          <button
            type="button"
            onClick={onOpenAddBookModal}
            style={{
              width: 'auto',
              marginTop: 0,
              height: '34px',
              boxSizing: 'border-box',
              flexShrink: 0,
              padding: '0 12px',
              fontSize: '12px',
              fontWeight: activeTab === 'to_buy' ? 700 : 800,
              background: activeTab === 'to_buy'
                ? 'var(--surface-subtle)'
                : 'linear-gradient(135deg, #6366F1 0%, #4F46E5 100%)',
              boxShadow: activeTab === 'to_buy' ? 'none' : '0 4px 12px rgba(99, 102, 241, 0.25)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
              borderRadius: '8px',
              border: activeTab === 'to_buy' ? '1px solid var(--border)' : '1px solid transparent',
              color: activeTab === 'to_buy' ? 'var(--text-main)' : '#ffffff',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              maxWidth: '100%'
            }}
          >
            <Plus size={14} />
            <span>Kitap Ekle / Tara</span>
          </button>
        </div>
      </div>

      {/* 2. RAF FİLTRE SEKME BARİ (YATAY KAYDIRILABİLİR TOUCH-FRIENDLY HAPLAR) */}
      <div
        className="no-scrollbar"
        style={{
          display: 'flex',
          gap: '6px',
          overflowX: 'auto',
          padding: '4px',
          backgroundColor: 'var(--surface-subtle)',
          borderRadius: 'var(--radius-md)',
          border: '1px solid var(--border)',
          WebkitOverflowScrolling: 'touch'
        }}
      >
        {(
          [
            { id: 'reading', label: '📖 Okunuyor', count: readingBooks.length, color: '#6366F1' },
            { id: 'all', label: '📚 Tümü', count: ownedBooks.length, color: 'var(--text-main)' },
            { id: 'completed', label: '🏆 Tamamlandı', count: completedBooks.length, color: '#10B981' },
            { id: 'wishlist', label: '📌 Okunacak', count: wishlistBooks.length, color: '#F59E0B' },
            { id: 'to_buy', label: '🛒 Alınacaklar', count: toBuyBooks.length, color: '#0EA5E9' },
            { id: 'lent', label: '🤝 Emanet', count: lentBooks.length, color: '#EC4899' }
          ] as const
        ).map(tab => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                flex: '1 0 auto',
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: isSelected ? 800 : 600,
                borderRadius: '6px',
                border: 'none',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                backgroundColor: isSelected ? 'var(--surface)' : 'transparent',
                color: isSelected ? tab.color : 'var(--text-muted)',
                boxShadow: isSelected ? '0 2px 6px rgba(0,0,0,0.08)' : 'none',
                transition: 'all 0.15s ease',
                display: 'flex',
                alignItems: 'center',
                gap: '5px'
              }}
            >
              <span>{tab.label}</span>
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 800,
                  padding: '1px 5px',
                  borderRadius: '10px',
                  backgroundColor: isSelected ? 'rgba(99, 102, 241, 0.12)' : 'var(--surface)',
                  color: isSelected ? tab.color : 'var(--text-muted)'
                }}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* 3. KİTAP LİSTESİ VEYA IZGARA GÖRÜNÜMÜ */}
      {(!Array.isArray(currentList) || currentList.length === 0) ? (
        <div
          style={{
            textAlign: 'center',
            padding: '36px 16px',
            background: 'var(--surface-subtle)',
            borderRadius: 'var(--radius-lg)',
            border: '1px dashed var(--border)'
          }}
        >
          <div style={{ fontSize: '36px', marginBottom: '8px' }}>{activeTab === 'to_buy' ? '🛒' : '📚'}</div>
          <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-main)' }}>
            {activeTab === 'to_buy' ? 'Alınacaklar Listeniz Henüz Boş' : 'Bu Rafta Henüz Kitap Bulunmuyor'}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: '16px', maxWidth: '360px', margin: '4px auto 16px' }}>
            {activeTab === 'to_buy'
              ? 'Satış linkini yapıştırarak veya yalnızca kitap ve yazar adını yazarak alınacak kitaplarınızı ekleyebilirsiniz.'
              : 'ISBN barkodunu okutarak veya başlık aramasıyla kütüphanenize yeni eserler ekleyebilirsiniz.'}
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={activeTab === 'to_buy' && onOpenAddToBuyModal ? onOpenAddToBuyModal : onOpenAddBookModal}
            style={{
              padding: '8px 18px',
              fontSize: '12px',
              fontWeight: 800,
              background: activeTab === 'to_buy'
                ? 'linear-gradient(135deg, #0EA5E9 0%, #6366F1 100%)'
                : 'linear-gradient(135deg, #6366F1 0%, #4F46E5 100%)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              borderRadius: '8px'
            }}
          >
            <Plus size={14} />
            <span>{activeTab === 'to_buy' ? 'Alınacak Kitap Ekle' : 'Kitap Ekle / Tara'}</span>
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        /* ------------------ A. IZGARA GÖRÜNÜMÜ (LITERAL.CLUB & APPLE BOOKS VİTRİNİ) ------------------ */
        <div className="library-book-grid">
          {currentList.map(book => {
            const percent = book.total_pages > 0
              ? Math.min(100, Math.round((book.current_page / book.total_pages) * 100))
              : 0;
            const isHovered = hoveredBookId === book.id;

            return (
              <div
                key={book.id}
                onMouseEnter={() => setHoveredBookId(book.id)}
                onMouseLeave={() => setHoveredBookId(null)}
                onClick={() => setSelectedBookDetail(book)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  cursor: 'pointer',
                  position: 'relative',
                  transition: 'transform 0.2s ease',
                  transform: isHovered ? 'translateY(-3px)' : 'none'
                }}
              >
                {/* Kitap Kapağı Konteyneri (Aspect Ratio 2/3) */}
                <div
                  style={{
                    width: '100%',
                    aspectRatio: '2/3',
                    borderRadius: '8px',
                    overflow: 'hidden',
                    position: 'relative',
                    backgroundColor: 'var(--surface-subtle)',
                    border: '1px solid var(--border)',
                    boxShadow: isHovered
                      ? '0 10px 24px rgba(0, 0, 0, 0.22), 0 3px 8px rgba(0, 0, 0, 0.12)'
                      : '0 4px 10px rgba(0, 0, 0, 0.1)',
                    transition: 'all 0.2s ease'
                  }}
                >
                  <BookCoverImage
                    src={book.cover_url}
                    alt={book.title}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      transition: 'transform 0.3s ease',
                      transform: isHovered ? 'scale(1.04)' : 'none'
                    }}
                    fallback={
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          background: 'linear-gradient(135deg, #4338CA 0%, #6366F1 50%, #8B5CF6 100%)',
                          color: '#ffffff',
                          padding: '14px',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between'
                        }}
                      >
                        <div style={{ fontSize: '20px' }}>📖</div>
                        <div>
                          <div style={{ fontSize: '12px', fontWeight: 800, lineHeight: '1.25' }}>
                            {book.title}
                          </div>
                          <div style={{ fontSize: '10px', color: 'rgba(255, 255, 255, 0.8)', marginTop: '4px' }}>
                            {book.author}
                          </div>
                        </div>
                      </div>
                    }
                  />

                  {/* İlerleme Çubuğu (Kapağın en alt kenarında) */}
                  {book.status !== 'wishlist' && book.status !== 'to_buy' && (
                    <div
                      style={{
                        position: 'absolute',
                        bottom: 0,
                        left: 0,
                        right: 0,
                        height: '4px',
                        backgroundColor: 'rgba(0, 0, 0, 0.35)',
                        zIndex: 2
                      }}
                    >
                      <div
                        style={{
                          width: `${percent}%`,
                          height: '100%',
                          backgroundColor: percent === 100 ? '#10B981' : '#6366F1'
                        }}
                      />
                    </div>
                  )}

                  {/* Dil Rozeti (Yabancı Dil Kitapları İçin Sağ Üst Köşe) */}
                  {normalizeBookLanguage(book.language) !== 'Türkçe' && (
                    <span
                      title={`Kitap Dili: ${normalizeBookLanguage(book.language)}`}
                      style={{
                        position: 'absolute',
                        top: '6px',
                        right: '6px',
                        zIndex: 3,
                        fontSize: '9px',
                        fontWeight: 800,
                        backgroundColor: 'rgba(15, 23, 42, 0.85)',
                        color: '#E0E7FF',
                        border: '1px solid rgba(99, 102, 241, 0.45)',
                        padding: '2px 5px',
                        borderRadius: '4px',
                        backdropFilter: 'blur(4px)',
                        letterSpacing: '0.4px'
                      }}
                    >
                      {getBookLanguageShortCode(book.language)}
                    </span>
                  )}

                  {/* Rozetler (Emanet / Tamamlandı / Format) */}
                  <div
                    style={{
                      position: 'absolute',
                      top: '6px',
                      left: '6px',
                      zIndex: 3,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px'
                    }}
                  >
                    {book.is_lent_out === 1 ? (
                      <span
                        style={{
                          fontSize: '9px',
                          fontWeight: 800,
                          backgroundColor: 'rgba(245, 158, 11, 0.9)',
                          color: '#000000',
                          padding: '2px 5px',
                          borderRadius: '4px',
                          backdropFilter: 'blur(4px)'
                        }}
                      >
                        🤝 Emanet
                      </span>
                    ) : book.status === 'completed' ? (
                      <span
                        style={{
                          fontSize: '9px',
                          fontWeight: 800,
                          backgroundColor: 'rgba(16, 185, 129, 0.9)',
                          color: '#ffffff',
                          padding: '2px 5px',
                          borderRadius: '4px',
                          backdropFilter: 'blur(4px)'
                        }}
                      >
                        ✓ Bitti
                      </span>
                    ) : null}
                  </div>

                  {/* Masaüstü Hover Overlay Aksiyonları */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      backgroundColor: 'rgba(0, 0, 0, 0.65)',
                      backdropFilter: 'blur(3px)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      padding: '12px',
                      opacity: isHovered ? 1 : 0,
                      pointerEvents: isHovered ? 'auto' : 'none',
                      transition: 'opacity 0.2s ease',
                      zIndex: 4
                    }}
                  >
                    {book.status === 'reading' && !book.is_lent_out && (
                      <button
                        type="button"
                        onClick={() => onOpenSessionForBook && onOpenSessionForBook(book.id)}
                        style={{
                          width: '100%',
                          padding: '6px 10px',
                          fontSize: '11px',
                          fontWeight: 800,
                          backgroundColor: '#6366F1',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '5px',
                          boxShadow: '0 2px 8px rgba(99, 102, 241, 0.4)'
                        }}
                      >
                        <Clock size={12} />
                        <span>Seans Ekle</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setSelectedBookDetail(book)}
                      style={{
                        width: '100%',
                        padding: '6px 10px',
                        fontSize: '11px',
                        fontWeight: 700,
                        backgroundColor: 'rgba(255, 255, 255, 0.9)',
                        color: '#111827',
                        border: 'none',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '5px'
                      }}
                    >
                      <Settings size={12} />
                      <span>Detay & Not</span>
                    </button>
                  </div>
                </div>

                {/* Kapak Altı Bilgiler */}
                <div>
                  <h4
                    style={{
                      fontSize: '13px',
                      fontWeight: 800,
                      margin: 0,
                      color: 'var(--text-main)',
                      lineHeight: '1.25',
                      display: '-webkit-box',
                      WebkitLineClamp: 1,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden'
                    }}
                    title={book.title}
                  >
                    {book.title}
                  </h4>
                  <div
                    style={{
                      fontSize: '11px',
                      color: 'var(--text-muted)',
                      marginTop: '2px',
                      display: '-webkit-box',
                      WebkitLineClamp: 1,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden'
                    }}
                  >
                    {book.author}
                  </div>

                  {/* İlerleme Yüzdesi ve Sayfa */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '10px',
                      color: 'var(--text-muted)',
                      marginTop: '4px'
                    }}
                  >
                    {book.status === 'to_buy' ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', width: '100%' }} onClick={e => e.stopPropagation()}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px' }}>
                          <span style={{
                            color: book.priority === 'high' ? '#EF4444' : book.priority === 'low' ? 'var(--text-muted)' : '#F59E0B',
                            fontWeight: 800
                          }}>
                            {book.priority === 'high' ? '🔴 Yüksek' : book.priority === 'low' ? '⚪ Düşük' : '🟡 Orta'}
                          </span>
                          {typeof book.estimated_price === 'number' && book.estimated_price > 0 && (
                            <span className="tabular-nums" style={{ fontWeight: 700, color: '#38BDF8' }}>
                              ~{book.estimated_price.toLocaleString('tr-TR')} ₺
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                          {book.purchase_url && (
                            <a
                              href={book.purchase_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                                padding: '3px 6px',
                                borderRadius: '5px',
                                border: '1px solid rgba(14, 165, 233, 0.35)',
                                backgroundColor: 'rgba(14, 165, 233, 0.1)',
                                color: '#38BDF8',
                                fontSize: '10px',
                                fontWeight: 700,
                                textDecoration: 'none'
                              }}
                            >
                              <ExternalLink size={10} />
                              Link
                            </a>
                          )}
                          {onOpenMarkPurchasedModal && (
                            <button
                              type="button"
                              onClick={() => onOpenMarkPurchasedModal(book)}
                              style={{
                                flex: 1,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '3px',
                                padding: '3px 6px',
                                borderRadius: '5px',
                                border: '1px solid rgba(16, 185, 129, 0.35)',
                                backgroundColor: 'rgba(16, 185, 129, 0.12)',
                                color: '#10B981',
                                fontSize: '10px',
                                fontWeight: 800,
                                cursor: 'pointer'
                              }}
                            >
                              <CheckCircle2 size={10} />
                              Alındı
                            </button>
                          )}
                        </div>
                      </div>
                    ) : book.status === 'wishlist' ? (
                      <span style={{ color: '#F59E0B', fontWeight: 700 }}>📌 İstek Listesi</span>
                    ) : (
                      <>
                        <span className="tabular-nums">
                          {book.current_page}/{book.total_pages} sf
                        </span>
                        <span className="tabular-nums" style={{ fontWeight: 800, color: percent === 100 ? '#10B981' : '#6366F1' }}>
                          %{percent}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* ------------------ B. DETAYLI LİSTE GÖRÜNÜMÜ ------------------ */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {currentList.map(book => {
            const percent = book.total_pages > 0
              ? Math.min(100, Math.round((book.current_page / book.total_pages) * 100))
              : 0;
            const formatLabel = book.format === 'ebook' ? 'Kindle' : book.format === 'audiobook' ? 'Sesli' : 'Fiziki';

            return (
              <div
                key={book.id}
                onClick={() => setSelectedBookDetail(book)}
                style={{
                  padding: '12px 14px',
                  backgroundColor: book.is_lent_out ? 'rgba(245, 158, 11, 0.08)' : 'var(--surface-subtle)',
                  borderRadius: 'var(--radius-md)',
                  border: book.is_lent_out ? '1px solid rgba(245, 158, 11, 0.3)' : '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  cursor: 'pointer',
                  transition: 'background 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center', minWidth: 0, flex: 1 }}>
                    <BookCoverImage
                      src={book.cover_url}
                      alt={book.title}
                      style={{ width: '36px', height: '52px', objectFit: 'cover', borderRadius: '4px', flexShrink: 0, boxShadow: '0 2px 6px rgba(0,0,0,0.1)' }}
                      fallback={
                        <div
                          style={{
                            width: '36px',
                            height: '52px',
                            borderRadius: '4px',
                            background: 'linear-gradient(135deg, #6366F1 0%, #8B5CF6 100%)',
                            color: '#fff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '18px',
                            flexShrink: 0
                          }}
                        >
                          📖
                        </div>
                      }
                    />

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 800, fontSize: '13px', color: 'var(--text-main)', lineHeight: '1.25' }}>
                        {book.title}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px', flexWrap: 'wrap' }}>
                        <span>{book.author}</span>
                        <span>•</span>
                        <span style={{ backgroundColor: 'var(--surface)', padding: '1px 5px', borderRadius: '4px', border: '1px solid var(--border)' }}>
                          {formatLabel}
                        </span>
                        {normalizeBookLanguage(book.language) !== 'Türkçe' && (
                          <span
                            style={{
                              backgroundColor: 'rgba(99, 102, 241, 0.12)',
                              color: '#6366F1',
                              fontWeight: 700,
                              padding: '1px 6px',
                              borderRadius: '4px',
                              border: '1px solid rgba(99, 102, 241, 0.25)'
                            }}
                          >
                            🌐 {normalizeBookLanguage(book.language)}
                          </span>
                        )}
                        {book.shelf_location && (
                          <span style={{ color: 'var(--text-muted)' }}>📍 {book.shelf_location}</span>
                        )}
                        {book.rating && (
                          <span style={{ color: '#F59E0B', fontWeight: 800 }}>★ {book.rating}/5</span>
                        )}
                        {book.stats?.wpm ? (
                          <span style={{ color: '#6366F1', fontWeight: 700, backgroundColor: 'rgba(99, 102, 241, 0.1)', padding: '1px 5px', borderRadius: '4px' }}>
                            ⚡ {book.stats.wpm} WPM
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div style={{ flexShrink: 0 }}>
                    {book.is_lent_out ? (
                      <span style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#D97706', fontSize: '10px', fontWeight: 800, padding: '2px 8px', borderRadius: 'var(--radius-full)' }}>
                        🤝 Emanet
                      </span>
                    ) : book.status === 'completed' ? (
                      <span style={{ fontSize: '10px', background: 'rgba(16, 185, 129, 0.15)', color: '#10B981', fontWeight: 800, padding: '2px 8px', borderRadius: 'var(--radius-full)' }}>
                        ✓ Bitti
                      </span>
                    ) : book.status === 'to_buy' ? (
                      <span style={{
                        fontSize: '10px',
                        background: book.priority === 'high' ? 'rgba(239, 68, 68, 0.15)' : book.priority === 'low' ? 'var(--surface)' : 'rgba(245, 158, 11, 0.15)',
                        color: book.priority === 'high' ? '#EF4444' : book.priority === 'low' ? 'var(--text-muted)' : '#F59E0B',
                        fontWeight: 800,
                        padding: '2px 8px',
                        borderRadius: 'var(--radius-full)'
                      }}>
                        {book.priority === 'high' ? '🔴 Yüksek' : book.priority === 'low' ? '⚪ Düşük' : '🟡 Orta'}
                      </span>
                    ) : book.status === 'wishlist' ? (
                      <span style={{ fontSize: '10px', background: 'rgba(245, 158, 11, 0.15)', color: '#F59E0B', fontWeight: 800, padding: '2px 8px', borderRadius: 'var(--radius-full)' }}>
                        📌 Okunacak
                      </span>
                    ) : (
                      <span className="tabular-nums" style={{ fontSize: '12px', fontWeight: 800, color: '#10B981' }}>
                        %{percent}
                      </span>
                    )}
                  </div>
                </div>

                {/* İlerleme Çubuğu */}
                {book.status !== 'wishlist' && book.status !== 'to_buy' && (
                  <div style={{ height: '5px', backgroundColor: 'rgba(99, 102, 241, 0.15)', borderRadius: '999px', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${percent}%`,
                        height: '100%',
                        backgroundColor: percent === 100 ? '#10B981' : '#6366F1',
                        borderRadius: '999px'
                      }}
                    />
                  </div>
                )}

                {/* Aksiyon Satırı */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', gap: '8px', flexWrap: 'wrap' }} onClick={e => e.stopPropagation()}>
                  {book.status === 'to_buy' ? (
                    <span style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      {typeof book.estimated_price === 'number' && book.estimated_price > 0 && (
                        <strong className="tabular-nums" style={{ color: '#38BDF8' }}>
                          ~{book.estimated_price.toLocaleString('tr-TR')} ₺
                        </strong>
                      )}
                      {book.purchased_from && <span>🏪 {book.purchased_from}</span>}
                      {book.notes && <span style={{ opacity: 0.85 }}>• {book.notes}</span>}
                    </span>
                  ) : (
                    <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {book.current_page} / {book.total_pages} sayfa
                    </span>
                  )}

                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    {book.status === 'to_buy' && book.purchase_url && (
                      <a
                        href={book.purchase_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          height: '28px',
                          padding: '4px 10px',
                          fontSize: '11px',
                          fontWeight: 700,
                          backgroundColor: 'rgba(14, 165, 233, 0.1)',
                          color: '#38BDF8',
                          border: '1px solid rgba(14, 165, 233, 0.35)',
                          borderRadius: '6px',
                          textDecoration: 'none',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        <ExternalLink size={12} />
                        Satış Linki
                      </a>
                    )}
                    {book.status === 'to_buy' && onOpenMarkPurchasedModal && (
                      <button
                        type="button"
                        onClick={() => onOpenMarkPurchasedModal(book)}
                        style={{
                          height: '28px',
                          padding: '4px 10px',
                          fontSize: '11px',
                          fontWeight: 800,
                          backgroundColor: 'rgba(16, 185, 129, 0.12)',
                          color: '#10B981',
                          border: '1px solid rgba(16, 185, 129, 0.35)',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        <CheckCircle2 size={12} />
                        Satın Alındı
                      </button>
                    )}
                    {book.status === 'reading' && !book.is_lent_out && (
                      <button
                        type="button"
                        onClick={() => onOpenSessionForBook && onOpenSessionForBook(book.id)}
                        style={{
                          height: '28px',
                          padding: '4px 10px',
                          fontSize: '11px',
                          fontWeight: 700,
                          backgroundColor: 'rgba(99, 102, 241, 0.1)',
                          color: '#6366F1',
                          border: '1px solid rgba(99, 102, 241, 0.3)',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        <Clock size={11} />
                        <span>Seans Ekle</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setSelectedBookDetail(book)}
                      style={{
                        height: '28px',
                        padding: '4px 8px',
                        fontSize: '11px',
                        fontWeight: 700,
                        backgroundColor: 'var(--surface)',
                        color: 'var(--text-main)',
                        border: '1px solid var(--border)',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <Settings size={11} />
                      <span>Detay</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Kitap Detay Modalı */}
      {selectedBookDetail && (
        <BookDetailModal
          isOpen={Boolean(selectedBookDetail)}
          book={books.find(b => b.id === selectedBookDetail.id) || selectedBookDetail}
          onClose={() => setSelectedBookDetail(null)}
          onOpenSession={(bId) => onOpenSessionForBook && onOpenSessionForBook(bId)}
          onOpenMarkPurchased={onOpenMarkPurchasedModal}
          onSuccess={(msg) => {
            window.dispatchEvent(new CustomEvent('singularity-refresh'));
            if (onUpdate) onUpdate(msg);
          }}
        />
      )}
    </div>
  );
}
