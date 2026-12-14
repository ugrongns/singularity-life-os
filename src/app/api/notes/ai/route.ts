import { NextResponse } from 'next/server';
import { db, initDatabase } from '@/db';
import { notes } from '@/db/schema';
import { eq, and, or, desc } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';
import { generateGeminiContent } from '@/lib/ai-vision';
import { parseTagsJson } from '@/lib/notes-utils';
import {
  parseGeminiJsonPayload,
  sanitizeNoteAnalysis,
  selectRelevantNotesForVaultQuery,
  sanitizeVaultQaResult,
  VaultCandidateNote
} from '@/lib/notes-ai-utils';

function getVisibleNotesCondition(userId: string, familyId: string) {
  return or(
    eq(notes.user_id, userId),
    and(eq(notes.family_id, familyId), eq(notes.is_family_shared, 1))
  );
}

function extractGeminiText(json: unknown): string {
  if (!json || typeof json !== 'object') return '';
  const data = json as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const parts = data.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map(p => (typeof p?.text === 'string' ? p.text : ''))
    .join('')
    .trim();
}

export async function POST(req: Request) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          success: false,
          error: 'Gemini API anahtarı (GEMINI_API_KEY) yapılandırılmadı. AI analizi çalıştırılamıyor.'
        },
        { status: 503 }
      );
    }

    const body = await req.json();
    const action = typeof body?.action === 'string' ? body.action : '';
    const familyId = user.family_id || `fam-${user.id}`;

    if (action === 'analyze_note') {
      const noteId = typeof body.note_id === 'string' ? body.note_id.trim() : '';
      const rawTitle = typeof body.title === 'string' ? body.title.trim() : '';
      const rawContent = typeof body.content === 'string' ? body.content.trim() : '';
      const currentTags = Array.isArray(body.tags)
        ? body.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
        : [];

      const visibleNotes = await db
        .select({
          id: notes.id,
          title: notes.title,
          content: notes.content,
          tags_json: notes.tags_json,
          is_archived: notes.is_archived
        })
        .from(notes)
        .where(getVisibleNotesCondition(user.id, familyId))
        .orderBy(desc(notes.updated_at))
        .limit(120);

      let targetTitle = rawTitle;
      let targetContent = rawContent;

      if (noteId) {
        const matchedNote = visibleNotes.find(n => n.id === noteId);
        if (!matchedNote) {
          return NextResponse.json({ success: false, error: 'Not bulunamadı veya erişim yetkiniz yok.' }, { status: 404 });
        }
        if (!targetTitle) targetTitle = matchedNote.title;
        if (!targetContent) targetContent = matchedNote.content;
      }

      if (targetContent.length < 15) {
        return NextResponse.json(
          { success: false, error: 'AI analizi için notta en az birkaç cümlelik içerik bulunmalıdır.' },
          { status: 400 }
        );
      }

      const otherNotes = visibleNotes
        .filter(n => n.id !== noteId && n.is_archived !== 1)
        .slice(0, 60);

      const allExistingTags = Array.from(
        new Set(
          visibleNotes.flatMap(n => parseTagsJson(n.tags_json).map(t => t.toLocaleLowerCase('tr-TR')))
        )
      ).slice(0, 40);

      const otherNotesCatalog = otherNotes
        .map(n => {
          const tags = parseTagsJson(n.tags_json);
          return `- id="${n.id}" | başlık="${n.title}"${tags.length > 0 ? ` | etiketler=[${tags.join(', ')}]` : ''}`;
        })
        .join('\n');

      const prompt = [
        'Sen Singularity Life OS uygulamasının İkinci Beyin analitik asistanısın. Tüm çıktıların net, kısa ve Türkçe olmalı.',
        'Kullanıcının aşağıdaki notunu analiz et ve SADECE geçerli bir JSON objesi döndür:',
        '{',
        '  "summary": "Notun temel fikrini özetleyen 2-3 cümlelik net Türkçe özet",',
        '  "action_items": ["Nottan çıkan somut, eyleme dönüştürülebilir görev maddeleri (en fazla 6 adet; yoksa boş dizi)"],',
        '  "suggested_tags": ["küçük harfli, kısa 2-5 etiket önerisi (mevcut etiket havuzundan uyumluları tercih et)"],',
        '  "related_notes": [{"note_id": "katalogdaki birebir id", "title": "katalogdaki birebir başlık", "reason": "1 kısa cümle ilişki sebebi"}]',
        '}',
        '',
        'KESİN KURALLAR:',
        '1. related_notes listesine YALNIZCA aşağıdaki "Mevcut Diğer Notlar" kataloğunda yer alan ve gerçekten kavramsal bağı olan notları ekle. Uydurma başlık/ID YAZMA; güçlü ilişki yoksa boş dizi [] döndür.',
        '2. action_items içine notta geçmeyen hayali görev uydurma.',
        '3. Çıktı sadece saf JSON olsun.',
        '',
        `MEVCUT ETİKET HAVUZU: ${allExistingTags.length > 0 ? allExistingTags.join(', ') : '(yok)'}`,
        `BU NOTUN MEVCUT ETİKETLERİ: ${currentTags.length > 0 ? currentTags.join(', ') : '(yok)'}`,
        '',
        'MEVCUT DİĞER NOTLAR KATALOĞU:',
        otherNotesCatalog || '(başka not yok)',
        '',
        'ANALİZ EDİLECEK NOT:',
        `Başlık: ${targetTitle || 'Başlıksız Not'}`,
        'İçerik:',
        targetContent.slice(0, 10000)
      ].join('\n');

      const aiResp = await generateGeminiContent({
        apiKey,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
        timeoutMs: 14000,
        maxTotalMs: 35000,
        logTag: 'Notes AI Analyze'
      });

      if (!aiResp) {
        return NextResponse.json(
          { success: false, error: 'AI servisi şu an yanıt veremedi. Lütfen biraz sonra tekrar deneyin.' },
          { status: 502 }
        );
      }

      const text = extractGeminiText(aiResp.json);
      const parsed = parseGeminiJsonPayload(text);
      const analysis = sanitizeNoteAnalysis(
        parsed,
        otherNotes.map(n => ({ id: n.id, title: n.title })),
        currentTags
      );

      if (!analysis) {
        return NextResponse.json(
          { success: false, error: 'AI çıktısı geçerli formatta ayrıştırılamadı. Lütfen tekrar deneyin.' },
          { status: 502 }
        );
      }

      return NextResponse.json({
        success: true,
        analysis,
        model: aiResp.modelName
      });
    }

    if (action === 'ask_vault') {
      const question = typeof body.question === 'string' ? body.question.trim() : '';
      if (question.length < 3) {
        return NextResponse.json({ success: false, error: 'Lütfen en az 3 karakterlik bir soru yazın.' }, { status: 400 });
      }

      const visibleNotes = await db
        .select({
          id: notes.id,
          title: notes.title,
          content: notes.content,
          tags_json: notes.tags_json,
          is_archived: notes.is_archived,
          updated_at: notes.updated_at
        })
        .from(notes)
        .where(getVisibleNotesCondition(user.id, familyId))
        .orderBy(desc(notes.updated_at))
        .limit(150);

      const activeNotes: VaultCandidateNote[] = visibleNotes
        .filter(n => n.is_archived !== 1)
        .map(n => ({
          id: n.id,
          title: n.title,
          content: n.content,
          tags: parseTagsJson(n.tags_json),
          updated_at: n.updated_at
        }));

      if (activeNotes.length === 0) {
        return NextResponse.json(
          { success: false, error: 'Sorgulanacak aktif not bulunamadı. Önce birkaç not oluşturun.' },
          { status: 400 }
        );
      }

      const selectedNotes = selectRelevantNotesForVaultQuery(question, activeNotes, {
        maxNotes: 16,
        maxTotalChars: 22000
      });

      const vaultContext = selectedNotes
        .map(
          n =>
            `[NOTE_ID: ${n.id}]\nBAŞLIK: ${n.title}\nETİKETLER: ${n.tags.join(', ') || '-'}\nİÇERİK:\n${n.content}\n---`
        )
        .join('\n');

      const prompt = [
        'Sen Singularity Life OS İkinci Beyin arama ve sentez asistanısın.',
        'Kullanıcının sorusunu YALNIZCA aşağıda verilen kendi notlarına dayanarak Türkçe yanıtla.',
        'SADECE geçerli bir JSON objesi döndür:',
        '{',
        '  "answer": "Notlara dayalı net, yapılandırılmış Türkçe cevap. Eğer notlarda bu konuyla ilgili bilgi yoksa bunu açıkça belirt ve dışarıdan bilgi uydurma.",',
        '  "citations": [{"note_id": "kaynak notun birebir NOTE_ID değeri", "title": "kaynak notun başlığı", "excerpt": "cevabı destekleyen 1 kısa alıntı"}]',
        '}',
        '',
        'KESİN KURALLAR:',
        '1. Cevabı notlarda olmayan bilgilerle doldurma; eksik bilgi varsa "Mevcut notlarınızda ... hakkında kayıt bulunamadı" de.',
        '2. citations dizisine YALNIZCA gerçekten kullandığın notların birebir NOTE_ID değerlerini koy.',
        '3. Çıktı yalnızca saf JSON olsun.',
        '',
        `KULLANICI SORUSU: ${question}`,
        '',
        'KULLANICININ NOTLARI:',
        vaultContext
      ].join('\n');

      const aiResp = await generateGeminiContent({
        apiKey,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.15 },
        timeoutMs: 16000,
        maxTotalMs: 38000,
        logTag: 'Notes AI Vault QA'
      });

      if (!aiResp) {
        return NextResponse.json(
          { success: false, error: 'AI servisi şu an yanıt veremedi. Lütfen biraz sonra tekrar deneyin.' },
          { status: 502 }
        );
      }

      const text = extractGeminiText(aiResp.json);
      const parsed = parseGeminiJsonPayload(text);
      const qa = sanitizeVaultQaResult(parsed, selectedNotes);

      if (!qa) {
        return NextResponse.json(
          { success: false, error: 'AI yanıtı ayrıştırılamadı. Lütfen sorunuzu tekrar deneyin.' },
          { status: 502 }
        );
      }

      return NextResponse.json({
        success: true,
        qa,
        scannedNotesCount: selectedNotes.length,
        model: aiResp.modelName
      });
    }

    return NextResponse.json({ success: false, error: 'Geçersiz AI işlemi.' }, { status: 400 });
  } catch (error: unknown) {
    console.error('Notes AI POST Error:', error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Beklenmeyen AI hatası.' },
      { status: 500 }
    );
  }
}
