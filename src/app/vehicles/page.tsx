'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import SharedLayout from '@/components/layout/SharedLayout';
import VehicleFleetCard from '@/components/vehicle/VehicleFleetCard';
import HomeOperationsCard from '@/components/home/HomeOperationsCard';
import PageLoadingState from '@/components/ui/PageLoadingState';

const MaintenanceHistoryModal = dynamic(() => import('@/components/vehicle/MaintenanceHistoryModal'), { ssr: false });
const AddFuelLogModal = dynamic(() => import('@/components/modals/AddFuelLogModal'), { ssr: false });
const AddVehicleServiceModal = dynamic(() => import('@/components/modals/AddVehicleServiceModal'), { ssr: false });
const AddHomeItemModal = dynamic(() => import('@/components/modals/AddHomeItemModal'), { ssr: false });
const AddVehicleModal = dynamic(() => import('@/components/modals/AddVehicleModal'), { ssr: false });

type VehicleFleetData = React.ComponentProps<typeof VehicleFleetCard>['data'] & {
  wallets?: Array<{ id: string; name: string; balance: number; type?: string; currency?: string; owner_name?: string; owner_avatar?: string; is_joint?: boolean }>;
};

interface HomeOpsData {
  maintenanceRecords?: React.ComponentProps<typeof HomeOperationsCard>['maintenanceRecords'];
  appliances?: React.ComponentProps<typeof HomeOperationsCard>['appliances'];
  wallets?: React.ComponentProps<typeof HomeOperationsCard>['wallets'];
}

export default function VehiclesPage() {
  const [vehicleData, setVehicleData] = useState<VehicleFleetData | null>(null);
  const [homeData, setHomeData] = useState<HomeOpsData | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [partialError, setPartialError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const selectedVehicleIdRef = useRef<string | null>(null);
  selectedVehicleIdRef.current = selectedVehicleId;

  // Modals
  const [isMaintHistOpen, setIsMaintHistOpen] = useState(false);
  const [isFuelModalOpen, setIsFuelModalOpen] = useState(false);
  const [isServiceModalOpen, setIsServiceModalOpen] = useState(false);
  const [isHomeModalOpen, setIsHomeModalOpen] = useState(false);
  const [isAddVehicleOpen, setIsAddVehicleOpen] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const fetchVehicleOnly = useCallback(async (vehId?: string | null) => {
    try {
      const activeVehId = vehId !== undefined ? vehId : selectedVehicleIdRef.current;
      const vehUrl = activeVehId ? `/api/vehicles?vehicle_id=${encodeURIComponent(activeVehId)}` : '/api/vehicles';
      const vehRes = await fetch(vehUrl);
      const vehJ = await vehRes.json().catch(() => ({ success: false }));
      if (vehRes.ok && vehJ.success) {
        setVehicleData(vehJ.data);
        setPartialError(null);
      } else {
        setPartialError(vehJ?.error || 'Araç verileri yüklenemedi.');
      }
    } catch {
      setPartialError('Araç verilerine bağlanılamadı.');
    }
  }, []);

  const fetchData = useCallback(async (vehId?: string | null) => {
    setFetchError(null);
    setPartialError(null);
    try {
      const activeVehId = vehId !== undefined ? vehId : selectedVehicleIdRef.current;
      const vehUrl = activeVehId ? `/api/vehicles?vehicle_id=${encodeURIComponent(activeVehId)}` : '/api/vehicles';

      const [vehRes, homeRes] = await Promise.all([
        fetch(vehUrl),
        fetch('/api/home-operations')
      ]);

      const [vehJ, homeJ] = await Promise.all([
        vehRes.json().catch(() => ({ success: false })),
        homeRes.json().catch(() => ({ success: false }))
      ]);

      const vehOk = vehRes.ok && vehJ.success;
      const homeOk = homeRes.ok && homeJ.success;

      if (vehOk) setVehicleData(vehJ.data);
      if (homeOk) setHomeData(homeJ.data);

      if (!vehOk && !homeOk) {
        setFetchError(vehJ?.error || homeJ?.error || 'Araç ve ev verileri yüklenemedi.');
      } else if (!vehOk) {
        setPartialError(`Araç verileri yüklenemedi: ${vehJ?.error || 'Sunucu hatası'}`);
      } else if (!homeOk) {
        setPartialError(`Ev operasyonları yüklenemedi: ${homeJ?.error || 'Sunucu hatası'}`);
      }
    } catch (err) {
      console.error(err);
      setFetchError('Sunucuya bağlanılamadı. Lütfen bağlantınızı kontrol edip tekrar deneyin.');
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

  const handleSelectVehicle = (vehId: string) => {
    setSelectedVehicleId(vehId);
    void fetchVehicleOnly(vehId);
  };

  const handleSuccess = (msg?: string) => {
    if (msg) showToast(msg);
  };

  if (loading) {
    return (
      <SharedLayout>
        <PageLoadingState
          icon="🚗"
          title="Araç & Ev Operasyonları Yükleniyor..."
          description="Muayene/kasko yasal tarihleri, servis kayıtları ve ev bakım takvimi denetleniyor"
          color="#06B6D4"
        />
      </SharedLayout>
    );
  }

  if (fetchError && !vehicleData && !homeData) {
    return (
      <SharedLayout>
        <div style={{ padding: '24px 16px', maxWidth: '520px', margin: '40px auto' }}>
          <div className="card" style={{ textAlign: 'center', padding: '28px 20px', display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'center' }}>
            <div style={{ fontSize: '32px' }}>⚠️</div>
            <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--text-main)' }}>
              Araç &amp; Ev Verileri Yüklenemedi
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
        <h1 style={{ fontSize: '20px', fontWeight: 800, margin: 0 }}>🚗 Araç & Ev Yönetim Merkezi</h1>
        <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
          Araç bakımı, yakıt günlüğü, muayene/sigorta takibi ve ev periyodik bakım / garanti merkezi
        </p>
      </div>

      {partialError && (
        <div style={{ padding: '0 16px 12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--amber-bg)', border: '1px solid rgba(245, 158, 11, 0.4)', color: 'var(--amber)', fontSize: '12px', fontWeight: 700 }}>
            <span>⚠️ {partialError}</span>
            <button
              type="button"
              onClick={() => void fetchData()}
              className="btn-subtle"
              style={{ padding: '4px 10px', fontSize: '11px', fontWeight: 800, borderRadius: 'var(--radius-sm)' }}
            >
              Tekrar Dene
            </button>
          </div>
        </div>
      )}

      <div className="dashboard-grid" style={{ alignItems: 'start', width: '100%', minWidth: 0 }}>
        {/* Sol Kolon: Araç Filosu */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', width: '100%', minWidth: 0 }}>
          <VehicleFleetCard
            data={vehicleData || { vehicles: [], maintenanceRecords: [] }}
            selectedVehicleId={selectedVehicleId || vehicleData?.vehicle?.id || undefined}
            onSelectVehicle={handleSelectVehicle}
            onOpenHistory={() => setIsMaintHistOpen(true)}
            onOpenFuelModal={() => setIsFuelModalOpen(true)}
            onOpenServiceModal={() => setIsServiceModalOpen(true)}
            onAddVehicle={() => setIsAddVehicleOpen(true)}
            onToast={showToast}
          />
        </div>

        {/* Sağ Kolon: Ev Operasyonları */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', width: '100%', minWidth: 0 }}>
          <HomeOperationsCard
            maintenanceRecords={homeData?.maintenanceRecords || []}
            appliances={homeData?.appliances || []}
            wallets={homeData?.wallets || vehicleData?.wallets || []}
            onOpenAddModal={() => setIsHomeModalOpen(true)}
            onRefresh={() => {}}
            onToast={showToast}
          />
        </div>
      </div>

      {/* Modallar (Dinamik + Koşullu Render) */}
      {isMaintHistOpen && (
        <MaintenanceHistoryModal
          isOpen={isMaintHistOpen}
          vehicle={vehicleData?.vehicle}
          onClose={() => setIsMaintHistOpen(false)}
        />
      )}

      {isFuelModalOpen && (
        <AddFuelLogModal
          isOpen={isFuelModalOpen}
          vehicleId={vehicleData?.vehicle?.id || ''}
          currentKm={vehicleData?.vehicle?.current_km || 0}
          wallets={vehicleData?.wallets || []}
          onClose={() => setIsFuelModalOpen(false)}
          onSuccess={(msg) => handleSuccess(msg)}
        />
      )}

      {isServiceModalOpen && (
        <AddVehicleServiceModal
          isOpen={isServiceModalOpen}
          vehicleId={vehicleData?.vehicle?.id || ''}
          currentKm={vehicleData?.vehicle?.current_km || 0}
          wallets={vehicleData?.wallets || []}
          onClose={() => setIsServiceModalOpen(false)}
          onSuccess={(msg) => handleSuccess(msg)}
        />
      )}

      {isHomeModalOpen && (
        <AddHomeItemModal
          isOpen={isHomeModalOpen}
          onClose={() => setIsHomeModalOpen(false)}
          onSuccess={(msg) => handleSuccess(msg)}
        />
      )}

      {isAddVehicleOpen && (
        <AddVehicleModal
          isOpen={isAddVehicleOpen}
          onClose={() => setIsAddVehicleOpen(false)}
          onSuccess={() => showToast('Araç başarıyla garajınıza eklendi! 🚗')}
        />
      )}
    </SharedLayout>
  );
}
