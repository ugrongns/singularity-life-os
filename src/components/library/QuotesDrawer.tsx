'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Bookmark, Plus, X, Search, Sparkles, Trash2 } from 'lucide-react';
import ModalShell from '@/components/ui/ModalShell';

interface Quote {
  id: string;
  book_title: string;
  author: string;
  page_number?: number;
  quote_text: string;
  reflection_note?: string;
  created_at: string;
}

interface QuotesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  books: Array<{ id: string; title: string; status?: string }>;
  onQuoteAdded: () => void;
  onQuoteDeleted?: () => void;
}

export default function QuotesDrawer({ isOpen, onClose, books, onQuoteAdded, onQuoteDeleted }: QuotesDrawerProps) {
  const ownedBooks = useMemo(
    () =>
      books
        .filter((b) => b.status !== 'to_buy')
        .sort((a, b) => a.title.localeCompare(b.title, 'tr')),
    [books]
  );
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedBookId, setSelectedBookId] = useState(ownedBooks[0]?.id || '');
  const [pageNumber, setPageNumber] = useState('');
  const [quoteText, setQuoteText] = useState('');
  const [reflectionNote, setReflectionNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [exportingNoteId, setExportingNoteId] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  useEffect(() => {
    if (ownedBooks.length > 0 && (!selectedBookId || !ownedBooks.some(b => b.id === selectedBookId))) {
      setSelectedBookId(ownedBooks[0].id);
    }
  }, [ownedBooks, selectedBookId]);

  const fetchQuotes = async () => {
    try {
      setLoading(true);
      setFetchError(null);
      const res = await fetch('/api/library/quotes');
      const json = await res.json();
      if (res.ok && json.success) {
        setQuotes(json.data);
      } else {
        setFetchError(json.error || 'Alıntılar yüklenemedi.');
      }
    } catch (err) {
      console.error('Alıntıları çekme hatası:', err);
      setFetchError('Alıntılar servisine bağlanılamadı.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      setNoticeMsg(null);
      setConfirmDeleteId(null);
      fetchQuotes();
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleAddQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBookId = selectedBookId || ownedBooks[0]?.id;
    if (!targetBookId) {
      setErrorMsg('Alıntı eklemek için önce kütüphanenize bir kitap eklemelisiniz.');
      return;
    }
    if (!quoteText.trim()) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/library/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          book_id: targetBookId,
          page_number: parseInt(pageNumber, 10) || null,
          quote_text: quoteText.trim(),
          reflection_note: reflectionNote.trim() || undefined
        })
      });
      const json = await res.json();
      if (json.success) {
        setQuoteText('');
        setReflectionNote('');
        setPageNumber('');
        setShowAddForm(false);
        fetchQuotes();
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
        onQuoteAdded();
      } else {
        setErrorMsg(json.error || 'Alıntı kaydedilemedi.');
      }
    } catch (err) {
      console.error('Alıntı kaydetme hatası:', err);
      setErrorMsg('Alıntı kaydedilirken bağlantı hatası oluştu.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteQuote = async (quoteId: string) => {
    setDeletingId(quoteId);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/library/quotes?id=${encodeURIComponent(quoteId)}`, {
        method: 'DELETE'
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setQuotes(prev => prev.filter(item => item.id !== quoteId));
        setConfirmDeleteId(null);
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
        onQuoteDeleted?.();
      } else {
        setErrorMsg(json.error || 'Alıntı silinemedi.');
      }
    } catch {
      setErrorMsg('Alıntı silinirken bağlantı hatası oluştu.');
    } finally {
      setDeletingId(null);
    }
  };

  const filteredQuotes = quotes.filter(q => {
    if (!searchQuery.trim()) return true;
    const qTerm = searchQuery.toLowerCase();
    return (
      q.quote_text.toLowerCase().includes(qTerm) ||
      (q.reflection_note && q.reflection_note.toLowerCase().includes(qTerm)) ||
      q.book_title.toLowerCase().includes(qTerm) ||
      q.author.toLowerCase().includes(qTerm)
    );
  });

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Alıntılar ve Notlar Çekmecesi"
      overlayStyle={{ zIndex: 1050 }}
      contentClassName="bottom-sheet side-drawer-responsive"
      contentStyle={{
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        background: 'var(--surface)',
        padding: '20px',
        overflowY: 'auto'
      }}
    >
      <style>{`
        @keyframes slideInFromRight {
          from { transform: translateX(100%); }
          to { transform: translateX(0); }
        }
        @media (min-width: 768px) {
          .side-drawer-responsive {
            position: fixed !important;
            top: 0 !important;
            right: 0 !important;
            bottom: 0 !important;
            width: 480px !important;
            max-width: 92vw !important;
            height: 100vh !important;
            max-height: 100vh !important;
            border-radius: 0 !important;
            border-left: 1px solid var(--border) !important;
            box-shadow: -8px 0 32px rgba(0, 0, 0, 0.3) !important;
            animation: slideInFromRight 0.25s cubic-bezier(0.16, 1, 0.3, 1) !important;
          }
        }
      `}</style>
        <div className="sheet-handle sm:hidden" />

        {/* 1. Başlık & Kapat / Yeni Alıntı Butonları */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                backgroundColor: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                color: 'var(--text-muted)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <Bookmark size={16} />
            </div>
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                Alıntı & İkinci Beyin
              </h3>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                Readwise Kalitesinde Dijital Çıkarımlar ({quotes.length})
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => setShowAddForm(!showAddForm)}
              style={{
                height: '30px',
                padding: '4px 10px',
                fontSize: '11px',
                fontWeight: 700,
                backgroundColor: showAddForm ? 'var(--surface-subtle)' : 'var(--primary)',
                color: showAddForm ? 'var(--text-main)' : 'var(--primary-contrast)',
                border: showAddForm ? '1px solid var(--border)' : '1px solid var(--primary)',
                borderRadius: '6px',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease'
              }}
            >
              {showAddForm ? <X size={12} /> : <Plus size={12} />}
              <span>{showAddForm ? 'Vazgeç' : 'Yeni Alıntı'}</span>
            </button>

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
              title="Kapat"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Genel Hata ve Bilgilendirme Bildirimleri */}
        {errorMsg && !showAddForm && (
          <div role="alert" style={{ background: 'var(--rose-bg)', border: '1px solid var(--rose)', color: 'var(--rose)', padding: '8px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 600 }}>
            ⚠️ {errorMsg}
          </div>
        )}
        {noticeMsg && (
          <div role="status" style={{ background: 'var(--emerald-bg)', border: '1px solid var(--emerald)', color: 'var(--emerald)', padding: '8px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 700 }}>
            {noticeMsg}
          </div>
        )}

        {/* 2. Yeni Alıntı Ekleme Formu */}
        {showAddForm && (
          <form autoComplete="off"
            onSubmit={handleAddQuote}
            style={{
              background: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              padding: '14px',
              borderRadius: 'var(--radius-md)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}
          >
            {errorMsg && (
              <div style={{ background: 'var(--rose-bg)', border: '1px solid var(--rose)', color: 'var(--rose)', padding: '8px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 600 }}>
                ⚠️ {errorMsg}
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
              <div style={{ minWidth: 0 }}>
                <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>Kitap Seçin:</label>
                <select
                  value={selectedBookId}
                  onChange={e => setSelectedBookId(e.target.value)}
                  disabled={ownedBooks.length === 0}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '8px',
                    fontSize: '12px',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    marginTop: '2px',
                    background: 'var(--surface)',
                    color: 'var(--text-main)',
                    fontWeight: 600
                  }}
                >
                  {ownedBooks.length === 0 ? (
                    <option value="">Kütüphanede kitap yok</option>
                  ) : (
                    ownedBooks.map(b => (
                      <option key={b.id} value={b.id}>{b.title}</option>
                    ))
                  )}
                </select>
              </div>
              <div style={{ minWidth: 0 }}>
                <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>Sayfa No:</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  placeholder="0"
                  value={pageNumber}
                  onChange={e => setPageNumber(e.target.value)}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '8px',
                    fontSize: '12px',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    marginTop: '2px',
                    background: 'var(--surface)',
                    color: 'var(--text-main)'
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>Alıntı Metni: *</label>
              <textarea
                rows={3}
                placeholder="Kitaptan altını çizdiğiniz veya aklınıza kazınan cümle..."
                required
                value={quoteText}
                onChange={e => setQuoteText(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  fontSize: '13px',
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                  marginTop: '2px',
                  background: 'var(--surface)',
                  color: 'var(--text-main)',
                  fontStyle: 'italic',
                  lineHeight: '1.4'
                }}
              />
            </div>

            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>Kişisel Çıkarım / Aksiyon Notu:</label>
              <input
                type="text"
                placeholder="Bu fikri projelerime veya hayatıma nasıl uyarlarım?"
                value={reflectionNote}
                onChange={e => setReflectionNote(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  fontSize: '12px',
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                  marginTop: '2px',
                  background: 'var(--surface)',
                  color: 'var(--text-main)'
                }}
              />
            </div>

            <button
              type="submit"
              className="btn-primary"
              disabled={isSubmitting}
              style={{
                height: '36px',
                padding: '8px',
                fontSize: '12px',
                fontWeight: 800,
                background: 'var(--primary)',
                borderRadius: '6px',
                border: 'none',
                color: 'var(--primary-contrast)',
                cursor: 'pointer'
              }}
            >
              {isSubmitting ? 'Kaydediliyor...' : '✓ Alıntıyı Deftere Ekle'}
            </button>
          </form>
        )}

        {/* 3. Canlı Arama Çubuğu */}
        {quotes.length > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '6px 12px',
              backgroundColor: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              borderRadius: '8px'
            }}
          >
            <Search size={14} color="var(--text-muted)" />
            <input
              type="text"
              placeholder="Alıntılarda, kitaplarda veya notlarda ara..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              style={{
                border: 'none',
                background: 'transparent',
                outline: 'none',
                width: '100%',
                fontSize: '12px',
                color: 'var(--text-main)'
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '0 4px' }}
              >
                ✕
              </button>
            )}
          </div>
        )}

        {/* 4. Alıntılar Listesi (Readwise Kartları) */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)', fontSize: '13px' }}>
            Alıntılar yükleniyor...
          </div>
        ) : fetchError ? (
          <div
            role="alert"
            style={{
              textAlign: 'center',
              padding: '24px 16px',
              backgroundColor: 'var(--rose-bg)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--rose)',
              color: 'var(--rose)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '10px',
              fontSize: '12px',
              fontWeight: 700
            }}
          >
            <span>⚠️ {fetchError}</span>
            <button
              type="button"
              onClick={fetchQuotes}
              className="btn-subtle"
              style={{ padding: '6px 14px', fontSize: '11px', fontWeight: 800 }}
            >
              🔄 Tekrar Dene
            </button>
          </div>
        ) : filteredQuotes.length === 0 ? (
          <div
            style={{
              textAlign: 'center',
              padding: '40px 16px',
              backgroundColor: 'var(--surface-subtle)',
              borderRadius: 'var(--radius-md)',
              border: '1px dashed var(--border)'
            }}
          >
            <div style={{ fontSize: '28px', marginBottom: '6px' }}>📝</div>
            <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-main)' }}>
              {searchQuery ? 'Aramanızla eşleşen alıntı bulunamadı.' : 'Henüz Alıntı Eklenmedi'}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
              Okuduğunuz kitaplardan ilham veren cümleleri ve çıkarımlarınızı kaydedin.
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', flex: 1 }}>
            {filteredQuotes.map(q => (
              <div
                key={q.id}
                style={{
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  borderLeft: '3px solid var(--primary)',
                  borderRadius: 'var(--radius-md)',
                  padding: '14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  transition: 'background 0.15s ease'
                }}
              >
                {/* Alıntı Metni (İtalik & Tırnak Vurgusu) */}
                <div style={{ position: 'relative', paddingLeft: '12px' }}>
                  <span
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: '-6px',
                      fontSize: '24px',
                      color: 'var(--text-subtle)',
                      fontFamily: 'serif',
                      lineHeight: '1'
                    }}
                  >
                    “
                  </span>
                  <p
                    style={{
                      fontSize: '13px',
                      fontStyle: 'italic',
                      lineHeight: '1.5',
                      color: 'var(--text-main)',
                      margin: 0
                    }}
                  >
                    {q.quote_text}
                  </p>
                </div>

                {/* Kişisel Çıkarım / Aksiyon Rozeti */}
                {q.reflection_note && (
                  <div
                    style={{
                      fontSize: '11px',
                      color: 'var(--text-main)',
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                      padding: '6px 10px',
                      borderRadius: '6px',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '5px'
                    }}
                  >
                    <Sparkles size={13} style={{ color: 'var(--indigo)', flexShrink: 0, marginTop: '2px' }} />
                    <span style={{ lineHeight: '1.4' }}>
                      <strong>Çıkarım:</strong> {q.reflection_note}
                    </span>
                  </div>
                )}

                {/* Kitap, Sayfa & Silme Aksiyonu Alt Künyesi */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '10px',
                    color: 'var(--text-muted)',
                    paddingTop: '6px',
                    borderTop: '1px dashed var(--border)',
                    flexWrap: 'wrap',
                    gap: '6px'
                  }}
                >
                  <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                    📖 {q.book_title} {q.page_number ? `(sf. ${q.page_number})` : ''}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginLeft: 'auto' }}>
                    <span>✍️ {q.author}</span>
                    <button
                      type="button"
                      disabled={exportingNoteId === q.id}
                      onClick={async () => {
                        if (exportingNoteId) return;
                        setExportingNoteId(q.id);
                        setErrorMsg(null);
                        setNoticeMsg(null);
                        try {
                          const res = await fetch('/api/notes', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              action: 'import_from_quote',
                              title: `Alıntı: ${q.book_title}`,
                              content: `> ${q.quote_text}\n\n**Kaynak:** ${q.book_title} — ${q.author}${q.page_number ? ` (sf. ${q.page_number})` : ''}${q.reflection_note ? `\n\n## Düşüncem\n${q.reflection_note}` : ''}`,
                              linked_book_id: (q as { book_id?: string }).book_id || books.find(b => b.title === q.book_title)?.id || null,
                              tags: ['alıntı', 'kitap']
                            })
                          });
                          const json = await res.json();
                          if (res.ok && json.success) {
                            setNoticeMsg('📝 Alıntı İkinci Beyin notlarına aktarıldı!');
                          } else {
                            setErrorMsg(json.error || 'Alıntı notlara aktarılamadı.');
                          }
                        } catch {
                          setErrorMsg('Notlara aktarılırken bağlantı hatası oluştu.');
                        } finally {
                          setExportingNoteId(null);
                        }
                      }}
                      title="İkinci Beyin Notlarına Aktar"
                      style={{
                        padding: '3px 7px',
                        fontSize: '10px',
                        fontWeight: 700,
                        borderRadius: '5px',
                        border: '1px solid var(--border-strong)',
                        background: 'var(--surface)',
                        color: 'var(--text-main)',
                        cursor: exportingNoteId === q.id ? 'not-allowed' : 'pointer',
                        opacity: exportingNoteId === q.id ? 0.6 : 1
                      }}
                    >
                      {exportingNoteId === q.id ? '⏳ Aktarılıyor...' : '📝 Nota Aktar'}
                    </button>
                    {confirmDeleteId === q.id ? (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <button
                          type="button"
                          disabled={deletingId === q.id}
                          onClick={() => handleDeleteQuote(q.id)}
                          style={{
                            padding: '3px 8px',
                            fontSize: '10px',
                            fontWeight: 700,
                            borderRadius: '5px',
                            border: 'none',
                            backgroundColor: 'var(--rose)',
                            color: 'var(--primary-contrast)',
                            cursor: deletingId === q.id ? 'not-allowed' : 'pointer',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {deletingId === q.id ? '...' : 'Sil'}
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === q.id}
                          onClick={() => setConfirmDeleteId(null)}
                          style={{
                            padding: '3px 7px',
                            fontSize: '10px',
                            fontWeight: 600,
                            borderRadius: '5px',
                            border: '1px solid var(--border)',
                            backgroundColor: 'var(--surface)',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          Vazgeç
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(q.id)}
                        aria-label={`"${q.book_title}" alıntısını sil`}
                        title="Alıntıyı Sil"
                        style={{
                          background: 'transparent',
                          border: '1px solid var(--border)',
                          borderRadius: '5px',
                          color: 'var(--text-muted)',
                          padding: '3px 6px',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
    </ModalShell>
  );
}
