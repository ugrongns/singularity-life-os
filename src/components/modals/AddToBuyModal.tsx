'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import { X, Link2, Barcode, Sparkles } from 'lucide-react';
import ModalShell from '@/components/ui/ModalShell';
import ScopeToggle from '@/components/ui/ScopeToggle';

const LiveBarcodeScannerModal = dynamic(() => import('./LiveBarcodeScannerModal'), { ssr: false });

interface ExistingBookPreview {
  id: string;
  title: string;
  author?: string;
  status?: string;
  [key: string]: unknown;
}

interface AddToBuyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (msg: string) => void;
  onOpenBookDetail?: (book: ExistingBookPreview) => void;
}

export default function AddToBuyModal({
  isOpen,
  onClose,
  onSuccess,
  onOpenBookDetail
}: AddToBuyModalProps) {
  const [purchaseUrl, setPurchaseUrl] = useState('');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [publisher, setPublisher] = useState('');
  const [isbn, setIsbn] = useState('');
  const [totalPages, setTotalPages] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [priority, setPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [estimatedPrice, setEstimatedPrice] = useState('');
  const [purchasedFrom, setPurchasedFrom] = useState('');
  const [notes, setNotes] = useState('');
  const [isFamilyShared, setIsFamilyShared] = useState(true);

  const [isFetchingLink, setIsFetchingLink] = useState(false);
  const [isBarcodeScannerOpen, setIsBarcodeScannerOpen] = useState(false);
  const [isAnalyzingIsbn, setIsAnalyzingIsbn] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [existingBook, setExistingBook] = useState<ExistingBookPreview | null>(null);
  const [allowDuplicate, setAllowDuplicate] = useState(false);

  const titleInputRef = useRef<HTMLInputElement>(null);

  const resetForm = useCallback(() => {
    setPurchaseUrl('');
    setTitle('');
    setAuthor('');
    setPublisher('');
    setIsbn('');
    setTotalPages('');
    setCoverUrl('');
    setPriority('medium');
    setEstimatedPrice('');
    setPurchasedFrom('');
    setNotes('');
    setIsFamilyShared(true);
    setInfoNotice(null);
    setErrorMessage(null);
    setExistingBook(null);
    setAllowDuplicate(false);
    setIsBarcodeScannerOpen(false);
  }, []);

  const handleClose = useCallback(() => {
    resetForm();
    onClose();
  }, [resetForm, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      titleInputRef.current?.focus();
    }, 60);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  const handleFetchLink = async (overrideUrl?: string) => {
    const cleanUrl = (typeof overrideUrl === 'string' ? overrideUrl : purchaseUrl).trim();
    if (!cleanUrl) {
      setErrorMessage('Önce bir satış sayfası linki yapıştırın.');
      return;
    }
    setIsFetchingLink(true);
    setErrorMessage(null);
    setInfoNotice(null);
    try {
      const res = await fetch('/api/library/fetch-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleanUrl })
      });
      const j = await res.json();
      if (!res.ok || !j.success) {
        setErrorMessage(j.error || 'Bağlantı okunamadı.');
        return;
      }
      const d = j.data || {};
      if (d.title && !title.trim()) setTitle(d.title);
      if (d.author && !author.trim()) setAuthor(d.author);
      if (d.estimated_price !== undefined && d.estimated_price !== null && !estimatedPrice) {
        setEstimatedPrice(String(d.estimated_price));
      }
      if (d.purchased_from && !purchasedFrom.trim()) setPurchasedFrom(d.purchased_from);
      if (d.cover_url && !coverUrl) setCoverUrl(d.cover_url);
      if (d.purchase_url) setPurchaseUrl(d.purchase_url);
      setInfoNotice(j.message || 'Bağlantı bilgileri forma aktarıldı.');
    } catch {
      setErrorMessage('Bağlantı getirilirken ağ hatası oluştu.');
    } finally {
      setIsFetchingLink(false);
    }
  };

  const handleIsbnDetected = async (detectedCode: string) => {
    setIsBarcodeScannerOpen(false);
    setIsAnalyzingIsbn(true);
    setErrorMessage(null);
    setInfoNotice(null);
    setIsbn(detectedCode);
    try {
      const res = await fetch('/api/library/scan-isbn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isbn: detectedCode })
      });
      const j = await res.json();
      if (res.status === 409 && j.existing_book) {
        setExistingBook(j.existing_book);
        setAllowDuplicate(false);
        setErrorMessage(j.error || 'Bu kitap zaten kütüphanenizde mevcut.');
        return;
      }
      if (j.success && j.data) {
        if (j.data.title) setTitle(j.data.title);
        if (j.data.author) setAuthor(j.data.author);
        if (j.data.publisher) setPublisher(j.data.publisher);
        if (j.data.total_pages) setTotalPages(String(j.data.total_pages));
        if (j.data.cover_url) setCoverUrl(j.data.cover_url);
        if (j.already_in_library && j.existing_book) {
          setExistingBook(j.existing_book);
          setAllowDuplicate(false);
          setErrorMessage(j.message || `Bu kitap zaten kütüphanenizde mevcut: "${j.existing_book.title}"`);
        } else {
          setExistingBook(null);
          setInfoNotice(`📚 ISBN (${detectedCode}) bilgileri getirildi. Kontrol edip kaydedebilirsiniz.`);
        }
      } else {
        setErrorMessage(j.error || 'ISBN bilgisi bulunamadı, kitap adını elle girebilirsiniz.');
      }
    } catch {
      setErrorMessage('ISBN sorgulanırken hata oluştu.');
    } finally {
      setIsAnalyzingIsbn(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent, forceDuplicate = false) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMessage('Kitap adı zorunludur.');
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
          status: 'to_buy',
          title: title.trim(),
          author: author.trim() || 'Bilinmeyen Yazar',
          publisher: publisher.trim() || undefined,
          isbn: isbn.trim() || undefined,
          total_pages: totalPages ? parseInt(totalPages, 10) : 0,
          cover_url: coverUrl.trim() || undefined,
          purchase_url: purchaseUrl.trim() || undefined,
          priority,
          estimated_price: estimatedPrice !== '' ? Number(estimatedPrice) : undefined,
          purchased_from: purchasedFrom.trim() || undefined,
          notes: notes.trim() || undefined,
          is_family_shared: isFamilyShared ? 1 : 0,
          allow_duplicate: forceDuplicate || allowDuplicate
        })
      });

      const j = await res.json();
      if (res.status === 409 && j.is_duplicate && j.existing_book) {
        setExistingBook(j.existing_book);
        setErrorMessage(j.error);
        return;
      }

      if (!res.ok || !j.success) {
        setErrorMessage(j.error || 'Kitap alınacaklar listesine eklenemedi.');
        return;
      }

      const msg = j.message || `🛒 "${title.trim()}" alınacaklar listenize eklendi!`;
      resetForm();
      onSuccess(msg);
      onClose();
    } catch {
      setErrorMessage('Sunucuya bağlanılamadı.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <ModalShell
        isOpen={isOpen}
        onClose={handleClose}
        ariaLabel="Alınacaklara Kitap Ekle"
        overlayClassName="modal-backdrop"
        overlayStyle={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.72)',
          backdropFilter: 'blur(6px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
          zIndex: 1050
        }}
        contentClassName="card"
        contentStyle={{
          width: '100%',
          maxWidth: '520px',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          border: '1px solid var(--border)'
        }}
      >
          {/* Başlık */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--text-main)' }}>
                🛒 Alınacaklara Kitap Ekle
              </h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '11px', color: 'var(--text-muted)' }}>
                Satıştaysa linkini yapıştırın; değilse yalnızca kitap ve yazar adını yazıp kaydedin.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Kapat"
              style={{
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                width: '30px',
                height: '30px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
                cursor: 'pointer'
              }}
            >
              <X size={16} />
            </button>
          </div>

          {/* 1. Satış Linki & Barkod Kısayolu */}
          <div
            style={{
              padding: '10px',
              borderRadius: '10px',
              backgroundColor: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                <Link2 size={13} color="#0EA5E9" />
                Satış Sayfası Linki (Opsiyonel)
              </label>
              <button
                type="button"
                onClick={() => setIsBarcodeScannerOpen(true)}
                disabled={isAnalyzingIsbn}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '11px',
                  fontWeight: 700,
                  padding: '4px 8px',
                  borderRadius: '6px',
                  border: '1px solid rgba(99, 102, 241, 0.35)',
                  backgroundColor: 'rgba(99, 102, 241, 0.1)',
                  color: '#818CF8',
                  cursor: 'pointer'
                }}
              >
                <Barcode size={13} />
                {isAnalyzingIsbn ? 'Taranıyor...' : 'ISBN / Barkod Tara'}
              </button>
            </div>

            <div style={{ display: 'flex', gap: '6px' }}>
              <input
                type="url"
                value={purchaseUrl}
                onChange={(e) => setPurchaseUrl(e.target.value)}
                placeholder="https://www.amazon.com.tr/... veya kitapyurdu.com/..."
                style={{
                  flex: 1,
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--text-main)',
                  fontSize: '12px'
                }}
              />
              <button
                type="button"
                onClick={() => void handleFetchLink()}
                disabled={isFetchingLink || !purchaseUrl.trim()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '0 12px',
                  borderRadius: '8px',
                  border: '1px solid rgba(14, 165, 233, 0.4)',
                  backgroundColor: 'rgba(14, 165, 233, 0.12)',
                  color: '#38BDF8',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: isFetchingLink || !purchaseUrl.trim() ? 'not-allowed' : 'pointer',
                  opacity: isFetchingLink || !purchaseUrl.trim() ? 0.6 : 1,
                  whiteSpace: 'nowrap'
                }}
              >
                <Sparkles size={13} />
                {isFetchingLink ? 'Çekiliyor...' : 'Bilgileri Getir'}
              </button>
            </div>
          </div>

          {infoNotice && (
            <div style={{ fontSize: '11px', padding: '8px 10px', borderRadius: '8px', backgroundColor: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', color: '#34D399' }}>
              {infoNotice}
            </div>
          )}

          {errorMessage && (
            <div style={{ fontSize: '11px', padding: '8px 10px', borderRadius: '8px', backgroundColor: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#F87171', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <span>{errorMessage}</span>
              {existingBook && (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {onOpenBookDetail && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = existingBook;
                        handleClose();
                        onOpenBookDetail(target);
                      }}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '6px',
                        border: '1px solid rgba(99, 102, 241, 0.4)',
                        backgroundColor: 'rgba(99, 102, 241, 0.15)',
                        color: '#A5B4FC',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      Mevcut Kitabı Aç
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      setAllowDuplicate(true);
                      handleSubmit(e as unknown as React.FormEvent, true);
                    }}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '6px',
                      border: '1px solid rgba(245, 158, 11, 0.4)',
                      backgroundColor: 'rgba(245, 158, 11, 0.15)',
                      color: '#FBBF24',
                      fontSize: '11px',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    Yine de Alınacaklara Ekle
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 2. Temel Form */}
          <form autoComplete="off" onSubmit={(e) => handleSubmit(e, false)} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '4px' }}>
                  Kitap Adı <span style={{ color: '#EF4444' }}>*</span>
                </label>
                <input
                  ref={titleInputRef}
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Kitap adı"
                  style={{
                    width: '100%',
                    padding: '9px 11px',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--surface-subtle)',
                    color: 'var(--text-main)',
                    fontSize: '13px',
                    fontWeight: 600
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '4px' }}>
                  Yazar Adı
                </label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Yazar adı (opsiyonel)"
                  style={{
                    width: '100%',
                    padding: '9px 11px',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--surface-subtle)',
                    color: 'var(--text-main)',
                    fontSize: '13px'
                  }}
                />
              </div>
            </div>

            {/* Öncelik & Tahmini Fiyat & Mağaza */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                  Öncelik
                </label>
                <div style={{ display: 'flex', gap: '4px' }}>
                  {[
                    { id: 'high', label: '🔴 Yüksek', activeColor: '#EF4444' },
                    { id: 'medium', label: '🟡 Orta', activeColor: '#F59E0B' },
                    { id: 'low', label: '⚪ Düşük', activeColor: '#94A3B8' }
                  ].map((opt) => {
                    const selected = priority === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPriority(opt.id as 'high' | 'medium' | 'low')}
                        style={{
                          flex: 1,
                          padding: '6px 4px',
                          borderRadius: '7px',
                          border: selected ? `1px solid ${opt.activeColor}` : '1px solid var(--border)',
                          backgroundColor: selected ? `${opt.activeColor}1F` : 'var(--surface-subtle)',
                          color: selected ? 'var(--text-main)' : 'var(--text-muted)',
                          fontSize: '11px',
                          fontWeight: selected ? 800 : 600,
                          cursor: 'pointer'
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                  Tahmini Fiyat (₺)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={estimatedPrice}
                  onChange={(e) => setEstimatedPrice(e.target.value)}
                  placeholder="0"
                  style={{
                    width: '100%',
                    padding: '7px 10px',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--surface-subtle)',
                    color: 'var(--text-main)',
                    fontSize: '12px'
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                  Mağaza / Kaynak
                </label>
                <input
                  type="text"
                  value={purchasedFrom}
                  onChange={(e) => setPurchasedFrom(e.target.value)}
                  placeholder="Amazon, Kitapyurdu..."
                  style={{
                    width: '100%',
                    padding: '7px 10px',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--surface-subtle)',
                    color: 'var(--text-main)',
                    fontSize: '12px'
                  }}
                />
              </div>
            </div>

            {/* Not & Aile Paylaşımı */}
            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                Not (Opsiyonel)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Örn: İndirim bekleniyor, ciltli baskı tercih edilir..."
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface-subtle)',
                  color: 'var(--text-main)',
                  fontSize: '12px'
                }}
              />
            </div>

            <ScopeToggle
              isShared={isFamilyShared}
              onChange={setIsFamilyShared}
              compact
            />

            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap', gap: '8px', paddingTop: '4px' }}>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={handleClose}
                  style={{
                    padding: '8px 14px',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'transparent',
                    color: 'var(--text-muted)',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !title.trim()}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #0EA5E9 0%, #6366F1 100%)',
                    color: '#ffffff',
                    fontSize: '12px',
                    fontWeight: 800,
                    cursor: isSubmitting || !title.trim() ? 'not-allowed' : 'pointer',
                    opacity: isSubmitting || !title.trim() ? 0.65 : 1
                  }}
                >
                  {isSubmitting ? 'Kaydediliyor...' : '🛒 Listeye Ekle'}
                </button>
              </div>
            </div>
          </form>
      </ModalShell>

      {isBarcodeScannerOpen && (
        <LiveBarcodeScannerModal
          isOpen={isBarcodeScannerOpen}
          onClose={() => setIsBarcodeScannerOpen(false)}
          onDetected={handleIsbnDetected}
          onFetchStoreLink={(url) => {
            setIsBarcodeScannerOpen(false);
            setPurchaseUrl(url);
            void handleFetchLink(url);
          }}
        />
      )}
    </>
  );
}
