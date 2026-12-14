import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS, SCHEMA_VERSION } from '@/constants';
import { FinanceContext } from '@/context/financeContext';
import type { FinanceContextValue } from '@/context/financeContext';
import type { Settings, Transaction } from '@/types';
import { MonthlyPlanner } from './MonthlyPlanner';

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

function makeContext(
  transactions: Transaction[],
  settingsPatch: Partial<Settings> = {},
): FinanceContextValue {
  const settings: Settings = { ...DEFAULT_SETTINGS, ...settingsPatch };
  const categories = DEFAULT_CATEGORIES.map((c) => ({ ...c }));
  const state = {
    schemaVersion: SCHEMA_VERSION,
    transactions,
    categories,
    budgets: [],
    settings,
  };

  return {
    status: 'ready',
    error: null,
    state,
    transactions,
    categories,
    budgets: [],
    settings,
    categoryById: new Map(categories.map((c) => [c.id, c])),
    addTransaction: vi.fn() as FinanceContextValue['addTransaction'],
    updateTransaction: vi.fn(),
    deleteTransaction: vi.fn(),
    addCategory: vi.fn() as FinanceContextValue['addCategory'],
    updateCategory: vi.fn(),
    deleteCategory: vi.fn(),
    setBudget: vi.fn(),
    removeBudget: vi.fn(),
    updateSettings: vi.fn(),
    replaceState: vi.fn(),
    resetAll: vi.fn(),
    reload: vi.fn().mockResolvedValue(undefined),
  };
}

function renderPlanner(
  transactions: Transaction[],
  settingsPatch: Partial<Settings> = {},
  now: Date = new Date(2026, 11, 31, 20, 0),
) {
  const value = makeContext(transactions, settingsPatch);
  return {
    ...render(
      <MemoryRouter>
        <FinanceContext.Provider value={value}>
          <MonthlyPlanner now={now} />
        </FinanceContext.Provider>
      </MemoryRouter>,
    ),
    rerenderWith(nextTransactions: Transaction[], nextSettings: Partial<Settings> = settingsPatch) {
      const nextValue = makeContext(nextTransactions, nextSettings);
      return (
        <MemoryRouter>
          <FinanceContext.Provider value={nextValue}>
            <MonthlyPlanner now={now} />
          </FinanceContext.Provider>
        </MemoryRouter>
      );
    },
  };
}

describe('MonthlyPlanner', () => {
  it('uses singular "1 day left" at month-end and clear equal-prior comparison copy', () => {
    renderPlanner(
      [
        tx({ id: '1', type: 'income', amount: 32000, date: '2026-12-01' }),
        tx({ id: '2', type: 'expense', amount: 23000, date: '2026-12-20' }),
        tx({ id: '3', type: 'expense', amount: 23000, date: '2026-11-15' }),
      ],
      { monthlyBudget: 25000, savingsGoal: 10000 },
      new Date(2026, 11, 31, 20, 0),
    );

    expect(screen.getByText(/Same spending as the full month of Nov 2026\./)).toBeInTheDocument();
    expect(screen.getByText('Dec 2026 outlook')).toBeInTheDocument();
    expect(screen.getByText('Daily allowance · 1 day left')).toBeInTheDocument();
    expect(screen.queryByText(/1 days left/)).not.toBeInTheDocument();

    const input = screen.getByLabelText(/Try a purchase/i);
    fireEvent.change(input, { target: { value: '5000' } });

    expect(screen.getByText('After this purchase')).toBeInTheDocument();
    expect(screen.getByText('Over budget')).toBeInTheDocument();
    expect(screen.getByText('Projected spending')).toBeInTheDocument();
    expect(screen.getByText('Over budget by')).toBeInTheDocument();
    expect(screen.getByText('Savings goal gap')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByText('Dec 2026 outlook')).toBeInTheDocument();
    expect(screen.getByText('Near limit')).toBeInTheDocument();
  });

  it('handles already-over-budget months and ignores income-only prior months', () => {
    renderPlanner(
      [
        tx({ id: '1', type: 'income', amount: 28000, date: '2026-12-01' }),
        tx({ id: '2', type: 'expense', amount: 29500, date: '2026-12-20' }),
        tx({ id: '3', type: 'income', amount: 25000, date: '2026-11-01' }),
      ],
      { monthlyBudget: 25000, savingsGoal: 10000 },
      new Date(2026, 11, 28, 12, 0),
    );

    expect(screen.getByText('No expenses recorded in Nov 2026 to compare.')).toBeInTheDocument();
    expect(screen.getByText('Dec 2026 outlook')).toBeInTheDocument();
    expect(screen.getByText('Over budget')).toBeInTheDocument();
    expect(screen.getByText('Over budget by')).toBeInTheDocument();
    expect(screen.getByText('Daily allowance · 4 days left')).toBeInTheDocument();
  });

  it('avoids false "Over budget by Rs 0" and "Savings goal gap Rs 0" at decimal boundaries', () => {
    renderPlanner(
      [
        tx({ id: '1', type: 'income', amount: 2000.3, date: '2026-12-01' }),
        tx({ id: '2', type: 'expense', amount: 1000.1, date: '2026-12-10' }),
      ],
      { monthlyBudget: 1000.3, savingsGoal: 1000 },
      new Date(2026, 11, 15, 12, 0),
    );

    fireEvent.change(screen.getByLabelText(/Try a purchase/i), { target: { value: '0.2' } });

    expect(screen.getByText('At limit')).toBeInTheDocument();
    expect(screen.getByText('Budget left')).toBeInTheDocument();
    expect(screen.queryByText('Over budget by')).not.toBeInTheDocument();
    expect(screen.getByText('Savings goal')).toBeInTheDocument();
    expect(screen.getByText('Met')).toBeInTheDocument();
    expect(screen.queryByText('Savings goal gap')).not.toBeInTheDocument();
  });

  it('shows validation errors for negative, malformed badInput, and oversized purchases', () => {
    renderPlanner(
      [
        tx({ id: '1', type: 'income', amount: 30000, date: '2026-12-01' }),
        tx({ id: '2', type: 'expense', amount: 10000, date: '2026-12-10' }),
      ],
      { monthlyBudget: 25000, savingsGoal: 10000 },
      new Date(2026, 11, 15, 12, 0),
    );

    const input = screen.getByLabelText(/Try a purchase/i) as HTMLInputElement;

    fireEvent.change(input, { target: { value: '-500' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a positive amount or zero.');
    expect(input).toHaveAttribute('aria-invalid', 'true');

    fireEvent.change(input, { target: { value: '999999999999' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/Enter an amount up to/i);

    Object.defineProperty(input, 'validity', {
      configurable: true,
      value: { badInput: true },
    });
    fireEvent.change(input, { target: { value: '' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid amount of 0 or more.');
  });

  it('switches to a past month, hides daily allowance, and recovers if that month is removed', () => {
    const initial = [
      tx({ id: '1', type: 'income', amount: 30000, date: '2026-12-01' }),
      tx({ id: '2', type: 'expense', amount: 12000, date: '2026-11-10' }),
      tx({ id: '3', type: 'expense', amount: 10000, date: '2026-10-10' }),
    ];
    const { rerender, rerenderWith } = renderPlanner(
      initial,
      { monthlyBudget: 25000, savingsGoal: 5000 },
      new Date(2026, 11, 31, 12, 0),
    );

    const select = screen.getByLabelText('Planner month') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: '2026-11' } });

    expect(screen.getByText('Nov 2026 outlook')).toBeInTheDocument();
    expect(screen.queryByText(/Daily allowance/)).not.toBeInTheDocument();
    expect(screen.getByText(/compared with Oct 2026\./)).toBeInTheDocument();
    expect(screen.getByText('No income recorded for Nov 2026 yet.')).toBeInTheDocument();

    // Removing November transactions falls back to current month instead of desyncing.
    rerender(rerenderWith([initial[0]]));
    expect(select.value).toBe('2026-12');
    expect(screen.getByText('Dec 2026 outlook')).toBeInTheDocument();
  });
});
