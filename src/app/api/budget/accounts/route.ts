import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { walletsAccounts, transactions, familyMembers } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import { addMonthsSafe, addMonthsDate, parseLocalYYYYMMDD } from '@/lib/bill-schedule';
import { getTodayTurkeyDate, parseTurkeyCalendarDate } from '@/lib/date-utils';
import { roundCurrency } from '@/lib/financial-utils';

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    const body = await req.json();
    const {
      id, name, type, balance, credit_limit, cutoff_day, due_day, currency,
      loan_original_amount, loan_total_repayment, monthly_installment_amount, total_installments,
      paid_installments, loan_mode, loan_category, loan_upfront_fee,
      first_installment_date, deposited_account_id,
      maturity_date, interest_rate, interest_type,
      interest_rate_contractual, interest_rate_late, min_payment_percent, overdraft_limit,
      owner_user_id, is_family_shared
    } = body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return NextResponse.json({ success: false, error: 'Hesap adı zorunludur.' }, { status: 400 });
    }

    const userId = user.id;
    const familyId = user.family_id || (user.id ? `fam-${user.id}` : null);

    // owner_user_id verilmişse aynı aileye ait olduğunu doğrula
    if (
      owner_user_id !== undefined &&
      owner_user_id !== 'joint' &&
      owner_user_id !== null &&
      owner_user_id !== '' &&
      owner_user_id !== userId
    ) {
      const targetMember = familyId
        ? (await db.select().from(familyMembers).where(
            and(eq(familyMembers.family_id, familyId), eq(familyMembers.user_id, owner_user_id))
          ))[0]
        : null;
      if (!targetMember) {
        return NextResponse.json({ success: false, error: 'Seçilen hesap sahibi ailenize ait değil.' }, { status: 403 });
      }
    }

    const now = new Date();
    const nowISO = now.toISOString();
    const todayTurkeyStr = getTodayTurkeyDate(now);
    const todayTr = parseTurkeyCalendarDate(todayTurkeyStr);

    if (id) {
      // Güncelleme öncesi BOLA yetki kontrolü
      const existingAcc = (await db.select().from(walletsAccounts).where(eq(walletsAccounts.id, id)))[0];
      if (!existingAcc) {
        return NextResponse.json({ success: false, error: 'Hesap bulunamadı.' }, { status: 404 });
      }

      const belongsToFamily = existingAcc.family_id
        ? Boolean(familyId && existingAcc.family_id === familyId)
        : existingAcc.user_id === userId;
      if (!belongsToFamily) {
        return NextResponse.json({ success: false, error: 'Bu hesaba erişim yetkiniz yok.' }, { status: 403 });
      }

      const isSharedOrJoint = existingAcc.is_family_shared === 1 || !existingAcc.user_id;
      const canEdit =
        existingAcc.user_id === userId ||
        (belongsToFamily && isSharedOrJoint && (user.is_master_account === 1 || user.role === 'admin')) ||
        !existingAcc.user_id;
      if (!canEdit) {
        return NextResponse.json({ 
          success: false, 
          error: 'Yetkisiz İşlem: Başka bir aile üyesine ait kişisel hesabı yalnızca hesap sahibi düzenleyebilir.' 
        }, { status: 403 });
      }

      // Belirlenen sahip (owner_user_id verilmişse güncelle, verilmemişse mevcut olanı koru)
      let targetUserId = existingAcc.user_id;
      if (owner_user_id !== undefined) {
        targetUserId = (owner_user_id === 'joint' || owner_user_id === null || owner_user_id === '') ? null : owner_user_id;
      }

      // Belirlenen aile paylaşımı (is_family_shared verilmişse güncelle, verilmemişse mevcut olanı koru)
      let targetIsShared = existingAcc.is_family_shared;
      if (is_family_shared !== undefined) {
        targetIsShared = (is_family_shared === true || is_family_shared === 1 || targetUserId === null) ? 1 : 0;
      }

      // Güncelle (mevcut kredi alanlarını kaybetmeden)
      const isLoanUpdate = type === 'loan' || existingAcc.type === 'loan';
      const resolvedInterestType =
        typeof loan_category === 'string' && ['consumer', 'vehicle', 'mortgage'].includes(loan_category)
          ? loan_category
          : interest_type !== undefined
            ? interest_type || null
            : existingAcc.interest_type;
      const resolvedInterestRate =
        interest_rate !== undefined && interest_rate !== null && interest_rate !== '' && Number.isFinite(Number(interest_rate))
          ? Number(interest_rate)
          : isLoanUpdate
            ? existingAcc.interest_rate
            : null;
      const resolvedBalance =
        balance !== undefined && balance !== null && balance !== '' && Number.isFinite(Number(balance))
          ? roundCurrency(Number(balance))
          : isLoanUpdate
            ? roundCurrency(Number(existingAcc.balance) || 0)
            : 0;

      await db.update(walletsAccounts)
        .set({
          name: name.trim(),
          type: existingAcc.type || type,
          balance: resolvedBalance,
          credit_limit: credit_limit !== undefined && credit_limit !== null ? Number(credit_limit) : existingAcc.credit_limit,
          cutoff_day: cutoff_day ? Number(cutoff_day) : (isLoanUpdate ? existingAcc.cutoff_day : null),
          due_day: due_day ? Number(due_day) : (isLoanUpdate ? existingAcc.due_day : null),
          currency: currency || existingAcc.currency || 'TRY',
          updated_at: nowISO,
          maturity_date: maturity_date !== undefined ? (maturity_date || null) : existingAcc.maturity_date,
          interest_rate: resolvedInterestRate,
          interest_type: resolvedInterestType,
          ...(isLoanUpdate ? {
            loan_original_amount:
              loan_original_amount !== undefined && Number(loan_original_amount) > 0
                ? Number(loan_original_amount)
                : existingAcc.loan_original_amount,
            loan_total_repayment:
              loan_total_repayment !== undefined && Number(loan_total_repayment) > 0
                ? Number(loan_total_repayment)
                : existingAcc.loan_total_repayment,
            monthly_installment_amount:
              monthly_installment_amount !== undefined && Number(monthly_installment_amount) > 0
                ? Number(monthly_installment_amount)
                : existingAcc.monthly_installment_amount,
            total_installments:
              total_installments !== undefined && Number(total_installments) > 0
                ? Math.round(Number(total_installments))
                : existingAcc.total_installments,
            first_installment_date:
              first_installment_date !== undefined && first_installment_date
                ? first_installment_date
                : existingAcc.first_installment_date
          } : {}),
          interest_rate_contractual: interest_rate_contractual ? Number(interest_rate_contractual) : (existingAcc.interest_rate_contractual ?? 0),
          interest_rate_late: interest_rate_late ? Number(interest_rate_late) : (existingAcc.interest_rate_late ?? 0),
          min_payment_percent: min_payment_percent ? Number(min_payment_percent) : (existingAcc.min_payment_percent ?? 20),
          overdraft_limit: overdraft_limit ? Number(overdraft_limit) : (existingAcc.overdraft_limit ?? 0),
          user_id: targetUserId,
          is_family_shared: targetIsShared
        })
        .where(eq(walletsAccounts.id, id));

      return NextResponse.json({ success: true, message: 'Hesap başarıyla güncellendi.' });
    } else {
      // Yeni veya Devam Eden Kredi Hesabı Ekleme Mantığı
      if (type === 'loan') {
        if ((currency || 'TRY') === 'GOLD') {
          return NextResponse.json(
            { success: false, error: 'Kredi hesapları için Altın para birimi desteklenmemektedir.' },
            { status: 400 }
          );
        }
        const isExistingLoan = loan_mode === 'existing';
        const origAmt = Number(loan_original_amount) || 0;
        const upfrontFee = isExistingLoan ? 0 : Math.max(0, Number(loan_upfront_fee) || 0);
        if (!isExistingLoan && upfrontFee > 0 && upfrontFee >= origAmt) {
          return NextResponse.json(
            { success: false, error: 'Masraf / sigorta tutarı çekilen anaparadan küçük olmalıdır.' },
            { status: 400 }
          );
        }
        const countInst = Math.max(1, Math.min(360, parseInt(String(total_installments || 1), 10) || 1));
        const rawPaid = isExistingLoan ? Math.max(0, parseInt(String(paid_installments || 0), 10) || 0) : 0;

        if (isExistingLoan && rawPaid >= countInst) {
          return NextResponse.json(
            { success: false, error: 'Ödenen taksit sayısı toplam vadeden küçük olmalıdır.' },
            { status: 400 }
          );
        }

        const remainingInst = countInst - rawPaid;
        const totalRepay = Number(loan_total_repayment) || origAmt;
        const explicitMonthly = Number(monthly_installment_amount);
        const monthlyInst =
          Number.isFinite(explicitMonthly) && explicitMonthly > 0
            ? Math.round(explicitMonthly * 100) / 100
            : Math.round((totalRepay / countInst) * 100) / 100;

        const remainingDebt = isExistingLoan
          ? (balance !== undefined && Number(balance) > 0
              ? Math.round(Number(balance) * 100) / 100
              : Math.round(monthlyInst * remainingInst * 100) / 100)
          : totalRepay;

        const baseMonthly = Math.floor((remainingDebt / remainingInst) * 100) / 100;
        const remainder = Math.round((remainingDebt - (baseMonthly * remainingInst)) * 100) / 100;
        const firstDate = first_installment_date || addMonthsSafe(todayTr, 1, 15);
        const dueDayNum = parseInt(firstDate.split('-')[2] || '15', 10);

        const resolvedLoanCategory =
          typeof loan_category === 'string' && ['consumer', 'vehicle', 'mortgage'].includes(loan_category)
            ? loan_category
            : typeof interest_type === 'string' && ['consumer', 'vehicle', 'mortgage'].includes(interest_type)
              ? interest_type
              : 'consumer';
        const resolvedInterestRate =
          interest_rate !== undefined && interest_rate !== null && interest_rate !== '' && Number.isFinite(Number(interest_rate))
            ? Number(interest_rate)
            : null;

        const effectiveDepositAccId = isExistingLoan
          ? null
          : (typeof deposited_account_id === 'string' && deposited_account_id.trim() ? deposited_account_id.trim() : null);

        const newLoanId = `loan-${crypto.randomUUID()}`;

        const targetUserId = owner_user_id !== undefined
          ? (owner_user_id === 'joint' || owner_user_id === null || owner_user_id === '' ? null : owner_user_id)
          : userId;
        const targetIsShared = is_family_shared !== undefined
          ? (is_family_shared === true || is_family_shared === 1 || targetUserId === null ? 1 : 0)
          : 1;

        // BOLA: Yalnızca yeni kredide ve aktarım hesabı seçildiyse vadesiz hesabı doğrula
        let bankAcc: typeof walletsAccounts.$inferSelect | undefined;
        if (effectiveDepositAccId && origAmt > 0) {
          bankAcc = (await db.select().from(walletsAccounts).where(eq(walletsAccounts.id, effectiveDepositAccId)))[0];
          if (!bankAcc) {
            return NextResponse.json({ success: false, error: 'Kredi anaparasının aktarılacağı hesap bulunamadı.' }, { status: 404 });
          }
          if (bankAcc.is_active === 0) {
            return NextResponse.json({ success: false, error: 'Arşivlenmiş veya pasif hesaba kredi anaparası aktarılamaz.' }, { status: 400 });
          }
          if (bankAcc.type === 'credit_card' || bankAcc.type === 'loan') {
            return NextResponse.json({ success: false, error: 'Kredi anaparası yalnızca nakit veya vadesiz banka hesabına aktarılabilir.' }, { status: 400 });
          }
          const bankBelongs = bankAcc.family_id
            ? Boolean(familyId && bankAcc.family_id === familyId)
            : bankAcc.user_id === userId;
          const canUseBank = bankAcc.user_id === userId || (bankBelongs && (bankAcc.is_family_shared === 1 || !bankAcc.user_id));
          if (!bankBelongs || !canUseBank) {
            return NextResponse.json({ success: false, error: 'Seçilen aktarım hesabına yetkiniz yok.' }, { status: 403 });
          }
          if (bankAcc.currency && bankAcc.currency !== (currency || 'TRY')) {
            return NextResponse.json({
              success: false,
              error: `Para birimi uyuşmazlığı: Aktarım hesabı (${bankAcc.currency}), Kredi (${currency || 'TRY'}).`
            }, { status: 400 });
          }
        }

        // Atomik Veritabanı İşlemi (db.transaction)
        await db.transaction(async (tx) => {
          await tx.insert(walletsAccounts).values({
            id: newLoanId,
            name: name.trim(),
            type: 'loan',
            balance: remainingDebt, // Yalnızca kalan borç yükü
            credit_limit: totalRepay,
            due_day: dueDayNum,
            loan_original_amount: origAmt,
            loan_total_repayment: totalRepay,
            monthly_installment_amount: monthlyInst,
            total_installments: countInst,
            first_installment_date: firstDate,
            deposited_account_id: effectiveDepositAccId,
            interest_rate: resolvedInterestRate,
            interest_type: resolvedLoanCategory,
            currency: currency || 'TRY',
            is_active: 1,
            is_family_shared: targetIsShared,
            user_id: targetUserId,
            family_id: familyId,
            created_at: nowISO,
            updated_at: nowISO
          });

          // 1. Yalnızca yeni kredide ve aktarım seçiliyse net nakit anaparayı vadesiz hesaba yatır
          if (effectiveDepositAccId && origAmt > 0) {
            const netDisbursedAmt = roundCurrency(Math.max(0, origAmt - upfrontFee));
            const [lockedBankAcc] = await tx.select().from(walletsAccounts).where(eq(walletsAccounts.id, effectiveDepositAccId)).for('update');
            if (lockedBankAcc) {
              await tx.update(walletsAccounts)
                .set({ balance: roundCurrency((Number(lockedBankAcc.balance) || 0) + netDisbursedAmt), updated_at: nowISO })
                .where(eq(walletsAccounts.id, effectiveDepositAccId));

              const depositNotes = upfrontFee > 0
                ? `${name.trim()} çekilen net kredi anaparası (Anapara: ${origAmt.toLocaleString('tr-TR')}, Masraf/Sigorta: ${upfrontFee.toLocaleString('tr-TR')}) [to_wallet:${newLoanId}]`
                : `${name.trim()} çekilen nakit anapara girişi [to_wallet:${newLoanId}]`;

              // Nakit Giriş İşlemi
              await tx.insert(transactions).values({
                id: `tx-loan-dep-${crypto.randomUUID()}`,
                wallet_id: effectiveDepositAccId,
                merchant: `🏛️ Kredi Çekim Anaparası (${name.trim()})`,
                amount: netDisbursedAmt,
                currency: currency || 'TRY',
                transaction_date: todayTurkeyStr,
                notes: depositNotes,
                is_installment: 0,
                installment_number: 1,
                total_installments: 1,
                is_verified: 1,
                is_family_shared: lockedBankAcc.is_family_shared === 0 ? 0 : targetIsShared,
                user_id: userId,
                family_id: familyId,
                created_at: nowISO,
                updated_at: nowISO,
                sync_status: 'synced',
                device_id: 'web-client'
              });
            }
          }

          // 2. Yalnızca kalan taksit planlarının transactions Tablosuna İşlenmesi (kuruş artığı ilk kalan taksitte)
          const instBaseDate = parseLocalYYYYMMDD(firstDate) || addMonthsDate(todayTr, 1, 15);
          for (let i = 0; i < remainingInst; i++) {
            const instNumber = rawPaid + i + 1;
            const instDateStr = addMonthsSafe(instBaseDate, i);
            const instAmount = i === 0 ? Math.round((baseMonthly + remainder) * 100) / 100 : baseMonthly;

            await tx.insert(transactions).values({
              id: `tx-${newLoanId}-${instNumber}`,
              wallet_id: newLoanId,
              merchant: `🏦 ${name.trim()} (${instNumber}/${countInst}. Taksit)`,
              amount: instAmount,
              currency: currency || 'TRY',
              transaction_date: instDateStr,
              notes: `${name.trim()} kredi geri ödeme taksiti`,
              is_installment: 1,
              installment_number: instNumber,
              total_installments: countInst,
              parent_transaction_id: newLoanId,
              is_verified: 1,
              is_family_shared: targetIsShared,
              user_id: targetUserId,
              family_id: familyId,
              created_at: nowISO,
              updated_at: nowISO,
              sync_status: 'synced',
              device_id: 'web-client'
            });
          }
        });

        const currencyCode = currency || 'TRY';
        const netDisbursedAmt = roundCurrency(Math.max(0, origAmt - upfrontFee));
        const successMsg = isExistingLoan
          ? `Devam eden kredi kaydedildi! Banka hesabına nakit girişi yapılmadı; kalan ${remainingInst}/${countInst} taksit (${remainingDebt.toLocaleString('tr-TR')} ${currencyCode}) planlandı.`
          : effectiveDepositAccId && origAmt > 0
            ? upfrontFee > 0
              ? `Kredi başarıyla eklendi! ${netDisbursedAmt.toLocaleString('tr-TR')} ${currencyCode} net nakit hesabınıza aktarıldı (${upfrontFee.toLocaleString('tr-TR')} ${currencyCode} masraf/sigorta düşüldü), ${countInst} taksit planlandı.`
              : `Kredi başarıyla eklendi! ${origAmt.toLocaleString('tr-TR')} ${currencyCode} nakit hesabınıza aktarıldı, ${countInst} taksit planlandı.`
            : `Kredi başarıyla eklendi! ${countInst} taksit planlandı (hesaba aktarım yapılmadı).`;

        return NextResponse.json({
          success: true,
          message: successMsg
        });
      }

      if (type === 'time_deposit') {
        const principal = Number(balance) || 0;
        if (!Number.isFinite(principal) || principal <= 0) {
          return NextResponse.json({ success: false, error: 'Mevduat anaparası sıfır veya negatif olamaz.' }, { status: 400 });
        }

        if (deposited_account_id) {
          const bankAcc = (await db.select().from(walletsAccounts).where(eq(walletsAccounts.id, deposited_account_id)))[0];
          if (!bankAcc) {
            return NextResponse.json({ success: false, error: 'Mevduat anaparasının aktarılacağı kaynak hesap bulunamadı.' }, { status: 404 });
          }
          if (bankAcc.is_active === 0) {
            return NextResponse.json({ success: false, error: 'Arşivlenmiş veya pasif hesaptan vadeli mevduat açılamaz.' }, { status: 400 });
          }
          if (bankAcc.type === 'credit_card' || bankAcc.type === 'loan') {
            return NextResponse.json({ success: false, error: 'Kredi kartı veya kredi hesabından vadeli mevduat açılamaz.' }, { status: 400 });
          }
          const bankBelongs = bankAcc.family_id
            ? Boolean(familyId && bankAcc.family_id === familyId)
            : bankAcc.user_id === userId;
          const canUseBank = bankAcc.user_id === userId || (bankBelongs && (bankAcc.is_family_shared === 1 || !bankAcc.user_id));
          if (!bankBelongs || !canUseBank) {
            return NextResponse.json({ success: false, error: 'Seçilen kaynak hesaba yetkiniz yok.' }, { status: 403 });
          }
          if (bankAcc.currency !== (currency || 'TRY')) {
            return NextResponse.json({ 
              success: false, 
              error: `Para birimi uyuşmazlığı: Kaynak hesap (${bankAcc.currency}), Vadeli mevduat (${currency || 'TRY'}).` 
            }, { status: 400 });
          }
        }

        const targetUserId = owner_user_id !== undefined
          ? (owner_user_id === 'joint' || owner_user_id === null || owner_user_id === '' ? null : owner_user_id)
          : userId;
        const targetIsShared = is_family_shared !== undefined
          ? (is_family_shared === true || is_family_shared === 1 || targetUserId === null ? 1 : 0)
          : 1;

        const newId = `acc-${crypto.randomUUID()}`;

        // Atomik Veritabanı İşlemi (db.transaction)
        await db.transaction(async (tx) => {
          if (deposited_account_id && principal > 0) {
            const [lockedBankAcc] = await tx.select().from(walletsAccounts).where(eq(walletsAccounts.id, deposited_account_id)).for('update');
            if (!lockedBankAcc) {
              throw new Error('NOT_FOUND: Kaynak hesap bulunamadı.');
            }

            const availableBalance = lockedBankAcc.type === 'kmh'
              ? (Number(lockedBankAcc.balance) || 0) + (Number(lockedBankAcc.overdraft_limit) || 0)
              : (Number(lockedBankAcc.balance) || 0);

            if (availableBalance < principal) {
              throw new Error(`INSUFFICIENT_FUNDS: Kaynak hesapta yetersiz bakiye! Kullanılabilir: ${availableBalance.toLocaleString('tr-TR')} ${lockedBankAcc.currency}, Talep edilen: ${principal.toLocaleString('tr-TR')} ${currency || 'TRY'}`);
            }

            await tx.update(walletsAccounts)
              .set({ balance: roundCurrency((Number(lockedBankAcc.balance) || 0) - principal), updated_at: nowISO })
              .where(eq(walletsAccounts.id, deposited_account_id));

            // Nakit Çıkış İşlemi - Pozitif tutar (virman)
            await tx.insert(transactions).values({
              id: `tx-deposit-out-${crypto.randomUUID()}`,
              wallet_id: deposited_account_id,
              merchant: `🏛️ Vadeli Mevduat Açılışı (${name.trim()})`,
              amount: principal,
              currency: currency || 'TRY',
              transaction_date: todayTurkeyStr,
              notes: `${name.trim()} vadeli hesabı için fon aktarımı [to_wallet:${newId}]`,
              is_installment: 0,
              installment_number: 1,
              total_installments: 1,
              is_verified: 1,
              is_family_shared: lockedBankAcc.is_family_shared === 0 ? 0 : targetIsShared,
              user_id: userId,
              family_id: familyId,
              created_at: nowISO,
              updated_at: nowISO,
              sync_status: 'synced',
              device_id: 'web-client'
            });
          }

          await tx.insert(walletsAccounts).values({
            id: newId,
            name: name.trim(),
            type: 'time_deposit',
            balance: principal,
            currency: currency || 'TRY',
            deposited_account_id: deposited_account_id || null,
            maturity_date: maturity_date || null,
            interest_rate: interest_rate ? Number(interest_rate) : null,
            interest_type: interest_type || 'simple',
            is_active: 1,
            is_family_shared: targetIsShared,
            user_id: targetUserId,
            family_id: familyId,
            created_at: nowISO,
            updated_at: nowISO
          });
        });

        return NextResponse.json({
          success: true,
          message: `Vadeli mevduat hesabı başarıyla açıldı! ${principal.toLocaleString('tr-TR')} ${currency} kaynak hesaptan aktarıldı.`
        });
      }

      // Standart Hesap/Cüzdan/Kart/KMH Ekle
      const targetUserId = owner_user_id !== undefined
        ? (owner_user_id === 'joint' || owner_user_id === null || owner_user_id === '' ? null : owner_user_id)
        : userId;
      const targetIsShared = is_family_shared !== undefined
        ? (is_family_shared === true || is_family_shared === 1 || targetUserId === null ? 1 : 0)
        : 1;

      const newId = `acc-${crypto.randomUUID()}`;
      await db.insert(walletsAccounts).values({
        id: newId,
        name: name.trim(),
        type,
        balance: roundCurrency(Number(balance) || 0),
        credit_limit: credit_limit ? Number(credit_limit) : null,
        cutoff_day: cutoff_day ? Number(cutoff_day) : null,
        due_day: due_day ? Number(due_day) : null,
        currency: currency || 'TRY',
        interest_rate_contractual: interest_rate_contractual ? Number(interest_rate_contractual) : 0,
        interest_rate_late: interest_rate_late ? Number(interest_rate_late) : 0,
        min_payment_percent: min_payment_percent ? Number(min_payment_percent) : 20,
        overdraft_limit: overdraft_limit ? Number(overdraft_limit) : 0,
        is_active: 1,
        is_family_shared: targetIsShared,
        user_id: targetUserId,
        family_id: familyId,
        created_at: nowISO,
        updated_at: nowISO
      });

      return NextResponse.json({ success: true, message: 'Yeni hesap başarıyla eklendi!' });
    }
  } catch (error: unknown) {
    console.error('Account API Error:', error);
    const msg = getErrorMessage(error, 'Hesap işlemi sırasında hata oluştu.');
    if (msg.startsWith('NOT_FOUND:')) {
      return NextResponse.json({ success: false, error: msg.replace('NOT_FOUND: ', '') }, { status: 404 });
    }
    if (msg.startsWith('INSUFFICIENT_FUNDS:')) {
      return NextResponse.json({ success: false, error: msg.replace('INSUFFICIENT_FUNDS: ', '') }, { status: 400 });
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

    if (!id) {
      return NextResponse.json({ success: false, error: 'Hesap ID zorunludur.' }, { status: 400 });
    }

    const acc = (await db.select().from(walletsAccounts).where(eq(walletsAccounts.id, id)))[0];
    if (!acc) {
      return NextResponse.json({ success: false, error: 'Hesap bulunamadı.' }, { status: 404 });
    }

    const familyId = user.family_id || (user.id ? `fam-${user.id}` : null);
    const belongsToFamily = acc.family_id
      ? Boolean(familyId && acc.family_id === familyId)
      : acc.user_id === user.id;
    if (!belongsToFamily) {
      return NextResponse.json({ success: false, error: 'Bu hesaba erişim yetkiniz yok.' }, { status: 403 });
    }

    const isSharedOrJoint = acc.is_family_shared === 1 || !acc.user_id;
    const canDelete =
      acc.user_id === user.id ||
      (belongsToFamily && isSharedOrJoint && (user.is_master_account === 1 || user.role === 'admin'));
    if (!canDelete) {
      return NextResponse.json({ 
        success: false, 
        error: 'Yetkisiz İşlem: Başka bir aile üyesine ait kişisel hesabı yalnızca hesap sahibi silebilir.' 
      }, { status: 403 });
    }

    // Hesabı güvenle deaktif et / arşivle (Geçmiş işlem kayıtlarının FK bütünlüğünü korumak için)
    await db.update(walletsAccounts)
      .set({ 
        is_active: 0, 
        updated_at: new Date().toISOString() 
      })
      .where(eq(walletsAccounts.id, id));

    return NextResponse.json({ success: true, message: 'Hesap başarıyla silindi.' });
  } catch (error: unknown) {
    console.error('Delete Account API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
