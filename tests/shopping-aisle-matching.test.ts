import { describe, it, expect } from 'vitest';
import {
  inferShoppingAisle,
  parseQuickShoppingItem,
  SHOPPING_AISLE_OPTIONS,
  SHOPPING_AISLE_ICONS,
} from '@/lib/shopping-utils';

describe('Market Hızlı Ürün Ekleme ve Reyon Eşleştirme', () => {
  it('Türkçe I/ı dönüşümünü doğru yaparak büyük I ile başlayan ürünleri doğru reyona atar', () => {
    expect(inferShoppingAisle('Ispanak')).toBe('Manav');
    expect(inferShoppingAisle('Ihlamur')).toBe('Aktariye');
    expect(inferShoppingAisle('Islak mendil')).toBe('Kişisel Bakım');
  });

  it('eksik sebze, aktariye ve temel gıda ürünlerini doğru reyonlara eşleştirir', () => {
    expect(inferShoppingAisle('Patlıcan')).toBe('Manav');
    expect(inferShoppingAisle('Kabak')).toBe('Manav');
    expect(inferShoppingAisle('Roka')).toBe('Manav');
    expect(inferShoppingAisle('Çörekotu')).toBe('Aktariye');
    expect(inferShoppingAisle('Pirinç')).toBe('Temel Gıda');
    expect(inferShoppingAisle('Glutensiz un')).toBe('Temel Gıda');
  });

  it('Temel Gıda reyonu seçenek ve ikon haritasında yer alır', () => {
    expect(SHOPPING_AISLE_OPTIONS).toContain('Temel Gıda');
    expect(SHOPPING_AISLE_ICONS['Temel Gıda']).toBeTruthy();
  });

  it('parseQuickShoppingItem miktar, birim ve reyonu birlikte ayrıştırır', () => {
    expect(parseQuickShoppingItem('Ispanak 5 demet')).toEqual({
      name: 'Ispanak',
      quantity: '5',
      unit: 'demet',
      category: 'Manav',
    });
    expect(parseQuickShoppingItem('Glutensiz un 1 kg')).toEqual({
      name: 'Glutensiz un',
      quantity: '1',
      unit: 'kg',
      category: 'Temel Gıda',
    });
    expect(parseQuickShoppingItem('Çörekotu 1 paket')).toEqual({
      name: 'Çörekotu',
      quantity: '1',
      unit: 'paket',
      category: 'Aktariye',
    });
  });
});
