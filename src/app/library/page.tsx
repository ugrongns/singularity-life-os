'use client';

import { useState, useEffect, useMemo, startTransition } from 'react';
import dynamic from 'next/dynamic';
import SharedLayout from '@/components/layout/SharedLayout';
import LibraryHeroCard from '@/components/library/LibraryHeroCard';
import ReadingProgressTrendCard from '@/components/library/ReadingProgressTrendCard';
import BookShelfList from '@/components/library/BookShelfList';
import PageLoadingState from '@/components/ui/PageLoadingState';
// Okuma seansı modalı ana sayfa ile ortak chunk'ta zaten bulunduğundan statik import edilir;
// lazy (next/dynamic) sarmalayıcısı mobil PWA'da React #306 (lazy -> object) hatasına yol açıyordu.
import ReadingSessionModal from '@/components/modals/ReadingSessionModal';

// Ağır kütüphane modalları ve barkod tarayıcı zinciri yalnızca açıldığında yüklenir
const QuotesDrawer = dynamic(() => import('@/components/library/QuotesDrawer'), { ssr: false });
const AddBookModal = dynamic(() => import('@/components/modals/AddBookModal'), { ssr: false });
const AddToBuyModal = dynamic(() => import('@/components/modals/AddToBuyModal'), { ssr: false });
const MarkBookPurchasedModal = dynamic(() => import('@/components/modals/MarkBookPurchasedModal'), { ssr: false });
const BookDetailModal = dynamic(() => import('@/components/modals/BookDetailModal'), { ssr: false });
const GoodreadsImportModal = dynamic(() => import('@/components/modals/GoodreadsImportModal'), { ssr: false });

type ShelfBook = React.ComponentProps<typeof BookShelfList>['books'][number];
type LibraryHeroProps = React.ComponentProps<typeof LibraryHeroCard>;
type DetailBook = NonNullable<React.ComponentProps<typeof BookDetailModal>['book']>;
type PurchasableBook = React.ComponentProps<typeof MarkBookPurchasedModal>['book'];

interface LibraryPageData {
  profile?: LibraryHeroProps['profile'];
  coach?: LibraryHeroProps['coach'];
  queueRunway?: LibraryHeroProps['queueRunway'];
  activeReadingBook?: LibraryHeroProps['activeBook'];
  activeReadingBooks?: LibraryHeroProps['activeBooks'];
  books?: ShelfBook[];
  [key: string]: unknown;
}

export default function LibraryPage() {
  const [data, setData] = useState<LibraryPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isSessionOpen, setIsSessionOpen] = useState(false);
  const [sessionBookId, setSessionBookId] = useState<string | undefined>(undefined);
  const [isQuotesOpen, setIsQuotesOpen] = useState(false);
  const [isAddBookOpen, setIsAddBookOpen] = useState(false);
  const [isAddToBuyOpen, setIsAddToBuyOpen] = useState(false);
  const [markPurchasedBook, setMarkPurchasedBook] = useState<PurchasableBook>(null);
  const [isGoodreadsOpen, setIsGoodreadsOpen] = useState(false);
  const [selectedBookDetail, setSelectedBookDetail] = useState<DetailBook | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const fetchData = async () => {
    setFetchError(null);
    try {
      const libRes = await fetch('/api/library');
      const libJ = await libRes.json();
      if (libRes.ok && libJ.success) {
        setData(libJ.data);
      } else {
        setFetchError(libJ?.error || 'Kütüphane verileri yüklenemedi.');
      }
    } catch (err) {
      console.error('Kütüphane veri yükleme hatası:', err);
      setFetchError('Sunucuya bağlanılamadı. Lütfen bağlantınızı kontrol edip tekrar deneyin.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();

    const handleRefresh = () => {
      fetchData();
    };
    window.addEventListener('singularity-refresh', handleRefresh);
    return () => window.removeEventListener('singularity-refresh', handleRefresh);
  }, []);

  const handleUpdate = (msg?: string) => {
    fetchData();
    if (msg) showToast(msg);
  };

  const handleQuickPageUpdate = async (bookId: string, newPage: number) => {
    try {
      const res = await fetch('/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book_id: bookId, current_page: newPage })
      });
      const j = await res.json();
      if (j.success) handleUpdate(j.message);
      else showToast(j.error || 'Sayfa güncellenemedi.');
    } catch {
      showToast('Bağlantı hatası oluştu.');
    }
  };

  const handleOpenSessionForBook = (bId?: string) => {
    startTransition(() => {
      setSessionBookId(bId);
      setIsSessionOpen(true);
    });
  };

  const sessionBooks = useMemo(
    () =>
      (data?.books || []).filter(
        (b) => b.status !== 'to_buy' && b.status !== 'completed'
      ),
    [data?.books]
  );

  const ownedBooks = useMemo(
    () => (data?.books || []).filter((b) => b.status !== 'to_buy'),
    [data?.books]
  );

  const openDetailByIdOrBook = (b: { id: string; title: string; author?: string; total_pages?: number; current_page?: number; status?: string }) => {
    const matched = data?.books?.find((item) => item.id === b.id);
    if (matched) {
      setSelectedBookDetail(matched as DetailBook);
    } else {
      setSelectedBookDetail({
        id: b.id,
        title: b.title,
        author: b.author || '',
        total_pages: b.total_pages ?? 0,
        current_page: b.current_page ?? 0,
        status: b.status || 'wishlist'
      } as DetailBook);
    }
  };

  const activeDetailBook = selectedBookDetail
    ? (data?.books?.find((b) => b.id === selectedBookDetail.id) || selectedBookDetail)
    : null;

  if (loading) {
    return (
      <SharedLayout>
        <PageLoadingState
          icon="📚"
          title="Kişisel Kütüphane Yükleniyor..."
          description="Aktif kitaplar, okuma seansları, hız (WPM) trendi ve alıntılar derleniyor"
          color="var(--primary)"
        />
      </SharedLayout>
    );
  }

  if (fetchError && !data) {
    return (
      <SharedLayout>
        <div style={{ padding: '24px 16px', maxWidth: '520px', margin: '40px auto' }}>
          <div className="card" style={{ textAlign: 'center', padding: '28px 20px', display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'center' }}>
            <div style={{ fontSize: '32px' }}>⚠️</div>
            <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--text-main)' }}>
              Kütüphane Verileri Yüklenemedi
            </h2>
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-muted)' }}>
              {fetchError}
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setLoading(true);
                fetchData();
              }}
              style={{ padding: '8px 18px', fontSize: '12px', fontWeight: 800 }}
            >
              Tekrar Dene
            </button>
          </div>
        </div>
      </SharedLayout>
    );
  }

  return (
    <SharedLayout>
      {toastMsg && (
        <div
          className="toast-glass"
          role="status"
          aria-live="polite"
          style={{ zIndex: 1100 }}
        >
          {toastMsg}
        </div>
      )}

      {/* Üst Başlık */}
      <div style={{ padding: '0 16px 8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 900, margin: 0, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
            📚 Kütüphane & Okuma Analitiği
          </h1>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 12px' }}>
            Literal.club, Readwise ve Apple Books estetiğinde rafine okuma ve ikinci beyin merkezi
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsGoodreadsOpen(true)}
          style={{
            padding: '7px 12px',
            borderRadius: 'var(--radius-full)',
            border: '1px solid var(--border)',
            background: 'var(--surface-subtle)',
            color: 'var(--text-main)',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
            marginBottom: '8px'
          }}
        >
          📥 Goodreads CSV İçe Aktar
        </button>
      </div>

      {/* Ana Gövde: Üstte Geniş Hero/KPI Bento, Altta 4-6 Sütunlu Kitaplık Vitrini */}
      <div style={{ padding: '0 16px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <LibraryHeroCard
          profile={data?.profile || { yearly_target_books: 24, monthly_target_books: 2, daily_target_pages: 30, evaluation_window_days: 7, completedBooksCount: 0, targetProgressPercent: 0, calibrated_avg_wpm: 220, avgMinutesPerPage: '1.4' }}
          coach={data?.coach}
          queueRunway={data?.queueRunway}
          activeBook={data?.activeReadingBook}
          activeBooks={data?.activeReadingBooks}
          onOpenSession={(bId) => handleOpenSessionForBook(bId || data?.activeReadingBook?.id)}
          onOpenQuotes={() => setIsQuotesOpen(true)}
          onOpenBookDetail={(b) => openDetailByIdOrBook(b)}
          onUpdate={handleUpdate}
        />

        {/* Kitap Okuma Hızı (WPM) & Seans Zaman Serisi Kartı (Faz 2) */}
        <ReadingProgressTrendCard
          onOpenSession={() => handleOpenSessionForBook(data?.activeReadingBook?.id)}
          onUpdate={handleUpdate}
        />

        <BookShelfList
          books={data?.books || []}
          onQuickPageUpdate={handleQuickPageUpdate}
          onOpenAddBookModal={() => setIsAddBookOpen(true)}
          onOpenAddToBuyModal={() => setIsAddToBuyOpen(true)}
          onOpenMarkPurchasedModal={(b) => setMarkPurchasedBook(b)}
          onOpenSessionForBook={(bId) => handleOpenSessionForBook(bId)}
          onUpdate={handleUpdate}
        />
      </div>

      {/* Kitap Ekleme Modalı */}
      {isAddBookOpen && (
        <AddBookModal
          isOpen={isAddBookOpen}
          onClose={() => setIsAddBookOpen(false)}
          onSuccess={(msg) => handleUpdate(msg)}
          onOpenBookDetail={(b) => openDetailByIdOrBook(b)}
          queueRunway={data?.queueRunway}
        />
      )}

      {/* Alınacaklara Kitap Ekleme Modalı */}
      {isAddToBuyOpen && (
        <AddToBuyModal
          isOpen={isAddToBuyOpen}
          onClose={() => setIsAddToBuyOpen(false)}
          onSuccess={(msg) => handleUpdate(msg)}
          onOpenBookDetail={(b) => openDetailByIdOrBook(b)}
        />
      )}

      {/* Satın Alındı Onay Modalı */}
      {Boolean(markPurchasedBook) && (
        <MarkBookPurchasedModal
          isOpen={Boolean(markPurchasedBook)}
          book={markPurchasedBook}
          onClose={() => setMarkPurchasedBook(null)}
          onSuccess={(msg) => handleUpdate(msg)}
          queueRunway={data?.queueRunway}
        />
      )}

      {/* Okuma Seansı Modalı */}
      {isSessionOpen && (
        <ReadingSessionModal
          isOpen={isSessionOpen}
          onClose={() => {
            setIsSessionOpen(false);
            setSessionBookId(undefined);
          }}
          books={sessionBooks}
          preselectedBookId={sessionBookId}
          onSuccess={(msg) => handleUpdate(msg)}
        />
      )}

      {/* Alıntılar & İkinci Beyin Side Drawer'ı (Masaüstü: Sağdan Açılır 480px, Mobil: Bottom-Sheet) */}
      {isQuotesOpen && (
        <QuotesDrawer
          isOpen={isQuotesOpen}
          onClose={() => setIsQuotesOpen(false)}
          books={ownedBooks}
          onQuoteAdded={() => handleUpdate('📖 Alıntı deftere eklendi!')}
          onQuoteDeleted={() => handleUpdate('🗑️ Alıntı defterden silindi.')}
        />
      )}

      {/* Goodreads CSV İçe Aktarma Modalı */}
      {isGoodreadsOpen && (
        <GoodreadsImportModal
          isOpen={isGoodreadsOpen}
          existingBooks={data?.books || []}
          onClose={() => setIsGoodreadsOpen(false)}
          onSuccess={(msg) => handleUpdate(msg)}
        />
      )}

      {/* Kitap Detay Modalı */}
      {activeDetailBook && (
        <BookDetailModal
          isOpen={Boolean(activeDetailBook)}
          book={activeDetailBook}
          onClose={() => setSelectedBookDetail(null)}
          onOpenSession={(bId) => handleOpenSessionForBook(bId)}
          onOpenMarkPurchased={(b) => setMarkPurchasedBook(b)}
          onSuccess={(msg) => {
            handleUpdate(msg);
          }}
        />
      )}
    </SharedLayout>
  );
}
