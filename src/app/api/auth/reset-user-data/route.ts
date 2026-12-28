import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { getAuthUser, verifyPassword, clearAuthSessionCache } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import {
  // Child tables
  readingSessions,
  bookQuotes,
  nutritionMealItems,
  workoutExerciseLogs,
  vehicleFuelLogs,
  vehicleMaintenanceRecords,
  vehicleLegalReminders,

  // Personal / Scoped tables
  books,
  nutritionMeals,
  fastingSessions,
  packagedFoodScans,
  dietMealOptions,
  workoutSessions,
  foodNutrientProfiles,
  waterIntakeLogs,
  smartScaleLogs,
  biometrics,
  sleepLogs,
  moodLogs,
  supplementRoutines,
  supplementIntakeLogs,
  userHealthProfile,
  userReadingProfile,
  personalDebtsReceivables,

  // Shared Family tables
  vehicles,
  homeMaintenanceRecords,
  homeAppliances,
  digitalVaultItems,
  importantDates,
  petRecords,
  shoppingListItems,
  sinkingFunds,
  transactions,
  walletsAccounts,
  categories,
  recurringBills,
  habits,
  habitLogs,
  noteFolders,
  notes,
  workoutRoutines,
  bookBookmarks,
  bookCovers,
  timeBlocks,
  okrObjectives,
  okrKeyResults,
  okrCheckIns,
  tasks,
  appSettings
} from '@/db/schema';
import { ensureFamilyCategories } from '@/lib/budget-categories';
import { getDashboardLayoutSettingKey } from '@/lib/dashboard-widgets';
import { eq, and, or, like, inArray } from 'drizzle-orm';

const RESET_DATA_MAX = 5;
const RESET_DATA_WINDOW_MS = 15 * 60 * 1000;
const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store, no-cache, must-revalidate', Pragma: 'no-cache' };

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser({ includeSecrets: true });

    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Oturum bulunamadı. Lütfen giriş yapın.' }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const ip = getClientIp(req);
    const { allowed, retryAfterMs } = checkRateLimit(
      `reset-data:${user.id}:${ip}`,
      RESET_DATA_MAX,
      RESET_DATA_WINDOW_MS
    );
    if (!allowed) {
      const retryAfterSec = Math.ceil(retryAfterMs / 1000);
      return NextResponse.json(
        {
          success: false,
          error: `Çok fazla sıfırlama denemesi yapıldı. Lütfen ${Math.ceil(retryAfterSec / 60)} dakika sonra tekrar deneyin.`,
          code: 'RATE_LIMITED'
        },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(retryAfterSec) } }
      );
    }

    const body = await req.json().catch(() => ({}));
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password) {
      return NextResponse.json(
        { success: false, error: 'Verileri sıfırlamak için mevcut Master Parolanızı girmelisiniz.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const isPasswordValid = await verifyPassword(password, user.password_hash, user.password_salt);
    if (!isPasswordValid) {
      return NextResponse.json(
        { success: false, error: 'Girdiğiniz Master Parola hatalı. Sıfırlama işlemi iptal edildi.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const isMasterAdmin = user.is_master_account === 1 || (user.is_master_account === undefined && user.role === 'admin');
    const scope = body.scope || (isMasterAdmin ? 'family' : 'personal'); // 'personal' | 'family'
    const userId = user.id;
    const familyId = user.family_id || `fam-${userId}`;
    const now = new Date().toISOString();

    await db.transaction(async (tx) => {
      // 1. KİŞİSEL VERİLERİN GÜVENLİ TEMİZLİĞİ (Tüm reset işlemlerinde o kullanıcının kişisel verileri temizlenir)
      
      // Kitaplar ve okuma seansları (Paylaşılan kitaplara eklenen kişisel seans/alıntılar dahil)
      const userBooks = await tx.select({ id: books.id }).from(books).where(eq(books.user_id, userId));
      for (const b of userBooks) {
        await tx.delete(readingSessions).where(eq(readingSessions.book_id, b.id));
        await tx.delete(bookQuotes).where(eq(bookQuotes.book_id, b.id));
        await tx.delete(bookCovers).where(eq(bookCovers.book_id, b.id));
      }
      await tx.delete(bookCovers).where(eq(bookCovers.user_id, userId));
      await tx.delete(readingSessions).where(eq(readingSessions.user_id, userId));
      await tx.delete(bookQuotes).where(eq(bookQuotes.user_id, userId));
      await tx.delete(books).where(eq(books.user_id, userId));
      await tx.delete(userReadingProfile).where(eq(userReadingProfile.user_id, userId));

      // Beslenme öğünleri ve alt kalemleri
      const userMeals = await tx.select({ id: nutritionMeals.id }).from(nutritionMeals).where(eq(nutritionMeals.user_id, userId));
      for (const m of userMeals) {
        await tx.delete(nutritionMealItems).where(eq(nutritionMealItems.meal_id, m.id));
      }
      await tx.delete(nutritionMeals).where(eq(nutritionMeals.user_id, userId));

      // Sağlık, Spor & Wellness kayıtları
      await tx.delete(workoutExerciseLogs).where(eq(workoutExerciseLogs.user_id, userId));
      await tx.delete(workoutSessions).where(eq(workoutSessions.user_id, userId));
      await tx.delete(fastingSessions).where(eq(fastingSessions.user_id, userId));
      await tx.delete(packagedFoodScans).where(eq(packagedFoodScans.user_id, userId));
      await tx.delete(foodNutrientProfiles).where(eq(foodNutrientProfiles.user_id, userId));
      await tx.delete(dietMealOptions).where(
        scope === 'family' && isMasterAdmin
          ? or(eq(dietMealOptions.user_id, userId), eq(dietMealOptions.family_id, familyId))
          : eq(dietMealOptions.user_id, userId)
      );
      await tx.delete(waterIntakeLogs).where(eq(waterIntakeLogs.user_id, userId));
      await tx.delete(smartScaleLogs).where(eq(smartScaleLogs.user_id, userId));
      await tx.delete(biometrics).where(eq(biometrics.user_id, userId));
      await tx.delete(sleepLogs).where(eq(sleepLogs.user_id, userId));
      await tx.delete(moodLogs).where(eq(moodLogs.user_id, userId));
      
      // Rutinler silinmeden önce FK bağımlı intake loglarını temizle
      await tx.delete(supplementIntakeLogs).where(eq(supplementIntakeLogs.user_id, userId));
      await tx.delete(supplementRoutines).where(eq(supplementRoutines.user_id, userId));
      
      await tx.delete(personalDebtsReceivables).where(eq(personalDebtsReceivables.user_id, userId));
      await tx.delete(userHealthProfile).where(eq(userHealthProfile.user_id, userId));
      await tx.delete(habitLogs).where(eq(habitLogs.user_id, userId));
      await tx.delete(habits).where(eq(habits.user_id, userId));
      await tx.delete(notes).where(eq(notes.user_id, userId));
      await tx.delete(noteFolders).where(eq(noteFolders.user_id, userId));
      await tx.delete(workoutRoutines).where(eq(workoutRoutines.user_id, userId));
      await tx.delete(bookBookmarks).where(eq(bookBookmarks.user_id, userId));
      await tx.delete(timeBlocks).where(eq(timeBlocks.user_id, userId));
      await tx.delete(okrCheckIns).where(eq(okrCheckIns.user_id, userId));
      await tx.delete(okrKeyResults).where(eq(okrKeyResults.user_id, userId));
      await tx.delete(okrObjectives).where(eq(okrObjectives.user_id, userId));
      await tx.delete(appSettings).where(
        or(
          eq(appSettings.key, getDashboardLayoutSettingKey(userId)),
          like(appSettings.key, `strava_%_${userId}`)
        )
      );

      // Kişisel profilleri sıfır değerlerle yeniden başlat
      try {
        await tx.insert(userHealthProfile).values({
          id: `hp-${userId}`,
          user_id: userId,
          family_id: familyId,
          daily_water_target_ml: 2500,
          consumed_water_ml: 0,
          active_fasting_protocol: '16:8',
          created_at: now,
          updated_at: now
        });
      } catch {}

      try {
        await tx.insert(userReadingProfile).values({
          id: `rp-${userId}`,
          user_id: userId,
          family_id: familyId,
          yearly_target_books: 24,
          calibrated_avg_wpm: 220,
          avg_seconds_per_page: 84,
          created_at: now,
          updated_at: now
        });
      } catch {}

      // 2. ORTAK AİLE VERİLERİNİN SIFIRLANMASI (Sadece Aile Master Lideri ve scope === 'family' ise çalışır)
      if (scope === 'family' && isMasterAdmin) {
        // Bu ailenin araçları ve bakım kayıtları
        const familyVehicles = await tx.select({ id: vehicles.id }).from(vehicles).where(eq(vehicles.family_id, familyId));
        for (const v of familyVehicles) {
          await tx.delete(vehicleFuelLogs).where(eq(vehicleFuelLogs.vehicle_id, v.id));
          await tx.delete(vehicleMaintenanceRecords).where(eq(vehicleMaintenanceRecords.vehicle_id, v.id));
          await tx.delete(vehicleLegalReminders).where(eq(vehicleLegalReminders.vehicle_id, v.id));
        }
        await tx.delete(vehicles).where(eq(vehicles.family_id, familyId));

        // Ev operasyonları & Demirbaşlar
        await tx.delete(homeMaintenanceRecords).where(eq(homeMaintenanceRecords.family_id, familyId));
        await tx.delete(homeAppliances).where(eq(homeAppliances.family_id, familyId));

        // Ortak Kasa & Tarihler
        await tx.delete(digitalVaultItems).where(eq(digitalVaultItems.family_id, familyId));
        await tx.delete(importantDates).where(eq(importantDates.family_id, familyId));
        await tx.delete(petRecords).where(eq(petRecords.family_id, familyId));

        // Market listesi, Kumbaralar, Kütüphane, Notlar, OKR & Görevler
        const familyBooks = await tx.select({ id: books.id }).from(books).where(eq(books.family_id, familyId));
        const familyBookIds = familyBooks.map(b => b.id);
        if (familyBookIds.length > 0) {
          await tx.delete(bookBookmarks).where(inArray(bookBookmarks.book_id, familyBookIds));
        }
        await tx.delete(readingSessions).where(eq(readingSessions.family_id, familyId));
        await tx.delete(bookQuotes).where(eq(bookQuotes.family_id, familyId));
        await tx.delete(bookCovers).where(eq(bookCovers.family_id, familyId));
        await tx.delete(books).where(eq(books.family_id, familyId));
        await tx.delete(shoppingListItems).where(eq(shoppingListItems.family_id, familyId));
        await tx.delete(sinkingFunds).where(eq(sinkingFunds.family_id, familyId));
        await tx.delete(personalDebtsReceivables).where(eq(personalDebtsReceivables.family_id, familyId));
        await tx.delete(tasks).where(or(eq(tasks.user_id, userId), eq(tasks.family_id, familyId)));
        await tx.delete(timeBlocks).where(or(eq(timeBlocks.user_id, userId), eq(timeBlocks.family_id, familyId)));
        const familyObjectives = await tx.select({ id: okrObjectives.id }).from(okrObjectives).where(
          or(eq(okrObjectives.user_id, userId), eq(okrObjectives.family_id, familyId))
        );
        const familyObjectiveIds = familyObjectives.map(o => o.id);
        if (familyObjectiveIds.length > 0) {
          const familyKrs = await tx.select({ id: okrKeyResults.id }).from(okrKeyResults).where(
            inArray(okrKeyResults.objective_id, familyObjectiveIds)
          );
          const familyKrIds = familyKrs.map(k => k.id);
          if (familyKrIds.length > 0) {
            await tx.delete(okrCheckIns).where(inArray(okrCheckIns.key_result_id, familyKrIds));
          }
          await tx.delete(okrKeyResults).where(inArray(okrKeyResults.objective_id, familyObjectiveIds));
        }
        await tx.delete(okrObjectives).where(or(eq(okrObjectives.user_id, userId), eq(okrObjectives.family_id, familyId)));
        await tx.delete(notes).where(or(eq(notes.user_id, userId), eq(notes.family_id, familyId)));
        await tx.delete(noteFolders).where(or(eq(noteFolders.user_id, userId), eq(noteFolders.family_id, familyId)));
        await tx.delete(appSettings).where(eq(appSettings.key, `tuik_tufe_rate_${familyId}`));

        // Bütçe işlemleri, Periyodik Faturalar, Kategoriler ve Cüzdanlar (Önce transactions & bills, sonra kategoriler & cüzdanlar)
        await tx.delete(transactions).where(eq(transactions.family_id, familyId));
        await tx.delete(recurringBills).where(eq(recurringBills.family_id, familyId));
        await tx.delete(categories).where(eq(categories.family_id, familyId));
        await ensureFamilyCategories(familyId, tx);
        await tx.delete(walletsAccounts).where(eq(walletsAccounts.family_id, familyId));

        // Admin için varsayılan boş cüzdan aç
        try {
          await tx.insert(walletsAccounts).values({
            id: `w-${userId}-main`,
            name: 'Vadesiz Maaş Hesabı',
            type: 'bank',
            currency: 'TRY',
            balance: 0,
            color: '#3B82F6',
            is_active: 1,
            is_family_shared: 1,
            user_id: userId,
            family_id: familyId,
            created_at: now,
            updated_at: now
          });
        } catch {}
      } else {
        // Normal kullanıcı sadece kendi kişisel işlemlerini, faturalarını ve cüzdanlarını temizler
        await tx.delete(transactions).where(eq(transactions.user_id, userId));
        await tx.delete(recurringBills).where(eq(recurringBills.user_id, userId));
        await tx.delete(walletsAccounts).where(and(eq(walletsAccounts.user_id, userId), eq(walletsAccounts.is_family_shared, 0)));
        await tx.delete(digitalVaultItems).where(and(eq(digitalVaultItems.user_id, userId), eq(digitalVaultItems.is_family_shared, 0)));
        await tx.delete(tasks).where(and(eq(tasks.user_id, userId), eq(tasks.is_family_shared, 0)));
      }
    });

    clearAuthSessionCache();

    if (scope === 'family' && isMasterAdmin) {
      return NextResponse.json({
        success: true,
        message: '🎉 Ailenize ait tüm veriler güvenli bir transaction ile sıfırlandı. Diğer aileler kesinlikle etkilenmedi!'
      }, { headers: NO_STORE_HEADERS });
    }

    return NextResponse.json({
      success: true,
      message: '🎉 Kişisel verileriniz (Sağlık, Kütüphane, Bireysel Kayıtlar) başarıyla sıfırlandı. Aile ortak havuzu korundu!'
    }, { headers: NO_STORE_HEADERS });
  } catch (error: unknown) {
    console.error('Reset User Data Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
