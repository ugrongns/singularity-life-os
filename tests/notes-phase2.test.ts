import { describe, it, expect } from 'vitest';
import {
  parseInlineMarkdown,
  extractWikiLinks,
  normalizeNoteTitleKey,
  computeBacklinks,
  computeOutgoingLinks,
  detectActiveWikiLink,
  isChecklistAlreadyPromoted,
  cleanChecklistTaskTitle,
  markChecklistLineAsPromoted,
  buildDailyNoteTemplate,
  buildDailyDigestSection
} from '@/lib/notes-utils';

describe('Notlar & İkinci Beyin — Faz 2 (Wiki-Links, Backlinks, Günlük Not, Göreve Dönüştürme)', () => {
  it('[[Wiki-Link]] ve [[Hedef|Alias]] satır içi tokenlarını doğru ayrıştırır', () => {
    const tokens = parseInlineMarkdown('Bkz: [[Bayes Teoremi]] ve [[Makro Likidite|Likidite Notu]]');
    const wikiTokens = tokens.filter(t => t.type === 'wikilink');
    expect(wikiTokens).toEqual([
      { type: 'wikilink', target: 'Bayes Teoremi', label: 'Bayes Teoremi' },
      { type: 'wikilink', target: 'Makro Likidite', label: 'Likidite Notu' }
    ]);
  });

  it('kod bloklarını dışlayarak benzersiz wiki-link hedeflerini çıkarır ve backlinks/outgoing hesaplar', () => {
    const notes = [
      {
        id: 'n1',
        title: 'Bayes Teoremi',
        content: 'Temel olasılık notu. Bkz: [[Yeni Kavram]]',
        updated_at: '2026-12-14T10:00:00.000Z'
      },
      {
        id: 'n2',
        title: 'Backtest Planı',
        content: 'Karar motoru için [[bayes teoremi]] ve ```\n[[KodIcindekiLink]]\n``` kullan.',
        updated_at: '2026-12-14T11:00:00.000Z'
      }
    ];

    expect(extractWikiLinks(notes[1].content)).toEqual(['bayes teoremi']);
    expect(normalizeNoteTitleKey('  İSTANBUL  Notu ')).toBe('istanbul notu');

    const backlinks = computeBacklinks(notes[0], notes);
    expect(backlinks).toHaveLength(1);
    expect(backlinks[0].noteId).toBe('n2');
    expect(backlinks[0].noteTitle).toBe('Backtest Planı');
    expect(backlinks[0].snippet).toContain('Karar motoru');

    const outgoingFromN1 = computeOutgoingLinks(notes[0].content, notes, 'n1');
    expect(outgoingFromN1).toEqual([
      { target: 'Yeni Kavram', targetNoteId: null, targetNoteTitle: null }
    ]);

    const outgoingFromN2 = computeOutgoingLinks(notes[1].content, notes, 'n2');
    expect(outgoingFromN2).toEqual([
      { target: 'bayes teoremi', targetNoteId: 'n1', targetNoteTitle: 'Bayes Teoremi' }
    ]);
  });

  it('imleç konumunda aktif [[ wiki-link sorgusunu doğru algılar', () => {
    expect(detectActiveWikiLink('İlgili: [[Bay', 13)).toEqual({ startIndex: 8, query: 'Bay' });
    expect(detectActiveWikiLink('İlgili: [[', 10)).toEqual({ startIndex: 8, query: '' });
    expect(detectActiveWikiLink('Kapandı: [[Bayes]] devam', 24)).toBeNull();
  });

  it('checklist satırını temiz görev başlığına dönüştürür ve mükerrer gönderimi engeller', () => {
    const rawLine = '**Grafikleri** çiz ve [[Bayes Teoremi|Bayes]] notuna bak';
    expect(cleanChecklistTaskTitle(rawLine)).toBe('Grafikleri çiz ve Bayes notuna bak');
    expect(isChecklistAlreadyPromoted(rawLine)).toBe(false);

    const md = '# Plan\n- [ ] Grafikleri çiz\n- [ ] İkinci adım';
    const promoted = markChecklistLineAsPromoted(md, 1, 'task-123');
    expect(promoted).toContain('- [ ] Grafikleri çiz [→ Görev](/tasks?fromNoteTask=task-123)');
    expect(isChecklistAlreadyPromoted(promoted.split('\n')[1])).toBe(true);

    // İkinci kez çağrıldığında satırı bozmaz / mükerrer link eklemez
    expect(markChecklistLineAsPromoted(promoted, 1, 'task-999')).toBe(promoted);
  });

  it('Günlük Not şablonunu ve canlı özet bloğunu doğru oluşturur', () => {
    const daily = buildDailyNoteTemplate({
      todayIso: '2026-12-14',
      displayDate: '14 Aralık 2026, Pazartesi',
      pendingTasks: [{ title: 'Makro raporu oku', isMit: true }],
      completedTasksToday: [{ title: 'Sabah antrenmanı' }],
      readingMinutesToday: 35,
      pagesReadToday: 28
    });

    expect(daily.title).toBe('📅 2026-12-14 — Günlük Not');
    expect(daily.tags).toEqual(['gunluk', '2026-12-14']);
    expect(daily.content).toContain('**[MIT]** Makro raporu oku');
    expect(daily.content).toContain('28 sayfa');

    const digest = buildDailyDigestSection({
      todayIso: '2026-12-14',
      displayDate: '14 Aralık 2026, Pazartesi',
      pendingTasks: [],
      completedTasksToday: [{ title: 'Test görevi' }],
      readingMinutesToday: 20,
      pagesReadToday: 15
    });
    expect(digest).toContain('Günün Canlı Özeti (2026-12-14)');
    expect(digest).toContain('Test görevi');
    expect(digest).toContain('15 sayfa');
  });
});
