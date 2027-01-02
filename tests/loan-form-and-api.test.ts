import { describe, it, expect, vi, beforeEach } from 'vitest';
import { computeLoanFormSummary } from '@/lib/debt-simulators';

const {
  mockSelect,
  mockInsert,
  mockUpdate,
  mockTransaction,
  mockGetAuthUser,
} = vi.hoisted(() => ({
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
  mockTransaction: vi.fn(),
  mockGetAuthUser: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  getAuthUser: (...args: unknown[]) => mockGetAuthUser(...args),
}));

vi.mock('@/db', () => ({
  initDatabase: vi.fn().mockResolvedValue(undefined),
  db: {
    select: (...args: unknown[]) => mockSelect(...args),
    insert: (...args: unknown[]) => mockInsert(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
    transaction: (...args: unknown[]) => mockTransaction(...args),
  },
}));

import { POST as postAccounts } from '@/app/api/budget/accounts/route';
import * as schema from '@/db/schema';

function createSelectChain<T>(rows: T[]) {
  const chain: Record<string, unknown> = {};
  chain.from = vi.fn(() => chain);
  chain.where = vi.fn(() => chain);
  chain.limit = vi.fn(() => Promise.resolve(rows));
  chain.for = vi.fn(() => Promise.resolve(rows));
  chain.then = (resolve: (val: T[]) => void) => Promise.resolve(rows).then(resolve);
  return chain;
}

describe('Kredi Ekleme Formu — Devam Eden Kredi & Otomatik Hesaplama', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({
      id: 'user-1',
      family_id: 'fam-1',
      role: 'admin',
      is_master_account: 1,
    });
  });

  describe('1. computeLoanFormSummary (İki Yönlü Hesaplayıcı)', () => {
    it('faiz oranından hesaplamada ihtiyaç kredisi KKDF+BSMV ekler, konut kredisi vergisiz hesaplar', () => {
      const consumer = computeLoanFormSummary({
        principal: 100000,
        totalInstallments: 12,
        loanCategory: 'consumer',
        calcMode: 'from_rate',
        monthlyRatePercent: 3.5,
      });

      const mortgage = computeLoanFormSummary({
        principal: 100000,
        totalInstallments: 12,
        loanCategory: 'mortgage',
        calcMode: 'from_rate',
        monthlyRatePercent: 3.5,
      });

      expect(consumer.isValid).toBe(true);
      expect(mortgage.isValid).toBe(true);
      expect(consumer.monthlyInstallment).toBeGreaterThan(mortgage.monthlyInstallment);
      expect(consumer.totalRepayment).toBeGreaterThan(mortgage.totalRepayment);
      expect(consumer.monthlyContractualRatePercent).toBeCloseTo(3.5, 1);
      expect(mortgage.monthlyContractualRatePercent).toBeCloseTo(3.5, 1);
    });

    it('aylık taksitten ve toplam geri ödemeden tersine akdi faiz oranını çözer', () => {
      const forward = computeLoanFormSummary({
        principal: 200000,
        totalInstallments: 24,
        loanCategory: 'consumer',
        calcMode: 'from_rate',
        monthlyRatePercent: 4.0,
      });

      const fromInst = computeLoanFormSummary({
        principal: 200000,
        totalInstallments: 24,
        loanCategory: 'consumer',
        calcMode: 'from_installment',
        monthlyInstallmentInput: forward.monthlyInstallment,
      });

      const fromTotal = computeLoanFormSummary({
        principal: 200000,
        totalInstallments: 24,
        loanCategory: 'consumer',
        calcMode: 'from_total',
        totalRepaymentInput: forward.totalRepayment,
      });

      expect(fromInst.isValid).toBe(true);
      expect(fromInst.monthlyContractualRatePercent).toBeCloseTo(4.0, 1);
      expect(fromTotal.isValid).toBe(true);
      expect(fromTotal.monthlyContractualRatePercent).toBeCloseTo(4.0, 1);
    });

    it('devam eden kredide kalan taksit, kalan borç ve opsiyonel masraf/sigorta maliyetini doğru hesaplar', () => {
      const existing = computeLoanFormSummary({
        principal: 120000,
        totalInstallments: 24,
        paidInstallments: 10,
        loanCategory: 'vehicle',
        calcMode: 'from_rate',
        monthlyRatePercent: 3.0,
        upfrontFee: 2500,
      });

      expect(existing.isValid).toBe(true);
      expect(existing.paidInstallments).toBe(10);
      expect(existing.remainingInstallments).toBe(14);
      expect(existing.remainingDebt).toBeCloseTo(existing.monthlyInstallment * 14, 1);
      expect(existing.remainingDebt).toBeLessThan(existing.totalRepayment);
      expect(existing.upfrontFee).toBe(2500);
      expect(existing.totalCostWithFees).toBeCloseTo(existing.totalInterestAndTax + 2500, 1);
      expect(existing.netDisbursedAmount).toBe(117500);
    });
  });

  describe('2. POST /api/budget/accounts (Devam Eden & Yeni Kredi API)', () => {
    it('devam eden kredide banka hesabına nakit girişi yapmaz, balance kalan borca eşitlenir ve sadece kalan taksitler yazılır', async () => {
      const insertedRows: Array<{ table: unknown; values: Record<string, unknown> }> = [];
      const updatedTables: unknown[] = [];

      mockTransaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<void>) => {
        const tx = {
          insert: (table: unknown) => ({
            values: (values: Record<string, unknown>) => {
              insertedRows.push({ table, values });
              return Promise.resolve(undefined);
            },
          }),
          select: () => createSelectChain([]),
          update: (table: unknown) => {
            updatedTables.push(table);
            return {
              set: () => ({ where: () => Promise.resolve(undefined) }),
            };
          },
        };
        await cb(tx);
      });

      const res = await postAccounts(
        new Request('http://localhost/api/budget/accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Konut Kredim',
            type: 'loan',
            loan_mode: 'existing',
            loan_category: 'mortgage',
            loan_original_amount: 500000,
            loan_total_repayment: 600000,
            monthly_installment_amount: 50000,
            total_installments: 12,
            paid_installments: 10,
            balance: 100000,
            interest_rate: 2.89,
            first_installment_date: '2027-01-15',
            deposited_account_id: 'bank-should-be-ignored',
          }),
        })
      );

      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.message).toContain('nakit girişi yapılmadı');
      expect(updatedTables).toHaveLength(0);

      const walletInsert = insertedRows.find((r) => r.table === schema.walletsAccounts);
      expect(walletInsert?.values).toMatchObject({
        type: 'loan',
        balance: 100000,
        credit_limit: 600000,
        loan_original_amount: 500000,
        loan_total_repayment: 600000,
        monthly_installment_amount: 50000,
        total_installments: 12,
        deposited_account_id: null,
        interest_rate: 2.89,
        interest_type: 'mortgage',
      });

      const txInserts = insertedRows
        .filter((r) => r.table === schema.transactions)
        .map((r) => r.values);
      expect(txInserts).toHaveLength(2);
      expect(txInserts.map((t) => t.installment_number)).toEqual([11, 12]);
      expect(txInserts[0].merchant).toContain('(11/12. Taksit)');
      expect(txInserts[1].merchant).toContain('(12/12. Taksit)');
    });

    it('devam eden kredide ödenen taksit toplam vadeye eşit veya büyükse 400 döner', async () => {
      const res = await postAccounts(
        new Request('http://localhost/api/budget/accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Hatalı Kredi',
            type: 'loan',
            loan_mode: 'existing',
            loan_original_amount: 100000,
            total_installments: 12,
            paid_installments: 12,
          }),
        })
      );
      expect(res.status).toBe(400);
      expect(mockTransaction).not.toHaveBeenCalled();
    });

    it('yeni kredide aktarım yapma seçildiğinde banka hesabına dokunmadan tüm taksitleri ve faiz oranını kaydeder', async () => {
      const insertedRows: Array<{ table: unknown; values: Record<string, unknown> }> = [];
      mockTransaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<void>) => {
        const tx = {
          insert: (table: unknown) => ({
            values: (values: Record<string, unknown>) => {
              insertedRows.push({ table, values });
              return Promise.resolve(undefined);
            },
          }),
          select: () => createSelectChain([]),
          update: () => ({ set: () => ({ where: () => Promise.resolve(undefined) }) }),
        };
        await cb(tx);
      });

      const res = await postAccounts(
        new Request('http://localhost/api/budget/accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Taşıt Kredisi',
            type: 'loan',
            loan_mode: 'new',
            loan_category: 'vehicle',
            loan_original_amount: 100000,
            loan_total_repayment: 120000,
            monthly_installment_amount: 40000,
            total_installments: 3,
            interest_rate: 3.45,
            first_installment_date: '2027-01-20',
            deposited_account_id: '',
          }),
        })
      );

      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.message).toContain('hesaba aktarım yapılmadı');

      const walletInsert = insertedRows.find((r) => r.table === schema.walletsAccounts);
      expect(walletInsert?.values).toMatchObject({
        balance: 120000,
        deposited_account_id: null,
        interest_rate: 3.45,
        interest_type: 'vehicle',
      });

      const txInserts = insertedRows.filter((r) => r.table === schema.transactions);
      expect(txInserts).toHaveLength(3);
    });

    it('mevcut kredi düzenlenirken gönderilmeyen kredi alanları ve bakiye sıfırlanmadan korunur', async () => {
      mockSelect.mockReturnValueOnce(
        createSelectChain([
          {
            id: 'loan-existing-1',
            name: 'Eski İsim',
            type: 'loan',
            balance: 85000,
            credit_limit: 120000,
            loan_original_amount: 100000,
            loan_total_repayment: 120000,
            monthly_installment_amount: 10000,
            total_installments: 12,
            first_installment_date: '2026-06-15',
            interest_rate: 3.99,
            interest_type: 'consumer',
            currency: 'TRY',
            user_id: 'user-1',
            family_id: 'fam-1',
            is_family_shared: 1,
          },
        ])
      );

      let updatedPayload: Record<string, unknown> | null = null;
      mockUpdate.mockReturnValueOnce({
        set: (data: Record<string, unknown>) => {
          updatedPayload = data;
          return { where: () => Promise.resolve(undefined) };
        },
      });

      const res = await postAccounts(
        new Request('http://localhost/api/budget/accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: 'loan-existing-1',
            name: 'Yeni İsim',
            type: 'loan',
          }),
        })
      );

      expect(res.status).toBe(200);
      expect(updatedPayload).toMatchObject({
        name: 'Yeni İsim',
        balance: 85000,
        loan_original_amount: 100000,
        loan_total_repayment: 120000,
        interest_rate: 3.99,
        interest_type: 'consumer',
      });
    });

    it('toplam taksit veya toplam geri ödeme anaparadan küçükse isValid false ve validationError döner', () => {
      const lowInst = computeLoanFormSummary({
        principal: 300000,
        totalInstallments: 12,
        loanCategory: 'consumer',
        calcMode: 'from_installment',
        monthlyInstallmentInput: 10000,
      });
      expect(lowInst.isValid).toBe(false);
      expect(lowInst.validationError).toBe('Toplam taksit tutarı çekilen anaparadan küçük olamaz.');

      const lowTotal = computeLoanFormSummary({
        principal: 300000,
        totalInstallments: 12,
        loanCategory: 'consumer',
        calcMode: 'from_total',
        totalRepaymentInput: 250000,
      });
      expect(lowTotal.isValid).toBe(false);
      expect(lowTotal.validationError).toBe('Geri ödenecek toplam tutar çekilen anaparadan küçük olamaz.');
    });

    it('yeni kredide masraf/sigorta tutarını hesaba aktarılan net nakitten düşer', async () => {
      mockSelect.mockReturnValueOnce(
        createSelectChain([
          {
            id: 'bank-1',
            name: 'Vadesiz TL',
            type: 'bank',
            balance: 10000,
            currency: 'TRY',
            is_active: 1,
            is_family_shared: 1,
            user_id: 'user-1',
            family_id: 'fam-1',
          },
        ])
      );

      const insertedRows: Array<{ table: unknown; values: Record<string, unknown> }> = [];
      const updatedRows: Array<{ table: unknown; values: Record<string, unknown> }> = [];

      mockTransaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<void>) => {
        const tx = {
          insert: (table: unknown) => ({
            values: (values: Record<string, unknown>) => {
              insertedRows.push({ table, values });
              return Promise.resolve(undefined);
            },
          }),
          select: () =>
            createSelectChain([
              {
                id: 'bank-1',
                name: 'Vadesiz TL',
                type: 'bank',
                balance: 10000,
                currency: 'TRY',
                is_active: 1,
                is_family_shared: 1,
                user_id: 'user-1',
                family_id: 'fam-1',
              },
            ]),
          update: (table: unknown) => ({
            set: (values: Record<string, unknown>) => {
              updatedRows.push({ table, values });
              return { where: () => Promise.resolve(undefined) };
            },
          }),
        };
        await cb(tx);
      });

      const res = await postAccounts(
        new Request('http://localhost/api/budget/accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Masraflı Kredi',
            type: 'loan',
            loan_mode: 'new',
            loan_category: 'consumer',
            loan_original_amount: 100000,
            loan_total_repayment: 120000,
            loan_upfront_fee: 3500,
            monthly_installment_amount: 10000,
            total_installments: 12,
            deposited_account_id: 'bank-1',
            currency: 'TRY',
            first_installment_date: '2027-02-15',
          }),
        })
      );

      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.message).toContain('96.500');
      expect(json.message).toContain('3.500');

      const bankUpdate = updatedRows.find((r) => r.table === schema.walletsAccounts);
      expect(bankUpdate?.values).toMatchObject({ balance: 106500 });

      const depositTx = insertedRows.find(
        (r) => r.table === schema.transactions && r.values.wallet_id === 'bank-1'
      );
      expect(depositTx?.values.amount).toBe(96500);
      expect(String(depositTx?.values.notes)).toContain('3.500');
    });

    it('yeni kredide masraf/sigorta anaparaya eşit veya büyükse 400 döner', async () => {
      const res = await postAccounts(
        new Request('http://localhost/api/budget/accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Hatalı Masraflı Kredi',
            type: 'loan',
            loan_mode: 'new',
            loan_original_amount: 100000,
            loan_upfront_fee: 100000,
            total_installments: 12,
          }),
        })
      );
      expect(res.status).toBe(400);
      expect(mockTransaction).not.toHaveBeenCalled();
    });

    it('kredi hesabı için Altın (GOLD) para birimi gönderilirse 400 döner', async () => {
      const res = await postAccounts(
        new Request('http://localhost/api/budget/accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Altın Kredisi',
            type: 'loan',
            currency: 'GOLD',
            loan_original_amount: 100000,
            total_installments: 12,
          }),
        })
      );
      expect(res.status).toBe(400);
      expect(mockTransaction).not.toHaveBeenCalled();
    });
  });
});
