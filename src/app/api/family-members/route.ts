import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { familyMembers, familyInvites, transactions, categories } from '@/db/schema';
import { getAuthUser } from '@/lib/auth';
import { isIncomeTransaction, isTransferTransaction } from '@/lib/financial-habits';
import { eq, and, gt, inArray, or } from 'drizzle-orm';
import crypto from 'crypto';

const VALID_MEMBER_ROLES = new Set([
  'spouse',
  'child',
  'parent',
  'mother',
  'father',
  'sibling',
  'roommate',
  'friend',
  'member',
  'other'
]);

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let randomStr = '';
  for (let i = 0; i < 6; i++) {
    randomStr += chars[bytes[i] % chars.length];
  }
  return `FAM-${randomStr}`;
}

export async function GET() {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Oturum bulunamadı.' }, { status: 401 });
    }

    const familyId = user.family_id || `fam-${user.id}`;
    const nowISO = new Date().toISOString();
    
    // Yalnızca bu kullanıcının ailesine ait aktif üyeleri getir
    let members = await db.select().from(familyMembers).where(
      and(
        eq(familyMembers.is_active, 1),
        eq(familyMembers.family_id, familyId)
      )
    );

    // Aktif ve süresi dolmamış davet kodlarını çek
    const activeInvites = await db.select()
      .from(familyInvites)
      .where(
        and(
          eq(familyInvites.family_id, familyId),
          eq(familyInvites.is_used, 0),
          gt(familyInvites.expires_at, nowISO)
        )
      );

    // Eğer bu ailede henüz üye kaydı yoksa kullanıcının kendisini otomatik Aile Lideri olarak ekle
    if (members.length === 0) {
      const now = new Date().toISOString();
      const defaultMemberName = user.full_name || 'Aile Lideri';
      const defaultId = `fm-${user.id}`;

      await db.insert(familyMembers).values({
        id: defaultId,
        family_id: familyId,
        user_id: user.id,
        name: defaultMemberName,
        role: user.role || 'admin',
        relationship_type: user.relationship_type || 'leader',
        avatar: user.avatar_emoji || (user.role === 'admin' ? '👑' : '👤'),
        is_active: 1,
        created_at: now,
        updated_at: now
      });

      members = await db.select().from(familyMembers).where(
        and(
          eq(familyMembers.is_active, 1),
          eq(familyMembers.family_id, familyId)
        )
      );
    }

    // Her üyenin toplam gerçek TRY harcama adedini ve tutarını hesapla (özel, gelir ve transfer işlemleri hariç)
    const memberIds = members.map((m) => m.id).filter(Boolean);
    const memberTxStats = new Map<string, { count: number; total: number }>();
    if (memberIds.length > 0) {
      const [memberTxs, familyCats] = await Promise.all([
        db
          .select({
            member_id: transactions.member_id,
            amount: transactions.amount,
            currency: transactions.currency,
            transaction_date: transactions.transaction_date,
            merchant: transactions.merchant,
            notes: transactions.notes,
            category_id: transactions.category_id,
            user_id: transactions.user_id,
            is_family_shared: transactions.is_family_shared
          })
          .from(transactions)
          .where(
            and(
              eq(transactions.family_id, familyId),
              inArray(transactions.member_id, memberIds),
              or(eq(transactions.is_family_shared, 1), eq(transactions.user_id, user.id))
            )
          ),
        db
          .select({ id: categories.id, type: categories.type })
          .from(categories)
          .where(eq(categories.family_id, familyId))
      ]);

      const categoryTypeMap = new Map(
        Array.isArray(familyCats) ? familyCats.map((c) => [c.id, c.type]) : []
      );

      for (const tx of Array.isArray(memberTxs) ? memberTxs : []) {
        if (!tx.member_id) continue;
        const curr = (tx.currency || 'TRY').toUpperCase();
        if (curr !== 'TRY' && curr !== 'TL') continue;
        const catType = tx.category_id ? categoryTypeMap.get(tx.category_id) ?? null : null;
        const txHabit = {
          id: '',
          amount: Number(tx.amount) || 0,
          transaction_date: tx.transaction_date || '',
          merchant: tx.merchant,
          notes: tx.notes,
          category_id: tx.category_id,
          category_type: catType
        };
        if (isTransferTransaction(txHabit) || isIncomeTransaction(txHabit)) continue;

        const prev = memberTxStats.get(tx.member_id) || { count: 0, total: 0 };
        memberTxStats.set(tx.member_id, {
          count: prev.count + 1,
          total: Math.round((prev.total + (Number(tx.amount) || 0)) * 100) / 100
        });
      }
    }

    const membersWithStats = members.map((m) => {
      const stats = memberTxStats.get(m.id) || { count: 0, total: 0 };

      // Bu üyeye ait bekleyen davet kodunu bul (Kayıt olmamışsa)
      let matchingInvite = null;
      if (!m.user_id) {
        matchingInvite = activeInvites.find((inv) =>
          inv.target_name && inv.target_name.toLowerCase().trim() === m.name.toLowerCase().trim()
        ) || activeInvites.find((inv) => inv.relationship_type === (m.relationship_type || m.role));
      }

      return {
        ...m,
        invite_code: matchingInvite ? matchingInvite.invite_code : null,
        invite_expires_at: matchingInvite ? matchingInvite.expires_at : null,
        has_registered: Boolean(m.user_id),
        is_current_user: m.user_id === user.id,
        transaction_count: stats.count,
        total_spent: stats.total
      };
    });

    return NextResponse.json({
      success: true,
      can_manage: user.role === 'admin',
      data: membersWithStats
    });
  } catch (error: unknown) {
    console.error('Family Members GET API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Oturum bulunamadı.' }, { status: 401 });
    }

    // YETKİ KONTROLÜ: Sadece Aile Yöneticisi üye ekleyebilir
    if (user.role !== 'admin') {
      return NextResponse.json({
        success: false,
        error: 'Aileye yeni üye eklemek ve davet kodu oluşturmak için Aile Yöneticisi yetkisi gereklidir.'
      }, { status: 403 });
    }

    const body = await req.json();
    const { name, role = 'spouse', avatar = '👩' } = body;
    const cleanName = (name || '').trim();
    const cleanRole = String(role || 'spouse').trim();

    if (!cleanName) {
      return NextResponse.json({ success: false, error: 'Lütfen aile üyesinin adını ve soyadını girin.' }, { status: 400 });
    }

    if (!VALID_MEMBER_ROLES.has(cleanRole)) {
      return NextResponse.json({ success: false, error: 'Geçersiz aile rolü seçimi.' }, { status: 400 });
    }

    const now = new Date();
    const nowISO = now.toISOString();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString(); // 7 gün geçerli
    const code = generateInviteCode();
    const newId = `fm_${crypto.randomUUID()}`;
    const familyId = user.family_id || `fam-${user.id}`;
    const inviteId = `inv_${crypto.randomUUID()}`;

    // Aile üyesi ve davet kodunu atomik transaction içinde oluştur
    await db.transaction(async (tx) => {
      await tx.insert(familyMembers).values({
        id: newId,
        family_id: familyId,
        name: cleanName,
        role: cleanRole,
        relationship_type: cleanRole,
        avatar: avatar || '👤',
        is_active: 1,
        created_at: nowISO,
        updated_at: nowISO
      });

      await tx.insert(familyInvites).values({
        id: inviteId,
        family_id: familyId,
        invite_code: code,
        created_by_user_id: user.id,
        family_role: cleanRole,
        relationship_type: cleanRole,
        target_name: cleanName,
        expires_at: expiresAt,
        is_used: 0,
        created_at: nowISO
      });
    });

    return NextResponse.json({
      success: true,
      message: `🎉 ${cleanName} aileye eklendi ve özel davet kodu (${code}) üretildi!`,
      data: {
        id: newId,
        name: cleanName,
        role: cleanRole,
        avatar: avatar,
        invite_code: code,
        expires_at: expiresAt
      }
    });
  } catch (error: unknown) {
    console.error('Family Members POST API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Oturum bulunamadı.' }, { status: 401 });
    }

    // YETKİ KONTROLÜ: Sadece Aile Yöneticisi üye güncelleyebilir
    if (user.role !== 'admin') {
      return NextResponse.json({
        success: false,
        error: 'Aile üyesi bilgilerini yalnızca Aile Yöneticisi (admin) güncelleyebilir.'
      }, { status: 403 });
    }

    const familyId = user.family_id || `fam-${user.id}`;
    const body = await req.json();
    const { id, name, role, relationship_type, avatar, is_active } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: 'Üye ID zorunludur.' }, { status: 400 });
    }

    const existing = (
      await db
        .select()
        .from(familyMembers)
        .where(and(eq(familyMembers.id, id), eq(familyMembers.family_id, familyId)))
        .limit(1)
    )[0];

    if (!existing) {
      return NextResponse.json({ success: false, error: 'Aile üyesi bulunamadı.' }, { status: 404 });
    }

    const isProtectedLeader = existing.user_id === user.id || existing.role === 'admin';
    if (isProtectedLeader) {
      if (is_active === 0) {
        return NextResponse.json({
          success: false,
          error: 'Aile liderliği profili deaktif edilemez.'
        }, { status: 400 });
      }
      if (role !== undefined && role !== existing.role) {
        return NextResponse.json({
          success: false,
          error: 'Aile liderliği rolü düşürülemez veya değiştirilemez.'
        }, { status: 400 });
      }
    } else if (role !== undefined && !VALID_MEMBER_ROLES.has(String(role))) {
      return NextResponse.json({ success: false, error: 'Geçersiz aile rolü seçimi.' }, { status: 400 });
    }

    if (
      relationship_type !== undefined &&
      relationship_type !== 'leader' &&
      !VALID_MEMBER_ROLES.has(String(relationship_type))
    ) {
      return NextResponse.json({ success: false, error: 'Geçersiz yakınlık türü.' }, { status: 400 });
    }

    const now = new Date().toISOString();

    await db.update(familyMembers)
      .set({
        name: name ? name.trim() : undefined,
        role: isProtectedLeader ? existing.role : (role || undefined),
        relationship_type: relationship_type || undefined,
        avatar: avatar || undefined,
        is_active: isProtectedLeader ? 1 : (typeof is_active === 'number' ? is_active : existing.is_active),
        updated_at: now
      })
      .where(and(eq(familyMembers.id, id), eq(familyMembers.family_id, familyId)));

    return NextResponse.json({
      success: true,
      message: 'Üye bilgileri güncellendi.'
    });
  } catch (error: unknown) {
    console.error('Family Members PUT API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Oturum bulunamadı.' }, { status: 401 });
    }

    // YETKİ KONTROLÜ: Sadece Aile Yöneticisi silebilir/deaktif edebilir
    if (user.role !== 'admin') {
      return NextResponse.json({
        success: false,
        error: 'Aile üyesini yalnızca Aile Yöneticisi (admin) silebilir veya deaktif edebilir.'
      }, { status: 403 });
    }

    const familyId = user.family_id || `fam-${user.id}`;
    const { searchParams } = new URL(req.url, 'http://localhost');
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Üye ID zorunludur.' }, { status: 400 });
    }

    const targetMember = (await db.select().from(familyMembers).where(and(eq(familyMembers.id, id), eq(familyMembers.family_id, familyId))).limit(1))[0];
    if (!targetMember) {
      return NextResponse.json({ success: false, error: 'Üye bulunamadı.' }, { status: 404 });
    }

    // Aile lideri kendini üye listesinden silemez
    if (targetMember.user_id === user.id) {
      return NextResponse.json({
        success: false,
        error: 'Hane liderliği profilinizi buradan silemezsiniz. Hesabınızı kapatmak için Güvenlik bölümünden Hesabı Sil işlemini kullanın.'
      }, { status: 400 });
    }

    // Soft delete (is_active = 0) with family isolation
    await db.update(familyMembers)
      .set({ is_active: 0, updated_at: new Date().toISOString() })
      .where(and(eq(familyMembers.id, id), eq(familyMembers.family_id, familyId)));

    return NextResponse.json({
      success: true,
      message: 'Aile üyesi deaktif edildi.'
    });
  } catch (error: unknown) {
    console.error('Family Members DELETE API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
