import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockGetAuthUser,
  mockSelect,
  mockInsert,
  mockUpdate,
  mockDelete,
} = vi.hoisted(() => ({
  mockGetAuthUser: vi.fn(),
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  getAuthUser: mockGetAuthUser,
}));

vi.mock('@/db', () => ({
  initDatabase: vi.fn().mockResolvedValue(undefined),
  db: {
    select: (...args: unknown[]) => mockSelect(...args),
    insert: (...args: unknown[]) => mockInsert(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}));

import { GET as getVault, POST as postVault, PUT as putVault, DELETE as deleteVault } from '../src/app/api/digital-vault/route';
import { GET as getVaultFile } from '../src/app/api/digital-vault/file/route';
import { POST as postScanDocument } from '../src/app/api/digital-vault/scan-document/route';
import { getTodayTurkeyDate, shiftTurkeyDate } from '../src/lib/date-utils';

function createSelectChain(rows: unknown[] = []) {
  const chain: Record<string, any> = {};
  chain.from = vi.fn(() => chain);
  chain.where = vi.fn(() => chain);
  chain.orderBy = vi.fn(() => chain);
  chain.limit = vi.fn(() => Promise.resolve(rows));
  chain.then = (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
    Promise.resolve(rows).then(onFulfilled, onRejected);
  return chain;
}

function createInsertChain(recorded: any[]) {
  return {
    values: vi.fn((vals: any) => {
      recorded.push(vals);
      return Promise.resolve([vals]);
    }),
  };
}

function createUpdateChain(recorded: any[]) {
  const chain: Record<string, any> = {
    set: vi.fn((vals: any) => {
      recorded.push(vals);
      return chain;
    }),
    where: vi.fn(() => Promise.resolve([])),
  };
  return chain;
}

function createDeleteChain() {
  return {
    where: vi.fn(() => Promise.resolve([])),
  };
}

describe('🗂️ Dijital Kasa (/vault) Denetim Regresyon Testleri', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. GET /api/digital-vault oturumsuz istekte 401 dönmelidir', async () => {
    mockGetAuthUser.mockResolvedValue(null);
    const res = await getVault();
    expect(res.status).toBe(401);
  });

  it('2. POST /api/digital-vault javascript: ve harici URL değerlerini 400 ile reddetmeli, izinli PDF Data URI kabul etmelidir', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'usr-1', family_id: 'fam-1', full_name: 'Test' });
    const inserted: any[] = [];
    mockInsert.mockImplementation(() => createInsertChain(inserted));

    const xssRes = await postVault(new Request('http://localhost/api/digital-vault', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ section: 'vault', title: 'XSS', document_image_url: 'javascript:alert(1)' }),
    }));
    expect(xssRes.status).toBe(400);

    const extRes = await postVault(new Request('http://localhost/api/digital-vault', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ section: 'vault', title: 'Harici', document_image_url: 'https://evil.example/doc.pdf' }),
    }));
    expect(extRes.status).toBe(400);

    const validRes = await postVault(new Request('http://localhost/api/digital-vault', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        section: 'vault',
        title: 'Pasaport',
        document_image_url: 'data:application/pdf;base64,JVBERi0xLjQ=',
      }),
    }));
    expect(validRes.status).toBe(200);
    expect(inserted.length).toBe(1);
  });

  it('3. Aile yöneticisi (is_master_account=1) dahi başka üyenin özel (is_family_shared=0) belgesini file/PUT/DELETE ile okuyamamalı, değiştirememeli ve silememelidir', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'usr-master', family_id: 'fam-1', is_master_account: 1 });

    // file endpoint: başka üyenin özel belgesi -> 403
    mockSelect.mockReturnValueOnce(createSelectChain([{
      id: 'v-priv',
      title: 'Özel Sağlık Raporu',
      user_id: 'usr-spouse',
      family_id: 'fam-1',
      is_family_shared: 0,
      document_image_url: 'data:application/pdf;base64,JVBERi0xLjQ=',
    }]));
    const fileRes = await getVaultFile(new Request('http://localhost/api/digital-vault/file?id=v-priv'));
    expect(fileRes.status).toBe(403);

    // PUT endpoint: yetkisiz kayıt eşleşmediğinde 403
    mockSelect.mockReturnValueOnce(createSelectChain([]));
    const putRes = await putVault(new Request('http://localhost/api/digital-vault', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ section: 'vault', id: 'v-priv', title: 'Değiştirildi', type: 'health', owner: 'Eş' }),
    }));
    expect(putRes.status).toBe(403);

    // DELETE endpoint: yetkisiz kayıt eşleşmediğinde 403
    mockSelect.mockReturnValueOnce(createSelectChain([]));
    mockDelete.mockImplementation(() => createDeleteChain());
    const delRes = await deleteVault(new Request('http://localhost/api/digital-vault?id=v-priv&section=vault', {
      method: 'DELETE',
    }));
    expect(delRes.status).toBe(403);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it('4. PUT /api/digital-vault sahip olmayan aile üyesinin paylaşımlı belgede is_family_shared değerini 0 yapmasını engellemelidir', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'usr-spouse', family_id: 'fam-1', is_master_account: 0 });
    const updated: any[] = [];
    mockUpdate.mockImplementation(() => createUpdateChain(updated));

    mockSelect.mockReturnValueOnce(createSelectChain([{
      id: 'v-shared',
      title: 'Aile Tapusu',
      user_id: 'usr-owner',
      family_id: 'fam-1',
      is_family_shared: 1,
      document_image_url: 'data:application/pdf;base64,JVBERi0xLjQ=',
    }]));

    const res = await putVault(new Request('http://localhost/api/digital-vault', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        section: 'vault',
        id: 'v-shared',
        title: 'Aile Tapusu Güncel',
        type: 'title_deed',
        owner: 'Aile',
        document_image_url: '/api/digital-vault/file?id=v-shared',
        is_family_shared: 0,
      }),
    }));
    expect(res.status).toBe(200);
    expect(updated[0]?.is_family_shared).toBe(1);
  });

  it('5. POST /api/digital-vault/scan-document multipart base64 alanında SVG MIME tipini 400 ile reddetmeli ve AI okuma başarısızlığında ocr_fallback: true dönmelidir', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'usr-1', family_id: 'fam-1' });

    const svgForm = new FormData();
    svgForm.append('base64', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=');
    const svgRes = await postScanDocument(new Request('http://localhost/api/digital-vault/scan-document', {
      method: 'POST',
      body: svgForm,
    }));
    expect(svgRes.status).toBe(400);

    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const pdfForm = new FormData();
      pdfForm.append('file', new File(['%PDF-1.4 sample'], 'kimlik.pdf', { type: 'application/pdf' }));
      const pdfRes = await postScanDocument(new Request('http://localhost/api/digital-vault/scan-document', {
        method: 'POST',
        body: pdfForm,
      }));
      expect(pdfRes.status).toBe(200);
      const pdfJson = await pdfRes.json();
      expect(pdfJson.success).toBe(true);
      expect(pdfJson.ocr_fallback).toBe(true);
      expect(pdfJson.data.document_image_url).toMatch(/^data:application\/pdf;base64,/);
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('6. GET /api/digital-vault Europe/Istanbul takvim gününe göre pasaport vize uyarısı ve DD.MM.YYYY önemli gün geri sayımını doğru hesaplamalıdır', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'usr-1', family_id: 'fam-1' });
    const todayTr = getTodayTurkeyDate();
    const in100Days = shiftTurkeyDate(todayTr, 100);
    const [yyyy, mm, dd] = shiftTurkeyDate(todayTr, 5).split('-');

    mockSelect
      .mockReturnValueOnce(createSelectChain([{
        id: 'v-pass',
        title: 'Bordo Pasaport',
        type: 'passport',
        owner: 'Uğur',
        expiry_date: in100Days,
        remind_days_before: 30,
        document_image_url: '/api/digital-vault/file?id=v-pass',
        has_file: true,
        is_pdf: true,
      }]))
      .mockReturnValueOnce(createSelectChain([{
        id: 'd-1',
        title: 'Doğum Günü',
        person_name: 'Ali',
        event_type: 'birthday',
        event_date: `${dd}.${mm}.${yyyy}`,
        remind_days_before: 7,
      }]))
      .mockReturnValueOnce(createSelectChain([]));

    const res = await getVault();
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.data.vaultItems[0].days_left).toBe(100);
    expect(json.data.vaultItems[0].visa_warning).toBe(true);
    expect(json.data.vaultItems[0].is_pdf).toBe(true);
    expect(json.data.importantDates[0].days_left).toBe(5);
  });
});
