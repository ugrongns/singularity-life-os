import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { shoppingListItems, walletsAccounts, transactions, categories } from '@/db/schema';
import { eq, and, or, sql } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import { eventBus, EVENTS } from '@/lib/events';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import { ensureFamilyCategories, getFamilySeedCategoryId } from '@/lib/budget-categories';

export async function GET() {
  try {
    await initDatabase();
    const user = await getAuthUser();
    const userId = user?.id;

    const familyId = user?.family_id || (userId ? `fam-${userId}` : null);
    const items = userId ? await db.select().from(shoppingListItems).where(familyId ? eq(shoppingListItems.family_id, familyId) : eq(shoppingListItems.user_id, userId)) : [];
    const wallets = userId ? await db.select().from(walletsAccounts).where(and(eq(walletsAccounts.is_active, 1), familyId ? eq(walletsAccounts.family_id, familyId) : eq(walletsAccounts.user_id, userId))) : [];

    const unchecked = items.filter((i) => i.is_checked === 0);
    const checked   = items.filter((i) => i.is_checked === 1);

    const totalEstimated = items.reduce((sum: number, i) => sum + (i.estimated_price || 0), 0);
    const remainingEstimated = unchecked.reduce((sum: number, i) => sum + (i.estimated_price || 0), 0);
    const checkedEstimated = checked.reduce((sum: number, i) => sum + (i.estimated_price || 0), 0);

    // Kategorilere göre grupla ve kategori tutarlarını hesapla
    const byCategory: Record<string, typeof items> = {};
    const categoryTotals: Record<string, number> = {};

    for (const item of items) {
      const cat = item.category || 'Market';
      if (!byCategory[cat]) byCategory[cat] = [];
      byCategory[cat].push(item);
      categoryTotals[cat] = (categoryTotals[cat] || 0) + (item.estimated_price || 0);
    }

    return NextResponse.json({
      success: true,
      data: {
        items,
        unchecked,
        checked,
        byCategory,
        categoryTotals,
        wallets,
        summary: {
          total: items.length,
          remaining: unchecked.length,
          done: checked.length,
          totalEstimated,
          remainingEstimated,
          checkedEstimated
        }
      }
    });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    const body = await request.json();
    const { action, ...data } = body;
    const now = new Date().toISOString();
    const today = getTodayTurkeyDate();
    const familyId = user.family_id || (user.id ? `fam-${user.id}` : null);

    if (action === 'add') {
      const currentItems = familyId
        ? await db.select().from(shoppingListItems).where(eq(shoppingListItems.family_id, familyId))
        : await db.select().from(shoppingListItems).where(eq(shoppingListItems.user_id, user.id));

      const nameTrimmed = (data.name || '').trim();
      const existing = currentItems.find((i) => i.name.toLowerCase() === nameTrimmed.toLowerCase());

      if (existing) {
        // Çift ürün eklemek yerine var olanı güncelle ve unchecked yap
        await db.update(shoppingListItems).set({
          quantity: data.quantity || existing.quantity,
          unit: data.unit || existing.unit,
          estimated_price: Number(data.estimated_price) || existing.estimated_price,
          is_checked: 0,
          updated_at: now
        }).where(eq(shoppingListItems.id, existing.id));

        return NextResponse.json({ success: true, id: existing.id, message: 'Ürün zaten listenizde vardı, güncellendi!' });
      }

      const id = `shop-${Date.now()}`;
      await db.insert(shoppingListItems).values({
        id,
        name: nameTrimmed,
        quantity: data.quantity || '1',
        unit: data.unit || 'adet',
        category: data.category || 'Market',
        estimated_price: Number(data.estimated_price) || 0,
        is_checked: 0,
        user_id: user.id,
        family_id: familyId,
        created_at: now,
        updated_at: now
      });
      return NextResponse.json({ success: true, id, message: 'Ürün eklendi!' });
    }

    if (action === 'update') {
      if (!data.id) {
        return NextResponse.json({ success: false, error: 'Ürün ID zorunludur.' }, { status: 400 });
      }

      await db.update(shoppingListItems).set({
        name: data.name,
        quantity: data.quantity,
        unit: data.unit,
        category: data.category,
        estimated_price: Number(data.estimated_price) || 0,
        updated_at: now
      }).where(and(
        eq(shoppingListItems.id, data.id),
        familyId ? eq(shoppingListItems.family_id, familyId) : eq(shoppingListItems.user_id, user.id)
      ));
      return NextResponse.json({ success: true, message: 'Ürün güncellendi!' });
    }

    if (action === 'toggle') {
      const userCondition = and(
        eq(shoppingListItems.id, data.id),
        familyId ? eq(shoppingListItems.family_id, familyId) : eq(shoppingListItems.user_id, user.id)
      );
      const item = (await db.select().from(shoppingListItems).where(userCondition).limit(1))[0];
      if (!item) {
        return NextResponse.json({ success: false, error: 'Ürün bulunamadı veya bu işlem için yetkiniz yok.' }, { status: 403 });
      }
      await db.update(shoppingListItems).set({
        is_checked: item.is_checked === 1 ? 0 : 1,
        updated_at: now
      }).where(userCondition);
      return NextResponse.json({ success: true });
    }

    if (action === 'delete') {
      const userCondition = and(
        eq(shoppingListItems.id, data.id),
        familyId ? eq(shoppingListItems.family_id, familyId) : eq(shoppingListItems.user_id, user.id)
      );
      const item = (await db.select().from(shoppingListItems).where(userCondition).limit(1))[0];
      if (!item) {
        return NextResponse.json({ success: false, error: 'Ürün bulunamadı veya bu işlem için yetkiniz yok.' }, { status: 403 });
      }
      await db.delete(shoppingListItems).where(userCondition);
      return NextResponse.json({ success: true });
    }

    if (action === 'clear_checked') {
      const checked = await db.select().from(shoppingListItems)
        .where(and(eq(shoppingListItems.is_checked, 1), familyId ? eq(shoppingListItems.family_id, familyId) : eq(shoppingListItems.user_id, user.id)));
      for (const item of checked) {
        await db.delete(shoppingListItems).where(eq(shoppingListItems.id, item.id));
      }
      return NextResponse.json({ success: true, deleted: checked.length });
    }

    if (action === 'clear_all') {
      await db.delete(shoppingListItems)
        .where(familyId ? eq(shoppingListItems.family_id, familyId) : eq(shoppingListItems.user_id, user.id));
      return NextResponse.json({ success: true, message: 'Tüm liste temizlendi!' });
    }

    // Alışverişi Bitir & Cüzdana Harcama Olarak İşle
    if (action === 'checkout_to_wallet') {
      const walletId = data.wallet_id;
      if (!walletId) {
        return NextResponse.json({ success: false, error: 'Lütfen harcama yapılacak cüzdanı seçin.' }, { status: 400 });
      }

      // Kategori eşleştirme (Aileye izole 'Market & Gıda' kategorisi)
      const expectedMarketCatId = familyId ? getFamilySeedCategoryId('cat-market', familyId) : 'cat-market';
      const marketCat = (await db.select().from(categories).where(
        familyId
          ? and(
              eq(categories.family_id, familyId),
              or(
                eq(categories.id, expectedMarketCatId),
                eq(categories.name, 'Market & Gıda'),
                eq(categories.name, 'Market'),
                eq(categories.name, 'Gıda & Mutfak')
              )
            )
          : or(
              eq(categories.id, 'cat-market'),
              eq(categories.name, 'Market & Gıda'),
              eq(categories.name, 'Market'),
              eq(categories.name, 'Gıda & Mutfak')
            )
      ).limit(1))[0];

      let resolvedMarketCatId = marketCat?.id || null;
      if (!resolvedMarketCatId && familyId) {
        await ensureFamilyCategories(familyId);
        resolvedMarketCatId = expectedMarketCatId;
      }

      const txId = `tx-shop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      let checkoutResult: { totalAmount: number; walletName: string } | null = null;

      try {
        // Atomik Veritabanı İşlemi: cüzdan FOR UPDATE kilidi + checked kalemlerin DELETE ... RETURNING ile tek seferlik tüketimi
        checkoutResult = await db.transaction(async (tx) => {
          // 1. Cüzdanı FOR UPDATE ile kilitleyerek oku ve sahiplik/aktiflik doğrula
          const lockedWallet = (await tx.select().from(walletsAccounts).where(
            and(
              eq(walletsAccounts.id, walletId),
              familyId ? or(eq(walletsAccounts.family_id, familyId), eq(walletsAccounts.user_id, user.id)) : eq(walletsAccounts.user_id, user.id)
            )
          ).for('update'))[0];

          const isSameFamily = lockedWallet?.family_id ? Boolean(familyId && lockedWallet.family_id === familyId) : false;
          const isAuthorizedWallet = Boolean(
            lockedWallet &&
            (lockedWallet.user_id === user.id || (isSameFamily && (lockedWallet.is_family_shared === 1 || !lockedWallet.user_id)))
          );

          if (!isAuthorizedWallet) {
            throw new Error('FORBIDDEN: Seçilen hesap bulunamadı veya bu işlem için yetkiniz yok.');
          }
          if (lockedWallet.is_active === 0) {
            throw new Error('BAD_REQUEST: Arşivlenmiş veya pasif bir hesapta işlem yapılamaz.');
          }

          // 2. Sepetteki işaretli ürünleri atomik DELETE ... RETURNING ile tüket (eşzamanlı çift ödemeyi engeller)
          const deletedItems = await tx.delete(shoppingListItems)
            .where(and(
              eq(shoppingListItems.is_checked, 1),
              familyId ? eq(shoppingListItems.family_id, familyId) : eq(shoppingListItems.user_id, user.id)
            ))
            .returning();

          if (!deletedItems || deletedItems.length === 0) {
            throw new Error('BAD_REQUEST: Sepette ödenecek işaretli ürün bulunamadı veya zaten işlendi.');
          }

          const totalAmount = deletedItems.reduce((sum: number, i) => sum + (Number(i.estimated_price) || 0), 0);
          if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
            throw new Error('BAD_REQUEST: Alınan ürün tutarı 0 TL. Harcama kaydedilemedi.');
          }

          // 3. Kilitli cüzdan bakiyesi üzerinde limit / bakiye kontrolü (hata fırlatılırsa DELETE geri alınır)
          if (lockedWallet.type === 'credit_card') {
            const avail = Math.max(0, (lockedWallet.credit_limit || 0) - lockedWallet.balance);
            if (totalAmount > avail) {
              throw new Error(`BAD_REQUEST: Kredi Kartı Limiti Aşıldı! ${lockedWallet.name} kartınızda sadece ${avail.toLocaleString('tr-TR')} ₺ kullanılabilir limit var.`);
            }
          } else if (lockedWallet.type === 'kmh') {
            const avail = lockedWallet.balance + (lockedWallet.overdraft_limit || 0);
            if (totalAmount > avail) {
              throw new Error(`BAD_REQUEST: KMH Limiti Aşıldı! ${lockedWallet.name} hesabınızda toplam ${avail.toLocaleString('tr-TR')} ₺ kullanılabilir limit var.`);
            }
          } else if (totalAmount > lockedWallet.balance) {
            throw new Error(`BAD_REQUEST: Yetersiz Bakiye! ${lockedWallet.name} hesabınızda sadece ${lockedWallet.balance.toLocaleString('tr-TR')} ₺ bakiye var.`);
          }

          const isCreditCard = lockedWallet.type === 'credit_card';
          const itemNames = deletedItems.map((i) => i.name).join(', ');

          // 4. Cüzdan bakiyesini atomik SQL ifadesi ile güncelle
          await tx.update(walletsAccounts).set({
            balance: isCreditCard
              ? sql`${walletsAccounts.balance} + ${totalAmount}`
              : sql`${walletsAccounts.balance} - ${totalAmount}`,
            updated_at: now
          }).where(eq(walletsAccounts.id, walletId));

          // 5. Harcama işlemi kaydet (transactions)
          await tx.insert(transactions).values({
            id: txId,
            wallet_id: walletId,
            category_id: resolvedMarketCatId,
            merchant: 'Market Alışverişi',
            amount: totalAmount,
            currency: lockedWallet.currency || 'TRY',
            transaction_date: today,
            notes: `Market Listesi Alışverişi: ${itemNames.substring(0, 100)}...`,
            is_verified: 1,
            is_family_shared: 1,
            sync_status: 'synced',
            device_id: 'web-client',
            user_id: user.id,
            family_id: familyId,
            created_at: now,
            updated_at: now
          });

          return {
            totalAmount,
            walletName: lockedWallet.name || 'Cüzdan'
          };
        });
      } catch (txErr: unknown) {
        const msg = getErrorMessage(txErr, '');
        if (msg.startsWith('FORBIDDEN: ')) {
          return NextResponse.json({ success: false, error: msg.slice('FORBIDDEN: '.length) }, { status: 403 });
        }
        if (msg.startsWith('BAD_REQUEST: ')) {
          return NextResponse.json({ success: false, error: msg.slice('BAD_REQUEST: '.length) }, { status: 400 });
        }
        throw txErr;
      }

      // 6. Event Bus Bildirimi
      await eventBus.emit(EVENTS.TRANSACTION_CREATED, {
        transactionId: txId,
        amount: checkoutResult.totalAmount,
        merchant: 'Market Alışverişi',
        wallet_id: walletId,
        category_id: resolvedMarketCatId,
        userId: user.id,
        familyId
      });

      return NextResponse.json({
        success: true,
        totalAmount: checkoutResult.totalAmount,
        walletName: checkoutResult.walletName,
        message: `💳 ₺${checkoutResult.totalAmount} tutarındaki market alışverişi ${checkoutResult.walletName} hesabınıza harcama olarak işlendi!`
      });
    }

    return NextResponse.json({ success: false, error: 'Bilinmeyen işlem' }, { status: 400 });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
