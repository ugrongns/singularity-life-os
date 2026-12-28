import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const {
  mockGetAuthUser,
  mockParseReceiptImage,
  mockSelect,
  mockInsert,
  mockUpdate,
  mockDelete,
  mockTransaction,
} = vi.hoisted(() => ({
  mockGetAuthUser: vi.fn(),
  mockParseReceiptImage: vi.fn(),
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  getAuthUser: mockGetAuthUser,
}));

vi.mock('@/lib/ai-vision', () => ({
  parseReceiptImage: mockParseReceiptImage,
}));

vi.mock('@/db', () => ({
  initDatabase: vi.fn().mockResolvedValue(undefined),
  db: {
    select: (...args: unknown[]) => mockSelect(...args),
    insert: (...args: unknown[]) => mockInsert(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
    transaction: (...args: unknown[]) => mockTransaction(...args),
  },
}));

import { GET as getShoppingList, POST as postShoppingList } from '../src/app/api/shopping-list/route';
import { POST as postScanShoppingReceipt } from '../src/app/api/shopping-list/scan-receipt/route';

function createSelectChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(() => Promise.resolve(rows)),
    for: vi.fn(() => Promise.resolve(rows)),
    then: (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
      Promise.resolve(rows).then(onFulfilled, onRejected),
  };
  return chain;
}

describe('🛒 Alışveriş / Market Listesi (!denetle alışveriş) 8-Başlık Regresyon Testleri', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelect.mockImplementation(() => createSelectChain([]));
    mockInsert.mockImplementation(() => ({
      values: vi.fn(() => Promise.resolve([])),
    }));
    mockUpdate.mockImplementation(() => ({
      set: vi.fn(() => ({
        where: vi.fn(() => Promise.resolve([])),
      })),
    }));
    mockDelete.mockImplementation(() => ({
      where: vi.fn(() => ({
        returning: vi.fn(() => Promise.resolve([])),
        then: (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
          Promise.resolve([]).then(onFulfilled, onRejected),
      })),
    }));
    mockTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        select: (...args: unknown[]) => mockSelect(...args),
        insert: (...args: unknown[]) => mockInsert(...args),
        update: (...args: unknown[]) => mockUpdate(...args),
        delete: (...args: unknown[]) => mockDelete(...args),
      })
    );
  });

  it('P0 #1: POST /api/shopping-list/scan-receipt AI OCR çıktısını DB ye otomatik yazmaz, onay önerisi (matchedSuggestions) döner', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'usr-1', family_id: 'fam-1' });
    mockParseReceiptImage.mockResolvedValue({
      merchant: 'Migros',
      amount: 145.5,
      items: [{ name: 'Tam Yağlı Süt 1L', price: 42.5 }],
    });
    mockSelect.mockImplementationOnce(() =>
      createSelectChain([{ id: 'shop-1', name: 'Süt', estimated_price: 35, is_checked: 0 }])
    );

    const res = await postScanShoppingReceipt(
      new Request('http://localhost/api/shopping-list/scan-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base64: 'ZmFrZQ==', mimeType: 'image/jpeg' }),
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.requiresApproval).toBe(true);
    expect(json.data.matchedSuggestions).toHaveLength(1);
    expect(json.data.matchedSuggestions[0]).toMatchObject({
      itemId: 'shop-1',
      itemName: 'Süt',
      suggestedPrice: 42.5,
    });
    // AI kalkanı: scan-receipt sırasında veritabanında hiçbir update yapılmamalı
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('P0 #2: GET /api/shopping-list oturumsuz istekte 401 döner ve yalnızca uyumlu TRY ödeme hesaplarını listeler', async () => {
    mockGetAuthUser.mockResolvedValueOnce(null);
    const unauthRes = await getShoppingList();
    expect(unauthRes.status).toBe(401);

    mockGetAuthUser.mockResolvedValue({ id: 'usr-1', family_id: 'fam-1' });
    mockSelect
      .mockImplementationOnce(() => createSelectChain([]))
      .mockImplementationOnce(() =>
        createSelectChain([
          { id: 'w-try', name: 'TL Banka', type: 'bank', currency: 'TRY', balance: 5000, is_active: 1, is_family_shared: 1 },
          { id: 'w-usd', name: 'USD Hesap', type: 'bank', currency: 'USD', balance: 1000, is_active: 1, is_family_shared: 1 },
          { id: 'w-loan', name: 'Kredi', type: 'loan', currency: 'TRY', balance: 50000, is_active: 1, is_family_shared: 1 },
        ])
      );

    const okRes = await getShoppingList();
    expect(okRes.status).toBe(200);
    const json = await okRes.json();
    expect(json.data.wallets.map((w: { id: string }) => w.id)).toEqual(['w-try']);
  });

  it('P0 #3 & P1 #1: checkout_to_wallet USD cüzdanı 400 ile reddeder, özel cüzdan işlemini is_family_shared=0 kaydeder ve boş ürün adını 400 ile engeller', async () => {
    mockGetAuthUser.mockResolvedValue({ id: 'usr-1', family_id: 'fam-1' });

    // 1. Boş ürün adı -> 400
    const emptyNameRes = await postShoppingList(
      new Request('http://localhost/api/shopping-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add', name: '   ' }),
      })
    );
    expect(emptyNameRes.status).toBe(400);

    // 2. USD cüzdanla TRY sepet ödemesi -> 400
    mockSelect
      .mockImplementationOnce(() => createSelectChain([{ id: 'cat-market-fam-1', name: 'Market & Gıda' }]))
      .mockImplementationOnce(() =>
        createSelectChain([{ id: 'w-usd', name: 'USD', type: 'bank', currency: 'USD', balance: 5000, is_active: 1, user_id: 'usr-1', is_family_shared: 1 }])
      );
    const usdRes = await postShoppingList(
      new Request('http://localhost/api/shopping-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'checkout_to_wallet', wallet_id: 'w-usd' }),
      })
    );
    expect(usdRes.status).toBe(400);

    // 3. Özel (is_family_shared=0) TRY cüzdandan ödeme -> transactions.is_family_shared === 0
    const insertedTxs: Array<Record<string, unknown>> = [];
    mockInsert.mockImplementation(() => ({
      values: vi.fn((vals: Record<string, unknown>) => {
        insertedTxs.push(vals);
        return Promise.resolve([vals]);
      }),
    }));
    mockSelect
      .mockImplementationOnce(() => createSelectChain([{ id: 'cat-market-fam-1', name: 'Market & Gıda' }]))
      .mockImplementationOnce(() =>
        createSelectChain([{ id: 'w-priv', name: 'Kişisel TL', type: 'bank', currency: 'TRY', balance: 5000, is_active: 1, user_id: 'usr-1', is_family_shared: 0 }])
      );
    mockDelete.mockImplementationOnce(() => ({
      where: vi.fn(() => ({
        returning: vi.fn(() => Promise.resolve([{ id: 'shop-1', name: 'Süt', estimated_price: 49.9, is_checked: 1 }])),
      })),
    }));

    const privCheckoutRes = await postShoppingList(
      new Request('http://localhost/api/shopping-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'checkout_to_wallet', wallet_id: 'w-priv' }),
      })
    );
    expect(privCheckoutRes.status).toBe(200);
    expect(insertedTxs[0]?.is_family_shared).toBe(0);
    expect(insertedTxs[0]?.amount).toBe(49.9);
  });

  it('P1 #2 UI Sözleşmesi: Alışveriş bileşenlerinde confirm/alert yoktur, onay paneli vardır ve modallar dynamic yüklenir', () => {
    const root = path.resolve(__dirname, '..');
    const card = fs.readFileSync(path.join(root, 'src/components/shopping/ShoppingListCard.tsx'), 'utf8');
    const addModal = fs.readFileSync(path.join(root, 'src/components/modals/AddShoppingItemModal.tsx'), 'utf8');
    const checkoutModal = fs.readFileSync(path.join(root, 'src/components/modals/CheckoutToWalletModal.tsx'), 'utf8');
    const page = fs.readFileSync(path.join(root, 'src/app/shopping/page.tsx'), 'utf8');

    expect(card).not.toMatch(/\bconfirm\s*\(/);
    expect(card).toContain('apply_receipt_matches');
    expect(card).toContain("e.target.value = ''");
    expect(addModal).not.toMatch(/\balert\s*\(/);
    expect(checkoutModal).not.toMatch(/\balert\s*\(/);
    expect(page).toContain("dynamic(() => import('@/components/modals/AddShoppingItemModal'), { ssr: false })");
    expect(page).toContain("dynamic(() => import('@/components/modals/CheckoutToWalletModal'), { ssr: false })");
  });
});
