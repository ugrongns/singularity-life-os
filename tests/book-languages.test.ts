import { describe, it, expect } from 'vitest';
import { BOOK_LANGUAGES, normalizeBookLanguage, getBookLanguageShortCode } from '@/lib/book-languages';

describe('book-languages helpers', () => {
  it('normalizes ISO and English/Turkish language strings to canonical Turkish labels', () => {
    expect(normalizeBookLanguage(undefined)).toBe('Türkçe');
    expect(normalizeBookLanguage('')).toBe('Türkçe');
    expect(normalizeBookLanguage('tr')).toBe('Türkçe');
    expect(normalizeBookLanguage('en')).toBe('İngilizce');
    expect(normalizeBookLanguage('en-US')).toBe('İngilizce');
    expect(normalizeBookLanguage('/languages/eng')).toBe('İngilizce');
    expect(normalizeBookLanguage('German')).toBe('Almanca');
    expect(normalizeBookLanguage('fr')).toBe('Fransızca');
    expect(normalizeBookLanguage('Portekizce')).toBe('Portekizce');
  });

  it('returns compact short codes for shelf badges', () => {
    expect(getBookLanguageShortCode('Türkçe')).toBe('TR');
    expect(getBookLanguageShortCode('İngilizce')).toBe('EN');
    expect(getBookLanguageShortCode('de')).toBe('DE');
    expect(getBookLanguageShortCode('Portekizce')).toBe('PO');
  });

  it('exposes standard Turkish-first curated language options', () => {
    expect(BOOK_LANGUAGES[0]).toBe('Türkçe');
    expect(BOOK_LANGUAGES).toContain('İngilizce');
    expect(BOOK_LANGUAGES).toContain('Diğer');
  });
});
