import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import crypto from 'crypto';
import { db, initDatabase } from '@/db';
import { recurringBills, walletsAccounts, categories, transactions } from '@/db/schema';
import { eq, and, or, sql } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import { calculateBillSchedule, localYYYYMM } from '@/lib/bill-schedule';
import { ensureFamilyCategories, normalizeCategoryTemplateBaseId, resolveCategoryIdForFamily } from '@/lib/budget-categories';
import { getTodayTurkeyDate, parseTurkeyCalendarDate } from '@/lib/date-utils';
import { roundCurrency } from '@/lib/financial-utils';

export async function GET(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });

    const { searchParams } = new URL(req.url, 'http://localhost');
    const todayTurkeyStr = getTodayTurkeyDate();
    const today = parseTurkeyCalendarDate(todayTurkeyStr);
    const currentMonthStr = searchParams.get('month') || localYYYYMM(today);

    const userId = user.id;
    const familyId = user.family_id || (user.id ? `fam-${user.id}` : null);

    // 1. Faturaları ve Abonelikleri Çek (Aile sınırlarında filtreli)
    const rawBills = await db.select()
      .from(recurringBills)
      .where(
        familyId
          ? or(eq(recurringBills.family_id, familyId), eq(recurringBills.user_id, userId))
          : eq(recurringBills.user_id, userId)
      )
      .orderBy(recurringBills.due_day);

    // 2. Cüzdan ve Kategori Haritaları (BOLA Koruması: Yalnızca kullanıcının kendi veya paylaşılan aile cüzdanları)
    const rawWallets = familyId
      ? await db.select().from(walletsAccounts).where(
          and(
            eq(walletsAccounts.is_active, 1),
            eq(walletsAccounts.family_id, familyId),
            or(
              eq(walletsAccounts.user_id, userId),
              eq(walletsAccounts.is_family_shared, 1),
              sql`${walletsAccounts.user_id} IS NULL`
            )
          )
        )
      : await db.select().from(walletsAccounts).where(
          and(
            eq(walletsAccounts.is_active, 1),
            eq(walletsAccounts.user_id, userId)
          )
        );
    const walletMap = new Map(rawWallets.map((w) => [w.id, w.name]));

    const rawCats = familyId
      ? await db.select().from(categories).where(eq(categories.family_id, familyId))
      : [];
    const categoryMap = new Map(rawCats.map((c) => [c.id, { name: c.name, icon: c.icon, color: c.color }]));

    let totalMonthly = 0;
    let fixedTotal = 0;
    let variableTotal = 0;
    let paidThisMonth = 0;
    let pendingThisMonth = 0;
    let paidCount = 0;
    let pendingCount = 0;

    const enrichedBills = rawBills.map((bill) => {
      const schedule = calculateBillSchedule(bill, today);
      const amountType = bill.amount_type || 'fixed';
      const amount = Number(bill.amount) || 0;

      if (schedule.is_due_this_month) {
        totalMonthly += amount;
        if (amountType === 'variable') {
          variableTotal += amount;
        } else {
          fixedTotal += amount;
        }

        if (schedule.is_paid_this_month) {
          paidThisMonth += amount;
          paidCount++;
        } else {
          pendingThisMonth += amount;
          pendingCount++;
        }
      }

      const catInfo = bill.category_id ? categoryMap.get(bill.category_id) : null;

      return {
        ...bill,
        amount_type: amountType,
        ...schedule,
        wallet_name: bill.auto_pay_wallet_id ? walletMap.get(bill.auto_pay_wallet_id) || null : null,
        category_name: catInfo?.name || null,
        category_icon: catInfo?.icon || '⚡',
        category_color: catInfo?.color || '#3B82F6',
      };
    });

    return NextResponse.json({
      success: true,
      data: {
        bills: enrichedBills,
        summary: {
          currentMonth: currentMonthStr,
          totalMonthly,
          fixedTotal,
          variableTotal,
          paidThisMonth,
          pendingThisMonth,
          totalCount: rawBills.length,
          paidCount,
          pendingCount
        }
      }
    });
  } catch (error: unknown) {
    console.error('Recurring bills GET error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });

    const body = await req.json();
    const {
      name, type = 'utility', billing_day, due_day,
      period = 'monthly', due_month, amount = 0,
      amount_type = 'fixed',
      is_auto_pay = 0, auto_pay_wallet_id, category_id, notes,
      is_paid_current_period = false
    } = body;

    if (!name?.trim() || !due_day) {
      return NextResponse.json({ success: false, error: 'Fatura/Abonelik adı ve son ödeme günü zorunludur.' }, { status: 400 });
    }

    const familyId = user.family_id || (user.id ? `fam-${user.id}` : null);

    // Otomatik ödeme cüzdanı seçilmişse, bu aileye ait ve TRY ödeme hesabı olduğunu doğrula
    if (auto_pay_wallet_id) {
      const wallet = (await db.select().from(walletsAccounts).where(eq(walletsAccounts.id, auto_pay_wallet_id)))[0];
      const walletBelongs = wallet && (
        wallet.family_id
          ? Boolean(familyId && wallet.family_id === familyId && (wallet.user_id === user.id || wallet.is_family_shared === 1 || !wallet.user_id))
          : wallet.user_id === user.id
      );
      if (!walletBelongs) {
        return NextResponse.json({ success: false, error: 'Seçilen otomatik ödeme hesabına erişim yetkiniz yok.' }, { status: 403 });
      }
      if (wallet.type === 'loan' || wallet.type === 'time_deposit') {
        return NextResponse.json({ success: false, error: 'Kredi veya vadeli mevduat hesabı otomatik fatura ödemesine bağlanamaz.' }, { status: 400 });
      }
      if (wallet.currency && wallet.currency !== 'TRY') {
        return NextResponse.json({ success: false, error: `Faturalar TRY cinsindendir; seçilen hesap (${wallet.currency}) uyumlu değil.` }, { status: 400 });
      }
    }

    let resolvedCategoryId: string | null = category_id || null;
    if (category_id && familyId) {
      resolvedCategoryId = resolveCategoryIdForFamily(familyId, category_id);
      let catRow = (await db.select().from(categories).where(and(eq(categories.id, resolvedCategoryId), eq(categories.family_id, familyId))))[0];
      if (!catRow && normalizeCategoryTemplateBaseId(category_id)) {
        await ensureFamilyCategories(familyId);
        catRow = (await db.select().from(categories).where(and(eq(categories.id, resolvedCategoryId), eq(categories.family_id, familyId))))[0];
      }
      if (!catRow) {
        return NextResponse.json({ success: false, error: 'Seçilen kategoriye erişim yetkiniz yok.' }, { status: 403 });
      }
    }

    const todayISO = getTodayTurkeyDate();
    const today = parseTurkeyCalendarDate(todayISO);
    const currentMonth = localYYYYMM(today);
    const now = new Date().toISOString();
    const newId = `bill-${Date.now()}`;

    await db.insert(recurringBills).values({
      id: newId,
      name: name.trim(),
      type,
      billing_day: billing_day ? Number(billing_day) : null,
      due_day: Number(due_day),
      period,
      due_month: due_month ? Number(due_month) : null,
      amount: Number(amount) || 0,
      amount_type: amount_type === 'variable' ? 'variable' : 'fixed',
      is_auto_pay: is_auto_pay ? 1 : 0,
      auto_pay_wallet_id: auto_pay_wallet_id || null,
      category_id: resolvedCategoryId,
      last_paid_month: is_paid_current_period ? currentMonth : null,
      last_paid_date: is_paid_current_period ? todayISO : null,
      notes: notes?.trim() || null,
      status: 'active',
      user_id: user.id,
      family_id: familyId,
      created_at: now,
      updated_at: now
    });

    return NextResponse.json({
      success: true,
      message: `✅ ${name.trim()} (${amount_type === 'variable' ? 'Tahmini' : 'Sabit'}) ${is_paid_current_period ? 'bu ay ödendi olarak' : ''} takvime eklendi!`,
      data: { id: newId }
    });
  } catch (error: unknown) {
    console.error('Recurring bills POST error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });

    const body = await req.json();
    const {
      id, name, type, billing_day, due_day,
      period, due_month, amount, amount_type,
      is_auto_pay, auto_pay_wallet_id, category_id, notes, status,
      is_paid_current_period
    } = body;

    if (!id || !name?.trim() || !due_day) {
      return NextResponse.json({ success: false, error: 'ID, ad ve son ödeme günü zorunludur.' }, { status: 400 });
    }

    const familyId = user.family_id || (user.id ? `fam-${user.id}` : null);

    // BOLA Koruması: Faturayı getir ve yetki kontrolü yap
    const existingBill = (await db.select().from(recurringBills).where(eq(recurringBills.id, id)))[0];
    if (!existingBill) {
      return NextResponse.json({ success: false, error: 'Fatura bulunamadı.' }, { status: 404 });
    }

    const belongsToFamily = existingBill.family_id
      ? Boolean(familyId && existingBill.family_id === familyId)
      : existingBill.user_id === user.id;
    const isOwner = existingBill.user_id === user.id;
    const isLeader = belongsToFamily && (user.is_master_account === 1 || user.role === 'admin');

    if (!belongsToFamily || (!isOwner && !isLeader)) {
      return NextResponse.json({ success: false, error: 'Bu faturayı düzenleme yetkiniz yok.' }, { status: 403 });
    }

    // Otomatik ödeme cüzdanı seçilmişse, bu aileye ait ve TRY ödeme hesabı olduğunu doğrula
    if (auto_pay_wallet_id) {
      const wallet = (await db.select().from(walletsAccounts).where(eq(walletsAccounts.id, auto_pay_wallet_id)))[0];
      const walletBelongs = wallet && (
        wallet.family_id
          ? Boolean(familyId && wallet.family_id === familyId && (wallet.user_id === user.id || wallet.is_family_shared === 1 || !wallet.user_id))
          : wallet.user_id === user.id
      );
      if (!walletBelongs) {
        return NextResponse.json({ success: false, error: 'Seçilen otomatik ödeme hesabına erişim yetkiniz yok.' }, { status: 403 });
      }
      if (wallet.type === 'loan' || wallet.type === 'time_deposit') {
        return NextResponse.json({ success: false, error: 'Kredi veya vadeli mevduat hesabı otomatik fatura ödemesine bağlanamaz.' }, { status: 400 });
      }
      if (wallet.currency && wallet.currency !== 'TRY') {
        return NextResponse.json({ success: false, error: `Faturalar TRY cinsindendir; seçilen hesap (${wallet.currency}) uyumlu değil.` }, { status: 400 });
      }
    }

    let resolvedCategoryId: string | null = category_id || null;
    if (category_id && familyId) {
      resolvedCategoryId = resolveCategoryIdForFamily(familyId, category_id);
      let catRow = (await db.select().from(categories).where(and(eq(categories.id, resolvedCategoryId), eq(categories.family_id, familyId))))[0];
      if (!catRow && normalizeCategoryTemplateBaseId(category_id)) {
        await ensureFamilyCategories(familyId);
        catRow = (await db.select().from(categories).where(and(eq(categories.id, resolvedCategoryId), eq(categories.family_id, familyId))))[0];
      }
      if (!catRow) {
        return NextResponse.json({ success: false, error: 'Seçilen kategoriye erişim yetkiniz yok.' }, { status: 403 });
      }
    }

    const todayISO = getTodayTurkeyDate();
    const today = parseTurkeyCalendarDate(todayISO);
    const currentMonth = localYYYYMM(today);
    const now = new Date().toISOString();

    const updateFields: Partial<typeof recurringBills.$inferInsert> = {
      name: name.trim(),
      type: type || 'utility',
      billing_day: billing_day ? Number(billing_day) : null,
      due_day: Number(due_day),
      period: period || 'monthly',
      due_month: due_month ? Number(due_month) : null,
      amount: Number(amount) || 0,
      amount_type: amount_type === 'variable' ? 'variable' : 'fixed',
      is_auto_pay: is_auto_pay ? 1 : 0,
      auto_pay_wallet_id: auto_pay_wallet_id || null,
      category_id: resolvedCategoryId,
      notes: notes !== undefined ? (notes?.trim() || null) : undefined,
      status: status || 'active',
      updated_at: now
    };

    if (is_paid_current_period !== undefined) {
      updateFields.last_paid_month = is_paid_current_period ? currentMonth : null;
      updateFields.last_paid_date = is_paid_current_period ? todayISO : null;
    }

    await db.update(recurringBills)
      .set(updateFields)
      .where(eq(recurringBills.id, id));

    return NextResponse.json({
      success: true,
      message: `✅ ${name.trim()} başarıyla güncellendi!`
    });
  } catch (error: unknown) {
    console.error('Recurring bills PUT error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });

    const body = await req.json();
    const { id, action = 'mark_paid', create_transaction = false, wallet_id, amount } = body;

    if (!id) return NextResponse.json({ success: false, error: 'Fatura ID zorunludur.' }, { status: 400 });

    const familyId = user.family_id || (user.id ? `fam-${user.id}` : null);

    const bill = (await db.select().from(recurringBills).where(eq(recurringBills.id, id)))[0];
    if (!bill) return NextResponse.json({ success: false, error: 'Fatura bulunamadı.' }, { status: 404 });

    // BOLA Koruması: Faturanın bu aileye ait olduğunu doğrula
    const belongsToFamily = bill.family_id
      ? Boolean(familyId && bill.family_id === familyId)
      : bill.user_id === user.id;
    if (!belongsToFamily) {
      return NextResponse.json({ success: false, error: 'Bu faturaya erişim yetkiniz yok.' }, { status: 403 });
    }

    const todayISO = getTodayTurkeyDate();
    const today = parseTurkeyCalendarDate(todayISO);
    const schedule = calculateBillSchedule(bill, today);
    const targetPaidMonth = schedule.next_due_date.slice(0, 7) || localYYYYMM(today);
    const now = new Date().toISOString();

    if (action === 'mark_paid') {
      if (schedule.is_paid_this_month) {
        return NextResponse.json({ success: false, error: 'Bu dönem faturası zaten ödendi olarak işaretlenmiş.' }, { status: 400 });
      }

      const targetWalletId = wallet_id || bill.auto_pay_wallet_id;
      const rawPaymentAmount = amount !== undefined && amount !== null && amount !== '' ? Number(amount) : bill.amount;
      const paymentAmount = roundCurrency(rawPaymentAmount);
      if (create_transaction && targetWalletId && (!Number.isFinite(rawPaymentAmount) || paymentAmount < 0)) {
        return NextResponse.json({ success: false, error: 'Ödeme tutarı geçerli olmalıdır.' }, { status: 400 });
      }

      let finalPaidMonth = targetPaidMonth;

      // Atomik Veritabanı İşlemi (db.transaction + FOR UPDATE satır kilidi)
      await db.transaction(async (tx) => {
        const lockedBill = (await tx.select().from(recurringBills).where(eq(recurringBills.id, id)).for('update'))[0];
        if (!lockedBill) {
          throw new Error('NOT_FOUND: Fatura bulunamadı.');
        }
        const lockedSchedule = calculateBillSchedule(lockedBill, today);
        if (lockedSchedule.is_paid_this_month) {
          throw new Error('ALREADY_PAID: Bu dönem faturası zaten ödendi olarak işaretlenmiş.');
        }
        finalPaidMonth = lockedSchedule.next_due_date.slice(0, 7) || localYYYYMM(today);

        await tx.update(recurringBills)
          .set({
            last_paid_month: finalPaidMonth,
            last_paid_date: todayISO,
            updated_at: now
          })
          .where(eq(recurringBills.id, id));

        // Opsiyonel: Cüzdandan harcama olarak düş ve işlem kaydı oluştur
        if (create_transaction && targetWalletId && paymentAmount > 0) {
          const wallet = (await tx.select().from(walletsAccounts).where(eq(walletsAccounts.id, targetWalletId)).for('update'))[0];
          if (!wallet) {
            throw new Error('NOT_FOUND: Seçilen ödeme hesabı bulunamadı.');
          }
          if (wallet.is_active === 0) {
            throw new Error('INACTIVE: Arşivlenmiş veya pasif hesapla fatura ödemesi yapılamaz.');
          }

          // BOLA Koruması: Ödeme yapılan cüzdanın bu aileye ait olduğunu doğrula
          const walletBelongs = wallet.family_id
            ? Boolean(familyId && wallet.family_id === familyId)
            : wallet.user_id === user.id;
          if (!walletBelongs || (wallet.user_id !== user.id && wallet.is_family_shared !== 1 && !(!wallet.user_id && walletBelongs))) {
            throw new Error('FORBIDDEN: Seçilen ödeme hesabına erişim yetkiniz yok.');
          }
          if (wallet.type === 'loan' || wallet.type === 'time_deposit') {
            throw new Error('INVALID_WALLET: Kredi veya vadeli mevduat hesabıyla fatura ödemesi yapılamaz.');
          }
          if (wallet.currency && wallet.currency !== 'TRY') {
            throw new Error(`CURRENCY_MISMATCH: Faturalar TRY cinsindendir; ${wallet.currency} para birimli hesaptan doğrudan fatura ödenemez.`);
          }

          let newBalance: number;
          if (wallet.type === 'credit_card') {
            const availableLimit = Math.max(0, roundCurrency((wallet.credit_limit || 0) - wallet.balance));
            if (paymentAmount > availableLimit) {
              throw new Error(`LIMIT_EXCEEDED: Kredi kartı limiti aşıldı! Kullanılabilir limit: ${availableLimit.toLocaleString('tr-TR')} ₺`);
            }
            newBalance = roundCurrency(wallet.balance + paymentAmount);
          } else if (wallet.type === 'kmh') {
            const availableKMH = roundCurrency(wallet.balance + (wallet.overdraft_limit || 0));
            if (paymentAmount > availableKMH) {
              throw new Error(`LIMIT_EXCEEDED: KMH (Ek Hesap) limiti aşıldı! Kullanılabilir limit: ${availableKMH.toLocaleString('tr-TR')} ₺`);
            }
            newBalance = roundCurrency(wallet.balance - paymentAmount); // [K-06 Düzeltmesi]: KMH eksiye düşebilir
          } else {
            if (paymentAmount > wallet.balance) {
              throw new Error(`INSUFFICIENT_FUNDS: Yetersiz bakiye! Kullanılabilir bakiye: ${wallet.balance.toLocaleString('tr-TR')} ₺`);
            }
            newBalance = roundCurrency(wallet.balance - paymentAmount);
          }

          await tx.update(walletsAccounts)
            .set({ balance: newBalance, updated_at: now })
            .where(eq(walletsAccounts.id, targetWalletId));

          await tx.insert(transactions).values({
            id: `tx_bill_${crypto.randomUUID()}`,
            wallet_id: targetWalletId,
            category_id: lockedBill.category_id || null,
            user_id: user.id,
            family_id: familyId,
            merchant: `🧾 Fatura Ödemesi: ${lockedBill.name}`,
            amount: paymentAmount,
            currency: 'TRY',
            transaction_date: todayISO,
            notes: `${lockedBill.name} - ${finalPaidMonth} dönemi faturası ödendi${lockedBill.amount_type === 'variable' ? ' (Net Tutar)' : ''}`,
            is_installment: 0,
            is_verified: 1,
            is_family_shared: wallet.is_family_shared === 0 ? 0 : 1,
            created_at: now,
            updated_at: now,
            sync_status: 'synced',
            device_id: 'web-client'
          });
        }
      });

      return NextResponse.json({
        success: true,
        message: `✅ ${bill.name} faturası ${finalPaidMonth} dönemi için ödendi işaretlendi!`
      });
    } else if (action === 'unmark_paid') {
      await db.update(recurringBills)
        .set({
          last_paid_month: null,
          last_paid_date: null,
          updated_at: now
        })
        .where(eq(recurringBills.id, id));

      return NextResponse.json({
        success: true,
        message: `🔄 ${bill.name} ödeme durumu sıfırlandı.`
      });
    }

    return NextResponse.json({ success: false, error: 'Geçersiz işlem.' }, { status: 400 });
  } catch (error: unknown) {
    console.error('Recurring bills PATCH error:', error);
    const msg = getErrorMessage(error, 'Fatura ödeme işlemi sırasında hata oluştu.');
    if (msg.startsWith('NOT_FOUND:')) {
      return NextResponse.json({ success: false, error: msg.replace('NOT_FOUND: ', '') }, { status: 404 });
    }
    if (msg.startsWith('FORBIDDEN:')) {
      return NextResponse.json({ success: false, error: msg.replace('FORBIDDEN: ', '') }, { status: 403 });
    }
    if (
      msg.startsWith('LIMIT_EXCEEDED:') ||
      msg.startsWith('INSUFFICIENT_FUNDS:') ||
      msg.startsWith('INACTIVE:') ||
      msg.startsWith('ALREADY_PAID:') ||
      msg.startsWith('CURRENCY_MISMATCH:') ||
      msg.startsWith('INVALID_WALLET:')
    ) {
      return NextResponse.json({ success: false, error: msg.replace(/^[A-Z_]+: /, '') }, { status: 400 });
    }
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });

    const { searchParams } = new URL(req.url, 'http://localhost');
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ success: false, error: 'Fatura ID zorunludur.' }, { status: 400 });

    const familyId = user.family_id || (user.id ? `fam-${user.id}` : null);

    // BOLA Koruması: Faturanın varlığını ve silme yetkisini doğrula
    const bill = (await db.select().from(recurringBills).where(eq(recurringBills.id, id)))[0];
    if (!bill) return NextResponse.json({ success: false, error: 'Fatura bulunamadı.' }, { status: 404 });

    const belongsToFamily = bill.family_id
      ? Boolean(familyId && bill.family_id === familyId)
      : bill.user_id === user.id;
    const isOwner = bill.user_id === user.id;
    const isLeader = belongsToFamily && (user.is_master_account === 1 || user.role === 'admin');

    if (!belongsToFamily || (!isOwner && !isLeader)) {
      return NextResponse.json({ success: false, error: 'Bu faturayı silme yetkiniz yok.' }, { status: 403 });
    }

    await db.delete(recurringBills).where(eq(recurringBills.id, id));

    return NextResponse.json({ success: true, message: 'Fatura/Abonelik kaydı silindi.' });
  } catch (error: unknown) {
    console.error('Recurring bills DELETE error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
