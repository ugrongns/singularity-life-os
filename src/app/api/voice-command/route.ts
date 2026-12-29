import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import crypto from 'crypto';
import { db, initDatabase } from '@/db';
import { transactions, walletsAccounts, books, readingSessions, shoppingListItems, supplementRoutines, supplementIntakeLogs, familyMembers, tasks } from '@/db/schema';
import { eq, or, and, isNull, inArray } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import { parseTurkishNumber } from '@/lib/ebelge-parser';
import { getTodayTurkeyDate, shiftTurkeyDate } from '@/lib/date-utils';
import { validateMitConstraint } from '@/lib/tasks-engine';
import { ensureFamilyCategories, normalizeCategoryTemplateBaseId, resolveCategoryIdForFamily } from '@/lib/budget-categories';
import { syncDailyWaterIntake } from '@/lib/health-water';
import { eventBus, EVENTS } from '@/lib/events';

const SPENDABLE_WALLET_TYPES = new Set(['checking', 'cash', 'credit_card', 'kmh']);
const isTryCurrency = (currency?: string | null): boolean => {
  if (!currency) return true;
  const upper = currency.trim().toUpperCase();
  return upper === 'TRY' || upper === 'TL';
};
const roundCurrency = (val: number): number => Math.round(val * 100) / 100;

interface ParsedAction {
  type: 'expense' | 'water' | 'reading' | 'shopping' | 'supplement' | 'mood' | 'fasting' | 'task';
  title: string;
  icon: string;
  details: Record<string, unknown>;
}

// Bulgu 6: Tip koruyucu (Type Guard)
function isValidParsedAction(act: unknown): act is ParsedAction {
  if (!act || typeof act !== 'object') return false;
  const record = act as Record<string, unknown>;
  const validTypes = ['expense', 'water', 'reading', 'shopping', 'supplement', 'mood', 'fasting', 'task'];
  return (
    typeof record.type === 'string' &&
    validTypes.includes(record.type) &&
    typeof record.title === 'string' &&
    typeof record.icon === 'string' &&
    Boolean(record.details && typeof record.details === 'object')
  );
}

export async function POST(req: Request) {
  try {
    await initDatabase();
    const internalKey = process.env.INTERNAL_SERVICE_KEY?.trim();
    const incomingInternalKey = req.headers.get('x-internal-service-key')?.trim();
    const isInternalService = Boolean(
      internalKey &&
      incomingInternalKey &&
      Buffer.byteLength(internalKey, 'utf8') === Buffer.byteLength(incomingInternalKey, 'utf8') &&
      crypto.timingSafeEqual(Buffer.from(internalKey, 'utf8'), Buffer.from(incomingInternalKey, 'utf8'))
    );

    let user = null;
    if (!isInternalService) {
      user = await getAuthUser();
      if (!user) {
        return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
      }
    } else {
      user = await getAuthUser();
    }

    const contentType = req.headers.get('content-type') || '';
    let text = '';
    let isExecution = false;
    let actionsToExecute: ParsedAction[] = [];

    let targetUserIdFromInternal = '';
    let targetFamilyIdFromInternal = '';

    if (contentType.includes('application/json')) {
      const body = await req.json();
      if (body.action === 'execute') {
        isExecution = true;
        if (Array.isArray(body.actions)) {
          actionsToExecute = body.actions.filter(isValidParsedAction);
        }
      } else {
        text = body.text || '';
      }
      if (isInternalService) {
        targetUserIdFromInternal = body.target_user_id || '';
        targetFamilyIdFromInternal = body.target_family_id || '';
      }
    } else if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      text = formData.get('text') as string || '';
    }

    // 1. İŞLEMLERİ ONAYLA VE VERİTABANINA YAZ (EXECUTE BATCH)
    if (isExecution) {
      const now = new Date();
      const nowISO = now.toISOString();
      const today = getTodayTurkeyDate(now);
      const results: string[] = [];
      const errors: string[] = [];
      let executedCount = 0;

      // Fail-closed: target_user_id veya oturum kullanıcısı olmadan rastgele başka bir master hesaba asla düşme
      const currentUserId = targetUserIdFromInternal || user?.id;
      if (!currentUserId) {
        return NextResponse.json({ success: false, error: 'Aktif kullanıcı bulunamadı.' }, { status: 401 });
      }
      const currentFamilyId = targetFamilyIdFromInternal || user?.family_id || `fam-${currentUserId}`;

      for (const act of actionsToExecute) {
        if (act.type === 'expense') {
          const id = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const rawAmount = Number(act.details.amount);
          if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
            const errMsg = `${act.details.merchant || 'Harcama'} kaydedilemedi: 0'dan büyük geçerli bir tutar gereklidir.`;
            errors.push(errMsg);
            results.push(`⚠️ ${errMsg}`);
            continue;
          }
          const amount = roundCurrency(rawAmount);

          let walletId: string | null = typeof act.details.wallet_id === 'string' && act.details.wallet_id.trim()
            ? act.details.wallet_id.trim()
            : null;

          if (!walletId) {
            const userWallets = await db.select().from(walletsAccounts).where(
              and(
                eq(walletsAccounts.is_active, 1),
                or(
                  eq(walletsAccounts.user_id, currentUserId),
                  and(
                    eq(walletsAccounts.family_id, currentFamilyId),
                    or(eq(walletsAccounts.is_family_shared, 1), isNull(walletsAccounts.user_id))
                  )
                )
              )
            );
            const spendableTryWallets = userWallets.filter(
              (w) => SPENDABLE_WALLET_TYPES.has(w.type) && isTryCurrency(w.currency)
            );
            const hint = String(act.details.wallet_hint || '').toLowerCase();
            const matchedWallet = hint && spendableTryWallets.length > 0
              ? (spendableTryWallets.find((w) => w.name.toLowerCase().includes(hint) || (hint === 'nakit' && w.type === 'cash')) || spendableTryWallets[0])
              : (spendableTryWallets[0] || null);

            if (!matchedWallet) {
              const errMsg = `${act.details.merchant || 'Harcama'} kaydedilemedi: Önce aktif bir TL (TRY) harcama cüzdanı/hesabı oluşturun.`;
              errors.push(errMsg);
              results.push(`⚠️ ${errMsg}`);
              continue;
            }
            walletId = matchedWallet.id;
          }

          const rawCatId = typeof act.details.category_id === 'string' && act.details.category_id ? act.details.category_id : 'cat-market';
          const resolvedCatId = currentFamilyId
            ? resolveCategoryIdForFamily(currentFamilyId, rawCatId)
            : rawCatId;
          if (currentFamilyId && normalizeCategoryTemplateBaseId(rawCatId)) {
            try {
              await ensureFamilyCategories(currentFamilyId);
            } catch {}
          }

          try {
            await db.transaction(async (tx) => {
              // 1. Cüzdanı FOR UPDATE ile kilitleyerek çek (BOLA + aktiflik + tür/kur + lost-update koruması)
              const lockedWallet = (await tx.select().from(walletsAccounts).where(eq(walletsAccounts.id, walletId!)).for('update'))[0];
              if (!lockedWallet) {
                throw new Error('Seçilen hesap bulunamadı.');
              }
              if (lockedWallet.is_active === 0) {
                throw new Error('Arşivlenmiş veya pasif bir hesapta işlem yapılamaz.');
              }
              if (!SPENDABLE_WALLET_TYPES.has(lockedWallet.type)) {
                throw new Error('Kredi veya vadeli mevduat hesabından doğrudan harcama yapılamaz.');
              }
              if (!isTryCurrency(lockedWallet.currency)) {
                throw new Error(`Sesli TL harcaması yalnızca TRY hesaplarından düşülebilir (${lockedWallet.currency} hesabı desteklenmiyor).`);
              }

              const isSameFamily = lockedWallet.family_id ? Boolean(currentFamilyId && lockedWallet.family_id === currentFamilyId) : false;
              const isOwner = lockedWallet.user_id === currentUserId || (isSameFamily && (lockedWallet.is_family_shared === 1 || !lockedWallet.user_id));
              if (!isOwner) {
                throw new Error('Yetkisiz erişim: Bu hesap sizin veya ailenizin paylaşımlı hesabına ait değil.');
              }

              // 2. Kredi Kartı, KMH veya Nakit Limit Kontrolü (api/transactions/route.ts ile aynı standart)
              let newBal: number;
              if (lockedWallet.type === 'credit_card') {
                const creditLimit = lockedWallet.credit_limit || 0;
                const currentDebt = lockedWallet.balance || 0;
                const availableLimit = Math.max(0, creditLimit - currentDebt);
                if (amount > availableLimit) {
                  throw new Error(`Kredi Kartı Limiti Aşıldı! ${lockedWallet.name} kartınızın kullanılabilir limiti sadece ${availableLimit.toLocaleString('tr-TR')} ₺'dir.`);
                }
                newBal = roundCurrency(currentDebt + amount);
              } else if (lockedWallet.type === 'kmh') {
                const overdraftLimit = lockedWallet.overdraft_limit || 0;
                const availableKMH = lockedWallet.balance + overdraftLimit;
                if (amount > availableKMH) {
                  throw new Error(`KMH (Ek Hesap) Limiti Aşıldı! ${lockedWallet.name} hesabınızın kullanılabilir toplam limiti ${availableKMH.toLocaleString('tr-TR')} ₺'dir.`);
                }
                newBal = roundCurrency(lockedWallet.balance - amount);
              } else {
                if (amount > lockedWallet.balance) {
                  throw new Error(`Yetersiz Bakiye! ${lockedWallet.name} hesabınızda sadece ${lockedWallet.balance.toLocaleString('tr-TR')} ₺ bakiye bulunmaktadır.`);
                }
                newBal = roundCurrency(lockedWallet.balance - amount);
              }

              // 3. Harcama kaydını oluştur ve cüzdan bakiyesini atomik güncelle
              await tx.insert(transactions).values({
                id,
                wallet_id: walletId!,
                category_id: resolvedCatId,
                user_id: currentUserId,
                family_id: currentFamilyId,
                merchant: typeof act.details.merchant === 'string' && act.details.merchant ? act.details.merchant : 'Sesli Harcama',
                amount,
                currency: 'TRY',
                transaction_date: today,
                notes: '🎙️ Sesli Çoklu Komut ile eklendi',
                is_installment: 0,
                installment_number: 1,
                total_installments: 1,
                is_verified: 1,
                is_family_shared: lockedWallet.is_family_shared === 0 ? 0 : 1,
                created_at: nowISO,
                updated_at: nowISO,
                sync_status: 'synced',
                device_id: 'voice-ai'
              });

              await tx.update(walletsAccounts)
                .set({ balance: newBal, updated_at: nowISO })
                .where(eq(walletsAccounts.id, walletId!));
            });

            try {
              await eventBus.emit(EVENTS.TRANSACTION_CREATED, {
                category_id: resolvedCatId,
                amount,
                user_id: currentUserId,
                family_id: currentFamilyId
              });
            } catch {}

            executedCount++;
            results.push(`💳 ${act.details.merchant || 'Sesli Harcama'} (${amount} ₺)`);
          } catch (expErr: unknown) {
            const errMsg = getErrorMessage(expErr, 'Harcama kaydedilemedi.');
            errors.push(errMsg);
            results.push(`⚠️ ${errMsg}`);
          }
        } else if (act.type === 'water') {
          const parsedAmount = Number(act.details.amount_ml);
          const amount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 250;
          const { consumedMl, addedMl } = await syncDailyWaterIntake({
            userId: currentUserId,
            familyId: currentFamilyId,
            amountMl: amount,
            defaultAddMl: 250,
            nowDate: now,
          });
          results.push(`💧 +${addedMl} ml Su (Toplam: ${consumedMl} ml)`);
        } else if (act.type === 'reading') {
          const pages = Math.max(1, Number(act.details.pages) || 10);
          if (currentUserId) {
            const visibleBookScope = currentFamilyId
              ? or(eq(books.user_id, currentUserId), and(eq(books.family_id, currentFamilyId), eq(books.is_family_shared, 1)))
              : eq(books.user_id, currentUserId);
            const activeBook =
              (await db.select().from(books).where(and(visibleBookScope, eq(books.status, 'reading'))).limit(1))[0]
              || (await db.select().from(books).where(visibleBookScope).limit(1))[0];

            if (activeBook) {
              const prevPage = activeBook.current_page || 0;
              const rawTarget = prevPage + pages;
              const newPage = activeBook.total_pages > 0
                ? Math.min(activeBook.total_pages, rawTarget)
                : rawTarget;
              const actualPagesRead = Math.max(0, newPage - prevPage);
              const isCompleted = activeBook.total_pages > 0 && newPage >= activeBook.total_pages;
              const todayTr = getTodayTurkeyDate(now);
              await db.update(books).set({
                current_page: newPage,
                status: isCompleted ? 'completed' : 'reading',
                start_date: activeBook.start_date || todayTr,
                finish_date: isCompleted ? (activeBook.finish_date || todayTr) : activeBook.finish_date,
                updated_at: nowISO
              }).where(eq(books.id, activeBook.id));

              if (actualPagesRead > 0) {
                try {
                  await db.insert(readingSessions).values({
                    id: `rs-voice-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    book_id: activeBook.id,
                    start_page: prevPage,
                    end_page: newPage,
                    pages_read: actualPagesRead,
                    duration_minutes: 0,
                    session_date: todayTr,
                    user_id: currentUserId,
                    family_id: currentFamilyId,
                    created_at: nowISO,
                    updated_at: nowISO
                  });
                } catch {}
                try {
                  await eventBus.emit(EVENTS.READING_SESSION_COMPLETED, {
                    userId: currentUserId,
                    date: todayTr
                  });
                } catch {}
              }
              results.push(`📚 ${activeBook.title} (+${actualPagesRead} sayfa ➔ ${newPage}. sayfa)`);
            }
          }
        } else if (act.type === 'shopping') {
          const id = `shop-voice-${Date.now()}`;
          await db.insert(shoppingListItems).values({
            id,
            name: typeof act.details.name === 'string' && act.details.name ? act.details.name : 'Alışveriş Ürünü',
            quantity: String(act.details.quantity || '1'),
            unit: typeof act.details.unit === 'string' && act.details.unit ? act.details.unit : 'adet',
            category: typeof act.details.category === 'string' && act.details.category ? act.details.category : 'Market',
            is_checked: 0,
            source: 'voice_command',
            user_id: currentUserId,
            family_id: currentFamilyId,
            created_at: nowISO,
            updated_at: nowISO
          });
          results.push(`🛒 ${act.details.name} (Market Listesine eklendi)`);
        } else if (act.type === 'supplement') {
          if (currentUserId) {
            const todayStr = today;
            const yesterdayStr = shiftTurkeyDate(todayStr, -1);

            let primarySelfMemberIds: string[] = [];
            try {
              const selfMembers = await db
                .select({ id: familyMembers.id })
                .from(familyMembers)
                .where(and(eq(familyMembers.user_id, currentUserId), eq(familyMembers.is_active, 1)));
              if (Array.isArray(selfMembers)) {
                primarySelfMemberIds = selfMembers
                  .map((m) => m?.id)
                  .filter((id): id is string => typeof id === 'string' && id.length > 0);
              }
            } catch {
              primarySelfMemberIds = [];
            }

            const ownMemberFilter =
              primarySelfMemberIds.length > 0
                ? or(isNull(supplementRoutines.member_id), inArray(supplementRoutines.member_id, primarySelfMemberIds))
                : isNull(supplementRoutines.member_id);

            const allActiveSupps = await db.select().from(supplementRoutines).where(
              and(
                eq(supplementRoutines.is_active, 1),
                eq(supplementRoutines.user_id, currentUserId),
                ownMemberFilter
              )
            );
            const activeSupps = allActiveSupps.filter((s) => !s.frequency_type || s.frequency_type === 'daily');
            const toTake = activeSupps.filter((s) => s.last_taken_date !== todayStr);

            let suppCount = 0;
            if (toTake.length > 0) {
              await db.transaction(async (tx) => {
                for (const supp of toTake) {
                  const newStreak = (supp.last_taken_date === yesterdayStr) ? (supp.streak_days || 0) + 1 : 1;
                  const newRemaining = supp.remaining_pills !== null && supp.remaining_pills !== undefined
                    ? Math.max(0, supp.remaining_pills - 1)
                    : null;

                  await tx.update(supplementRoutines).set({
                    is_taken_today: 1,
                    streak_days: newStreak,
                    remaining_pills: newRemaining,
                    last_taken_date: todayStr,
                    updated_at: nowISO
                  }).where(eq(supplementRoutines.id, supp.id));

                  const logId = `supp-log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
                  await tx.insert(supplementIntakeLogs).values({
                    id: logId,
                    supplement_id: supp.id,
                    user_id: currentUserId,
                    family_id: currentFamilyId,
                    member_id: supp.member_id || null,
                    supplement_name: supp.name,
                    dose: supp.dose,
                    timing: supp.timing,
                    date: todayStr,
                    taken_at: nowISO,
                    created_at: nowISO,
                    updated_at: nowISO
                  });
                  suppCount++;
                }
              });
            }
            results.push(`💊 ${suppCount > 0 ? `${suppCount} takviye alındı olarak işlendi` : 'Takviyeleriniz bugün zaten alınmıştı'}`);
          }
        } else if (act.type === 'task') {
          const taskId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const taskDueDate = typeof act.details.due_date === 'string' && act.details.due_date ? act.details.due_date : today;
          let finalIsMit = act.details.is_mit ? 1 : 0;
          let mitNotice = '';

          if (finalIsMit === 1) {
            const visibleTasks = await db.select({
              id: tasks.id,
              is_mit: tasks.is_mit,
              status: tasks.status,
              due_date: tasks.due_date
            }).from(tasks).where(
              or(
                eq(tasks.user_id, currentUserId),
                and(eq(tasks.family_id, currentFamilyId), eq(tasks.is_family_shared, 1))
              )
            );
            const mitCheck = validateMitConstraint(visibleTasks, taskDueDate);
            if (!mitCheck.allowed) {
              finalIsMit = 0;
              mitNotice = ' (3 MIT limiti dolu olduğu için normal görev olarak eklendi)';
            }
          }

          await db.insert(tasks).values({
            id: taskId,
            title: typeof act.details.title === 'string' && act.details.title ? act.details.title : act.title,
            description: typeof act.details.description === 'string' ? act.details.description : null,
            status: 'pending',
            priority: typeof act.details.priority === 'string' && act.details.priority ? act.details.priority : 'medium',
            pillar: typeof act.details.pillar === 'string' && act.details.pillar ? act.details.pillar : 'general',
            is_mit: finalIsMit,
            due_date: taskDueDate,
            recurrence: typeof act.details.recurrence === 'string' && act.details.recurrence ? act.details.recurrence : 'none',
            subtasks_json: '[]',
            is_family_shared: 0,
            completed_at: null,
            user_id: currentUserId,
            family_id: currentFamilyId,
            created_at: nowISO,
            updated_at: nowISO
          });
          results.push(`🎯 Görev: ${act.details.title || act.title}${mitNotice}`);
        }
      }

      const nonErrorCount = executedCount + results.filter((r) => !r.startsWith('⚠️ ') && !r.startsWith('💳 ')).length;
      if (nonErrorCount === 0 && errors.length > 0) {
        return NextResponse.json({
          success: false,
          error: errors.join(' | '),
          executed: results
        }, { status: 400 });
      }

      return NextResponse.json({
        success: true,
        message: `${results.length} işlem başarıyla kaydedildi ve ilgili modüllere işlendi!`,
        executed: results
      });
    }

    // 2. SESLİ METNİ AYRIŞTIR (PARSE VOICE TEXT)
    const actions = parseVoiceCommandText(text);

    return NextResponse.json({
      success: true,
      raw_text: text,
      actions_count: actions.length,
      actions
    });
  } catch (error: unknown) {
    console.error('Voice Command API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

// Akıllı Doğal Dil Ayrıştırıcısı (NLP & Rule Engine)
function parseVoiceCommandText(rawText: string): ParsedAction[] {
  const actions: ParsedAction[] = [];
  const text = rawText.toLocaleLowerCase('tr-TR');

  // 1. Harcama / Fatura Tespiti
  // Örn: "Migros'ta 450 TL harcadım", "Benzin aldım 1500 lira", "120 TL kahve içtim"
  const expenseRegex = /(?:([a-zçğıöşü\s]+)(?:'ta|'te|'da|'de|'den|'dan|\s)?\s*)?(\d+(?:[.,]\d+)*)\s*(?:tl|lira|₺)\s*(?:harcadım|ödedim|aldım|fatura|ödemesi|çektim|tutarında)?/gi;
  let match;
  while ((match = expenseRegex.exec(text)) !== null) {
    const rawMerchant = (match[1] || '').trim();
    const amount = parseTurkishNumber(match[2]);
    if (amount > 0 && amount < 1000000) {
      let merchant = 'Genel Harcama';
      let categoryId = 'cat-market';

      if (rawMerchant.length > 2) {
        merchant = rawMerchant.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
      }
      if (text.includes('benzin') || text.includes('yakıt') || text.includes('shell') || text.includes('opet') || text.includes('petrol')) {
        merchant = merchant === 'Genel Harcama' ? 'Akaryakıt Harcaması' : merchant;
        categoryId = 'cat-ulasim';
      } else if (text.includes('fatura') || text.includes('elektrik') || text.includes('su') || text.includes('internet')) {
        categoryId = 'cat-fatura';
      } else if (text.includes('kahve') || text.includes('yemek') || text.includes('restoran') || text.includes('cafe')) {
        categoryId = 'cat-eeglence';
      }

      actions.push({
        type: 'expense',
        title: `${merchant} Harcaması`,
        icon: categoryId === 'cat-ulasim' ? '⛽' : categoryId === 'cat-fatura' ? '⚡' : '💳',
        details: {
          merchant,
          amount,
          category_id: categoryId,
          wallet_hint: text.includes('nakit') ? 'nakit' : text.includes('iş bank') ? 'iş bank' : undefined
        }
      });
    }
  }

  // 2. Su Tüketimi Tespiti
  // Örn: "500 ml su içtim", "2 bardak su", "1 litre su"
  if (text.includes('su') && (text.includes('içtim') || text.includes('bardak') || text.includes('ml') || text.includes('litre'))) {
    let ml = 250;
    const mlMatch = text.match(/(\d+)\s*ml/);
    const literMatch = text.match(/(\d+(?:[.,]\d+)*)\s*litre/);
    const glassMatch = text.match(/(\d+)\s*bardak/);

    if (mlMatch) ml = parseInt(mlMatch[1], 10);
    else if (literMatch) ml = Math.round(parseTurkishNumber(literMatch[1]) * 1000);
    else if (glassMatch) ml = parseInt(glassMatch[1], 10) * 250;
    else if (text.includes('büyük bardak')) ml = 400;

    actions.push({
      type: 'water',
      title: `${ml} ml Su Tüketimi`,
      icon: '💧',
      details: { amount_ml: ml }
    });
  }

  // 3. Kitap Okuma Tespiti
  // Örn: "Kitaptan 35 sayfa okudum", "Bastiat 20 sayfa"
  const bookMatch = text.match(/(\d+)\s*sayfa\s*(?:kitap\s*)?(?:okudum|bitirdim|ilerledim)/i);
  if (bookMatch) {
    const pages = parseInt(bookMatch[1], 10);
    actions.push({
      type: 'reading',
      title: `${pages} Sayfa Kitap Okuma`,
      icon: '📚',
      details: { pages }
    });
  }

  // 4. Market Listesi Ekleme Tespiti
  // Örn: "Market listesine zeytinyağı ekle", "Listeye 2 adet ekmek yaz"
  const shopMatch = text.match(/(?:listeye|markete|alışverişe)\s*(?:(\d+)\s*(?:adet|kilo|kg|şişe|paket)?\s*)?([a-zçğıöşü\s]+)(?:ekle|yaz|koy)/i);
  if (shopMatch) {
    const qty = shopMatch[1] || '1';
    const itemName = shopMatch[2].trim();
    if (itemName.length > 2) {
      actions.push({
        type: 'shopping',
        title: `${itemName} (Market Listesi)`,
        icon: '🛒',
        details: { name: itemName.charAt(0).toUpperCase() + itemName.slice(1), quantity: qty, unit: 'adet', category: 'Market' }
      });
    }
  }

  // 5. Takviye Rutini Tespiti
  // Örn: "Vitaminlerimi aldım", "Takviyeleri içtim"
  if (text.includes('vitamin') || text.includes('takviye') || text.includes('magnezyum') || text.includes('omega')) {
    actions.push({
      type: 'supplement',
      title: 'Günlük Takviye Rutini',
      icon: '💊',
      details: { is_taken_today: 1 }
    });
  }

  // 6. Görev / To-Do Tespiti
  // Örn: "Görev ekle: muhasebeciyi ara", "Yarın için kasko yenileme görevi ekle", "Yapılacaklara rapor hazırla yaz"
  const taskMatch =
    text.match(/(?:^|,|\sve\s)\s*(?:(?:yarın|bugün)(?:\s+için)?\s+)?([a-zçğıöşü0-9\s]+?)\s+(?:görevi|işi)\s+(?:ekle|yaz|koy)(?=$|[.,!]|\s+ve\s)(?!\s*[:\-])/i)
    || text.match(/(?:görev(?:lere|e|i)?|yapılacaklara?|hatırlatıcı|to-?do)(?![a-zçğıöşü])\s*(?:olarak)?\s*(?:ekle|yaz|koy)?\s*[:\s-]\s*([a-zçğıöşü0-9\s]+?)(?:\s+görevi|\s+yapılacak)?\s*(?:ekle|yaz|koy)?$/i);

  if (taskMatch && taskMatch[1]) {
    const taskTitle = taskMatch[1].trim();
    if (taskTitle.length > 2 && !taskTitle.includes('market') && !taskTitle.includes('alışveriş')) {
      const isTomorrow = text.includes('yarın');
      const todayTr = getTodayTurkeyDate();
      const targetDueDate = isTomorrow ? shiftTurkeyDate(todayTr, 1) : todayTr;
      const isMitCandidate = text.includes('odak') || text.includes('önemli') || /(?:^|[^a-zçğıöşü])mit(?=$|[^a-zçğıöşü])/i.test(text);
      const formattedTitle = taskTitle.charAt(0).toLocaleUpperCase('tr-TR') + taskTitle.slice(1);

      actions.push({
        type: 'task',
        title: `${formattedTitle} (Görev)`,
        icon: '🎯',
        details: {
          title: formattedTitle,
          due_date: targetDueDate,
          is_mit: isMitCandidate ? 1 : 0,
          pillar: text.includes('fatura') || text.includes('vergi') || text.includes('para') || text.includes('kart') ? 'finance' : 'general',
          priority: isMitCandidate ? 'high' : 'medium'
        }
      });
    }
  }

  // Eğer hiçbir şey yakalanamadıysa en azından harcama/not olarak varsayılan oluştur
  if (actions.length === 0 && rawText.trim().length > 0) {
    actions.push({
      type: 'shopping',
      title: rawText.trim(),
      icon: '📝',
      details: { name: rawText.trim(), quantity: '1', unit: 'adet', category: 'Genel' }
    });
  }

  return actions;
}
