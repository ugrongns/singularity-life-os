import { describe, it, expect } from 'vitest';
import {
  parseGeminiJsonPayload,
  sanitizeNoteAnalysis,
  selectRelevantNotesForVaultQuery,
  sanitizeVaultQaResult,
  prependAiSummaryToNote,
  appendActionItemsToNote,
  appendRelatedLinksToNote,
  mergeTagsInput
} from '@/lib/notes-ai-utils';

describe('Notlar & İkinci Beyin — Faz 3 (AI Onay Kalkanı, Halüsinasyon Koruması & Vault Q&A)', () => {
  it('Gemini JSON yanıtlarını güvenle ayrıştırır ve bozuk çıktıda sahte veri üretmeden null döner', () => {
    const fenced = '```json\n{"summary": "Kısa özet", "action_items": ["Adım 1"]}\n```';
    expect(parseGeminiJsonPayload(fenced)).toEqual({
      summary: 'Kısa özet',
      action_items: ['Adım 1']
    });
    expect(parseGeminiJsonPayload('geçersiz metin')).toBeNull();
  });

  it('sanitizeNoteAnalysis uydurma ilgili notları eler ve mevcut etiketleri tekrar önermez', () => {
    const existingNotes = [
      { id: 'n-1', title: 'Bayes Teoremi' },
      { id: 'n-2', title: 'Likidite ve Makro' }
    ];

    const result = sanitizeNoteAnalysis(
      {
        summary: 'Bu not olasılık ve piyasa likiditesi ilişkisini inceliyor.',
        action_items: ['- [ ] Backtest kurallarını yaz', 'Backtest kurallarını yaz', 'Grafik şablonu hazırla'],
        suggested_tags: ['#trade', 'makro', 'Olasılık'],
        related_notes: [
          { note_id: 'n-1', title: 'Bayes Teoremi', reason: 'Olasılık temeli' },
          { note_id: 'uydurma-id', title: 'Var Olmayan Not', reason: 'Halüsinasyon' }
        ]
      },
      existingNotes,
      ['trade']
    );

    expect(result).not.toBeNull();
    expect(result?.actionItems).toEqual(['Backtest kurallarını yaz', 'Grafik şablonu hazırla']);
    expect(result?.suggestedTags).toEqual(['makro', 'olasılık']);
    expect(result?.relatedNotes).toEqual([
      { noteId: 'n-1', title: 'Bayes Teoremi', reason: 'Olasılık temeli' }
    ]);
  });

  it('selectRelevantNotesForVaultQuery Türkçe soruya en ilgili notları önceliklendirir ve halüsinasyon citation engeller', () => {
    const notes = [
      { id: 'n1', title: 'Ev İşleri', content: 'Haftalık temizlik planı', tags: ['ev'] },
      { id: 'n2', title: 'Bayes Teoremi', content: 'Koşullu olasılık ve likidite etkisi', tags: ['makro', 'trade'] },
      { id: 'n3', title: 'Kişisel Bakım', content: 'Günlük rutin', tags: ['rutin'] }
    ];

    const selected = selectRelevantNotesForVaultQuery('Bayes teoremi ve likidite hakkında neler yazdım?', notes, {
      maxNotes: 2
    });
    expect(selected[0].id).toBe('n2');

    const qa = sanitizeVaultQaResult(
      {
        answer: 'Bayes Teoremi notunuzda koşullu olasılık ve likidite ilişkisi geçiyor.',
        citations: [
          { note_id: 'n2', title: 'Bayes Teoremi', excerpt: 'Koşullu olasılık ve likidite etkisi' },
          { note_id: 'sahte-99', title: 'Sahte Not', excerpt: 'Uydurma' }
        ]
      },
      selected
    );

    expect(qa?.citations).toHaveLength(1);
    expect(qa?.citations[0].noteId).toBe('n2');
  });

  it('onaylı AI çıktısı uygulama yardımcıları mükerrer özet/bağlantı/etiket oluşturmaz', () => {
    const base = '# Plan\n- Mevcut madde';
    const withSummary = prependAiSummaryToNote(base, 'İlk özet.');
    expect(withSummary.startsWith('> [!NOTE] **AI Özeti:** İlk özet.')).toBe(true);

    // Tekrar çağrıldığında eski özeti günceller, ikinci özet bloğu açmaz
    const updatedSummary = prependAiSummaryToNote(withSummary, 'Güncel özet.');
    expect(updatedSummary.match(/\*\*AI Özeti:\*\*/g)?.length).toBe(1);
    expect(updatedSummary).toContain('Güncel özet.');

    const withActions = appendActionItemsToNote(updatedSummary, ['Aksiyon 1', 'Aksiyon 2']);
    expect(withActions).toContain('- [ ] Aksiyon 1');

    const withLinks = appendRelatedLinksToNote(withActions, ['Bayes Teoremi', 'Makro']);
    const withDuplicateLinks = appendRelatedLinksToNote(withLinks, ['Bayes Teoremi']);
    expect(withDuplicateLinks).toBe(withLinks);

    expect(mergeTagsInput('trade, makro', ['Makro', '#risk', 'backtest'])).toBe('trade, makro, risk, backtest');
  });
});
