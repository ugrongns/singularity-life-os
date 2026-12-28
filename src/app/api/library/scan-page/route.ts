import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { getAuthUser } from '@/lib/auth';
import { RESILIENT_GEMINI_MODELS, buildGeminiGenerationConfig } from '@/lib/ai-vision';

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }

    const body = await req.json();
    const { image_base64, mime_type = 'image/jpeg' } = body;

    if (!image_base64) {
      return NextResponse.json({ success: false, error: 'Lütfen bir sayfa fotoğrafı sağlayın.' }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json({
        success: false,
        source: 'heuristic',
        error: 'Gemini API anahtarı (GEMINI_API_KEY) sistemde tanımlı değil. Lütfen ortam değişkenlerini kontrol edin.'
      }, { status: 503 });
    }

    const cleanBase64 = String(image_base64).replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

    const promptText = `Sen uzman bir OCR ve doküman transkripsiyon uzmanısın. Fotoğraftaki kitap sayfasında yer alan TÜM METNİ eksiksiz olarak Türkçe transkribe et. 
Eğer görüntü net değilse, sayfa eğikse veya bazı kelimeleri kesin olarak okuyamıyorsan, o kısmı UYDURMA — emin olmadığın kelimeleri [OKUNAMADI] olarak işaretle.
Başka hiçbir açıklama veya giriş cümlesi yazma, SADECE sayfadan okuduğun ham metni döndür.`;

    // Telifli kitap sayfalarında Gemini RECITATION filtresine takıldığında metni kopyalamadan satır bazlı kelime sayan yedek prompt
    const nonVerbatimCountPrompt = `Fotoğraftaki kitap sayfasının metnini yeniden YAZMA (telif ihlali yapma).
Bunun yerine sayfadaki ana gövde metnini yukarıdan aşağıya satır satır incele ve HER SATIRDA kaç adet kelime (en az 2 karakterli sözcük) bulunduğunu tek tek say.
Ayrıca doğrulama için yalnızca sayfadaki ilk 5 kelimeyi ve okunamayan/bulanık kelime adedini belirt.
Görüntüde okunabilir kitap sayfası yoksa line_word_counts dizisini boş [] döndür, kesinlikle sayı uydurma.
SADECE şu geçerli JSON formatında yanıt ver:
{"line_word_counts":[10,12,11],"first_five_words":"örnek ilk beş kelime","unreadable_count":0}`;

    const MODELS = RESILIENT_GEMINI_MODELS;
    const MAX_TOTAL_MS = 45000;
    const PER_CALL_TIMEOUT_MS = 12000;
    const startedAt = Date.now();
    let lastError = 'Yapay Zekâ Görsel OCR servisine erişilemedi.';

    for (const modelName of MODELS) {
      const remainingBeforeFirst = MAX_TOTAL_MS - (Date.now() - startedAt);
      if (remainingBeforeFirst < 2500) {
        lastError = 'Sayfa analizi toplam süre bütçesini aştı. Lütfen sayfayı daha net ve düz çekerek tekrar deneyin.';
        break;
      }

      try {
        const generationConfig = buildGeminiGenerationConfig(modelName, {
          temperature: 0.0
        });

        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;

        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(Math.min(PER_CALL_TIMEOUT_MS, remainingBeforeFirst)),
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: promptText },
                  {
                    inlineData: {
                      mimeType: mime_type,
                      data: cleanBase64
                    }
                  }
                ]
              }
            ],
            generationConfig
          })
        });

        if (!response.ok) {
          const errJson = await response.json().catch(() => ({}));
          const errMsg = errJson?.error?.message || response.statusText;
          console.warn(`[AI Vision Page Scan Error ${modelName} (${response.status})]:`, errMsg);
          if (response.status === 429) {
            lastError = 'Gemini API kota limiti aşıldı (Rate limit). Lütfen kısa süre sonra tekrar deneyin.';
          } else if (response.status === 403 || response.status === 401) {
            lastError = `Gemini API kimlik doğrulama hatası (${response.status}): API anahtarı geçersiz veya yetkisiz.`;
          } else {
            lastError = `Gemini API servisi yanıt vermedi (${modelName}: ${response.status})`;
          }
          continue;
        }

        const jsonResult = await response.json();

        if (jsonResult.error) {
          console.warn(`[AI Vision Page Scan Error ${modelName}]`, jsonResult.error);
          lastError = jsonResult.error.message || lastError;
          continue;
        }

        const candidate = jsonResult.candidates?.[0];
        const finishReason = candidate?.finishReason || jsonResult.promptFeedback?.blockReason || '';
        const rawText = ((candidate?.content?.parts || []) as Array<{ text?: string }>)
          .map((p) => p.text || '')
          .join('');
        const trimmedText = rawText.trim();

        if (trimmedText.length > 10) {
          // 1. Okunamayan Kelime / Halüsinasyon Kontrolü
          const unreadableMatches = trimmedText.match(/\[OKUNAMADI\]/gi);
          const unreadableCount = unreadableMatches ? unreadableMatches.length : 0;
          const isLowConfidence = unreadableCount >= 3;

          // 2. JS Tarafında Deterministik Kelime Hesabı ([OKUNAMADI] etiketleri temizlenerek)
          const cleanTextForCounting = trimmedText.replace(/\[OKUNAMADI\]/gi, '');
          const words = cleanTextForCounting
            .split(/[\s\r\n\t]+/)
            .map((w: string) => w.replace(/[^\p{L}\p{N}]/gu, '').trim())
            .filter((w: string) => w.length >= 2);

          const wordCount = words.length;
          if (wordCount === 0) {
            lastError = 'Sayfadaki metin okunamadı veya görüntü çok bulanık. Lütfen ışığın iyi olduğu bir ortamda sayfayı düz tutarak tekrar çekin.';
            continue;
          }
          const sampleText = words.slice(0, 10).join(' ');

          return NextResponse.json({
            success: true,
            source: 'ai',
            model_name: modelName,
            is_low_confidence: isLowConfidence,
            unreadable_count: unreadableCount,
            data: {
              word_count: wordCount,
              sample_text: sampleText,
              full_text: trimmedText
            }
          });
        }

        // RECITATION (Telif Koruması) veya boş içerik döndüğünde telif dostu satır bazlı kelime sayımı fallback'i çalıştır
        const remainingBeforeSecond = MAX_TOTAL_MS - (Date.now() - startedAt);
        if (remainingBeforeSecond < 2500) {
          lastError = 'Sayfa analizi zaman aşımına yaklaştı. Lütfen sayfayı biraz daha dik ve net çekerek tekrar deneyin.';
          break;
        }

        console.warn(`[AI Vision Page Scan ${modelName}] Verbatim empty (finishReason: ${finishReason || 'NONE'}), trying non-verbatim line counter...`);
        const countConfig = buildGeminiGenerationConfig(modelName, {
          temperature: 0.0,
          responseMimeType: 'application/json'
        });

        const countRes = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(Math.min(PER_CALL_TIMEOUT_MS, remainingBeforeSecond)),
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: nonVerbatimCountPrompt },
                  {
                    inlineData: {
                      mimeType: mime_type,
                      data: cleanBase64
                    }
                  }
                ]
              }
            ],
            generationConfig: countConfig
          })
        });

        if (countRes.ok) {
          const countJson = await countRes.json();
          const countRaw = ((countJson.candidates?.[0]?.content?.parts || []) as Array<{ text?: string }>)
            .map((p) => p.text || '')
            .join('')
            .trim();
          if (countRaw) {
            try {
              const cleanedJson = countRaw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
              const parsed = JSON.parse(cleanedJson) as {
                line_word_counts?: unknown[];
                unreadable_count?: unknown;
                first_five_words?: unknown;
              };
              const lineCounts = Array.isArray(parsed?.line_word_counts)
                ? parsed.line_word_counts.map((n) => Number(n)).filter((n: number) => Number.isFinite(n) && n > 0 && n <= 40)
                : [];
              const totalWords = Math.round(lineCounts.reduce((acc: number, n: number) => acc + n, 0));

              if (totalWords >= 10) {
                const unreadableCount = Math.max(0, Number(parsed?.unreadable_count) || 0);
                const sampleFirst = typeof parsed?.first_five_words === 'string' ? parsed.first_five_words.trim() : '';
                return NextResponse.json({
                  success: true,
                  source: 'ai',
                  model_name: modelName,
                  is_low_confidence: unreadableCount >= 3,
                  unreadable_count: unreadableCount,
                  data: {
                    word_count: totalWords,
                    sample_text: sampleFirst || `${lineCounts.length} satır analiz edildi`,
                    full_text: sampleFirst
                      ? `${sampleFirst}... (Telif koruması nedeniyle tam metin kopyalanmadan ${lineCounts.length} satır tek tek sayılarak hesaplandı)`
                      : `Toplam ${lineCounts.length} satır tek tek sayılarak ${totalWords} kelime tespit edildi.`
                  }
                });
              }
            } catch (parseErr) {
              console.warn(`[AI Vision Page Scan ${modelName}] Non-verbatim JSON parse error:`, parseErr);
            }
          }
        }

        lastError = finishReason === 'RECITATION'
          ? 'Sayfa telif filtresine takıldı ve satır sayımı tamamlanamadı. Lütfen sayfayı biraz daha dik ve net çekerek tekrar deneyin.'
          : 'Sayfadaki metin net okunamadı. Lütfen ışığın iyi olduğu bir ortamda sayfayı düz tutarak tekrar deneyin.';
      } catch (mErr: unknown) {
        console.warn(`[AI Vision Page Scan Model ${modelName} Error]`, mErr);
        const errName = mErr instanceof Error ? mErr.name : '';
        const errMessage = getErrorMessage(mErr, '');
        if (
          errName === 'TimeoutError' ||
          errName === 'AbortError' ||
          errMessage.toLowerCase().includes('timeout')
        ) {
          lastError = 'Sayfa analizi zaman aşımına uğradı (15 sn). Lütfen internet bağlantınızı kontrol edip tekrar deneyin.';
        } else {
          lastError = errMessage || lastError;
        }
      }
    }

    return NextResponse.json({
      success: false,
      source: 'heuristic',
      error: lastError
    }, { status: 502 });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
