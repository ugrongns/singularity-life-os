// Singularity Modüler Monolit Internal Event Bus
import { db, initDatabase } from '@/db';
import { 
  transactions, categories,
  vehicles,
  nutritionMeals, userHealthProfile,
  habits, habitLogs,
  readingSessions, workoutSessions, waterIntakeLogs,
  familyMembers
} from '@/db/schema';
import { eq, and, or, gte, lte, inArray, isNull, type AnyColumn } from 'drizzle-orm';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import { isIncomeTransaction, isTransferTransaction } from '@/lib/financial-habits';

export type DomainEvent =
  | {
      type: 'FUEL_LOGGED';
      payload: {
        userId: string;
        vehicleId: string;
        amountTRY: number;
        liters: number;
        km: number;
        station: string;
        accountId: string;
        date: string;
        receiptImage?: string;
      };
    }
  | {
      type: 'VEHICLE_SERVICED';
      payload: {
        userId: string;
        vehicleId: string;
        serviceName: string;
        costTRY: number;
        km: number;
        accountId: string;
        installments: number;
        date: string;
      };
    }
  | {
      type: 'READING_SESSION_COMPLETED';
      payload: {
        userId: string;
        bookId: string;
        startPage: number;
        endPage: number;
        durationMinutes: number;
        wpm: number;
        date: string;
      };
    }
  | {
      type: 'FOOD_CONSUMED';
      payload: {
        userId: string;
        mealName: string;
        calories: number;
        protein: number;
        carbs: number;
        fat: number;
        consumedItems: string[];
        date: string;
      };
    }
  | {
      type: 'TASK_COMPLETED';
      payload: {
        taskId: string;
        title: string;
        pillar: string;
        isMit: boolean;
        sourceModule?: string | null;
        sourceRefId?: string | null;
        focusLoggedMinutes?: number;
        completedAt: string;
        userId: string;
        familyId?: string | null;
      };
    }
  | {
      type: string;
      payload?: unknown;
    };

type EventCallback<T = unknown> = (data: T) => void | Promise<void>;

export class EventBus {
  private listeners: Map<string, Set<EventCallback<unknown>>> = new Map();
  private maxListeners = 50;

  // Olay Dinleyici Ekleme
  subscribe<T = unknown>(event: string, callback: EventCallback<T>): () => void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    const set = this.listeners.get(event)!;
    if (set.size >= this.maxListeners) {
      console.warn(`[EventBus Warning] "${event}" olayı için maksimum dinleyici sınırına (${this.maxListeners}) ulaşıldı.`);
    }
    const wrapped = callback as EventCallback<unknown>;
    set.add(wrapped);

    // Unsubscribe fonksiyonu
    return () => {
      set.delete(wrapped);
    };
  }

  // Olay Yayma (Emit / Publish) - İzole hata yönetimi ve Promise.allSettled
  async emit<T>(event: string, data: T): Promise<void> {
    const callbacks = this.listeners.get(event);
    if (!callbacks || callbacks.size === 0) return;

    const promises = Array.from(callbacks).map(async (callback) => {
      try {
        await callback(data);
      } catch (error) {
        console.error(`[EventBus] "${event}" dinleyicisinde hata oluştu:`, error);
      }
    });

    await Promise.allSettled(promises);
  }

  // DomainEvent dispatch uyumluluğu
  async dispatch<T extends { type: string; payload?: unknown }>(event: T): Promise<void> {
    const handlers = this.listeners.get(event.type);
    if (!handlers || handlers.size === 0) return;

    const promises = Array.from(handlers).map(async (handler) => {
      try {
        await handler(event);
      } catch (err) {
        console.error(`[EventBus Error] Event ${event.type} işlenirken hata oluştu:`, err);
      }
    });

    await Promise.allSettled(promises);
  }

  // Dinleyici temizleme (Testler ve bellek yönetimi için)
  clear(event?: string): void {
    if (event) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
  }

  listenerCount(event: string): number {
    return this.listeners.get(event)?.size || 0;
  }
}

// Next.js hot-reload bellek sızıntısını ve mükerrer dinleyici kaydını önleyen global singleton
const globalForEvents = globalThis as unknown as {
  __singularity_event_bus__?: EventBus;
  __singularity_event_listeners_registered__?: boolean;
};
export const eventBus = globalForEvents.__singularity_event_bus__ ?? new EventBus();
export const domainEventBus = eventBus;
if (process.env.NODE_ENV !== 'production') globalForEvents.__singularity_event_bus__ = eventBus;

// Standart Olay Tipleri (Singularity Event Types)
export const EVENTS = {
  TRANSACTION_CREATED: 'transaction:created',
  INSTALLMENT_SCHEDULED: 'installment:scheduled',
  FUEL_RECEIPT_RECORDED: 'vehicle:fuel_recorded',
  VEHICLE_MAINTENANCE_RECORDED: 'vehicle:maintenance_recorded',
  DIET_MEAL_RECORDED: 'health:meal_recorded',
  TASK_COMPLETED: 'task:completed',
  READING_SESSION_COMPLETED: 'library:reading_session_completed',
  WORKOUT_COMPLETED: 'health:workout_completed',
  WATER_GOAL_REACHED: 'health:water_goal_reached',
  BACKUP_REQUESTED: 'system:backup_requested',
};

// =========================================================================
// 🚀 Modüler Monolit Domain Dinleyicileri (Gerçek İş Yükü & Cross-Domain Logic)
// =========================================================================

interface TransactionCreatedEventData {
  category_id?: string | null;
  amount?: number | string | null;
  user_id?: string | null;
  userId?: string | null;
  family_id?: string | null;
  familyId?: string | null;
}

interface VehicleMaintenanceEventData {
  vehicle_id?: string | null;
  user_id?: string | null;
  userId?: string | null;
  family_id?: string | null;
  familyId?: string | null;
  km?: number | string | null;
  km_at_service?: number | string | null;
}

interface DietMealEventData {
  user_id?: string | null;
  userId?: string | null;
  family_id?: string | null;
  familyId?: string | null;
  date?: string | null;
  isPrimarySelf?: boolean;
}

interface TaskCompletedEventData {
  title?: string | null;
  sourceModule?: string | null;
  source_module?: string | null;
  focusLoggedMinutes?: number | string | null;
  focus_logged_minutes?: number | string | null;
}

interface LinkedHabitEventData {
  userId?: string | null;
  user_id?: string | null;
  date?: string | null;
}

function registerCoreDomainListeners() {
  if (globalForEvents.__singularity_event_listeners_registered__) return;
  globalForEvents.__singularity_event_listeners_registered__ = true;

  // 1. Harcama Oluştuğunda: Bütçe Limiti Kontrolü & Kategori Tavan Uyarısı (yalnızca yetkili TRY gerçek harcamalar)
  eventBus.subscribe<TransactionCreatedEventData>(EVENTS.TRANSACTION_CREATED, async (data) => {
    try {
      await initDatabase();
      if (!data.category_id || !data.amount) return;
      const userId = data.user_id || data.userId;
      const familyId = data.family_id || data.familyId;
      if (!userId && !familyId) return;

      const catList = familyId
        ? await db.select().from(categories).where(
            and(
              eq(categories.id, data.category_id),
              eq(categories.family_id, familyId)
            )
          )
        : [];
      const cat = catList[0];
      if (!cat || !cat.monthly_budget_limit || cat.monthly_budget_limit <= 0) return;

      // Bu ayın toplam harcamasını hesapla (Europe/Istanbul takvim ayı)
      const todayTr = getTodayTurkeyDate();
      const ym = todayTr.slice(0, 7);
      const [yNum, mNum] = ym.split('-').map(Number);
      const lastDay = new Date(Date.UTC(yNum, mNum, 0)).getUTCDate();
      const startOfMonth = `${ym}-01`;
      const endOfMonth = `${ym}-${String(lastDay).padStart(2, '0')}`;

      // Aile içi mahremiyet: başka üyenin özel (is_family_shared = 0) harcamalarını toplama dahil etme
      const userFilter = familyId
        ? userId
          ? or(
              eq(transactions.user_id, userId),
              and(eq(transactions.family_id, familyId), eq(transactions.is_family_shared, 1))
            )
          : and(eq(transactions.family_id, familyId), eq(transactions.is_family_shared, 1))
        : eq(transactions.user_id, userId!);

      const monthlyTxs = await db.select()
        .from(transactions)
        .where(
          and(
            eq(transactions.category_id, cat.id),
            userFilter,
            gte(transactions.transaction_date, startOfMonth),
            lte(transactions.transaction_date, endOfMonth)
          )
        );

      const totalSpentThisMonth = monthlyTxs.reduce((sum, tx) => {
        const curr = (tx.currency || 'TRY').toUpperCase();
        if (curr !== 'TRY' && curr !== 'TL') return sum;
        const txHabit = {
          id: tx.id,
          amount: Number(tx.amount) || 0,
          transaction_date: tx.transaction_date,
          merchant: tx.merchant,
          notes: tx.notes,
          category_id: tx.category_id,
          category_type: cat.type
        };
        if (isTransferTransaction(txHabit) || isIncomeTransaction(txHabit)) return sum;
        return sum + (Number(tx.amount) || 0);
      }, 0);
      const limit = cat.monthly_budget_limit;
      const usagePercent = Math.round((totalSpentThisMonth / limit) * 100);

      if (totalSpentThisMonth > limit) {
        console.warn(`[EventBus ALARM] 🚨 ${cat.name} kategorisinde bütçe aşıldı! Harcanan: ${totalSpentThisMonth.toLocaleString('tr-TR')} ₺ / Limit: ${limit.toLocaleString('tr-TR')} ₺ (%${usagePercent})`);
      } else if (usagePercent >= 85) {
        console.info(`[EventBus UYARI] ⚠️ ${cat.name} bütçesi dolmak üzere: %${usagePercent} kullanıldı (${totalSpentThisMonth.toLocaleString('tr-TR')} ₺ / ${limit.toLocaleString('tr-TR')} ₺)`);
      }
    } catch (err) {
      console.error('[EventBus Error - TRANSACTION_CREATED]:', err);
    }
  });

  // 2. Araç Bakımı Yapıldığında: Kilometre Senkronizasyonu & Servis Döngüsü
  eventBus.subscribe<VehicleMaintenanceEventData>(EVENTS.VEHICLE_MAINTENANCE_RECORDED, async (data) => {
    try {
      await initDatabase();
      if (!data.vehicle_id) return;
      const userId = data.user_id || data.userId;
      const familyId = data.family_id || data.familyId;

      const km = Number(data.km || data.km_at_service) || 0;
      if (km > 0) {
        const vehFilter = familyId
          ? (userId ? or(eq(vehicles.family_id, familyId), eq(vehicles.user_id, userId)) : eq(vehicles.family_id, familyId))
          : (userId ? eq(vehicles.user_id, userId) : undefined);

        const condition = and(
          eq(vehicles.id, data.vehicle_id),
          vehFilter
        );

        const vehList = await db.select().from(vehicles).where(condition);
        const veh = vehList[0];
        if (veh && km > veh.current_km) {
          await db.update(vehicles)
            .set({ current_km: km, updated_at: new Date().toISOString() })
            .where(eq(vehicles.id, data.vehicle_id));
          console.log(`[EventBus] 🚗 Araç KM güncellendi: ${veh.plate} (${veh.current_km} ➔ ${km} KM)`);
        }
      }
    } catch (err) {
      console.error('[EventBus Error - VEHICLE_MAINTENANCE_RECORDED]:', err);
    }
  });

  // 3. Beslenme Öğünü Kaydedildiğinde: Günlük Kalori & Makro Hedef Takibi (Yalnızca Birincil Kullanıcı Kapsamı)
  eventBus.subscribe<DietMealEventData>(EVENTS.DIET_MEAL_RECORDED, async (data) => {
    try {
      await initDatabase();
      if (data.isPrimarySelf === false) return;
      const userId = data.user_id || data.userId;
      const familyId = data.family_id || data.familyId;
      if (!userId && !familyId) return;

      const targetDate = data?.date && /^\d{4}-\d{2}-\d{2}$/.test(String(data.date))
        ? String(data.date)
        : getTodayTurkeyDate();

      const primaryMemberIds = userId ? await getPrimarySelfMemberIds(userId) : [];
      const mealWhere = userId
        ? and(
            eq(nutritionMeals.date, targetDate),
            eq(nutritionMeals.user_id, userId),
            buildPrimaryUserMemberFilter(nutritionMeals.member_id, primaryMemberIds)
          )
        : and(eq(nutritionMeals.date, targetDate), eq(nutritionMeals.family_id, familyId!), isNull(nutritionMeals.member_id));

      const todayMeals = await db.select().from(nutritionMeals).where(mealWhere);
      const totalCal = todayMeals.reduce((s, m) => s + (m.calories || 0), 0);
      const totalPro = todayMeals.reduce((s, m) => s + (m.protein_g || 0), 0);

      const profileWhere = userId
        ? and(eq(userHealthProfile.user_id, userId), isNull(userHealthProfile.member_id))
        : and(eq(userHealthProfile.family_id, familyId!), isNull(userHealthProfile.member_id));

      const profile = (await db.select().from(userHealthProfile).where(profileWhere).limit(1))[0];
      const targetCal = profile?.daily_calorie_target || 2200;
      const calPercent = Math.round((totalCal / targetCal) * 100);

      console.log(`[EventBus] 🥗 Günlük beslenme güncellendi: ${totalCal}/${targetCal} kcal (%${calPercent}) - Protein: ${totalPro}g`);
      await syncCalorieLimitHabits(userId || undefined, targetDate, totalCal, todayMeals.length, targetCal);
    } catch (err) {
      console.error('[EventBus Error - DIET_MEAL_RECORDED]:', err);
    }
  });

  // 4. Görev Tamamlandığında: Çift Yönlü Sistem Köprüsü Takibi & Odak Özeti (Onaysız mali/bakım yazımı yapmaz)
  eventBus.subscribe<TaskCompletedEventData>(EVENTS.TASK_COMPLETED, async (data) => {
    try {
      const title = String(data?.title || '').trim();
      if (!title) return;
      const sourceMod = data?.sourceModule || data?.source_module || 'manual';
      const focusMins = Number(data?.focusLoggedMinutes ?? data?.focus_logged_minutes ?? 0) || 0;
      const focusSuffix = focusMins > 0 ? ` (${focusMins} dk odak)` : '';
      const bridgeSuffix = sourceMod && sourceMod !== 'manual' ? ` • Köprü Kaynağı: ${sourceMod}` : '';
      console.log(`[EventBus] 🎯 Görev tamamlandı: "${title}"${focusSuffix}${bridgeSuffix}`);
    } catch (err) {
      console.error('[EventBus Error - TASK_COMPLETED]:', err);
    }
  });

  eventBus.subscribe<LinkedHabitEventData>(EVENTS.READING_SESSION_COMPLETED, async (data) => {
    await syncLinkedHabitsForDate(data?.userId || data?.user_id || undefined, 'reading', data?.date || undefined);
  });

  eventBus.subscribe<LinkedHabitEventData>(EVENTS.WORKOUT_COMPLETED, async (data) => {
    await syncLinkedHabitsForDate(data?.userId || data?.user_id || undefined, 'workout', data?.date || undefined);
  });

  eventBus.subscribe<LinkedHabitEventData>(EVENTS.WATER_GOAL_REACHED, async (data) => {
    await syncLinkedHabitsForDate(data?.userId || data?.user_id || undefined, 'water', data?.date || undefined);
  });
}

async function getPrimarySelfMemberIds(userId: string): Promise<string[]> {
  try {
    const rows = await db
      .select({ id: familyMembers.id })
      .from(familyMembers)
      .where(eq(familyMembers.user_id, userId));
    return Array.isArray(rows) ? rows.map((r) => r.id).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function buildPrimaryUserMemberFilter(column: AnyColumn, primaryMemberIds: string[]) {
  if (primaryMemberIds.length > 0) {
    return or(isNull(column), inArray(column, primaryMemberIds));
  }
  return isNull(column);
}

export type AutoLinkedHabitModule = 'reading' | 'workout' | 'water';

export interface LinkedHabitProgressInput {
  linkedModule: AutoLinkedHabitModule;
  targetType: string;
  targetValue: number;
  unitLabel?: string | null;
  reading?: { sessionCount: number; totalMinutes: number; totalPages: number };
  workout?: { sessionCount: number; totalMinutes: number };
  water?: { totalAmountMl: number; goalMl: number };
}

/**
 * Bağlı modülden gelen günlük gerçek veriye göre alışkanlığın sayısal değerini ve tamamlanma durumunu hesaplar.
 */
export function computeLinkedHabitProgress(input: LinkedHabitProgressInput): { value: number; isCompleted: number } {
  const targetValue = Math.max(1, Number(input.targetValue) || 1);
  const unit = (input.unitLabel || '').trim().toLocaleLowerCase('tr-TR');
  const isBoolean = input.targetType === 'boolean';

  if (input.linkedModule === 'reading') {
    const r = input.reading || { sessionCount: 0, totalMinutes: 0, totalPages: 0 };
    if (isBoolean) {
      const done = r.sessionCount > 0 ? 1 : 0;
      return { value: done, isCompleted: done };
    }
    const isPagesUnit = /(sayfa|sf|page)/i.test(unit);
    const val = isPagesUnit ? Math.max(0, Math.round(r.totalPages)) : Math.max(0, Math.round(r.totalMinutes));
    return { value: val, isCompleted: val >= targetValue ? 1 : 0 };
  }

  if (input.linkedModule === 'workout') {
    const w = input.workout || { sessionCount: 0, totalMinutes: 0 };
    if (isBoolean) {
      const done = w.sessionCount > 0 ? 1 : 0;
      return { value: done, isCompleted: done };
    }
    const isMinutesUnit = input.targetType === 'timer' || /(dk|dakika|min)/i.test(unit);
    const val = isMinutesUnit ? Math.max(0, Math.round(w.totalMinutes)) : Math.max(0, w.sessionCount);
    return { value: val, isCompleted: val >= targetValue ? 1 : 0 };
  }

  // water
  const wa = input.water || { totalAmountMl: 0, goalMl: 2500 };
  if (isBoolean) {
    const done = wa.goalMl > 0 ? (wa.totalAmountMl >= wa.goalMl ? 1 : 0) : (wa.totalAmountMl > 0 ? 1 : 0);
    return { value: done, isCompleted: done };
  }
  let val: number;
  if (/^(l|lt|litre|liter)$/i.test(unit)) {
    val = Math.round((wa.totalAmountMl / 1000) * 100) / 100;
  } else if (/(bardak|glass)/i.test(unit)) {
    val = Math.floor(wa.totalAmountMl / 250);
  } else {
    val = Math.max(0, Math.round(wa.totalAmountMl));
  }
  return { value: val, isCompleted: val >= targetValue ? 1 : 0 };
}

// 5. Alışkanlık Otomasyonu: Okuma, Antrenman veya Su verisi değiştiğinde bağlı alışkanlıkları gerçek değerle senkronize et
export async function syncLinkedHabitsForDate(
  userId: string | undefined,
  linkedModule: AutoLinkedHabitModule,
  dateStr?: string,
  options?: { onlyAutoOrHigher?: boolean }
) {
  if (!userId) return;
  try {
    await initDatabase();
    const targetDate = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : getTodayTurkeyDate();
    const linkedHabits = await db
      .select()
      .from(habits)
      .where(and(eq(habits.user_id, userId), eq(habits.linked_module, linkedModule), eq(habits.is_archived, 0)));

    if (!Array.isArray(linkedHabits) || linkedHabits.length === 0) return;

    let readingAgg: { sessionCount: number; totalMinutes: number; totalPages: number } | undefined;
    let workoutAgg: { sessionCount: number; totalMinutes: number } | undefined;
    let waterAgg: { totalAmountMl: number; goalMl: number } | undefined;

    if (linkedModule === 'reading') {
      const rows = await db
        .select({
          pages_read: readingSessions.pages_read,
          duration_minutes: readingSessions.duration_minutes
        })
        .from(readingSessions)
        .where(and(eq(readingSessions.user_id, userId), eq(readingSessions.session_date, targetDate)));
      let totalMinutes = 0;
      let totalPages = 0;
      for (const row of rows) {
        totalMinutes += Math.max(0, Number(row.duration_minutes) || 0);
        totalPages += Math.max(0, Number(row.pages_read) || 0);
      }
      readingAgg = { sessionCount: rows.length, totalMinutes, totalPages };
    } else if (linkedModule === 'workout') {
      const primaryMemberIds = await getPrimarySelfMemberIds(userId);
      const rows = await db
        .select({
          duration_minutes: workoutSessions.duration_minutes,
          duration_seconds: workoutSessions.duration_seconds
        })
        .from(workoutSessions)
        .where(
          and(
            eq(workoutSessions.user_id, userId),
            eq(workoutSessions.date, targetDate),
            buildPrimaryUserMemberFilter(workoutSessions.member_id, primaryMemberIds)
          )
        );
      let totalMinutes = 0;
      for (const row of rows) {
        const mins =
          row.duration_minutes !== null && row.duration_minutes !== undefined
            ? Number(row.duration_minutes)
            : row.duration_seconds !== null && row.duration_seconds !== undefined
              ? Number(row.duration_seconds) / 60
              : 0;
        totalMinutes += Math.max(0, Number.isFinite(mins) ? mins : 0);
      }
      workoutAgg = { sessionCount: rows.length, totalMinutes };
    } else if (linkedModule === 'water') {
      const rows = await db
        .select({
          member_id: waterIntakeLogs.member_id,
          amount_ml: waterIntakeLogs.amount_ml,
          goal_ml: waterIntakeLogs.goal_ml
        })
        .from(waterIntakeLogs)
        .where(
          and(
            eq(waterIntakeLogs.user_id, userId),
            eq(waterIntakeLogs.date, targetDate),
            isNull(waterIntakeLogs.member_id)
          )
        );
      const primary = rows.find((r) => !r.member_id);
      waterAgg = {
        totalAmountMl: Math.max(0, Number(primary?.amount_ml) || 0),
        goalMl: Math.max(0, Number(primary?.goal_ml) || 2500)
      };
    }

    const now = new Date().toISOString();

    for (const h of linkedHabits) {
      if (!h || h.linked_module !== linkedModule) continue;
      const { value, isCompleted } = computeLinkedHabitProgress({
        linkedModule,
        targetType: h.target_type,
        targetValue: Number(h.target_value || 1),
        unitLabel: h.unit_label,
        reading: readingAgg,
        workout: workoutAgg,
        water: waterAgg
      });

      const existing = (
        await db
          .select()
          .from(habitLogs)
          .where(and(eq(habitLogs.habit_id, h.id), eq(habitLogs.date, targetDate)))
          .limit(1)
      )[0];

      if (existing) {
        const isAutoLog = String(existing.id || '').startsWith('hlog-auto-');
        const currentVal = Number(existing.value || 0);
        if (options?.onlyAutoOrHigher && !isAutoLog) {
          if (value <= currentVal && !(isCompleted === 1 && existing.is_completed !== 1)) {
            continue;
          }
        }
        if (currentVal !== value || existing.is_completed !== isCompleted) {
          await db
            .update(habitLogs)
            .set({ is_completed: isCompleted, value, updated_at: now })
            .where(eq(habitLogs.id, existing.id));
        }
      } else if (value > 0 || isCompleted === 1) {
        await db.insert(habitLogs).values({
          id: `hlog-auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          habit_id: h.id,
          user_id: userId,
          date: targetDate,
          value,
          is_completed: isCompleted,
          created_at: now,
          updated_at: now
        });
      }
    }
  } catch (err) {
    console.error(`[EventBus Error - Habit Sync ${linkedModule}]:`, err);
  }
}

// 6. Kalori Üst Limiti (Diyet) Alışkanlık Senkronizasyonu:
// En az 1 öğün girildiyse ve günlük toplam kalori limitin altındaysa otomatik tamamlar; limit aşılırsa geri alır.
async function syncCalorieLimitHabits(
  userId: string | undefined,
  dateStr: string,
  totalCalories: number,
  mealCount: number,
  profileCalorieTarget: number
) {
  if (!userId) return;
  try {
    await initDatabase();
    const linkedHabits = await db
      .select()
      .from(habits)
      .where(and(eq(habits.user_id, userId), eq(habits.linked_module, 'calorie_limit'), eq(habits.is_archived, 0)));

    if (!Array.isArray(linkedHabits) || linkedHabits.length === 0) return;
    const now = new Date().toISOString();
    const roundedCal = Math.max(0, Math.round(totalCalories));

    for (const h of linkedHabits) {
      if (!h || h.linked_module !== 'calorie_limit') continue;
      const limit =
        h.target_type === 'numeric' && Number(h.target_value) > 100
          ? Number(h.target_value)
          : profileCalorieTarget;
      const isWithinLimit = mealCount > 0 && roundedCal <= limit;

      const existing = (
        await db
          .select()
          .from(habitLogs)
          .where(and(eq(habitLogs.habit_id, h.id), eq(habitLogs.date, dateStr)))
          .limit(1)
      )[0];

      if (existing) {
        await db
          .update(habitLogs)
          .set({
            is_completed: isWithinLimit ? 1 : 0,
            value: h.target_type === 'numeric' ? roundedCal : (isWithinLimit ? 1 : 0),
            updated_at: now
          })
          .where(eq(habitLogs.id, existing.id));
      } else if (isWithinLimit) {
        await db.insert(habitLogs).values({
          id: `hlog-cal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          habit_id: h.id,
          user_id: userId,
          date: dateStr,
          value: h.target_type === 'numeric' ? roundedCal : 1,
          is_completed: 1,
          created_at: now,
          updated_at: now
        });
      }
    }
  } catch (err) {
    console.error('[EventBus Error - Habit Calorie Limit Sync]:', err);
  }
}

registerCoreDomainListeners();
