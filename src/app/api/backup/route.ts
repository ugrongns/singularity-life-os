import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import * as schema from '@/db/schema';
import { eq, or, and, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import crypto from 'crypto';
import { getAuthUser } from '@/lib/auth';

import { SAFE_EXPORT_TABLES, CHILD_TABLE_PARENT_REFS, OPTIONAL_TABLE_PARENT_REFS } from '@/lib/backup-tables';
import { getTodayTurkeyDate } from '@/lib/date-utils';

type DynamicBackupTable = PgTable & {
  id?: PgColumn;
  user_id?: PgColumn;
  family_id?: PgColumn;
  is_family_shared?: PgColumn;
  vehicle_id?: PgColumn;
  meal_id?: PgColumn;
  book_id?: PgColumn;
};

async function fetchSafeData(userId: string, familyId: string) {
  const exportData: Record<string, Array<Record<string, unknown>>> = {};

  // İlgili ailenin paylaşılan/kişisel araçlarını ve öğünlerini tespit et (İlişkisel filtreleme & mahremiyet için)
  const userVehicles = await db.select({ id: schema.vehicles.id }).from(schema.vehicles)
    .where(or(
      eq(schema.vehicles.user_id, userId),
      and(eq(schema.vehicles.family_id, familyId), eq(schema.vehicles.is_family_shared, 1))
    ));
  const vIds = userVehicles.map(v => v.id);

  const userMeals = await db.select({ id: schema.nutritionMeals.id }).from(schema.nutritionMeals)
    .where(or(
      eq(schema.nutritionMeals.user_id, userId),
      and(eq(schema.nutritionMeals.family_id, familyId), eq(schema.nutritionMeals.is_family_shared, 1))
    ));
  const mIds = userMeals.map(m => m.id);

  // 1. Güvenli genel tablolar (Kullanıcı ve Aile İzolasyonlu)
  for (const { name, table } of SAFE_EXPORT_TABLES) {
    try {
      const t = table as DynamicBackupTable;

      // Aile ana tablosu (1. Sırada bağımlılık çözümü)
      if (name === 'families' && t.id) {
        exportData[name] = await db.select().from(t).where(eq(t.id, familyId));
      }
      // Araç alt tabloları (yalnızca bu ailenin araçlarına ait olanlar)
      else if ((name === 'vehicle_maintenance_records' || name === 'vehicle_fuel_logs' || name === 'vehicle_legal_reminders') && t.vehicle_id) {
        if (vIds.length > 0) {
          exportData[name] = await db.select().from(t).where(inArray(t.vehicle_id, vIds));
        } else {
          exportData[name] = [];
        }
      }
      // Beslenme alt kalemleri (yalnızca bu kullanıcı/ailenin öğünlerine ait olanlar)
      else if (name === 'nutrition_meal_items' && t.meal_id) {
        if (mIds.length > 0) {
          exportData[name] = await db.select().from(t).where(inArray(t.meal_id, mIds));
        } else {
          exportData[name] = [];
        }
      }
      // Kişisel okuma seansları ve okuma profili yalnızca oturum sahibine aittir
      else if ((name === 'reading_sessions' || name === 'user_reading_profile') && t.user_id) {
        exportData[name] = await db.select().from(t).where(eq(t.user_id, userId));
      }
      // Kitap alıntıları yalnızca kullanıcının kendi alıntıları veya görülebilen aile kitaplarına aittir
      else if (name === 'book_quotes' && t.user_id && t.book_id) {
        const bIds = (exportData['books'] || []).map((b) => String(b.id || '')).filter(Boolean);
        exportData[name] = bIds.length > 0
          ? await db.select().from(t).where(or(eq(t.user_id, userId), inArray(t.book_id, bIds)))
          : await db.select().from(t).where(eq(t.user_id, userId));
      }
      // Hem family_id hem user_id içeren tablolar (is_family_shared varsa özel kayıtlar diğer üyelere sızmaz)
      else if (t.family_id && t.user_id) {
        const whereExpr = t.is_family_shared
          ? name === 'wallets_accounts'
            ? or(
                eq(t.user_id, userId),
                and(eq(t.family_id, familyId), eq(t.is_family_shared, 1)),
                and(eq(t.family_id, familyId), isNull(t.user_id))
              )
            : or(
                eq(t.user_id, userId),
                and(eq(t.family_id, familyId), eq(t.is_family_shared, 1))
              )
          : or(eq(t.user_id, userId), eq(t.family_id, familyId));

        exportData[name] = await db.select().from(t).where(whereExpr);
      }
      // Yalnızca family_id içeren tablolar
      else if (t.family_id) {
        exportData[name] = await db.select().from(t).where(
          eq(t.family_id, familyId)
        );
      }
      // Yalnızca user_id içeren tablolar
      else if (t.user_id) {
        exportData[name] = await db.select().from(t).where(
          eq(t.user_id, userId)
        );
      }
      // İzolasyon kolonu olmayan tablolar asla tüm veritabanını dışa aktarmaz
      else {
        exportData[name] = [];
      }
    } catch {
      exportData[name] = [];
    }
  }

  // 2. Kullanıcı tablosu: Yalnızca kendi kullanıcısı veya aile üyeleri (Parola hash ve salt'ları kesinlikle DAHİL ETME!)
  try {
    const rawUsers = await db.select().from(schema.users).where(
      or(eq(schema.users.id, userId), eq(schema.users.family_id, familyId))
    );
    exportData['users'] = rawUsers.map(u => ({
      id: u.id,
      username: u.username,
      full_name: u.full_name,
      email: u.email,
      role: u.role,
      avatar_emoji: u.avatar_emoji,
      created_at: u.created_at,
      updated_at: u.updated_at
    }));
  } catch {
    exportData['users'] = [];
  }

  return exportData;
}

async function fetchBackupSummary(userId: string, familyId: string): Promise<{ totalRecords: number; sizeKb: number }> {
  const [userVehicles, userMeals, userBooks] = await Promise.all([
    db.select({ id: schema.vehicles.id }).from(schema.vehicles).where(
      or(
        eq(schema.vehicles.user_id, userId),
        and(eq(schema.vehicles.family_id, familyId), eq(schema.vehicles.is_family_shared, 1))
      )
    ),
    db.select({ id: schema.nutritionMeals.id }).from(schema.nutritionMeals).where(
      or(
        eq(schema.nutritionMeals.user_id, userId),
        and(eq(schema.nutritionMeals.family_id, familyId), eq(schema.nutritionMeals.is_family_shared, 1))
      )
    ),
    db.select({ id: schema.books.id }).from(schema.books).where(
      or(
        eq(schema.books.user_id, userId),
        and(eq(schema.books.family_id, familyId), eq(schema.books.is_family_shared, 1))
      )
    )
  ]);

  const vIds = userVehicles.map(v => v.id);
  const mIds = userMeals.map(m => m.id);
  const bIds = Array.isArray(userBooks) ? userBooks.map(b => b.id).filter(Boolean) : [];

  const countPromises = SAFE_EXPORT_TABLES.map(async ({ name, table }) => {
    try {
      const t = table as DynamicBackupTable;
      let whereExpr: SQL | undefined;

      if (name === 'families' && t.id) {
        whereExpr = eq(t.id, familyId);
      } else if ((name === 'vehicle_maintenance_records' || name === 'vehicle_fuel_logs' || name === 'vehicle_legal_reminders') && t.vehicle_id) {
        if (vIds.length === 0) return 0;
        whereExpr = inArray(t.vehicle_id, vIds);
      } else if (name === 'nutrition_meal_items' && t.meal_id) {
        if (mIds.length === 0) return 0;
        whereExpr = inArray(t.meal_id, mIds);
      } else if ((name === 'reading_sessions' || name === 'user_reading_profile') && t.user_id) {
        whereExpr = eq(t.user_id, userId);
      } else if (name === 'book_quotes' && t.user_id && t.book_id) {
        whereExpr = bIds.length > 0
          ? or(eq(t.user_id, userId), inArray(t.book_id, bIds))
          : eq(t.user_id, userId);
      } else if (t.family_id && t.user_id) {
        whereExpr = t.is_family_shared
          ? name === 'wallets_accounts'
            ? or(
                eq(t.user_id, userId),
                and(eq(t.family_id, familyId), eq(t.is_family_shared, 1)),
                and(eq(t.family_id, familyId), isNull(t.user_id))
              )
            : or(
                eq(t.user_id, userId),
                and(eq(t.family_id, familyId), eq(t.is_family_shared, 1))
              )
          : or(eq(t.user_id, userId), eq(t.family_id, familyId));
      } else if (t.family_id) {
        whereExpr = eq(t.family_id, familyId);
      } else if (t.user_id) {
        whereExpr = eq(t.user_id, userId);
      } else {
        return 0;
      }

      const rows = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(t)
        .where(whereExpr);
      return Number(rows[0]?.count) || 0;
    } catch {
      return 0;
    }
  });

  const userCountPromise = db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.users)
    .where(or(eq(schema.users.id, userId), eq(schema.users.family_id, familyId)))
    .then(rows => Number(rows[0]?.count) || 0)
    .catch(() => 0);

  const counts = await Promise.all([...countPromises, userCountPromise]);
  const totalRecords = counts.reduce((sum, n) => sum + n, 0);
  // Hafif özet tahmini (satır başı ~0.5 KB); tam JSON serileştirme yalnızca indirme/export sırasında yapılır
  const sizeKb = Math.max(1, Math.round(totalRecords * 0.5));
  return { totalRecords, sizeKb };
}

export async function GET(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }

    const familyId = user.family_id || `fam-${user.id}`;
    const { searchParams } = new URL(req.url, 'http://localhost');
    const download = searchParams.get('download');

    // Eğer doğrudan dosya indirilmek isteniyorsa tam veriyi çek ve indir
    if (download === 'true') {
      const exportData = await fetchSafeData(user.id, familyId);
      const totalRecords = Object.values(exportData).reduce((sum, rows) => sum + rows.length, 0);
      const now = new Date();
      const dateStr = getTodayTurkeyDate(now);
      const payload = JSON.stringify({
        exported_at: now.toISOString(),
        version: '1.0.0',
        database: 'Supabase PostgreSQL',
        total_records: totalRecords,
        tables_count: SAFE_EXPORT_TABLES.length,
        data: exportData
      }, null, 2);

      return new Response(payload, {
        headers: {
          'Content-Type': 'application/json',
          'Content-Disposition': `attachment; filename="singularity-backup-${dateStr}.json"`
        }
      });
    }

    // Durum özeti için tüm tabloları SELECT * ile indirmek yerine hafif COUNT(*) özeti çalıştır
    const { totalRecords, sizeKb } = await fetchBackupSummary(user.id, familyId);
    const todayTr = getTodayTurkeyDate();

    return NextResponse.json({
      success: true,
      data: {
        last_backup: {
          name: 'Supabase Otomatik Bulut Yedeği',
          size_kb: sizeKb,
          created_at: new Date().toISOString(),
          is_cloud: true
        },
        backup_count: 1,
        backups: [
          {
            name: `singularity-supabase-${todayTr}.json`,
            size_kb: sizeKb,
            created_at: new Date().toISOString(),
            is_encrypted: false
          }
        ],
        db_size_kb: sizeKb,
        total_records: totalRecords,
        tables_count: SAFE_EXPORT_TABLES.length + 1,
        status: 'cloud_active',
        database_engine: 'Supabase PostgreSQL',
        message: 'Veritabanı 7/24 Supabase bulutunda aktif ve güvenli.'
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
    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }

    const familyId = user.family_id || `fam-${user.id}`;
    const body = await request.json().catch(() => ({}));
    const action = body.action || 'export_json';
    const now = new Date();
    const dateStr = getTodayTurkeyDate(now);

    // 1. DÜZ JSON YEDEK / EXPORT (backup_db veya export_json)
    if (action === 'backup_db' || action === 'export_json' || action === 'export') {
      const exportData = await fetchSafeData(user.id, familyId);
      const totalRecords = Object.values(exportData).reduce((sum, rows) => sum + rows.length, 0);
      const tablesCount = SAFE_EXPORT_TABLES.length + 1;
      const payloadObject = {
        exported_at: now.toISOString(),
        version: '1.0.0',
        database: 'Supabase PostgreSQL',
        total_records: totalRecords,
        tables_count: tablesCount,
        data: exportData
      };
      const jsonString = JSON.stringify(payloadObject, null, 2);
      const sizeKb = Math.max(1, Math.round(Buffer.byteLength(jsonString, 'utf8') / 1024));

      return NextResponse.json({
        success: true,
        backup: {
          name: `singularity-backup-${dateStr}.json`,
          size_kb: sizeKb,
          created_at: now.toISOString(),
          tables: tablesCount,
          total_records: totalRecords
        },
        export: {
          name: `singularity-backup-${dateStr}.json`,
          size_kb: sizeKb,
          tables: tablesCount,
          total_records: totalRecords
        },
        jsonData: payloadObject
      });
    }

    // 2. AES-256 ŞİFRELİ YEDEK
    if (action === 'encrypted_backup') {
      const rawPassphrase = body.passphrase;
      if (!rawPassphrase || typeof rawPassphrase !== 'string' || rawPassphrase.trim().length < 8) {
        return NextResponse.json({
          success: false,
          error: 'Şifreli yedek oluşturmak için en az 8 karakter uzunluğunda bir parola belirtmelisiniz.'
        }, { status: 400 });
      }

      const exportData = await fetchSafeData(user.id, familyId);
      const totalRecords = Object.values(exportData).reduce((sum, rows) => sum + rows.length, 0);
      const tablesCount = SAFE_EXPORT_TABLES.length + 1;
      const payloadObject = {
        exported_at: now.toISOString(),
        version: '1.0.0',
        database: 'Supabase PostgreSQL',
        total_records: totalRecords,
        tables_count: tablesCount,
        data: exportData
      };
      const jsonString = JSON.stringify(payloadObject, null, 2);

      const passphrase = rawPassphrase.trim();
      const salt = crypto.randomBytes(16);
      const key = crypto.pbkdf2Sync(passphrase, salt, 100000, 32, 'sha256');
      const iv = crypto.randomBytes(16);

      const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
      let encrypted = cipher.update(jsonString, 'utf8', 'base64');
      encrypted += cipher.final('base64');

      const encPayload = JSON.stringify({
        encrypted_at: now.toISOString(),
        version: '1.0.0-aes256',
        salt: salt.toString('base64'),
        iv: iv.toString('base64'),
        cipher: 'aes-256-cbc',
        data: encrypted
      }, null, 2);

      const encSizeKb = Math.max(1, Math.round(Buffer.byteLength(encPayload, 'utf8') / 1024));

      return NextResponse.json({
        success: true,
        backup: {
          name: `singularity-encrypted-${dateStr}.enc`,
          size_kb: encSizeKb,
          created_at: now.toISOString(),
          is_encrypted: true,
          tables: tablesCount,
          total_records: totalRecords
        },
        encryptedPayload: encPayload
      });
    }

    // 3. JSON YEDEKTEN GERİ YÜKLEME (RESTORE) - Sadece Aile Admini yapabilir
    if (action === 'restore') {
      if (user.role !== 'admin') {
        return NextResponse.json({
          success: false,
          error: 'Yedekten geri yükleme (Restore) işlemi için Aile Yöneticisi (admin) yetkisi gereklidir.'
        }, { status: 403 });
      }

      let incomingData = body.backupData?.data || body.data || body.jsonData?.data || body.backupData;

      // 1. AES-256 Şifreli Yedek Çözme Desteği (Bulgu 2 & 9)
      const encCandidate = body.encryptedPayload || body.encryptedData || incomingData;
      let encObj: { salt: string; iv: string; data: string } | null = null;
      if (typeof encCandidate === 'string') {
        try {
          const parsed = JSON.parse(encCandidate);
          if (parsed && parsed.salt && parsed.iv && parsed.data) {
            encObj = parsed;
          }
        } catch {
          // not json string
        }
      } else if (encCandidate && typeof encCandidate === 'object' && encCandidate.salt && encCandidate.iv && encCandidate.data) {
        encObj = encCandidate;
      }

      if (encObj) {
        const rawPassphrase = body.passphrase;
        if (!rawPassphrase || typeof rawPassphrase !== 'string') {
          return NextResponse.json({
            success: false,
            error: 'Şifreli yedeği açmak için lütfen parola belirtin.'
          }, { status: 400 });
        }

        try {
          const salt = Buffer.from(encObj.salt, 'base64');
          const iv = Buffer.from(encObj.iv, 'base64');
          const key = crypto.pbkdf2Sync(rawPassphrase.trim(), salt, 100000, 32, 'sha256');
          const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
          let decrypted = decipher.update(encObj.data, 'base64', 'utf8');
          decrypted += decipher.final('utf8');
          const parsedDecrypted = JSON.parse(decrypted);
          incomingData = parsedDecrypted.data || parsedDecrypted;
        } catch {
          return NextResponse.json({
            success: false,
            error: 'Şifreli yedek çözülemedi. Parola hatalı veya dosya bozuk.'
          }, { status: 400 });
        }
      }

      if (typeof incomingData === 'string') {
        try {
          const parsed = JSON.parse(incomingData);
          incomingData = parsed.data || parsed;
        } catch {
          // ignore
        }
      }

      if (!incomingData || typeof incomingData !== 'object') {
        return NextResponse.json({
          success: false,
          error: 'Geçersiz yedek içeriği. Veri formatı okunamadı.'
        }, { status: 400 });
      }

      let totalRestored = 0;
      let totalSkippedUnauthorized = 0;
      const restoredSummary: Record<string, number> = {};

      // Güvenlik: Yalnızca bu aileye (family_id = familyId) ait kullanıcı ID'lerini çek
      const allowedUserIds = new Set<string>([user.id]);
      try {
        const familyUsers = await db
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(eq(schema.users.family_id, familyId));
        if (Array.isArray(familyUsers)) {
          for (const fu of familyUsers) {
            if (fu?.id) allowedUserIds.add(fu.id);
          }
        }
      } catch {
        // Fallback: yalnızca oturum sahibinin ID'sine izin ver
      }
      const allowedUserIdList = Array.from(allowedUserIds);

      // Güvenlik: Alt tablo ve opsiyonel FK restore işlemlerinde üst kayıtların bu aileye ait olduğunu doğrulamak için mevcut üst ID'leri yükle
      const trackedParentTables: Record<string, DynamicBackupTable> = {
        wallets_accounts: schema.walletsAccounts,
        categories: schema.categories,
        family_members: schema.familyMembers,
        note_folders: schema.noteFolders,
        tasks: schema.tasks,
        sinking_funds: schema.sinkingFunds,
        vehicles: schema.vehicles,
        nutrition_meals: schema.nutritionMeals,
        workout_sessions: schema.workoutSessions,
        okr_objectives: schema.okrObjectives,
        okr_key_results: schema.okrKeyResults,
        habits: schema.habits,
        supplement_routines: schema.supplementRoutines,
        books: schema.books,
      };
      const allowedParentIds: Record<string, Set<string>> = {};
      for (const parentName of Object.keys(trackedParentTables)) {
        allowedParentIds[parentName] = new Set<string>();
      }

      const neededParents = new Set<string>();
      for (const [childName, ref] of Object.entries(CHILD_TABLE_PARENT_REFS)) {
        if (Array.isArray(incomingData[childName]) && incomingData[childName].length > 0) {
          neededParents.add(ref.parentTableName);
          if (ref.parentTableName === 'okr_key_results') {
            neededParents.add('okr_objectives');
          }
        }
      }
      for (const [childName, refs] of Object.entries(OPTIONAL_TABLE_PARENT_REFS)) {
        if (Array.isArray(incomingData[childName]) && incomingData[childName].length > 0) {
          for (const ref of refs) {
            neededParents.add(ref.parentTableName);
          }
        }
      }

      for (const parentName of neededParents) {
        const parentTable = trackedParentTables[parentName];
        if (!parentTable || !parentTable.id) continue;
        try {
          const whereClause =
            parentTable.family_id && parentTable.user_id
              ? or(eq(parentTable.family_id, familyId), inArray(parentTable.user_id, allowedUserIdList))
              : parentTable.family_id
                ? eq(parentTable.family_id, familyId)
                : parentTable.user_id
                  ? inArray(parentTable.user_id, allowedUserIdList)
                  : undefined;

          if (whereClause) {
            const existingParents = await db
              .select({ id: parentTable.id })
              .from(parentTable)
              .where(whereClause);
            if (Array.isArray(existingParents)) {
              for (const ep of existingParents) {
                if (typeof ep?.id === 'string') allowedParentIds[parentName].add(ep.id);
              }
            }
          }
        } catch {
          // Mevcut üst kayıtlar okunamazsa yalnızca bu yedekle gelen doğrulanmış üst kayıtlar kabul edilir
        }
      }

      // Bulgu 1, 9 & 14: db.transaction() ve toplu (batch) yazma
      await db.transaction(async (tx) => {
        // Aileyi garantiye al (Önceden var olmalı)
        try {
          await tx.insert(schema.families).values({
            id: familyId,
            name: `${user.full_name || user.username} Ailesi`,
            created_by_user_id: user.id,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          }).onConflictDoNothing();
        } catch (famErr) {
          console.warn('Initial family ensure warning:', famErr);
        }

        // Bağımlılık sırasına göre SAFE_EXPORT_TABLES üzerinde güvenli import
        for (const { name, table } of SAFE_EXPORT_TABLES) {
          const rows = incomingData[name];
          if (!Array.isArray(rows) || rows.length === 0) continue;

          const t = table as DynamicBackupTable;
          const parentRef = CHILD_TABLE_PARENT_REFS[name];
          const optionalParentRefs = OPTIONAL_TABLE_PARENT_REFS[name] || [];
          const preparedRows: Array<Record<string, unknown>> = [];

          for (const rawRow of rows) {
            if (!rawRow || typeof rawRow !== 'object') continue;
            const row = { ...rawRow };

            // families tablosunda kiracı sınırını zorla
            if (name === 'families') {
              row.id = familyId;
              row.created_by_user_id = user.id;
            }

            // family_invites tablosunda oluşturanı ve kullananı bu aileye sınırla
            if (name === 'family_invites') {
              row.created_by_user_id = user.id;
              if (
                row.used_by_user_id !== undefined &&
                row.used_by_user_id !== null &&
                (typeof row.used_by_user_id !== 'string' || !allowedUserIds.has(row.used_by_user_id))
              ) {
                row.used_by_user_id = null;
              }
            }

            // Yalnızca bu aileye ait user_id değerlerini koru; yabancı veya boş user_id'yi zorla admin ID'sine çek
            if ('user_id' in t) {
              if (!row.user_id || typeof row.user_id !== 'string' || !allowedUserIds.has(row.user_id)) {
                row.user_id = user.id;
              }
            }
            if ('family_id' in t) {
              row.family_id = familyId;
            }

            // Zorunlu FK alt tablolarında üst kaydın (wallet_id, vehicle_id, meal_id, objective_id vb.) bu aileye ait olduğunu doğrula
            if (parentRef) {
              const parentId = row[parentRef.fkColumn];
              if (
                typeof parentId !== 'string' ||
                !parentId.trim() ||
                !allowedParentIds[parentRef.parentTableName]?.has(parentId)
              ) {
                totalSkippedUnauthorized++;
                continue;
              }
            }

            // Opsiyonel (nullable) FK kolonlarında aile dışı referansları güvenli null'a çek
            for (const optRef of optionalParentRefs) {
              const fkVal = row[optRef.fkColumn];
              if (fkVal === undefined || fkVal === null || fkVal === '') continue;
              if (
                typeof fkVal !== 'string' ||
                !allowedParentIds[optRef.parentTableName]?.has(fkVal)
              ) {
                row[optRef.fkColumn] = null;
              }
            }

            preparedRows.push(row);

            // Doğrulanmış üst tablo kayıtlarının ID'lerini aynı yedekteki alt tablolar için kaydet
            if (allowedParentIds[name] && typeof row.id === 'string' && row.id.trim()) {
              allowedParentIds[name].add(row.id);
            }
          }

          if (preparedRows.length > 0) {
            const CHUNK_SIZE = 50;
            let tableRestored = 0;
            type SavepointExecutor = {
              transaction?: <R>(fn: (sp: typeof tx) => Promise<R>) => Promise<R>;
            };
            const savepointTx = tx as unknown as SavepointExecutor;
            const hasSavepoint = typeof savepointTx.transaction === 'function';

            for (let i = 0; i < preparedRows.length; i += CHUNK_SIZE) {
              const chunk = preparedRows.slice(i, i + CHUNK_SIZE);
              try {
                if (hasSavepoint && savepointTx.transaction) {
                  await savepointTx.transaction(async (sp) => {
                    await sp.insert(table).values(chunk as never).onConflictDoNothing();
                  });
                } else {
                  await tx.insert(table).values(chunk as never).onConflictDoNothing();
                }
                tableRestored += chunk.length;
              } catch {
                for (const singleRow of chunk) {
                  try {
                    if (hasSavepoint && savepointTx.transaction) {
                      await savepointTx.transaction(async (sp) => {
                        await sp.insert(table).values(singleRow as never).onConflictDoNothing();
                      });
                    } else {
                      await tx.insert(table).values(singleRow as never).onConflictDoNothing();
                    }
                    tableRestored++;
                  } catch (rowErr) {
                    console.warn(`Restore row error in ${name}:`, rowErr);
                  }
                }
              }
            }

            if (tableRestored > 0) {
              restoredSummary[name] = tableRestored;
              totalRestored += tableRestored;
            }
          }
        }
      });

      return NextResponse.json({
        success: true,
        message: `${totalRestored} kayıt başarıyla içe aktarıldı ve geri yüklendi.`,
        total_restored: totalRestored,
        skipped_unauthorized: totalSkippedUnauthorized,
        summary: restoredSummary
      });
    }

    return NextResponse.json({ success: false, error: 'Geçersiz işlem' }, { status: 400 });
  } catch (error: unknown) {
    console.error('Backup API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
