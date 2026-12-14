import { describe, expect, it } from 'vitest';
import { MAX_AMOUNT } from '@/constants';
import {
  buildMonthlyPlan,
  getDaysLeftInMonth,
  getPlannerMonths,
  parsePurchaseInput,
} from './planner';
import type { Transaction } from '@/types';

function tx(
  partial: Partial<Transaction> & Pick<Transaction, 'id' | 'type' | 'amount' | 'date'>,
): Transaction {
  return {
    categoryId: partial.type === 'income' ? 'inc-father' : 'exp-food',
    note: '',
    createdAt: `${partial.date}T10:00:00.000Z`,
    updatedAt: `${partial.date}T10:00:00.000Z`,
    ...partial,
  };
}

describe('parsePurchaseInput', () => {
  it('accepts empty input as zero and rounds valid decimals to cents', () => {
    expect(parsePurchaseInput('')).toEqual({ valid: true, amount: 0 });
    expect(parsePurchaseInput('   ')).toEqual({ valid: true, amount: 0 });
    expect(parsePurchaseInput('0')).toEqual({ valid: true, amount: 0 });
    expect(parsePurchaseInput('250.5')).toEqual({ valid: true, amount: 250.5 });
    expect(parsePurchaseInput('1.005')).toEqual({ valid: true, amount: 1.01 });
  });

  it('rejects malformed, negative, and oversized inputs', () => {
    expect(parsePurchaseInput('', true)).toEqual({ valid: false, reason: 'invalid' });
    expect(parsePurchaseInput('abc')).toEqual({ valid: false, reason: 'invalid' });
    expect(parsePurchaseInput('-100')).toEqual({ valid: false, reason: 'negative' });
    expect(parsePurchaseInput(String(MAX_AMOUNT + 1))).toEqual({
      valid: false,
      reason: 'too-large',
    });
  });
});

describe('getDaysLeftInMonth', () => {
  it('returns 1 on the last day of 28-, 29-, 30-, and 31-day months', () => {
    expect(getDaysLeftInMonth('2026-02', new Date(2026, 1, 28, 22, 0))).toBe(1);
    expect(getDaysLeftInMonth('2028-02', new Date(2028, 1, 28, 12, 0))).toBe(2);
    expect(getDaysLeftInMonth('2028-02', new Date(2028, 1, 29, 22, 0))).toBe(1);
    expect(getDaysLeftInMonth('2026-04', new Date(2026, 3, 30, 18, 0))).toBe(1);
    expect(getDaysLeftInMonth('2026-12', new Date(2026, 11, 31, 23, 59))).toBe(1);
  });

  it('returns null for non-current months even on the 31st', () => {
    const dec31 = new Date(2026, 11, 31, 18, 0);
    expect(getDaysLeftInMonth('2026-11', dec31)).toBeNull();
    expect(getDaysLeftInMonth('2026-02', dec31)).toBeNull();
    expect(getDaysLeftInMonth('2027-01', dec31)).toBeNull();
  });
});

describe('getPlannerMonths', () => {
  it('always includes the current month and sorts newest first without duplicates', () => {
    const months = getPlannerMonths(
      [
        tx({ id: '1', type: 'expense', amount: 100, date: '2026-10-05' }),
        tx({ id: '2', type: 'expense', amount: 200, date: '2026-12-01' }),
        tx({ id: '3', type: 'income', amount: 500, date: '2026-10-20' }),
      ],
      new Date(2026, 11, 31),
    );
    expect(months).toEqual(['2026-12', '2026-10']);
  });
});

describe('buildMonthlyPlan', () => {
  it('handles month-end over-budget purchase accurately with 1 day left', () => {
    const plan = buildMonthlyPlan({
      transactions: [
        tx({ id: '1', type: 'income', amount: 32000, date: '2026-12-01' }),
        tx({ id: '2', type: 'expense', amount: 23000, date: '2026-12-20' }),
        tx({ id: '3', type: 'expense', amount: 23000, date: '2026-11-15' }),
      ],
      settings: { monthlyBudget: 25000, savingsGoal: 10000 },
      month: '2026-12',
      purchaseAmount: 5000,
      now: new Date(2026, 11, 31, 21, 0),
    });

    expect(plan.daysLeft).toBe(1);
    expect(plan.recordedExpense).toBe(23000);
    expect(plan.projectedExpense).toBe(28000);
    expect(plan.budgetRemaining).toBe(-3000);
    expect(plan.budgetStatus).toBe('over');
    expect(plan.wasAlreadyOverBudget).toBe(false);
    expect(plan.dailyAllowance).toBe(0);
    expect(plan.netSavings).toBe(4000);
    expect(plan.savingsDelta).toBe(-6000);
    expect(plan.hasPriorExpenses).toBe(true);
    expect(plan.expenseDifference).toBe(0);
  });

  it('does not false-trigger over-budget or savings gap on decimal floating-point boundaries', () => {
    const plan = buildMonthlyPlan({
      transactions: [
        tx({ id: '1', type: 'income', amount: 2000.3, date: '2026-12-01' }),
        tx({ id: '2', type: 'expense', amount: 1000.1, date: '2026-12-10' }),
      ],
      settings: { monthlyBudget: 1000.3, savingsGoal: 1000 },
      month: '2026-12',
      purchaseAmount: 0.2,
      now: new Date(2026, 11, 15, 12, 0),
    });

    expect(plan.projectedExpense).toBe(1000.3);
    expect(plan.budgetRemaining).toBe(0);
    expect(plan.budgetStatus).toBe('warning');
    expect(plan.dailyAllowance).toBe(0);
    expect(plan.netSavings).toBe(1000);
    expect(plan.savingsDelta).toBe(0);
  });

  it('ignores income-only prior months when comparing expenses', () => {
    const plan = buildMonthlyPlan({
      transactions: [
        tx({ id: '1', type: 'income', amount: 28000, date: '2026-12-01' }),
        tx({ id: '2', type: 'expense', amount: 29500, date: '2026-12-20' }),
        tx({ id: '3', type: 'income', amount: 25000, date: '2026-11-01' }),
      ],
      settings: { monthlyBudget: 25000, savingsGoal: 10000 },
      month: '2026-12',
      purchaseAmount: 0,
      now: new Date(2026, 11, 28, 12, 0),
    });

    expect(plan.hasPriorExpenses).toBe(false);
    expect(plan.wasAlreadyOverBudget).toBe(true);
    expect(plan.budgetStatus).toBe('over');
    expect(plan.budgetRemaining).toBe(-4500);
    expect(plan.netSavings).toBe(-1500);
    expect(plan.savingsDelta).toBe(-11500);
    expect(plan.daysLeft).toBe(4);
    expect(plan.dailyAllowance).toBe(0);
  });

  it('computes full remaining budget as daily allowance on the last day when under budget', () => {
    const plan = buildMonthlyPlan({
      transactions: [
        tx({ id: '1', type: 'income', amount: 30000, date: '2026-02-01' }),
        tx({ id: '2', type: 'expense', amount: 22000, date: '2026-02-28' }),
      ],
      settings: { monthlyBudget: 25000, savingsGoal: 5000 },
      month: '2026-02',
      purchaseAmount: 1000,
      now: new Date(2026, 1, 28, 19, 0),
    });

    expect(plan.daysLeft).toBe(1);
    expect(plan.budgetRemaining).toBe(2000);
    expect(plan.dailyAllowance).toBe(2000);
    expect(plan.budgetStatus).toBe('warning');
    expect(plan.savingsDelta).toBe(2000);
  });
});
