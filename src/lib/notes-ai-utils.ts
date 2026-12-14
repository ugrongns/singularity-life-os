// Singularity Life OS — İkinci Beyin AI Yardımcıları (Onay Kalkanı & Halüsinasyon Koruması)

import { normalizeNoteTitleKey, extractNoteSnippet, extractWikiLinks } from './notes-utils';

export interface NoteRelatedSuggestion {
  noteId: string;
  title: string;
  reason: string;
}

export interface NoteAnalysisResult {
  summary: string;
  actionItems: string[];
  suggestedTags: string[];
  relatedNotes: NoteRelatedSuggestion[];
}

export interface VaultCitation {
  noteId: string;
  title: string;
  excerpt: string;
}

export interface VaultQaResult {
  answer: string;
  citations: VaultCitation[];
}

export interface VaultCandidateNote {
  id: string;
  title: string;
  content: string;
  tags: string[];
  updated_at?: string;
}

const TURKISH_STOPWORDS = new Set([
  've',
  'veya',
  'ile',
  'icin',
  'için',
  'bir',
  'bu',
  'su',
  'şu',
  'ne',
  'neler',
  'nasil',
  'nasıl',
  'neden',
  'hangi',
  'hakkinda',
  'hakkında',
  'olan',
  'olarak',
  'gibi',
  'daha',
  'cok',
  'çok',
  'ben',
  'benim',
  'not',
  'notlar',
  'notlarim',
  'notlarım',
  'notlarimda',
  'notlarımda',
  'var',
  'yok',
  'mi',
  'mı',
  'mu',
  'mü',
  'de',
  'da',
  'ki',
  'ya'
]);

export function normalizeTurkishSearchText(text: string): string {
  return (text || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/i̇/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractQueryTerms(question: string): string[] {
  const normalized = normalizeTurkishSearchText(question);
  if (!normalized) return [];
  const unique = new Set<string>();
  for (const token of normalized.split(' ')) {
    if (token.length >= 2 && !TURKISH_STOPWORDS.has(token)) {
      unique.add(token);
    }
  }
  return Array.from(unique);
}

/**
 * Gemini çıktısındaki olası markdown kod bloğunu ayıklayıp güvenli biçimde JSON ayrıştırır.
 * Geçersizse sahte veri üretmez, null döner.
 */
export function parseGeminiJsonPayload(rawText: string): unknown | null {
  if (!rawText || typeof rawText !== 'string') return null;
  let cleaned = rawText.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(cleaned);
  if (fenced) {
    cleaned = fenced[1].trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

/**
 * AI analiz çıktısını doğrular; yalnızca kullanıcının gerçekten sahip olduğu notlara
 * yapılan ilişkili not önerilerini geçirir (halüsinasyon koruması).
 */
export function sanitizeNoteAnalysis(
  raw: unknown,
  existingNotes: Array<{ id: string; title: string }>,
  currentTags: string[] = []
): NoteAnalysisResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const summary = typeof obj.summary === 'string' ? obj.summary.trim() : '';

  const rawActions = Array.isArray(obj.action_items)
    ? obj.action_items
    : Array.isArray(obj.actionItems)
      ? obj.actionItems
      : [];
  const seenActions = new Set<string>();
  const actionItems: string[] = [];
  for (const item of rawActions) {
    const text = typeof item === 'string' ? item.trim().replace(/^[-*•]\s*(\[[ xX]\]\s*)?/, '') : '';
    const key = normalizeNoteTitleKey(text);
    if (text && text.length >= 3 && !seenActions.has(key)) {
      seenActions.add(key);
      actionItems.push(text.slice(0, 180));
      if (actionItems.length >= 8) break;
    }
  }

  const currentTagKeys = new Set(currentTags.map(t => normalizeNoteTitleKey(t)));
  const rawTags = Array.isArray(obj.suggested_tags)
    ? obj.suggested_tags
    : Array.isArray(obj.suggestedTags)
      ? obj.suggestedTags
      : [];
  const seenTags = new Set<string>();
  const suggestedTags: string[] = [];
  for (const t of rawTags) {
    const clean = typeof t === 'string' ? t.trim().replace(/^#+/, '').toLocaleLowerCase('tr-TR') : '';
    const key = normalizeNoteTitleKey(clean);
    if (clean && clean.length >= 2 && !currentTagKeys.has(key) && !seenTags.has(key)) {
      seenTags.add(key);
      suggestedTags.push(clean.slice(0, 32));
      if (suggestedTags.length >= 6) break;
    }
  }

  const noteById = new Map<string, { id: string; title: string }>();
  const noteByTitleKey = new Map<string, { id: string; title: string }>();
  for (const n of existingNotes) {
    noteById.set(n.id, n);
    const k = normalizeNoteTitleKey(n.title);
    if (k && !noteByTitleKey.has(k)) {
      noteByTitleKey.set(k, n);
    }
  }

  const rawRelated = Array.isArray(obj.related_notes)
    ? obj.related_notes
    : Array.isArray(obj.relatedNotes)
      ? obj.relatedNotes
      : [];
  const seenRelatedIds = new Set<string>();
  const relatedNotes: NoteRelatedSuggestion[] = [];
  for (const r of rawRelated) {
    if (!r || typeof r !== 'object') continue;
    const rec = r as Record<string, unknown>;
    const rawId = typeof rec.note_id === 'string' ? rec.note_id.trim() : typeof rec.noteId === 'string' ? rec.noteId.trim() : '';
    const rawTitle = typeof rec.title === 'string' ? rec.title.trim() : '';
    const reason = typeof rec.reason === 'string' ? rec.reason.trim().slice(0, 140) : 'İlgili konu';

    const matched = (rawId && noteById.get(rawId)) || (rawTitle && noteByTitleKey.get(normalizeNoteTitleKey(rawTitle))) || null;
    if (matched && !seenRelatedIds.has(matched.id)) {
      seenRelatedIds.add(matched.id);
      relatedNotes.push({
        noteId: matched.id,
        title: matched.title,
        reason: reason || 'İlgili konu'
      });
      if (relatedNotes.length >= 5) break;
    }
  }

  if (!summary && actionItems.length === 0 && suggestedTags.length === 0 && relatedNotes.length === 0) {
    return null;
  }

  return {
    summary,
    actionItems,
    suggestedTags,
    relatedNotes
  };
}

/**
 * Soruya en ilgili notları Türkçe anahtar kelime + başlık/etiket ağırlığıyla seçer ve token bütçesinde tutar.
 */
export function selectRelevantNotesForVaultQuery(
  question: string,
  allNotes: VaultCandidateNote[],
  options?: { maxNotes?: number; maxTotalChars?: number }
): VaultCandidateNote[] {
  const maxNotes = options?.maxNotes ?? 16;
  const maxTotalChars = options?.maxTotalChars ?? 22000;
  const terms = extractQueryTerms(question);

  const scored = allNotes.map((note, idx) => {
    const titleNorm = normalizeTurkishSearchText(note.title);
    const tagsNorm = normalizeTurkishSearchText(note.tags.join(' '));
    const contentNorm = normalizeTurkishSearchText(note.content);

    let score = 0;
    for (const term of terms) {
      if (titleNorm.includes(term)) score += 6;
      if (tagsNorm.includes(term)) score += 4;
      if (contentNorm.includes(term)) score += 2;
    }

    // Güncellik için küçük tie-breaker (allNotes updated_at desc gelir)
    const recencyBonus = Math.max(0, 1 - idx * 0.01);
    return { note, score: score + (score > 0 ? recencyBonus : 0), hasKeywordMatch: score > 0 };
  });

  scored.sort((a, b) => b.score - a.score);

  const matched = scored.filter(s => s.hasKeywordMatch).map(s => s.note);
  // Eğer kelime eşleşmesi azsa anlamsal sorular için en güncel notları da bağlama ekle
  const fallbackPool = scored.filter(s => !s.hasKeywordMatch).map(s => s.note);
  const ordered = [...matched, ...fallbackPool];

  const selected: VaultCandidateNote[] = [];
  let charBudget = 0;

  for (const note of ordered) {
    if (selected.length >= maxNotes) break;
    const truncatedContent = (note.content || '').slice(0, 2400);
    const cost = note.title.length + truncatedContent.length + 120;
    if (selected.length > 0 && charBudget + cost > maxTotalChars) {
      continue;
    }
    selected.push({ ...note, content: truncatedContent });
    charBudget += cost;
  }

  return selected;
}

/**
 * Vault Q&A yanıtını doğrular; yalnızca gerçekten bağlamdaki not ID'lerini kaynak olarak kabul eder.
 */
export function sanitizeVaultQaResult(
  raw: unknown,
  candidateNotes: VaultCandidateNote[]
): VaultQaResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const answer = typeof obj.answer === 'string' ? obj.answer.trim() : '';
  if (!answer) return null;

  const noteById = new Map<string, VaultCandidateNote>();
  const noteByTitleKey = new Map<string, VaultCandidateNote>();
  for (const n of candidateNotes) {
    noteById.set(n.id, n);
    const k = normalizeNoteTitleKey(n.title);
    if (k && !noteByTitleKey.has(k)) {
      noteByTitleKey.set(k, n);
    }
  }

  const rawCitations = Array.isArray(obj.citations) ? obj.citations : [];
  const seenIds = new Set<string>();
  const citations: VaultCitation[] = [];

  for (const c of rawCitations) {
    if (!c || typeof c !== 'object') continue;
    const rec = c as Record<string, unknown>;
    const rawId = typeof rec.note_id === 'string' ? rec.note_id.trim() : typeof rec.noteId === 'string' ? rec.noteId.trim() : '';
    const rawTitle = typeof rec.title === 'string' ? rec.title.trim() : '';
    const rawExcerpt = typeof rec.excerpt === 'string' ? rec.excerpt.trim() : '';

    const matched = (rawId && noteById.get(rawId)) || (rawTitle && noteByTitleKey.get(normalizeNoteTitleKey(rawTitle))) || null;
    if (matched && !seenIds.has(matched.id)) {
      seenIds.add(matched.id);
      citations.push({
        noteId: matched.id,
        title: matched.title,
        excerpt: rawExcerpt ? rawExcerpt.slice(0, 160) : extractNoteSnippet(matched.content, 120)
      });
      if (citations.length >= 6) break;
    }
  }

  return { answer, citations };
}

/**
 * Kullanıcı onayladığında AI özetini notun başına (varsa önceki AI özetini güncelleyerek) ekler.
 */
export function prependAiSummaryToNote(content: string, summary: string): string {
  const cleanSummary = (summary || '').replace(/\r?\n+/g, ' ').trim();
  if (!cleanSummary) return content;

  const summaryLine = `> [!NOTE] **AI Özeti:** ${cleanSummary}`;
  const existingPattern = /^> \[!NOTE\] \*\*AI Özeti:\*\*.*(?:\r?\n)?/m;
  if (existingPattern.test(content)) {
    return content.replace(existingPattern, `${summaryLine}\n`);
  }
  const trimmedStart = (content || '').trimStart();
  return trimmedStart ? `${summaryLine}\n\n${trimmedStart}` : `${summaryLine}\n`;
}

/**
 * Kullanıcı onayladığında seçili aksiyon maddelerini notun sonuna checklist olarak ekler.
 */
export function appendActionItemsToNote(content: string, items: string[]): string {
  const cleanItems = items.map(i => i.trim()).filter(Boolean);
  if (cleanItems.length === 0) return content;

  const block = ['## ✅ Çıkarılan Aksiyonlar', ...cleanItems.map(item => `- [ ] ${item}`)].join('\n');
  const trimmedEnd = (content || '').trimEnd();
  return trimmedEnd ? `${trimmedEnd}\n\n${block}\n` : `${block}\n`;
}

/**
 * Kullanıcı onayladığında seçili ilgili not başlıklarını notta henüz yoksa [[Wiki-Link]] olarak ekler.
 */
export function appendRelatedLinksToNote(content: string, titles: string[]): string {
  const existingKeys = new Set(extractWikiLinks(content).map(normalizeNoteTitleKey));
  const toAdd: string[] = [];
  for (const rawTitle of titles) {
    const clean = rawTitle.trim();
    const key = normalizeNoteTitleKey(clean);
    if (clean && !existingKeys.has(key)) {
      existingKeys.add(key);
      toAdd.push(`[[${clean}]]`);
    }
  }
  if (toAdd.length === 0) return content;

  const section = `## 🔗 İlgili Notlar\n- ${toAdd.join(' • ')}`;
  const trimmedEnd = (content || '').trimEnd();
  return trimmedEnd ? `${trimmedEnd}\n\n${section}\n` : `${section}\n`;
}

/**
 * Mevcut virgüllü etiket metnine onaylanan yeni etiketleri mükerrersiz birleştirir.
 */
export function mergeTagsInput(currentTagsInput: string, addedTags: string[]): string {
  const existing = (currentTagsInput || '')
    .split(',')
    .map(t => t.trim())
    .filter(Boolean);
  const seen = new Set(existing.map(normalizeNoteTitleKey));
  const merged = [...existing];

  for (const raw of addedTags) {
    const clean = raw.trim().replace(/^#+/, '');
    const key = normalizeNoteTitleKey(clean);
    if (clean && !seen.has(key)) {
      seen.add(key);
      merged.push(clean);
    }
  }
  return merged.join(', ');
}
