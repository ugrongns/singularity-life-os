'use client';
import { useState, useEffect, useCallback } from 'react';
import SharedLayout from '@/components/layout/SharedLayout';
import VehicleFleetCard from '@/components/vehicle/VehicleFleetCard';
import HomeOperationsCard from '@/components/home/HomeOperationsCard';
import MaintenanceHistoryModal from '@/components/vehicle/MaintenanceHistoryModal';
import AddFuelLogModal from '@/components/modals/AddFuelLogModal';
import AddVehicleServiceModal from '@/components/modals/AddVehicleServiceModal';
import AddHomeItemModal from '@/components/modals/AddHomeItemModal';
import AddVehicleModal from '@/components/modals/AddVehicleModal';
import PageLoadingState from '@/components/ui/PageLoadingState';

export default function VehiclesPage() {
  const [vehicleData, setVehicleData] = useState<any>(null);
  const [homeData, setHomeData] = useState<any>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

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

  const fetchData = useCallback(async (vehId?: string | null) => {
    setFetchError(null);
    try {
      const activeVehId = vehId !== undefined ? vehId : selectedVehicleId;
      const vehUrl = activeVehId ? `/api/vehicles?vehicle_id=${activeVehId}` : '/api/vehicles';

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
      }
    } catch (err) {
      console.error(err);
      setFetchError('Sunucuya bağlanılamadı. Lütfen bağlantınızı kontrol edip tekrar deneyin.');
    } finally {
      setLoading(false);
    }
  }, [selectedVehicleId]);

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
  };

  const handleSuccess = (msg?: string) => {
    fetchData();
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
            onRefresh={() => fetchData()}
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
            onRefresh={() => fetchData()}
            onToast={showToast}
          />
        </div>
      </div>

      {/* Modallar */}
      <MaintenanceHistoryModal
        isOpen={isMaintHistOpen}
        vehicle={vehicleData?.vehicle}
        onClose={() => setIsMaintHistOpen(false)}
      />

      <AddFuelLogModal
        isOpen={isFuelModalOpen}
        vehicleId={vehicleData?.vehicle?.id || ''}
        currentKm={vehicleData?.vehicle?.current_km || 0}
        wallets={vehicleData?.wallets || []}
        onClose={() => setIsFuelModalOpen(false)}
        onSuccess={(msg) => handleSuccess(msg)}
      />

      <AddVehicleServiceModal
        isOpen={isServiceModalOpen}
        vehicleId={vehicleData?.vehicle?.id || ''}
        currentKm={vehicleData?.vehicle?.current_km || 0}
        wallets={vehicleData?.wallets || []}
        onClose={() => setIsServiceModalOpen(false)}
        onSuccess={(msg) => handleSuccess(msg)}
      />

      <AddHomeItemModal
        isOpen={isHomeModalOpen}
        onClose={() => setIsHomeModalOpen(false)}
        onSuccess={(msg) => handleSuccess(msg)}
      />

      <AddVehicleModal
        isOpen={isAddVehicleOpen}
        onClose={() => setIsAddVehicleOpen(false)}
        onSuccess={() => { fetchData(); showToast('Araç başarıyla garajınıza eklendi! 🚗'); }}
      />
    </SharedLayout>
  );
}
