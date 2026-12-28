import { NextResponse } from 'next/server';
import { db } from '@/db';
import {
  tasks,
  recurringBills,
  walletsAccounts,
  vehicles,
  vehicleLegalReminders,
  homeMaintenanceRecords,
  digitalVaultItems
} from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import {
  PILLAR_CONFIGS,
  PRIORITY_CONFIGS,
  validateMitConstraint
} from '@/lib/tasks-engine';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import { getVisibleTasksWhere, type TaskActionBody } from '../helpers';

export async function handleImportCrossModuleAction(params: {
  body: TaskActionBody;
  userId: string;
  familyId: string;
  nowISO: string;
}): Promise<NextResponse> {
  const { body, userId, familyId, nowISO } = params;

  const title = String(body.title || '').trim();
  if (!title) {
    return NextResponse.json({ success: false, error: 'Başlık gereklidir.' }, { status: 400 });
  }

  const targetDueDate = body.due_date ? String(body.due_date).trim() : getTodayTurkeyDate();
  const sourceModule = body.source_module ? String(body.source_module).trim() : 'manual';
  const sourceRefId = body.source_ref_id ? String(body.source_ref_id).trim() : null;

  // Kaynak mahremiyet ve sahiplik doğrulaması (kişisel kasa/kart/fatura/araç/ev kayıtları aile dışına sızmamalı)
  let resolvedFamilyShared = body.is_family_shared !== undefined ? (body.is_family_shared ? 1 : 0) : 1;
  if (sourceModule === 'vault' && sourceRefId) {
    const vaultRow = (await db.select({
      user_id: digitalVaultItems.user_id,
      family_id: digitalVaultItems.family_id,
      is_family_shared: digitalVaultItems.is_family_shared
    }).from(digitalVaultItems).where(eq(digitalVaultItems.id, sourceRefId)).limit(1))[0];
    if (vaultRow) {
      const canAccess = vaultRow.user_id === userId || (vaultRow.family_id === familyId && vaultRow.is_family_shared === 1);
      if (!canAccess) {
        return NextResponse.json({ success: false, error: 'Bu kaynağa erişim yetkiniz yok.' }, { status: 403 });
      }
      resolvedFamilyShared = vaultRow.is_family_shared === 1 ? 1 : 0;
    } else {
      resolvedFamilyShared = 0;
    }
  } else if (sourceModule === 'finance' && sourceRefId?.startsWith('card-')) {
    const cardId = sourceRefId.slice(5);
    const cardRow = (await db.select({
      user_id: walletsAccounts.user_id,
      family_id: walletsAccounts.family_id,
      is_family_shared: walletsAccounts.is_family_shared
    }).from(walletsAccounts).where(eq(walletsAccounts.id, cardId)).limit(1))[0];
    if (cardRow) {
      const canAccess =
        cardRow.user_id === userId ||
        (Boolean(cardRow.family_id) && cardRow.family_id === familyId && (!cardRow.user_id || cardRow.is_family_shared === 1));
      if (!canAccess) {
        return NextResponse.json({ success: false, error: 'Bu kaynağa erişim yetkiniz yok.' }, { status: 403 });
      }
      resolvedFamilyShared = (cardRow.is_family_shared === 1 || !cardRow.user_id) ? 1 : 0;
    } else {
      resolvedFamilyShared = 0;
    }
  } else if (sourceModule === 'finance' && sourceRefId) {
    const billRow = (await db.select({
      user_id: recurringBills.user_id,
      family_id: recurringBills.family_id
    }).from(recurringBills).where(eq(recurringBills.id, sourceRefId)).limit(1))[0];
    if (billRow) {
      const canAccess = billRow.user_id === userId || (Boolean(billRow.family_id) && billRow.family_id === familyId);
      if (!canAccess) {
        return NextResponse.json({ success: false, error: 'Bu kaynağa erişim yetkiniz yok.' }, { status: 403 });
      }
      resolvedFamilyShared = 1;
    }
  } else if (sourceModule === 'home' && sourceRefId) {
    const homeRow = (await db.select({
      user_id: homeMaintenanceRecords.user_id,
      family_id: homeMaintenanceRecords.family_id
    }).from(homeMaintenanceRecords).where(eq(homeMaintenanceRecords.id, sourceRefId)).limit(1))[0];
    if (homeRow) {
      const canAccess = homeRow.user_id === userId || (Boolean(homeRow.family_id) && homeRow.family_id === familyId);
      if (!canAccess) {
        return NextResponse.json({ success: false, error: 'Bu kaynağa erişim yetkiniz yok.' }, { status: 403 });
      }
      resolvedFamilyShared = 1;
    }
  } else if (sourceModule === 'vehicle' && sourceRefId) {
    const vehRow = (await db.select({
      user_id: vehicles.user_id,
      family_id: vehicles.family_id,
      is_family_shared: vehicles.is_family_shared
    })
      .from(vehicleLegalReminders)
      .leftJoin(vehicles, eq(vehicleLegalReminders.vehicle_id, vehicles.id))
      .where(eq(vehicleLegalReminders.id, sourceRefId))
      .limit(1))[0];
    if (vehRow && (vehRow.user_id || vehRow.family_id)) {
      const canAccess = vehRow.user_id === userId || (vehRow.family_id === familyId && vehRow.is_family_shared === 1);
      if (!canAccess) {
        return NextResponse.json({ success: false, error: 'Bu kaynağa erişim yetkiniz yok.' }, { status: 403 });
      }
      resolvedFamilyShared = vehRow.is_family_shared === 1 ? 1 : 0;
    }
  }

  if (sourceRefId) {
    const existingBridgeTasks = await db.select({
      id: tasks.id,
      status: tasks.status,
      due_date: tasks.due_date
    }).from(tasks).where(
      and(
        eq(tasks.source_module, sourceModule),
        eq(tasks.source_ref_id, sourceRefId),
        getVisibleTasksWhere(userId, familyId)
      )
    );

    const duplicateMatch = existingBridgeTasks.find(
      t => t.status !== 'completed' || !t.due_date || t.due_date === targetDueDate
    );
    if (duplicateMatch) {
      return NextResponse.json({
        success: true,
        message: 'Bu sistem uyarısı zaten görevlerinizde mevcut.',
        data: { id: duplicateMatch.id, duplicate: true }
      });
    }
  }

  const isMit = body.is_mit ? 1 : 0;
  if (isMit === 1) {
    const visibleTasks = await db.select({
      id: tasks.id,
      is_mit: tasks.is_mit,
      status: tasks.status,
      due_date: tasks.due_date
    }).from(tasks).where(getVisibleTasksWhere(userId, familyId));

    const mitCheck = validateMitConstraint(visibleTasks, targetDueDate);
    if (!mitCheck.allowed) {
      return NextResponse.json({
        success: false,
        error: 'Günde en fazla 3 odak görevi (MIT) belirleyebilirsiniz.'
      }, { status: 400 });
    }
  }

  const taskId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  await db.insert(tasks).values({
    id: taskId,
    title,
    description: body.subtitle || null,
    status: 'pending',
    priority: body.priority && (String(body.priority) in PRIORITY_CONFIGS) ? body.priority : 'high',
    pillar: body.pillar && (String(body.pillar) in PILLAR_CONFIGS) ? body.pillar : 'general',
    is_mit: isMit,
    due_date: targetDueDate,
    due_time: null,
    recurrence: 'none',
    subtasks_json: '[]',
    is_family_shared: resolvedFamilyShared,
    assigned_member_id: null,
    source_module: sourceModule,
    source_ref_id: sourceRefId,
    completed_at: null,
    user_id: userId,
    family_id: familyId,
    created_at: nowISO,
    updated_at: nowISO
  });

  return NextResponse.json({
    success: true,
    message: 'Sistem uyarısı başarıyla yapılacak görevlere aktarıldı!',
    data: { id: taskId }
  });
}
