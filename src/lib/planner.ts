import { MAX_AMOUNT } from '@/constants';
import type { Settings, Transaction } from '@/types';
import {
  addMonths,
  currentMonthKey,
  daysInMonth,
  monthEndISO,
  percentOf,
  roundMoney,
} from './format';
import { summarize } from './stats';

export type PurchaseParseResult =
  | { valid: true; amount: number }
  | { valid: false; reason: 'invalid' | 'negative' | 'too-large' };

export type PlannerBudgetStatus = 'none' | 'within' | 'warning' | 'over';

export interface MonthlyPlan {
  month: string;
  previousMonth: string;
  isCurrentMonth: boolean;
  income: number;
  recordedExpense: number;
  priorExpense: number;
  hasPriorExpenses: boolean;
  /** `recordedExpense - priorExpense` rounded to cents. */
  expenseDifference: number;
  purchaseAmount: number;
  projectedExpense: number;
  netSavings: number;
  hasMonthlyBudget: boolean;
  monthlyBudget: number;
  /** Positive = budget left, zero = at limit, negative = over budget. */
  budgetRemaining: number;
  budgetPercent: number;
  budgetStatus: PlannerBudgetStatus;
  wasAlreadyOverBudget: boolean;
  /** Inclusive days remaining in the current month (1 on the last day), or null for other months. */
  daysLeft: number | null;
  dailyAllowance: number | null;
  hasSavingsGoal: boolean;
  savingsGoal: number;
  /** `netSavings - savingsGoal` rounded to cents. */
  savingsDelta: number;
}

/** Parses and validates the hypothetical purchase input. */
export function parsePurchaseInput(raw: string, badInput = false): PurchaseParseResult {
  if (badInput) return { valid: false, reason: 'invalid' };
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, amount: 0 };

  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { valid: false, reason: 'invalid' };
  if (value < 0) return { valid: false, reason: 'negative' };
  if (value > MAX_AMOUNT) return { valid: false, reason: 'too-large' };

  return { valid: true, amount: roundMoney(value) };
}

/** Unique `YYYY-MM` keys for the planner selector, newest first, always including the current month. */
export function getPlannerMonths(transactions: Transaction[], now: Date = new Date()): string[] {
  const current = currentMonthKey(now);
  const keys = new Set<string>([current]);
  for (const t of transactions) {
    const key = t.date.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(key)) keys.add(key);
  }
  return Array.from(keys).sort().reverse();
}

/** Inclusive days remaining in `monthKey` when it is the current month, or `null` otherwise. */
export function getDaysLeftInMonth(monthKey: string, now: Date = new Date()): number | null {
  if (monthKey !== currentMonthKey(now)) return null;
  const totalDays = daysInMonth(monthKey);
  return Math.max(1, totalDays - now.getDate() + 1);
}

/** Computes the full monthly purchase plan for a selected month and hypothetical expense. */
export function buildMonthlyPlan(input: {
  transactions: Transaction[];
  settings: Pick<Settings, 'monthlyBudget' | 'savingsGoal'>;
  month: string;
  purchaseAmount: number;
  now?: Date;
}): MonthlyPlan {
  const now = input.now ?? new Date();
  const current = currentMonthKey(now);
  const { transactions, settings, month } = input;
  const previousMonth = addMonths(month, -1);
  const isCurrentMonth = month === current;

  const totals = summarize(transactions, {
    from: `${month}-01`,
    to: monthEndISO(month),
  });
  const prior = summarize(transactions, {
    from: `${previousMonth}-01`,
    to: monthEndISO(previousMonth),
  });

  const purchaseAmount = Math.max(0, roundMoney(input.purchaseAmount));
  const projectedExpense = roundMoney(totals.expense + purchaseAmount);
  const netSavings = roundMoney(totals.income - projectedExpense);

  const monthlyBudget = Math.max(0, roundMoney(settings.monthlyBudget));
  const hasMonthlyBudget = monthlyBudget > 0;
  const budgetRemaining = roundMoney(monthlyBudget - projectedExpense);
  const budgetPercent = percentOf(projectedExpense, monthlyBudget);
  const wasAlreadyOverBudget = hasMonthlyBudget && roundMoney(monthlyBudget - totals.expense) < 0;

  let budgetStatus: PlannerBudgetStatus = 'none';
  if (hasMonthlyBudget) {
    if (budgetRemaining < 0) budgetStatus = 'over';
    else if (budgetPercent > 80) budgetStatus = 'warning';
    else budgetStatus = 'within';
  }

  const daysLeft = getDaysLeftInMonth(month, now);
  const dailyAllowance =
    hasMonthlyBudget && daysLeft !== null
      ? roundMoney(Math.max(0, budgetRemaining) / daysLeft)
      : null;

  const savingsGoal = Math.max(0, roundMoney(settings.savingsGoal));
  const hasSavingsGoal = savingsGoal > 0;
  const savingsDelta = roundMoney(netSavings - savingsGoal);

  return {
    month,
    previousMonth,
    isCurrentMonth,
    income: totals.income,
    recordedExpense: totals.expense,
    priorExpense: prior.expense,
    hasPriorExpenses: prior.expense > 0,
    expenseDifference: roundMoney(totals.expense - prior.expense),
    purchaseAmount,
    projectedExpense,
    netSavings,
    hasMonthlyBudget,
    monthlyBudget,
    budgetRemaining,
    budgetPercent,
    budgetStatus,
    wasAlreadyOverBudget,
    daysLeft,
    dailyAllowance,
    hasSavingsGoal,
    savingsGoal,
    savingsDelta,
  };
}
