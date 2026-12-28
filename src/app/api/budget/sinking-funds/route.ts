import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { sinkingFunds, walletsAccounts, transactions } from '@/db/schema';
import { eq, and, or, desc } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import { ensureFamilyCategories } from '@/lib/budget-categories';
import { roundCurrency } from '@/lib/financial-utils';

function getVisibleFundsCondition(userId: string, familyId: string) {
  return or(
    eq(sinkingFunds.user_id, userId),
    and(eq(sinkingFunds.family_id, familyId), eq(sinkingFunds.is_family_shared, 1))
  );
}

export async function GET() {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }
    const familyId = user.family_id || `fam-${user.id}`;
    const rows = await db
      .select()
      .from(sinkingFunds)
      .where(getVisibleFundsCondition(user.id, familyId))
      .orderBy(desc(sinkingFunds.created_at));

    return NextResponse.json({ success: true, data: rows });
  } catch (error: unknown) {
    console.error('Sinking Funds GET Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const body = await req.json();
    const { action = 'create' } = body;
    const now = new Date().toISOString();
    const todayTr = getTodayTurkeyDate();
    const familyId = user.family_id || `fam-${user.id}`;

    if (action === 'create') {
      const cleanName = typeof body.name === 'string' ? body.name.trim() : '';
      const targetAmount = Number(body.target_amount);
      const rawCurrent = body.current_amount !== undefined && body.current_amount !== null && body.current_amount !== ''
        ? Number(body.current_amount)
        : 0;

      if (!cleanName) {
        return NextResponse.json({ success: false, error: 'Hedef adı zorunludur.' }, { status: 400 });
      }
      if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
        return NextResponse.json({ success: false, error: 'Hedef tutar 0’dan büyük olmalıdır.' }, { status: 400 });
      }
      if (!Number.isFinite(rawCurrent) || rawCurrent < 0) {
        return NextResponse.json({ success: false, error: 'Başlangıç tutarı geçerli ve 0 veya pozitif olmalıdır.' }, { status: 400 });
      }
      const currentAmount = Math.round(rawCurrent * 100) / 100;

      const id = `sf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await db.insert(sinkingFunds).values({
        id,
        name: cleanName,
        target_amount: targetAmount,
        current_amount: currentAmount,
        target_date: body.target_date || null,
        icon: body.icon || '🎯',
        color: body.color || '#10B981',
        is_family_shared: body.is_family_shared === 0 ? 0 : 1,
        user_id: user.id,
        family_id: familyId,
        created_at: now,
        updated_at: now,
        sync_status: 'synced',
        device_id: 'web-client'
      });

      return NextResponse.json({
        success: true,
        message: `🎯 "${cleanName}" birikim hedefi oluşturuldu!`
      });
    }

    const fundId = body.id;
    if (!fundId || typeof fundId !== 'string') {
      return NextResponse.json({ success: false, error: 'Hedef ID gereklidir.' }, { status: 400 });
    }

    const targetFund = (
      await db
        .select()
        .from(sinkingFunds)
        .where(and(eq(sinkingFunds.id, fundId), getVisibleFundsCondition(user.id, familyId)))
        .limit(1)
    )[0];

    if (!targetFund) {
      return NextResponse.json({ success: false, error: 'Birikim hedefi bulunamadı veya yetkiniz yok.' }, { status: 404 });
    }

    if (action === 'contribute') {
      const delta = Math.round(Number(body.amount) * 100) / 100;
      if (!Number.isFinite(delta) || delta === 0) {
        return NextResponse.json({ success: false, error: 'Geçerli bir katkı tutarı giriniz.' }, { status: 400 });
      }

      const currentFundAmount = roundCurrency(Number(targetFund.current_amount) || 0);
      if (delta < 0 && Math.abs(delta) > currentFundAmount) {
        return NextResponse.json(
          { success: false, error: `Çekmek istediğiniz tutar mevcut birikimden (${currentFundAmount.toLocaleString('tr-TR')} ₺) fazla olamaz.` },
          { status: 400 }
        );
      }

      const walletId = typeof body.wallet_id === 'string' && body.wallet_id.trim() ? body.wallet_id.trim() : null;

      // İsteğe bağlı: Cüzdandan gerçek para düşümü / iade ve atomik işlem kaydı
      if (walletId) {
        const wallet = (
          await db
            .select()
            .from(walletsAccounts)
            .where(
              and(
                eq(walletsAccounts.id, walletId),
                eq(walletsAccounts.family_id, familyId),
                or(eq(walletsAccounts.user_id, user.id), eq(walletsAccounts.is_family_shared, 1))
              )
            )
            .limit(1)
        )[0];

        if (!wallet) {
          return NextResponse.json({ success: false, error: 'Seçilen cüzdana erişim yetkiniz yok.' }, { status: 403 });
        }
        if (wallet.is_active === 0) {
          return NextResponse.json({ success: false, error: 'Arşivlenmiş veya pasif hesapla birikim aktarımı yapılamaz.' }, { status: 400 });
        }
        if (wallet.type === 'credit_card' || wallet.type === 'loan' || wallet.type === 'time_deposit') {
          return NextResponse.json({ success: false, error: 'Kredi kartı, kredi veya vadeli mevduat hesabından birikim aktarımı yapılamaz.' }, { status: 400 });
        }
        if (wallet.currency && wallet.currency !== 'TRY') {
          return NextResponse.json({ success: false, error: `Birikim hedefleri TRY cinsindendir; seçilen hesap (${wallet.currency}) uyumlu değil.` }, { status: 400 });
        }

        const famCats = await ensureFamilyCategories(familyId);
        const defaultCat = delta < 0
          ? (famCats.find((c) => c.type === 'income') || famCats[0])
          : (famCats.find((c) => c.type !== 'income') || famCats[0]);

        try {
          await db.transaction(async (tx) => {
            const [lockedFund] = await tx
              .select()
              .from(sinkingFunds)
              .where(eq(sinkingFunds.id, targetFund.id))
              .for('update');
            if (!lockedFund) {
              throw new Error('NOT_FOUND: Birikim hedefi bulunamadı.');
            }
            const lockedFundAmount = roundCurrency(Number(lockedFund.current_amount) || 0);
            if (delta < 0 && Math.abs(delta) > lockedFundAmount) {
              throw new Error(`INSUFFICIENT_GOAL: Çekmek istediğiniz tutar mevcut birikimden (${lockedFundAmount.toLocaleString('tr-TR')} ₺) fazla olamaz.`);
            }
            const lockedNextAmount = Math.max(0, roundCurrency(lockedFundAmount + delta));

            const [lockedWallet] = await tx
              .select()
              .from(walletsAccounts)
              .where(eq(walletsAccounts.id, wallet.id))
              .for('update');
            if (!lockedWallet) {
              throw new Error('NOT_FOUND: Seçilen cüzdan bulunamadı.');
            }

            if (delta > 0) {
              const availableFunds = lockedWallet.type === 'kmh'
                ? roundCurrency((Number(lockedWallet.balance) || 0) + (Number(lockedWallet.overdraft_limit) || 0))
                : roundCurrency(Number(lockedWallet.balance) || 0);
              if (delta > availableFunds) {
                throw new Error(`INSUFFICIENT_FUNDS: Yetersiz bakiye! ${lockedWallet.name} hesabınızda kullanılabilir bakiye ${availableFunds.toLocaleString('tr-TR')} ₺.`);
              }
            }

            const newBalance = roundCurrency((Number(lockedWallet.balance) || 0) - delta);
            await tx
              .update(walletsAccounts)
              .set({ balance: newBalance, updated_at: now })
              .where(eq(walletsAccounts.id, wallet.id));

            await tx.insert(transactions).values({
              id: `tx-sf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              wallet_id: wallet.id,
              category_id: defaultCat?.id || null,
              merchant: `🎯 Birikim: ${lockedFund.name}`,
              amount: Math.abs(delta),
              currency: lockedWallet.currency || 'TRY',
              transaction_date: todayTr,
              notes: delta > 0 ? `Birikim hedefine aktarım (${lockedFund.name})` : `Birikim hedefinden iade (${lockedFund.name})`,
              is_installment: 0,
              installment_number: 1,
              total_installments: 1,
              is_verified: 1,
              is_family_shared: lockedWallet.is_family_shared === 0 ? 0 : lockedFund.is_family_shared,
              user_id: user.id,
              family_id: familyId,
              created_at: now,
              updated_at: now,
              sync_status: 'synced',
              device_id: 'web-client'
            });

            await tx
              .update(sinkingFunds)
              .set({ current_amount: lockedNextAmount, updated_at: now })
              .where(eq(sinkingFunds.id, targetFund.id));
          });
        } catch (txErr: unknown) {
          const msg = getErrorMessage(txErr, 'Birikim aktarımı sırasında hata oluştu.');
          if (msg.startsWith('INSUFFICIENT_FUNDS:') || msg.startsWith('INSUFFICIENT_GOAL:')) {
            return NextResponse.json({ success: false, error: msg.replace(/^[A-Z_]+: /, '') }, { status: 400 });
          }
          if (msg.startsWith('NOT_FOUND:')) {
            return NextResponse.json({ success: false, error: msg.replace('NOT_FOUND: ', '') }, { status: 404 });
          }
          throw txErr;
        }
      } else {
        try {
          await db.transaction(async (tx) => {
            const [lockedFund] = await tx
              .select()
              .from(sinkingFunds)
              .where(eq(sinkingFunds.id, targetFund.id))
              .for('update');
            if (!lockedFund) {
              throw new Error('NOT_FOUND: Birikim hedefi bulunamadı.');
            }
            const lockedFundAmount = roundCurrency(Number(lockedFund.current_amount) || 0);
            if (delta < 0 && Math.abs(delta) > lockedFundAmount) {
              throw new Error(`INSUFFICIENT_GOAL: Çekmek istediğiniz tutar mevcut birikimden (${lockedFundAmount.toLocaleString('tr-TR')} ₺) fazla olamaz.`);
            }
            const lockedNextAmount = Math.max(0, roundCurrency(lockedFundAmount + delta));
            await tx
              .update(sinkingFunds)
              .set({ current_amount: lockedNextAmount, updated_at: now })
              .where(eq(sinkingFunds.id, targetFund.id));
          });
        } catch (txErr: unknown) {
          const msg = getErrorMessage(txErr, 'Birikim güncellenirken hata oluştu.');
          if (msg.startsWith('INSUFFICIENT_GOAL:')) {
            return NextResponse.json({ success: false, error: msg.replace('INSUFFICIENT_GOAL: ', '') }, { status: 400 });
          }
          if (msg.startsWith('NOT_FOUND:')) {
            return NextResponse.json({ success: false, error: msg.replace('NOT_FOUND: ', '') }, { status: 404 });
          }
          throw txErr;
        }
      }

      return NextResponse.json({
        success: true,
        message: walletId
          ? (delta > 0
            ? `✅ ${Math.abs(delta).toLocaleString('tr-TR')} ₺ "${targetFund.name}" hedefine aktarıldı ve cüzdandan düşüldü!`
            : `✅ ${Math.abs(delta).toLocaleString('tr-TR')} ₺ "${targetFund.name}" hedefinden cüzdana iade edildi!`)
          : `✅ "${targetFund.name}" hedefi güncellendi!`
      });
    }

    if (action === 'update') {
      const cleanName = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : targetFund.name;
      const targetAmount = body.target_amount !== undefined ? Number(body.target_amount) : targetFund.target_amount;
      if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
        return NextResponse.json({ success: false, error: 'Hedef tutar geçersiz.' }, { status: 400 });
      }
      await db
        .update(sinkingFunds)
        .set({
          name: cleanName,
          target_amount: targetAmount,
          target_date: body.target_date !== undefined ? body.target_date || null : targetFund.target_date,
          icon: body.icon || targetFund.icon,
          color: body.color || targetFund.color,
          is_family_shared: body.is_family_shared !== undefined ? (body.is_family_shared ? 1 : 0) : targetFund.is_family_shared,
          updated_at: now
        })
        .where(eq(sinkingFunds.id, targetFund.id));

      return NextResponse.json({ success: true, message: `✅ "${cleanName}" hedefi güncellendi.` });
    }

    if (action === 'delete') {
      if (targetFund.user_id && targetFund.user_id !== user.id && user.role !== 'admin' && user.is_master_account !== 1) {
        return NextResponse.json({ success: false, error: 'Bu hedefi silme yetkiniz yok.' }, { status: 403 });
      }
      await db.delete(sinkingFunds).where(eq(sinkingFunds.id, targetFund.id));
      return NextResponse.json({ success: true, message: '🗑️ Birikim hedefi silindi.' });
    }

    return NextResponse.json({ success: false, error: 'Geçersiz işlem.' }, { status: 400 });
  } catch (error: unknown) {
    console.error('Sinking Funds POST Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
