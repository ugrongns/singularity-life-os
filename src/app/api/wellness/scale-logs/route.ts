import { NextResponse } from 'next/server';
import { db, initDatabase } from '@/db';
import { smartScaleLogs, biometrics, userHealthProfile } from '@/db/schema';
import { getAuthUser } from '@/lib/auth';
import { desc, eq, and, or, like } from 'drizzle-orm';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import { resolveOptionalHealthMemberScope } from '@/lib/nutrition-memory';
import {
  buildHealthMemberFilter,
  findScopedHealthProfile,
  resolveProfileEffectiveMemberId
} from '@/lib/health-water';

function parseOptionalNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const cleaned = typeof val === 'string' ? val.replace(',', '.').trim() : val;
  if (cleaned === '') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && !Number.isNaN(num) ? num : null;
}

function parseOptionalInteger(val: unknown): number | null {
  const num = parseOptionalNumber(val);
  return num !== null ? Math.round(num) : null;
}

function normalizeScaleMeasurementDate(rawInput: unknown, fallbackToday: string): string {
  if (typeof rawInput !== 'string') return fallbackToday;
  const trimmed = rawInput.trim();
  if (!trimmed) return fallbackToday;
  const normalizedForParse = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(trimmed)
    ? trimmed.replace(' ', 'T')
    : trimmed;
  if (Number.isNaN(Date.parse(normalizedForParse))) {
    return fallbackToday;
  }
  return trimmed;
}

export async function GET(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const checkDate = searchParams.get('check_date');
    const rawMemberId = searchParams.get('member_id');
    const familyId = user.family_id || `fam-${user.id}`;
    const scope = await resolveOptionalHealthMemberScope(user.id, familyId, rawMemberId);
    if (!scope.authorized) {
      return NextResponse.json({ success: false, error: 'Seçilen aile üyesine erişim yetkiniz yok.' }, { status: 403 });
    }

    const memberCondition = buildHealthMemberFilter(smartScaleLogs.member_id, scope);

    // Duplicate kontrol modu: belirli bir tarihteki (saatli kayıtlar dahil) kayıt sayısını döndür
    if (checkDate) {
      const cleanDay = checkDate.trim().slice(0, 10);
      const dateMatch = /^\d{4}-\d{2}-\d{2}$/.test(cleanDay)
        ? or(eq(smartScaleLogs.measurement_date, cleanDay), like(smartScaleLogs.measurement_date, `${cleanDay}%`))
        : eq(smartScaleLogs.measurement_date, checkDate.trim());
      const existing = await db.select().from(smartScaleLogs)
        .where(and(dateMatch, eq(smartScaleLogs.user_id, user.id), memberCondition));
      return NextResponse.json({ exists: existing.length > 0, count: existing.length, date: checkDate });
    }

    const logs = await db.select().from(smartScaleLogs)
      .where(and(eq(smartScaleLogs.user_id, user.id), memberCondition))
      .orderBy(desc(smartScaleLogs.measurement_date));

    let profile: { gender: 'male' | 'female' | null; height_cm: number | null; age_years: number | null } = {
      gender: null,
      height_cm: null,
      age_years: null
    };
    try {
      const healthProfile = await findScopedHealthProfile(user.id, scope);
      if (healthProfile) {
        const rawGender = healthProfile.gender;
        profile = {
          gender: rawGender === 'male' || rawGender === 'female' ? rawGender : null,
          height_cm: typeof healthProfile.height_cm === 'number' ? healthProfile.height_cm : null,
          age_years: typeof healthProfile.age_years === 'number' ? healthProfile.age_years : null
        };
      }
    } catch (profileErr) {
      console.warn('Scale profile fetch notice:', profileErr);
    }

    return NextResponse.json({ success: true, data: logs, profile });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Tartı verileri alınamadı.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    const body = await req.json();

    const now = new Date().toISOString();
    const logId = `scale-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const todayStr = getTodayTurkeyDate();
    const familyId = user.family_id || `fam-${user.id}`;
    const urlMemberId = req.url ? new URL(req.url).searchParams.get('member_id') : null;
    const scope = await resolveOptionalHealthMemberScope(user.id, familyId, body.member_id ?? urlMemberId);
    if (!scope.authorized) {
      return NextResponse.json({ success: false, error: 'Seçilen aile üyesine erişim yetkiniz yok.' }, { status: 403 });
    }

    // Geçerli tarih/saat kontrolü (Saat bilgisi varsa measurement_datetime öncelikli korunur)
    const measurementDate = normalizeScaleMeasurementDate(
      body.measurement_datetime || body.measurement_date,
      todayStr
    );

    // Ağırlık doğrulama: Pozitif ve makul aralıkta geçerli bir sayı olmalı
    const weightKg = parseOptionalNumber(body.weight_kg);
    if (weightKg === null || weightKg <= 0 || weightKg > 500) {
      return NextResponse.json({
        success: false,
        error: 'Geçersiz ağırlık değeri. Ağırlık 0\'dan büyük (en fazla 500 kg) pozitif bir sayı olmalıdır.'
      }, { status: 400 });
    }

    const bodyFatPercent = parseOptionalNumber(body.body_fat_percent);

    await db.insert(smartScaleLogs).values({
      id: logId,
      member_id: scope.memberId,
      user_id: user.id,
      family_id: familyId,
      measurement_date: measurementDate,
      weight_kg: weightKg,
      bmi: parseOptionalNumber(body.bmi),
      body_fat_percent: bodyFatPercent,
      body_fat_mass_kg: parseOptionalNumber(body.body_fat_mass_kg),
      skeletal_muscle_percent: parseOptionalNumber(body.skeletal_muscle_percent),
      skeletal_muscle_mass_kg: parseOptionalNumber(body.skeletal_muscle_mass_kg),
      muscle_percent: parseOptionalNumber(body.muscle_percent),
      muscle_mass_kg: parseOptionalNumber(body.muscle_mass_kg),
      water_percent: parseOptionalNumber(body.water_percent),
      water_mass_kg: parseOptionalNumber(body.water_mass_kg),
      visceral_fat_rating: parseOptionalNumber(body.visceral_fat_rating),
      bone_mass_kg: parseOptionalNumber(body.bone_mass_kg),
      bmr_calories: parseOptionalNumber(body.bmr_calories),
      protein_percent: parseOptionalNumber(body.protein_percent),
      obesity_degree_percent: parseOptionalNumber(body.obesity_degree_percent),
      metabolic_age: parseOptionalNumber(body.metabolic_age),
      fat_free_mass_kg: parseOptionalNumber(body.fat_free_mass_kg),
      actual_age: parseOptionalInteger(body.actual_age),
      height_cm: parseOptionalInteger(body.height_cm),
      notes: typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : null,
      created_at: now,
      updated_at: now
    });

    // Genel biometrics tablosuna da kaydet
    try {
      await db.insert(biometrics).values({
        id: `bio-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        member_id: scope.memberId,
        user_id: user.id,
        family_id: familyId,
        date: measurementDate.slice(0, 10),
        weight_kg: weightKg,
        body_fat_percent: bodyFatPercent,
        notes: 'Akıllı tartı taraması ile eklendi',
        created_at: now,
        updated_at: now
      });
    } catch (bioErr) {
      console.warn('Biometrics sync notice:', bioErr);
    }

    return NextResponse.json({
      success: true,
      message: '⚖️ Akıllı tartı ölçümü başarıyla kaydedildi!',
      data: { id: logId }
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Ölçüm kaydedilemedi.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    let targetId = searchParams.get('id')?.trim() || '';
    if (!targetId) {
      const body = await req.json().catch(() => ({}));
      if (typeof body?.id === 'string') {
        targetId = body.id.trim();
      }
    }

    if (!targetId) {
      return NextResponse.json({ success: false, error: 'Silinecek ölçüm ID gereklidir.' }, { status: 400 });
    }

    const existingRows = await db.select().from(smartScaleLogs)
      .where(and(eq(smartScaleLogs.id, targetId), eq(smartScaleLogs.user_id, user.id)))
      .limit(1);
    const target = existingRows[0];

    if (!target) {
      return NextResponse.json({ success: false, error: 'Ölçüm kaydı bulunamadı veya bu işlem için yetkiniz yok.' }, { status: 403 });
    }

    await db.delete(smartScaleLogs)
      .where(and(eq(smartScaleLogs.id, targetId), eq(smartScaleLogs.user_id, user.id)));

    // Tarama sırasında biometrics tablosuna eşzamanlı eklenen tekil satırı da temizle
    try {
      const matchedBios = await db.select().from(biometrics).where(
        and(
          eq(biometrics.user_id, user.id),
          eq(biometrics.date, target.measurement_date.slice(0, 10)),
          eq(biometrics.weight_kg, target.weight_kg),
          eq(biometrics.notes, 'Akıllı tartı taraması ile eklendi')
        )
      ).limit(1);

      if (matchedBios[0]) {
        await db.delete(biometrics).where(and(eq(biometrics.id, matchedBios[0].id), eq(biometrics.user_id, user.id)));
      }
    } catch (bioErr) {
      console.warn('Biometrics cleanup notice:', bioErr);
    }

    return NextResponse.json({
      success: true,
      message: '🗑️ Akıllı tartı ölçümü silindi!'
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Ölçüm silinemedi.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const body = await req.json();
    const familyId = user.family_id || `fam-${user.id}`;
    const urlMemberId = req.url ? new URL(req.url).searchParams.get('member_id') : null;
    const scope = await resolveOptionalHealthMemberScope(user.id, familyId, body.member_id ?? urlMemberId);
    if (!scope.authorized) {
      return NextResponse.json({ success: false, error: 'Seçilen aile üyesine erişim yetkiniz yok.' }, { status: 403 });
    }

    const rawGender = body.gender;
    let normalizedGender: 'male' | 'female' | null | undefined = undefined;
    if (rawGender === 'male' || rawGender === 'female') {
      normalizedGender = rawGender;
    } else if (rawGender === null || rawGender === '') {
      normalizedGender = null;
    } else if (rawGender !== undefined) {
      return NextResponse.json({ success: false, error: 'Geçersiz cinsiyet değeri.' }, { status: 400 });
    }

    let normalizedHeight: number | null | undefined = undefined;
    if (body.height_cm !== undefined) {
      if (body.height_cm === null || body.height_cm === '') {
        normalizedHeight = null;
      } else {
        const h = parseOptionalInteger(body.height_cm);
        if (h === null || h < 80 || h > 250) {
          return NextResponse.json({ success: false, error: 'Boy 80 ile 250 cm arasında olmalıdır.' }, { status: 400 });
        }
        normalizedHeight = h;
      }
    }

    let normalizedAge: number | null | undefined = undefined;
    if (body.age_years !== undefined) {
      if (body.age_years === null || body.age_years === '') {
        normalizedAge = null;
      } else {
        const a = parseOptionalInteger(body.age_years);
        if (a === null || a < 5 || a > 120) {
          return NextResponse.json({ success: false, error: 'Yaş 5 ile 120 arasında olmalıdır.' }, { status: 400 });
        }
        normalizedAge = a;
      }
    }

    const now = new Date().toISOString();
    const effectiveMemberId = resolveProfileEffectiveMemberId(scope);
    const existing = await findScopedHealthProfile(user.id, scope);

    const nextGender = normalizedGender !== undefined ? normalizedGender : (existing?.gender === 'male' || existing?.gender === 'female' ? existing.gender : null);
    const nextHeight = normalizedHeight !== undefined ? normalizedHeight : (existing?.height_cm ?? null);
    const nextAge = normalizedAge !== undefined ? normalizedAge : (existing?.age_years ?? null);

    if (existing) {
      await db.update(userHealthProfile).set({
        gender: nextGender,
        height_cm: nextHeight,
        age_years: nextAge,
        updated_at: now
      }).where(eq(userHealthProfile.id, existing.id));
    } else {
      await db.insert(userHealthProfile).values({
        id: effectiveMemberId ? `hp-${user.id}-${effectiveMemberId}` : `hp-${user.id}`,
        member_id: effectiveMemberId,
        daily_calorie_target: 2200,
        target_protein_g: 140,
        target_carbs_g: 180,
        target_fat_g: 65,
        daily_water_target_ml: 2500,
        consumed_water_ml: 0,
        active_fasting_protocol: '16:8',
        gender: nextGender,
        height_cm: nextHeight,
        age_years: nextAge,
        user_id: user.id,
        family_id: familyId,
        created_at: now,
        updated_at: now
      });
    }

    return NextResponse.json({
      success: true,
      message: 'Biyometrik referans profili güncellendi.',
      profile: {
        gender: nextGender,
        height_cm: nextHeight,
        age_years: nextAge
      }
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Referans profili güncellenemedi.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
