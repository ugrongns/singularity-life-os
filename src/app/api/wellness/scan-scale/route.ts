import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { getAuthUser } from '@/lib/auth';
import { generateGeminiContent } from '@/lib/ai-vision';
import { validateBase64VisionImage } from '@/lib/image-upload-validation';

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
      return NextResponse.json({ success: false, error: 'Lütfen bir akıllı tartı ekran görüntüsü sağlayın.' }, { status: 400 });
    }

    const imageCheck = validateBase64VisionImage(image_base64, mime_type);
    if (!imageCheck.valid) {
      return NextResponse.json({ success: false, error: imageCheck.error }, { status: imageCheck.status });
    }

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json({ success: false, error: 'Gemini API Anahtarı tanımlı değil.' }, { status: 500 });
    }

    const promptText = `Sen uzman bir biyo-impedans akıllı tartı ve sağlık verisi analiz uzmanısın.
Fotoğraftaki akıllı tartı uygulamasının ekran görüntüsünden TÜM VÜCUT METRİKLERİNİ ve ÖNEMLİ: ÖLÇÜM TARİHİ VE SAATİNİ dikkatle oku.

Ekrandaki tarihi ve saati bulmak için şunlara bak:
- Genellikle üstte veya altta "YYYY/MM/DD HH:mm:ss" ya da "DD.MM.YYYY HH:mm" formatında görünür
- Tarih ekranda yoksa boş bırak (null koy), ASLA tahmin etme

SADECE aşağıdaki JSON formatında geçerli bir JSON objesi döndür:

{
  "measurement_date": "YYYY-MM-DD HH:mm:ss",
  "weight_kg": 84.65,
  "bmi": 27.6,
  "body_fat_percent": 26.1,
  "body_fat_mass_kg": 22.1,
  "skeletal_muscle_percent": 38.8,
  "skeletal_muscle_mass_kg": 32.8,
  "muscle_percent": 70.4,
  "muscle_mass_kg": 59.6,
  "water_percent": 52.9,
  "water_mass_kg": 44.8,
  "visceral_fat_rating": 14.5,
  "bone_mass_kg": 2.87,
  "bmr_calories": 1771.0,
  "protein_percent": 17.5,
  "obesity_degree_percent": 27.3,
  "metabolic_age": 43.0,
  "fat_free_mass_kg": 62.53,
  "actual_age": 39,
  "height_cm": 175
}

Kurallar:
- SADECE JSON döndür. Başka açıklama yazma.
- measurement_date: Ekrandaki gerçek tarih ve saati oku. Tarih formatını YYYY-MM-DD HH:mm:ss olarak döndür. Saat yoksa YYYY-MM-DD döndür. Ekranda tarih yoksa null döndür.
- Fotoğrafta görünmeyen metrikleri null olarak bırak.
- Sayıları float/number tipinde döndür (virgülleri noktaya çevir).`;

    const cleanBase64 = imageCheck.cleanBase64;

    const aiResult = await generateGeminiContent({
      apiKey,
      contents: [
        {
          parts: [
            { text: promptText },
            {
              inlineData: {
                mimeType: imageCheck.mimeType,
                data: cleanBase64
              }
            }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.0,
        responseMimeType: 'application/json'
      },
      timeoutMs: 12000,
      maxTotalMs: 40000,
      logTag: 'Smart Scale OCR'
    });
    const jsonResult = aiResult?.json ?? null;

    if (!jsonResult || jsonResult.error) {
      console.warn('[Smart Scale OCR Error]', jsonResult?.error || 'Tüm modeller yanıt vermedi');
      return NextResponse.json({ success: false, error: 'Tartı verileri okunamadı. Lütfen tekrar deneyin.' }, { status: 500 });
    }

    const rawText = jsonResult.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleanJsonText = rawText.replace(/```json/g, '').replace(/```/g, '').trim();

    let parsedData: Record<string, unknown> | null = null;
    try {
      const jsonMatch = cleanJsonText.match(/\{[\s\S]*\}/);
      parsedData = JSON.parse(jsonMatch ? jsonMatch[0] : cleanJsonText);
    } catch (parseErr) {
      console.error('[Smart Scale JSON Parse Error]', parseErr, 'Raw Text:', rawText);
      return NextResponse.json({
        success: false,
        error: 'Tartı verileri çözümlenemedi. Görsel net olmayabilir.'
      }, { status: 422 });
    }

    return NextResponse.json({
      success: true,
      data: parsedData
    });
  } catch (error: unknown) {
    console.error('Scan Smart Scale Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
