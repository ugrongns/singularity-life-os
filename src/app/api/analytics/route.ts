import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import {
  walletsAccounts,
  transactions,
  categories,
  fastingSessions,
  nutritionMeals,
  waterIntakeLogs,
  smartScaleLogs,
  biometrics,
  workoutSessions,
  supplementRoutines,
  sleepLogs,
  moodLogs,
  books,
  readingSessions,
  bookQuotes,
  tasks,
  appSettings,
  habits,
  habitLogs,
  notes,
  familyMembers
} from '@/db/schema';
import { eq, and, or, desc, sql, isNull, inArray } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { getAuthUser } from '@/lib/auth';
import { fetchLiveExchangeRates } from '@/lib/market-data';
import { getTodayTurkeyDate, shiftTurkeyDate } from '@/lib/date-utils';
import { calculateTasksFocusScoreBreakdown, scalePillarTo20 } from '@/lib/tasks-engine';
import { isIncomeTransaction, isTransferTransaction } from '@/lib/financial-habits';
import {
  calculateNormalizedMonthlyExpense,
  calculateFireProgress
} from '@/lib/module4-utils';

export async function GET(): Promise<NextResponse>;
export async function GET(req: Request): Promise<NextResponse>;
export async function GET(req?: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    const userId = user?.id;
    if (!userId) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const familyId = user?.family_id || `fam-${userId}`;

    // Hafif mod: Ayarlar ekranı yalnızca resmi TÜFE referans oranını istediğinde 20+ tablo ve canlı kur çağrısını atla
    const scope = req ? new URL(req.url, 'http://localhost').searchParams.get('scope') : null;
    if (scope === 'tuik') {
      let officialTuikRate: number | null = null;
      try {
        const tuikRow = (
          await db
            .select()
            .from(appSettings)
            .where(eq(appSettings.key, `tuik_tufe_rate_${familyId}`))
            .limit(1)
        )[0];
        if (tuikRow?.value !== undefined && tuikRow?.value !== null && tuikRow.value !== '') {
          const parsedTuik = Number(tuikRow.value);
          if (Number.isFinite(parsedTuik) && parsedTuik >= 0 && parsedTuik <= 500) {
            officialTuikRate = Math.round(parsedTuik * 10) / 10;
          }
        }
      } catch (e) {
        console.error('Analytics TUIK scope error:', e);
      }

      return NextResponse.json({
        success: true,
        data: {
          inflationMetrics: {
            officialTuikRate
          }
        }
      });
    }
    const today = getTodayTurkeyDate();
    const currentMonth = today.slice(0, 7);
    const last7Days = shiftTurkeyDate(today, -6);
    const last30Days = shiftTurkeyDate(today, -29);

    // ==========================================
    // 1. 💰 FİNANSAL SAĞLIK SKORU (Ham: 0 - 25, Bütünsel Matris: 0 - 20)
    // ==========================================
    let liquidBalance = 0;
    let ccDebt = 0;
    let totalMonthlyPassiveIncome = 0;
    let walletsCount = 0;
    let thisMonthIncome = 0;
    type AnalyticsTx = typeof transactions.$inferSelect;
    type AnalyticsCategory = typeof categories.$inferSelect;
    let txsList: AnalyticsTx[] = [];
    let incomeCatIds = new Set<string>();
    let categoryMap = new Map<string, AnalyticsCategory>();

    const liveRates = await fetchLiveExchangeRates();
    const getTryValue = (balance: number, currency?: string | null) => {
      const c = (currency || 'TRY').toUpperCase();
      if (c === 'USD') return balance * (liveRates.USD_TRY || 0);
      if (c === 'EUR') return balance * (liveRates.EUR_TRY || 0);
      if (c === 'GBP') return balance * (liveRates.GBP_TRY || 0);
      if (c === 'GOLD') return balance * (liveRates.GOLD_GRAM_TRY || 0);
      if (c === 'BTC') return balance * (liveRates.BTC_TRY || 0);
      return balance;
    };

    const isAnalyticsTransferTx = (t: AnalyticsTx) => {
      const cat = t.category_id ? categoryMap.get(t.category_id) : null;
      return isTransferTransaction({
        id: t.id,
        amount: Number(t.amount) || 0,
        transaction_date: t.transaction_date,
        merchant: t.merchant,
        notes: t.notes,
        category_id: t.category_id,
        category_type: cat?.type ?? null
      });
    };

    const isAnalyticsIncomeTx = (t: AnalyticsTx) => {
      const cat = t.category_id ? categoryMap.get(t.category_id) : null;
      if (cat) return cat.type === 'income';
      if (t.category_id && incomeCatIds.has(t.category_id)) return true;
      return isIncomeTransaction({
        id: t.id,
        amount: Number(t.amount) || 0,
        transaction_date: t.transaction_date,
        merchant: t.merchant,
        notes: t.notes,
        category_id: t.category_id,
        category_type: null
      });
    };

    // Oturum sahibinin kendi aile üyesi kayıtlarını (birincil profil) çözümle — diğer üyelerin sağlık/wellness verilerini izole et
    let primarySelfMemberIds: string[] = [];
    try {
      const selfMembers = await db
        .select({ id: familyMembers.id })
        .from(familyMembers)
        .where(and(eq(familyMembers.user_id, userId), eq(familyMembers.is_active, 1)));
      if (Array.isArray(selfMembers)) {
        primarySelfMemberIds = selfMembers
          .map((m) => m?.id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0);
      }
    } catch {
      primarySelfMemberIds = [];
    }

    const ownMemberCondition = (memberCol: AnyPgColumn) =>
      primarySelfMemberIds.length > 0
        ? or(isNull(memberCol), inArray(memberCol, primarySelfMemberIds))
        : isNull(memberCol);

    try {
      const wallets = await db.select().from(walletsAccounts)
        .where(
          and(
            eq(walletsAccounts.is_active, 1),
            familyId
              ? or(
                  eq(walletsAccounts.user_id, userId),
                  and(
                    eq(walletsAccounts.family_id, familyId),
                    or(eq(walletsAccounts.is_family_shared, 1), sql`${walletsAccounts.user_id} IS NULL`)
                  )
                )
              : eq(walletsAccounts.user_id, userId)
          )
        );
      
      walletsCount = wallets.length;
      // Kredi ve kredi kartı hesapları borç olarak toplanır; nakit, vadesiz, vadeli ve yatırım hesapları varlık sayılır
      liquidBalance = wallets.reduce((sum: number, w) => {
        if (w.type === 'credit_card' || w.type === 'loan') return sum;
        return sum + getTryValue(Number(w.balance) || 0, w.currency);
      }, 0);

      ccDebt = wallets.reduce((sum: number, w) => {
        if (w.type === 'credit_card' || w.type === 'loan') {
          return sum + getTryValue(Math.abs(Number(w.balance) || 0), w.currency);
        }
        return sum;
      }, 0);

      // Vadeli mevduat veya pasif getiri hesaplama (dövizli mevduatlar TRY'ye çevrilir)
      const timeDeposits = wallets.filter((w) => w.type === 'time_deposit');
      totalMonthlyPassiveIncome = timeDeposits.reduce((sum: number, w) => {
        const principalTry = getTryValue(Number(w.balance) || 0, w.currency);
        const interestRate = Number(w.interest_rate) || 0;
        const monthlyYield = (principalTry * (interestRate / 100)) / 12;
        return sum + Math.round(monthlyYield);
      }, 0);
    } catch (e) {
      console.error('Analytics wallets error:', e);
    }

    let totalSpentThisMonth = 0;
    let totalBudgetLimit = 0;
    let txCountThisMonth = 0;

    try {
      const allCats = familyId
        ? await db.select().from(categories).where(eq(categories.family_id, familyId))
        : [];
      totalBudgetLimit = allCats
        .filter((c) => c.type !== 'income')
        .reduce((sum: number, c) => sum + (Number(c.monthly_budget_limit) || 0), 0);
      categoryMap = new Map(allCats.map((c) => [c.id, c]));
      incomeCatIds = new Set(allCats.filter((c) => c.type === 'income').map((c) => c.id));

      const txs = await db.select().from(transactions)
        .where(
          familyId
            ? or(eq(transactions.user_id, userId), and(eq(transactions.family_id, familyId), eq(transactions.is_family_shared, 1)))
            : eq(transactions.user_id, userId)
        );
      txsList = txs;
      const thisMonthTxs = txs.filter((t) => t.transaction_date && t.transaction_date.startsWith(currentMonth));
      txCountThisMonth = thisMonthTxs.length;

      let thisMonthExpense = 0;
      for (const t of thisMonthTxs) {
        if (isAnalyticsTransferTx(t)) continue;
        const amountTry = getTryValue(Number(t.amount) || 0, t.currency);
        if (isAnalyticsIncomeTx(t)) {
          thisMonthIncome += amountTry;
        } else {
          thisMonthExpense += amountTry;
        }
      }
      totalSpentThisMonth = Math.round(thisMonthExpense * 100) / 100;
      thisMonthIncome = Math.round(thisMonthIncome * 100) / 100;
    } catch (e) {
      console.error('Analytics transactions error:', e);
    }

    let financeScore = 0;
    // 1. Pozitif bakiye veya aktif işlem yapılması (+5 puan)
    if (walletsCount > 0 && (liquidBalance > 0 || txCountThisMonth > 0)) {
      financeScore += 5;
    }
    // 2. Bütçe limiti belirlenmiş ve aktif işlem takip ediliyor (+5 puan)
    if (totalBudgetLimit > 0 && txCountThisMonth > 0) {
      financeScore += 5;
    }
    // 3. Bütçe disiplini: Bu ay işlem var ve harcamalar bütçeyi aşmadı (+8 puan)
    if (totalBudgetLimit > 0 && txCountThisMonth > 0 && totalSpentThisMonth <= totalBudgetLimit) {
      financeScore += 8;
    } else if (totalBudgetLimit === 0 && txCountThisMonth > 0) {
      financeScore += 4; // Bütçe yok ama harcama kaydı tutuluyor
    }
    // 4. Net likidite borçtan fazla (+7 puan)
    if (liquidBalance > 0 && liquidBalance >= ccDebt) {
      financeScore += 7;
    }

    // ==========================================
    // 2. 🩺 SAĞLIK & BESLENME SKORU (Ham: 0 - 25, Bütünsel Matris: 0 - 20)
    // ==========================================
    let healthScore = 0;
    try {
      // Antrenman / Egzersiz kaydı (Son 30 gün, +5 puan — yalnızca oturum sahibinin kendi profili)
      const workouts = await db.select().from(workoutSessions)
        .where(and(eq(workoutSessions.user_id, userId), ownMemberCondition(workoutSessions.member_id), sql`${workoutSessions.date} >= ${last30Days}`))
        .limit(1);
      if (workouts.length > 0) {
        healthScore += 5;
      }

      // Su tüketimi (Bugün — yalnızca oturum sahibinin kendi profili)
      const waterList = await db.select().from(waterIntakeLogs)
        .where(and(eq(waterIntakeLogs.date, today), eq(waterIntakeLogs.user_id, userId), ownMemberCondition(waterIntakeLogs.member_id)))
        .limit(1);
      const todayWater = waterList[0];
      if (todayWater && todayWater.amount_ml > 0) {
        const goal = todayWater.goal_ml || 2500;
        const waterPct = (todayWater.amount_ml / goal) * 100;
        if (waterPct >= 100) healthScore += 10;
        else if (waterPct >= 50) healthScore += 6;
        else healthScore += 3;
      }

      // Oruç veya beslenme öğün kaydı (Son 30 gün — yalnızca oturum sahibinin kendi profili)
      const fastingList = await db.select().from(fastingSessions)
        .where(and(eq(fastingSessions.user_id, userId), ownMemberCondition(fastingSessions.member_id), sql`${fastingSessions.start_time} >= ${last30Days}`))
        .limit(1);
      const mealsList = await db.select().from(nutritionMeals)
        .where(and(eq(nutritionMeals.user_id, userId), ownMemberCondition(nutritionMeals.member_id), sql`${nutritionMeals.date} >= ${last30Days}`))
        .limit(1);
      if (fastingList.length > 0 || mealsList.length > 0) {
        healthScore += 5;
      }

      // Biyometri / Akıllı Tartı kaydı (Son 30 gün — yalnızca oturum sahibinin kendi profili)
      const scaleList = await db.select().from(smartScaleLogs)
        .where(and(eq(smartScaleLogs.user_id, userId), ownMemberCondition(smartScaleLogs.member_id), sql`${smartScaleLogs.measurement_date} >= ${last30Days}`))
        .limit(1);
      const bioList = await db.select().from(biometrics)
        .where(and(eq(biometrics.user_id, userId), ownMemberCondition(biometrics.member_id), sql`${biometrics.date} >= ${last30Days}`))
        .limit(1);
      if (scaleList.length > 0 || bioList.length > 0) {
        healthScore += 5;
      }
    } catch (e) {
      console.error('Analytics health error:', e);
    }

    // ==========================================
    // 3. 🧘 WELLNESS & RUH HALİ SKORU (Ham: 0 - 25, Bütünsel Matris: 0 - 20)
    // ==========================================
    let wellnessScore = 0;
    try {
      // Uyku takibi (Son 7 gün — yalnızca oturum sahibinin kendi profili)
      const sleepList = await db.select().from(sleepLogs)
        .where(and(eq(sleepLogs.user_id, userId), ownMemberCondition(sleepLogs.member_id), sql`${sleepLogs.date} >= ${last7Days}`))
        .orderBy(desc(sleepLogs.date));
      
      if (sleepList.length > 0) {
        wellnessScore += 5;
        const avgSleep = sleepList.reduce((acc: number, s) => acc + (s.duration_hours || 0), 0) / sleepList.length;
        if (avgSleep >= 7 && avgSleep <= 9) wellnessScore += 5;
        else if (avgSleep >= 6) wellnessScore += 3;
      }

      // Ruh hali (Mood) takibi (yalnızca oturum sahibinin kendi profili)
      const moodList = await db.select().from(moodLogs)
        .where(and(eq(moodLogs.user_id, userId), ownMemberCondition(moodLogs.member_id), sql`${moodLogs.date} >= ${last7Days}`))
        .orderBy(desc(moodLogs.date));

      if (moodList.length > 0) {
        wellnessScore += 5;
        const avgMood = moodList.reduce((acc: number, m) => acc + (m.mood_score || 0), 0) / moodList.length;
        if (avgMood >= 4) wellnessScore += 3;
        else if (avgMood >= 3) wellnessScore += 2;
      }

      // Takviye / İlaç Rutinleri veya Özel Alışkanlıklar (Geriye uyumlu, max 25 puan — yalnızca oturum sahibinin kendi profili)
      const supps = await db.select().from(supplementRoutines)
        .where(and(eq(supplementRoutines.user_id, userId), eq(supplementRoutines.is_active, 1), ownMemberCondition(supplementRoutines.member_id)));
      if (supps.length > 0) {
        wellnessScore += 4;
        const takenToday = supps.filter((s) => s.is_taken_today === 1 && s.last_taken_date === today).length;
        if (takenToday > 0) wellnessScore += 3;
      } else {
        const activeHabits = await db.select().from(habits).where(and(eq(habits.user_id, userId), eq(habits.is_archived, 0)));
        if (activeHabits.length > 0) {
          wellnessScore += 4;
          const recentHabitDone = await db.select().from(habitLogs).where(
            and(eq(habitLogs.user_id, userId), eq(habitLogs.is_completed, 1), sql`${habitLogs.date} >= ${last7Days}`)
          ).limit(1);
          if (recentHabitDone.length > 0) wellnessScore += 3;
        }
      }
      wellnessScore = Math.min(25, wellnessScore);
    } catch (e) {
      console.error('Analytics wellness error:', e);
    }

    // ==========================================
    // 4. 📚 ZİHİN & İKİNCİ BEYİN SKORU (Ham: 0 - 25, Bütünsel Matris: 0 - 20)
    // ==========================================
    let mindScore = 0;
    try {
      const allBooks = await db.select().from(books).where(eq(books.user_id, userId));
      if (allBooks.length > 0) mindScore += 5; // Kitaplıkta kitap var

      const activeBooks = allBooks.filter((b) => b.status === 'reading');
      if (activeBooks.length > 0) mindScore += 8; // Aktif okunan kitap var

      const sessions = await db.select().from(readingSessions)
        .where(and(eq(readingSessions.user_id, userId), sql`${readingSessions.session_date} >= ${last30Days}`))
        .limit(1);
      if (sessions.length > 0) mindScore += 7; // Son 30 günde okuma seansı yapılmış

      const quotes = await db.select().from(bookQuotes)
        .where(and(eq(bookQuotes.user_id, userId), sql`${bookQuotes.created_at} >= ${last30Days}`))
        .limit(1);
      if (quotes.length > 0) {
        mindScore += 5; // Son 30 günde alıntı kaydedilmiş
      } else {
        const recentNotes = await db.select().from(notes)
          .where(and(eq(notes.user_id, userId), sql`${notes.updated_at} >= ${last30Days}`))
          .limit(1);
        if (recentNotes.length > 0) mindScore += 5; // Son 30 günde İkinci Beyin notu kaydedilmiş/güncellenmiş
      }
      mindScore = Math.min(25, mindScore);
    } catch (e) {
      console.error('Analytics mind error:', e);
    }

    // ==========================================
    // 5. 🎯 GÖREV & ODAK DİSİPLİNİ SKORU (0 - 20 Puan)
    // ==========================================
    let focusStats = {
      score: 0,
      max: 20 as const,
      completedLast7Days: 0,
      completedToday: 0,
      todayMitCompleted: 0,
      todayMitTotal: 0,
      focusMinutesLogged: 0
    };
    try {
      const visibleTasks = await db.select().from(tasks).where(
        familyId
          ? or(eq(tasks.user_id, userId), and(eq(tasks.family_id, familyId), eq(tasks.is_family_shared, 1)))
          : eq(tasks.user_id, userId)
      );
      focusStats = calculateTasksFocusScoreBreakdown(visibleTasks, today, last7Days);
    } catch (e) {
      console.error('Analytics tasks error:', e);
    }

    // 5 x 20 = 100 Bütünsel Ölçekleme
    const finance20 = scalePillarTo20(financeScore);
    const health20 = scalePillarTo20(healthScore);
    const wellness20 = scalePillarTo20(wellnessScore);
    const mind20 = scalePillarTo20(mindScore);
    const focus20 = focusStats.score;

    // TOPLAM BÜTÜNSEL YAŞAM SKORU
    const totalLifeScore = finance20 + health20 + wellness20 + mind20 + focus20;

    // Aksiyon Önerileri Hesaplama (En Yüksek Etkili 3 Aksiyon)
    const actionCandidates = [
      {
        pillar: 'finance',
        score: finance20,
        max: 20,
        gap: Math.max(0, 20 - finance20),
        title: 'Bütçe & Harcama Disiplini',
        desc: totalSpentThisMonth > totalBudgetLimit && totalBudgetLimit > 0
          ? 'Bu ayki harcamaları bütçe limiti altına çekerek disiplin puanını yükseltin.'
          : 'Harcamalarınızı kategorilere dağıtarak aylık bütçe disiplinini koruyun.',
        link: '/budget'
      },
      {
        pillar: 'health',
        score: health20,
        max: 20,
        gap: Math.max(0, 20 - health20),
        title: 'Su & Beslenme Kaydı',
        desc: 'Günlük 2.5L su hedefini tamamlayın ve bugün en az 1 öğün veya oruç kaydı girin.',
        link: '/health?tab=nutrition'
      },
      {
        pillar: 'wellness',
        score: wellness20,
        max: 20,
        gap: Math.max(0, 20 - wellness20),
        title: 'Uyku & Takviye Rutini',
        desc: 'Günlük takviyelerinizi aldım olarak işaretleyin ve 7-8 saatlik uyku seansını kaydedin.',
        link: '/health?tab=wellness'
      },
      {
        pillar: 'mind',
        score: mind20,
        max: 20,
        gap: Math.max(0, 20 - mind20),
        title: 'Okuma Seansı & Alıntı',
        desc: 'Aktif kitabınızdan 15 dakikalık okuma seansı başlatın veya 1 yeni alıntı kaydedin.',
        link: '/library'
      },
      {
        pillar: 'focus',
        score: focus20,
        max: 20,
        gap: Math.max(0, 20 - focus20),
        title: 'Günlük Odak (MIT) & Görev Disiplini',
        desc: focusStats.todayMitTotal > 0 && focusStats.todayMitCompleted < focusStats.todayMitTotal
          ? `Bugünkü ${focusStats.todayMitTotal} odak görevinizden kalanları veya bir Pomodoro seansını tamamlayın.`
          : 'Günün 3 Odağını (MIT) belirleyip Pomodoro sayacıyla tamamlayarak yürütme puanınızı yükseltin.',
        link: '/tasks'
      }
    ];

    const topActions = actionCandidates
      .sort((a, b) => b.gap - a.gap)
      .slice(0, 3)
      .map(a => ({
        title: a.title,
        desc: a.desc,
        impact: a.gap > 0 ? `+${a.gap} Puan` : 'Tamamlandı',
        scoreGain: a.gap,
        pillar: a.pillar,
        link: a.link,
        isCompleted: a.gap <= 0
      }));

    // ==========================================
    // 5. 🎯 FIRE (FİNANSAL ÖZGÜRLÜK) ANALİTİĞİ
    // ==========================================
    const [curYear, curMonth] = today.split('-').map(Number);
    const currentDayOfMonth = Math.max(1, Number(today.slice(8, 10)) || 1);
    const monthlyLivingExpenseEst = calculateNormalizedMonthlyExpense(
      totalSpentThisMonth,
      currentDayOfMonth,
      totalBudgetLimit
    );
    const passiveCoveragePercent = monthlyLivingExpenseEst > 0 ? Math.min(100, Math.round((totalMonthlyPassiveIncome / monthlyLivingExpenseEst) * 100)) : 0;

    // FIRE Numarası (%4 Kuralı = Yıllık Gider x 25)
    const annualExpense = Math.round(monthlyLivingExpenseEst * 12 * 100) / 100;
    const fireTargetNumber = Math.round(annualExpense * 25 * 100) / 100;

    // Toplam Net Değer
    const totalNetWorth = Math.round((liquidBalance - ccDebt) * 100) / 100;
    const fireProgressPercent = calculateFireProgress(totalNetWorth, fireTargetNumber);

    // Gerçekçi Aylık Tasarruf Tahmini: Bu ayki gerçek gelir, yoksa son 3 ayın gerçek ortalama geliri
    let fallbackAvgIncome = 0;
    if (thisMonthIncome <= 0) {
      let incomeSum = 0;
      let incomeMonths = 0;
      for (let back = 1; back <= 3; back++) {
        const pastDate = new Date(Date.UTC(curYear, curMonth - 1 - back, 1, 12, 0, 0));
        const pastMonth = `${pastDate.getUTCFullYear()}-${String(pastDate.getUTCMonth() + 1).padStart(2, '0')}`;
        const pastMonthIncome = txsList
          .filter((t) => t.transaction_date && t.transaction_date.startsWith(pastMonth) && !isAnalyticsTransferTx(t) && isAnalyticsIncomeTx(t))
          .reduce((s: number, t) => s + getTryValue(Number(t.amount) || 0, t.currency), 0);
        if (pastMonthIncome > 0) {
          incomeSum += pastMonthIncome;
          incomeMonths++;
        }
      }
      fallbackAvgIncome = incomeMonths > 0 ? Math.round(incomeSum / incomeMonths) : 0;
    }

    const userMonthlyIncome = (user as { monthly_income?: number | string | null } | null)?.monthly_income;
    const effectiveMonthlyIncome = thisMonthIncome > 0
      ? thisMonthIncome
      : (Number(userMonthlyIncome) || fallbackAvgIncome);
    // Ayın başında kısmi harcama nedeniyle tasarruf oranının yapay %95+ çıkmasını önlemek için normalize aylık gider baz alınır
    const effectiveMonthlyExpenseForSavings = Math.max(totalSpentThisMonth, monthlyLivingExpenseEst);
    const monthlySavingsEst = Math.max(0, Math.round((effectiveMonthlyIncome - effectiveMonthlyExpenseForSavings) * 100) / 100);
    const savingsRatePercent = effectiveMonthlyIncome > 0
      ? Math.max(0, Math.min(100, Math.round((monthlySavingsEst / effectiveMonthlyIncome) * 100)))
      : 0;
    const remainingToFire = Math.max(0, fireTargetNumber - totalNetWorth);
    const totalAnnualSavings = (monthlySavingsEst * 12) + (totalMonthlyPassiveIncome * 12);
    const yearsToFire = (totalNetWorth >= 0 && totalAnnualSavings > 0 && remainingToFire > 0)
      ? Math.max(0.1, Math.round((remainingToFire / totalAnnualSavings) * 10) / 10)
      : 0;

    // Kilometre Taşları (Lean, Regular, Fat FIRE)
    const leanFireTarget = Math.round(fireTargetNumber * 0.7);
    const regularFireTarget = fireTargetNumber;
    const fatFireTarget = Math.round(fireTargetNumber * 1.5);

    const leanFireProgress = calculateFireProgress(totalNetWorth, leanFireTarget);
    const regularFireProgress = fireProgressPercent;
    const fatFireProgress = calculateFireProgress(totalNetWorth, fatFireTarget);

    // ==========================================
    // 6. 📈 KİŞİSEL ENFLASYON ENDEKSİ (Geçen ayın aynı gün penceresine göre elma-elma MTD değişim)
    // ==========================================
    const prevMonthDate = new Date(Date.UTC(curYear, curMonth - 2, 1, 12, 0, 0));
    const prevYear = prevMonthDate.getUTCFullYear();
    const prevMonthNum = prevMonthDate.getUTCMonth() + 1;
    const prevMonthStr = `${prevYear}-${String(prevMonthNum).padStart(2, '0')}`;
    const daysInPrevMonth = new Date(Date.UTC(prevYear, prevMonthNum, 0)).getUTCDate();
    const prevMonthCutoffDay = Math.min(currentDayOfMonth, daysInPrevMonth);
    const prevMonthStart = `${prevMonthStr}-01`;
    const prevMonthSameDayCutoff = `${prevMonthStr}-${String(prevMonthCutoffDay).padStart(2, '0')}`;

    const prevMonthExpense = txsList
      .filter((t) => {
        const txDay = t.transaction_date?.slice(0, 10);
        return Boolean(
          txDay &&
          txDay >= prevMonthStart &&
          txDay <= prevMonthSameDayCutoff &&
          !isAnalyticsTransferTx(t) &&
          !isAnalyticsIncomeTx(t)
        );
      })
      .reduce((sum: number, t) => sum + getTryValue(Number(t.amount) || 0, t.currency), 0);

    let personalInflationRate = 0;
    const hasComparableInflation = prevMonthExpense > 0 && totalSpentThisMonth > 0;
    if (hasComparableInflation) {
      const diffPercent = ((totalSpentThisMonth - prevMonthExpense) / prevMonthExpense) * 100;
      personalInflationRate = Math.round(diffPercent * 10) / 10;
    }

    let officialTuikRate: number | null = null;
    try {
      const tuikRow = (await db.select().from(appSettings).where(eq(appSettings.key, `tuik_tufe_rate_${familyId}`)).limit(1))[0];
      if (tuikRow?.value !== undefined && tuikRow?.value !== null && tuikRow.value !== '') {
        const parsedTuik = Number(tuikRow.value);
        if (Number.isFinite(parsedTuik) && parsedTuik >= 0 && parsedTuik <= 500) {
          officialTuikRate = Math.round(parsedTuik * 10) / 10;
        }
      }
    } catch (e) {
      console.error('Analytics TUIK setting error:', e);
    }

    const savingVsOfficialTuikPercent: number | null =
      officialTuikRate !== null && hasComparableInflation
        ? Math.round((officialTuikRate - personalInflationRate) * 10) / 10
        : null;

    return NextResponse.json({
      success: true,
      data: {
        holisticScore: {
          total: totalLifeScore,
          badge: totalLifeScore === 0 ? '🌱 Başlangıç Aşaması' : totalLifeScore >= 90 ? '🏆 Üst Düzey Performans' : totalLifeScore >= 75 ? '⭐ Harika Denge' : totalLifeScore >= 50 ? '🌿 Sağlıklı İlerleme' : '⚡ Gelişim Yolunda',
          breakdown: {
            finance: { score: finance20, max: 20, label: 'Finansal Disiplin' },
            health: { score: health20, max: 20, label: 'Biyometri & Beslenme' },
            wellness: { score: wellness20, max: 20, label: 'Uyku & Wellness' },
            mind: { score: mind20, max: 20, label: 'Zihin & İkinci Beyin' },
            focus: { score: focus20, max: 20, label: 'Odak & Görevler' }
          },
          focusMetrics: focusStats,
          topActions,
          recommendation: (() => {
            if (totalLifeScore === 0) return '💡 Singularity OS\'e hoş geldiniz! İlk harcamanızı, su tüketiminizi, okumanızı veya odak görevinizi kaydederek yaşam skorunuzu oluşturmaya başlayın.';
            if (totalLifeScore >= 95) return '🌟 Mükemmel ritim! Tüm 5 yaşam sisteminiz hedef doğrultusunda kusursuz çalışıyor.';
            const lowest = Math.min(finance20, health20, wellness20, mind20, focus20);
            if (lowest === focus20) {
              return '💡 Günün 3 Odağı (MIT) görevlerinizi ve 25 dakikalık Pomodoro odak seanslarını tamamlayarak Odak puanınızı 20\'ye çıkarabilirsiniz.';
            } else if (lowest === finance20) {
              return '💡 Aylık harcamalarınızı kategori limitleri içinde tutarak finansal disiplin puanınızı 20\'ye yükseltebilirsiniz.';
            } else if (lowest === wellness20) {
              return '💡 Günlük takviye rutininizi tamamlayarak ve 8 saatlik uyku ritmini koruyarak wellness puanınızı 20\'ye çıkarabilirsiniz.';
            } else if (lowest === health20) {
              return '💡 Günlük su hedefinizi tamamlayarak ve beslenme/biyometri kaydı girerek sağlık puanınızı 20\'ye taşıyabilirsiniz.';
            } else {
              return '💡 Kütüphanenize kitap ekleyip günlük okuma seansı başlatarak zihinsel gelişim puanınızı 20\'ye çıkarabilirsiniz.';
            }
          })()
        },
        fireMetrics: {
          monthlyPassiveIncome: totalMonthlyPassiveIncome,
          monthlyLivingExpense: monthlyLivingExpenseEst,
          annualExpense,
          passiveCoveragePercent,
          fireTargetNumber,
          totalNetWorth,
          fireProgressPercent,
          savingsRatePercent,
          monthlySavingsEst,
          effectiveMonthlyIncome,
          yearsToFire,
          isHalfway: fireProgressPercent >= 50,
          milestones: {
            lean: { target: leanFireTarget, progress: leanFireProgress, label: 'Lean FIRE' },
            regular: { target: regularFireTarget, progress: regularFireProgress, label: 'Regular FIRE' },
            fat: { target: fatFireTarget, progress: fatFireProgress, label: 'Fat FIRE' }
          }
        },
        inflationMetrics: {
          personalInflationRate,
          officialTuikRate,
          savingVsOfficialTuikPercent,
          basketSummary: 'Akaryakıt, Gıda & Kira sepetindeki reel harcama verilerine dayalı kişisel enflasyon endeksi'
        }
      }
    });
  } catch (error: unknown) {
    console.error('Analytics API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const body = await req.json();
    const rawRate = body?.officialTuikRate;
    const familyId = user.family_id || `fam-${user.id}`;
    const settingKey = `tuik_tufe_rate_${familyId}`;

    if (rawRate === null || rawRate === undefined || String(rawRate).trim() === '') {
      await db.delete(appSettings).where(eq(appSettings.key, settingKey));
      return NextResponse.json({
        success: true,
        message: 'Resmi TÜFE referans değeri temizlendi.',
        data: { officialTuikRate: null }
      });
    }

    const parsedRate = Number(String(rawRate).replace(',', '.').trim());
    if (!Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > 500) {
      return NextResponse.json(
        { success: false, error: 'Resmi TÜFE oranı 0 ile 500 arasında geçerli bir sayı olmalıdır.' },
        { status: 400 }
      );
    }

    const roundedRate = Math.round(parsedRate * 10) / 10;
    const nowISO = new Date().toISOString();

    await db
      .insert(appSettings)
      .values({
        key: settingKey,
        value: String(roundedRate),
        updated_at: nowISO
      })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: {
          value: String(roundedRate),
          updated_at: nowISO
        }
      });

    return NextResponse.json({
      success: true,
      message: `Resmi TÜFE referansı %${roundedRate} olarak kaydedildi.`,
      data: { officialTuikRate: roundedRate }
    });
  } catch (error: unknown) {
    console.error('Analytics PATCH Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error, 'TÜFE ayarı kaydedilemedi.') }, { status: 500 });
  }
}
