import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as schema from '../src/db/schema';

const mockSelect = vi.fn();
const mockInsert = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockTransaction = vi.fn();

vi.mock('../src/db', () => ({
  db: {
    select: (...args: any[]) => mockSelect(...args),
    insert: (...args: any[]) => mockInsert(...args),
    update: (...args: any[]) => mockUpdate(...args),
    delete: (...args: any[]) => mockDelete(...args),
    transaction: (...args: any[]) => mockTransaction(...args),
  },
  initDatabase: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/lib/auth', () => ({
  getAuthUser: vi.fn(),
}));

import { getAuthUser } from '../src/lib/auth';
import { POST as handleBackupPost } from '../src/app/api/backup/route';
import { POST as handleVaultUpload } from '../src/app/api/digital-vault/upload/route';
import { POST as handleVaultPost, PUT as handleVaultPut } from '../src/app/api/digital-vault/route';
import { GET as handleVaultFileGet } from '../src/app/api/digital-vault/file/route';
import { GET as handleLibraryCoverGet } from '../src/app/api/library/cover/route';
import { POST as handleUploadCoverPost } from '../src/app/api/library/upload-cover/route';
import { saveBinaryCoverToDb } from '../src/lib/book-cover-store';
import {
  isPrivateOrReservedIp,
  isPublicHttpUrl,
  assertSafePublicUrl,
  safePublicFetch,
} from '../src/lib/library-link';

describe('🛡️ Yüksek Risk Güvenlik Sertleştirme Testleri (Backup Restore & Stored XSS)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (getAuthUser as any).mockResolvedValue({
      id: 'admin-1',
      role: 'admin',
      is_master_account: 1,
      family_id: 'fam-1',
      full_name: 'Admin Kullanıcı',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // =========================================================================
  // 1. BACKUP RESTORE SAHİPLİK DOĞRULAMASI
  // =========================================================================
  describe('1. Backup Restore Kiracı & Alt Tablo Sahiplik Doğrulaması', () => {
    it('Yabancı user_id değerlerini oturum sahibine çekmeli, families.id/created_by_user_id zorlamalı ve yabancı alt tablo kayıtlarını atlamalıdır', async () => {
      mockSelect.mockImplementation(() => ({
        from: (table: any) => ({
          where: vi.fn().mockImplementation(async () => {
            if (table === schema.users) {
              return [{ id: 'admin-1' }, { id: 'spouse-1' }];
            }
            if (table === schema.vehicles) {
              return [{ id: 'veh-existing-fam1' }];
            }
            if (table === schema.nutritionMeals) {
              return [{ id: 'meal-existing-fam1' }];
            }
            if (table === schema.okrObjectives) {
              return [{ id: 'obj-existing-fam1' }];
            }
            return [];
          }),
        }),
      }));

      const insertedByTable: Record<string, any[]> = {};
      mockTransaction.mockImplementation(async (cb: any) => {
        const tx = {
          insert: (table: any) => ({
            values: (val: any) => {
              const tableName =
                table === schema.families ? 'families'
                : table === schema.walletsAccounts ? 'wallets_accounts'
                : table === schema.vehicles ? 'vehicles'
                : table === schema.vehicleMaintenanceRecords ? 'vehicle_maintenance_records'
                : table === schema.vehicleFuelLogs ? 'vehicle_fuel_logs'
                : table === schema.nutritionMealItems ? 'nutrition_meal_items'
                : table === schema.okrKeyResults ? 'okr_key_results'
                : 'other';

              if (!insertedByTable[tableName]) insertedByTable[tableName] = [];
              if (Array.isArray(val)) insertedByTable[tableName].push(...val);
              else insertedByTable[tableName].push(val);

              return {
                onConflictDoNothing: vi.fn().mockResolvedValue({ rowCount: 1 }),
              };
            },
          }),
        };
        return await cb(tx);
      });

      const restorePayload = {
        action: 'restore',
        data: {
          families: [
            { id: 'fam-victim-999', name: 'Kurban Ailesi', created_by_user_id: 'victim-user-999' },
          ],
          wallets_accounts: [
            { id: 'w-spouse', name: 'Eş Hesabı', user_id: 'spouse-1', family_id: 'fam-victim-999' },
            { id: 'w-injected', name: 'Enjekte Hesap', user_id: 'victim-user-999', family_id: 'fam-victim-999' },
          ],
          vehicles: [
            { id: 'veh-from-backup', brand: 'Toyota', user_id: 'victim-user-999', family_id: 'fam-victim-999' },
          ],
          vehicle_maintenance_records: [
            { id: 'vm-valid-existing', vehicle_id: 'veh-existing-fam1', type: 'Bakım' },
            { id: 'vm-valid-backup', vehicle_id: 'veh-from-backup', type: 'Lastik' },
            { id: 'vm-foreign', vehicle_id: 'veh-victim-999', type: 'Yetkisiz Bakım' },
          ],
          vehicle_fuel_logs: [
            { id: 'vf-foreign', vehicle_id: 'veh-victim-999', liters: 40 },
          ],
          nutrition_meal_items: [
            { id: 'nmi-valid', meal_id: 'meal-existing-fam1', name: 'Yumurta' },
            { id: 'nmi-foreign', meal_id: 'meal-victim-999', name: 'Yabancı Öğün' },
          ],
          okr_key_results: [
            { id: 'kr-valid', objective_id: 'obj-existing-fam1', user_id: 'victim-user-999', title: 'Geçerli KR' },
            { id: 'kr-foreign', objective_id: 'obj-victim-999', user_id: 'admin-1', title: 'Yabancı KR' },
          ],
        },
      };

      const res = await handleBackupPost(
        new Request('http://localhost/api/backup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(restorePayload),
        })
      );
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.skipped_unauthorized).toBe(4);

      // 1) families tablosunda id ve created_by_user_id zorlanmış olmalı
      const restoredFamily = insertedByTable['families'].find(f => f.name === 'Kurban Ailesi');
      expect(restoredFamily?.id).toBe('fam-1');
      expect(restoredFamily?.created_by_user_id).toBe('admin-1');

      // 2) Aynı ailedeki spouse-1 korunmalı, yabancı victim-user-999 admin-1'e zorlanmalı
      const spouseWallet = insertedByTable['wallets_accounts'].find(w => w.id === 'w-spouse');
      const injectedWallet = insertedByTable['wallets_accounts'].find(w => w.id === 'w-injected');
      expect(spouseWallet?.user_id).toBe('spouse-1');
      expect(spouseWallet?.family_id).toBe('fam-1');
      expect(injectedWallet?.user_id).toBe('admin-1');
      expect(injectedWallet?.family_id).toBe('fam-1');

      // 3) Alt tablolarda yabancı üst ID'li kayıtlar kesinlikle atlanmalı, aileye ait olanlar eklenmeli
      expect(insertedByTable['vehicle_maintenance_records'].map(r => r.id)).toEqual([
        'vm-valid-existing',
        'vm-valid-backup',
      ]);
      expect(insertedByTable['vehicle_fuel_logs']).toBeUndefined();
      expect(insertedByTable['nutrition_meal_items'].map(r => r.id)).toEqual(['nmi-valid']);
      expect(insertedByTable['okr_key_results'].map(r => r.id)).toEqual(['kr-valid']);
      expect(insertedByTable['okr_key_results'][0].user_id).toBe('admin-1');
    });
  });

  // =========================================================================
  // 2. DIGITAL VAULT & KİTAP KAPAĞI STORED XSS KORUMASI
  // =========================================================================
  describe('2. Digital Vault MIME Beyaz Listesi & Sandbox Başlıkları', () => {
    it('POST /api/digital-vault/upload text/html ve image/svg+xml dosyalarını 400 ile reddetmelidir', async () => {
      const htmlForm = new FormData();
      htmlForm.append('file', new File(['<html><body>test</body></html>'], 'doc.html', { type: 'text/html' }));
      const htmlRes = await handleVaultUpload(
        new Request('http://localhost/api/digital-vault/upload', { method: 'POST', body: htmlForm })
      );
      expect(htmlRes.status).toBe(400);

      const svgForm = new FormData();
      svgForm.append('file', new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], 'icon.svg', { type: 'image/svg+xml' }));
      const svgRes = await handleVaultUpload(
        new Request('http://localhost/api/digital-vault/upload', { method: 'POST', body: svgForm })
      );
      expect(svgRes.status).toBe(400);

      const pdfForm = new FormData();
      pdfForm.append('file', new File(['%PDF-1.4 sample'], 'pasaport.pdf', { type: 'application/pdf' }));
      const pdfRes = await handleVaultUpload(
        new Request('http://localhost/api/digital-vault/upload', { method: 'POST', body: pdfForm })
      );
      const pdfJson = await pdfRes.json();
      expect(pdfRes.status).toBe(200);
      expect(pdfJson.success).toBe(true);
      expect(pdfJson.url.startsWith('data:application/pdf;base64,')).toBe(true);
    });

    it('POST ve PUT /api/digital-vault güvensiz data: MIME tiplerini (text/html, image/svg+xml) 400 ile reddetmelidir', async () => {
      const htmlDataUri = `data:text/html;base64,${Buffer.from('<h1>test</h1>').toString('base64')}`;
      const svgDataUri = `data:image/svg+xml;base64,${Buffer.from('<svg></svg>').toString('base64')}`;

      const postHtmlRes = await handleVaultPost(
        new Request('http://localhost/api/digital-vault', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ section: 'vault', title: 'Test', document_image_url: htmlDataUri }),
        })
      );
      expect(postHtmlRes.status).toBe(400);

      const putSvgRes = await handleVaultPut(
        new Request('http://localhost/api/digital-vault', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ section: 'vault', id: 'v-1', title: 'Test', document_image_url: svgDataUri }),
        })
      );
      expect(putSvgRes.status).toBe(400);
      expect(mockInsert).not.toHaveBeenCalled();
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('GET /api/digital-vault/file güvensiz MIME tipini reddetmeli, güvenli PDF yanıtına nosniff ve CSP sandbox başlıkları eklemelidir', async () => {
      // 1) Güvensiz text/html kaydı reddedilmeli
      mockSelect.mockReturnValueOnce({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue([
              {
                id: 'v-xss',
                title: 'Kötü Belge',
                user_id: 'admin-1',
                family_id: 'fam-1',
                is_family_shared: 1,
                document_image_url: `data:text/html;base64,${Buffer.from('<b>xss</b>').toString('base64')}`,
              },
            ]),
          })),
        })),
      });

      const badRes = await handleVaultFileGet(new Request('http://localhost/api/digital-vault/file?id=v-xss'));
      expect(badRes.status).toBe(400);

      // 2) Güvenli application/pdf kaydı sandbox + nosniff başlıklarıyla dönmeli
      mockSelect.mockReturnValueOnce({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue([
              {
                id: 'v-pdf',
                title: 'Pasaport',
                user_id: 'admin-1',
                family_id: 'fam-1',
                is_family_shared: 1,
                document_image_url: `data:application/pdf;base64,${Buffer.from('%PDF-1.4 ok').toString('base64')}`,
              },
            ]),
          })),
        })),
      });

      const okRes = await handleVaultFileGet(new Request('http://localhost/api/digital-vault/file?id=v-pdf'));
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get('content-type')).toBe('application/pdf');
      expect(okRes.headers.get('x-content-type-options')).toBe('nosniff');
      expect(okRes.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
    });
  });

  describe('3. Kitap Kapağı Proxy (api/library/cover) SVG Koruması', () => {
    it('Upstream image/svg+xml yanıtını 502 ile reddetmeli, image/jpeg yanıtını nosniff ile kabul etmelidir', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      fetchSpy.mockResolvedValueOnce(
        new Response(Buffer.alloc(1024, 65), {
          status: 200,
          headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' },
        })
      );
      const svgRes = await handleLibraryCoverGet(
        new Request('http://localhost/api/library/cover?url=https://ia800100.us.archive.org/test.svg')
      );
      expect(svgRes.status).toBe(502);

      fetchSpy.mockResolvedValueOnce(
        new Response(Buffer.alloc(1024, 255), {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg' },
        })
      );
      const jpgRes = await handleLibraryCoverGet(
        new Request('http://localhost/api/library/cover?url=https://img.kitapyurdu.com/test.jpg')
      );
      expect(jpgRes.status).toBe(200);
      expect(jpgRes.headers.get('content-type')).toBe('image/jpeg');
      expect(jpgRes.headers.get('x-content-type-options')).toBe('nosniff');
    });
  });

  // =========================================================================
  // 4. KİTAP KAPAĞI YÜKLEME SAHİPLİK KONTROLÜ (BOLA)
  // =========================================================================
  describe('4. Kitap Kapağı Yükleme BOLA Koruması (upload-cover & book-cover-store)', () => {
    it('POST /api/library/upload-cover başka kullanıcıya ait book_id gönderildiğinde 403 döndürmeli ve kayıt yazmamalıdır', async () => {
      mockSelect.mockReturnValueOnce({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue([]),
          })),
        })),
      });

      const form = new FormData();
      form.append('book_id', 'book-victim-999');
      form.append('file', new File([Buffer.alloc(256, 1)], 'cover.jpg', { type: 'image/jpeg' }));

      const res = await handleUploadCoverPost(
        new Request('http://localhost/api/library/upload-cover', { method: 'POST', body: form })
      );
      expect(res.status).toBe(403);
      expect(mockInsert).not.toHaveBeenCalled();
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('saveBinaryCoverToDb mevcut kapak başka bir kullanıcıya/aileye aitse üzerine yazmayı reddetmelidir', async () => {
      mockSelect.mockReturnValueOnce({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue([
              {
                id: 'bc-book-victim-1',
                user_id: 'victim-1',
                family_id: 'fam-victim',
                is_family_shared: 1,
              },
            ]),
          })),
        })),
      });

      await expect(
        saveBinaryCoverToDb({
          bookId: 'book-victim-1',
          mimeType: 'image/jpeg',
          buffer: Buffer.alloc(128, 2),
          userId: 'attacker-1',
          familyId: 'fam-attacker',
        })
      ).rejects.toThrow('FORBIDDEN_COVER_OWNER');

      expect(mockUpdate).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 5. SSRF, DNS ÇÖZÜMLEME VE MANUEL YÖNLENDİRME KORUMASI
  // =========================================================================
  describe('5. SSRF, DNS ve Manuel Yönlendirme Koruması (library-link)', () => {
    it('Loopback, özel ağ, link-local, CGNAT (100.64/10) ve IPv4-mapped IPv6 adreslerini engellemelidir', () => {
      expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
      expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
      expect(isPrivateOrReservedIp('100.64.0.1')).toBe(true);
      expect(isPrivateOrReservedIp('100.127.255.254')).toBe(true);
      expect(isPrivateOrReservedIp('::1')).toBe(true);
      expect(isPrivateOrReservedIp('::')).toBe(true);
      expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);
      expect(isPrivateOrReservedIp('::ffff:7f00:1')).toBe(true);
      expect(isPrivateOrReservedIp('::ffff:a9fe:a9fe')).toBe(true);
      expect(isPrivateOrReservedIp('fc00::1')).toBe(true);
      expect(isPrivateOrReservedIp('fe80::1')).toBe(true);

      expect(isPrivateOrReservedIp('93.184.216.34')).toBe(false);
      expect(isPrivateOrReservedIp('2606:2800:220:1:248:1893:25c8:1946')).toBe(false);

      expect(isPublicHttpUrl('http://[::ffff:127.0.0.1]/secret')).toBeNull();
      expect(isPublicHttpUrl('http://100.64.10.5/internal')).toBeNull();
      expect(isPublicHttpUrl('http://[::]/')).toBeNull();
    });

    it('assertSafePublicUrl DNS çözümlemesi özel/loopback IP döndüren alan adlarını reddetmelidir', async () => {
      const rebindRes = await assertSafePublicUrl('https://rebind.example.com/book', async () => [
        { address: '169.254.169.254', family: 4 },
      ]);
      expect(rebindRes).toBeNull();

      const mappedRes = await assertSafePublicUrl('https://mapped.example.com/book', async () => [
        { address: '::ffff:127.0.0.1', family: 6 },
      ]);
      expect(mappedRes).toBeNull();

      const publicRes = await assertSafePublicUrl('https://books.example.com/book', async () => [
        { address: '93.184.216.34', family: 4 },
      ]);
      expect(publicRes?.hostname).toBe('books.example.com');
    });

    it('safePublicFetch redirect: manual kullanmalı, iç ağa 302 yönlendirmesini ve yönlendirme taşmasını engellemelidir', async () => {
      const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      // 1) Dış sunucu 302 ile 169.254.169.254 metadata adresine yönlendirirse 2. istek hiç atılmamalı
      fetchSpy.mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: 'http://169.254.169.254/latest/meta-data/' },
        })
      );

      const blocked = await safePublicFetch('https://shop.example.com/redirect-internal', {
        lookupFn: publicLookup,
      });
      expect(blocked).toBeNull();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy.mock.calls[0][1]?.redirect).toBe('manual');

      // 2) Güvenli dış 302 yönlendirmesini takip edebilmeli
      fetchSpy.mockReset();
      fetchSpy
        .mockResolvedValueOnce(
          new Response(null, {
            status: 302,
            headers: { location: 'https://cdn.example.com/final-book' },
          })
        )
        .mockResolvedValueOnce(new Response('<title>Kitap</title>', { status: 200 }));

      const ok = await safePublicFetch('https://shop.example.com/book', {
        lookupFn: publicLookup,
        maxRedirects: 3,
      });
      expect(ok).not.toBeNull();
      expect(ok?.finalUrl).toBe('https://cdn.example.com/final-book');
      expect(fetchSpy).toHaveBeenCalledTimes(2);

      // 3) Maksimum yönlendirme sınırını aşan döngüyü reddetmeli
      fetchSpy.mockReset();
      fetchSpy.mockImplementation(async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'https://shop.example.com/loop' },
        })
      );
      const looped = await safePublicFetch('https://shop.example.com/loop', {
        lookupFn: publicLookup,
        maxRedirects: 2,
      });
      expect(looped).toBeNull();
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    });
  });
});
