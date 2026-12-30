'use client';

import { useState, useEffect, useCallback } from 'react';
import { X, CheckCircle2, Wallet } from 'lucide-react';
import ModalShell from '@/components/ui/ModalShell';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import type { ReadingQueueRunway } from '@/lib/reading-coach';

interface PurchasableBook {
  id: string;
  title: string;
  author?: string;
  total_pages?: number | null;
  purchase_price?: number | string | null;
  estimated_price?: number | string | null;
  purchased_from?: string | null;
  is_family_shared?: number | boolean | null;
}

interface BudgetWalletOption {
  id: string;
  name: string;
  type?: string;
  balance?: number;
  currency?: string;
  is_active?: number;
}

interface BudgetCategoryOption {
  id: string;
  name: string;
  type?: string;
  icon?: string;
}

interface MarkBookPurchasedModalProps {
  isOpen: boolean;
  book: PurchasableBook | null;
  onClose: () => void;
  onSuccess: (msg: string) => void;
  queueRunway?: ReadingQueueRunway;
}

export default function MarkBookPurchasedModal({
  isOpen,
  book,
  onClose,
  onSuccess,
  queueRunway
}: MarkBookPurchasedModalProps) {
  const [targetStatus, setTargetStatus] = useState<'wishlist' | 'reading'>('wishlist');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [purchasedFrom, setPurchasedFrom] = useState('');
  const [purchasedDate, setPurchasedDate] = useState(() => getTodayTurkeyDate());
  const [totalPages, setTotalPages] = useState('');
  const [addToBudget, setAddToBudget] = useState(false);

  const [wallets, setWallets] = useState<BudgetWalletOption[]>([]);
  const [categories, setCategories] = useState<BudgetCategoryOption[]>([]);
  const [selectedWalletId, setSelectedWalletId] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [loadingBudget, setLoadingBudget] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !book) return;
    setTargetStatus('wishlist');
    const initialPrice = book.purchase_price ?? book.estimated_price ?? '';
    setPurchasePrice(initialPrice !== '' && initialPrice !== null ? String(initialPrice) : '');
    setPurchasedFrom(book.purchased_from || '');
    setPurchasedDate(getTodayTurkeyDate());
    setTotalPages(book.total_pages && book.total_pages > 0 ? String(book.total_pages) : '');
    setAddToBudget(false);
    setErrorMessage(null);
  }, [isOpen, book]);

  useEffect(() => {
    if (!isOpen || !addToBudget || wallets.length > 0) return;
    let active = true;
    setLoadingBudget(true);
    fetch('/api/budget')
      .then((res) => res.json())
      .then((j) => {
        if (!active || !j?.success || !j?.data) return;
        const rawAccounts: BudgetWalletOption[] = Array.isArray(j.data.accounts) ? j.data.accounts : (j.data.wallets || []);
        const activeWallets = rawAccounts.filter(
          (w) =>
            w.is_active !== 0 &&
            w.type !== 'loan' &&
            w.type !== 'time_deposit' &&
            (!w.currency || w.currency === 'TRY')
        );
        const expenseCats = ((j.data.categories || []) as BudgetCategoryOption[]).filter((c) => c.type !== 'income');
        setWallets(activeWallets);
        setCategories(expenseCats);
        if (activeWallets.length > 0) setSelectedWalletId(activeWallets[0].id);
        const preferredCat = expenseCats.find((c) =>
          /eğitim|kitap|kültür|hobi|kişisel/i.test(c.name || '')
        );
        if (preferredCat) setSelectedCategoryId(preferredCat.id);
        else if (expenseCats.length > 0) setSelectedCategoryId(expenseCats[0].id);
      })
      .catch(() => {
        if (active) setErrorMessage('Bütçe hesapları yüklenemedi.');
      })
      .finally(() => {
        if (active) setLoadingBudget(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, addToBudget, wallets.length]);

  const handleClose = useCallback(() => {
    setErrorMessage(null);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleClose]);

  if (!isOpen || !book) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const parsedPrice = purchasePrice !== '' ? Number(purchasePrice) : null;
    if (parsedPrice !== null && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      setErrorMessage('Lütfen geçerli bir alım fiyatı girin.');
      return;
    }
    if (addToBudget && (!parsedPrice || parsedPrice <= 0)) {
      setErrorMessage('Bütçeye gider işlemek için 0’dan büyük bir fiyat girmelisiniz.');
      return;
    }
    if (addToBudget && !selectedWalletId) {
      setErrorMessage('Lütfen harcamanın düşüleceği hesabı seçin.');
      return;
    }

    setIsSubmitting(true);
    try {
      const libRes = await fetch('/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'mark_purchased',
          book_id: book.id,
          target_status: targetStatus,
          purchase_price: parsedPrice,
          purchased_from: purchasedFrom.trim() || null,
          purchased_date: purchasedDate,
          total_pages: totalPages !== '' ? parseInt(totalPages, 10) : undefined
        })
      });
      const libJson = await libRes.json();
      if (!libRes.ok || !libJson.success) {
        setErrorMessage(libJson.error || 'Satın alma işlemi tamamlanamadı.');
        return;
      }

      if (addToBudget && parsedPrice && parsedPrice > 0) {
        const txRes = await fetch('/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            wallet_id: selectedWalletId,
            category_id: selectedCategoryId || undefined,
            merchant: purchasedFrom.trim() || 'Kitapçı',
            amount: parsedPrice,
            notes: `Kitap alımı: ${book.title}`,
            transaction_date: purchasedDate,
            is_family_shared: book.is_family_shared ?? 1
          })
        });
        const txJson = await txRes.json();
        if (!txRes.ok || !txJson.success) {
          onSuccess(`${libJson.message} (Bütçe kaydı oluşturulamadı: ${txJson.error || 'Hata'})`);
          onClose();
          return;
        }
        onSuccess(`${libJson.message} 💸 Bütçeye ${parsedPrice.toLocaleString('tr-TR')} ₺ gider işlendi.`);
        onClose();
        return;
      }

      onSuccess(libJson.message || 'Kitap kütüphanenize taşındı.');
      onClose();
    } catch {
      setErrorMessage('Sunucu bağlantısı kurulamadı.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={handleClose}
      ariaLabel="Satın Alındı Olarak İşaretle"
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
        zIndex: 1060
      }}
      contentClassName="card"
      contentStyle={{
        width: '100%',
        maxWidth: '460px',
        maxHeight: '90vh',
        overflowY: 'auto',
        padding: '20px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        border: '1px solid var(--border)'
      }}
    >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={18} color="#10B981" />
            <div>
              <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: 'var(--text-main)' }}>
                Satın Alındı Olarak İşaretle
              </h3>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {book.title}
              </div>
            </div>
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

        {queueRunway?.status === 'saturated' && (
          <div style={{ fontSize: '11px', padding: '10px 12px', borderRadius: '8px', backgroundColor: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.35)', color: '#F87171' }}>
            <strong>🛑 Dur ve Düşün:</strong> Kitaplığında zaten <strong>{queueRunway.estimatedMonths} aylık</strong> ({queueRunway.unreadBookCount} kitap / {queueRunway.unreadPages.toLocaleString('tr-TR')} sayfa) okunmamış stok var. Bu kitabı bugün alırsan sırası tahmini <strong>{queueRunway.estimatedClearDate}</strong> tarihinde gelecek. Yine de almak istiyorsan aşağıdan onaylayabilirsin.
          </div>
        )}

        {errorMessage && (
          <div style={{ fontSize: '11px', padding: '8px 10px', borderRadius: '8px', backgroundColor: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#F87171' }}>
            {errorMessage}
          </div>
        )}

        <form autoComplete="off" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
              Kütüphanede Hangi Rafa Aktarılsın?
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              {[
                { id: 'wishlist', label: '📌 Okunacak Rafı' },
                { id: 'reading', label: '📖 Okumaya Başla' }
              ].map((opt) => {
                const selected = targetStatus === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTargetStatus(opt.id as 'wishlist' | 'reading')}
                    style={{
                      padding: '8px 10px',
                      borderRadius: '8px',
                      border: selected ? '1px solid #6366F1' : '1px solid var(--border)',
                      backgroundColor: selected ? 'rgba(99, 102, 241, 0.15)' : 'var(--surface-subtle)',
                      color: selected ? 'var(--text-main)' : 'var(--text-muted)',
                      fontSize: '12px',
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

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                Alım Fiyatı (₺)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                placeholder="0.00"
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

            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                Satın Alınan Yer
              </label>
              <input
                type="text"
                value={purchasedFrom}
                onChange={(e) => setPurchasedFrom(e.target.value)}
                placeholder="Amazon, Kitapyurdu..."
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

            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                Alım Tarihi
              </label>
              <input
                type="date"
                value={purchasedDate}
                onChange={(e) => setPurchasedDate(e.target.value)}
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

            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                Sayfa Sayısı (Opsiyonel)
              </label>
              <input
                type="number"
                min="1"
                value={totalPages}
                onChange={(e) => setTotalPages(e.target.value)}
                placeholder="0"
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
          </div>

          {/* Bütçe Entegrasyonu */}
          <div
            style={{
              padding: '10px',
              borderRadius: '10px',
              backgroundColor: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
              <input
                type="checkbox"
                checked={addToBudget}
                onChange={(e) => setAddToBudget(e.target.checked)}
              />
              <Wallet size={14} color="#10B981" />
              <span>Bütçeye gider olarak da işle</span>
            </label>

            {addToBudget && (
              loadingBudget ? (
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Hesaplar yükleniyor...</div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '3px' }}>
                      Ödeme Hesabı
                    </label>
                    <select
                      value={selectedWalletId}
                      onChange={(e) => setSelectedWalletId(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '7px 8px',
                        borderRadius: '7px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'var(--surface)',
                        color: 'var(--text-main)',
                        fontSize: '11px'
                      }}
                    >
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '3px' }}>
                      Harcama Kategorisi
                    </label>
                    <select
                      value={selectedCategoryId}
                      onChange={(e) => setSelectedCategoryId(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '7px 8px',
                        borderRadius: '7px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'var(--surface)',
                        color: 'var(--text-main)',
                        fontSize: '11px'
                      }}
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '4px' }}>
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
              disabled={isSubmitting}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                border: 'none',
                background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: 800,
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
                opacity: isSubmitting ? 0.65 : 1
              }}
            >
              {isSubmitting ? 'İşleniyor...' : '✅ Kütüphaneye Aktar'}
            </button>
          </div>
        </form>
    </ModalShell>
  );
}
