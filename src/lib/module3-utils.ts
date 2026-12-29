// Singularity Life OS - Modül 3 (Yaşam Alanları, Biyometri, Araç & Kütüphane) Hesaplama ve Doğrulama Yardımcıları

/**
 * 1. Okuma Seansı Sayfa Aralığı Doğrulaması (Bulgu 7)
 * Negatif aralık veya bitiş <= başlangıç hatalarını engeller; WPM hesaplamasını korur.
 */
export function validateReadingSessionPages(
  inputMode: 'count' | 'range',
  startPage: string | number,
  endPageOrCount: string | number
): { valid: boolean; error?: string; pagesRead: number } {
  const start = typeof startPage === 'string' ? parseInt(startPage, 10) || 0 : startPage;
  if (inputMode === 'count') {
    const count = typeof endPageOrCount === 'string' ? parseInt(endPageOrCount, 10) || 0 : endPageOrCount;
    if (count <= 0) {
      return { valid: false, error: 'Okunan sayfa sayısı en az 1 olmalıdır.', pagesRead: 0 };
    }
    return { valid: true, pagesRead: count };
  } else {
    const end = typeof endPageOrCount === 'string' ? parseInt(endPageOrCount, 10) || 0 : endPageOrCount;
    if (end <= start) {
      return { valid: false, error: 'Bitiş sayfası başlangıç sayfasından büyük olmalıdır.', pagesRead: 0 };
    }
    return { valid: true, pagesRead: end - start };
  }
}

/**
 * 2. Çoklu Araç Bakım Defteri İzolasyonu & KPI Hesaplaması (Bulgu 3)
 * Çok araçlı ailelerde servis kayıtlarının birbirine karışmasını engeller.
 */
export interface MaintenanceRecordInput {
  vehicle_id?: string | null;
  cost?: number | string | null;
  km_at_service?: number | string | null;
  [key: string]: unknown;
}

export function filterAndCalculateMaintenance<T extends MaintenanceRecordInput>(records: T[], vehicleId?: string) {
  const filtered = vehicleId
    ? records.filter((r) => r.vehicle_id === vehicleId)
    : records;
  const totalSpent = filtered.reduce((acc, curr) => acc + (Number(curr.cost) || 0), 0);
  const totalCount = filtered.length;
  const avgCost = totalCount > 0 ? Math.round(totalSpent / totalCount) : 0;
  const latestRecord = filtered[0];
  const nextTargetKm = latestRecord ? (Number(latestRecord.km_at_service) || 0) + 15000 : 15000;
  return { filtered, totalSpent, totalCount, avgCost, latestRecord, nextTargetKm };
}

export interface FastingPhaseInfo {
  currentPhase: string;
  phaseColor: string;
  phaseDescription: string;
}

/**
 * Geçen oruç saatine göre biyolojik/metabolik faz bilgisini döndürür.
 * Hem sunucu (/api/health/fasting) hem istemci (FastingTimerCard) tarafı için tek kaynak.
 */
export function getFastingBiologicalPhase(elapsedHours: number): FastingPhaseInfo {
  if (elapsedHours >= 72) {
    return {
      currentPhase: '🛡️ 72 Saat: Bağışıklık Sistemi Yenilenmesi',
      phaseColor: '#EC4899',
      phaseDescription: 'Eski akyuvarlar tamamen geridönüştürüldü, yeni kök hücre tabanlı bağışıklık sistemi oluşuyor.'
    };
  }
  if (elapsedHours >= 48) {
    return {
      currentPhase: '👑 48 Saat: Kök Hücre & Büyüme Hormonu Zirvesi',
      phaseColor: '#8B5CF6',
      phaseDescription: 'Büyüme hormonu (HGH) %500 arttı; hücresel yaşlanmaya karşı kök hücre aktivasyonu maksimum seviyede.'
    };
  }
  if (elapsedHours >= 36) {
    return {
      currentPhase: '🧬 36 Saat: Derin Otofaji & Derin Hücresel Temizlik',
      phaseColor: '#6366F1',
      phaseDescription: 'Hücre içi çöp, katlanmamış proteinler ve disfonksiyonel organeller %300 hızla temizleniyor.'
    };
  }
  if (elapsedHours >= 24) {
    return {
      currentPhase: '🔥 24 Saat: Tam Otofaji & Glikojen Sıfırlaması',
      phaseColor: '#F59E0B',
      phaseDescription: 'Karaciğer glikojen depoları tamamen boşaldı, otofajik süreç aktif olarak hasarlı proteinleri dönüştürüyor.'
    };
  }
  if (elapsedHours >= 18) {
    return {
      currentPhase: '🧬 18 Saat: İleri Otofaji & Hücre Yenilenmesi',
      phaseColor: '#8B5CF6',
      phaseDescription: 'Eski ve hasarlı hücre organelleri hızla temizleniyor, hücresel gençleşme derinleşti.'
    };
  }
  if (elapsedHours >= 16) {
    return {
      currentPhase: '✨ 16 Saat: Temel Otofaji Başlangıcı',
      phaseColor: '#8B5CF6',
      phaseDescription: 'Temel otofaji eşiği aşıldı; hasarlı hücre bileşenleri sindirilmeye başlandı.'
    };
  }
  if (elapsedHours >= 12) {
    return {
      currentPhase: '🔥 Ketozis & Yüksek Yağ Yakımı',
      phaseColor: '#F59E0B',
      phaseDescription: 'Glikojen depoları tükendi; vücut birincil enerji olarak yağ yakıyor.'
    };
  }
  if (elapsedHours >= 4) {
    return {
      currentPhase: '⚡ Yağ Yakımına Geçiş',
      phaseColor: '#10B981',
      phaseDescription: 'İnsülin düştü, yağ asitleri serbest bırakılıyor.'
    };
  }
  return {
    currentPhase: 'Kan Şekeri Düşüşü',
    phaseColor: '#3B82F6',
    phaseDescription: 'Vücut sindirimi tamamlıyor, insülin seviyeleri dengeleniyor.'
  };
}

/**
 * 3. İstemci Taraflı Oruç Sayacı (Fasting Timer) Matematiksel Reaktivitesi (Bulgu 2)
 * Sekme arka planda kalsa dahi istemci saatiyle reaktif geçen süre ve metabolik faz hesaplar.
 */
export function calculateFastingProgress(startTimeStr?: string, targetEndTimeStr?: string) {
  if (!startTimeStr) return null;
  const now = Date.now();
  const startTime = new Date(startTimeStr).getTime();
  const targetTime = targetEndTimeStr ? new Date(targetEndTimeStr).getTime() : startTime + 16 * 3600 * 1000;

  const elapsedMs = Math.max(0, now - startTime);
  const totalDurationMs = Math.max(1000, targetTime - startTime);
  const remainingMs = Math.max(0, targetTime - now);

  const elapsedSeconds = Math.floor((elapsedMs / 1000) % 60);
  const elapsedMinutes = Math.floor((elapsedMs / (1000 * 60)) % 60);
  const elapsedHours = Math.floor(elapsedMs / (1000 * 60 * 60));

  const remainingMinutes = Math.floor((remainingMs / (1000 * 60)) % 60);
  const remainingHours = Math.floor(remainingMs / (1000 * 60 * 60));

  const progressPercent = Math.min(100, Math.round((elapsedMs / totalDurationMs) * 100));

  const elapsedText = `${elapsedHours.toString().padStart(2, '0')}:${elapsedMinutes.toString().padStart(2, '0')}:${elapsedSeconds.toString().padStart(2, '0')}`;
  const remainingText = remainingMs > 0
    ? `${remainingHours} sa ${remainingMinutes} dk`
    : 'Hedefe Ulaşıldı! 🏆';

  const { currentPhase, phaseColor, phaseDescription } = getFastingBiologicalPhase(elapsedHours);

  return {
    elapsedText,
    remainingText,
    progressPercent,
    currentPhase,
    phaseColor,
    phaseDescription,
    elapsedMs,
    remainingMs
  };
}
