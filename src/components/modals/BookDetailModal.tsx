'use client';
import { useState, useEffect, useMemo, useRef } from 'react';
import ModalShell from '@/components/ui/ModalShell';
import { BOOK_CATEGORIES, sortCategoriesInTurkish } from '@/lib/book-categories';
import { BOOK_LANGUAGES, normalizeBookLanguage } from '@/lib/book-languages';
import PageCalibrationModal from '@/components/modals/PageCalibrationModal';
import BookCoverImage from '@/components/library/BookCoverImage';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import { compressImageIfNeeded } from '@/lib/image-compression';

interface Book {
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

interface BookDetailModalProps {
  isOpen: boolean;
  book: Book | null;
  onClose: () => void;
  onSuccess: (msg?: string) => void;
  onOpenSession?: (bookId: string) => void;
  onOpenMarkPurchased?: (book: Book) => void;
}

export default function BookDetailModal({ isOpen, book, onClose, onSuccess, onOpenSession, onOpenMarkPurchased }: BookDetailModalProps) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [publisher, setPublisher] = useState('');
  const [category, setCategory] = useState('Kişisel Gelişim');
  const [language, setLanguage] = useState('Türkçe');
  const [status, setStatus] = useState('reading');
  const [format, setFormat] = useState('physical');
  const [shelfLocation, setShelfLocation] = useState('');
  const [bookmarks, setBookmarks] = useState<Array<{ id: string; page_number: number; title: string; note?: string | null }>>([]);
  const [bmPage, setBmPage] = useState('');
  const [bmTitle, setBmTitle] = useState('');

  useEffect(() => {
    if (!isOpen || !book?.id) return;
    fetch(`/api/library/bookmarks?book_id=${encodeURIComponent(book.id)}`)
      .then(r => r.json())
      .then(j => {
        if (j.success && Array.isArray(j.data)) setBookmarks(j.data);
      })
      .catch(() => {});
  }, [isOpen, book?.id]);
  const [totalPages, setTotalPages] = useState<number | ''>(200);
  const [currentPage, setCurrentPage] = useState<number | ''>(0);
  const [wordsPerPage, setWordsPerPage] = useState<number | ''>(250);
  const [isCalibrationOpen, setIsCalibrationOpen] = useState(false);
  const [rating, setRating] = useState<number>(5);
  const [coverUrl, setCoverUrl] = useState('');
  const [purchasedFrom, setPurchasedFrom] = useState('');
  const [purchasePrice, setPurchasePrice] = useState<number | ''>('');
  const [purchasedDate, setPurchasedDate] = useState('');
  const [purchaseUrl, setPurchaseUrl] = useState('');
  const [priority, setPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [estimatedPrice, setEstimatedPrice] = useState<number | ''>('');
  const [startDate, setStartDate] = useState('');
  const [finishDate, setFinishDate] = useState('');
  const [notes, setNotes] = useState('');
  const [isLentOut, setIsLentOut] = useState(false);
  const [lentToName, setLentToName] = useState('');
  const [lentDate, setLentDate] = useState('');
  
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const categoriesList = useMemo(() => {
    const base = [...BOOK_CATEGORIES];
    if (category && !base.includes(category)) {
      base.push(category);
    }
    return sortCategoriesInTurkish(base);
  }, [category]);

  const syncedBookIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      syncedBookIdRef.current = null;
      return;
    }
    if (book && syncedBookIdRef.current !== book.id) {
      syncedBookIdRef.current = book.id;
      setTitle(book.title || '');
      setAuthor(book.author || '');
      setPublisher(book.publisher || '');
      setCategory(book.category || 'Kişisel Gelişim');
      setLanguage(normalizeBookLanguage(book.language));
      setStatus(book.status || 'reading');
      setFormat(book.format || 'physical');
      setShelfLocation(book.shelf_location || '');
      setTotalPages(book.total_pages ?? 200);
      setCurrentPage(book.current_page ?? 0);
      setWordsPerPage(book.words_per_page ?? 250);
      setRating(book.rating ?? 5);
      setCoverUrl(book.cover_url || '');
      setPurchasedFrom(book.purchased_from || '');
      setPurchasePrice(book.purchase_price ?? '');
      setPurchasedDate(book.purchased_date || '');
      setPurchaseUrl(book.purchase_url || '');
      setPriority(book.priority || 'medium');
      setEstimatedPrice(book.estimated_price ?? '');
      setStartDate(book.start_date || '');
      setFinishDate(book.finish_date || '');
      setNotes(book.notes || '');
      setIsLentOut(Boolean(book.is_lent_out));
      setLentToName(book.lent_to_name || '');
      setLentDate(book.lent_date || getTodayTurkeyDate());
      setConfirmDelete(false);
      setErrorMsg(null);
    }
  }, [isOpen, book]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && !isCalibrationOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isCalibrationOpen, onClose]);

  if (!isOpen || !book) return null;

  const effectiveWpm = book.stats?.wpm || 220;
  const effectiveWpp = Number(wordsPerPage) > 0 ? Number(wordsPerPage) : (book.words_per_page || 250);
  const dynamicAvgMinutesPerPage = (effectiveWpp / effectiveWpm).toFixed(1);
  const hasSessions = (book.stats?.sessionCount || 0) > 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Kitap başlığı boş olamaz.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_details',
          book_id: book.id,
          title: title.trim(),
          author: author.trim(),
          publisher: publisher.trim(),
          category,
          language,
          status,
          format,
          shelf_location: shelfLocation.trim() || '',
          total_pages: Number(totalPages) || 0,
          current_page: Number(currentPage) || 0,
          words_per_page: wordsPerPage !== '' ? Number(wordsPerPage) : 250,
          rating,
          cover_url: coverUrl.trim(),
          purchased_from: purchasedFrom.trim(),
          purchase_price: purchasePrice !== '' ? Number(purchasePrice) : null,
          purchased_date: purchasedDate || null,
          purchase_url: purchaseUrl.trim() || null,
          priority,
          estimated_price: estimatedPrice !== '' ? Number(estimatedPrice) : null,
          start_date: startDate || null,
          finish_date: finishDate || null,
          notes: notes.trim(),
          is_lent_out: isLentOut ? 1 : 0,
          lent_to_name: isLentOut ? lentToName.trim() : null,
          lent_date: isLentOut ? (lentDate || getTodayTurkeyDate()) : null
        })
      });

      const json = await res.json();

      if (json.success) {
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
        onSuccess(json.message);
        onClose();
      } else {
        setErrorMsg(json.error || 'Kaydetme başarısız oldu.');
      }
    } catch {
      setErrorMsg('Bir sunucu hatası oluştu.');
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingCover(true);
    setErrorMsg(null);

    try {
      const processedFile = await compressImageIfNeeded(file, {
        maxDimension: 1024,
        quality: 0.78,
        skipIfSmallerThanBytes: 0,
        onlyIfSmaller: false,
        outputFileName: 'cover.jpg',
      });
      const formData = new FormData();
      formData.append('file', processedFile);
      formData.append('book_id', book.id);

      const res = await fetch('/api/library/upload-cover', {
        method: 'POST',
        body: formData
      });
      const json = await res.json();
      if (json.success && json.url) {
        setCoverUrl(json.url);
      } else {
        setErrorMsg(json.error || 'Fotoğraf yükleme başarısız.');
      }
    } catch {
      setErrorMsg('Fotoğraf yüklenirken bir hata oluştu.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleDeleteBook = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/library?id=${book.id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        setConfirmDelete(false);
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
        onSuccess(json.message);
        onClose();
      } else {
        setErrorMsg(json.error || 'Silme işlemi başarısız.');
      }
    } catch {
      setErrorMsg('Silme hatası.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <ModalShell
        isOpen={isOpen}
        onClose={onClose}
        ariaLabel={book?.title ? `${book.title} Kitap Detayı` : 'Kitap Detayı'}
        contentStyle={{ maxWidth: '540px', maxHeight: '90vh', overflowY: 'auto' }}
      >
        <div className="sheet-handle"></div>

        {/* Üst Bilgi & Kapak Resmi Bölümü */}
        <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start', marginBottom: '16px' }}>
          <label style={{ cursor: 'pointer', position: 'relative', flexShrink: 0 }} title="Kapak Fotoğrafı Yükle">
            <input
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleFileUpload}
              disabled={uploadingCover}
            />
            {coverUrl ? (
              <div style={{ position: 'relative' }}>
                <BookCoverImage
                  src={coverUrl}
                  alt={title}
                  eager
                  style={{
                    width: '76px', height: '106px', objectFit: 'cover',
                    borderRadius: '8px', boxShadow: '0 4px 12px rgba(0,0,0,0.15)', display: 'block'
                  }}
                  fallback={
                    <div style={{
                      width: '76px', height: '106px', borderRadius: '8px',
                      background: 'var(--primary)', color: 'var(--primary-contrast)',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.15)', gap: '4px'
                    }}>
                      <span style={{ fontSize: '28px' }}>📖</span>
                    </div>
                  }
                />
                <div style={{
                  position: 'absolute', bottom: '4px', right: '4px', background: 'rgba(0,0,0,0.6)',
                  color: 'white', fontSize: '10px', padding: '2px 5px', borderRadius: '4px', fontWeight: 700
                }}>
                  📷 Değiştir
                </div>
              </div>
            ) : (
              <div style={{
                width: '76px', height: '106px', borderRadius: '8px',
                background: 'var(--primary)', color: 'var(--primary-contrast)',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                boxShadow: '0 4px 12px rgba(0,0,0,0.15)', gap: '4px'
              }}>
                <span style={{ fontSize: '28px' }}>📖</span>
                <span style={{ fontSize: '10px', fontWeight: 700, background: 'rgba(0,0,0,0.2)', padding: '2px 6px', borderRadius: '4px' }}>
                  {uploadingCover ? 'Yükleniyor...' : '📷 Yükle'}
                </span>
              </div>
            )}
          </label>

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '18px', fontWeight: 900, color: 'var(--text-main)', lineHeight: '1.2' }}>
              {title || book.title}
            </div>
            <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '2px', fontWeight: 600 }}>
              {author || book.author}
            </div>

            {/* Cihazdan Görsel Yükle / Kaldır Butonları */}
            <div style={{ marginTop: '8px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <label style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                background: 'var(--indigo-bg)', color: 'var(--indigo)', border: '1px solid color-mix(in oklab, var(--indigo) 30%, transparent)',
                padding: '4px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 700,
                cursor: 'pointer'
              }}>
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handleFileUpload}
                  disabled={uploadingCover}
                />
                <span>📷 {uploadingCover ? 'Fotoğraf Yükleniyor...' : coverUrl ? 'Fotoğrafı Değiştir' : 'Cihazdan Fotoğraf Seç'}</span>
              </label>

              {coverUrl && (
                <button
                  type="button"
                  onClick={() => setCoverUrl('')}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: '4px',
                    background: 'var(--rose-bg)', color: 'var(--rose)', border: '1px solid color-mix(in oklab, var(--rose) 35%, transparent)',
                    padding: '4px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 700,
                    cursor: 'pointer'
                  }}
                  title="Kapak Fotoğrafını Kaldır"
                >
                  <span>🗑️ Kaldır</span>
                </button>
              )}
            </div>

            {/* Skorlama Yıldızları */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '8px' }}>
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  style={{
                    background: 'none', border: 'none', cursor: 'pointer',
                    fontSize: '18px', padding: '0 2px', transition: 'transform 0.1s'
                  }}
                  title={`${star} Yıldız`}
                >
                  {star <= rating ? '⭐' : '☆'}
                </button>
              ))}
              <span style={{ fontSize: '11px', fontWeight: 800, color: '#D97706', marginLeft: '4px' }}>
                ({rating}/5)
              </span>
            </div>
          </div>

          {confirmDelete ? (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
              <button
                type="button"
                onClick={handleDeleteBook}
                disabled={deleting}
                style={{ background: 'var(--rose)', color: '#FFFFFF', border: 'none', borderRadius: '8px', padding: '6px 10px', fontSize: '11px', cursor: deleting ? 'not-allowed' : 'pointer', fontWeight: 800 }}
              >
                {deleting ? '...' : 'Sil'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                disabled={deleting}
                style={{ background: 'var(--surface-subtle)', color: 'var(--text-muted)', border: '1px solid var(--border)', borderRadius: '8px', padding: '6px 8px', fontSize: '11px', cursor: 'pointer', fontWeight: 700 }}
              >
                Vazgeç
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              disabled={deleting}
              aria-label="Kitabı sil"
              style={{ background: 'var(--rose-bg)', color: 'var(--rose)', border: 'none', borderRadius: '8px', padding: '6px 10px', fontSize: '12px', cursor: 'pointer', fontWeight: 700 }}
              title="Kitabı Sil"
            >
              🗑️
            </button>
          )}
        </div>

        {errorMsg && (
          <div style={{ background: 'var(--rose-bg)', color: 'var(--rose)', padding: '8px 12px', borderRadius: 'var(--radius-md)', fontSize: '12px', marginBottom: '12px' }}>
            ⚠️ {errorMsg}
          </div>
        )}

        <form autoComplete="off" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Temel Kitap Bilgileri */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '10px' }}>
            <div style={{ minWidth: 0 }}>
              <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>KİTAP ADI *</label>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px' }}
                required
              />
            </div>
            <div style={{ minWidth: 0 }}>
              <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>YAZAR *</label>
              <input
                type="text"
                value={author}
                onChange={e => setAuthor(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px' }}
                required
              />
            </div>
          </div>

          {/* Yayınevi & Kategori (2 Sütun - Metin Kesilmesini Önler) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '10px' }}>
            <div style={{ minWidth: 0 }}>
              <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>YAYINEVİ</label>
              <input
                type="text"
                placeholder="Yayınevi"
                value={publisher}
                onChange={e => setPublisher(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px' }}
              />
            </div>
            <div style={{ minWidth: 0 }}>
              <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>KATEGORİ</label>
              <select
                value={category}
                onChange={e => setCategory(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px' }}
              >
                {categoriesList.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
            <div style={{ minWidth: 0 }}>
              <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>KİTAP DİLİ</label>
              <select
                value={language}
                onChange={e => setLanguage(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px' }}
              >
                {(BOOK_LANGUAGES.includes(language as (typeof BOOK_LANGUAGES)[number])
                  ? BOOK_LANGUAGES
                  : [language, ...BOOK_LANGUAGES]
                ).map(lang => (
                  <option key={lang} value={lang}>{lang}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Format & Raf Konumu (2 Sütun) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '10px' }}>
            <div style={{ minWidth: 0 }}>
              <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>FORMAT</label>
              <select
                value={format}
                onChange={e => setFormat(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px' }}
              >
                <option value="physical">📚 Fiziki Kitap</option>
                <option value="ebook">📱 E-Kitap (Kindle)</option>
                <option value="audiobook">🎧 Sesli Kitap</option>
              </select>
            </div>
            <div style={{ minWidth: 0 }}>
              <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>RAF KONUMU</label>
              <input
                type="text"
                placeholder="Konum / raf"
                value={shelfLocation}
                onChange={e => setShelfLocation(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px' }}
              />
            </div>
          </div>

          {/* İlerleme & Durum */}
          <div style={{ background: 'var(--surface-subtle)', padding: '12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: '12px', fontWeight: 800, marginBottom: '8px', color: 'var(--text-main)' }}>
              📖 Okuma İlerlemesi & Durum
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>DURUM</label>
                <select
                  value={status}
                  onChange={e => {
                    const nextStatus = e.target.value;
                    setStatus(nextStatus);
                    if (nextStatus === 'completed' && Number(totalPages) > 0) {
                      setCurrentPage(Number(totalPages));
                    }
                  }}
                  style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px', background: 'var(--surface)', color: 'var(--text-main)' }}
                >
                  <option value="wishlist">📌 Okunacak</option>
                  <option value="to_buy">🛒 Alınacaklar</option>
                  <option value="reading">📖 Okunuyor</option>
                  <option value="completed">🏆 Tamamlandı</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>GÜNCEL SAYFA</label>
                <input
                  type="number"
                  min={0}
                  value={currentPage}
                  onChange={e => {
                    const val = e.target.value === '' ? '' : Number(e.target.value);
                    setCurrentPage(val);
                    if (typeof val === 'number') {
                      if (Number(totalPages) > 0 && val >= Number(totalPages)) {
                        setStatus('completed');
                      } else if (val > 0 && status === 'wishlist') {
                        setStatus('reading');
                      }
                    }
                  }}
                  style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px', background: 'var(--surface)', color: 'var(--text-main)' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>TOPLAM SAYFA</label>
                <input
                  type="number"
                  min={1}
                  value={totalPages}
                  onChange={e => setTotalPages(e.target.value === '' ? '' : Number(e.target.value))}
                  style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px', background: 'var(--surface)', color: 'var(--text-main)' }}
                />
              </div>
            </div>

            {/* Sayfa Başı Ortalama Kelime (WPP) & Kalibrasyon */}
            <div style={{
              marginTop: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              flexWrap: 'wrap', gap: '10px',
              background: 'var(--surface-subtle)', padding: '8px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)'
            }}>
              <div>
                <label style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>SAYFA BAŞI KELİME (WPP)</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                  <input
                    type="number"
                    min={50}
                    max={1000}
                    value={wordsPerPage}
                    onChange={e => setWordsPerPage(e.target.value === '' ? '' : Number(e.target.value))}
                    style={{ width: '72px', padding: '4px 8px', fontSize: '12px', fontWeight: 800, border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', background: 'var(--surface)', color: 'var(--text-main)' }}
                  />
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>kelime/sayfa</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsCalibrationOpen(true)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  background: 'var(--indigo-bg)',
                  border: '1px solid var(--indigo)',
                  color: 'var(--indigo)',
                  fontSize: '11px',
                  fontWeight: 800,
                  padding: '7px 12px',
                  borderRadius: 'var(--radius-md)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap'
                }}
              >
                <span>🔬</span>
                <span>Sayfayı Tara & Kalibre Et</span>
              </button>
            </div>

            {/* O Kitaba Özel Okuma Hızı & Seans İstatistikleri (Otomatik & Dinamik) */}
            <div style={{
              marginTop: '10px', paddingTop: '10px', borderTop: '1px dashed var(--border)',
              display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '10px', alignItems: 'center'
            }}>
              <div>
                <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>
                  {hasSessions ? 'OKUMA HIZI (KİTABA ÖZEL)' : 'TAHMİNİ OKUMA HIZI (GENEL PROFİL)'}
                </div>
                <div style={{ fontSize: '14px', fontWeight: 800, color: 'var(--indigo)', marginTop: '2px', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px' }}>
                  <span>⚡ {effectiveWpm} WPM</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                    (~{dynamicAvgMinutesPerPage} dk / sayfa • {effectiveWpp} wpp)
                  </span>
                </div>
              </div>

              <div>
                <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>OKUNAN SÜRE & SEANSLAR</div>
                <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', marginTop: '2px' }}>
                  ⏱️ {book.stats?.totalDurationText || '0 dk'} ({book.stats?.sessionCount || 0} Seans)
                </div>
              </div>
            </div>

            {onOpenSession && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  onClose();
                  onOpenSession(book.id);
                }}
                style={{ width: '100%', marginTop: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontSize: '12px', padding: '8px', fontWeight: 700 }}
              >
                <span>⏱️</span>
                <span>Bu Kitap İçin Okuma Seansı Kaydet (Özel Sayfa & Dakika)</span>
              </button>
            )}
          </div>

          {/* Çoklu Kitap Ayraçları */}
          <div style={{ background: 'var(--surface-subtle)', padding: '12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)' }}>
              🔖 Bölüm &amp; Konu Ayraçları ({bookmarks.length})
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <input
                type="number"
                min="1"
                placeholder="Sayfa"
                value={bmPage}
                onChange={e => setBmPage(e.target.value)}
                style={{ width: '80px', padding: '6px 8px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }}
              />
              <input
                type="text"
                placeholder="Ayraç başlığı"
                value={bmTitle}
                onChange={e => setBmTitle(e.target.value)}
                style={{ flex: 1, minWidth: '150px', padding: '6px 8px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text-main)' }}
              />
              <button
                type="button"
                onClick={async () => {
                  if (!book?.id || !bmPage) return;
                  const res = await fetch('/api/library/bookmarks', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'create', book_id: book.id, page_number: Number(bmPage), title: bmTitle.trim() || `Sayfa ${bmPage}` })
                  });
                  const j = await res.json();
                  if (j.success) {
                    setBmPage('');
                    setBmTitle('');
                    const listRes = await fetch(`/api/library/bookmarks?book_id=${encodeURIComponent(book.id)}`);
                    const listJ = await listRes.json();
                    if (listJ.success) setBookmarks(listJ.data || []);
                  }
                }}
                style={{ padding: '6px 10px', fontSize: '11px', fontWeight: 800, borderRadius: '6px', border: '1px solid #F59E0B', background: 'rgba(245, 158, 11, 0.14)', color: '#D97706', cursor: 'pointer' }}
              >
                + Ayraç Ekle
              </button>
            </div>
            {bookmarks.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {bookmarks.map(bm => (
                  <div key={bm.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', padding: '5px 8px', borderRadius: '6px', background: 'var(--surface)', border: '1px solid var(--border)' }}>
                    <span><strong>sf. {bm.page_number}</strong> — {bm.title}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch('/api/library/bookmarks', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ action: 'delete', id: bm.id })
                        });
                        setBookmarks(prev => prev.filter(x => x.id !== bm.id));
                      }}
                      style={{ background: 'none', border: 'none', color: 'var(--rose)', cursor: 'pointer', fontWeight: 700 }}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Satın Alım / Edinme Detayları */}
          <div style={{ background: 'var(--emerald-bg)', padding: '12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--emerald)' }}>
            <div style={{ fontSize: '12px', fontWeight: 800, marginBottom: '8px', color: 'var(--emerald)' }}>
              🛒 Satın Alım & Finans Bilgileri
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ fontSize: '10px', fontWeight: 700, color: 'var(--emerald)' }}>NEREDEN ALINDI?</label>
                <input
                  type="text"
                  placeholder="Mağaza / kaynak"
                  value={purchasedFrom}
                  onChange={e => setPurchasedFrom(e.target.value)}
                  style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px', background: 'var(--surface)', color: 'var(--text-main)' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '10px', fontWeight: 700, color: 'var(--emerald)', whiteSpace: 'nowrap' }}>ALIM FİYATI (₺)</label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={purchasePrice}
                  onChange={e => setPurchasePrice(e.target.value === '' ? '' : Number(e.target.value))}
                  style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px', background: 'var(--surface)', color: 'var(--text-main)' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '10px', fontWeight: 700, color: 'var(--emerald)', whiteSpace: 'nowrap' }}>ALIM TARİHİ</label>
                <input
                  type="date"
                  value={purchasedDate}
                  onChange={e => setPurchasedDate(e.target.value)}
                  style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px', background: 'var(--surface)', color: 'var(--text-main)' }}
                />
              </div>
            </div>
          </div>

          {/* Tarih Çizelgesi */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>🚀 BAŞLAMA TARİHİ</label>
              <input
                type="date"
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px' }}
              />
            </div>
            <div>
              <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>🎯 BİTİRME TARİHİ</label>
              <input
                type="date"
                value={finishDate}
                onChange={e => setFinishDate(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px' }}
              />
            </div>
          </div>

          {/* Notlar & Değerlendirme */}
          <div>
            <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>📝 KİTAP NOTLARI & ÖZETİ & DEĞERLENDİRME</label>
            <textarea
              rows={4}
              placeholder="Bu kitap hakkında aklınızda kalanlar, ana fikirler veya kişisel düşünceleriniz..."
              value={notes}
              onChange={e => setNotes(e.target.value)}
              style={{ width: '100%', padding: '10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px', resize: 'vertical' }}
            />
          </div>

          {/* Emanet Verildi Bilgisi */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '10px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={isLentOut}
                onChange={e => setIsLentOut(e.target.checked)}
              />
              <span>🤝 Bu kitap birine emanet verildi mi?</span>
            </label>

            {isLentOut && (
              <div style={{ marginTop: '8px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>EMANET VERİLEN KİŞİ</label>
                  <input
                    type="text"
                    placeholder="Ad Soyad"
                    value={lentToName}
                    onChange={e => setLentToName(e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>EMANET TARİHİ</label>
                  <input
                    type="date"
                    value={lentDate}
                    onChange={e => setLentDate(e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px' }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Alınacaklar Listesi Alanları */}
          {status === 'to_buy' && (
            <div style={{ padding: '10px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(14, 165, 233, 0.3)', backgroundColor: 'rgba(14, 165, 233, 0.06)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, color: '#38BDF8' }}>🛒 Alınacaklar Listesi Bilgileri</span>
                {onOpenMarkPurchased && book && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenMarkPurchased(book);
                    }}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '6px',
                      border: '1px solid rgba(16, 185, 129, 0.4)',
                      backgroundColor: 'rgba(16, 185, 129, 0.15)',
                      color: '#10B981',
                      fontSize: '11px',
                      fontWeight: 800,
                      cursor: 'pointer'
                    }}
                  >
                    ✅ Satın Alındı
                  </button>
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div>
                  <label style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>ÖNCELİK</label>
                  <select
                    value={priority}
                    onChange={e => setPriority(e.target.value as 'high' | 'medium' | 'low')}
                    style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px', background: 'var(--surface)', color: 'var(--text-main)' }}
                  >
                    <option value="high">🔴 Yüksek</option>
                    <option value="medium">🟡 Orta</option>
                    <option value="low">⚪ Düşük</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>TAHMİNİ FİYAT (₺)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={estimatedPrice}
                    onChange={e => setEstimatedPrice(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="0"
                    style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '2px', background: 'var(--surface)', color: 'var(--text-main)' }}
                  />
                </div>
              </div>
              <div>
                <label style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>SATIŞ LİNKİ</label>
                <div style={{ display: 'flex', gap: '6px', marginTop: '2px' }}>
                  <input
                    type="url"
                    value={purchaseUrl}
                    onChange={e => setPurchaseUrl(e.target.value)}
                    placeholder="https://..."
                    style={{ flex: 1, padding: '7px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--surface)', color: 'var(--text-main)' }}
                  />
                  {purchaseUrl.trim() && (
                    <a
                      href={purchaseUrl.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        padding: '0 10px',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid rgba(14, 165, 233, 0.35)',
                        backgroundColor: 'rgba(14, 165, 233, 0.12)',
                        color: '#38BDF8',
                        fontSize: '11px',
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        textDecoration: 'none'
                      }}
                    >
                      Aç ↗
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Butonlar */}
          <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
            <button
              type="button"
              className="btn-subtle"
              onClick={onClose}
              style={{ flex: 1, padding: '10px' }}
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary"
              style={{ flex: 2, padding: '10px', fontWeight: 800 }}
            >
              {saving ? 'Kaydediliyor...' : '💾 Kitap Detaylarını Kaydet'}
            </button>
          </div>
        </form>
      </ModalShell>

      {isCalibrationOpen && (
        <PageCalibrationModal
          isOpen={isCalibrationOpen}
          onClose={() => setIsCalibrationOpen(false)}
          bookId={book.id}
          bookTitle={book.title}
          currentWordsPerPage={Number(wordsPerPage) || 250}
          onCalibrated={(newCount) => {
            setWordsPerPage(newCount);
          }}
          onSuccess={(msg) => {
            window.dispatchEvent(new CustomEvent('singularity-refresh'));
            if (onSuccess) onSuccess(msg);
          }}
        />
      )}
    </>
  );
}
