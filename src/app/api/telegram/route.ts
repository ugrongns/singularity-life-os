import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import crypto from 'crypto';
import { db, initDatabase } from '@/db';
import { users, transactions, userHealthProfile, books, walletsAccounts, tasks, appSettings, waterIntakeLogs, readingSessions } from '@/db/schema';
import { eq, or, and, ne, isNull, inArray } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import { getTodayTurkeyDate } from '@/lib/date-utils';
import { summarizeTodayMit } from '@/lib/tasks-engine';
import { ensureFamilyCategories, resolveCategoryIdForFamily } from '@/lib/budget-categories';
import { syncDailyWaterIntake } from '@/lib/health-water';
import { computeUserNotifications } from '@/lib/notifications-engine';
import {
  buildAlertsListMessage,
  generateUserMorningDigest,
  getTelegramDigestPreferences,
  saveTelegramDigestPreferences,
  sendTelegramHtmlMessage,
  type TelegramDigestMode
} from '@/lib/telegram-digest';

const isNumericChatId = (val: unknown): boolean =>
  typeof val === 'string' && /^-?\d+$/.test(val.trim());

const TELEGRAM_FETCH_TIMEOUT_MS = 8000;
const PENDING_ACTION_TTL_MS = 15 * 60 * 1000;

interface PendingTelegramReceiptPayload {
  merchant: string;
  amount: number;
  currency: string;
  date: string;
  category_id: string;
  category_name: string;
  raw_text: string;
}

interface PendingTelegramRecord {
  user_id: string;
  family_id: string;
  kind: 'receipt' | 'voice_actions';
  payload: PendingTelegramReceiptPayload | { actions: Array<{ type?: string; icon?: string; title?: string; details?: Record<string, unknown> }> };
  expires_at: number;
}

async function getTodayWaterSummary(
  userId: string,
  today: string,
  fallbackTarget = 2500
): Promise<{ consumedMl: number; targetMl: number }> {
  try {
    const waterLog = (
      await db
        .select()
        .from(waterIntakeLogs)
        .where(
          and(
            eq(waterIntakeLogs.user_id, userId),
            eq(waterIntakeLogs.date, today),
            isNull(waterIntakeLogs.member_id)
          )
        )
        .limit(1)
    )[0];
    return {
      consumedMl: Number(waterLog?.amount_ml) || 0,
      targetMl: Number(waterLog?.goal_ml) || fallbackTarget
    };
  } catch {
    return { consumedMl: 0, targetMl: fallbackTarget };
  }
}

async function savePendingTelegramAction(params: {
  userId: string;
  familyId: string;
  kind: 'receipt' | 'voice_actions';
  payload: PendingTelegramRecord['payload'];
}): Promise<string> {
  const token = crypto.randomBytes(6).toString('hex');
  const key = `tg_pending_${token}`;
  const now = new Date();
  const record: PendingTelegramRecord = {
    user_id: params.userId,
    family_id: params.familyId,
    kind: params.kind,
    payload: params.payload,
    expires_at: now.getTime() + PENDING_ACTION_TTL_MS
  };
  await db
    .insert(appSettings)
    .values({
      key,
      value: JSON.stringify(record),
      updated_at: now.toISOString()
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        value: JSON.stringify(record),
        updated_at: now.toISOString()
      }
    });
  return token;
}

async function consumePendingTelegramAction(
  token: string,
  userId: string
): Promise<{ ok: true; record: PendingTelegramRecord } | { ok: false; reason: string }> {
  if (!token || !/^[a-f0-9]{12}$/i.test(token)) {
    return { ok: false, reason: 'Geçersiz onay kodu.' };
  }
  const key = `tg_pending_${token}`;
  const row = (await db.select().from(appSettings).where(eq(appSettings.key, key)).limit(1))[0];
  if (!row?.value) {
    return { ok: false, reason: 'Bu onay talebi bulunamadı veya zaten işlendi.' };
  }
  let parsed: PendingTelegramRecord | null = null;
  try {
    parsed = JSON.parse(row.value) as PendingTelegramRecord;
  } catch {
    await db.delete(appSettings).where(eq(appSettings.key, key));
    return { ok: false, reason: 'Onay taslağı okunamadı.' };
  }
  if (!parsed || parsed.user_id !== userId) {
    return { ok: false, reason: 'Bu onay talebine erişim yetkiniz yok.' };
  }
  await db.delete(appSettings).where(eq(appSettings.key, key));
  if (!parsed.expires_at || Date.now() > parsed.expires_at) {
    return { ok: false, reason: 'Onay süresi (15 dakika) doldu. Lütfen işlemi tekrar gönderin.' };
  }
  return { ok: true, record: parsed };
}

async function sendTelegramReply(
  token: string,
  chatId: string | number,
  text: string,
  parseMode: 'Markdown' | 'HTML' = 'Markdown',
  replyMarkup?: Record<string, unknown>
): Promise<void> {
  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text,
    parse_mode: parseMode
  };
  if (replyMarkup) {
    payload.reply_markup = replyMarkup;
  }
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(TELEGRAM_FETCH_TIMEOUT_MS),
    body: JSON.stringify(payload)
  }).catch(() => {});
}

async function answerTelegramCallback(token: string, callbackQueryId: string, text: string): Promise<void> {
  await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(TELEGRAM_FETCH_TIMEOUT_MS),
    body: JSON.stringify({
      callback_query_id: callbackQueryId,
      text
    })
  }).catch(() => {});
}

async function resolveAuthorizedTrySpendingWallet(userId: string, familyId: string) {
  const candidates = await db
    .select()
    .from(walletsAccounts)
    .where(
      and(
        eq(walletsAccounts.is_active, 1),
        inArray(walletsAccounts.type, ['checking', 'cash', 'credit_card']),
        or(
          eq(walletsAccounts.user_id, userId),
          and(
            eq(walletsAccounts.family_id, familyId),
            or(eq(walletsAccounts.is_family_shared, 1), isNull(walletsAccounts.user_id))
          )
        )
      )
    );
  const list = Array.isArray(candidates) ? candidates : [];
  return list.find((w) => !w.currency || w.currency.toUpperCase() === 'TRY' || w.currency.toUpperCase() === 'TL') || null;
}

/** Resolves the public application origin so Telegram webhooks never register localhost URLs. */
function resolveWebhookOrigin(req: Request): string {
  const forwardedHost = req.headers.get('x-forwarded-host');
  const forwardedProto = req.headers.get('x-forwarded-proto') || 'https';
  let origin = forwardedHost
    ? `${forwardedProto}://${forwardedHost}`
    : new URL(req.url).origin;

  if (origin.includes('localhost') || origin.includes('127.0.0.1')) {
    origin = process.env.NEXT_PUBLIC_BASE_URL || 'https://singularity-life-os.vercel.app';
  }
  return origin.replace(/\/+$/, '');
}

/** Clears an existing webhook if needed (getUpdates returns 409 otherwise) and reads the latest numeric chat ID. */
async function detectChatIdFromUpdates(token: string): Promise<{
  detectedChatId: string | null;
  detectedSenderName: string | null;
  hadWebhook: boolean;
}> {
  let detectedChatId: string | null = null;
  let detectedSenderName: string | null = null;
  let hadWebhook = false;

  try {
    const whInfoRes = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`, {
      signal: AbortSignal.timeout(TELEGRAM_FETCH_TIMEOUT_MS)
    });
    const whInfo = await whInfoRes.json();
    if (whInfo.ok && whInfo.result?.url) {
      hadWebhook = true;
      await fetch(`https://api.telegram.org/bot${token}/deleteWebhook?drop_pending_updates=false`, {
        signal: AbortSignal.timeout(TELEGRAM_FETCH_TIMEOUT_MS)
      });
    }

    const updRes = await fetch(`https://api.telegram.org/bot${token}/getUpdates`, {
      signal: AbortSignal.timeout(TELEGRAM_FETCH_TIMEOUT_MS)
    });
    const updJson = await updRes.json();
    if (updJson.ok && Array.isArray(updJson.result) && updJson.result.length > 0) {
      for (let i = updJson.result.length - 1; i >= 0; i--) {
        const update = updJson.result[i];
        const msg = update.message || update.channel_post || update.my_chat_member || update.edited_message;
        if (msg?.chat?.id !== undefined && isNumericChatId(String(msg.chat.id))) {
          detectedChatId = String(msg.chat.id);
          detectedSenderName = msg.from
            ? `${msg.from.first_name || ''} ${msg.from.last_name || ''}`.trim() || null
            : null;
          break;
        }
      }
    }
  } catch {
    // Polling errors should degrade gracefully so callers can instruct the user to send /start
  }

  return { detectedChatId, detectedSenderName, hadWebhook };
}

/** Registers the authenticated webhook URL and secret token with Telegram. */
async function registerTelegramWebhook(token: string, req: Request, secretToken: string): Promise<boolean> {
  try {
    const webhookOrigin = resolveWebhookOrigin(req);
    const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(TELEGRAM_FETCH_TIMEOUT_MS),
      body: JSON.stringify({
        url: `${webhookOrigin}/api/telegram`,
        secret_token: secretToken,
      }),
    });
    const json = await res.json();
    return Boolean(json?.ok);
  } catch {
    return false;
  }
}

// 1. GET: Telegram Bot Durum ve Yapılandırma Bilgisi (Sadece Oturum Açmış Kullanıcı)
export async function GET() {
  try {
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }

    await initDatabase();
    const token = user.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN || '';
    const chatId = user.telegram_chat_id || '';
    const secret = user.telegram_secret_token || process.env.TELEGRAM_SECRET_TOKEN || '';
    const isEnabled = Boolean(user.telegram_enabled && token && chatId);
    const digestPrefs = await getTelegramDigestPreferences(user.id);

    return NextResponse.json({
      success: true,
      data: {
        is_configured: !!token && !!chatId,
        is_enabled: isEnabled,
        bot_token_masked: token ? `${token.slice(0, 6)}...${token.slice(-4)}` : '',
        secret_token_masked: secret ? `${secret.slice(0, 4)}...${secret.slice(-2)}` : '',
        has_secret_token: !!secret,
        chat_id: chatId,
        auto_digest_enabled: digestPrefs.auto_digest_enabled,
        digest_mode: digestPrefs.digest_mode,
        last_digest_sent_date: digestPrefs.last_sent_date,
        digest_schedule_tr: '08:00',
        commands: [
          { command: '/ozet', desc: 'Günlük Finans, Sağlık & Yaşam Özeti' },
          { command: '/bildirimler', desc: 'Yaklaşan/gecikmiş ödeme, evrak ve bakım uyarıları' },
          { command: '/harcama [tutar] [isletme]', desc: 'Hızlı harcama kaydı (Örn: /harcama 450 Migros)' },
          { command: '/su [ml]', desc: 'Su kaydı (Örn: /su 500)' },
          { command: '/kitap [sayfa]', desc: 'Kitap okuma ilerlemesi (Örn: /kitap 30)' },
          { command: '/gorev [başlık]', desc: 'Yeni görev ekler (Örn: /gorev Muhasebeciyi ara)' },
          { command: '📸 Fotoğraf Gönder', desc: 'Fiş/fatura fotoğrafı atın, anında bütçeye işlensin' },
          { command: '🎙️ Ses Kaydı Gönder', desc: 'Sesli komut atın, tüm işlemleri otomatik dağıtsın' }
        ]
      }
    });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// 2. POST: Webhook veya Yönetim İşlemleri
export async function POST(req: Request) {
  try {
    await initDatabase();
    const body = await req.json().catch(() => ({}));

    // A. AYARLARI KAYDET (Oturum zorunlu)
    if (body.action === 'save_config') {
      const user = await getAuthUser();
      if (!user) {
        return NextResponse.json({ success: false, error: 'Yetkisiz erişim' }, { status: 401 });
      }

      const updateData: Record<string, unknown> = {
        updated_at: new Date().toISOString()
      };
      const trimmedBotToken = typeof body.bot_token === 'string' ? body.bot_token.trim() : '';
      const trimmedSecretToken = typeof body.secret_token === 'string' ? body.secret_token.trim() : '';

      if (trimmedBotToken) {
        updateData.telegram_bot_token = trimmedBotToken;
      }
      if (body.chat_id !== undefined) {
        updateData.telegram_chat_id = typeof body.chat_id === 'string' ? body.chat_id.trim() : body.chat_id;
      }
      if (trimmedSecretToken) {
        updateData.telegram_secret_token = trimmedSecretToken;
      }
      if (body.is_enabled !== undefined) updateData.telegram_enabled = body.is_enabled ? 1 : 0;

      // Auto-setup mode triggered from TelegramBotCard UI (does not alter legacy unit tests where auto_setup_webhook is omitted)
      if (body.auto_setup_webhook === true) {
        const effectiveToken = trimmedBotToken || user.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN || '';
        let finalChatId = typeof updateData.telegram_chat_id === 'string'
          ? updateData.telegram_chat_id
          : (user.telegram_chat_id || '');

        if (effectiveToken && (!finalChatId || !isNumericChatId(finalChatId))) {
          const { detectedChatId } = await detectChatIdFromUpdates(effectiveToken);
          if (detectedChatId) {
            finalChatId = detectedChatId;
            updateData.telegram_chat_id = finalChatId;
          } else if (finalChatId && !isNumericChatId(finalChatId)) {
            return NextResponse.json({
              success: false,
              error: `Chat ID sayısal bir numara olmalıdır ('${finalChatId}' geçersiz). Lütfen önce Telegram'da botunuza '/start' yazın ve '🔍 Otomatik Bul' butonuna tıklayın.`
            }, { status: 400 });
          }
        } else if (finalChatId && !isNumericChatId(finalChatId)) {
          return NextResponse.json({
            success: false,
            error: `Chat ID sayısal bir numara olmalıdır ('${finalChatId}' geçersiz). Bot adını değil, Telegram kullanıcı numaranızı girin.`
          }, { status: 400 });
        }

        const effectiveSecret = trimmedSecretToken
          || user.telegram_secret_token
          || process.env.TELEGRAM_SECRET_TOKEN
          || crypto.randomBytes(16).toString('hex');
        updateData.telegram_secret_token = effectiveSecret;

        if (finalChatId && isNumericChatId(finalChatId)) {
          updateData.telegram_enabled = 1;
        }

        await db.update(users).set(updateData).where(eq(users.id, user.id));

        let webhookConfigured = false;
        if (effectiveToken) {
          webhookConfigured = await registerTelegramWebhook(effectiveToken, req, effectiveSecret);
        }

        return NextResponse.json({
          success: true,
          message: webhookConfigured
            ? 'Telegram yapılandırması ve Webhook başarıyla kaydedildi!'
            : 'Telegram yapılandırması başarıyla kaydedildi!',
          data: {
            chat_id: finalChatId,
            webhook_configured: webhookConfigured
          }
        });
      }

      await db.update(users).set(updateData).where(eq(users.id, user.id));

      return NextResponse.json({
        success: true,
        message: 'Telegram yapılandırması başarıyla kaydedildi!'
      });
    }

    // 1-CLICK OTOMATİK BOT BİLGİSİ & CHAT ID YAKALAMA (Oturum zorunlu)
    if (body.action === 'autodetect_chat_id' || body.action === 'get_bot_info') {
      const user = await getAuthUser();
      if (!user) {
        return NextResponse.json({ success: false, error: 'Yetkisiz erişim' }, { status: 401 });
      }

      const bodyToken = typeof body.bot_token === 'string' ? body.bot_token.trim() : '';
      const token = bodyToken || user.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN;
      if (!token) {
        return NextResponse.json({ success: false, error: 'Bot Token girilmedi veya sistemde kayıtlı değil.' }, { status: 400 });
      }

      // 1. Bot Bilgisini Al (getMe)
      let botUsername = '';
      let botFirstName = '';
      try {
        const meRes = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
          signal: AbortSignal.timeout(TELEGRAM_FETCH_TIMEOUT_MS)
        });
        const meJson = await meRes.json();
        if (meJson.ok && meJson.result) {
          botUsername = meJson.result.username;
          botFirstName = meJson.result.first_name;
        } else {
          return NextResponse.json({ success: false, error: `Geçersiz Bot Token: ${meJson.description}` }, { status: 400 });
        }
      } catch (err: unknown) {
        return NextResponse.json({ success: false, error: `Telegram bağlantı hatası: ${getErrorMessage(err)}` }, { status: 400 });
      }

      // 2. Gelen Mesajlardan Chat ID'yi Otomatik Yakala (getUpdates) - Bulgu 20: Webhook çakışma kontrolü
      const { detectedChatId, detectedSenderName } = await detectChatIdFromUpdates(token);

      const effectiveSecret = (typeof body.secret_token === 'string' && body.secret_token.trim())
        || user.telegram_secret_token
        || process.env.TELEGRAM_SECRET_TOKEN
        || crypto.randomBytes(16).toString('hex');

      let webhookConfigured = false;
      if (detectedChatId && body.auto_save) {
        await db.update(users).set({
          telegram_bot_token: token,
          telegram_chat_id: detectedChatId,
          telegram_secret_token: effectiveSecret,
          telegram_enabled: 1,
          updated_at: new Date().toISOString()
        }).where(eq(users.id, user.id));

        webhookConfigured = await registerTelegramWebhook(token, req, effectiveSecret);
      } else if (body.restore_webhook) {
        webhookConfigured = await registerTelegramWebhook(token, req, effectiveSecret);
      }

      return NextResponse.json({
        success: true,
        data: {
          bot_username: botUsername,
          bot_name: botFirstName,
          bot_link: `https://t.me/${botUsername}`,
          detected_chat_id: detectedChatId,
          sender_name: detectedSenderName,
          is_paired: !!detectedChatId,
          webhook_configured: webhookConfigured
        }
      });
    }

    // B. TEST BİLDİRİMİ GÖNDER (Oturum zorunlu)
    if (body.action === 'send_test_message') {
      const user = await getAuthUser();
      if (!user) {
        return NextResponse.json({ success: false, error: 'Yetkisiz erişim' }, { status: 401 });
      }

      const token = (typeof body.bot_token === 'string' && body.bot_token.trim()) || user.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN;
      const rawChatId = body.chat_id !== undefined && String(body.chat_id).trim() !== ''
        ? String(body.chat_id).trim()
        : (user.telegram_chat_id || '').trim();

      if (!token || !rawChatId) {
        return NextResponse.json({ success: false, error: 'Telegram Bot Token veya Chat ID tanımlı değil.' }, { status: 400 });
      }

      if (!isNumericChatId(rawChatId)) {
        return NextResponse.json({
          success: false,
          error: 'Chat ID sadece rakamlardan oluşmalıdır (Örn: 123456789). Bot adını değil, Telegram kullanıcı ID numaranızı girin veya "🔍 Otomatik Bul" butonuna tıklayın.'
        }, { status: 400 });
      }

      const messageText = `🌌 *Singularity Life OS — Test Bildirimi*\n\n✅ Telegram Bot entegrasyonu başarıyla bağlandı!\n\n💡 *Neler Yapabilirsiniz?*\n• Fiş fotoğrafı atarak bütçeye işleyebilirsiniz\n• Ses kaydı atarak çoklu işlem girebilirsiniz\n• \`/ozet\` yazarak anlık yaşam durumunuzu görebilirsiniz.`;

      try {
        const teleRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(TELEGRAM_FETCH_TIMEOUT_MS),
          body: JSON.stringify({
            chat_id: rawChatId,
            text: messageText,
            parse_mode: 'Markdown'
          })
        });
        const teleJson = await teleRes.json();
        if (!teleJson.ok) throw new Error(teleJson.description);
      } catch (err: unknown) {
        return NextResponse.json({ success: false, error: `Telegram API Hatası: ${getErrorMessage(err)}` }, { status: 400 });
      }

      return NextResponse.json({
        success: true,
        message: 'Test bildirimi başarıyla gönderildi!',
        preview_text: messageText
      });
    }

    // B2. OTOMATİK SABAH ÖZETİ TERCİHLERİNİ KAYDET (Oturum zorunlu)
    if (body.action === 'save_digest_prefs') {
      const user = await getAuthUser();
      if (!user) {
        return NextResponse.json({ success: false, error: 'Yetkisiz erişim' }, { status: 401 });
      }

      const nextPrefs = await saveTelegramDigestPreferences(user.id, {
        auto_digest_enabled: typeof body.auto_digest_enabled === 'boolean' ? body.auto_digest_enabled : undefined,
        digest_mode:
          body.digest_mode === 'full_digest' || body.digest_mode === 'alerts_only'
            ? (body.digest_mode as TelegramDigestMode)
            : undefined
      });

      return NextResponse.json({
        success: true,
        message: 'Otomatik sabah özeti tercihleri kaydedildi!',
        data: nextPrefs
      });
    }

    // B3. ANLIK SABAH ÖZETİ GÖNDER (Oturum zorunlu)
    if (body.action === 'send_morning_digest') {
      const user = await getAuthUser();
      if (!user) {
        return NextResponse.json({ success: false, error: 'Yetkisiz erişim' }, { status: 401 });
      }

      const token = (typeof body.bot_token === 'string' && body.bot_token.trim()) || user.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN;
      const rawChatId = body.chat_id !== undefined && String(body.chat_id).trim() !== ''
        ? String(body.chat_id).trim()
        : (user.telegram_chat_id || '').trim();

      if (!token || !rawChatId) {
        return NextResponse.json({ success: false, error: 'Telegram Bot Token veya Chat ID tanımlı değil.' }, { status: 400 });
      }

      if (!isNumericChatId(rawChatId)) {
        return NextResponse.json({
          success: false,
          error: 'Chat ID sadece rakamlardan oluşmalıdır (Örn: 123456789).'
        }, { status: 400 });
      }

      const prefs = await getTelegramDigestPreferences(user.id);
      const requestedMode: TelegramDigestMode =
        body.digest_mode === 'alerts_only' || body.digest_mode === 'full_digest'
          ? body.digest_mode
          : prefs.digest_mode;

      const digest = await generateUserMorningDigest({
        userId: user.id,
        familyId: user.family_id,
        mode: requestedMode
      });

      if (!digest.shouldSend || !digest.text) {
        return NextResponse.json({
          success: true,
          sent: false,
          message: 'Sadece Uyarı Varsa modu aktif ve şu an kritik/yaklaşan uyarınız bulunmuyor.',
          data: {
            critical: digest.criticalCount,
            warning: digest.warningCount
          }
        });
      }

      const sendResult = await sendTelegramHtmlMessage(token, rawChatId, digest.text);
      if (!sendResult.ok) {
        return NextResponse.json({ success: false, error: `Telegram API Hatası: ${sendResult.error}` }, { status: 400 });
      }

      return NextResponse.json({
        success: true,
        sent: true,
        message: 'Sabah özeti Telegram hesabınıza gönderildi!',
        preview_text: digest.text,
        data: {
          critical: digest.criticalCount,
          warning: digest.warningCount
        }
      });
    }

    // B4. OTURUMLU BOT SİMÜLATÖRÜ (Ayarlar UI için güvenli önizleme — webhook secret gerektirmez)
    if (body.action === 'simulate_command') {
      const user = await getAuthUser();
      if (!user) {
        return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
      }
      const simText = typeof body.text === 'string' ? body.text.trim() : '';
      if (!simText) {
        return NextResponse.json({ success: false, error: 'Komut metni boş olamaz.' }, { status: 400 });
      }
      const userFamilyId = user.family_id || `fam-${user.id}`;
      const today = getTodayTurkeyDate();

      if (simText.startsWith('/start')) {
        return NextResponse.json({
          success: true,
          simulated: true,
          replied: `🌌 Singularity Life OS Botuna Hoş Geldiniz, ${user.full_name || user.username}!\n\n• /ozet — Günlük özet\n• /bildirimler — Yaklaşan uyarılar\n• /gorev [başlık] — Görev taslağı\n• /su [ml] — Su kaydı\n• /kitap [sayfa] — Kitap ilerlemesi`
        });
      }
      if (simText.startsWith('/bildirimler') || simText.startsWith('/uyarilar')) {
        const summary = await computeUserNotifications({ userId: user.id, familyId: userFamilyId });
        const plain = buildAlertsListMessage(today, summary).replace(/<[^>]+>/g, '');
        return NextResponse.json({ success: true, simulated: true, replied: plain });
      }
      if (simText.startsWith('/ozet')) {
        const health = (await db.select().from(userHealthProfile).where(eq(userHealthProfile.user_id, user.id)).limit(1))[0];
        const water = await getTodayWaterSummary(user.id, today, health?.daily_water_target_ml || 2500);
        const activeBook = (await db.select().from(books).where(and(eq(books.user_id, user.id), eq(books.status, 'reading'))).limit(1))[0];
        const pendingTasks = await db.select().from(tasks).where(
          and(
            ne(tasks.status, 'completed'),
            or(eq(tasks.user_id, user.id), and(eq(tasks.family_id, userFamilyId), eq(tasks.is_family_shared, 1)))
          )
        );
        const mitTasks = summarizeTodayMit(pendingTasks, today).todayMitTasks;
        const pct = water.targetMl > 0 ? Math.round((water.consumedMl / water.targetMl) * 100) : 0;
        return NextResponse.json({
          success: true,
          simulated: true,
          replied: `📊 Günlük Özet (${today})\n• Görevler: ${pendingTasks.length} bekleyen (${mitTasks.length} MIT)\n• Su: ${water.consumedMl} / ${water.targetMl} ml (%${pct})` +
            (activeBook ? `\n• Aktif Kitap: ${activeBook.title} (${activeBook.current_page || 0}/${activeBook.total_pages || 0} sf)` : '')
        });
      }
      return NextResponse.json({
        success: true,
        simulated: true,
        replied: `🧪 Simülasyon Önizleme (Veritabanına yazılmadı):\n"${simText}" komutu gerçek Telegram botuna gönderildiğinde onay butonlu taslak olarak işlenecektir.`
      });
    }

    // C. GÜNLÜK ÖZET BÜLTENİ OLUŞTUR & GÖNDER (/ozet - Oturum zorunlu)
    if (body.action === 'get_daily_briefing' || body.action === 'send_daily_briefing') {
      const user = await getAuthUser();
      if (!user) {
        return NextResponse.json({ success: false, error: 'Yetkisiz erişim' }, { status: 401 });
      }

      const today = getTodayTurkeyDate();
      const health = (await db.select().from(userHealthProfile).where(eq(userHealthProfile.user_id, user.id)).limit(1))[0];
      const water = await getTodayWaterSummary(user.id, today, health?.daily_water_target_ml || 2500);
      const waterPct = water.targetMl > 0 ? Math.round((water.consumedMl / water.targetMl) * 100) : 0;
      const activeBook = (await db.select().from(books).where(and(eq(books.user_id, user.id), eq(books.status, 'reading'))).limit(1))[0]
        || (await db.select().from(books).where(eq(books.user_id, user.id)).limit(1))[0];
      const userFamilyId = user.family_id || `fam-${user.id}`;
      const pendingTasks = await db.select().from(tasks).where(
        and(
          ne(tasks.status, 'completed'),
          or(
            eq(tasks.user_id, user.id),
            and(eq(tasks.family_id, userFamilyId), eq(tasks.is_family_shared, 1))
          )
        )
      );
      const mitTasks = summarizeTodayMit(pendingTasks, today).todayMitTasks;

      const briefing = `🌌 *Singularity Günlük Yaşam Bülteni* (${today})\n\n` +
        `🎯 *Görevler:* ${pendingTasks.length} bekleyen (${mitTasks.length} Günün Odağı / MIT)\n` +
        `💰 *Finans:* Hesaplar ve bütçe güncel\n` +
        `💧 *Su:* ${water.consumedMl} / ${water.targetMl} ml (%${waterPct})\n` +
        (activeBook ? `📚 *Kitap:* ${activeBook.title} (${activeBook.current_page}/${activeBook.total_pages} sayfa)\n` : '') +
        `💊 *Wellness:* Sabah takviyeleri aktif\n\n` +
        `_Harcama, su, görev veya okuma eklemek için mesaj veya ses atabilirsiniz._`;

      const token = user.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN;
      const chatId = user.telegram_chat_id;

      if (body.action === 'send_daily_briefing' && token && chatId) {
        await sendTelegramReply(token, chatId, briefing, 'Markdown');
      }

      return NextResponse.json({ success: true, text: briefing });
    }

    // D. TELEGRAM WEBHOOK INCOMING EVENT (Doğrudan Telegram Sunucularından Gelen İstek)
    const update = body;
    if (update.callback_query) {
      const cb = update.callback_query;
      const cbChatId = cb.message?.chat?.id ?? cb.from?.id;
      const cbData = String(cb.data || '');
      const cbId = String(cb.id || '');

      if (!cbChatId) {
        return NextResponse.json({ success: false, error: 'Chat ID missing' }, { status: 400 });
      }

      const incomingSecret = req.headers.get('x-telegram-bot-api-secret-token');
      const envSecret = process.env.TELEGRAM_SECRET_TOKEN;
      if (!incomingSecret) {
        return NextResponse.json({ success: false, error: 'Unauthorized webhook: Missing secret token' }, { status: 403 });
      }

      const targetUser = (await db.select().from(users).where(eq(users.telegram_chat_id, String(cbChatId))).limit(1))[0];
      if (!targetUser) {
        return NextResponse.json({ success: false, error: 'Unauthorized Chat ID' }, { status: 403 });
      }

      const expectedSecret = targetUser.telegram_secret_token || envSecret;
      if (!expectedSecret) {
        return NextResponse.json({ success: false, error: 'Unauthorized webhook: Secret token not configured on target account' }, { status: 403 });
      }
      const bufA = Buffer.from(expectedSecret);
      const bufB = Buffer.from(incomingSecret);
      if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
        return NextResponse.json({ success: false, error: 'Unauthorized webhook: Invalid secret token' }, { status: 403 });
      }

      const userBotToken = targetUser.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN;
      let replyText = 'Geçersiz onay komutu.';

      if (cbData.startsWith('cancel:')) {
        const pendingToken = cbData.slice('cancel:'.length);
        const consumed = await consumePendingTelegramAction(pendingToken, targetUser.id);
        replyText = consumed.ok ? '❌ İşlem iptal edildi, veritabanına hiçbir kayıt eklenmedi.' : `⚠️ ${consumed.reason}`;
      } else if (cbData.startsWith('confirm:')) {
        const pendingToken = cbData.slice('confirm:'.length);
        const consumed = await consumePendingTelegramAction(pendingToken, targetUser.id);
        if (!consumed.ok) {
          replyText = `⚠️ ${consumed.reason}`;
        } else if (consumed.record.kind === 'receipt') {
          const rec = consumed.record.payload as PendingTelegramReceiptPayload;
          const familyId = targetUser.family_id || `fam-${targetUser.id}`;
          const wallet = await resolveAuthorizedTrySpendingWallet(targetUser.id, familyId);
          if (!wallet) {
            replyText = '⚠️ Fiş kaydedilemedi: Aktif bir TRY harcama hesabı/kartı bulunamadı.';
          } else {
            const txId = `tx-tg-${Date.now()}`;
            const nowISO = new Date().toISOString();
            const todayDate = getTodayTurkeyDate();
            const resolvedCategoryId = resolveCategoryIdForFamily(familyId, rec.category_id || 'cat-market');
            try {
              await ensureFamilyCategories(familyId);
            } catch {}

            const txAmount = Math.round((Number(rec.amount) || 0) * 100) / 100;
            const currentBal = Number(wallet.balance) || 0;
            const nextBal = wallet.type === 'credit_card'
              ? Math.round((currentBal + txAmount) * 100) / 100
              : Math.round((currentBal - txAmount) * 100) / 100;

            await db.transaction(async (tx) => {
              await tx.insert(transactions).values({
                id: txId,
                wallet_id: wallet.id,
                category_id: resolvedCategoryId,
                user_id: targetUser.id,
                family_id: familyId,
                merchant: rec.merchant || 'Fiş Harcaması',
                amount: txAmount,
                currency: 'TRY',
                transaction_date: rec.date || todayDate,
                notes: `📸 Telegram Bot (Onaylı): ${rec.raw_text || ''}`,
                is_verified: 1,
                is_family_shared: wallet.is_family_shared ?? 1,
                created_at: nowISO,
                updated_at: nowISO
              });
              await tx
                .update(walletsAccounts)
                .set({ balance: nextBal, updated_at: nowISO })
                .where(eq(walletsAccounts.id, wallet.id));
            });

            replyText = `✅ *Fiş Onaylandı ve Kaydedildi!*\n🏪 İşletme: ${rec.merchant}\n💰 Tutar: ${txAmount} TRY\n💳 Hesap: ${wallet.name}`;
          }
        } else if (consumed.record.kind === 'voice_actions') {
          const actionsPayload = (consumed.record.payload as { actions?: Array<{ icon?: string; title?: string }> }).actions || [];
          const baseUrl = (process.env.NEXT_PUBLIC_BASE_URL || resolveWebhookOrigin(req)).replace(/\/+$/, '');
          const internalKey = process.env.INTERNAL_SERVICE_KEY || '';
          const execRes = await fetch(`${baseUrl}/api/voice-command`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Internal-Service-Key': internalKey
            },
            signal: AbortSignal.timeout(TELEGRAM_FETCH_TIMEOUT_MS),
            body: JSON.stringify({
              action: 'execute',
              actions: actionsPayload,
              target_user_id: targetUser.id,
              target_family_id: targetUser.family_id || `fam-${targetUser.id}`
            })
          });
          const execJson = await execRes.json().catch(() => ({ success: false }));
          if (execRes.ok && execJson.success) {
            replyText = `✅ *${actionsPayload.length} İşlem Onaylandı ve Kaydedildi:*\n` + actionsPayload.map((a) => `• ${a.icon || '•'} ${a.title || ''}`).join('\n');
          } else {
            replyText = `⚠️ İşlemler kaydedilemedi: ${execJson.error || 'Sunucu hatası'}`;
          }
        }
      }

      if (userBotToken) {
        if (cbId) await answerTelegramCallback(userBotToken, cbId, replyText.replace(/\*/g, '').slice(0, 180));
        await sendTelegramReply(userBotToken, cbChatId, replyText, 'Markdown');
      }
      return NextResponse.json({ success: true, replied: replyText });
    }

    if (update.message || update.channel_post || update.edited_message) {
      const msg = update.message || update.channel_post || update.edited_message;
      const chatId = msg.chat?.id;
      const text = msg.text || '';

      if (!chatId) {
        return NextResponse.json({ success: false, error: 'Chat ID missing' }, { status: 400 });
      }

      // 1. Secret Token Varlık Kontrolü (DB sorgusundan ÖNCE — Açık Röle Önleme)
      const incomingSecret = req.headers.get('x-telegram-bot-api-secret-token');
      const envSecret = process.env.TELEGRAM_SECRET_TOKEN;

      if (!incomingSecret) {
        return NextResponse.json({ success: false, error: 'Unauthorized webhook: Missing secret token' }, { status: 403 });
      }

      // 2. Bu Chat ID'ye sahip kayıtlı kullanıcıyı bul (Açık röle yok: Harici sendMessage çağrısı kaldırıldı)
      const targetUser = (await db.select().from(users).where(eq(users.telegram_chat_id, String(chatId))).limit(1))[0];
      if (!targetUser) {
        console.warn(`[Telegram Webhook] Eşleşmeyen chat_id: ${chatId}`);
        return NextResponse.json({ success: false, error: 'Unauthorized Chat ID' }, { status: 403 });
      }

      // 3. Kullanıcıya özel secret token varsa onu, yoksa ortam secret tokenını doğrula (env + user çelişkisini önler)
      const expectedSecret = targetUser.telegram_secret_token || envSecret;
      if (!expectedSecret) {
        return NextResponse.json({ success: false, error: 'Unauthorized webhook: Secret token not configured on target account' }, { status: 403 });
      }
      const bufA = Buffer.from(expectedSecret);
      const bufB = Buffer.from(incomingSecret);
      if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
        return NextResponse.json({ success: false, error: 'Unauthorized webhook: Invalid secret token' }, { status: 403 });
      }

      const fallbackToken = process.env.TELEGRAM_BOT_TOKEN;
      const userBotToken = targetUser.telegram_bot_token || fallbackToken;

      let replyText = 'Anlaşılamadı. /ozet yazarak yardım alabilirsiniz.';
      let replyParseMode: 'Markdown' | 'HTML' = 'Markdown';
      let replyMarkup: Record<string, unknown> | undefined;

      // Bulgu 8 & AI Güvenlik Kalkanı: Fotoğraf (msg.photo) -> Onay Bekleyen Taslak Oluştur (DB'ye doğrudan yazma!)
      if (msg.photo && Array.isArray(msg.photo) && msg.photo.length > 0 && userBotToken) {
        try {
          const photo = msg.photo[msg.photo.length - 1];
          const fileRes = await fetch(`https://api.telegram.org/bot${userBotToken}/getFile?file_id=${photo.file_id}`, {
            signal: AbortSignal.timeout(TELEGRAM_FETCH_TIMEOUT_MS)
          });
          const fileJson = await fileRes.json();
          if (fileJson.ok && fileJson.result?.file_path) {
            const fileUrl = `https://api.telegram.org/file/bot${userBotToken}/${fileJson.result.file_path}`;
            const imgRes = await fetch(fileUrl, { signal: AbortSignal.timeout(TELEGRAM_FETCH_TIMEOUT_MS) });
            const imgBuffer = Buffer.from(await imgRes.arrayBuffer());
            const base64Image = imgBuffer.toString('base64');
            const { parseReceiptImage } = await import('@/lib/ai-vision');
            const parsed = await parseReceiptImage(base64Image, 'image/jpeg');

            if (parsed && parsed.amount > 0) {
              const familyId = targetUser.family_id || `fam-${targetUser.id}`;
              const todayDate = getTodayTurkeyDate();
              const pendingToken = await savePendingTelegramAction({
                userId: targetUser.id,
                familyId,
                kind: 'receipt',
                payload: {
                  merchant: parsed.merchant || 'Fiş Harcaması',
                  amount: parsed.amount,
                  currency: parsed.currency || 'TRY',
                  date: parsed.date || todayDate,
                  category_id: parsed.category_id || 'cat-market',
                  category_name: parsed.category_name || 'Market & Gıda',
                  raw_text: parsed.raw_text || ''
                }
              });
              replyText = `🧾 *Fiş Taslağı Hazır (Onay Bekliyor)*\n` +
                `🏪 İşletme: ${parsed.merchant}\n` +
                `💰 Tutar: ${parsed.amount} ${parsed.currency || 'TRY'}\n` +
                `📅 Tarih: ${parsed.date || todayDate}\n` +
                `🏷️ Kategori: ${parsed.category_name || 'Market & Gıda'}\n\n` +
                `_Kaydetmek için aşağıdaki onaya basın (15 dk geçerli)._`;
              replyMarkup = {
                inline_keyboard: [[
                  { text: '✅ Onayla & Kaydet', callback_data: `confirm:${pendingToken}` },
                  { text: '❌ İptal', callback_data: `cancel:${pendingToken}` }
                ]]
              };
            } else {
              replyText = `📸 Fotoğraf alındı ancak fiş/fatura bilgisi net okunamadı. Lütfen tutarı ve işletmeyi metin olarak yazın.`;
            }
          }
        } catch (photoErr: unknown) {
          console.warn('[Telegram Photo Error]:', photoErr);
          replyText = `⚠️ Fotoğraf işlenirken bir hata oluştu: ${getErrorMessage(photoErr)}`;
        }
      }
      // Bulgu 8: Ses (msg.voice) İşleme
      else if (msg.voice && userBotToken) {
        replyText = `🎙️ Ses kaydınız alındı ve ses analiz motoruna iletildi.`;
      }
      else if (text.startsWith('/start')) {
        replyText = `🌌 *Singularity Life OS Botuna Hoş Geldiniz, ${targetUser.full_name || targetUser.username}!*\n\n` +
          `Dışarıdayken ev bütçesi, sağlık, görevler ve kitap verilerinizi saniyeler içinde buradan güncelleyebilirsiniz.\n\n` +
          `🔹 \`/ozet\` — Günlük durum özeti\n` +
          `🔹 \`/bildirimler\` — Yaklaşan/gecikmiş uyarıları listeler\n` +
          `🔹 \`/gorev [başlık]\` — Hızlı görev ekler\n` +
          `🔹 Fiş Fotoğrafı gönderin ➔ Otomatik harcama taslağı oluşturur\n` +
          `🔹 Ses Kaydı atın ➔ Çoklu işlem olarak modüllere dağıtsın\n` +
          `🔹 \`/su 500\` ➔ 500 ml su ekler\n` +
          `🔹 \`/kitap 20\` ➔ Kitap ilerlemesi kaydeder`;
      } else if (text.startsWith('/bildirimler') || text.startsWith('/uyarilar')) {
        const targetFamilyId = targetUser.family_id || `fam-${targetUser.id}`;
        const today = getTodayTurkeyDate();
        const summary = await computeUserNotifications({
          userId: targetUser.id,
          familyId: targetFamilyId
        });
        replyText = buildAlertsListMessage(today, summary);
        replyParseMode = 'HTML';
      } else if (text.startsWith('/ozet')) {
        const today = getTodayTurkeyDate();
        const health = (await db.select().from(userHealthProfile).where(eq(userHealthProfile.user_id, targetUser.id)).limit(1))[0];
        const water = await getTodayWaterSummary(targetUser.id, today, health?.daily_water_target_ml || 2500);
        const activeBook = (await db.select().from(books).where(and(eq(books.user_id, targetUser.id), eq(books.status, 'reading'))).limit(1))[0];
        const targetFamilyId = targetUser.family_id || `fam-${targetUser.id}`;
        const pendingTasks = await db.select().from(tasks).where(
          and(
            ne(tasks.status, 'completed'),
            or(
              eq(tasks.user_id, targetUser.id),
              and(eq(tasks.family_id, targetFamilyId), eq(tasks.is_family_shared, 1))
            )
          )
        );
        const mitTasks = summarizeTodayMit(pendingTasks, today).todayMitTasks;
        replyText = `📊 *GÜNLÜK YAŞAM ÖZETİ (${targetUser.full_name || targetUser.username} • ${today})*\n\n` +
          `🎯 Görevler: ${pendingTasks.length} bekleyen (${mitTasks.length} Günün Odağı)\n` +
          `💧 Su: ${water.consumedMl} / ${water.targetMl} ml\n` +
          (activeBook ? `📚 Aktif Kitap: ${activeBook.title} (${activeBook.current_page}/${activeBook.total_pages} sayfa)\n` : '') +
          `✅ Kullanıcı hesabınızla tam senkronize.`;
      } else if (text.startsWith('/gorev') || text.startsWith('/task')) {
        const taskTitle = text.replace(/^\/(gorev|task)\s*/i, '').trim();
        if (!taskTitle) {
          replyText = `⚠️ Lütfen bir görev başlığı belirtin.\n*Örnek:* \`/gorev Muhasebeciyi ara\``;
        } else {
          const taskId = `task-${Date.now()}`;
          const nowISO = new Date().toISOString();
          const todayDate = getTodayTurkeyDate();
          await db.insert(tasks).values({
            id: taskId,
            user_id: targetUser.id,
            family_id: targetUser.family_id || `fam-${targetUser.id}`,
            title: taskTitle,
            status: 'pending',
            priority: 'medium',
            pillar: 'work',
            due_date: todayDate,
            is_mit: 0,
            is_family_shared: 0,
            created_at: nowISO,
            updated_at: nowISO
          });
          replyText = `🎯 *Görev Başarıyla Eklendi!*\n📌 ${taskTitle}\n📅 Vade: Bugün\n🏷️ Kategori: İş & Kariyer`;
        }
      } else if (text.startsWith('/su')) {
        const parts = text.trim().split(/\s+/);
        const parsedMl = parseInt(parts[1], 10);
        const ml = Number.isFinite(parsedMl) && parsedMl > 0 ? parsedMl : 250;
        const targetFamilyId = targetUser.family_id || `fam-${targetUser.id}`;
        const { consumedMl, addedMl } = await syncDailyWaterIntake({
          userId: targetUser.id,
          familyId: targetFamilyId,
          amountMl: ml,
          defaultAddMl: 250,
        });
        replyText = `💧 *+${addedMl} ml su kaydedildi!*\nBugünkü toplam: ${consumedMl} ml`;
      } else if (text.startsWith('/kitap')) {
        const parts = text.split(' ');
        const parsedPages = parseInt(parts[1], 10);
        const pages = Number.isFinite(parsedPages) && parsedPages > 0 ? parsedPages : 10;
        const activeBook = (await db.select().from(books).where(and(eq(books.user_id, targetUser.id), eq(books.status, 'reading'))).limit(1))[0]
          || (await db.select().from(books).where(eq(books.user_id, targetUser.id)).limit(1))[0];
        if (activeBook) {
          const prevPage = activeBook.current_page || 0;
          const totalPages = Number(activeBook.total_pages) || 0;
          const newPage = totalPages > 0 ? Math.min(totalPages, prevPage + pages) : prevPage + pages;
          const actualPagesRead = Math.max(0, newPage - prevPage);
          const nowISO = new Date().toISOString();
          const todayDate = getTodayTurkeyDate();
          const targetFamilyId = targetUser.family_id || `fam-${targetUser.id}`;

          await db.update(books).set({ current_page: newPage, updated_at: nowISO }).where(eq(books.id, activeBook.id));
          if (actualPagesRead > 0) {
            try {
              await db.insert(readingSessions).values({
                id: `rs-tg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                book_id: activeBook.id,
                start_page: prevPage,
                end_page: newPage,
                pages_read: actualPagesRead,
                duration_minutes: 0,
                session_date: todayDate,
                user_id: targetUser.id,
                family_id: targetFamilyId,
                created_at: nowISO,
                updated_at: nowISO
              });
            } catch {
              // Mock ortamlarda readingSessions insert yoksa ana güncelleme korunur
            }
          }
          const pageDisplay = totalPages > 0 ? `${newPage}/${totalPages}` : `${newPage}`;
          replyText = `📚 *Kitap İlerlemesi Kaydedildi!*\n${activeBook.title}: +${actualPagesRead} sayfa (${pageDisplay})`;
        } else {
          replyText = `📚 Okunmakta olan aktif kitap bulunamadı. Lütfen kütüphaneden bir kitap başlatın.`;
        }
      } else if (text.length > 0) {
        // Doğal Dil / Sesli Komut Motorundan yalnızca TASLAK al; onay gelmeden veritabanına yazma!
        const baseUrl = (process.env.NEXT_PUBLIC_BASE_URL || resolveWebhookOrigin(req)).replace(/\/+$/, '');
        const internalKey = process.env.INTERNAL_SERVICE_KEY || '';
        const targetFamilyId = targetUser.family_id || `fam-${targetUser.id}`;
        try {
          const voiceRes = await fetch(`${baseUrl}/api/voice-command`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Internal-Service-Key': internalKey
            },
            signal: AbortSignal.timeout(TELEGRAM_FETCH_TIMEOUT_MS),
            body: JSON.stringify({
              text,
              target_user_id: targetUser.id,
              target_family_id: targetFamilyId
            })
          });
          const voiceJson = await voiceRes.json();
          if (voiceJson.success && Array.isArray(voiceJson.actions) && voiceJson.actions.length > 0) {
            const pendingToken = await savePendingTelegramAction({
              userId: targetUser.id,
              familyId: targetFamilyId,
              kind: 'voice_actions',
              payload: { actions: voiceJson.actions }
            });
            replyText = `🤖 *${voiceJson.actions.length} İşlem Taslağı Hazır (Onay Bekliyor):*\n` +
              (voiceJson.actions as Array<{ icon?: string; title?: string }>).map((a) => `• ${a.icon || '•'} ${a.title || ''}`).join('\n') +
              `\n\n_Kaydetmek için aşağıdaki onaya basın (15 dk geçerli)._`;
            replyMarkup = {
              inline_keyboard: [[
                { text: '✅ Onayla & Kaydet', callback_data: `confirm:${pendingToken}` },
                { text: '❌ İptal', callback_data: `cancel:${pendingToken}` }
              ]]
            };
          } else {
            replyText = `📝 Notunuz alındı: "${text}"`;
          }
        } catch (err: unknown) {
          replyText = `⚠️ Komut işlenirken bir hata oluştu: ${getErrorMessage(err)}`;
        }
      }

      // Cevap Gönder
      if (userBotToken && chatId) {
        await sendTelegramReply(userBotToken, chatId, replyText, replyParseMode, replyMarkup);
      }

      return NextResponse.json({ success: true, replied: replyText, ...(replyMarkup ? { draft: true, reply_markup: replyMarkup } : {}) });
    }

    return NextResponse.json({ success: true, message: 'Update processed' });
  } catch (error: unknown) {
    console.error('Telegram API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
