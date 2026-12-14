// Singularity Life OS — İkinci Beyin & Markdown Notlar Yardımcıları (XSS Korumalı)

import { getTodayTurkeyDate, formatTurkishDisplayDate } from './date-utils';

export interface NoteTemplate {
  id: 'blank' | 'book_summary' | 'journal' | 'project';
  label: string;
  icon: string;
  defaultTitle: string;
  content: string;
}

export const NOTE_TEMPLATES: NoteTemplate[] = [
  {
    id: 'blank',
    label: 'Boş Not',
    icon: '📝',
    defaultTitle: 'Yeni Not',
    content: ''
  },
  {
    id: 'book_summary',
    label: 'Kitap Özeti & Çıkarımlar',
    icon: '📚',
    defaultTitle: 'Kitap Özeti:',
    content: `# Ana Fikir\n- Kitabın temel tezi nedir?\n\n## Öne Çıkan 3 Çıkarım\n1. \n2. \n3. \n\n## Uygulanacak Aksiyonlar\n- [ ] `
  },
  {
    id: 'journal',
    label: 'Günlük Journal',
    icon: '📓',
    defaultTitle: 'Günlük Yansıma',
    content: `# Bugün Neler Oldu?\n\n## Şükran & Kazanımlar\n- \n\n## Yarın İçin Tek Öncelik\n- [ ] `
  },
  {
    id: 'project',
    label: 'Proje Taslağı',
    icon: '🚀',
    defaultTitle: 'Proje Taslağı:',
    content: `# Amaç & Kapsam\n\n## Kilometre Taşları\n- [ ] Faz 1: \n- [ ] Faz 2: \n\n## Riskler & Notlar\n> `
  }
];

export interface SlashCommandItem {
  id: string;
  command: string;
  label: string;
  description: string;
  icon: string;
  keywords: string[];
  getSnippet: () => { text: string; cursorOffset?: number };
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'h1',
    command: 'h1',
    label: 'Başlık 1',
    description: 'Büyük bölüm başlığı (# )',
    icon: 'H1',
    keywords: ['baslik', 'başlık', 'heading', 'h1', 'ana'],
    getSnippet: () => ({ text: '# ' })
  },
  {
    id: 'h2',
    command: 'h2',
    label: 'Başlık 2',
    description: 'Alt bölüm başlığı (## )',
    icon: 'H2',
    keywords: ['baslik', 'başlık', 'alt', 'heading', 'h2'],
    getSnippet: () => ({ text: '## ' })
  },
  {
    id: 'h3',
    command: 'h3',
    label: 'Başlık 3',
    description: 'Küçük alt başlık (### )',
    icon: 'H3',
    keywords: ['baslik', 'başlık', 'heading', 'h3'],
    getSnippet: () => ({ text: '### ' })
  },
  {
    id: 'todo',
    command: 'gorev',
    label: 'Görev Kutusu',
    description: 'Tıklanabilir yapılacak maddesi (- [ ] )',
    icon: '☑️',
    keywords: ['gorev', 'görev', 'todo', 'yapilacak', 'checklist', 'madde'],
    getSnippet: () => ({ text: '- [ ] ' })
  },
  {
    id: 'bullet',
    command: 'liste',
    label: 'Madde Listesi',
    description: 'Noktalı liste (- )',
    icon: '•',
    keywords: ['liste', 'madde', 'bullet', 'ul'],
    getSnippet: () => ({ text: '- ' })
  },
  {
    id: 'ordered',
    command: 'numara',
    label: 'Numaralı Liste',
    description: 'Sıralı liste (1. )',
    icon: '1.',
    keywords: ['numara', 'sirali', 'sıralı', 'ordered', 'ol', 'liste'],
    getSnippet: () => ({ text: '1. ' })
  },
  {
    id: 'quote',
    command: 'alinti',
    label: 'Alıntı',
    description: 'Vurgulu alıntı bloğu (> )',
    icon: '❝',
    keywords: ['alinti', 'alıntı', 'quote', 'soz', 'söz'],
    getSnippet: () => ({ text: '> ' })
  },
  {
    id: 'callout_note',
    command: 'bilgi',
    label: 'Bilgi Kutusu',
    description: 'Önemli not / bilgi çağrı kutusu',
    icon: 'ℹ️',
    keywords: ['bilgi', 'not', 'callout', 'note', 'info'],
    getSnippet: () => ({ text: '> [!NOTE] ' })
  },
  {
    id: 'callout_tip',
    command: 'ipucu',
    label: 'İpucu Kutusu',
    description: 'Pratik çıkarım veya ipucu kutusu',
    icon: '💡',
    keywords: ['ipucu', 'tip', 'fikir', 'callout', 'cikarim'],
    getSnippet: () => ({ text: '> [!TIP] ' })
  },
  {
    id: 'callout_warn',
    command: 'uyari',
    label: 'Uyarı Kutusu',
    description: 'Risk veya dikkat edilmesi gereken nokta',
    icon: '⚠️',
    keywords: ['uyari', 'uyarı', 'warn', 'warning', 'risk', 'dikkat', 'callout'],
    getSnippet: () => ({ text: '> [!WARNING] ' })
  },
  {
    id: 'code',
    command: 'kod',
    label: 'Kod Bloğu',
    description: 'Çok satırlı kod veya formül bloğu',
    icon: '</>',
    keywords: ['kod', 'code', 'blok', 'formul', 'script'],
    getSnippet: () => ({ text: '```\n\n```', cursorOffset: 4 })
  },
  {
    id: 'table',
    command: 'tablo',
    label: 'Tablo',
    description: '2 sütunlu karşılaştırma tablosu',
    icon: '⊞',
    keywords: ['tablo', 'table', 'matris', 'karsilastirma'],
    getSnippet: () => ({
      text: '| Kriter | Değer |\n| --- | --- |\n|  |  |',
      cursorOffset: 34
    })
  },
  {
    id: 'divider',
    command: 'ayrac',
    label: 'Yatay Ayraç',
    description: 'Bölümleri ayıran ince çizgi (---)',
    icon: '—',
    keywords: ['ayrac', 'ayraç', 'cizgi', 'çizgi', 'hr', 'divider'],
    getSnippet: () => ({ text: '---\n' })
  },
  {
    id: 'date',
    command: 'tarih',
    label: 'Bugünün Tarihi',
    description: 'Türkiye saatine göre güncel tarih ekle',
    icon: '📅',
    keywords: ['tarih', 'bugun', 'bugün', 'date', 'today', 'gun'],
    getSnippet: () => {
      const todayIso = getTodayTurkeyDate();
      const readable = formatTurkishDisplayDate(todayIso, false);
      return { text: `**${todayIso}** (${readable}) ` };
    }
  }
];

export function estimateReadingMinutes(content: string): number {
  const words = content
    .trim()
    .split(/\s+/)
    .filter(w => w.length > 0).length;
  return Math.max(1, Math.ceil(words / 200));
}

export interface NoteStats {
  words: number;
  chars: number;
  readingMinutes: number;
  totalTasks: number;
  completedTasks: number;
}

export function computeNoteStats(content: string): NoteStats {
  const trimmed = (content || '').trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const chars = (content || '').length;
  const readingMinutes = Math.max(1, Math.ceil(words / 200));

  let totalTasks = 0;
  let completedTasks = 0;
  const lines = (content || '').split(/\r?\n/);
  for (const line of lines) {
    const match = /^\s*[-*]\s+\[( |x|X)\]\s*/.exec(line);
    if (match) {
      totalTasks += 1;
      if (match[1].toLowerCase() === 'x') {
        completedTasks += 1;
      }
    }
  }

  return {
    words,
    chars,
    readingMinutes,
    totalTasks,
    completedTasks
  };
}

export function extractNoteSnippet(content: string, maxLength: number = 110): string {
  const plain = (content || '')
    .replace(/```[\s\S]*?```/g, ' [kod] ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s*\[!(NOTE|TIP|WARNING)\]\s*/gim, '')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/[*_`>~=-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength)}...`;
}

export function parseTagsJson(tagsJson?: string | null): string[] {
  if (!tagsJson) return [];
  try {
    const arr = JSON.parse(tagsJson);
    if (!Array.isArray(arr)) return [];
    return arr.map(t => String(t).trim()).filter(Boolean);
  } catch {
    return [];
  }
}

export type CalloutVariant = 'info' | 'tip' | 'warning';

export type MarkdownBlock =
  | { type: 'h1' | 'h2' | 'h3'; text: string; lineIndex: number }
  | { type: 'quote'; text: string; lineIndex: number }
  | { type: 'callout'; variant: CalloutVariant; text: string; lineIndex: number }
  | { type: 'checklist'; checked: boolean; text: string; lineIndex: number; indent: number }
  | { type: 'bullet'; text: string; lineIndex: number; indent: number }
  | { type: 'ordered'; number: string; text: string; lineIndex: number; indent: number }
  | { type: 'code'; language: string; code: string; startLine: number }
  | { type: 'table'; headers: string[]; rows: string[][]; startLine: number }
  | { type: 'hr'; lineIndex: number }
  | { type: 'paragraph'; text: string; lineIndex: number }
  | { type: 'spacer' };

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = trimmed
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map(c => c.trim());
  return cells.length > 0 && cells.every(c => /^:?-{3,}:?$/.test(c));
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map(cell => cell.trim());
}

function computeIndentLevel(rawLine: string): number {
  const leading = /^(\s*)/.exec(rawLine)?.[1] || '';
  const spaces = leading.replace(/\t/g, '  ').length;
  return Math.min(4, Math.floor(spaces / 2));
}

/**
 * XSS güvenliği için dangerouslySetInnerHTML kullanmadan Markdown metnini yapısal bloklara ayırır.
 */
export function parseSafeMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = (markdown || '').split(/\r?\n/);
  const blocks: MarkdownBlock[] = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      blocks.push({ type: 'spacer' });
      continue;
    }

    // Fenced code block (```lang ... ```)
    const fenceMatch = /^```([a-zA-Z0-9_-]*)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const language = fenceMatch[1] || '';
      const startLine = i;
      const codeLines: string[] = [];
      let j = i + 1;
      while (j < lines.length && !/^```\s*$/.test(lines[j].trim())) {
        codeLines.push(lines[j]);
        j++;
      }
      blocks.push({
        type: 'code',
        language,
        code: codeLines.join('\n'),
        startLine
      });
      i = j < lines.length ? j : lines.length - 1;
      continue;
    }

    // Markdown table (header + separator + rows)
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
      const headers = splitTableRow(line);
      const rows: string[][] = [];
      const startLine = i;
      let j = i + 2;
      while (j < lines.length && lines[j].trim().includes('|') && lines[j].trim().length > 0) {
        rows.push(splitTableRow(lines[j]));
        j++;
      }
      blocks.push({ type: 'table', headers, rows, startLine });
      i = j - 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr', lineIndex: i });
      continue;
    }

    // Headings
    if (trimmed.startsWith('### ')) {
      blocks.push({ type: 'h3', text: trimmed.slice(4).trim(), lineIndex: i });
      continue;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push({ type: 'h2', text: trimmed.slice(3).trim(), lineIndex: i });
      continue;
    }
    if (trimmed.startsWith('# ')) {
      blocks.push({ type: 'h1', text: trimmed.slice(2).trim(), lineIndex: i });
      continue;
    }

    // Callout (> [!NOTE] / [!TIP] / [!WARNING])
    const calloutMatch = /^>\s*\[!(NOTE|TIP|WARNING)\]\s*(.*)$/i.exec(trimmed);
    if (calloutMatch) {
      const tag = calloutMatch[1].toUpperCase();
      const variant: CalloutVariant = tag === 'WARNING' ? 'warning' : tag === 'TIP' ? 'tip' : 'info';
      blocks.push({ type: 'callout', variant, text: calloutMatch[2].trim(), lineIndex: i });
      continue;
    }

    // Quote
    if (trimmed.startsWith('> ')) {
      blocks.push({ type: 'quote', text: trimmed.slice(2).trim(), lineIndex: i });
      continue;
    }

    // Checklist (- [ ] / - [x] / * [ ])
    const checklistMatch = /^(\s*)[-*]\s+\[( |x|X)\]\s*(.*)$/.exec(rawLine);
    if (checklistMatch) {
      blocks.push({
        type: 'checklist',
        checked: checklistMatch[2].toLowerCase() === 'x',
        text: checklistMatch[3],
        lineIndex: i,
        indent: computeIndentLevel(rawLine)
      });
      continue;
    }

    // Bullet list
    const bulletMatch = /^(\s*)[-*]\s+(.*)$/.exec(rawLine);
    if (bulletMatch) {
      blocks.push({
        type: 'bullet',
        text: bulletMatch[2].trim(),
        lineIndex: i,
        indent: computeIndentLevel(rawLine)
      });
      continue;
    }

    // Ordered list
    const orderedMatch = /^(\s*)(\d+)\.\s+(.*)$/.exec(rawLine);
    if (orderedMatch) {
      blocks.push({
        type: 'ordered',
        number: orderedMatch[2],
        text: orderedMatch[3].trim(),
        lineIndex: i,
        indent: computeIndentLevel(rawLine)
      });
      continue;
    }

    blocks.push({ type: 'paragraph', text: line, lineIndex: i });
  }

  return blocks;
}

export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'strike'; value: string }
  | { type: 'code'; value: string }
  | { type: 'highlight'; value: string }
  | { type: 'link'; label: string; href: string }
  | { type: 'wikilink'; target: string; label: string };

export function isSafeLinkHref(rawHref: string): boolean {
  const trimmed = rawHref.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

/**
 * Satır içi Markdown biçimlerini (kalın, italik, üstü çizili, vurgu, kod, güvenli link, [[wiki-link]]) token listesine çevirir.
 */
export function parseInlineMarkdown(text: string): InlineToken[] {
  if (!text) return [];

  const tokens: InlineToken[] = [];
  const pattern =
    /(`[^`]+`)|(\[\[([^\]|]+?)(?:\|([^\]]+?))?\]\])|(\[([^\]]+)\]\(([^)\s]+)\))|(\*\*([^*]+)\*\*)|(__([^_]+)__)|(~~([^~]+)~~)|(==([^=]+)==)|(\*([^*]+)\*)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }

    if (match[1]) {
      tokens.push({ type: 'code', value: match[1].slice(1, -1) });
    } else if (match[2]) {
      const target = match[3].trim();
      const label = (match[4] || match[3]).trim();
      if (target) {
        tokens.push({ type: 'wikilink', target, label });
      } else {
        tokens.push({ type: 'text', value: match[2] });
      }
    } else if (match[5]) {
      const label = match[6];
      const href = match[7];
      if (isSafeLinkHref(href)) {
        tokens.push({ type: 'link', label, href });
      } else {
        tokens.push({ type: 'text', value: label });
      }
    } else if (match[8]) {
      tokens.push({ type: 'bold', value: match[9] });
    } else if (match[10]) {
      tokens.push({ type: 'bold', value: match[11] });
    } else if (match[12]) {
      tokens.push({ type: 'strike', value: match[13] });
    } else if (match[14]) {
      tokens.push({ type: 'highlight', value: match[15] });
    } else if (match[16]) {
      tokens.push({ type: 'italic', value: match[17] });
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return tokens;
}

/**
 * Verilen satır indeksindeki checklist maddesini [ ] <-> [x] olarak tersine çevirir.
 */
export function toggleChecklistLine(markdown: string, lineIndex: number): string {
  const lines = (markdown || '').split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;

  const target = lines[lineIndex];
  const match = /^(\s*[-*]\s+\[)( |x|X)(\]\s*.*)$/.exec(target);
  if (!match) return markdown;

  const nextMark = match[2].toLowerCase() === 'x' ? ' ' : 'x';
  lines[lineIndex] = `${match[1]}${nextMark}${match[3]}`;
  return lines.join('\n');
}

/**
 * Seçili metni veya imleç konumunu Markdown belirteçleriyle sarar (ör. **kalın**).
 */
export function wrapTextSelection(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  prefix: string,
  suffix: string = prefix,
  placeholder: string = 'metin'
): { nextContent: string; nextCursorStart: number; nextCursorEnd: number } {
  const before = content.slice(0, selectionStart);
  const selected = content.slice(selectionStart, selectionEnd);
  const after = content.slice(selectionEnd);

  const inner = selected || placeholder;
  const nextContent = `${before}${prefix}${inner}${suffix}${after}`;
  const nextCursorStart = before.length + prefix.length;
  const nextCursorEnd = nextCursorStart + inner.length;

  return { nextContent, nextCursorStart, nextCursorEnd };
}

/**
 * İmlecin bulunduğu satırın başına veya imleç konumuna Markdown öneki ekler.
 */
export function insertLinePrefixAtCursor(
  content: string,
  selectionStart: number,
  prefix: string
): { nextContent: string; nextCursorPos: number } {
  const lineStart = content.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const beforeLine = content.slice(0, lineStart);
  const currentLineRest = content.slice(lineStart);
  const nextContent = `${beforeLine}${prefix}${currentLineRest}`;
  const nextCursorPos = selectionStart + prefix.length;
  return { nextContent, nextCursorPos };
}

/**
 * Metnin imleç noktasından geriye doğru aktif bir slash (/) komutu olup olmadığını tespit eder.
 */
export function detectActiveSlashCommand(
  content: string,
  cursorPos: number
): { startIndex: number; query: string } | null {
  const beforeCursor = content.slice(0, cursorPos);
  const lineStart = beforeCursor.lastIndexOf('\n') + 1;
  const currentLineBeforeCursor = beforeCursor.slice(lineStart);
  const match = /(?:^|\s)\/([a-zA-Z0-9çğıöşüÇĞİÖŞÜ_-]*)$/.exec(currentLineBeforeCursor);
  if (!match) return null;

  const slashOffsetInLine = currentLineBeforeCursor.lastIndexOf('/');
  return {
    startIndex: lineStart + slashOffsetInLine,
    query: match[1]
  };
}

/**
 * Dosya adı için Türkçe karakterleri güvenli ASCII slug formatına dönüştürür.
 */
export function slugifyFilename(title: string): string {
  const trMap: Record<string, string> = {
    ç: 'c',
    Ç: 'c',
    ğ: 'g',
    Ğ: 'g',
    ı: 'i',
    İ: 'i',
    ö: 'o',
    Ö: 'o',
    ş: 's',
    Ş: 's',
    ü: 'u',
    Ü: 'u'
  };
  const normalized = (title || 'not')
    .replace(/[çÇğĞıİöÖşŞüÜ]/g, ch => trMap[ch] || ch)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  return normalized || 'singularity-not';
}

/**
 * Tek bir notu YAML frontmatter içeren taşınabilir .md formatına dönüştürür.
 */
export function buildMarkdownExport(note: {
  title: string;
  content: string;
  tags: string[];
  folderName?: string | null;
  updatedAt?: string | null;
}): string {
  const safeTitle = (note.title || 'Başlıksız Not').replace(/"/g, '\\"');
  const lines: string[] = ['---', `title: "${safeTitle}"`];
  if (note.folderName) {
    lines.push(`folder: "${note.folderName.replace(/"/g, '\\"')}"`);
  }
  if (note.tags.length > 0) {
    lines.push(`tags: [${note.tags.map(t => `"${t.replace(/"/g, '\\"')}"`).join(', ')}]`);
  }
  if (note.updatedAt) {
    lines.push(`updated_at: "${note.updatedAt}"`);
  }
  lines.push('---', '');
  lines.push(note.content || '');
  return lines.join('\n');
}

/**
 * İçe aktarılan .md metninden YAML frontmatter (title, tags) veya ilk # Başlık satırını ayrıştırır.
 */
export function parseImportedMarkdown(
  rawText: string,
  fallbackFileName: string = 'İçe Aktarılan Not'
): { title: string; content: string; tags: string[] } {
  const cleanName = fallbackFileName.replace(/\.(md|markdown|txt)$/i, '').trim() || 'İçe Aktarılan Not';
  let body = (rawText || '').replace(/^\uFEFF/, '');
  let title = '';
  let tags: string[] = [];

  const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(body);
  if (fmMatch) {
    const fmBlock = fmMatch[1];
    body = body.slice(fmMatch[0].length);

    const titleLine = /^title:\s*(.+)$/m.exec(fmBlock);
    if (titleLine) {
      title = titleLine[1].trim().replace(/^["']|["']$/g, '');
    }

    const tagsLine = /^tags:\s*\[(.*)\]$/m.exec(fmBlock);
    if (tagsLine) {
      tags = tagsLine[1]
        .split(',')
        .map(t => t.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
    }
  }

  if (!title) {
    const firstH1 = /^#\s+(.+)$/m.exec(body);
    if (firstH1) {
      title = firstH1[1].trim();
    } else {
      title = cleanName;
    }
  }

  return {
    title,
    content: body.trimStart(),
    tags
  };
}

// --- Faz 2: Çift Yönlü [[Wiki-Links]], Backlinks, Günlük Not & Göreve Dönüştürme ---

export function normalizeNoteTitleKey(title: string): string {
  return (title || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('tr-TR');
}

/**
 * Kod bloklarını hariç tutarak bir not içindeki benzersiz [[Wiki-Link]] hedeflerini çıkarır.
 */
export function extractWikiLinks(content: string): string[] {
  if (!content) return [];
  const withoutCode = content
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`]+`/g, '');
  const seen = new Set<string>();
  const results: string[] = [];
  const regex = /\[\[([^\]|]+?)(?:\|[^\]]+?)?\]\]/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(withoutCode)) !== null) {
    const target = match[1].trim();
    const key = normalizeNoteTitleKey(target);
    if (target && !seen.has(key)) {
      seen.add(key);
      results.push(target);
    }
  }
  return results;
}

export interface BacklinkItem {
  noteId: string;
  noteTitle: string;
  snippet: string;
  updatedAt?: string;
}

export interface OutgoingLinkItem {
  target: string;
  targetNoteId: string | null;
  targetNoteTitle: string | null;
}

/**
 * Aktif nota [[Aktif Not Başlığı]] şeklinde referans veren diğer notları ve bağlamsal alıntılarını bulur.
 */
export function computeBacklinks<
  T extends { id: string; title: string; content: string; updated_at?: string }
>(activeNote: T | null, allNotes: T[]): BacklinkItem[] {
  if (!activeNote || !activeNote.title.trim()) return [];
  const activeKey = normalizeNoteTitleKey(activeNote.title);
  if (!activeKey) return [];

  const backlinks: BacklinkItem[] = [];

  for (const candidate of allNotes) {
    if (candidate.id === activeNote.id) continue;
    const links = extractWikiLinks(candidate.content);
    const hasMatch = links.some(link => normalizeNoteTitleKey(link) === activeKey);
    if (!hasMatch) continue;

    // Bağlamsal alıntı: referansın geçtiği ilk satırı yakala
    const lines = (candidate.content || '').split(/\r?\n/);
    let matchedLine = '';
    for (const line of lines) {
      const lineLinks = extractWikiLinks(line);
      if (lineLinks.some(link => normalizeNoteTitleKey(link) === activeKey)) {
        matchedLine = line.trim();
        break;
      }
    }

    backlinks.push({
      noteId: candidate.id,
      noteTitle: candidate.title,
      snippet: extractNoteSnippet(matchedLine || candidate.content, 110),
      updatedAt: candidate.updated_at
    });
  }

  return backlinks;
}

/**
 * Aktif nottaki [[...]] bağlantılarının hangi mevcut notlara karşılık geldiğini çözümler.
 */
export function computeOutgoingLinks<T extends { id: string; title: string }>(
  content: string,
  allNotes: T[],
  activeNoteId?: string | null
): OutgoingLinkItem[] {
  const targets = extractWikiLinks(content);
  if (targets.length === 0) return [];

  const noteByKey = new Map<string, T>();
  for (const note of allNotes) {
    if (note.id === activeNoteId) continue;
    const key = normalizeNoteTitleKey(note.title);
    if (key && !noteByKey.has(key)) {
      noteByKey.set(key, note);
    }
  }

  return targets.map(target => {
    const matched = noteByKey.get(normalizeNoteTitleKey(target));
    return {
      target,
      targetNoteId: matched ? matched.id : null,
      targetNoteTitle: matched ? matched.title : null
    };
  });
}

/**
 * İmleç konumundan geriye doğru kapanmamış bir [[Wiki-Link]] sorgusu olup olmadığını tespit eder.
 */
export function detectActiveWikiLink(
  content: string,
  cursorPos: number
): { startIndex: number; query: string } | null {
  const beforeCursor = content.slice(0, cursorPos);
  const lineStart = beforeCursor.lastIndexOf('\n') + 1;
  const lineBeforeCursor = beforeCursor.slice(lineStart);
  const openIdx = lineBeforeCursor.lastIndexOf('[[');
  if (openIdx === -1) return null;

  const afterOpen = lineBeforeCursor.slice(openIdx + 2);
  if (afterOpen.includes(']]') || afterOpen.includes('\n')) return null;

  return {
    startIndex: lineStart + openIdx,
    query: afterOpen
  };
}

/**
 * Bir checklist satırının zaten /tasks modülüne gönderilip gönderilmediğini kontrol eder.
 */
export function isChecklistAlreadyPromoted(lineText: string): boolean {
  return /\]\(\/tasks(?:\?[^)]*)?\)/.test(lineText || '');
}

/**
 * Görev başlığı olarak kullanılmak üzere checklist metninden Markdown süslemelerini temizler.
 */
export function cleanChecklistTaskTitle(text: string): string {
  return (text || '')
    .replace(/\[([^\]]+)\]\(\/tasks(?:\?[^)]*)?\)/g, '')
    .replace(/\[\[([^\]|]+?)(?:\|([^\]]+?))?\]\]/g, (_, target, alias) => (alias || target).trim())
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Göreve dönüştürülen checklist satırına tıklanabilir [→ Görev](/tasks) bağlantısı ekler.
 */
export function markChecklistLineAsPromoted(
  markdown: string,
  lineIndex: number,
  taskId?: string
): string {
  const lines = (markdown || '').split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  const line = lines[lineIndex];
  if (isChecklistAlreadyPromoted(line)) return markdown;

  const href = taskId ? `/tasks?fromNoteTask=${encodeURIComponent(taskId)}` : '/tasks';
  lines[lineIndex] = `${line.trimEnd()} [→ Görev](${href})`;
  return lines.join('\n');
}

export interface DailyDigestInput {
  todayIso: string;
  displayDate: string;
  pendingTasks: Array<{ title: string; isMit?: boolean }>;
  completedTasksToday: Array<{ title: string }>;
  readingMinutesToday: number;
  pagesReadToday: number;
}

/**
 * Türkiye saatine göre bugünün otomatik Günlük Not başlığını ve başlangıç şablonunu üretir.
 */
export function buildDailyNoteTemplate(input: DailyDigestInput): {
  title: string;
  content: string;
  tags: string[];
} {
  const title = `📅 ${input.todayIso} — Günlük Not`;
  const lines: string[] = [
    `# 📅 ${input.displayDate}`,
    '',
    '## 🎯 Bugünün Odağı & Görevler'
  ];

  if (input.pendingTasks.length > 0) {
    for (const t of input.pendingTasks.slice(0, 8)) {
      lines.push(`- [ ] ${t.isMit ? '**[MIT]** ' : ''}${t.title} [→ Görev](/tasks)`);
    }
  } else {
    lines.push('- [ ] Bugün için en kritik 1 işi belirle');
  }

  if (input.completedTasksToday.length > 0 || input.pagesReadToday > 0) {
    lines.push('', '## 📊 Günün Özeti');
    if (input.completedTasksToday.length > 0) {
      lines.push(`- ✅ Bugün tamamlanan görevler: **${input.completedTasksToday.length}**`);
      for (const ct of input.completedTasksToday.slice(0, 5)) {
        lines.push(`  - [x] ${ct.title}`);
      }
    }
    if (input.pagesReadToday > 0) {
      lines.push(
        `- 📚 Bugün okuma: **${input.pagesReadToday} sayfa** (~${Math.round(input.readingMinutesToday)} dk)`
      );
    }
  }

  lines.push(
    '',
    '## 🧠 Günlük Notlar & Bağlantılar',
    '- ',
    '',
    '## 🌙 Gün Sonu Yansıması',
    '> Bugün öğrendiğim en önemli şey neydi?'
  );

  return {
    title,
    content: lines.join('\n'),
    tags: ['gunluk', input.todayIso]
  };
}

/**
 * Mevcut bir nota eklenebilecek güncel gün içi aktivite özeti bloğunu üretir.
 */
export function buildDailyDigestSection(input: DailyDigestInput): string {
  const lines: string[] = [
    '---',
    `## 🔄 Günün Canlı Özeti (${input.todayIso})`
  ];

  if (input.completedTasksToday.length > 0) {
    lines.push(`- ✅ Tamamlanan görevler (${input.completedTasksToday.length}):`);
    for (const ct of input.completedTasksToday.slice(0, 8)) {
      lines.push(`  - [x] ${ct.title}`);
    }
  } else {
    lines.push('- ✅ Bugün henüz tamamlanan görev kaydı yok.');
  }

  if (input.pendingTasks.length > 0) {
    lines.push(`- 📌 Bekleyen görevler (${input.pendingTasks.length}):`);
    for (const pt of input.pendingTasks.slice(0, 6)) {
      lines.push(`  - [ ] ${pt.isMit ? '**[MIT]** ' : ''}${pt.title}`);
    }
  }

  if (input.pagesReadToday > 0) {
    lines.push(`- 📚 Okuma: **${input.pagesReadToday} sayfa** (~${Math.round(input.readingMinutesToday)} dk)`);
  } else {
    lines.push('- 📚 Bugün henüz okuma oturumu girilmedi.');
  }

  return lines.join('\n');
}
