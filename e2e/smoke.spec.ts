import { test, expect, type Page } from '@playwright/test';

function attachRuntimeErrorListeners(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Oturumsuz korumalı sayfa ziyaretlerinde beklenen 401 ağ mesajlarını dışla
      if (!text.includes('401') && !text.includes('Unauthorized')) {
        consoleErrors.push(text);
      }
    }
  });

  return { pageErrors, consoleErrors };
}

test.describe('Singularity Life OS — Canlı UI & E2E Smoke Testleri', () => {
  test('1. Kamu ve kimlik sayfaları (/, /auth/login, /auth/register) hatasız yüklenir', async ({ page }) => {
    const { pageErrors, consoleErrors } = attachRuntimeErrorListeners(page);

    // Giriş sayfasında şifre alanı görünür olmalı
    const loginRes = await page.goto('/auth/login', { waitUntil: 'domcontentloaded' });
    expect(loginRes?.status(), '/auth/login HTTP durumu').toBeLessThan(400);
    await expect(page.locator('input[type="password"]').first()).toBeVisible();

    // Ana sayfa (landing) ve kayıt sayfası hatasız açılmalı
    const homeRes = await page.goto('/', { waitUntil: 'domcontentloaded' });
    expect(homeRes?.status(), '/ HTTP durumu').toBeLessThan(400);
    await expect(page.locator('body')).toBeVisible();

    const registerRes = await page.goto('/auth/register', { waitUntil: 'domcontentloaded' });
    expect(registerRes?.status(), '/auth/register HTTP durumu').toBeLessThan(400);
    await expect(page.getByText(/Davet Kodu|Aile/i).first()).toBeVisible();

    expect(pageErrors, 'Uncaught pageerror olmamalı').toEqual([]);
    expect(consoleErrors, 'Konsol hatası olmamalı').toEqual([]);
  });

  test('2. Korumalı API uçları oturumsuz istekte 401 döner (Auth/BOLA kalkanı)', async ({ request }) => {
    const protectedEndpoints = [
      '/api/tasks',
      '/api/time-blocks',
      '/api/budget/accounts',
      '/api/library',
      '/api/shopping-list',
    ];

    for (const endpoint of protectedEndpoints) {
      const res = await request.get(endpoint);
      expect(res.status(), `${endpoint} oturumsuz 401 dönmeli`).toBe(401);
    }
  });

  test('3. Kritik modül rotaları sunucu 500 veya JS çökmesi olmadan yanıt verir', async ({ page }) => {
    const { pageErrors } = attachRuntimeErrorListeners(page);
    const routes = ['/tasks', '/budget', '/library', '/shopping', '/wellness', '/settings'];

    for (const route of routes) {
      const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
      expect(res?.status() ?? 500, `${route} 500 dönmemeli`).toBeLessThan(500);
      await expect(page.locator('body')).toBeVisible();
    }

    expect(pageErrors, 'Modül rotalarında uncaught JS hatası olmamalı').toEqual([]);
  });

  test('4. (Opsiyonel) Oturumlu kullanıcı ana modül smoke akışı (E2E_USERNAME & E2E_PASSWORD)', async ({ page }) => {
    const username = process.env.E2E_USERNAME;
    const password = process.env.E2E_PASSWORD;
    test.skip(!username || !password, 'E2E_USERNAME / E2E_PASSWORD tanımlı değil — oturumlu smoke atlandı.');

    const { pageErrors, consoleErrors } = attachRuntimeErrorListeners(page);

    await page.goto('/auth/login', { waitUntil: 'domcontentloaded' });
    await page.locator('input[type="text"], input[type="email"]').first().fill(username!);
    await page.locator('input[type="password"]').first().fill(password!);
    await page.locator('button[type="submit"]').first().click();

    await page.waitForURL((url) => !url.pathname.startsWith('/auth/login'), { timeout: 15_000 });

    // Görevler & Zaman Bloklama
    await page.goto('/tasks', { waitUntil: 'networkidle' });
    await expect(page.getByText(/Planlama & İcra Merkezi/i)).toBeVisible();

    // Bütçe & Kredi Formu açılışı (salt-okunur)
    await page.goto('/budget', { waitUntil: 'networkidle' });
    await expect(page.getByText(/Varlık & Borç Hesapları/i)).toBeVisible();

    // Kütüphane & Market
    await page.goto('/library', { waitUntil: 'domcontentloaded' });
    await page.goto('/shopping', { waitUntil: 'domcontentloaded' });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
