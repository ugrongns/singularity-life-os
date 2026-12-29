import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import crypto from 'crypto';
import { db, initDatabase } from '@/db';
import { users } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import {
  claimTelegramDigestForDay,
  generateUserMorningDigest,
  getTelegramDigestPreferences,
  releaseTelegramDigestClaim,
  sendTelegramHtmlMessage
} from '@/lib/telegram-digest';

const isNumericChatId = (val: unknown): boolean =>
  typeof val === 'string' && /^-?\d+$/.test(val.trim());

function verifyCronAuthorization(req: Request): { ok: boolean; status: number; error?: string } {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return {
      ok: false,
      status: 500,
      error: 'CRON_SECRET ortam değişkeni tanımlı değil.'
    };
  }

  const authHeader = req.headers.get('authorization') || '';
  const expected = `Bearer ${cronSecret}`;
  const providedBuf = Buffer.from(authHeader, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');

  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return {
      ok: false,
      status: 401,
      error: 'Yetkisiz cron isteği.'
    };
  }

  return { ok: true, status: 200 };
}

async function handleCronDispatch(req: Request) {
  const authCheck = verifyCronAuthorization(req);
  if (!authCheck.ok) {
    return NextResponse.json({ success: false, error: authCheck.error }, { status: authCheck.status });
  }

  try {
    await initDatabase();

    const url = new URL(req.url);
    const force = url.searchParams.get('force') === '1';
    const now = new Date();
    const todayTr = getTodayTurkeyDate(now);

    const enabledUsers = await db
      .select()
      .from(users)
      .where(eq(users.telegram_enabled, 1));

    let sent = 0;
    let skipped = 0;
    let failed = 0;
    const details: Array<{ user_id: string; status: string; reason?: string }> = [];

    for (const user of enabledUsers) {
      const chatId = (user.telegram_chat_id || '').trim();
      const token = (user.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN || '').trim();

      if (!token || !isNumericChatId(chatId)) {
        skipped++;
        details.push({ user_id: user.id, status: 'skipped', reason: 'missing_token_or_chat_id' });
        continue;
      }

      const prefs = await getTelegramDigestPreferences(user.id);
      if (!prefs.auto_digest_enabled) {
        skipped++;
        details.push({ user_id: user.id, status: 'skipped', reason: 'auto_digest_disabled' });
        continue;
      }

      if (!force && prefs.last_sent_date === todayTr) {
        skipped++;
        details.push({ user_id: user.id, status: 'skipped', reason: 'already_sent_today' });
        continue;
      }

      const digest = await generateUserMorningDigest({
        userId: user.id,
        familyId: user.family_id,
        mode: prefs.digest_mode,
        now
      });

      if (!digest.shouldSend || !digest.text) {
        skipped++;
        details.push({ user_id: user.id, status: 'skipped', reason: 'no_actionable_alerts' });
        continue;
      }

      // Eşzamanlı cron çalıştırmalarına karşı gönderim öncesi günlük claim kilidi al
      await claimTelegramDigestForDay(user.id, todayTr);

      const sendResult = await sendTelegramHtmlMessage(token, chatId, digest.text);
      if (sendResult.ok) {
        sent++;
        details.push({ user_id: user.id, status: 'sent' });
      } else {
        await releaseTelegramDigestClaim(user.id, prefs.last_sent_date);
        failed++;
        details.push({ user_id: user.id, status: 'failed', reason: sendResult.error });
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        date_tr: todayTr,
        total_enabled_users: enabledUsers.length,
        sent,
        skipped,
        failed,
        details
      }
    });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function GET(req: Request) {
  return handleCronDispatch(req);
}

export async function POST(req: Request) {
  return handleCronDispatch(req);
}
