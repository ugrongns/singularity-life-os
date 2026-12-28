import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { digitalVaultItems, importantDates, petRecords } from '@/db/schema';
import { desc, eq, or, and, sql } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import { getTodayTurkeyDate, diffTurkeyCalendarDays } from '@/lib/date-utils';

const ALLOWED_VAULT_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp'
]);

const MAX_VAULT_DATA_URI_LENGTH = 6.5 * 1024 * 1024; // ~4.5 MB ikili dosya (Base64)

function isValidVaultDocumentUrl(url: unknown): boolean {
  if (url === null || url === undefined || url === '') return true;
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.length > MAX_VAULT_DATA_URI_LENGTH) return false;
  // Yalnızca izinli Base64 Data URI formatına izin ver (javascript:, harici URL, SVG/HTML engelli)
  const match = trimmed.match(/^data:([^;]+);base64,[a-z0-9+/=\s]+$/i);
  if (!match) return false;
  return ALLOWED_VAULT_MIME_TYPES.has(match[1].toLowerCase());
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export async function GET() {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }
    const userId = user.id;

    const todayStr = getTodayTurkeyDate();
    const trYear = Number(todayStr.slice(0, 4));
    const familyId = user.family_id || `fam-${userId}`;
    const vaultItems = await db.select({
          id: digitalVaultItems.id,
          title: digitalVaultItems.title,
          type: digitalVaultItems.type,
          owner: digitalVaultItems.owner,
          issuer: digitalVaultItems.issuer,
          issue_date: digitalVaultItems.issue_date,
          expiry_date: digitalVaultItems.expiry_date,
          remind_days_before: digitalVaultItems.remind_days_before,
          document_number: digitalVaultItems.document_number,
          notes: digitalVaultItems.notes,
          is_family_shared: digitalVaultItems.is_family_shared,
          user_id: digitalVaultItems.user_id,
          family_id: digitalVaultItems.family_id,
          created_at: digitalVaultItems.created_at,
          updated_at: digitalVaultItems.updated_at,
          document_image_url: sql<string>`CASE 
            WHEN ${digitalVaultItems.document_image_url} LIKE 'data:%' 
            THEN '/api/digital-vault/file?id=' || ${digitalVaultItems.id}
            ELSE ${digitalVaultItems.document_image_url} 
          END`,
          has_file: sql<boolean>`CASE 
            WHEN ${digitalVaultItems.document_image_url} IS NOT NULL AND ${digitalVaultItems.document_image_url} != '' 
            THEN 1 
            ELSE 0 
          END`,
          is_pdf: sql<boolean>`CASE 
            WHEN ${digitalVaultItems.document_image_url} LIKE 'data:application/pdf%' OR LOWER(${digitalVaultItems.document_image_url}) LIKE '%.pdf'
            THEN 1 
            ELSE 0 
          END`
        }).from(digitalVaultItems).where(
          familyId
            ? and(eq(digitalVaultItems.family_id, familyId), or(eq(digitalVaultItems.user_id, userId), eq(digitalVaultItems.is_family_shared, 1)))
            : eq(digitalVaultItems.user_id, userId)
        ).orderBy(desc(digitalVaultItems.created_at));
    const dates = await db.select().from(importantDates).where(familyId ? eq(importantDates.family_id, familyId) : eq(importantDates.user_id, userId));
    const pets = await db.select().from(petRecords).where(familyId ? eq(petRecords.family_id, familyId) : eq(petRecords.user_id, userId));

    // Yaklaşan bitiş uyarıları ve Vize (6 ay) uyarısı hesapla (Europe/Istanbul takvim günü)
    const vaultWithAlerts = vaultItems.map((item) => {
      let daysLeft: number | null = null;
      let alertLevel: 'ok' | 'warning' | 'critical' = 'ok';
      let visaWarning = false;

      if (item.expiry_date) {
        const diff = diffTurkeyCalendarDays(item.expiry_date, todayStr);
        if (diff !== null) {
          daysLeft = diff;
          const threshold = item.remind_days_before || 30;

          if (daysLeft <= 0) {
            alertLevel = 'critical';
          } else if (daysLeft <= threshold) {
            alertLevel = 'warning';
          }

          // Pasaport için 6 Ay (180 gün) Vize Uyarısı
          if (item.type === 'passport' && daysLeft <= 180 && daysLeft > 0) {
            visaWarning = true;
          }
        }
      }

      // Dev Base64 verisinin liste sorgusunda çekilip 502 vermesini önle (mock verileri için de güvenli koruma)
      const isBase64 = item.document_image_url && item.document_image_url.startsWith('data:');
      const safeDocumentUrl = isBase64 ? `/api/digital-vault/file?id=${item.id}` : item.document_image_url;
      const isPdf = item.is_pdf !== undefined
        ? Boolean(item.is_pdf)
        : Boolean(
            item.document_image_url &&
            (item.document_image_url.startsWith('data:application/pdf') || item.document_image_url.toLowerCase().endsWith('.pdf'))
          );

      return {
        ...item,
        document_image_url: safeDocumentUrl,
        has_file: item.has_file !== undefined ? Boolean(item.has_file) : !!item.document_image_url,
        is_pdf: isPdf,
        days_left: daysLeft,
        alert_level: alertLevel,
        visa_warning: visaWarning
      };
    });

    // Önemli günler — bu yıl veya gelecek yıl için gün farkı
    const datesWithCountdown = dates.map((d) => {
      if (!d.event_date) return { ...d, days_left: 999, next_date: '' };
      const parts = d.event_date.trim().split(/[-/.]/);
      let mm: number, dd: number;
      if (parts.length >= 3) {
        if (parts[0].length === 4) {
          // YYYY-MM-DD formatı
          mm = parseInt(parts[1], 10);
          dd = parseInt(parts[2], 10);
        } else if (parts[2].length === 4) {
          // DD.MM.YYYY formatı (Türkiye standardı)
          dd = parseInt(parts[0], 10);
          mm = parseInt(parts[1], 10);
        } else {
          mm = parseInt(parts[1], 10);
          dd = parseInt(parts[2], 10);
        }
      } else {
        // MM-DD formatı
        mm = parseInt(parts[0] || '1', 10);
        dd = parseInt(parts[1] || '1', 10);
      }

      if (isNaN(mm) || isNaN(dd) || mm < 1 || mm > 12 || dd < 1 || dd > 31) {
        return { ...d, days_left: 999, next_date: '' };
      }

      let targetYear = trYear;
      let nextDateStr = `${targetYear}-${pad2(mm)}-${pad2(dd)}`;
      let daysLeft = diffTurkeyCalendarDays(nextDateStr, todayStr);
      if (daysLeft !== null && daysLeft < 0) {
        targetYear = trYear + 1;
        nextDateStr = `${targetYear}-${pad2(mm)}-${pad2(dd)}`;
        daysLeft = diffTurkeyCalendarDays(nextDateStr, todayStr);
      }
      return { ...d, days_left: daysLeft ?? 999, next_date: nextDateStr };
    }).sort((a, b) => a.days_left - b.days_left);

    return NextResponse.json({
      success: true,
      data: {
        vaultItems: vaultWithAlerts,
        importantDates: datesWithCountdown,
        pets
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
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }

    const body = await request.json();
    const { section, ...data } = body;
    const now = new Date().toISOString();
    const id = data.id || `${section}-${Date.now()}`;

    const familyId = user.family_id || `fam-${user.id}`;

    if (section === 'vault') {
      if (!isValidVaultDocumentUrl(data.document_image_url)) {
        return NextResponse.json({
          success: false,
          error: 'Geçersiz belge türü. Yalnızca PDF, JPG, PNG veya WEBP formatları desteklenir.'
        }, { status: 400 });
      }
      await db.insert(digitalVaultItems).values({
        id,
        title: data.title,
        type: data.type || 'other',
        owner: data.owner || user.full_name || 'Kullanıcı',
        issuer: data.issuer || null,
        issue_date: data.issue_date || null,
        expiry_date: data.expiry_date || null,
        remind_days_before: parseInt(data.remind_days_before) || 30,
        document_number: data.document_number || null,
        document_image_url: data.document_image_url || null,
        notes: data.notes || null,
        is_family_shared: data.is_family_shared !== undefined ? Number(data.is_family_shared) : 0,
        user_id: user.id,
        family_id: familyId,
        created_at: now,
        updated_at: now
      });
    } else if (section === 'date') {
      await db.insert(importantDates).values({
        id,
        title: data.title,
        person_name: data.person_name,
        event_type: data.event_type || 'birthday',
        event_date: data.event_date,
        remind_days_before: parseInt(data.remind_days_before) || 7,
        gift_ideas: data.gift_ideas || null,
        notes: data.notes || null,
        user_id: user.id,
        family_id: familyId,
        created_at: now,
        updated_at: now
      });
    } else if (section === 'pet') {
      await db.insert(petRecords).values({
        id,
        name: data.name,
        species: data.species || 'Kedi',
        breed: data.breed || null,
        birth_date: data.birth_date || null,
        chip_no: data.chip_no || null,
        vaccinations: data.vaccinations || null,
        vet_name: data.vet_name || null,
        vet_phone: data.vet_phone || null,
        vet_next_date: data.vet_next_date || null,
        notes: data.notes || null,
        user_id: user.id,
        family_id: familyId,
        created_at: now,
        updated_at: now
      });
    } else {
      return NextResponse.json({ success: false, error: 'Geçersiz kayıt bölümü.' }, { status: 400 });
    }

    return NextResponse.json({ success: true, id, message: 'Kayıt eklendi!' });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }

    const body = await request.json();
    const { section, id, ...data } = body;
    const now = new Date().toISOString();
    const familyId = user.family_id || `fam-${user.id}`;

    if (!id) return NextResponse.json({ success: false, error: 'ID gerekli' }, { status: 400 });

    if (section === 'vault') {
      const isUnchangedFileProxy =
        typeof data.document_image_url === 'string' &&
        data.document_image_url.trim() === `/api/digital-vault/file?id=${id}`;
      if (!isUnchangedFileProxy && !isValidVaultDocumentUrl(data.document_image_url)) {
        return NextResponse.json({
          success: false,
          error: 'Geçersiz belge türü veya boyutu. Yalnızca 4.5 MB altı PDF, JPG, PNG veya WEBP formatları desteklenir.'
        }, { status: 400 });
      }

      // Mahremiyet & BOLA: Sahip veya (aynı aile + paylaşımlı) kayıtlar düzenlenebilir; master hesap özel belgeyi değiştiremez
      const existing = (await db.select().from(digitalVaultItems).where(
        and(
          eq(digitalVaultItems.id, id),
          or(
            eq(digitalVaultItems.user_id, user.id),
            and(eq(digitalVaultItems.family_id, familyId), eq(digitalVaultItems.is_family_shared, 1))
          )
        )
      ).limit(1))[0];

      if (!existing) {
        return NextResponse.json({ success: false, error: 'Belge bulunamadı veya düzenleme yetkiniz yok.' }, { status: 403 });
      }

      const parsedRemind = parseInt(data.remind_days_before, 10);
      const isOwner = existing.user_id === user.id;
      const vaultUpdatePayload: Record<string, unknown> = {
        title: data.title,
        type: data.type,
        owner: data.owner,
        issuer: data.issuer || null,
        issue_date: data.issue_date || null,
        expiry_date: data.expiry_date || null,
        remind_days_before: Number.isNaN(parsedRemind) ? 30 : parsedRemind,
        document_number: data.document_number || null,
        notes: data.notes || null,
        is_family_shared: isOwner && data.is_family_shared !== undefined ? (Number(data.is_family_shared) === 1 ? 1 : 0) : existing.is_family_shared,
        updated_at: now
      };
      if (!isUnchangedFileProxy) {
        vaultUpdatePayload.document_image_url = data.document_image_url || null;
      }

      await db.update(digitalVaultItems).set(vaultUpdatePayload).where(eq(digitalVaultItems.id, existing.id));
    } else if (section === 'date') {
      const existing = (await db.select({ id: importantDates.id }).from(importantDates).where(
        and(
          eq(importantDates.id, id),
          or(eq(importantDates.user_id, user.id), eq(importantDates.family_id, familyId))
        )
      ).limit(1))[0];

      if (!existing) {
        return NextResponse.json({ success: false, error: 'Önemli gün kaydı bulunamadı veya yetkiniz yok.' }, { status: 403 });
      }

      await db.update(importantDates).set({
        title: data.title,
        person_name: data.person_name,
        event_type: data.event_type,
        event_date: data.event_date,
        remind_days_before: parseInt(data.remind_days_before) || 7,
        gift_ideas: data.gift_ideas,
        notes: data.notes,
        updated_at: now
      }).where(eq(importantDates.id, existing.id));
    } else if (section === 'pet') {
      const existing = (await db.select({ id: petRecords.id }).from(petRecords).where(
        and(
          eq(petRecords.id, id),
          or(eq(petRecords.user_id, user.id), eq(petRecords.family_id, familyId))
        )
      ).limit(1))[0];

      if (!existing) {
        return NextResponse.json({ success: false, error: 'Evcil hayvan kaydı bulunamadı veya yetkiniz yok.' }, { status: 403 });
      }

      await db.update(petRecords).set({
        name: data.name,
        species: data.species,
        breed: data.breed,
        birth_date: data.birth_date,
        chip_no: data.chip_no,
        vaccinations: data.vaccinations,
        vet_name: data.vet_name,
        vet_phone: data.vet_phone,
        vet_next_date: data.vet_next_date,
        notes: data.notes,
        updated_at: now
      }).where(eq(petRecords.id, existing.id));
    } else {
      return NextResponse.json({ success: false, error: 'Geçersiz kayıt bölümü.' }, { status: 400 });
    }

    return NextResponse.json({ success: true, message: 'Güncellendi!' });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const section = searchParams.get('section');
    if (!id) return NextResponse.json({ success: false, error: 'Kayıt ID gereklidir.' }, { status: 400 });
    const familyId = user.family_id || `fam-${user.id}`;

    if (section === 'vault') {
      // Mahremiyet & BOLA: Özel belgeyi (is_family_shared=0) yalnızca sahibi silebilir
      const existing = (await db.select({ id: digitalVaultItems.id }).from(digitalVaultItems).where(
        and(
          eq(digitalVaultItems.id, id),
          user.is_master_account === 1
            ? or(
                eq(digitalVaultItems.user_id, user.id),
                and(eq(digitalVaultItems.family_id, familyId), eq(digitalVaultItems.is_family_shared, 1))
              )
            : eq(digitalVaultItems.user_id, user.id)
        )
      ).limit(1))[0];

      if (!existing) {
        return NextResponse.json({ success: false, error: 'Belge bulunamadı veya silme yetkiniz yok.' }, { status: 403 });
      }
      await db.delete(digitalVaultItems).where(eq(digitalVaultItems.id, existing.id));
    } else if (section === 'date') {
      const existing = (await db.select({ id: importantDates.id }).from(importantDates).where(
        and(
          eq(importantDates.id, id),
          user.is_master_account === 1 ? eq(importantDates.family_id, familyId) : eq(importantDates.user_id, user.id)
        )
      ).limit(1))[0];

      if (!existing) {
        return NextResponse.json({ success: false, error: 'Önemli gün kaydı bulunamadı veya silme yetkiniz yok.' }, { status: 403 });
      }
      await db.delete(importantDates).where(eq(importantDates.id, existing.id));
    } else if (section === 'pet') {
      const existing = (await db.select({ id: petRecords.id }).from(petRecords).where(
        and(
          eq(petRecords.id, id),
          user.is_master_account === 1 ? eq(petRecords.family_id, familyId) : eq(petRecords.user_id, user.id)
        )
      ).limit(1))[0];

      if (!existing) {
        return NextResponse.json({ success: false, error: 'Evcil hayvan kaydı bulunamadı veya silme yetkiniz yok.' }, { status: 403 });
      }
      await db.delete(petRecords).where(eq(petRecords.id, existing.id));
    } else {
      return NextResponse.json({ success: false, error: 'Geçersiz kayıt bölümü.' }, { status: 400 });
    }

    return NextResponse.json({ success: true, message: 'Silindi!' });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
