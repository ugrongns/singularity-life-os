import { describe, it, expect } from 'vitest';
import {
  parseSafeMarkdownBlocks,
  parseInlineMarkdown,
  isSafeLinkHref,
  toggleChecklistLine,
  wrapTextSelection,
  insertLinePrefixAtCursor,
  detectActiveSlashCommand,
  slugifyFilename,
  buildMarkdownExport,
  parseImportedMarkdown,
  computeNoteStats,
  SLASH_COMMANDS
} from '@/lib/notes-utils';

describe('Notlar & İkinci Beyin — Faz 1 Yardımcıları', () => {
  it('kod blokları, tablolar, callout, numaralı liste, yatay çizgi ve girintili checklist ayrıştırır', () => {
    const md = [
      '# Başlık',
      '> [!WARNING] Likidite riski yüksek',
      '1. İlk adım',
      '  - [ ] Alt görev',
      '---',
      '```ts',
      'const rMultiple = 2.5;',
      '```',
      '| Varlık | Korelasyon |',
      '| --- | --- |',
      '| Altın | +0.65 |'
    ].join('\n');

    const blocks = parseSafeMarkdownBlocks(md);
    expect(blocks.map(b => b.type)).toEqual([
      'h1',
      'callout',
      'ordered',
      'checklist',
      'hr',
      'code',
      'table'
    ]);

    const callout = blocks[1];
    if (callout.type === 'callout') {
      expect(callout.variant).toBe('warning');
      expect(callout.text).toBe('Likidite riski yüksek');
    }

    const checklist = blocks[3];
    if (checklist.type === 'checklist') {
      expect(checklist.checked).toBe(false);
      expect(checklist.indent).toBe(1);
      expect(checklist.lineIndex).toBe(3);
    }

    const code = blocks[5];
    if (code.type === 'code') {
      expect(code.language).toBe('ts');
      expect(code.code).toBe('const rMultiple = 2.5;');
    }

    const table = blocks[6];
    if (table.type === 'table') {
      expect(table.headers).toEqual(['Varlık', 'Korelasyon']);
      expect(table.rows).toEqual([['Altın', '+0.65']]);
    }
  });

  it('satır içi biçimleri ayrıştırır ve javascript: gibi güvensiz URL linklerini engeller', () => {
    const tokens = parseInlineMarkdown(
      'Bu **kalın**, *italik*, `kod`, ~~eski~~, ==önemli==, [güvenli](https://example.com) ve [tehlikeli](javascript:alert(1))'
    );

    expect(tokens.some(t => t.type === 'bold' && t.value === 'kalın')).toBe(true);
    expect(tokens.some(t => t.type === 'italic' && t.value === 'italik')).toBe(true);
    expect(tokens.some(t => t.type === 'code' && t.value === 'kod')).toBe(true);
    expect(tokens.some(t => t.type === 'strike' && t.value === 'eski')).toBe(true);
    expect(tokens.some(t => t.type === 'highlight' && t.value === 'önemli')).toBe(true);
    expect(tokens.some(t => t.type === 'link' && t.href === 'https://example.com')).toBe(true);
    expect(tokens.some(t => t.type === 'link' && t.href.startsWith('javascript:'))).toBe(false);

    expect(isSafeLinkHref('https://singularity-life-os.vercel.app')).toBe(true);
    expect(isSafeLinkHref('/notes')).toBe(true);
    expect(isSafeLinkHref('//evil.com')).toBe(false);
    expect(isSafeLinkHref('javascript:alert(1)')).toBe(false);
  });

  it('toggleChecklistLine yalnızca hedeflenen satırdaki kutucuğu tersine çevirir', () => {
    const md = '# Plan\n- [ ] Grafikleri çiz\n  - [x] Risk oranını kontrol et';
    const toggled1 = toggleChecklistLine(md, 1);
    expect(toggled1).toBe('# Plan\n- [x] Grafikleri çiz\n  - [x] Risk oranını kontrol et');

    const toggled2 = toggleChecklistLine(toggled1, 2);
    expect(toggled2).toBe('# Plan\n- [x] Grafikleri çiz\n  - [ ] Risk oranını kontrol et');

    // Checklist olmayan satırda değişiklik yapmaz
    expect(toggleChecklistLine(md, 0)).toBe(md);
  });

  it('seçili metni sarar, satır öneki ekler ve aktif slash komutunu tespit eder', () => {
    const wrapped = wrapTextSelection('Merhaba dünya', 8, 13, '**', '**');
    expect(wrapped.nextContent).toBe('Merhaba **dünya**');
    expect(wrapped.nextCursorStart).toBe(10);
    expect(wrapped.nextCursorEnd).toBe(15);

    const prefixed = insertLinePrefixAtCursor('İlk satır\nİkinci satır', 14, '- [ ] ');
    expect(prefixed.nextContent).toBe('İlk satır\n- [ ] İkinci satır');

    expect(detectActiveSlashCommand('/tab', 4)).toEqual({ startIndex: 0, query: 'tab' });
    expect(detectActiveSlashCommand('Not satırı /gor', 15)).toEqual({ startIndex: 11, query: 'gor' });
    expect(detectActiveSlashCommand('https://site.com/path', 21)).toBeNull();
    expect(SLASH_COMMANDS.length).toBeGreaterThanOrEqual(10);
  });

  it('.md dışa aktarma, içe aktarma, slugify ve istatistik hesaplamalarını doğru yapar', () => {
    expect(slugifyFilename('Kitap Özeti: Çıkarımlar & Şablonlar')).toBe('kitap-ozeti-cikarimlar-sablonlar');

    const exported = buildMarkdownExport({
      title: 'Makro Notu',
      content: '# Ana Fikir\n- [x] Tamam\n- [ ] Bekliyor',
      tags: ['makro', 'trade'],
      folderName: 'Analizler',
      updatedAt: '2026-12-14T10:00:00.000Z'
    });
    expect(exported).toContain('title: "Makro Notu"');
    expect(exported).toContain('tags: ["makro", "trade"]');

    const imported = parseImportedMarkdown(exported, 'fallback.md');
    expect(imported.title).toBe('Makro Notu');
    expect(imported.tags).toEqual(['makro', 'trade']);
    expect(imported.content).toContain('# Ana Fikir');

    const importedFromH1 = parseImportedMarkdown('# Bayes Teoremi\nDetaylar', 'not.md');
    expect(importedFromH1.title).toBe('Bayes Teoremi');

    const stats = computeNoteStats('# Başlık\n- [x] A\n- [ ] B\n- [x] C');
    expect(stats.totalTasks).toBe(3);
    expect(stats.completedTasks).toBe(2);
    expect(stats.words).toBeGreaterThan(0);
  });
});
