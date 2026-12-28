import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { walletsAccounts, transactions } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import { getTodayTurkeyDate, toTurkeyDay, diffTurkeyCalendarDays } from '@/lib/date-utils';
import { roundCurrency } from '@/lib/financial-utils';

export async function GET(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url, 'http://localhost');
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Hesap ID zorunludur.' }, { status: 400 });
    }

    const account = (await db.select().from(walletsAccounts).where(eq(walletsAccounts.id, id)))[0];
    if (!account || account.type !== 'time_deposit') {
      return NextResponse.json({ success: false, error: 'Vadeli mevduat hesabı bulunamadı.' }, { status: 404 });
    }

    // BOLA / IDOR Koruması: Hesabın kullanıcıya veya ailesine ait olduğunu doğrula
    const familyId = user.family_id || (user.id ? `fam-${user.id}` : null);
    const belongsToFamily = account.family_id
      ? Boolean(familyId && account.family_id === familyId)
      : account.user_id === user.id;
    const isOwner = account.user_id === user.id;
    const isShared = belongsToFamily && (account.is_family_shared === 1 || !account.user_id);

    if (!belongsToFamily || (!isOwner && !isShared)) {
      return NextResponse.json({ success: false, error: 'Bu hesaba erişim yetkiniz yok.' }, { status: 403 });
    }

    // Faiz hesaplama (Europe/Istanbul takvim günü bazlı, UTC kaymasız)
    const principal = account.balance || 0;
    const rate = account.interest_rate || 0;
    const todayTurkeyStr = getTodayTurkeyDate();
    const createdDay = toTurkeyDay(account.created_at) || todayTurkeyStr;
    const maturityDay = account.maturity_date
      ? (toTurkeyDay(account.maturity_date) || account.maturity_date.slice(0, 10))
      : todayTurkeyStr;

    // Gün sayısı
    const totalDays = Math.max(1, diffTurkeyCalendarDays(maturityDay, createdDay) ?? 1);
    const rawElapsedDays = diffTurkeyCalendarDays(todayTurkeyStr, createdDay) ?? 0;
    const elapsedDays = Math.max(0, Math.min(totalDays, rawElapsedDays));
    const remainingDays = Math.max(0, totalDays - elapsedDays);
    const isMatured = (diffTurkeyCalendarDays(maturityDay, todayTurkeyStr) ?? 0) <= 0;

    // Basit günlük faiz formülü: Anapara * (Faiz / 100) * (Gün / 365) * (1 - Stopaj)
    // Standart stopaj: %7.5
    const grossInterest = principal * (rate / 100) * (totalDays / 365);
    const taxAmount = grossInterest * 0.075;
    const netInterest = grossInterest - taxAmount;

    // Şu ana kadar biriken faiz
    const accruedGross = principal * (rate / 100) * (elapsedDays / 365);
    const accruedNet = accruedGross * 0.925;

    return NextResponse.json({
      success: true,
      data: {
        account,
        calculations: {
          principal,
          rate,
          totalDays,
          elapsedDays,
          remainingDays,
          grossInterest,
          netInterest,
          accruedNet,
          maturityAmount: roundCurrency(principal + netInterest),
          isMatured
        },
        // Modal uyumluluğu için düzleştirilmiş (flattened) alanlar
        id: account.id,
        name: account.name,
        principal,
        currency: account.currency || 'TRY',
        interest_rate: account.interest_rate || 0,
        days: totalDays,
        created_at: account.created_at,
        maturity_date: account.maturity_date,
        calculatedInterest: Math.round(netInterest * 100) / 100,
        deposited_account_id: account.deposited_account_id
      }
    });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }

    const body = await req.json();
    const { accountId, targetAccountId, actualInterestEarned, closeNotes } = body;

    if (!accountId || !targetAccountId) {
      return NextResponse.json({ success: false, error: 'Hesap ID ve Hedef Hesap ID zorunludur.' }, { status: 400 });
    }

    const familyId = user.family_id || (user.id ? `fam-${user.id}` : null);

    const depositAcc = (await db.select().from(walletsAccounts).where(eq(walletsAccounts.id, accountId)))[0];
    if (!depositAcc || depositAcc.type !== 'time_deposit') {
      return NextResponse.json({ success: false, error: 'Vadeli mevduat hesabı bulunamadı.' }, { status: 404 });
    }

    if (depositAcc.is_active === 0) {
      return NextResponse.json({ success: false, error: 'Bu vadeli hesap zaten kapatılmış.' }, { status: 400 });
    }

    // BOLA: Vadeli hesabın bu aileye/kullanıcıya ait olduğunu doğrula (kişisel vadeli hesabı yalnızca sahibi kapatabilir)
    const depositBelongs = depositAcc.family_id
      ? Boolean(familyId && depositAcc.family_id === familyId)
      : depositAcc.user_id === user.id;
    const isSharedOrJoint = depositAcc.is_family_shared === 1 || !depositAcc.user_id;
    const canCloseDeposit =
      depositAcc.user_id === user.id ||
      (depositBelongs && isSharedOrJoint && (user.is_master_account === 1 || user.role === 'admin'));
    if (!depositBelongs || !canCloseDeposit) {
      return NextResponse.json({ success: false, error: 'Bu vadeli hesabı kapatma yetkiniz yok.' }, { status: 403 });
    }

    if (targetAccountId === accountId) {
      return NextResponse.json({ success: false, error: 'Hedef hesap kapatılan vadeli mevduat hesabıyla aynı olamaz.' }, { status: 400 });
    }

    const targetAcc = (await db.select().from(walletsAccounts).where(eq(walletsAccounts.id, targetAccountId)))[0];
    if (!targetAcc) {
      return NextResponse.json({ success: false, error: 'Hedef vadesiz hesap bulunamadı.' }, { status: 404 });
    }
    if (targetAcc.is_active === 0) {
      return NextResponse.json({ success: false, error: 'Arşivlenmiş veya pasif hesaba aktarım yapılamaz.' }, { status: 400 });
    }
    if (targetAcc.type === 'credit_card' || targetAcc.type === 'loan' || targetAcc.type === 'time_deposit') {
      return NextResponse.json({ success: false, error: 'Vadeli mevduat kapanış tutarı yalnızca vadesiz banka, nakit veya KMH hesabına aktarılabilir.' }, { status: 400 });
    }

    if (depositAcc.currency !== targetAcc.currency) {
      return NextResponse.json({ 
        success: false, 
        error: `Para birimi uyuşmazlığı: Vadeli hesap (${depositAcc.currency}) ile hedef hesap (${targetAcc.currency}) aynı para biriminde olmalıdır.` 
      }, { status: 400 });
    }

    // BOLA: Hedef hesabın aynı aileye/kullanıcıya ait olduğunu doğrula
    const targetBelongs = targetAcc.family_id
      ? Boolean(familyId && targetAcc.family_id === familyId)
      : targetAcc.user_id === user.id;
    if (!targetBelongs || (targetAcc.user_id !== user.id && targetAcc.is_family_shared !== 1 && !(!targetAcc.user_id && targetBelongs))) {
      return NextResponse.json({ success: false, error: 'Hedef hesaba aktarım yetkiniz yok.' }, { status: 403 });
    }

    const principal = Number(depositAcc.balance) || 0;
    const interest = actualInterestEarned !== undefined && actualInterestEarned !== null && actualInterestEarned !== ''
      ? Number(actualInterestEarned)
      : 0;

    if (!Number.isFinite(interest) || interest < 0) {
      return NextResponse.json({ success: false, error: 'Faiz getirisi geçerli ve 0 veya pozitif olmalıdır.' }, { status: 400 });
    }

    const now = new Date();
    const nowISO = now.toISOString();
    const todayTurkeyStr = getTodayTurkeyDate(now);

    // Mantıksız veya hileli faiz girişlerini önleme tavanı (maksimum faiz koruması)
    if (depositAcc.interest_rate && principal > 0) {
      const createdDay = toTurkeyDay(depositAcc.created_at) || todayTurkeyStr;
      const daysElapsed = Math.max(1, (diffTurkeyCalendarDays(todayTurkeyStr, createdDay) ?? 0) + 30);
      const theoreticalMaxInterest = (principal * (Number(depositAcc.interest_rate) / 100) * (daysElapsed / 365)) * 2;
      if (interest > theoreticalMaxInterest) {
        return NextResponse.json({ 
          success: false, 
          error: `Girilen faiz tutarı (${interest.toLocaleString('tr-TR')}), hesaba göre olası azami getirinin (${Math.round(theoreticalMaxInterest).toLocaleString('tr-TR')}) üzerindedir.` 
        }, { status: 400 });
      }
    }

    const totalReturn = roundCurrency(principal + interest);

    let finalPrincipal = principal;
    let finalTotalReturn = totalReturn;
    const txShared = (depositAcc.is_family_shared === 0 || targetAcc.is_family_shared === 0) ? 0 : 1;

    await db.transaction(async (tx) => {
      const [lockedDeposit] = await tx.select().from(walletsAccounts).where(eq(walletsAccounts.id, accountId)).for('update');
      if (!lockedDeposit || lockedDeposit.is_active === 0) {
        throw new Error('Bu vadeli hesap zaten kapatılmış veya mevcut değil.');
      }

      const [lockedTarget] = await tx.select().from(walletsAccounts).where(eq(walletsAccounts.id, targetAccountId)).for('update');
      if (!lockedTarget) {
        throw new Error('Hedef hesap bulunamadı.');
      }

      finalPrincipal = roundCurrency(Number(lockedDeposit.balance) || 0);
      finalTotalReturn = roundCurrency(finalPrincipal + interest);

      // 1. Hedef hesabın bakiyesini güncelle
      await tx.update(walletsAccounts)
        .set({
          balance: roundCurrency((Number(lockedTarget.balance) || 0) + finalTotalReturn),
          updated_at: nowISO
        })
        .where(eq(walletsAccounts.id, targetAccountId));

      // 2. Vadeli hesabı sıfırla ve deaktif et
      await tx.update(walletsAccounts)
        .set({
          balance: 0,
          is_active: 0,
          updated_at: nowISO
        })
        .where(eq(walletsAccounts.id, accountId));

      // 3. Anapara dönüşü işlemini kaydet
      await tx.insert(transactions).values({
        id: `tx-deposit-return-${crypto.randomUUID()}`,
        wallet_id: targetAccountId,
        user_id: user.id,
        family_id: familyId,
        merchant: `🏛️ Vadeli Mevduat Dönüşü (Anapara)`,
        amount: finalPrincipal,
        currency: depositAcc.currency,
        transaction_date: todayTurkeyStr,
        notes: `${depositAcc.name} vadeli hesabı kapanış anaparası. ${closeNotes || ''}`,
        is_installment: 0,
        installment_number: 1,
        total_installments: 1,
        is_verified: 1,
        is_family_shared: txShared,
        created_at: nowISO,
        updated_at: nowISO,
        sync_status: 'synced',
        device_id: 'web-client'
      });

      // 4. Faiz geliri işlemini kaydet
      if (interest > 0) {
        await tx.insert(transactions).values({
          id: `tx-deposit-interest-${crypto.randomUUID()}`,
          wallet_id: targetAccountId,
          user_id: user.id,
          family_id: familyId,
          merchant: `💵 Vadeli Mevduat Faiz Geliri`,
          amount: interest,
          currency: depositAcc.currency,
          transaction_date: todayTurkeyStr,
          notes: `${depositAcc.name} vadeli hesabı net faiz getirisi.`,
          is_installment: 0,
          installment_number: 1,
          total_installments: 1,
          is_verified: 1,
          is_family_shared: txShared,
          created_at: nowISO,
          updated_at: nowISO,
          sync_status: 'synced',
          device_id: 'web-client'
        });
      }
    });

    return NextResponse.json({
      success: true,
      message: `Vadeli mevduat kapatıldı! Toplam ${finalTotalReturn.toLocaleString('tr-TR')} ${depositAcc.currency} (${finalPrincipal.toLocaleString('tr-TR')} anapara + ${interest.toLocaleString('tr-TR')} faiz) ${targetAcc.name} hesabına aktarıldı.`
    });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
