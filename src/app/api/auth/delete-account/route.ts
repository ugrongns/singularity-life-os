import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { getAuthUser, verifyPassword, clearAuthSessionCache } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import {
  users,
  authSessions,
  families,
  familyMembers,
  familyInvites,
  walletsAccounts,
  transactions,
  categories,
  sinkingFunds,
  personalDebtsReceivables,
  books,
  readingSessions,
  bookQuotes,
  userReadingProfile,
  vehicles,
  vehicleMaintenanceRecords,
  vehicleFuelLogs,
  vehicleLegalReminders,
  userHealthProfile,
  nutritionMeals,
  nutritionMealItems,
  fastingSessions,
  waterIntakeLogs,
  supplementRoutines,
  supplementIntakeLogs,
  sleepLogs,
  moodLogs,
  biometrics,
  smartScaleLogs,
  workoutSessions,
  workoutExerciseLogs,
  dietMealOptions,
  packagedFoodScans,
  foodNutrientProfiles,
  digitalVaultItems,
  importantDates,
  petRecords,
  homeMaintenanceRecords,
  homeAppliances,
  shoppingListItems,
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
import { eq, or, and, ne, like, inArray } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { getDashboardLayoutSettingKey } from '@/lib/dashboard-widgets';

const DELETE_ACCOUNT_MAX = 5;
const DELETE_ACCOUNT_WINDOW_MS = 15 * 60 * 1000;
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
      `delete-account:${user.id}:${ip}`,
      DELETE_ACCOUNT_MAX,
      DELETE_ACCOUNT_WINDOW_MS
    );
    if (!allowed) {
      const retryAfterSec = Math.ceil(retryAfterMs / 1000);
      return NextResponse.json(
        {
          success: false,
          error: `Çok fazla başarısız hesap silme denemesi. Lütfen ${Math.ceil(retryAfterSec / 60)} dakika sonra tekrar deneyin.`,
          code: 'RATE_LIMITED'
        },
        { status: 429, headers: { ...NO_STORE_HEADERS, 'Retry-After': String(retryAfterSec) } }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { password } = body;

    if (!password) {
      return NextResponse.json({ success: false, error: 'Hesabınızı silmek için mevcut master parolanızı girmelisiniz.' }, { status: 400, headers: NO_STORE_HEADERS });
    }

    // Parola doğrulaması (asenkron, event-loop dostu)
    const isPasswordValid = await verifyPassword(password, user.password_hash, user.password_salt);
    if (!isPasswordValid) {
      return NextResponse.json({ success: false, error: 'Girdiğiniz master parola hatalı. Hesap silinemedi.' }, { status: 403, headers: NO_STORE_HEADERS });
    }

    const userId = user.id;
    const familyId = user.family_id || `fam-${userId}`;
    const isMasterAdmin = user.is_master_account === 1 || (user.is_master_account === undefined && user.role === 'admin');

    // Tüm silme işlemlerini atomik transaction içerisinde gerçekleştir
    try {
      await db.transaction(async (tx) => {
        // Çok üyeli aile koruması: Ailede başka aktif kullanıcı varsa master hesabın haneyi cascade-silmesini engelle
        if (isMasterAdmin) {
          const otherFamilyUsers = await tx
            .select({ id: users.id })
            .from(users)
            .where(and(eq(users.family_id, familyId), ne(users.id, userId)))
            .limit(1);
          if (otherFamilyUsers.some((u) => u && u.id && u.id !== userId)) {
            throw new Error(
              'CONFLICT: Ailenizde başka aktif kullanıcı hesapları bulunduğu için ana hesap doğrudan silinemez. Önce diğer üyelerin hesaplarını kaldırması gerekir.'
            );
          }
        }

        // 1. Kütüphane & İkinci Beyin (Paylaşılan aile kitaplarındaki kişisel seans/alıntılar dahil)
        const userBooks = await tx.select({ id: books.id }).from(books).where(
          isMasterAdmin ? or(eq(books.user_id, userId), eq(books.family_id, familyId)) : eq(books.user_id, userId)
        );
        for (const b of userBooks) {
          await tx.delete(readingSessions).where(eq(readingSessions.book_id, b.id));
          await tx.delete(bookQuotes).where(eq(bookQuotes.book_id, b.id));
          await tx.delete(bookBookmarks).where(eq(bookBookmarks.book_id, b.id));
          await tx.delete(bookCovers).where(eq(bookCovers.book_id, b.id));
        }
        await tx.delete(bookCovers).where(isMasterAdmin ? or(eq(bookCovers.user_id, userId), eq(bookCovers.family_id, familyId)) : eq(bookCovers.user_id, userId));
        await tx.delete(bookBookmarks).where(eq(bookBookmarks.user_id, userId));
        await tx.delete(readingSessions).where(isMasterAdmin ? or(eq(readingSessions.user_id, userId), eq(readingSessions.family_id, familyId)) : eq(readingSessions.user_id, userId));
        await tx.delete(bookQuotes).where(isMasterAdmin ? or(eq(bookQuotes.user_id, userId), eq(bookQuotes.family_id, familyId)) : eq(bookQuotes.user_id, userId));
        await tx.delete(books).where(isMasterAdmin ? or(eq(books.user_id, userId), eq(books.family_id, familyId)) : eq(books.user_id, userId));
        await tx.delete(userReadingProfile).where(eq(userReadingProfile.user_id, userId));
        await tx.delete(notes).where(isMasterAdmin ? or(eq(notes.user_id, userId), eq(notes.family_id, familyId)) : eq(notes.user_id, userId));
        await tx.delete(noteFolders).where(isMasterAdmin ? or(eq(noteFolders.user_id, userId), eq(noteFolders.family_id, familyId)) : eq(noteFolders.user_id, userId));
        await tx.delete(habitLogs).where(eq(habitLogs.user_id, userId));
        await tx.delete(habits).where(isMasterAdmin ? or(eq(habits.user_id, userId), eq(habits.family_id, familyId)) : eq(habits.user_id, userId));
        await tx.delete(workoutRoutines).where(eq(workoutRoutines.user_id, userId));
        await tx.delete(timeBlocks).where(isMasterAdmin ? or(eq(timeBlocks.user_id, userId), eq(timeBlocks.family_id, familyId)) : eq(timeBlocks.user_id, userId));
        const targetObjectives = await tx.select({ id: okrObjectives.id }).from(okrObjectives).where(
          isMasterAdmin ? or(eq(okrObjectives.user_id, userId), eq(okrObjectives.family_id, familyId)) : eq(okrObjectives.user_id, userId)
        );
        const targetObjIds = targetObjectives.map(o => o.id);
        await tx.delete(okrCheckIns).where(eq(okrCheckIns.user_id, userId));
        if (targetObjIds.length > 0) {
          await tx.delete(okrKeyResults).where(inArray(okrKeyResults.objective_id, targetObjIds));
        }
        await tx.delete(okrKeyResults).where(eq(okrKeyResults.user_id, userId));
        await tx.delete(okrObjectives).where(isMasterAdmin ? or(eq(okrObjectives.user_id, userId), eq(okrObjectives.family_id, familyId)) : eq(okrObjectives.user_id, userId));

        // 2. Beslenme, Sağlık & Spor
        const userMeals = await tx.select({ id: nutritionMeals.id }).from(nutritionMeals).where(eq(nutritionMeals.user_id, userId));
        for (const m of userMeals) {
          await tx.delete(nutritionMealItems).where(eq(nutritionMealItems.meal_id, m.id));
        }
        await tx.delete(nutritionMeals).where(eq(nutritionMeals.user_id, userId));
        await tx.delete(workoutExerciseLogs).where(eq(workoutExerciseLogs.user_id, userId));
        await tx.delete(workoutSessions).where(eq(workoutSessions.user_id, userId));
        await tx.delete(fastingSessions).where(eq(fastingSessions.user_id, userId));
        await tx.delete(packagedFoodScans).where(eq(packagedFoodScans.user_id, userId));
        await tx.delete(foodNutrientProfiles).where(eq(foodNutrientProfiles.user_id, userId));
        await tx.delete(dietMealOptions).where(
          isMasterAdmin ? or(eq(dietMealOptions.user_id, userId), eq(dietMealOptions.family_id, familyId)) : eq(dietMealOptions.user_id, userId)
        );
        await tx.delete(waterIntakeLogs).where(eq(waterIntakeLogs.user_id, userId));
        await tx.delete(smartScaleLogs).where(eq(smartScaleLogs.user_id, userId));
        await tx.delete(biometrics).where(eq(biometrics.user_id, userId));
        await tx.delete(userHealthProfile).where(eq(userHealthProfile.user_id, userId));

        // 3. Uyku, Ruh Hali & Rutinler (FK sırasına göre: önce loglar, sonra rutinler)
        await tx.delete(sleepLogs).where(eq(sleepLogs.user_id, userId));
        await tx.delete(moodLogs).where(eq(moodLogs.user_id, userId));
        await tx.delete(supplementIntakeLogs).where(eq(supplementIntakeLogs.user_id, userId));
        await tx.delete(supplementRoutines).where(eq(supplementRoutines.user_id, userId));

        // 4. Finans, Cüzdanlar, Faturalar & Borçlar (Önce transactions, sonra wallets)
        await tx.delete(personalDebtsReceivables).where(
          isMasterAdmin ? or(eq(personalDebtsReceivables.user_id, userId), eq(personalDebtsReceivables.family_id, familyId)) : eq(personalDebtsReceivables.user_id, userId)
        );
        await tx.delete(transactions).where(
          isMasterAdmin ? or(eq(transactions.user_id, userId), eq(transactions.family_id, familyId)) : eq(transactions.user_id, userId)
        );
        await tx.delete(recurringBills).where(
          isMasterAdmin ? or(eq(recurringBills.user_id, userId), eq(recurringBills.family_id, familyId)) : eq(recurringBills.user_id, userId)
        );
        await tx.delete(walletsAccounts).where(
          isMasterAdmin ? or(eq(walletsAccounts.user_id, userId), eq(walletsAccounts.family_id, familyId)) : eq(walletsAccounts.user_id, userId)
        );

        // 5. Araç & Ev Operasyonları (Eğer aile admini ise ailesine ait kayıtları da temizle)
        const userVehicles = await tx.select({ id: vehicles.id }).from(vehicles).where(
          isMasterAdmin ? or(eq(vehicles.user_id, userId), eq(vehicles.family_id, familyId)) : eq(vehicles.user_id, userId)
        );
        for (const v of userVehicles) {
          await tx.delete(vehicleFuelLogs).where(eq(vehicleFuelLogs.vehicle_id, v.id));
          await tx.delete(vehicleMaintenanceRecords).where(eq(vehicleMaintenanceRecords.vehicle_id, v.id));
          await tx.delete(vehicleLegalReminders).where(eq(vehicleLegalReminders.vehicle_id, v.id));
        }
        await tx.delete(vehicles).where(isMasterAdmin ? or(eq(vehicles.user_id, userId), eq(vehicles.family_id, familyId)) : eq(vehicles.user_id, userId));

        if (isMasterAdmin) {
          await tx.delete(tasks).where(or(eq(tasks.user_id, userId), eq(tasks.family_id, familyId)));
          await tx.delete(sinkingFunds).where(eq(sinkingFunds.family_id, familyId));
          await tx.delete(homeMaintenanceRecords).where(eq(homeMaintenanceRecords.family_id, familyId));
          await tx.delete(homeAppliances).where(eq(homeAppliances.family_id, familyId));
          await tx.delete(shoppingListItems).where(eq(shoppingListItems.family_id, familyId));
          await tx.delete(digitalVaultItems).where(eq(digitalVaultItems.family_id, familyId));
          await tx.delete(importantDates).where(eq(importantDates.family_id, familyId));
          await tx.delete(petRecords).where(eq(petRecords.family_id, familyId));
          await tx.delete(familyInvites).where(eq(familyInvites.family_id, familyId));
          await tx.delete(familyMembers).where(eq(familyMembers.family_id, familyId));
        } else {
          const userMemberRows = await tx.select({ id: familyMembers.id }).from(familyMembers).where(eq(familyMembers.user_id, userId));
          const userMemberIds = userMemberRows.map(m => m.id);
          await tx.delete(tasks).where(eq(tasks.user_id, userId));
          if (userMemberIds.length > 0) {
            await tx.update(tasks).set({ assigned_member_id: null }).where(inArray(tasks.assigned_member_id, userMemberIds));
          }
          await tx.delete(digitalVaultItems).where(eq(digitalVaultItems.user_id, userId));
          await tx.delete(familyMembers).where(eq(familyMembers.user_id, userId));
        }

        // 6. Oturumlar ve Kullanıcı Hesabı
        await tx.delete(authSessions).where(eq(authSessions.user_id, userId));
        await tx.delete(users).where(eq(users.id, userId));

        // Master admin hesabını silerken haneyi, aile kategorilerini ve yalnızca bu kullanıcı/aileye ait ayarları (Strava tokenları dahil) temizle
        if (isMasterAdmin) {
          await tx.delete(categories).where(eq(categories.family_id, familyId));
          await tx.delete(families).where(eq(families.id, familyId));
          await tx.delete(appSettings).where(
            or(
              eq(appSettings.key, `tuik_tufe_rate_${familyId}`),
              eq(appSettings.key, getDashboardLayoutSettingKey(userId)),
              like(appSettings.key, `strava_%_${userId}`),
              like(appSettings.key, `telegram_%_${userId}`),
              like(appSettings.key, `telegram_%_${familyId}`)
            )
          );
        } else {
          await tx.delete(appSettings).where(
            or(
              eq(appSettings.key, getDashboardLayoutSettingKey(userId)),
              like(appSettings.key, `strava_%_${userId}`),
              like(appSettings.key, `telegram_%_${userId}`)
            )
          );
        }
      });
    } catch (txErr) {
      const msg = txErr instanceof Error ? txErr.message : '';
      if (msg.startsWith('CONFLICT:')) {
        return NextResponse.json(
          { success: false, error: msg.slice('CONFLICT:'.length).trim() },
          { status: 409, headers: NO_STORE_HEADERS }
        );
      }
      throw txErr;
    }

    // 7. Cookie ve oturum önbelleğini temizle
    const cookieStore = await cookies();
    cookieStore.delete('singularity_session');
    clearAuthSessionCache();

    return NextResponse.json({
      success: true,
      message: '✅ Hesabınız ve tüm verileriniz kalıcı ve güvenli olarak silindi. Singularity OS deneyiminiz için teşekkür ederiz.'
    }, { headers: NO_STORE_HEADERS });
  } catch (error: unknown) {
    console.error('Delete Account Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
