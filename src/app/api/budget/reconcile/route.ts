import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { walletsAccounts, transactions, categories } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { eventBus, EVENTS } from '@/lib/events';
import { getAuthUser } from '@/lib/auth';
import { getTodayTurkeyDate } from '@/lib/date-utils';

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }

    const body = await req.json();
    const { account_id, real_balance, notes } = body;

    if (!account_id) {
      return NextResponse.json({ success: false, error: 'Hesap ID belirtilmedi.' }, { status: 400 });
    }

    if (real_balance === undefined || real_balance === null || !Number.isFinite(Number(real_balance))) {
      return NextResponse.json({ success: false, error: 'Geçerli bir gerçek bakiye giriniz.' }, { status: 400 });
    }

    const familyId = user.family_id || (user.id ? `fam-${user.id}` : null);
    const targetBalance = Math.round(Number(real_balance) * 100) / 100;

    // Hesabı ve yetkiyi doğrula
    const account = (await db.select().from(walletsAccounts).where(eq(walletsAccounts.id, account_id)).limit(1))[0];
    if (!account) {
      return NextResponse.json({ success: false, error: 'Hesap bulunamadı.' }, { status: 404 });
    }
    if (account.is_active === 0) {
      return NextResponse.json({ success: false, error: 'Arşivlenmiş veya pasif hesapta mutabakat yapılamaz.' }, { status: 400 });
    }

    const belongsToFamily = account.family_id
      ? Boolean(familyId && account.family_id === familyId)
      : account.user_id === user.id;
    const isSharedOrJoint = account.is_family_shared === 1 || !account.user_id;
    const canReconcile =
      account.user_id === user.id ||
      (belongsToFamily && !account.user_id) ||
      (belongsToFamily && isSharedOrJoint && (user.is_master_account === 1 || user.role === 'admin'));
    if (!belongsToFamily || !canReconcile) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim: Bu hesap sizin veya ailenizin paylaşımlı hesabına ait değil.' }, { status: 403 });
    }

    const currentBalance = Math.round((account.balance || 0) * 100) / 100;
    const isCreditCard = account.type === 'credit_card';
    if (isCreditCard && targetBalance < 0) {
      return NextResponse.json({ success: false, error: 'Kredi kartı borcu negatif olamaz.' }, { status: 400 });
    }

    // Kredi kartlarında balance = borçtur.
    // Borç arttıysa gider, borç azaldıysa gelir (ödeme).
    // Vadesiz/Nakit hesaplarda bakiye arttıysa gelir, azaldıysa giderdir.
    let diff = 0;
    let isIncome = false;

    if (isCreditCard) {
      diff = Math.round((targetBalance - currentBalance) * 100) / 100;
      isIncome = diff < 0; // Borç düştüyse gelir (ödeme)
    } else {
      diff = Math.round((targetBalance - currentBalance) * 100) / 100;
      isIncome = diff > 0; // Bakiye arttıysa gelir
    }

    const now = new Date();
    const nowISO = now.toISOString();
    const dateStr = getTodayTurkeyDate(now);
    let txCreated = false;
    let createdTxId: string | null = null;
    const absAmount = Math.abs(diff);
    const targetType = isIncome ? 'income' : 'expense';

    if (diff !== 0) {
      // Mutabakat kategorisini bul veya oluştur (Sadece kullanıcının kendi ailesi için izole)
      let cat = (await db.select().from(categories).where(
        and(
          eq(categories.name, 'Bakiye Mutabakatı'),
          eq(categories.type, targetType),
          familyId ? eq(categories.family_id, familyId) : undefined
        )
      ).limit(1))[0];

      if (!cat) {
        const newCatId = `cat-reconcile-${targetType}-${familyId || 'global'}`;
        const catExists = (await db.select().from(categories).where(eq(categories.id, newCatId)).limit(1))[0];
        if (catExists) {
          cat = catExists;
        } else {
          await db.insert(categories).values({
            id: newCatId,
            name: 'Bakiye Mutabakatı',
            type: targetType,
            monthly_budget_limit: 0,
            group_50_30_20: 'needs',
            icon: '⚖️',
            color: isIncome ? '#10B981' : '#6366F1',
            is_family_shared: 1,
            created_at: nowISO,
            updated_at: nowISO,
            sync_status: 'synced',
            device_id: 'web-client',
            family_id: familyId
          });
          cat = (await db.select().from(categories).where(eq(categories.id, newCatId)).limit(1))[0];
        }
      }

      // Mutabakat düzeltme işlemini ve hesap güncellemesini tek atomik transaction içinde satır kilidiyle yap
      createdTxId = `tx-reconcile-${crypto.randomUUID()}`;
      const defaultNote = isIncome
        ? `⚖️ Bakiye Mutabakatı: Banka ile eşitleme (+${absAmount.toLocaleString('tr-TR')} ${account.currency} düzeltme geliri)`
        : `⚖️ Bakiye Mutabakatı: Banka ile eşitleme (-${absAmount.toLocaleString('tr-TR')} ${account.currency} düzeltme gideri)`;

      await db.transaction(async (tx) => {
        const [lockedAccount] = await tx.select().from(walletsAccounts).where(eq(walletsAccounts.id, account.id)).for('update');
        if (!lockedAccount) {
          throw new Error('Hesap bulunamadı.');
        }

        await tx.insert(transactions).values({
          id: createdTxId!,
          wallet_id: account.id,
          category_id: cat ? cat.id : null,
          merchant: 'Bakiye Mutabakatı',
          amount: absAmount,
          currency: lockedAccount.currency || 'TRY',
          transaction_date: dateStr,
          notes: notes ? `${notes} (${defaultNote})` : defaultNote,
          is_installment: 0,
          installment_number: 1,
          total_installments: 1,
          is_verified: 1,
          is_family_shared: lockedAccount.is_family_shared ?? 1,
          created_at: nowISO,
          updated_at: nowISO,
          sync_status: 'synced',
          device_id: 'web-client',
          user_id: user.id,
          family_id: familyId
        });

        // Hesabın bakiyesini güncelle
        await tx.update(walletsAccounts)
          .set({
            balance: targetBalance,
            updated_at: nowISO
          })
          .where(eq(walletsAccounts.id, account.id));
      });

      // Event Bus Bildirimi
      await eventBus.emit(EVENTS.TRANSACTION_CREATED, {
        transactionId: createdTxId,
        amount: absAmount,
        merchant: 'Bakiye Mutabakatı',
        wallet_id: account.id,
        type: targetType,
        userId: user.id,
        familyId
      });

      txCreated = true;
    } else {
      // Fark yoksa sadece güncellenme tarihini yenile
      await db.update(walletsAccounts)
        .set({
          balance: targetBalance,
          updated_at: nowISO
        })
        .where(eq(walletsAccounts.id, account.id));
    }

    return NextResponse.json({
      success: true,
      diff,
      previous_balance: currentBalance,
      current_balance: targetBalance,
      transaction_created: txCreated,
      message: diff === 0
        ? `⚖️ ${account.name} bakiyesi zaten birebir eşleşiyor! Mutabakat onaylandı.`
        : `⚖️ ${account.name} bakiyesi ${targetBalance.toLocaleString('tr-TR')} ${account.currency} olarak güncellendi ve ${Math.abs(diff).toLocaleString('tr-TR')} ${account.currency} mutabakat işlemi kaydedildi!`
    });
  } catch (error: unknown) {
    console.error('Reconcile Account Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
