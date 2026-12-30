import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { isChunkOrDeploySkewError } from '@/lib/error-utils';

describe('isChunkOrDeploySkewError', () => {
  it('minified webpack module lookup (e[a] is not a function) hatasını tespit eder', () => {
    expect(isChunkOrDeploySkewError(new TypeError('e[a] is not a function'))).toBe(true);
    expect(isChunkOrDeploySkewError(new TypeError('t[e] is not a function'))).toBe(true);
  });

  it('Minified React error #306 ve ChunkLoadError hatalarını tespit eder', () => {
    expect(
      isChunkOrDeploySkewError(
        new Error('Minified React error #306; visit https://react.dev/errors/306')
      )
    ).toBe(true);

    const chunkErr = new Error('Loading chunk 6902 failed.');
    chunkErr.name = 'ChunkLoadError';
    expect(isChunkOrDeploySkewError(chunkErr)).toBe(true);

    expect(
      isChunkOrDeploySkewError(
        new Error('Failed to fetch dynamically imported module: https://example.com/_next/static/chunks/123.js')
      )
    ).toBe(true);
  });

  it('normal uygulama hatalarını yanlışlıkla sürüm kayması saymaz', () => {
    expect(isChunkOrDeploySkewError(new Error('Görev kaydedilemedi'))).toBe(false);
    expect(isChunkOrDeploySkewError(new TypeError('Cannot read properties of undefined (reading "id")'))).toBe(false);
    expect(isChunkOrDeploySkewError(new TypeError('items.map is not a function'))).toBe(false);
    expect(isChunkOrDeploySkewError(null)).toBe(false);
  });
});

describe('public/sw.js deployment-skew koruması', () => {
  const swPath = path.resolve(process.cwd(), 'public/sw.js');
  const swSource = fs.readFileSync(swPath, 'utf8');

  it('Next.js chunk ve RSC isteklerini SW önbelleğinden hariç tutar', () => {
    expect(swSource).toContain("url.pathname.startsWith('/_next/')");
    expect(swSource).toContain("url.searchParams.has('_rsc')");
    expect(swSource).toContain("request.headers.get('RSC') === '1'");
  });

  it('korumalı HTML sayfalarını önbelleklemez', () => {
    expect(swSource).not.toContain("'/budget'");
    expect(swSource).not.toContain("'/tasks'");
    expect(swSource).toContain('singularity-cache-v12');
  });
});

describe('global-error.tsx ve WellnessTrackerClient korumaları', () => {
  it('global-error.tsx kök düzeyde sürüm kayması (React #306 / chunk) otomatik yenilemesini barındırır', () => {
    const globalErrorPath = path.resolve(process.cwd(), 'src/app/global-error.tsx');
    const src = fs.readFileSync(globalErrorPath, 'utf8');
    expect(src).toContain('isChunkOrDeploySkewError');
    expect(src).toContain('window.location.reload()');
    expect(src).toContain('<html lang="tr">');
  });

  it('WellnessTrackerClient gereksiz next/dynamic sarmalayıcısı olmadan UnifiedHealthHubClient kullanır', () => {
    const wellnessPath = path.resolve(process.cwd(), 'src/components/wellness/WellnessTrackerClient.tsx');
    const src = fs.readFileSync(wellnessPath, 'utf8');
    expect(src).not.toContain("from 'next/dynamic'");
    expect(src).toContain("from '@/components/health/UnifiedHealthHubClient'");
  });
});
