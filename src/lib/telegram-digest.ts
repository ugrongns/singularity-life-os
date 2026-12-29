import { db } from '@/db';
import {
  appSettings,
  books,
  tasks,
  userHealthProfile,
  userReadingProfile,
  waterIntakeLogs
} from '@/db/schema';
import { and, eq, isNull, ne, or } from 'drizzle-orm';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import { computeUserNotifications, type AppNotification, type NotificationsSummary } from '@/lib/notifications-engine';
import { summarizeTodayMit } from '@/lib/tasks-engine';

export type TelegramDigestMode = 'full_digest' | 'alerts_only';

export interface TelegramDigestPreferences {
  auto_digest_enabled: boolean;
  digest_mode: TelegramDigestMode;
  last_sent_date: string | null;
}

export const DEFAULT_TELEGRAM_DIGEST_PREFS: TelegramDigestPreferences = {
  auto_digest_enabled: true,
  digest_mode: 'full_digest',
  last_sent_date: null
};

export function getTelegramDigestPrefsKey(userId: string): string {
  return `telegram_digest_prefs_${userId}`;
}

export function getTelegramDigestLastSentKey(userId: string): string {
  return `telegram_digest_last_sent_${userId}`;
}

export function escapeTelegramHtml(input: string): string {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatTrDotDate(dateTr: string): string {
  const parts = dateTr.split('-');
  if (parts.length !== 3) return dateTr;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

export async function getTelegramDigestPreferences(userId: string): Promise<TelegramDigestPreferences> {
  const prefsKey = getTelegramDigestPrefsKey(userId);
  const lastSentKey = getTelegramDigestLastSentKey(userId);

  try {
    const [prefRows, lastSentRows] = await Promise.all([
      db.select().from(appSettings).where(eq(appSettings.key, prefsKey)).limit(1),
      db.select().from(appSettings).where(eq(appSettings.key, lastSentKey)).limit(1)
    ]);

    let autoDigestEnabled = DEFAULT_TELEGRAM_DIGEST_PREFS.auto_digest_enabled;
    let digestMode: TelegramDigestMode = DEFAULT_TELEGRAM_DIGEST_PREFS.digest_mode;

    if (prefRows[0]?.value) {
      const parsed = JSON.parse(prefRows[0].value);
      if (typeof parsed?.auto_digest_enabled === 'boolean') {
        autoDigestEnabled = parsed.auto_digest_enabled;
      }
      if (parsed?.digest_mode === 'full_digest' || parsed?.digest_mode === 'alerts_only') {
        digestMode = parsed.digest_mode;
      }
    }

    const lastSentDate = typeof lastSentRows[0]?.value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(lastSentRows[0].value)
      ? lastSentRows[0].value
      : null;

    return {
      auto_digest_enabled: autoDigestEnabled,
      digest_mode: digestMode,
      last_sent_date: lastSentDate
    };
  } catch {
    return { ...DEFAULT_TELEGRAM_DIGEST_PREFS };
  }
}

export async function saveTelegramDigestPreferences(
  userId: string,
  updates: Partial<{ auto_digest_enabled: boolean; digest_mode: TelegramDigestMode }>
): Promise<TelegramDigestPreferences> {
  const current = await getTelegramDigestPreferences(userId);
  const next: TelegramDigestPreferences = {
    auto_digest_enabled: typeof updates.auto_digest_enabled === 'boolean'
      ? updates.auto_digest_enabled
      : current.auto_digest_enabled,
    digest_mode: updates.digest_mode === 'alerts_only' || updates.digest_mode === 'full_digest'
      ? updates.digest_mode
      : current.digest_mode,
    last_sent_date: current.last_sent_date
  };

  const nowIso = new Date().toISOString();
  const prefsKey = getTelegramDigestPrefsKey(userId);
  const serialized = JSON.stringify({
    auto_digest_enabled: next.auto_digest_enabled,
    digest_mode: next.digest_mode
  });

  await db
    .insert(appSettings)
    .values({
      key: prefsKey,
      value: serialized,
      updated_at: nowIso
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        value: serialized,
        updated_at: nowIso
      }
    });

  return next;
}

export async function markTelegramDigestSent(userId: string, dateTr: string): Promise<void> {
  const nowIso = new Date().toISOString();
  const lastSentKey = getTelegramDigestLastSentKey(userId);
  await db
    .insert(appSettings)
    .values({
      key: lastSentKey,
      value: dateTr,
      updated_at: nowIso
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        value: dateTr,
        updated_at: nowIso
      }
    });
}

export async function claimTelegramDigestForDay(userId: string, dateTr: string): Promise<void> {
  await markTelegramDigestSent(userId, dateTr);
}

export async function releaseTelegramDigestClaim(userId: string, previousDateTr: string | null): Promise<void> {
  await markTelegramDigestSent(userId, previousDateTr || '');
}

function formatNotificationLine(n: AppNotification): string {
  const icon = n.icon ? `${n.icon} ` : '';
  const cleanTitle = escapeTelegramHtml(n.title);
  const cleanSubtitle = escapeTelegramHtml(n.subtitle);
  return `• ${icon}<b>${cleanTitle}</b> — ${cleanSubtitle}`;
}

export interface BuildMorningDigestInput {
  todayTr: string;
  summary: NotificationsSummary;
  mitTasks: Array<{ title: string }>;
  pendingTaskCount: number;
  activeBook?: { title: string; current_page: number | null; total_pages: number | null } | null;
  dailyTargetPages?: number | null;
  waterConsumedMl: number;
  waterTargetMl: number;
  mode: TelegramDigestMode;
}

export interface BuiltMorningDigest {
  text: string;
  shouldSend: boolean;
  criticalCount: number;
  warningCount: number;
  totalNotifications: number;
}

export function buildMorningDigestMessage(input: BuildMorningDigestInput): BuiltMorningDigest {
  const criticalList = input.summary.notifications.filter(n => n.priority === 'critical');
  const warningList = input.summary.notifications.filter(n => n.priority === 'warning');
  const hasActionableAlerts = criticalList.length > 0 || warningList.length > 0;

  if (input.mode === 'alerts_only' && !hasActionableAlerts) {
    return {
      text: '',
      shouldSend: false,
      criticalCount: 0,
      warningCount: 0,
      totalNotifications: input.summary.total
    };
  }

  const lines: string[] = [];
  lines.push(`🌅 <b>Singularity Sabah Özeti — ${formatTrDotDate(input.todayTr)}</b>`);
  lines.push('');

  if (criticalList.length > 0) {
    lines.push(`🚨 <b>KRİTİK UYARILAR (${criticalList.length})</b>`);
    for (const item of criticalList.slice(0, 6)) {
      lines.push(formatNotificationLine(item));
    }
    if (criticalList.length > 6) {
      lines.push(`<i>… ve +${criticalList.length - 6} kritik uyarı daha</i>`);
    }
    lines.push('');
  }

  if (warningList.length > 0) {
    lines.push(`⚠️ <b>YAKLAŞANLAR (${warningList.length})</b>`);
    for (const item of warningList.slice(0, 6)) {
      lines.push(formatNotificationLine(item));
    }
    if (warningList.length > 6) {
      lines.push(`<i>… ve +${warningList.length - 6} yaklaşan uyarı daha</i>`);
    }
    lines.push('');
  }

  if (!hasActionableAlerts) {
    lines.push('✅ Bugün geciken veya acil ödeme/evrak uyarısı yok.');
    lines.push('');
  }

  if (input.mode === 'full_digest') {
    lines.push('🎯 <b>GÜNÜN ODAĞI (MIT) &amp; HEDEFLER</b>');
    if (input.mitTasks.length > 0) {
      for (const t of input.mitTasks.slice(0, 5)) {
        lines.push(`• ⬜ ${escapeTelegramHtml(t.title)}`);
      }
      if (input.mitTasks.length > 5) {
        lines.push(`<i>… ve +${input.mitTasks.length - 5} MIT görevi daha</i>`);
      }
    } else {
      lines.push(
        input.pendingTaskCount > 0
          ? `• Bugün için seçili MIT yok (${input.pendingTaskCount} bekleyen görev)`
          : '• Bekleyen görev bulunmuyor'
      );
    }

    if (input.activeBook) {
      const curr = input.activeBook.current_page || 0;
      const total = input.activeBook.total_pages || 0;
      const targetPart = input.dailyTargetPages ? ` • Günlük hedef: ${input.dailyTargetPages} sf` : '';
      lines.push(
        `• 📚 Okuma: ${escapeTelegramHtml(input.activeBook.title)} (${curr}/${total} sf${targetPart})`
      );
    }

    const formattedConsumed = new Intl.NumberFormat('tr-TR').format(input.waterConsumedMl);
    const formattedTarget = new Intl.NumberFormat('tr-TR').format(input.waterTargetMl);
    lines.push(`• 💧 Su Hedefi: ${formattedConsumed} / ${formattedTarget} ml`);
    lines.push('');
  }

  lines.push('<i>Güncel uyarılar için /bildirimler, hızlı özet için /ozet yazabilirsiniz.</i>');

  return {
    text: lines.join('\n'),
    shouldSend: true,
    criticalCount: criticalList.length,
    warningCount: warningList.length,
    totalNotifications: input.summary.total
  };
}

export function buildAlertsListMessage(todayTr: string, summary: NotificationsSummary): string {
  const lines: string[] = [];
  lines.push(`🔔 <b>Singularity Bildirimler — ${formatTrDotDate(todayTr)}</b>`);
  lines.push('');

  if (summary.notifications.length === 0) {
    lines.push('✅ Şu an bekleyen kritik veya yaklaşan bildiriminiz yok.');
    return lines.join('\n');
  }

  const criticalList = summary.notifications.filter(n => n.priority === 'critical');
  const warningList = summary.notifications.filter(n => n.priority === 'warning');
  const infoList = summary.notifications.filter(n => n.priority === 'info');

  if (criticalList.length > 0) {
    lines.push(`🚨 <b>KRİTİK (${criticalList.length})</b>`);
    for (const n of criticalList.slice(0, 8)) lines.push(formatNotificationLine(n));
    lines.push('');
  }

  if (warningList.length > 0) {
    lines.push(`⚠️ <b>YAKLAŞAN (${warningList.length})</b>`);
    for (const n of warningList.slice(0, 8)) lines.push(formatNotificationLine(n));
    lines.push('');
  }

  if (infoList.length > 0) {
    lines.push(`ℹ️ <b>BİLGİ (${infoList.length})</b>`);
    for (const n of infoList.slice(0, 5)) lines.push(formatNotificationLine(n));
    lines.push('');
  }

  return lines.join('\n').trim();
}

export async function generateUserMorningDigest(params: {
  userId: string;
  familyId?: string | null;
  mode: TelegramDigestMode;
  now?: Date;
}): Promise<BuiltMorningDigest> {
  const now = params.now || new Date();
  const todayTr = getTodayTurkeyDate(now);
  const effectiveFamilyId = params.familyId || `fam-${params.userId}`;

  const [summary, pendingTasks, healthRows, readingBooks, readingProfileRows, todayWaterRows] = await Promise.all([
    computeUserNotifications({ userId: params.userId, familyId: effectiveFamilyId, now }),
    db.select().from(tasks).where(
      and(
        ne(tasks.status, 'completed'),
        or(
          eq(tasks.user_id, params.userId),
          and(eq(tasks.family_id, effectiveFamilyId), eq(tasks.is_family_shared, 1))
        )
      )
    ),
    db.select().from(userHealthProfile).where(eq(userHealthProfile.user_id, params.userId)).limit(1),
    db.select().from(books).where(and(eq(books.user_id, params.userId), eq(books.status, 'reading'))).limit(1),
    db.select().from(userReadingProfile).where(eq(userReadingProfile.user_id, params.userId)).limit(1),
    (async () => {
      try {
        return await db
          .select()
          .from(waterIntakeLogs)
          .where(
            and(
              eq(waterIntakeLogs.user_id, params.userId),
              eq(waterIntakeLogs.date, todayTr),
              isNull(waterIntakeLogs.member_id)
            )
          )
          .limit(1);
      } catch {
        return [];
      }
    })()
  ]);

  const mitTasks = summarizeTodayMit(pendingTasks, todayTr).todayMitTasks;
  const health = healthRows[0];
  const waterLog = Array.isArray(todayWaterRows) ? todayWaterRows[0] : undefined;
  const activeBook = readingBooks[0] || null;
  const dailyTargetPages = readingProfileRows[0]?.daily_target_pages || null;

  return buildMorningDigestMessage({
    todayTr,
    summary,
    mitTasks,
    pendingTaskCount: pendingTasks.length,
    activeBook,
    dailyTargetPages,
    waterConsumedMl: Number(waterLog?.amount_ml) || 0,
    waterTargetMl: Number(waterLog?.goal_ml) || health?.daily_water_target_ml || 2500,
    mode: params.mode
  });
}

export async function sendTelegramHtmlMessage(
  token: string,
  chatId: string,
  htmlText: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        chat_id: chatId,
        text: htmlText,
        parse_mode: 'HTML',
        disable_web_page_preview: true
      })
    });
    const json = await res.json();
    if (!res.ok || !json?.ok) {
      return { ok: false, error: json?.description || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Telegram bağlantı hatası';
    return { ok: false, error: msg };
  }
}
