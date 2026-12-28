import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  evaluateFirstSteps,
  getFirstStepsDismissedKey,
} from '@/lib/first-steps';

describe('Kayıt Sonrası Başlangıç Paketi & İlk 5 Adım Rehberi', () => {
  it('evaluateFirstSteps boş kullanıcıda 5 tamamlanmamış adım döndürür', () => {
    const steps = evaluateFirstSteps({});
    expect(steps).toHaveLength(5);
    expect(steps.every((s) => s.done === false)).toBe(true);
  });

  it('evaluateFirstSteps veriler geldikçe ilgili adımları tamamlandı işaretler', () => {
    const steps = evaluateFirstSteps({
      budgetData: {
        accounts: [{ balance: 1500 }],
        monthlySummary: { totalIncome: 5000, totalExpense: 0 },
      },
      tasksData: { tasks: [{ id: 't1' }] },
      habitsData: { habits: [{ id: 'h1' }] },
      libraryData: { books: [{ id: 'b1' }] },
    });
    expect(steps.every((s) => s.done === true)).toBe(true);
  });

  it('kapatma/atlama anahtarı kullanıcıya özeldir', () => {
    expect(getFirstStepsDismissedKey('u-1')).not.toBe(getFirstStepsDismissedKey('u-2'));
  });

  it('enabledModules verildiğinde yalnızca aktif widget modüllerinin adımlarını değerlendirir (kapalı modülleri eksik göstermez)', () => {
    const steps = evaluateFirstSteps({
      budgetData: {
        accounts: [{ balance: 500 }],
        monthlySummary: { totalIncome: 1000, totalExpense: 0 },
      },
      libraryData: null,
      waterData: null,
      wellnessData: null,
      enabledModules: new Set(['budget']),
    });
    expect(steps).toHaveLength(2);
    expect(steps.map((s) => s.id)).toEqual(['account_balance', 'first_transaction']);
    expect(steps.every((s) => s.done)).toBe(true);
  });

  it('kayıt rotası hem Ana Banka Hesabı hem Nakit Cüzdan oluşturur ve kart Atla butonu içerir', () => {
    const registerSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/app/api/auth/register/route.ts'),
      'utf8'
    );
    const cardSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/components/home/FirstStepsCard.tsx'),
      'utf8'
    );
    expect(registerSrc).toContain("name: 'Nakit Cüzdan'");
    expect(registerSrc).toContain("type: 'cash'");
    expect(cardSrc).toContain('Atla / Daha Sonra');
  });
});
