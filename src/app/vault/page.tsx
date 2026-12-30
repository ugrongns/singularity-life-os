'use client';
import { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import SharedLayout from '@/components/layout/SharedLayout';
import DigitalVaultCard from '@/components/vault/DigitalVaultCard';
import PageLoadingState from '@/components/ui/PageLoadingState';

const AddVaultItemModal = dynamic(() => import('@/components/modals/AddVaultItemModal'), { ssr: false });
const AddImportantDateModal = dynamic(() => import('@/components/modals/AddImportantDateModal'), { ssr: false });
const AddPetModal = dynamic(() => import('@/components/modals/AddPetModal'), { ssr: false });

type VaultCardProps = React.ComponentProps<typeof DigitalVaultCard>;
type VaultEditItem = React.ComponentProps<typeof AddVaultItemModal>['item'];
type DateEditItem = React.ComponentProps<typeof AddImportantDateModal>['item'];
type PetEditItem = React.ComponentProps<typeof AddPetModal>['item'];

interface VaultPageData {
  vaultItems?: VaultCardProps['vaultItems'];
  importantDates?: VaultCardProps['importantDates'];
  pets?: VaultCardProps['pets'];
}

export default function VaultPage() {
  const [data, setData] = useState<VaultPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Modals
  const [isVaultOpen, setIsVaultOpen] = useState(false);
  const [vaultEditItem, setVaultEditItem] = useState<VaultEditItem>(null);

  const [isDateOpen, setIsDateOpen] = useState(false);
  const [dateEditItem, setDateEditItem] = useState<DateEditItem>(null);

  const [isPetOpen, setIsPetOpen] = useState(false);
  const [petEditItem, setPetEditItem] = useState<PetEditItem>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const fetchData = useCallback(async () => {
    try {
      const vaultRes = await fetch('/api/digital-vault');
      const vaultJ = await vaultRes.json().catch(() => ({ success: false }));

      if (vaultRes.ok && vaultJ.success) {
        setData(vaultJ.data);
        setError(null);
      } else {
        setError(vaultJ.error || 'Kasa verileri yüklenemedi.');
      }
    } catch (err: unknown) {
      console.error(err);
      setError('Kasa verilerine erişilemedi. Lütfen bağlantınızı kontrol edin.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchData();

    const handleRefresh = () => {
      void fetchData();
    };
    window.addEventListener('singularity-refresh', handleRefresh);
    return () => window.removeEventListener('singularity-refresh', handleRefresh);
  }, [fetchData]);

  const handleUpdate = (msg?: string) => {
    if (msg) showToast(msg);
  };

  if (loading) {
    return (
      <SharedLayout>
        <PageLoadingState
          icon="🔒"
          title="Dijital Kasa & Evraklar Yükleniyor..."
          description="Kriptolanmış belgeler, poliçeler ve son geçerlilik uyarıları çözümleniyor"
          color="#6366F1"
        />
      </SharedLayout>
    );
  }

  return (
    <SharedLayout>
      {toastMsg && (
        <div className="toast-glass" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}

      <div style={{ padding: '0 16px 8px' }}>
        <h1 style={{ fontSize: '20px', fontWeight: 800, margin: 0 }}>🗂️ Dijital Kasa & Önemli Günler</h1>
        <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
          Pasaport, kimlik, tapu, sigorta, evcil hayvan karneleri ve doğum günleri
        </p>
      </div>

      <div className="dashboard-grid">
        <div className="col-full" style={{ display: 'flex', flexDirection: 'column', gap: '24px', width: '100%', minWidth: 0 }}>
          {!data && error && (
            <div className="card" style={{ padding: '36px', textAlign: 'center', backgroundColor: 'var(--surface)' }}>
              <div style={{ fontSize: '36px', marginBottom: '10px' }}>⚠️</div>
              <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-main)', marginBottom: '6px' }}>
                Kasa verileri yüklenemedi
              </div>
              <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
                {error}
              </div>
              <button
                className="btn-primary"
                onClick={() => { setLoading(true); setError(null); fetchData(); }}
                style={{ padding: '8px 20px', fontSize: '12px', fontWeight: 700 }}
              >
                🔄 Yeniden Dene
              </button>
            </div>
          )}
          {data && (
            <DigitalVaultCard
              vaultItems={data.vaultItems || []}
              importantDates={data.importantDates || []}
              pets={data.pets || []}
              onOpenAddVault={(item) => {
                setVaultEditItem(item || null);
                setIsVaultOpen(true);
              }}
              onOpenAddDate={(item) => {
                setDateEditItem(item || null);
                setIsDateOpen(true);
              }}
              onOpenAddPet={(item) => {
                setPetEditItem(item || null);
                setIsPetOpen(true);
              }}
              onRefresh={() => {}}
              onToast={showToast}
            />
          )}
        </div>
      </div>

      {/* Vault Modalı */}
      {isVaultOpen && (
        <AddVaultItemModal
          key={vaultEditItem?.id || 'new-vault'}
          isOpen={isVaultOpen}
          item={vaultEditItem}
          onClose={() => {
            setIsVaultOpen(false);
            setVaultEditItem(null);
          }}
          onSuccess={(msg) => handleUpdate(msg)}
        />
      )}

      {/* Important Date Modalı */}
      {isDateOpen && (
        <AddImportantDateModal
          key={dateEditItem?.id || 'new-date'}
          isOpen={isDateOpen}
          item={dateEditItem}
          onClose={() => {
            setIsDateOpen(false);
            setDateEditItem(null);
          }}
          onSuccess={(msg) => handleUpdate(msg)}
        />
      )}

      {/* Pet Modalı */}
      {isPetOpen && (
        <AddPetModal
          key={petEditItem?.id || 'new-pet'}
          isOpen={isPetOpen}
          item={petEditItem}
          onClose={() => {
            setIsPetOpen(false);
            setPetEditItem(null);
          }}
          onSuccess={(msg) => handleUpdate(msg)}
        />
      )}
    </SharedLayout>
  );
}
