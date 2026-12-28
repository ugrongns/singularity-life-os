import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { getAuthUser } from '@/lib/auth';
import { db, initDatabase } from '@/db';
import { categories, walletsAccounts } from '@/db/schema';
import { eq, and, or, sql } from 'drizzle-orm';
import { ensureFamilyCategories, isFamilySeedCategory, resolveCategoryIdForFamily } from '@/lib/budget-categories';

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    const body = await req.json();
    const { id, name, type, monthly_budget_limit, group_50_30_20, icon, color } = body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return NextResponse.json({ success: false, error: 'Kategori adı zorunludur.' }, { status: 400 });
    }

    const userId = user.id;
    const familyId = user.family_id || `fam-${userId}`;
    const targetLimit = monthly_budget_limit !== undefined && monthly_budget_limit !== null && monthly_budget_limit !== ''
      ? Number(monthly_budget_limit)
      : 0;
    if (!Number.isFinite(targetLimit) || targetLimit < 0) {
      return NextResponse.json({ success: false, error: 'Bütçe limiti geçerli ve 0 veya pozitif olmalıdır.' }, { status: 400 });
    }

    // 1. Maksimum Bütçe Tavanı Kontrolü (Aylık Toplam Gelir + Görünür Kredi Kartı Limitleri Toplamı)
    // Başka aile üyesinin özel (is_family_shared = 0) kart limitleri havuza sızdırılmaz
    const accounts = await db.select().from(walletsAccounts).where(
      and(
        eq(walletsAccounts.is_active, 1),
        familyId
          ? and(
              eq(walletsAccounts.family_id, familyId),
              or(
                eq(walletsAccounts.user_id, userId),
                eq(walletsAccounts.is_family_shared, 1),
                sql`${walletsAccounts.user_id} IS NULL`
              )
            )
          : eq(walletsAccounts.user_id, userId)
      )
    );
    let totalCreditCardLimits = 0;
    for (const acc of accounts) {
      if (acc.type === 'credit_card') {
        totalCreditCardLimits += (acc.credit_limit || 0);
      }
    }

    // Kullanıcının yalnızca kendi hanesine ait kategoriler çekilir (Çok kiracılı tam izolasyon)
    let allCategories = familyId
      ? await db.select().from(categories).where(eq(categories.family_id, familyId))
      : [];
    if (allCategories.length === 0 && familyId) {
      allCategories = await ensureFamilyCategories(familyId);
    }

    let calculatedIncome = 0;
    let currentTotalLimitExceptTarget = 0;

    for (const cat of allCategories) {
      if (cat.type === 'income') {
        calculatedIncome += (cat.monthly_budget_limit || 0);
      } else if (cat.id !== id) {
        currentTotalLimitExceptTarget += (cat.monthly_budget_limit || 0);
      }
    }

    // Gerçek tanımlı gelir veya kredi kartı limiti varsa tavan kontrolü uygula
    const maxAllowedCap = calculatedIncome + totalCreditCardLimits;

    const proposedTotalLimit = currentTotalLimitExceptTarget + targetLimit;

    if (calculatedIncome > 0 && proposedTotalLimit > maxAllowedCap) {
      return NextResponse.json({
        success: false,
        error: `Bütçe Tavanı Sınırı Aşıldı! Tüm kategorilerin bütçe limitleri toplamı (${proposedTotalLimit.toLocaleString('tr-TR')} ₺), Aylık Gelir + Kredi Kartı Limitleri Toplamı tavanını (${maxAllowedCap.toLocaleString('tr-TR')} ₺) aşamaz.`
      }, { status: 400 });
    }

    const now = new Date().toISOString();

    if (id) {
      // Güncelle
      const targetId = familyId ? resolveCategoryIdForFamily(familyId, id) : id;
      let existing = (await db.select().from(categories).where(eq(categories.id, targetId)))[0];
      if (!existing && targetId !== id && familyId) {
        await ensureFamilyCategories(familyId);
        existing = (await db.select().from(categories).where(eq(categories.id, targetId)))[0];
      }
      if (!existing) {
        return NextResponse.json({ success: false, error: 'Kategori bulunamadı.' }, { status: 404 });
      }
      // OWASP BOLA: Kategori mutlaka kullanıcının kendi ailesine ait olmalıdır
      if (!existing.family_id || existing.family_id !== familyId) {
        return NextResponse.json({ success: false, error: 'Yetkisiz erişim: Bu kategori ailenize ait değil.' }, { status: 403 });
      }

      // Ailenin çekirdek seed kategorilerini yalnızca Aile Lideri / Yönetici düzenleyebilir
      if (isFamilySeedCategory(targetId, familyId) && user.is_master_account !== 1 && user.role !== 'admin') {
        return NextResponse.json({ success: false, error: 'Yetkisiz erişim: Sistem temel kategorilerini yalnızca Aile Yöneticisi düzenleyebilir.' }, { status: 403 });
      }

      await db.update(categories)
        .set({
          name: name.trim(),
          type: type || 'expense',
          monthly_budget_limit: targetLimit,
          group_50_30_20: group_50_30_20 || 'needs',
          icon: icon || '🏷️',
          color: color || '#10B981',
          updated_at: now
        })
        .where(and(eq(categories.id, targetId), eq(categories.family_id, familyId)));

      return NextResponse.json({ success: true, message: 'Kategori ve bütçe limiti güncellendi!' });
    } else {
      // Yeni Ekle
      const newId = `cat-${crypto.randomUUID()}`;
      await db.insert(categories).values({
        id: newId,
        name: name.trim(),
        type: type || 'expense',
        monthly_budget_limit: targetLimit,
        group_50_30_20: group_50_30_20 || 'needs',
        icon: icon || '🏷️',
        color: color || '#10B981',
        is_family_shared: 1,
        family_id: familyId,
        created_at: now,
        updated_at: now
      });

      return NextResponse.json({ success: true, message: 'Yeni kategori başarıyla eklendi!' });
    }
  } catch (error: unknown) {
    console.error('Categories API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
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
      return NextResponse.json({ success: false, error: 'Kategori ID zorunludur.' }, { status: 400 });
    }

    const familyId = user.family_id || `fam-${user.id}`;
    const targetId = resolveCategoryIdForFamily(familyId, id);

    // OWASP BOLA: Özel kategoriyi sadece sahibi olan aile silebilir
    const existing = (await db.select().from(categories).where(eq(categories.id, targetId)))[0];
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Kategori bulunamadı.' }, { status: 404 });
    }

    if (!existing.family_id || existing.family_id !== familyId) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim: Bu kategori ailenize ait değil.' }, { status: 403 });
    }

    // Sistem çekirdek kategorileri (aile kopyaları dahil) silinemez
    if (isFamilySeedCategory(targetId, familyId)) {
      return NextResponse.json({ success: false, error: 'Sistem temel kategorileri silinemez. Dilerseniz bütçe limitini 0 yapabilirsiniz.' }, { status: 400 });
    }

    await db.delete(categories).where(and(eq(categories.id, targetId), eq(categories.family_id, familyId)));

    return NextResponse.json({ success: true, message: 'Kategori başarıyla silindi.' });
  } catch (error: unknown) {
    console.error('Delete Category API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
