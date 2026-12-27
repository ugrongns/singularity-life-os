import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Kütüphane & Barkod Kesintisiz Geçişi', () => {
  it('LiveBarcodeScannerModal Başlık/Yazar Ara, Mağaza Linki, Kapaktan AI Oku ve yerel BarcodeDetector önceliğini içerir', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../src/components/modals/LiveBarcodeScannerModal.tsx'),
      'utf8'
    );
    expect(src).toContain("'BarcodeDetector' in window");
    expect(src).toContain('onSearchByTitle');
    expect(src).toContain('onFetchStoreLink');
    expect(src).toContain('onCaptureCoverAI');
    expect(src).toContain('Başlık / Yazar Ara');
    expect(src).toContain('Mağaza Linki');
    expect(src).toContain('Kapaktan AI Oku');
  });

  it('AddBookModal ve AddToBuyModal kesintisiz geçiş callbacklerini LiveBarcodeScannerModal bileşenine bağlar', () => {
    const addBookSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/components/modals/AddBookModal.tsx'),
      'utf8'
    );
    const addToBuySrc = fs.readFileSync(
      path.resolve(__dirname, '../src/components/modals/AddToBuyModal.tsx'),
      'utf8'
    );
    expect(addBookSrc).toContain('onSearchByTitle=');
    expect(addBookSrc).toContain('onCaptureCoverAI=');
    expect(addToBuySrc).toContain('onFetchStoreLink=');
  });
});
