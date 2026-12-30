'use client';
import PageLoadingState from '@/components/ui/PageLoadingState';
import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import SharedLayout from '@/components/layout/SharedLayout';
import ShoppingListCard from '@/components/shopping/ShoppingListCard';

const AddShoppingItemModal = dynamic(() => import('@/components/modals/AddShoppingItemModal'), { ssr: false });
const CheckoutToWalletModal = dynamic(() => import('@/components/modals/CheckoutToWalletModal'), { ssr: false });

type ShoppingCardProps = React.ComponentProps<typeof ShoppingListCard>;
type ShoppingItemEdit = Parameters<NonNullable<ShoppingCardProps['onOpenAddItem']>>[0];
type CheckoutWallets = React.ComponentProps<typeof CheckoutToWalletModal>['wallets'];

interface ShoppingPageData {
  items?: ShoppingCardProps['items'];
  summary?: ShoppingCardProps['summary'];
  byCategory?: ShoppingCardProps['byCategory'];
  categoryTotals?: ShoppingCardProps['categoryTotals'];
  wallets?: CheckoutWallets;
}

export default function ShoppingPage() {
  const [data, setData] = useState<ShoppingPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Modals State
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<ShoppingItemEdit | null>(null);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const fetchData = async () => {
    setFetchError(null);
    try {
      const shopRes = await fetch('/api/shopping-list');
      const shopJ = await shopRes.json();

      if (shopRes.ok && shopJ.success) {
        setData(shopJ.data);
      } else {
        setFetchError(shopJ?.error || 'Alışveriş listesi yüklenemedi.');
      }
    } catch (err) {
      console.error(err);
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

  const handleSuccess = (msg?: string) => {
    fetchData();
    window.dispatchEvent(new CustomEvent('singularity-refresh'));
    if (msg) showToast(msg);
  };

  if (loading) {
    return (
      <SharedLayout>
        <PageLoadingState
          icon="🛒"
          title="Alışveriş & İhtiyaç Listesi Yükleniyor..."
          description="Tükenen malzemeler, planlanan alımlar ve bütçe sepeti derleniyor"
          color="#F59E0B"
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
              Alışveriş Listesi Yüklenemedi
            </h2>
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-muted)' }}>
              {fetchError}
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setLoading(true);
                void fetchData();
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
        <div className="toast-glass">
          {toastMsg}
        </div>
      )}

      <div style={{ padding: '0 16px 8px' }}>
        <h1 style={{ fontSize: '20px', fontWeight: 800, margin: 0 }}>🛒 Akıllı Market Listesi</h1>
        <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
          Markette tek elle hızlı sepetleme, reyon gruplandırması, bütçe takibi ve cüzdana aktarım
        </p>
      </div>

      <div style={{ padding: '0 16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {data && (
          <ShoppingListCard
            items={data.items || []}
            summary={data.summary || { total: 0, remaining: 0, done: 0, totalEstimated: 0, remainingEstimated: 0, checkedEstimated: 0 }}
            byCategory={data.byCategory || {}}
            categoryTotals={data.categoryTotals || {}}
            onOpenAddItem={(item) => {
              setEditItem(item || null);
              setIsAddOpen(true);
            }}
            onOpenCheckout={() => setIsCheckoutOpen(true)}
            onRefresh={fetchData}
            onToast={showToast}
          />
        )}
      </div>

      {/* Add / Edit Shopping Item Modal */}
      <AddShoppingItemModal
        key={editItem?.id || (isAddOpen ? 'new-item' : 'closed')}
        isOpen={isAddOpen}
        item={editItem}
        onClose={() => {
          setIsAddOpen(false);
          setEditItem(null);
        }}
        onSuccess={(msg) => handleSuccess(msg)}
      />

      {/* Checkout To Wallet Modal */}
      <CheckoutToWalletModal
        isOpen={isCheckoutOpen}
        wallets={data?.wallets || []}
        totalAmount={data?.summary?.checkedEstimated || 0}
        checkedCount={data?.summary?.done || 0}
        onClose={() => setIsCheckoutOpen(false)}
        onSuccess={(msg) => handleSuccess(msg)}
      />
    </SharedLayout>
  );
}
