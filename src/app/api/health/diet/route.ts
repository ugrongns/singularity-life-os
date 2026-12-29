import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { dietMealOptions, nutritionMeals } from '@/db/schema';
import { getAuthUser } from '@/lib/auth';
import { eq, asc, and, or, isNull } from 'drizzle-orm';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import { resolveAuthorizedMemberId } from '@/lib/nutrition-memory';

function parseNum(v: unknown, fallback = 0): number {
  if (v === undefined || v === null || v === '') return fallback;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return isNaN(n) ? fallback : n;
}

export async function GET() {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });

    const familyId = user.family_id || `fam-${user.id}`;

    // Kullanıcıya/aileye ait veya sistem varsayılanı (user_id IS NULL AND family_id IS NULL) menüler
    const options = await db.select().from(dietMealOptions).where(
      or(
        eq(dietMealOptions.user_id, user.id),
        eq(dietMealOptions.family_id, familyId),
        and(isNull(dietMealOptions.user_id), isNull(dietMealOptions.family_id))
      )
    ).orderBy(asc(dietMealOptions.option_number));

    const parsedOptions = options.map((opt) => {
      let checklist: string[] = [];
      try {
        checklist = JSON.parse(opt.items_checklist || '[]');
      } catch {
        checklist = opt.items_checklist ? [opt.items_checklist] : [];
      }
      return {
        ...opt,
        checklist
      };
    });

    return NextResponse.json({
      success: true,
      data: parsedOptions
    });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });

    const familyId = user.family_id || `fam-${user.id}`;
    const body = await req.json();

    // 1. Yeni Diyet Menüsü Şablonu Ekleme İşlemi
    if (body.action === 'create') {
      const { title, meal_type, description, checklist, calories, protein_g, carbs_g, fat_g, option_number } = body;
      if (!title) {
        return NextResponse.json({ success: false, error: 'Öğün başlığı zorunludur.' }, { status: 400 });
      }

      const now = new Date().toISOString();
      const newOptionId = `diet-opt-${Date.now()}`;
      const itemsJson = JSON.stringify(Array.isArray(checklist) ? checklist : []);

      await db.insert(dietMealOptions).values({
        id: newOptionId,
        user_id: user.id,
        family_id: familyId,
        meal_type: meal_type || 'breakfast',
        option_number: Number(option_number) || 1,
        title: title.trim(),
        description: description?.trim() || '',
        items_checklist: itemsJson,
        calories: parseNum(calories, 0),
        protein_g: parseNum(protein_g, 0),
        carbs_g: parseNum(carbs_g, 0),
        fat_g: parseNum(fat_g, 0),
        created_at: now,
        updated_at: now
      });

      return NextResponse.json({
        success: true,
        message: '✅ Yeni diyet menüsü başarıyla kaydedildi!',
        id: newOptionId
      });
    }

    // 2. Mevcut Menüyü Günlük Beslenmeye / Makrolara İşleme İşlemi (Varsayılan)
    const { custom_title, calories, protein_g, carbs_g, fat_g, meal_type, member_id } = body;

    const now = new Date().toISOString();
    const today = getTodayTurkeyDate();

    const userId = user.id;

    // Aile üyesi sahipliğini doğrula (OWASP BOLA koruması)
    const { memberId, authorized, isPrimarySelf } = await resolveAuthorizedMemberId(userId, familyId, member_id);
    if (!authorized) {
      return NextResponse.json({ success: false, error: 'Seçilen aile üyesine erişim yetkiniz yok.' }, { status: 403 });
    }

    const mealId = `meal-${Date.now()}`;
    const finalMealType = meal_type || 'breakfast';

    // Falsy 0 ezilmesini önleyen güvenli parsing
    const cal = parseNum(calories, 0);
    const pro = parseNum(protein_g, 0);
    const crb = parseNum(carbs_g, 0);
    const fat = parseNum(fat_g, 0);

    await db.insert(nutritionMeals).values({
      id: mealId,
      member_id: memberId,
      user_id: userId,
      family_id: familyId,
      name: custom_title || 'Diyetisyen Menüsü Öğünü',
      meal_type: finalMealType,
      calories: cal,
      protein_g: pro,
      carbs_g: crb,
      fat_g: fat,
      portion_multiplier: 1.0,
      date: today,
      is_verified: 1,
      is_family_shared: 0,
      sync_status: 'synced',
      device_id: 'web-client',
      created_at: now,
      updated_at: now
    });

    // Event Bus üzerinden beslenme olayını bildir (yalnızca birincil kullanıcı kapsamı kişisel kalori alışkanlığını günceller)
    if (isPrimarySelf !== false) {
      try {
        const { eventBus, EVENTS } = await import('@/lib/events');
        await eventBus.emit(EVENTS.DIET_MEAL_RECORDED, {
          mealId,
          name: custom_title || 'Diyetisyen Menüsü Öğünü',
          calories: cal,
          protein_g: pro,
          carbs_g: crb,
          fat_g: fat,
          date: today,
          userId,
          familyId,
          isPrimarySelf: true
        });
      } catch (e) {
        console.warn('EventBus emit failed:', e);
      }
    }

    return NextResponse.json({
      success: true,
      message: `📋 "${custom_title}" diyetisyen menüsünden seçilerek beslenmenize işlendi!`
    });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

async function findAuthorizedDietOption(id: string, userId: string, familyId: string) {
  const rows = await db
    .select()
    .from(dietMealOptions)
    .where(
      and(
        eq(dietMealOptions.id, id),
        or(
          eq(dietMealOptions.user_id, userId),
          eq(dietMealOptions.family_id, familyId),
          and(isNull(dietMealOptions.user_id), isNull(dietMealOptions.family_id))
        )
      )
    )
    .limit(1);
  return rows[0] || null;
}

export async function PUT(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });

    const body = await req.json();
    const { id, title, meal_type, description, checklist, calories, protein_g, carbs_g, fat_g, option_number } = body;

    if (!id || !title) {
      return NextResponse.json({ success: false, error: 'Menü ID ve başlık zorunludur.' }, { status: 400 });
    }

    const familyId = user.family_id || `fam-${user.id}`;
    const target = await findAuthorizedDietOption(id, user.id, familyId);

    if (!target) {
      return NextResponse.json({ success: false, error: 'Menü bulunamadı veya güncelleme yetkiniz yok.' }, { status: 403 });
    }

    const now = new Date().toISOString();
    const itemsJson = JSON.stringify(Array.isArray(checklist) ? checklist : []);

    await db.update(dietMealOptions)
      .set({
        title: title.trim(),
        meal_type: meal_type || 'breakfast',
        option_number: Number(option_number) || 1,
        description: description?.trim() || '',
        items_checklist: itemsJson,
        calories: parseNum(calories, 0),
        protein_g: parseNum(protein_g, 0),
        carbs_g: parseNum(carbs_g, 0),
        fat_g: parseNum(fat_g, 0),
        user_id: target.user_id ?? user.id,
        family_id: target.family_id ?? familyId,
        updated_at: now
      })
      .where(eq(dietMealOptions.id, id));

    return NextResponse.json({
      success: true,
      message: '✅ Diyet menüsü başarıyla güncellendi!'
    });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Silinecek menü ID belirtilmedi.' }, { status: 400 });
    }

    const familyId = user.family_id || `fam-${user.id}`;
    const target = await findAuthorizedDietOption(id, user.id, familyId);

    if (!target) {
      return NextResponse.json({ success: false, error: 'Menü bulunamadı veya silme yetkiniz yok.' }, { status: 403 });
    }

    await db.delete(dietMealOptions).where(eq(dietMealOptions.id, id));

    return NextResponse.json({
      success: true,
      message: '🗑️ Diyet menüsü silindi.'
    });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
