import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { transactions, categories } from '@/db/schema';
import { eq, desc, and, gte, or } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import { calculateSpendingHabits, RawTransactionHabit } from '@/lib/financial-habits';
import { getDaysAgoTurkeyDate, getTodayTurkeyDate, parseTurkeyCalendarDate } from '@/lib/date-utils';
import { fetchLiveExchangeRates } from '@/lib/market-data';
import { convertAmountToTRY } from '@/lib/financial-utils';

export async function GET(req: Request) {
  void req;
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const todayTurkeyStr = getTodayTurkeyDate();
    const today = parseTurkeyCalendarDate(todayTurkeyStr);
    // Son 90 günün başlangıç tarihi (YYYY-MM-DD, Europe/Istanbul)
    const ninetyDaysAgoStr = getDaysAgoTurkeyDate(90, todayTurkeyStr);

    const familyId = user.family_id || `fam-${user.id}`;

    // OWASP BOLA: Sadece oturum açmış kullanıcının ailesine/kendisine ait işlemler çekilir
    const [rows, liveRates] = await Promise.all([
      db.select({
        id: transactions.id,
        amount: transactions.amount,
        currency: transactions.currency,
        transaction_date: transactions.transaction_date,
        merchant: transactions.merchant,
        notes: transactions.notes,
        is_installment: transactions.is_installment,
        installment_number: transactions.installment_number,
        total_installments: transactions.total_installments,
        category_id: transactions.category_id,
        category_type: categories.type,
        category_name: categories.name,
        user_id: transactions.user_id
      })
        .from(transactions)
        .leftJoin(categories, eq(transactions.category_id, categories.id))
        .where(
          and(
            or(
              eq(transactions.user_id, user.id),
              and(eq(transactions.family_id, familyId), eq(transactions.is_family_shared, 1))
            ),
            gte(transactions.transaction_date, ninetyDaysAgoStr)
          )
        )
        .orderBy(desc(transactions.transaction_date), desc(transactions.created_at))
        .limit(500),
      fetchLiveExchangeRates()
    ]);

    const normalizedRows: RawTransactionHabit[] = rows.map((r) => ({
      ...r,
      amount: convertAmountToTRY(r.amount, r.currency, liveRates)
    }));

    const summary = calculateSpendingHabits(normalizedRows, today);

    return NextResponse.json({
      success: true,
      data: summary
    });
  } catch (error: unknown) {
    console.error('Financial Habits API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error, 'Harcama alışkanlıkları analitiği alınamadı.') }, { status: 500 });
  }
}
