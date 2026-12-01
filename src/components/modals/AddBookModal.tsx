'use client';
import { useState, useRef, useEffect, useCallback } from 'react';
import LiveBarcodeScannerModal from './LiveBarcodeScannerModal';
import PageCalibrationModal from './PageCalibrationModal';
import { BOOK_CATEGORIES, sortCategoriesInTurkish } from '@/lib/book-categories';
import { BOOK_LANGUAGES, normalizeBookLanguage } from '@/lib/book-languages';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import type { ReadingQueueRunway } from '@/lib/reading-coach';

interface AddBookModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (msg: string) => void;
  onOpenBookDetail?: (book: any) => void;
  queueRunway?: ReadingQueueRunway;
}

export default function AddBookModal({ isOpen, onClose, onSuccess, onOpenBookDetail, queueRunway }: AddBookModalProps) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [publisher, setPublisher] = useState('');
  const [isbn, setIsbn] = useState('');
  const [categoriesList, setCategoriesList] = useState<string[]>(() => sortCategoriesInTurkish(BOOK_CATEGORIES));
  const [category, setCategory] = useState('Kişisel Gelişim');
  const [language, setLanguage] = useState('Türkçe');
  const [totalPages, setTotalPages] = useState('');
  const [currentPage, setCurrentPage] = useState('0');
  const [status, setStatus] = useState<'reading' | 'wishlist' | 'completed' | 'to_buy'>('wishlist');
  const [format, setFormat] = useState<'physical' | 'ebook' | 'audiobook'>('physical');
  const [shelfLocation, setShelfLocation] = useState('');
  const [wordsPerPage, setWordsPerPage] = useState('250');
  const [isCalibrationOpen, setIsCalibrationOpen] = useState(false);
  const [summary, setSummary] = useState('');
  const [rating, setRating] = useState('5');
  const [coverUrl, setCoverUrl] = useState('');

  // Emanet Takip
  const [isLentOut, setIsLentOut] = useState(false);
  const [lentToName, setLentToName] = useState('');
  const [lentDate, setLentDate] = useState(() => getTodayTurkeyDate());

  // Mükerrer Kitap Tespiti & İkinci Kopya Onayı
  const [existingBook, setExistingBook] = useState<any | null>(null);
  const [allowDuplicate, setAllowDuplicate] = useState(false);

  // Modallar ve Durumlar
  const [isBarcodeScannerOpen, setIsBarcodeScannerOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

  const handleCloseModal = useCallback(() => {
    setExistingBook(null);
    setAllowDuplicate(false);
    setErrorMessage(null);
    setSuccessNotice(null);
    setIsBarcodeScannerOpen(false);
    onClose();
  }, [onClose]);

  // ESC tuşuyla kapatma
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        handleCloseModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleCloseModal]);

  if (!isOpen) return null;

  const applyIncomingCategory = (incomingCategory?: string) => {
    if (!incomingCategory) return;
    const clean = incomingCategory.trim();
    if (!clean) return;
    setCategoriesList(prev => {
      if (!prev.includes(clean)) {
        return sortCategoriesInTurkish([...prev, clean]);
      }
      return prev;
    });
    setCategory(clean);
  };

  const resetForm = () => {
    setTitle('');
    setAuthor('');
    setPublisher('');
    setIsbn('');
    setCategoriesList(sortCategoriesInTurkish(BOOK_CATEGORIES));
    setCategory('Kişisel Gelişim');
    setLanguage('Türkçe');
    setTotalPages('');
    setCurrentPage('0');
    setStatus('wishlist');
    setFormat('physical');
    setShelfLocation('');
    setWordsPerPage('250');
    setSummary('');
    setRating('5');
    setCoverUrl('');
    setIsLentOut(false);
    setLentToName('');
    setLentDate(getTodayTurkeyDate());
    setExistingBook(null);
    setAllowDuplicate(false);
    setErrorMessage(null);
    setSuccessNotice(null);
    setIsBarcodeScannerOpen(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // İstemci tarafında hızlı ve bellek dostu görsel sıkıştırma (URL.createObjectURL + Max 1024px, 0.75 Kalite)
  const compressImage = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        try {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          const maxDim = 1024;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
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
  };

  // 2. Aşama: Kapak Fotoğrafından Otomatik Bilgi Çıkarma & Kapak Resmi Olarak Kaydetme
  const handlePhotoCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsAnalyzing(true);
    setErrorMessage(null);
    setSuccessNotice(null);

    try {
      const compressedBase64 = await compressImage(file);
      // Çekilen kapak fotoğrafını doğrudan kapak görseli olarak kaydet
      setCoverUrl(compressedBase64);

      const res = await fetch('/api/library/scan-isbn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_base64: compressedBase64,
          mime_type: 'image/jpeg'
        })
      });

      const json = await res.json();
      if (json.success && json.data) {
        const b = json.data;
        if (b.title) setTitle(b.title);
        if (b.author) setAuthor(b.author);
        if (b.publisher) setPublisher(b.publisher);
        if (b.isbn) setIsbn(b.isbn);
        if (b.total_pages) setTotalPages(String(b.total_pages));
        if (b.category) applyIncomingCategory(b.category);
        if (b.language) setLanguage(normalizeBookLanguage(b.language));
        if (b.summary) setSummary(b.summary);

        if (json.already_in_library && json.existing_book) {
          setExistingBook(json.existing_book);
          setAllowDuplicate(false);
        } else {
          setExistingBook(null);
        }

        setSuccessNotice(json.message || `📸 Kitap kapağından "${b.title}" okundu ve görsel eklendi!`);
      } else {
        setSuccessNotice('📸 Kapak fotoğrafı eklendi. Detaylı künye bilgilerini aşağıdan doldurabilirsiniz.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Fotoğraf işlenirken bir bağlantı hatası oluştu.');
    } finally {
      setIsAnalyzing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // 3. Aşama: Canlı Barkod Kamera Tarama Handlerı (4 Kaynaklı Sorgu)
  const handleBarcodeDetected = async (detectedIsbn: string) => {
    setIsBarcodeScannerOpen(false);
    setIsAnalyzing(true);
    setErrorMessage(null);
    setSuccessNotice(null);

    const clean = detectedIsbn.replace(/[^0-9X]/gi, '').trim();
    setIsbn(clean);

    try {
      const res = await fetch('/api/library/scan-isbn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isbn: clean })
      });

      const json = await res.json();
      if (json.success && json.data) {
        const b = json.data;
        if (b.title) setTitle(b.title);
        if (b.author) setAuthor(b.author);
        setPublisher(b.publisher || '');
        setTotalPages(b.total_pages && Number(b.total_pages) > 0 ? String(b.total_pages) : '');
        if (b.category) applyIncomingCategory(b.category);
        if (b.language) setLanguage(normalizeBookLanguage(b.language));
        setSummary(b.summary || '');
        if (b.cover_url) setCoverUrl(b.cover_url);

        if (json.already_in_library && json.existing_book) {
          setExistingBook(json.existing_book);
          setAllowDuplicate(false);
        } else {
          setExistingBook(null);
        }

        const missingFields: string[] = [];
        if (!b.publisher) missingFields.push('yayınevi');
        if (!b.total_pages || Number(b.total_pages) <= 0) missingFields.push('sayfa sayısı');
        const missingNote = missingFields.length > 0 && !json.already_in_library
          ? ` (Doğrulanamayan ${missingFields.join(' ve ')} alanlarını lütfen manuel tamamlayın.)`
          : '';

        setSuccessNotice((json.message || `🔍 "${b.title}" (ISBN: ${clean}) veritabanında bulundu!`) + missingNote);
      } else {
        setErrorMessage(json.error || `ISBN (${clean}) veritabanında bulunamadı. Lütfen detayları manuel doldurun.`);
      }
    } catch {
      setErrorMessage('Sorgulama yapılırken bağlantı hatası oluştu.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  // 4. Aşama: İsim / Yazar ile Künye Otomatik Arama & Doldurma
  const handleTitleSearch = async (overrideTitle?: string) => {
    const queryTitle = (overrideTitle || title || '').trim();
    if (!queryTitle || queryTitle.length < 2) {
      setErrorMessage('Lütfen künye araması yapabilmek için en az 2 karakterlik Kitap Adı girin.');
      titleInputRef.current?.focus();
      return;
    }

    setIsAnalyzing(true);
    setErrorMessage(null);
    setSuccessNotice(null);

    try {
      const res = await fetch('/api/library/scan-isbn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: queryTitle,
          author: author.trim() || undefined
        })
      });

      const json = await res.json();
      if (json.success && json.data) {
        const b = json.data;
        if (b.title) setTitle(b.title);
        if (b.author) setAuthor(b.author);
        setPublisher(b.publisher || '');
        if (b.isbn) setIsbn(b.isbn);
        setTotalPages(b.total_pages && Number(b.total_pages) > 0 ? String(b.total_pages) : '');
        if (b.category) applyIncomingCategory(b.category);
        if (b.language) setLanguage(normalizeBookLanguage(b.language));
        setSummary(b.summary || '');
        if (b.cover_url) setCoverUrl(b.cover_url);

        if (json.already_in_library && json.existing_book) {
          setExistingBook(json.existing_book);
          setAllowDuplicate(false);
        } else {
          setExistingBook(null);
        }

        const missingFields: string[] = [];
        if (!b.publisher) missingFields.push('yayınevi');
        if (!b.total_pages || Number(b.total_pages) <= 0) missingFields.push('sayfa sayısı');
        const missingNote = missingFields.length > 0 && !json.already_in_library
          ? ` (Doğrulanamayan ${missingFields.join(' ve ')} alanlarını lütfen manuel tamamlayın.)`
          : '';

        setSuccessNotice((json.message || `✨ "${b.title}" künyesi başarıyla bulundu ve forma aktarıldı!`) + missingNote);
      } else {
        setErrorMessage(json.error || `"${queryTitle}" kataloglarda bulunamadı. Lütfen bilgileri manuel tamamlayın.`);
      }
    } catch {
      setErrorMessage('Arama yapılırken bağlantı hatası oluştu.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !author.trim()) {
      setErrorMessage('Lütfen Kitap Adı ve Yazar alanlarını doldurun.');
      return;
    }

    if (existingBook && !allowDuplicate) {
      setErrorMessage('Bu kitap zaten kütüphanenizde kayıtlı! Mevcut kitabı açabilir veya 2. kopya olarak eklemek için onay kutusunu işaretleyebilirsiniz.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await fetch('/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_book',
          allow_duplicate: allowDuplicate,
          title: title.trim(),
          author: author.trim(),
          publisher: publisher.trim(),
          isbn: isbn.trim(),
          category,
          language,
          total_pages: parseInt(totalPages) || 200,
          current_page: parseInt(currentPage) || 0,
          status,
          format,
          shelf_location: shelfLocation.trim(),
          words_per_page: parseInt(wordsPerPage) || 250,
          summary: summary.trim(),
          rating: parseInt(rating) || 5,
          cover_url: coverUrl.trim() || null,
          is_lent_out: isLentOut ? 1 : 0,
          lent_to_name: isLentOut ? lentToName.trim() : null,
          lent_date: isLentOut ? lentDate : null
        })
      });

      const json = await res.json();
      if (res.ok && json.success) {
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
        resetForm();
        onClose();
        onSuccess(json.message || `📚 "${title}" kütüphaneye başarıyla eklendi!`);
      } else if (json.is_duplicate && json.existing_book) {
        setExistingBook(json.existing_book);
        setAllowDuplicate(false);
        setErrorMessage(null);
      } else {
        setErrorMessage(json.error || 'Kitap eklenirken bir hata oluştu.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Bağlantı hatası oluştu.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div className="modal-overlay" onClick={handleCloseModal} style={{ zIndex: 1000 }}>
        <div className="bottom-sheet modal-lg" onClick={e => e.stopPropagation()} style={{ maxWidth: '680px', overflowX: 'hidden' }}>
          <div className="sheet-handle" />

          {/* Header */}
          <div style={{
            padding: '16px 20px', borderBottom: '1px solid var(--border)',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            background: 'var(--surface-subtle)', borderRadius: 'var(--radius-md)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{
                width: '42px', height: '42px', borderRadius: '12px', background: 'var(--indigo-bg)',
                color: 'var(--indigo)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px'
              }}>
                📚
              </div>
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>Yeni Kitap Ekle</h2>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>Barkod tarayarak, fotoğraf çekerek veya manuel ekleyin</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCloseModal}
              style={{
                background: 'var(--surface-subtle)', border: '1px solid var(--border)', color: 'var(--text-main)',
                fontSize: '16px', fontWeight: 600, cursor: 'pointer',
                width: '32px', height: '32px', borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}
            >
              ✕
            </button>
          </div>

          {/* Aksiyon Butonları (Barkod, Kapak Fotoğrafı & İsimle Künye Arama) */}
          <div style={{ padding: '20px 24px 0 24px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
            <input
              type="file"
              accept="image/*"
              ref={fileInputRef}
              onChange={handlePhotoCapture}
              style={{ display: 'none' }}
            />

            {/* 3. Aşama: Canlı Barkod Kamera Butonu */}
            <button
              type="button"
              onClick={() => setIsBarcodeScannerOpen(true)}
              disabled={isAnalyzing}
              style={{
                background: 'var(--emerald)',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '16px',
                padding: '12px 14px',
                fontSize: '13px',
                fontWeight: 700,
                cursor: isAnalyzing ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                boxShadow: '0 4px 12px rgba(16, 185, 129, 0.25)',
                transition: 'all 0.2s ease'
              }}
            >
              📷 Canlı Barkod Tara
            </button>

            {/* 2. Aşama: Kapak Fotoğrafı Çek / Seç Butonu */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isAnalyzing}
              style={{
                background: 'var(--indigo-bg)',
                border: '1.5px solid var(--indigo)',
                borderRadius: '16px',
                padding: '12px 14px',
                color: 'var(--indigo)',
                fontSize: '13px',
                fontWeight: 700,
                cursor: isAnalyzing ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                transition: 'all 0.2s ease'
              }}
            >
              📸 Kapak Çek / Yükle
            </button>

            {/* 4. Aşama: İsimle Künye Arama Butonu */}
            <button
              type="button"
              onClick={() => {
                if (title.trim().length >= 2) {
                  handleTitleSearch();
                } else {
                  titleInputRef.current?.focus();
                  setSuccessNotice('💡 Lütfen aramak istediğiniz kitap adını aşağıdaki "Kitap Adı" kutusuna yazın ve "✨ Künyeyi Ara & Doldur" butonuna basın.');
                }
              }}
              disabled={isAnalyzing}
              style={{
                background: 'rgba(139, 92, 246, 0.12)',
                border: '1.5px solid #8B5CF6',
                borderRadius: '16px',
                padding: '12px 14px',
                color: '#8B5CF6',
                fontSize: '13px',
                fontWeight: 700,
                cursor: isAnalyzing ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                transition: 'all 0.2s ease'
              }}
            >
              🔍 İsimle Künye Ara
            </button>
          </div>

          {/* Kapak & Künye Önizleme Paneli */}
          {coverUrl && (
            <div style={{
              margin: '16px 24px 0 24px', padding: '14px 16px', background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.06) 0%, rgba(139, 92, 246, 0.04) 100%)',
              border: '1px solid rgba(99, 102, 241, 0.25)', borderRadius: '16px',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0 }}>
                <img
                  src={coverUrl}
                  alt={title || "Kapak Önizleme"}
                  style={{ width: '48px', height: '68px', objectFit: 'cover', borderRadius: '6px', border: '1px solid var(--border)', boxShadow: '0 4px 10px rgba(0,0,0,0.15)', flexShrink: 0 }}
                />
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '10px', fontWeight: 800, padding: '2px 6px', borderRadius: '4px', backgroundColor: '#6366F1', color: '#fff' }}>
                      KÜNYE BULUNDU
                    </span>
                    {totalPages && (
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                        {totalPages} sayfa
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)', marginTop: '3px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {title || 'Kitap Adı'}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    {author ? `${author}` : ''} {publisher ? `• ${publisher}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCoverUrl('')}
                style={{
                  background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--rose)',
                  padding: '6px 12px', borderRadius: '8px', fontSize: '11px', fontWeight: 700, cursor: 'pointer',
                  flexShrink: 0
                }}
              >
                Kapağı Kaldır
              </button>
            </div>
          )}

          {/* Form Body */}
          <form onSubmit={handleSubmit} style={{ padding: '20px 24px 24px 24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {isAnalyzing && (
              <div style={{
                background: 'var(--indigo-bg)', border: '1px solid var(--indigo)',
                borderRadius: '12px', padding: '12px 16px', color: 'var(--indigo)', fontSize: '13px', fontWeight: 600,
                display: 'flex', alignItems: 'center', gap: '8px'
              }}>
                ✨ 4 Kaynaklı Arama Motoru Kitap Bilgilerini Çözümlüyor...
              </div>
            )}

            {errorMessage && (
              <div style={{
                background: 'var(--rose-bg)', border: '1px solid var(--rose)',
                borderRadius: '14px', padding: '14px 16px', color: 'var(--rose)', fontSize: '13px', fontWeight: 600,
                display: 'flex', flexDirection: 'column', gap: '8px'
              }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                  <span style={{ fontSize: '16px' }}>⚠️</span>
                  <span style={{ lineHeight: '1.4' }}>{errorMessage}</span>
                </div>
                {title.trim().length >= 2 && (
                  <div style={{ marginTop: '4px' }}>
                    <button
                      type="button"
                      onClick={() => handleTitleSearch(title)}
                      disabled={isAnalyzing}
                      style={{
                        background: '#8B5CF6',
                        color: '#FFFFFF',
                        border: 'none',
                        padding: '6px 14px',
                        borderRadius: '8px',
                        fontSize: '12px',
                        fontWeight: 700,
                        cursor: isAnalyzing ? 'not-allowed' : 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        boxShadow: '0 2px 8px rgba(139, 92, 246, 0.3)'
                      }}
                    >
                      ✨ "{title.trim()}" İsmiyle Otomatik Ara & Doldur
                    </button>
                  </div>
                )}
              </div>
            )}

            {successNotice && (
              <div style={{
                background: 'var(--emerald-bg)', border: '1px solid var(--emerald)',
                borderRadius: '12px', padding: '12px 16px', color: 'var(--emerald)', fontSize: '13px', fontWeight: 600
              }}>
                {successNotice}
              </div>
            )}

            {/* ⚠️ Mükerrer Kitap Tespit Paneli (409 Koruma Kalkanı) */}
            {existingBook && (
              <div style={{
                background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.15) 0%, rgba(217, 119, 6, 0.1) 100%)',
                border: '1.5px solid #F59E0B',
                borderRadius: '16px',
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
                boxShadow: '0 4px 14px rgba(245, 158, 11, 0.15)'
              }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
                  <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                    <div style={{
                      width: '40px', height: '40px', borderRadius: '10px', background: '#F59E0B',
                      color: '#000000', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: '20px', fontWeight: 800, flexShrink: 0
                    }}>
                      ⚠️
                    </div>
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: 800, color: '#D97706' }}>
                        Bu Kitap Zaten Kütüphanenizde Kayıtlı!
                      </div>
                      <div style={{ fontSize: '14px', color: 'var(--text-main)', marginTop: '2px', fontWeight: 700 }}>
                        {existingBook.title}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {existingBook.author} {existingBook.publisher ? `• ${existingBook.publisher}` : ''}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-main)', marginTop: '6px', display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                        <span style={{ backgroundColor: 'var(--surface)', padding: '2px 8px', borderRadius: '6px', border: '1px solid var(--border)' }}>
                          📌 <strong>Durum:</strong>{' '}
                          {existingBook.status === 'completed'
                            ? '✅ Okundu'
                            : existingBook.status === 'reading'
                            ? `📖 Okunuyor (${existingBook.current_page}/${existingBook.total_pages} sayfa)`
                            : '📌 İstek Listesinde'}
                        </span>
                        <span style={{ backgroundColor: 'var(--surface)', padding: '2px 8px', borderRadius: '6px', border: '1px solid var(--border)' }}>
                          📍 <strong>Konum:</strong> {existingBook.shelf_location || 'Belirtilmemiş'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Çift Eylem Seçenekleri */}
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', paddingTop: '10px', borderTop: '1px solid rgba(245, 158, 11, 0.3)' }}>
                  {onOpenBookDetail && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = existingBook;
                        resetForm();
                        onClose();
                        onOpenBookDetail(target);
                      }}
                      style={{
                        background: '#F59E0B',
                        color: '#000000',
                        border: 'none',
                        padding: '10px 18px',
                        borderRadius: '10px',
                        fontSize: '13px',
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        boxShadow: '0 2px 8px rgba(245, 158, 11, 0.4)'
                      }}
                    >
                      <span>📖</span>
                      <span>Mevcut Kitabı Aç & Güncelle</span>
                    </button>
                  )}

                  <label style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '12px',
                    color: 'var(--text-main)',
                    cursor: 'pointer',
                    userSelect: 'none',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: allowDuplicate ? 'rgba(245, 158, 11, 0.25)' : 'var(--surface)',
                    border: allowDuplicate ? '1.5px solid #F59E0B' : '1px solid var(--border)',
                    transition: 'all 0.15s ease'
                  }}>
                    <input
                      type="checkbox"
                      checked={allowDuplicate}
                      onChange={(e) => setAllowDuplicate(e.target.checked)}
                      style={{ cursor: 'pointer', accentColor: '#F59E0B', width: '16px', height: '16px' }}
                    />
                    <span style={{ fontWeight: allowDuplicate ? 800 : 600 }}>
                      Yine de 2. kopya olarak kütüphaneme ekle
                    </span>
                  </label>
                </div>
              </div>
            )}

            {/* Section 1: Temel Bilgiler */}
            <div>
              <h3 style={{ fontSize: '13px', fontWeight: 800, color: 'var(--indigo)', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                1. Temel Kitap Bilgileri
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
                <div style={{ gridColumn: '1 / -1', minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Kitap Adı *</label>
                    {title.trim().length >= 2 && (
                      <button
                        type="button"
                        onClick={() => handleTitleSearch()}
                        disabled={isAnalyzing}
                        style={{
                          background: 'rgba(99, 102, 241, 0.12)',
                          color: 'var(--indigo)',
                          border: '1px solid rgba(99, 102, 241, 0.3)',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: isAnalyzing ? 'wait' : 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        {isAnalyzing ? '⏳ Künye Aranıyor...' : '✨ Künyeyi Ara & Doldur'}
                      </button>
                    )}
                  </div>
                  <input
                    ref={titleInputRef}
                    type="text"
                    placeholder="Örn: Atomik Alışkanlıklar"
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    style={{
                      width: '100%', boxSizing: 'border-box', background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '12px',
                      padding: '11px 14px', color: 'var(--text-main)', fontSize: '14px', outline: 'none'
                    }}
                    required
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>Yazar *</label>
                  <input
                    type="text"
                    placeholder="Örn: James Clear"
                    value={author}
                    onChange={e => setAuthor(e.target.value)}
                    style={{
                      width: '100%', boxSizing: 'border-box', background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '12px',
                      padding: '11px 14px', color: 'var(--text-main)', fontSize: '14px', outline: 'none'
                    }}
                    required
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>Yayınevi</label>
                  <input
                    type="text"
                    placeholder="Örn: Pegasus Yayınları"
                    value={publisher}
                    onChange={e => setPublisher(e.target.value)}
                    style={{
                      width: '100%', boxSizing: 'border-box', background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '12px',
                      padding: '11px 14px', color: 'var(--text-main)', fontSize: '14px', outline: 'none'
                    }}
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>ISBN Numarası</label>
                  <input
                    type="text"
                    placeholder="Örn: 9786052999844"
                    value={isbn}
                    onChange={e => setIsbn(e.target.value)}
                    style={{
                      width: '100%', boxSizing: 'border-box', background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '12px',
                      padding: '11px 14px', color: 'var(--text-main)', fontSize: '14px', outline: 'none'
                    }}
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>Kategori</label>
                  <select
                    value={category}
                    onChange={e => setCategory(e.target.value)}
                    style={{
                      width: '100%', boxSizing: 'border-box', background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '12px',
                      padding: '11px 14px', color: 'var(--text-main)', fontSize: '14px', outline: 'none'
                    }}
                  >
                    {categoriesList.map(cat => (
                      <option key={cat} value={cat} style={{ background: 'var(--surface)', color: 'var(--text-main)' }}>{cat}</option>
                    ))}
                  </select>
                </div>

                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>Kitap Dili</label>
                  <select
                    value={language}
                    onChange={e => setLanguage(e.target.value)}
                    style={{
                      width: '100%', boxSizing: 'border-box', background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '12px',
                      padding: '11px 14px', color: 'var(--text-main)', fontSize: '14px', outline: 'none'
                    }}
                  >
                    {(BOOK_LANGUAGES.includes(language as (typeof BOOK_LANGUAGES)[number])
                      ? BOOK_LANGUAGES
                      : [language, ...BOOK_LANGUAGES]
                    ).map(lang => (
                      <option key={lang} value={lang} style={{ background: 'var(--surface)', color: 'var(--text-main)' }}>{lang}</option>
                    ))}
                  </select>
                </div>

                <div style={{ gridColumn: '1 / -1', minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>Kapak Resmi URL (İsteğe Bağlı)</label>
                  <input
                    type="text"
                    placeholder="https://... ile başlayan kapak resmi internet bağlantısı"
                    value={coverUrl}
                    onChange={e => setCoverUrl(e.target.value)}
                    style={{
                      width: '100%', boxSizing: 'border-box', background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '12px',
                      padding: '11px 14px', color: 'var(--text-main)', fontSize: '14px', outline: 'none'
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Okuma & Format Bilgileri */}
            <div>
              <h3 style={{ fontSize: '13px', fontWeight: 800, color: 'var(--indigo)', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                2. Okuma & Format Bilgileri
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '12px' }}>
                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>Toplam Sayfa *</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    value={totalPages}
                    onChange={e => setTotalPages(e.target.value)}
                    style={{
                      width: '100%', boxSizing: 'border-box', background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '12px',
                      padding: '11px 14px', color: 'var(--text-main)', fontSize: '14px', outline: 'none'
                    }}
                    required
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>Okunan Sayfa</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={currentPage}
                    onChange={e => setCurrentPage(e.target.value)}
                    style={{
                      width: '100%', boxSizing: 'border-box', background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '12px',
                      padding: '11px 14px', color: 'var(--text-main)', fontSize: '14px', outline: 'none'
                    }}
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>Okuma Durumu</label>
                  <select
                    value={status}
                    onChange={e => setStatus(e.target.value as any)}
                    style={{
                      width: '100%', boxSizing: 'border-box', background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '12px',
                      padding: '11px 14px', color: 'var(--text-main)', fontSize: '14px', outline: 'none'
                    }}
                  >
                    <option value="wishlist" style={{ background: 'var(--surface)', color: 'var(--text-main)' }}>📌 Okunacak</option>
                    <option value="to_buy" style={{ background: 'var(--surface)', color: 'var(--text-main)' }}>🛒 Alınacaklar</option>
                    <option value="reading" style={{ background: 'var(--surface)', color: 'var(--text-main)' }}>📖 Okunuyor</option>
                    <option value="completed" style={{ background: 'var(--surface)', color: 'var(--text-main)' }}>✅ Tamamlandı</option>
                  </select>
                </div>

                {queueRunway?.status === 'saturated' && (status === 'wishlist' || status === 'reading') && (
                  <div
                    style={{
                      gridColumn: '1 / -1',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: '1px solid rgba(239, 68, 68, 0.35)',
                      backgroundColor: 'rgba(239, 68, 68, 0.08)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px'
                    }}
                  >
                    <div style={{ fontSize: '11px', fontWeight: 800, color: '#F87171' }}>
                      🛑 Dur ve Düşün: Kitaplığında zaten {queueRunway.estimatedMonths} aylık ({queueRunway.unreadBookCount} kitap) okunmamış stok var.
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span>Bu kitabı şimdi alırsan sırası tahmini {queueRunway.estimatedClearDate} tarihinde gelecek.</span>
                      <button
                        type="button"
                        onClick={() => setStatus('to_buy')}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '7px',
                          border: '1px solid rgba(14, 165, 233, 0.4)',
                          backgroundColor: 'rgba(14, 165, 233, 0.15)',
                          color: '#38BDF8',
                          fontSize: '11px',
                          fontWeight: 800,
                          cursor: 'pointer'
                        }}
                      >
                        🛒 Alınacaklara Park Et
                      </button>
                    </div>
                  </div>
                )}

                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>Kitap Formatı</label>
                  <select
                    value={format}
                    onChange={e => setFormat(e.target.value as any)}
                    style={{
                      width: '100%', boxSizing: 'border-box', background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '12px',
                      padding: '11px 14px', color: 'var(--text-main)', fontSize: '14px', outline: 'none'
                    }}
                  >
                    <option value="physical" style={{ background: 'var(--surface)', color: 'var(--text-main)' }}>📘 Fiziki Kitap</option>
                    <option value="ebook" style={{ background: 'var(--surface)', color: 'var(--text-main)' }}>📱 E-Kitap (Kindle)</option>
                    <option value="audiobook" style={{ background: 'var(--surface)', color: 'var(--text-main)' }}>🎧 Sesli Kitap</option>
                  </select>
                </div>

                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>Raf / Konum</label>
                  <input
                    type="text"
                    placeholder="Örn: Salon Kitaplığı A-3"
                    value={shelfLocation}
                    onChange={e => setShelfLocation(e.target.value)}
                    style={{
                      width: '100%', boxSizing: 'border-box', background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '12px',
                      padding: '11px 14px', color: 'var(--text-main)', fontSize: '14px', outline: 'none'
                    }}
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>Puan (1 - 5)</label>
                  <select
                    value={rating}
                    onChange={e => setRating(e.target.value)}
                    style={{
                      width: '100%', boxSizing: 'border-box', background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '12px',
                      padding: '11px 14px', color: 'var(--text-main)', fontSize: '14px', outline: 'none'
                    }}
                  >
                    <option value="5" style={{ background: 'var(--surface)', color: 'var(--text-main)' }}>⭐⭐⭐⭐⭐ (5/5)</option>
                    <option value="4" style={{ background: 'var(--surface)', color: 'var(--text-main)' }}>⭐⭐⭐⭐ (4/5)</option>
                    <option value="3" style={{ background: 'var(--surface)', color: 'var(--text-main)' }}>⭐⭐⭐ (3/5)</option>
                    <option value="2" style={{ background: 'var(--surface)', color: 'var(--text-main)' }}>⭐⭐ (2/5)</option>
                    <option value="1" style={{ background: 'var(--surface)', color: 'var(--text-main)' }}>⭐ (1/5)</option>
                  </select>
                </div>

                {/* Sayfa Başı Ortalama Kelime (WPP) & Kalibrasyon */}
                <div style={{ gridColumn: '1 / -1', minWidth: 0, background: 'var(--surface-subtle)', padding: '10px 14px', borderRadius: '12px', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '4px' }}>
                      ⚡ Sayfa Başı Ortalama Kelime (WPP)
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="50"
                        max="1000"
                        value={wordsPerPage}
                        onChange={e => setWordsPerPage(e.target.value)}
                        style={{
                          width: '80px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '8px',
                          padding: '6px 10px', color: 'var(--text-main)', fontSize: '13px', fontWeight: 800
                        }}
                      />
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>kelime/sayfa (WPM ve ETA motoru için)</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsCalibrationOpen(true)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      background: 'var(--indigo-bg)',
                      border: '1px solid var(--indigo)',
                      color: 'var(--indigo)',
                      fontSize: '12px',
                      fontWeight: 800,
                      padding: '8px 14px',
                      borderRadius: '8px',
                      cursor: 'pointer'
                    }}
                  >
                    <span>📸</span>
                    <span>Sayfa Fotoğrafı ile Kalibre Et</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Section 3: Özet & Notlar */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>Özet / Notlar</label>
              <textarea
                rows={3}
                placeholder="Kitap hakkında kişisel özetiniz veya almak istediğiniz notlar..."
                value={summary}
                onChange={e => setSummary(e.target.value)}
                style={{
                  width: '100%', boxSizing: 'border-box', background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '12px',
                  padding: '11px 14px', color: 'var(--text-main)', fontSize: '14px', outline: 'none', resize: 'vertical'
                }}
              />
            </div>

            {/* Section 4: Emanet Takibi */}
            <div style={{
              background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: '16px', padding: '16px'
            }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '14px', fontWeight: 600, color: 'var(--text-main)' }}>
                <input
                  type="checkbox"
                  checked={isLentOut}
                  onChange={e => setIsLentOut(e.target.checked)}
                  style={{ width: '18px', height: '18px', accentColor: 'var(--indigo)' }}
                />
                🤝 Bu kitabı başkasına emanet verdim
              </label>

              {isLentOut && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginTop: '12px' }}>
                  <div style={{ minWidth: 0 }}>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>Emanet Edilen Kişi</label>
                    <input
                      type="text"
                      placeholder="Örn: Ahmet Yılmaz"
                      value={lentToName}
                      onChange={e => setLentToName(e.target.value)}
                      style={{
                        width: '100%', boxSizing: 'border-box', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '10px',
                        padding: '9px 12px', color: 'var(--text-main)', fontSize: '13px', outline: 'none'
                      }}
                    />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>Emanet Tarihi</label>
                    <input
                      type="date"
                      value={lentDate}
                      onChange={e => setLentDate(e.target.value)}
                      style={{
                        width: '100%', boxSizing: 'border-box', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '10px',
                        padding: '9px 12px', color: 'var(--text-main)', fontSize: '13px', outline: 'none'
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Footer Buttons */}
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', flexWrap: 'wrap', paddingTop: '16px', borderTop: '1px solid var(--border)' }}>
              <button
                type="button"
                onClick={handleCloseModal}
                style={{
                  background: 'var(--surface-subtle)', color: 'var(--text-main)', border: '1px solid var(--border)', padding: '12px 20px',
                  borderRadius: '12px', cursor: 'pointer', fontSize: '14px', fontWeight: 600
                }}
              >
                İptal
              </button>
              <button
                type="submit"
                disabled={isSubmitting || (!!existingBook && !allowDuplicate)}
                style={{
                  background: isSubmitting
                    ? 'var(--indigo)'
                    : existingBook && !allowDuplicate
                    ? 'rgba(245, 158, 11, 0.4)'
                    : existingBook && allowDuplicate
                    ? 'linear-gradient(135deg, #F59E0B, #D97706)'
                    : 'linear-gradient(135deg, #10B981, #059669)',
                  color: '#FFFFFF',
                  border: 'none',
                  padding: '12px 24px',
                  borderRadius: '12px',
                  cursor: (existingBook && !allowDuplicate) ? 'not-allowed' : 'pointer',
                  fontSize: '14px',
                  fontWeight: 700,
                  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  opacity: (existingBook && !allowDuplicate) ? 0.7 : 1
                }}
              >
                {isSubmitting
                  ? 'Kaydediliyor...'
                  : existingBook && !allowDuplicate
                  ? '⚠️ Kitap Kütüphanenizde Mevcut'
                  : existingBook && allowDuplicate
                  ? '➕ 2. Kopya Olarak Ekle'
                  : '📚 Kütüphaneme Ekle'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* 3. Aşama: Canlı Barkod Kamera Tarayıcı Modalı */}
      <LiveBarcodeScannerModal
        isOpen={isBarcodeScannerOpen}
        onClose={() => setIsBarcodeScannerOpen(false)}
        onDetected={handleBarcodeDetected}
      />

      {/* 4. Aşama: Sayfa Kelime Kalibrasyon Modalı */}
      {isCalibrationOpen && (
        <PageCalibrationModal
          isOpen={isCalibrationOpen}
          onClose={() => setIsCalibrationOpen(false)}
          bookTitle={title || 'Yeni Kitap'}
          currentWordsPerPage={parseInt(wordsPerPage) || 250}
          onCalibrated={(newCount) => {
            setWordsPerPage(String(newCount));
          }}
          onSuccess={(msg) => {
            setSuccessNotice(msg);
          }}
        />
      )}
    </>
  );
}
