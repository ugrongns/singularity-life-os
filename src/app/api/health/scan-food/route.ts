import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { db, initDatabase } from '@/db';
import { packagedFoodScans } from '@/db/schema';
import { desc, eq, or, and, ilike } from 'drizzle-orm';
import { parsePlateImage, parsePackagedFoodImage, buildGeminiGenerationConfig, RESILIENT_GEMINI_MODELS } from '@/lib/ai-vision';
import { getAuthUser } from '@/lib/auth';
import { resolveOptionalHealthMemberScope } from '@/lib/nutrition-memory';
import { buildHealthMemberFilter } from '@/lib/health-water';
import { validateBase64VisionImage } from '@/lib/image-upload-validation';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const SAFE_BARCODE_REGEX = /^[0-9A-Za-z._-]{4,32}$/;
const EXTERNAL_FETCH_TIMEOUT_MS = 8000;

export async function GET(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const familyId = user.family_id || `fam-${user.id}`;
    const rawMemberId = req ? new URL(req.url).searchParams.get('member_id') : null;
    const scope = await resolveOptionalHealthMemberScope(user.id, familyId, rawMemberId);
    if (!scope.authorized) {
      return NextResponse.json({ success: false, error: 'Seçilen aile üyesine erişim yetkiniz yok.' }, { status: 403 });
    }

    const memberCondition = buildHealthMemberFilter(packagedFoodScans.member_id, scope);
    const whereCondition = memberCondition
      ? and(eq(packagedFoodScans.user_id, user.id), memberCondition)
      : eq(packagedFoodScans.user_id, user.id);

    const scans = await db.select().from(packagedFoodScans)
      .where(whereCondition)
      .orderBy(desc(packagedFoodScans.created_at))
      .limit(10);
    return NextResponse.json({ success: true, data: scans });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }
    const body = await req.json();
    const { action, type = 'plate', base64, mimeType = 'image/jpeg', barcode_text, member_id } = body;

    // Kullanıcı Onaylı Paketli Gıda Kaydı (AI Güvenlik Kalkanı — yalnızca açık onay sonrası DB yazımı)
    if (action === 'save_packaged_scan') {
      const familyId = user.family_id || `fam-${user.id}`;
      const scope = await resolveOptionalHealthMemberScope(user.id, familyId, member_id);
      if (!scope.authorized) {
        return NextResponse.json({ success: false, error: 'Seçilen aile üyesine erişim yetkiniz yok.' }, { status: 403 });
      }

      const productName = typeof body.product_name === 'string' ? body.product_name.trim() : '';
      if (!productName) {
        return NextResponse.json({ success: false, error: 'Kaydedilecek ürün adı zorunludur.' }, { status: 400 });
      }

      const rawScore = Number(body.health_score);
      const healthScore = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : 50;
      const riskLevel = ['clean', 'moderate', 'high_risk'].includes(body.risk_level) ? body.risk_level : 'moderate';
      const decision = ['consumed', 'rejected', 'pending'].includes(body.decision) ? body.decision : 'pending';
      const now = new Date().toISOString();
      const scanId = `scan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const record = {
        id: scanId,
        member_id: scope.memberId,
        product_name: productName,
        brand: typeof body.brand === 'string' && body.brand.trim() ? body.brand.trim() : 'Genel',
        barcode: typeof body.barcode === 'string' && body.barcode.trim() ? body.barcode.trim() : null,
        health_score: healthScore,
        risk_level: riskLevel,
        additives_detected: typeof body.additives_detected === 'string' ? body.additives_detected : null,
        pesticide_risk_summary: typeof body.pesticide_risk_summary === 'string' ? body.pesticide_risk_summary : null,
        alternative_suggestions: typeof body.alternative_suggestions === 'string' ? body.alternative_suggestions : null,
        micronutrient_profile: typeof body.micronutrient_profile === 'string' ? body.micronutrient_profile : null,
        decision,
        user_id: user.id,
        created_at: now,
        updated_at: now,
      };

      await db.insert(packagedFoodScans).values(record);
      return NextResponse.json({ success: true, id: scanId, data: record });
    }

    if (type === 'plate') {
      if (!base64) {
        return NextResponse.json({
          success: false,
          error: 'Lütfen analiz edilecek bir tabak fotoğrafı yükleyin.'
        }, { status: 400 });
      }

      const plateImageCheck = validateBase64VisionImage(base64, mimeType);
      if (!plateImageCheck.valid) {
        return NextResponse.json({ success: false, error: plateImageCheck.error }, { status: plateImageCheck.status });
      }

      const plateData = await parsePlateImage(plateImageCheck.cleanBase64, plateImageCheck.mimeType);
      return NextResponse.json({
        success: true,
        data: plateData,
        message: `🍽️ ${plateData.name} tabağı analiz edildi! (${plateData.base_calories} kcal, %${Math.round(plateData.confidence * 100)} güven)`
      });
    } else if (type === 'packaged_barcode') {
      const familyId = user.family_id || `fam-${user.id}`;
      const scope = await resolveOptionalHealthMemberScope(user.id, familyId, member_id);
      if (!scope.authorized) {
        return NextResponse.json({ success: false, error: 'Seçilen aile üyesine erişim yetkiniz yok.' }, { status: 403 });
      }
      // Paketli Gıda Barkod & Pestisit / Katkı Maddesi Analizi
      type ScannedFoodAnalysis = {
        id?: string;
        product_name: string;
        brand?: string | null;
        barcode?: string | null;
        health_score: number;
        risk_level: string;
        additives_detected?: string | null;
        pesticide_risk_summary?: string | null;
        alternative_suggestions?: string | null;
        micronutrient_profile?: string | null;
        macros_per_100g?: { calories: number; protein: number; carbs: number; fat: number } | null;
        confidence?: number;
      };
      let foodAnalysis: ScannedFoodAnalysis | null = null;

      if (base64) {
        const labelImageCheck = validateBase64VisionImage(base64, mimeType);
        if (!labelImageCheck.valid) {
          return NextResponse.json({ success: false, error: labelImageCheck.error }, { status: labelImageCheck.status });
        }
        foodAnalysis = await parsePackagedFoodImage(labelImageCheck.cleanBase64, labelImageCheck.mimeType);
      } else {
        const barcode = typeof barcode_text === 'string' ? barcode_text.trim() : '';
        if (!barcode) {
          return NextResponse.json({ success: false, error: 'Barkod numarası veya görsel sağlanmalıdır.' }, { status: 400 });
        }
        if (!SAFE_BARCODE_REGEX.test(barcode)) {
          return NextResponse.json(
            { success: false, error: 'Geçersiz barkod formatı. Barkod yalnızca 4–32 karakter arası harf, rakam veya tire içerebilir.' },
            { status: 400 }
          );
        }

        const encodedBarcode = encodeURIComponent(barcode);

        // 1. Open Food Facts API Sorgulaması (URL kodlamalı & timeout korumalı)
        try {
          const offRes = await fetch(`https://tr.openfoodfacts.org/api/v2/product/${encodedBarcode}.json`, {
            headers: { 'User-Agent': 'SingularityLifeOS/1.0' },
            signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
          });
          if (offRes.ok) {
            const offData = await offRes.json();
            if (offData.status === 1 && offData.product) {
              const p = offData.product;
              const productName = p.product_name_tr || p.product_name || `Barkodlu Ürün (${barcode})`;
              const brand = p.brands || 'Genel';
              const additives = p.additives_tags ? p.additives_tags.map((t: string) => t.replace('en:', '')).join(', ').toUpperCase() : '';
              const novaScore = p.nova_group || 3;
              const nutriscore = p.nutriscore_grade ? p.nutriscore_grade.toUpperCase() : 'C';

              let healthScore = 70;
              let riskLevel = 'clean';
              if (novaScore === 4 || nutriscore === 'E' || nutriscore === 'D') {
                healthScore = 40;
                riskLevel = 'high_risk';
              } else if (novaScore === 3 || nutriscore === 'C') {
                healthScore = 65;
                riskLevel = 'moderate';
              } else {
                healthScore = 88;
                riskLevel = 'clean';
              }

              const nutriments = p.nutriments || {};
              const calories100g = Number(nutriments['energy-kcal_100g'] ?? nutriments['energy-kcal']);
              const protein100g = Number(nutriments['proteins_100g'] ?? nutriments['proteins']);
              const carbs100g = Number(nutriments['carbohydrates_100g'] ?? nutriments['carbohydrates']);
              const fat100g = Number(nutriments['fat_100g'] ?? nutriments['fat']);

              foodAnalysis = {
                product_name: productName,
                brand,
                barcode,
                health_score: healthScore,
                risk_level: riskLevel,
                additives_detected: additives ? `Tespit Edilen Katkılar: ${additives}` : 'Katkı maddesi bilgisi temiz.',
                pesticide_risk_summary: novaScore === 4 ? 'Ultra-işlenmiş gıda kategorisinde. Tarım ilacı ve raf ömrü uzatıcı kimyasal riski yüksek.' : 'İşlenmişlik seviyesi düşük.',
                alternative_suggestions: 'Benzer gıda grubunda katkısız ve işlenmemiş alternatifler tercih edilebilir.',
                macros_per_100g: Number.isFinite(calories100g) ? {
                  calories: Math.round(calories100g),
                  protein: Number.isFinite(protein100g) ? Math.round(protein100g * 10) / 10 : 0,
                  carbs: Number.isFinite(carbs100g) ? Math.round(carbs100g * 10) / 10 : 0,
                  fat: Number.isFinite(fat100g) ? Math.round(fat100g * 10) / 10 : 0
                } : null
              };
            }
          }
        } catch (e) {
          console.warn('[Barcode Scan] Open Food Facts error:', e);
        }

        // 2. Web Arama İndeksi + Gemini AI ile sorgulama
        if (!foodAnalysis) {
          let searchSnippet = '';
          try {
            const ddgRes = await fetch(`https://html.duckduckgo.com/html/?q=${encodedBarcode}`, {
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Accept-Language': 'tr-TR,tr;q=0.9'
              },
              signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
            });
            if (ddgRes.ok) {
              const html = await ddgRes.text();
              const snippets = html.match(/<a class="result__snippet[^>]*>([\s\S]*?)<\/a>/g) || [];
              searchSnippet = snippets
                .map(s => s.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/&amp;/g, '&'))
                .join(' ')
                .substring(0, 1500);
            }
          } catch (e) {
            console.warn('[Barcode Web Search Error]:', e);
          }

          const apiKey = process.env.GEMINI_API_KEY;
          if (apiKey) {
            for (const fModel of RESILIENT_GEMINI_MODELS) {
              try {
                const aiRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${fModel}:generateContent?key=${apiKey}`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  signal: AbortSignal.timeout(10000),
                  body: JSON.stringify({
                    contents: [{
                      parts: [{
                        text: `Sen uzman bir gıda mühendisi ve beslenme toksikoloğusun.
${barcode} barkod numarası ve aşağıdaki web arama sonuçları üzerinden ürünün gerçek adını, markasını ve beslenme/katkı maddesi profilini tespit et.

Web Arama İndeksi:
${searchSnippet || 'Ürün bilgisi aranıyor.'}

SADECE aşağıdaki JSON formatında yanıt ver:
{
  "product_name": "Gerçek Ürün Adı (Örn: Dardanel Ekonomik Ton Balığı 4x75g)",
  "brand": "Marka (Örn: Dardanel)",
  "barcode": "${barcode}",
  "health_score": 75,
  "risk_level": "clean | moderate | high_risk",
  "additives_detected": "İçerik açıklaması, E-kodları, koruyucular veya ayçiçek yağı/tuz detayları",
  "pesticide_risk_summary": "Pestisit, cıva/ağır metal ve işlenmişlik riski değerlendirmesi",
  "alternative_suggestions": "Sağlıklı alternatif tavsiyesi"
}`
                      }]
                    }],
                    generationConfig: buildGeminiGenerationConfig(fModel, { responseMimeType: 'application/json', temperature: 0.1 })
                  })
                });
                if (!aiRes.ok) continue;
                const aiData = await aiRes.json();
                const text = aiData.candidates?.[0]?.content?.parts?.[0]?.text;
                if (text) {
                  foodAnalysis = JSON.parse(text.replace(/```json/g, '').replace(/```/g, '').trim());
                  break;
                }
              } catch (e) {
                console.warn(`[Barcode Scan Gemini Error (${fModel})]:`, e);
              }
            }
          }
        }

        if (!foodAnalysis) {
          // Ürün veritabanlarında bulunamazsa sahte/çöp kayıt DB'ye YAZILMAZ; yalnızca bilgilendirici önizleme dönülür
          return NextResponse.json({
            success: true,
            draft: true,
            not_found: true,
            data: {
              product_name: `Barkod Bulunamadı (${barcode})`,
              brand: 'Bilinmiyor',
              barcode,
              health_score: 50,
              risk_level: 'moderate',
              additives_detected: 'Barkod veritabanlarında ürün detayı bulunamadı. Lütfen ürünün içindekiler tablosunu fotoğraf çekerek taratın veya bilgileri elle düzenleyip onaylayın.',
              pesticide_risk_summary: 'Veri bulunamadı.',
              alternative_suggestions: 'Ambalaj arkasındaki içindekiler etiketini fotoğraflayarak daha net analiz alabilirsiniz.',
              not_found: true,
            }
          });
        }
      }

      if (!foodAnalysis) {
        return NextResponse.json({ success: false, error: 'Ürün analizi oluşturulamadı.' }, { status: 422 });
      }

      // AI Güvenlik Kalkanı: Kullanıcı onaylamadan veritabanına otomatik yazılmaz (salt-okunur önizleme döner)
      return NextResponse.json({
        success: true,
        draft: true,
        data: {
          ...foodAnalysis,
          member_id: scope.memberId,
        }
      });
    }

    return NextResponse.json({ success: false, error: 'Geçersiz analiz tipi.' }, { status: 400 });
  } catch (error: unknown) {
    console.error('Scan Food API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const decision = body?.decision === 'consumed' || body?.decision === 'rejected' ? body.decision : null;
    if (!id || !decision) {
      return NextResponse.json({ success: false, error: 'Geçersiz tarama kararı.' }, { status: 400 });
    }

    await db
      .update(packagedFoodScans)
      .set({ decision, updated_at: new Date().toISOString() })
      .where(and(eq(packagedFoodScans.id, id), eq(packagedFoodScans.user_id, user.id)));

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error('Patch Food Scan API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const clearJunk = searchParams.get('clear_junk') === 'true';

    if (clearJunk) {
      // Yalnızca oturum açmış kullanıcının kendi başarısız/çöp taramalarını sil (Cross-tenant BOLA kalkanı)
      const userCondition = and(
        eq(packagedFoodScans.user_id, user.id),
        or(
          ilike(packagedFoodScans.product_name, '%Taranan Barkod%'),
          ilike(packagedFoodScans.product_name, '%Etiketi Okunamad%')
        )
      );

      await db.delete(packagedFoodScans).where(userCondition);
      return NextResponse.json({ success: true, message: 'Başarısız ve çöp taramalar temizlendi.' });
    }

    if (!id) {
      return NextResponse.json({ success: false, error: 'Silinecek tarama ID sağlanmalıdır.' }, { status: 400 });
    }

    const ownedScan = (
      await db
        .select({ id: packagedFoodScans.id })
        .from(packagedFoodScans)
        .where(and(eq(packagedFoodScans.id, id), eq(packagedFoodScans.user_id, user.id)))
        .limit(1)
    )[0];

    if (!ownedScan) {
      return NextResponse.json({ success: false, error: 'Tarama kaydı bulunamadı veya yetkisiz işlem.' }, { status: 404 });
    }

    await db.delete(packagedFoodScans).where(and(eq(packagedFoodScans.id, id), eq(packagedFoodScans.user_id, user.id)));
    return NextResponse.json({ success: true, message: 'Ürün tarama kaydı kalıcı olarak silindi.' });
  } catch (error: unknown) {
    console.error('Delete Food Scan API Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
