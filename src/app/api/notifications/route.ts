import { NextResponse } from 'next/server';
import { db, initDatabase } from '@/db';
import {
  digitalVaultItems, importantDates, petRecords,
  vehicleLegalReminders, homeMaintenanceRecords,
  walletsAccounts, recurringBills, vehicles, transactions, categories,
  userReadingProfile, readingSessions, books
} from '@/db/schema';
import { eq, or, and, inArray } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import { calculateCreditCardSchedule, localYYYYMMDD } from '@/lib/bill-schedule';
import { getTodayTurkeyDate, diffTurkeyCalendarDays } from '@/lib/date-utils';
import { calculateReadingCoachState, calculateReadingQueueRunway } from '@/lib/reading-coach';

interface Notification {
  id: string;
  title: string;
  subtitle: string;
  module: string;
  icon: string;
  days_left: number;
  priority: 'critical' | 'warning' | 'info';
  due_date: string;
}

export async function GET() {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }
    const userId = user.id;
    const familyId = user.family_id || `fam-${userId}`;

    const today = new Date();

    const notifications: Notification[] = [];

    // 1. Dijital Kasa — Evrak bitiş uyarıları (yalnızca kullanıcının ailesine ait)
    const vaultItems = await db.select().from(digitalVaultItems).where(
      familyId
        ? and(eq(digitalVaultItems.family_id, familyId), or(eq(digitalVaultItems.user_id, userId), eq(digitalVaultItems.is_family_shared, 1)))
        : eq(digitalVaultItems.user_id, userId)
    );
    for (const item of vaultItems) {
      if (!item.expiry_date) continue;
      const expDate = new Date(item.expiry_date);
      const daysLeft = Math.ceil((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      const threshold = item.remind_days_before || 30;
      if (daysLeft <= threshold) {
        const typeLabels: Record<string, string> = {
          passport: '🛂 Pasaport', warranty: '🛡️ Garanti',
          contract: '📄 Taahhüt', insurance: '🏥 Sigorta',
          id_card: '🪪 Kimlik', license: '📋 Ehliyet', title_deed: '🏠 Tapu'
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

    // 2. Önemli Günler — Yaklaşan doğum günleri vs.
    const dates = await db.select().from(importantDates).where(
      familyId
        ? or(eq(importantDates.family_id, familyId), eq(importantDates.user_id, userId))
        : eq(importantDates.user_id, userId)
    );
    for (const d of dates) {
      if (!d.event_date) continue;
      const parts = d.event_date.split(/[-/.]/);
      let mm: number, dd: number;
      if (parts.length >= 3) {
        // YYYY-MM-DD formatı
        mm = parseInt(parts[1], 10);
        dd = parseInt(parts[2], 10);
      } else {
        // MM-DD formatı
        mm = parseInt(parts[0] || '1', 10);
        dd = parseInt(parts[1] || '1', 10);
      }

      if (isNaN(mm) || isNaN(dd)) continue;

      const thisYear = new Date(today.getFullYear(), mm - 1, dd);
      let eventDate = thisYear;
      if (thisYear < today) {
        eventDate = new Date(today.getFullYear() + 1, mm - 1, dd);
      }
      const daysLeft = Math.ceil((eventDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      const threshold = d.remind_days_before || 7;
      if (daysLeft <= threshold) {
        const typeEmoji: Record<string, string> = { birthday: '🎂', anniversary: '💍', nameday: '🌹', custom: '📅' };
        notifications.push({
          id: `date-${d.id}`,
          title: d.title,
          subtitle: daysLeft === 0 ? 'Bugün!' : `${daysLeft} gün kaldı`,
          module: 'Önemli Günler',
          icon: typeEmoji[d.event_type] || '📅',
          days_left: daysLeft,
          priority: daysLeft <= 1 ? 'critical' : daysLeft <= 3 ? 'warning' : 'info',
          due_date: localYYYYMMDD(eventDate)
        });
      }
    }

    const todayStr = getTodayTurkeyDate();

    // 3. Araç yasal hatırlatıcılar (yalnızca kullanıcının/paylaşımlı ailenin aktif araçları)
    const userVehicles = await db.select({ id: vehicles.id }).from(vehicles).where(
      and(
        eq(vehicles.is_active, 1),
        familyId
          ? or(
              eq(vehicles.user_id, userId),
              and(eq(vehicles.family_id, familyId), eq(vehicles.is_family_shared, 1))
            )
          : eq(vehicles.user_id, userId)
      )
    );
    const vehicleIds = userVehicles.map(v => v.id);
    const legalReminders = vehicleIds.length > 0
      ? await db.select().from(vehicleLegalReminders).where(
          and(
            eq(vehicleLegalReminders.is_completed, 0),
            inArray(vehicleLegalReminders.vehicle_id, vehicleIds)
          )
        )
      : [];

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

    // 4. Ev Bakım Uyarıları (kullanıcı/aile filtresi — DB status yerine dinamik takvim farkı ile)
    const homeMaint = await db.select().from(homeMaintenanceRecords).where(
      familyId
        ? or(eq(homeMaintenanceRecords.family_id, familyId), eq(homeMaintenanceRecords.user_id, userId))
        : eq(homeMaintenanceRecords.user_id, userId)
    );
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

    // 5. Kredi kartı ekstre ve gecikme uyarıları (Doğru döngü & gecikme motoru)
    const accounts = userId
      ? await db.select().from(walletsAccounts).where(
          and(
            eq(walletsAccounts.is_active, 1),
            familyId
              ? or(eq(walletsAccounts.user_id, userId), eq(walletsAccounts.family_id, familyId))
              : eq(walletsAccounts.user_id, userId)
          )
        )
      : [];

    const creditCardAccounts = accounts.filter(a => a.type === 'credit_card' && (a.balance || 0) > 0 && a.due_day);
    const creditCardIds = creditCardAccounts.map(a => a.id);
    const [cardTransactions, notifCategories] = creditCardIds.length > 0
      ? await Promise.all([
          db.select({
            wallet_id: transactions.wallet_id,
            amount: transactions.amount,
            transaction_date: transactions.transaction_date,
            is_installment: transactions.is_installment,
            merchant: transactions.merchant,
            notes: transactions.notes,
            category_id: transactions.category_id
          })
          .from(transactions)
          .where(inArray(transactions.wallet_id, creditCardIds)),
          familyId
            ? db.select({ id: categories.id, type: categories.type })
                .from(categories)
                .where(eq(categories.family_id, familyId))
            : Promise.resolve([])
        ])
      : [[], []];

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

      const sched = calculateCreditCardSchedule(acc, txsForCard, today);

      if (sched.is_overdue) {
        notifications.push({
          id: `card-overdue-${acc.id}`,
          title: `🚨 ${acc.name} Ekstre Gecikmede!`,
          subtitle: `${new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(sched.overdue_amount)} — ${sched.days_overdue} gündür gecikmede!`,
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
          subtitle: `${new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(sched.closed_statement_debt)} — ${sched.days_until_due <= 0 ? 'Bugün!' : `${sched.days_until_due} gün kaldı`}`,
          module: 'Finans',
          icon: '💳',
          days_left: sched.days_until_due,
          priority: sched.days_until_due <= 2 ? 'critical' : 'warning',
          due_date: sched.next_due_date
        });
      }
    }

    // 6. Periyodik Faturalar & Abonelikler (Ödenmemiş ve vadesi yaklaşanlar / geçenler)
    const bills = userId
      ? await db.select().from(recurringBills).where(
          and(
            eq(recurringBills.status, 'active'),
            familyId
              ? or(eq(recurringBills.user_id, userId), eq(recurringBills.family_id, familyId))
              : eq(recurringBills.user_id, userId)
          )
        )
      : [];

    const curYear = today.getFullYear();
    const curMonth = today.getMonth();
    const currentMonthStr = `${curYear}-${String(curMonth + 1).padStart(2, '0')}`;

    for (const bill of bills) {
      // Bu ay için zaten ödendi olarak işaretlenmişse bildirim verme
      if (bill.last_paid_month === currentMonthStr) continue;

      // Yıllık periyot ise ve bu ay vade ayı değilse atla
      if (bill.period === 'yearly' && bill.due_month && bill.due_month !== (curMonth + 1)) {
        continue;
      }

      // Vade gününü ayın gün sayısına sınırla (clamping)
      const maxDaysInCurMonth = new Date(curYear, curMonth + 1, 0).getDate();
      const dueDayClamped = Math.min(bill.due_day || 1, maxDaysInCurMonth);
      const billDue = new Date(curYear, curMonth, dueDayClamped);

      // Kalan gün sayısı
      const daysLeft = Math.ceil((billDue.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

      // 7 gün öncesinden başlayarak veya vadesi geçmişse (son 60 gün içinde) bildir
      if (daysLeft <= 7 && daysLeft >= -60) {
        const typeEmoji: Record<string, string> = {
          utility: '⚡',
          subscription: '📺',
          tax: '🏛️',
          other: '🧾'
        };
        const icon = typeEmoji[bill.type] || '🧾';
        const formattedAmount = new Intl.NumberFormat('tr-TR', {
          style: 'currency',
          currency: 'TRY',
          maximumFractionDigits: 0
        }).format(bill.amount || 0);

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
          due_date: localYYYYMMDD(billDue)
        });
      }
    }

    // 7. Kütüphane — Adaptif Okuma Koçu (±%20 Hedef Sapması)
    try {
      const [readingProfiles, userSessions, userBooks] = await Promise.all([
        db.select().from(userReadingProfile).where(eq(userReadingProfile.user_id, userId)).limit(1),
        db.select().from(readingSessions).where(eq(readingSessions.user_id, userId)),
        db.select().from(books).where(eq(books.user_id, userId))
      ]);
      const readingProfile = readingProfiles[0];
      if (readingProfile && Array.isArray(userSessions) && Array.isArray(userBooks)) {
        const coach = calculateReadingCoachState({
          profile: readingProfile,
          sessions: userSessions,
          books: userBooks,
          todayTr: getTodayTurkeyDate()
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
          coach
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
    const warningCount  = notifications.filter(n => n.priority === 'warning').length;

    return NextResponse.json({
      success: true,
      data: {
        notifications,
        total: notifications.length,
        critical: criticalCount,
        warning: warningCount
      }
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
