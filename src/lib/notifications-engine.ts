import { db } from '@/db';
import {
  digitalVaultItems,
  importantDates,
  petRecords,
  vehicleLegalReminders,
  homeMaintenanceRecords,
  walletsAccounts,
  recurringBills,
  vehicles,
  transactions,
  categories,
  userReadingProfile,
  readingSessions,
  books
} from '@/db/schema';
import { eq, or, and, inArray, isNull } from 'drizzle-orm';
import { calculateCreditCardSchedule } from '@/lib/bill-schedule';
import { getTodayTurkeyDate, diffTurkeyCalendarDays, parseTurkeyCalendarDate } from '@/lib/date-utils';
import { calculateReadingCoachState, calculateReadingQueueRunway } from '@/lib/reading-coach';

export interface AppNotification {
  id: string;
  title: string;
  subtitle: string;
  module: string;
  icon: string;
  days_left: number;
  priority: 'critical' | 'warning' | 'info';
  due_date: string;
}

export interface NotificationsSummary {
  notifications: AppNotification[];
  total: number;
  critical: number;
  warning: number;
}

export interface ComputeNotificationsParams {
  userId: string;
  familyId?: string | null;
  now?: Date;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatTry(amount: number): string {
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    maximumFractionDigits: 0
  }).format(amount);
}

/**
 * Kullanıcının (ve ortak ailesinin) tüm modüllerdeki yaklaşan/gecikmiş bildirimlerini
 * Europe/Istanbul takvim gününe göre hesaplar.
 * Hem /api/notifications hem de Telegram günlük bildirim cron motoru bu servisi kullanır.
 */
export async function computeUserNotifications({
  userId,
  familyId,
  now = new Date()
}: ComputeNotificationsParams): Promise<NotificationsSummary> {
  const effectiveFamilyId = familyId || `fam-${userId}`;
  const todayStr = getTodayTurkeyDate(now);
  const [trYear, trMonth] = todayStr.split('-').map(Number);

  const notifications: AppNotification[] = [];

  // 1. Bağımsız temel kaynakları tek turda paralel sorgula (7 seri waterfall yerine 2 paralel tur)
  const [
    vaultItems,
    dates,
    userVehicles,
    homeMaint,
    accounts
  ] = await Promise.all([
    db.select({
      id: digitalVaultItems.id,
      title: digitalVaultItems.title,
      type: digitalVaultItems.type,
      expiry_date: digitalVaultItems.expiry_date,
      remind_days_before: digitalVaultItems.remind_days_before
    }).from(digitalVaultItems).where(
      effectiveFamilyId
        ? and(
            eq(digitalVaultItems.family_id, effectiveFamilyId),
            or(eq(digitalVaultItems.user_id, userId), eq(digitalVaultItems.is_family_shared, 1))
          )
        : eq(digitalVaultItems.user_id, userId)
    ),
    db.select().from(importantDates).where(
      effectiveFamilyId
        ? or(eq(importantDates.family_id, effectiveFamilyId), eq(importantDates.user_id, userId))
        : eq(importantDates.user_id, userId)
    ),
    db.select({ id: vehicles.id }).from(vehicles).where(
      and(
        eq(vehicles.is_active, 1),
        effectiveFamilyId
          ? or(
              eq(vehicles.user_id, userId),
              and(eq(vehicles.family_id, effectiveFamilyId), eq(vehicles.is_family_shared, 1))
            )
          : eq(vehicles.user_id, userId)
      )
    ),
    db.select().from(homeMaintenanceRecords).where(
      effectiveFamilyId
        ? or(eq(homeMaintenanceRecords.family_id, effectiveFamilyId), eq(homeMaintenanceRecords.user_id, userId))
        : eq(homeMaintenanceRecords.user_id, userId)
    ),
    userId
      ? db.select().from(walletsAccounts).where(
          and(
            eq(walletsAccounts.is_active, 1),
            effectiveFamilyId
              ? or(
                  eq(walletsAccounts.user_id, userId),
                  and(
                    eq(walletsAccounts.family_id, effectiveFamilyId),
                    or(eq(walletsAccounts.is_family_shared, 1), isNull(walletsAccounts.user_id))
                  )
                )
              : eq(walletsAccounts.user_id, userId)
          )
        )
      : Promise.resolve([])
  ]);

  // 2. Bağımlı + kalan tüm sorguları ikinci turda tek Promise.all ile paralel çek
  const vehicleIds = userVehicles.map(v => v.id);
  const creditCardAccounts = accounts.filter(a => a.type === 'credit_card' && (a.balance || 0) > 0 && a.due_day);
  const creditCardIds = creditCardAccounts.map(a => a.id);

  const [
    legalReminders,
    cardTransactions,
    notifCategories,
    bills,
    readingProfiles,
    userSessions,
    userBooks,
    pets
  ] = await Promise.all([
    vehicleIds.length > 0
      ? db.select().from(vehicleLegalReminders).where(
          and(
            eq(vehicleLegalReminders.is_completed, 0),
            inArray(vehicleLegalReminders.vehicle_id, vehicleIds)
          )
        )
      : Promise.resolve([]),
    creditCardIds.length > 0
      ? db.select({
          wallet_id: transactions.wallet_id,
          amount: transactions.amount,
          transaction_date: transactions.transaction_date,
          is_installment: transactions.is_installment,
          merchant: transactions.merchant,
          notes: transactions.notes,
          category_id: transactions.category_id
        })
          .from(transactions)
          .where(inArray(transactions.wallet_id, creditCardIds))
      : Promise.resolve([]),
    creditCardIds.length > 0 && effectiveFamilyId
      ? db.select({ id: categories.id, type: categories.type })
          .from(categories)
          .where(eq(categories.family_id, effectiveFamilyId))
      : Promise.resolve([]),
    userId
      ? db.select().from(recurringBills).where(
          and(
            eq(recurringBills.status, 'active'),
            effectiveFamilyId
              ? or(eq(recurringBills.user_id, userId), eq(recurringBills.family_id, effectiveFamilyId))
              : eq(recurringBills.user_id, userId)
          )
        )
      : Promise.resolve([]),
    (async () => { try { return await db.select().from(userReadingProfile).where(eq(userReadingProfile.user_id, userId)).limit(1); } catch { return []; } })(),
    (async () => { try { return await db.select().from(readingSessions).where(eq(readingSessions.user_id, userId)); } catch { return []; } })(),
    (async () => { try { return await db.select().from(books).where(eq(books.user_id, userId)); } catch { return []; } })(),
    (async () => {
      try {
        return await db.select().from(petRecords).where(
          effectiveFamilyId
            ? or(eq(petRecords.family_id, effectiveFamilyId), eq(petRecords.user_id, userId))
            : eq(petRecords.user_id, userId)
        );
      } catch {
        return [];
      }
    })()
  ]);

  // 1. Dijital Kasa — Evrak bitiş uyarıları (yalnızca kullanıcının ailesine ait)
  for (const item of vaultItems) {
    if (!item.expiry_date) continue;
    const daysLeft = diffTurkeyCalendarDays(item.expiry_date, todayStr);
    if (daysLeft === null) continue;
    const threshold = item.remind_days_before || 30;
    if (daysLeft <= threshold) {
      const typeLabels: Record<string, string> = {
        passport: '🛂 Pasaport',
        warranty: '🛡️ Garanti',
        contract: '📄 Taahhüt',
        insurance: '🏥 Sigorta',
        id_card: '🪪 Kimlik',
        license: '📋 Ehliyet',
        title_deed: '🏠 Tapu'
      };
      notifications.push({
        id: `vault-${item.id}`,
        title: item.title,
        subtitle: daysLeft <= 0 ? 'Süresi doldu!' : `${daysLeft} gün içinde bitiyor`,
        module: 'Dijital Kasa',
        icon: typeLabels[item.type] || '📄',
        days_left: daysLeft,
        priority: daysLeft <= 0 ? 'critical' : daysLeft <= 14 ? 'warning' : 'info',
        due_date: item.expiry_date
      });
    }
  }

  // 2. Önemli Günler — Yaklaşan doğum günleri / yıldönümleri
  for (const d of dates) {
    if (!d.event_date) continue;
    const parts = d.event_date.trim().split(/[-/.]/);
    let mm: number;
    let dd: number;
    if (parts.length >= 3) {
      if (parts[0].length === 4) {
        // YYYY-MM-DD formatı
        mm = parseInt(parts[1], 10);
        dd = parseInt(parts[2], 10);
      } else if (parts[2].length === 4) {
        // DD.MM.YYYY formatı (Türkiye standardı)
        dd = parseInt(parts[0], 10);
        mm = parseInt(parts[1], 10);
      } else {
        mm = parseInt(parts[1], 10);
        dd = parseInt(parts[2], 10);
      }
    } else {
      // MM-DD formatı
      mm = parseInt(parts[0] || '1', 10);
      dd = parseInt(parts[1] || '1', 10);
    }

    if (isNaN(mm) || isNaN(dd) || mm < 1 || mm > 12 || dd < 1 || dd > 31) continue;

    let targetYear = trYear;
    let candidateDateStr = `${targetYear}-${pad2(mm)}-${pad2(dd)}`;
    let daysLeft = diffTurkeyCalendarDays(candidateDateStr, todayStr);
    if (daysLeft !== null && daysLeft < 0) {
      targetYear = trYear + 1;
      candidateDateStr = `${targetYear}-${pad2(mm)}-${pad2(dd)}`;
      daysLeft = diffTurkeyCalendarDays(candidateDateStr, todayStr);
    }
    if (daysLeft === null) continue;

    const threshold = d.remind_days_before || 7;
    if (daysLeft <= threshold) {
      const typeEmoji: Record<string, string> = {
        birthday: '🎂',
        anniversary: '💍',
        nameday: '🌹',
        custom: '📅'
      };
      notifications.push({
        id: `date-${d.id}`,
        title: d.title,
        subtitle: daysLeft === 0 ? 'Bugün!' : `${daysLeft} gün kaldı`,
        module: 'Önemli Günler',
        icon: typeEmoji[d.event_type] || '📅',
        days_left: daysLeft,
        priority: daysLeft <= 1 ? 'critical' : daysLeft <= 3 ? 'warning' : 'info',
        due_date: candidateDateStr
      });
    }
  }

  // 2b. Evcil Hayvan Veteriner / Aşı Randevuları (14 gün içinde yaklaşan veya geçmiş)
  for (const pet of pets) {
    if (!pet.vet_next_date) continue;
    const daysLeft = diffTurkeyCalendarDays(pet.vet_next_date, todayStr);
    if (daysLeft !== null && daysLeft <= 14) {
      notifications.push({
        id: `pet-${pet.id}`,
        title: `${pet.name} — Veteriner / Aşı`,
        subtitle: daysLeft <= 0 ? 'Randevu günü geldi!' : `${daysLeft} gün kaldı`,
        module: 'Evcil Hayvan',
        icon: '🐾',
        days_left: daysLeft,
        priority: daysLeft <= 1 ? 'critical' : daysLeft <= 5 ? 'warning' : 'info',
        due_date: pet.vet_next_date
      });
    }
  }

  // 3. Araç yasal hatırlatıcılar (yalnızca kullanıcının/paylaşımlı ailenin aktif araçları)
  for (const leg of legalReminders) {
    const daysLeft = diffTurkeyCalendarDays(leg.due_date, todayStr);
    if (daysLeft !== null && daysLeft <= 30) {
      const typeLabel =
        leg.type === 'muayene'
          ? '🔧 TÜVTÜRK Muayene'
          : leg.type === 'kasko'
            ? '🚗 Kasko'
            : leg.type === 'mtv_1'
              ? '🏛️ MTV 1. Taksit'
              : leg.type === 'mtv_2'
                ? '🏛️ MTV 2. Taksit'
                : '📋 Trafik Sigortası';
      notifications.push({
        id: `vehicle-${leg.id}`,
        title: typeLabel,
        subtitle: daysLeft <= 0 ? 'Vadesi doldu!' : `${daysLeft} gün kaldı`,
        module: 'Araç',
        icon: '🚗',
        days_left: daysLeft,
        priority: daysLeft <= 7 ? 'critical' : daysLeft <= 14 ? 'warning' : 'info',
        due_date: leg.due_date
      });
    }
  }

  // 4. Ev Bakım Uyarıları (kullanıcı/aile filtresi — dinamik takvim farkı ile)
  for (const h of homeMaint) {
    const daysLeft = diffTurkeyCalendarDays(h.next_due_date, todayStr);
    if (daysLeft !== null && daysLeft <= 30) {
      notifications.push({
        id: `home-${h.id}`,
        title: h.title,
        subtitle: daysLeft <= 0 ? 'Vadesi geçti!' : `${daysLeft} gün kaldı`,
        module: 'Ev Bakımı',
        icon: '🏠',
        days_left: daysLeft,
        priority: daysLeft <= 7 ? 'critical' : 'warning',
        due_date: h.next_due_date
      });
    }
  }

  // 5. Kredi kartı ekstre ve gecikme uyarıları
  const categoryTypeMap = new Map(notifCategories.map(c => [c.id, c.type]));

  for (const acc of creditCardAccounts) {
    const txsForCard = cardTransactions
      .filter(t => t.wallet_id === acc.id)
      .map(t => ({
        amount: t.amount,
        transaction_date: t.transaction_date,
        is_installment: t.is_installment,
        merchant: t.merchant,
        notes: t.notes,
        categoryType: t.category_id ? categoryTypeMap.get(t.category_id) || null : null
      }));

    const sched = calculateCreditCardSchedule(acc, txsForCard, parseTurkeyCalendarDate(todayStr));

    if (sched.is_overdue) {
      notifications.push({
        id: `card-overdue-${acc.id}`,
        title: `🚨 ${acc.name} Ekstre Gecikmede!`,
        subtitle: `${formatTry(sched.overdue_amount)} — ${sched.days_overdue} gündür gecikmede!`,
        module: 'Finans',
        icon: '💳',
        days_left: -sched.days_overdue,
        priority: 'critical',
        due_date: sched.last_due_date
      });
    } else if (sched.closed_statement_debt > 0 && sched.days_until_due <= 7) {
      notifications.push({
        id: `card-${acc.id}`,
        title: `${acc.name} Ekstre Ödemesi`,
        subtitle: `${formatTry(sched.closed_statement_debt)} — ${sched.days_until_due <= 0 ? 'Bugün!' : `${sched.days_until_due} gün kaldı`}`,
        module: 'Finans',
        icon: '💳',
        days_left: sched.days_until_due,
        priority: sched.days_until_due <= 2 ? 'critical' : 'warning',
        due_date: sched.next_due_date
      });
    }
  }

  // 6. Periyodik Faturalar & Abonelikler (Ödenmemiş ve vadesi yaklaşanlar / geçenler)
  const currentMonthStr = `${trYear}-${pad2(trMonth)}`;
  const maxDaysInCurMonth = new Date(Date.UTC(trYear, trMonth, 0)).getUTCDate();

  for (const bill of bills) {
    if (bill.last_paid_month === currentMonthStr) continue;
    if (bill.period === 'yearly' && bill.due_month && bill.due_month !== trMonth) continue;

    const dueDayClamped = Math.min(bill.due_day || 1, maxDaysInCurMonth);
    const billDueStr = `${trYear}-${pad2(trMonth)}-${pad2(dueDayClamped)}`;
    const daysLeft = diffTurkeyCalendarDays(billDueStr, todayStr);
    if (daysLeft === null) continue;

    if (daysLeft <= 7 && daysLeft >= -60) {
      const typeEmoji: Record<string, string> = {
        utility: '⚡',
        subscription: '📺',
        tax: '🏛️',
        other: '🧾'
      };
      const icon = typeEmoji[bill.type] || '🧾';
      const formattedAmount = formatTry(bill.amount || 0);

      let subtitle = '';
      if (daysLeft < 0) {
        subtitle = `${formattedAmount} — ${Math.abs(daysLeft)} gün gecikti!`;
      } else if (daysLeft === 0) {
        subtitle = `${formattedAmount} — Bugün son ödeme günü!`;
      } else {
        subtitle = `${formattedAmount} — ${daysLeft} gün kaldı`;
      }

      notifications.push({
        id: `bill-${bill.id}`,
        title: bill.name,
        subtitle,
        module: 'Faturalar',
        icon,
        days_left: daysLeft,
        priority: daysLeft <= 2 ? 'critical' : 'warning',
        due_date: billDueStr
      });
    }
  }

  // 7. Kütüphane — Adaptif Okuma Koçu (±%20 Hedef Sapması)
  try {
    const readingProfile = readingProfiles[0];
    if (readingProfile && Array.isArray(userSessions) && Array.isArray(userBooks)) {
      const coach = calculateReadingCoachState({
        profile: readingProfile,
        sessions: userSessions,
        books: userBooks,
        todayTr: todayStr
      });
      if (!coach.isDismissed && coach.status === 'above') {
        notifications.push({
          id: `reading-coach-above-${coach.todayDate}`,
          title: `Okuma Hedefinin %${coach.deviationPercent} Üzerindesin!`,
          subtitle: `Son ${coach.evaluationWindowDays} günde ort. ${coach.windowAvgPages} sf/gün okudun (Hedef: ${coach.dailyTargetPages} sf). Hedefini yükseltebilirsin.`,
          module: 'Kütüphane',
          icon: '🚀',
          days_left: 0,
          priority: 'info',
          due_date: coach.todayDate
        });
      } else if (!coach.isDismissed && coach.status === 'below') {
        notifications.push({
          id: `reading-coach-below-${coach.todayDate}`,
          title: `Okuma Hedefinin %${Math.abs(coach.deviationPercent)} Altındasın`,
          subtitle: `Son ${coach.evaluationWindowDays} günde ort. ${coach.windowAvgPages} sf/gün okudun (Hedef: ${coach.dailyTargetPages} sf).`,
          module: 'Kütüphane',
          icon: '📖',
          days_left: 0,
          priority: 'warning',
          due_date: coach.todayDate
        });
      }

      const queueRunway = calculateReadingQueueRunway({
        books: userBooks,
        coach,
        sessions: userSessions,
        calibratedAvgWpm: readingProfile.calibrated_avg_wpm
      });
      if (queueRunway.status === 'buy_window_open' && queueRunway.toBuyCount > 0) {
        notifications.push({
          id: `reading-buy-window-${coach.todayDate}`,
          title: 'Yeni Kitap Alım Penceresi Açıldı',
          subtitle: queueRunway.estimatedDays > 0
            ? `Mevcut kitaplığın ~${queueRunway.estimatedDays} güne bitiyor. Alınacaklar listendeki ${queueRunway.toBuyCount} kitaba göz atabilirsin.`
            : `Okunacak kitap stoğun tükendi. Alınacaklar listendeki ${queueRunway.toBuyCount} kitaba göz atabilirsin.`,
          module: 'Kütüphane',
          icon: '🛒',
          days_left: queueRunway.estimatedDays,
          priority: 'info',
          due_date: coach.todayDate
        });
      }
    }
  } catch {
    // Mevcut mock veya eksik tablo durumlarında diğer bildirimleri etkileme
  }

  // Tarihe göre sırala
  notifications.sort((a, b) => a.days_left - b.days_left);

  const criticalCount = notifications.filter(n => n.priority === 'critical').length;
  const warningCount = notifications.filter(n => n.priority === 'warning').length;

  return {
    notifications,
    total: notifications.length,
    critical: criticalCount,
    warning: warningCount
  };
}
