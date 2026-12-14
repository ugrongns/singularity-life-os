import { describe, it, expect } from 'vitest';
import { buildPrintableNoteHtml, escapeHtml } from '@/lib/notes-pdf-export';

describe('Notlar — Tek Not A4 PDF Çıktısı (XSS Korumalı)', () => {
  it('tüm zengin Markdown bloklarını, Türkçe karakterleri ve meta bilgileri A4 HTML olarak üretir', () => {
    const html = buildPrintableNoteHtml({
      title: 'Kitap Özeti: Bayes & Likidite',
      content: [
        '# Ana Fikir',
        '> [!TIP] Koşullu olasılık güncellemesi önemlidir.',
        '- [x] İlk aşama tamamlandı',
        '- [ ] Grafikleri çiz [[Backtest Planı]]',
        '**Kalın** ve `kod` ve [Kaynak](https://example.com)',
        '```ts',
        'const p = 0.72;',
        '```',
        '| Varlık | Skor |',
        '| --- | --- |',
        '| Altın | 8.5 |'
      ].join('\n'),
      tags: ['makro', 'olasılık'],
      folderName: 'Analizler',
      updatedAt: '2026-12-14T12:00:00.000Z',
      linkedBookTitle: 'The Signal and the Noise',
      linkedTaskTitle: 'Haftalık backtest'
    });

    expect(html).toContain('<title>kitap-ozeti-bayes-likidite</title>');
    expect(html).toContain('size: A4');
    expect(html).toContain('Kitap Özeti: Bayes &amp; Likidite');
    expect(html).toContain('📁 Analizler');
    expect(html).toContain('#makro');
    expect(html).toContain('#olasılık');
    expect(html).toContain('📚 The Signal and the Noise');
    expect(html).toContain('✅ Haftalık backtest');
    expect(html).toContain('callout-tip');
    expect(html).toContain('is-checked');
    expect(html).toContain('class="wiki-pill">Backtest Planı</span>');
    expect(html).toContain('<strong>Kalın</strong>');
    expect(html).toContain('<table>');
    expect(html).toContain('const p = 0.72;');
  });

  it('script enjeksiyonunu ve javascript: bağlantıları güvenle etkisizleştirir', () => {
    const html = buildPrintableNoteHtml({
      title: '<script>alert(1)</script> Güvenli Başlık',
      content: 'Metin <img src=x onerror=alert(1)> ve [tıkla](javascript:alert(2))',
      tags: ['<b>xss</b>']
    });

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(escapeHtml(`"a" & 'b'`)).toBe('&quot;a&quot; &amp; &#39;b&#39;');
  });
});
