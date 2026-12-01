export const BOOK_LANGUAGES = [
  'Türkçe',
  'İngilizce',
  'Almanca',
  'Fransızca',
  'İspanyolca',
  'İtalyanca',
  'Rusça',
  'Arapça',
  'Japonca',
  'Diğer'
] as const;

const LANGUAGE_ALIASES: Record<string, string> = {
  tr: 'Türkçe',
  tur: 'Türkçe',
  turkish: 'Türkçe',
  türkçe: 'Türkçe',
  en: 'İngilizce',
  eng: 'İngilizce',
  'en-us': 'İngilizce',
  'en-gb': 'İngilizce',
  english: 'İngilizce',
  ingilizce: 'İngilizce',
  de: 'Almanca',
  deu: 'Almanca',
  ger: 'Almanca',
  german: 'Almanca',
  almanca: 'Almanca',
  fr: 'Fransızca',
  fra: 'Fransızca',
  fre: 'Fransızca',
  french: 'Fransızca',
  fransızca: 'Fransızca',
  es: 'İspanyolca',
  spa: 'İspanyolca',
  spanish: 'İspanyolca',
  ispanyolca: 'İspanyolca',
  it: 'İtalyanca',
  ita: 'İtalyanca',
  italian: 'İtalyanca',
  italyanca: 'İtalyanca',
  ru: 'Rusça',
  rus: 'Rusça',
  russian: 'Rusça',
  rusça: 'Rusça',
  ar: 'Arapça',
  ara: 'Arapça',
  arabic: 'Arapça',
  arapça: 'Arapça',
  ja: 'Japonca',
  jpn: 'Japonca',
  japanese: 'Japonca',
  japonca: 'Japonca',
  other: 'Diğer',
  diğer: 'Diğer',
  diger: 'Diğer'
};

const LANGUAGE_SHORT_CODES: Record<string, string> = {
  Türkçe: 'TR',
  İngilizce: 'EN',
  Almanca: 'DE',
  Fransızca: 'FR',
  İspanyolca: 'ES',
  İtalyanca: 'IT',
  Rusça: 'RU',
  Arapça: 'AR',
  Japonca: 'JP',
  Diğer: 'DİĞER'
};

/**
 * Normalizes ISO language codes or English/Turkish language names to canonical Turkish labels.
 */
export function normalizeBookLanguage(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return 'Türkçe';
  const cleaned = raw.trim();
  if (!cleaned) return 'Türkçe';
  const lower = cleaned.toLocaleLowerCase('tr-TR');
  if (LANGUAGE_ALIASES[lower]) {
    return LANGUAGE_ALIASES[lower];
  }
  // Open Library sometimes returns "/languages/eng"
  const lastSegment = lower.split('/').pop() || '';
  if (LANGUAGE_ALIASES[lastSegment]) {
    return LANGUAGE_ALIASES[lastSegment];
  }
  return cleaned;
}

/**
 * Returns a compact uppercase code (e.g. "EN", "DE") for shelf card badges.
 */
export function getBookLanguageShortCode(language?: string | null): string {
  const normalized = normalizeBookLanguage(language);
  if (LANGUAGE_SHORT_CODES[normalized]) {
    return LANGUAGE_SHORT_CODES[normalized];
  }
  return normalized.slice(0, 2).toLocaleUpperCase('tr-TR');
}
