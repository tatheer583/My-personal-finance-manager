import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { MAX_AMOUNT } from '@/constants';
import { Badge, ProgressBar } from '@/components/ui/Card';
import { useFinance } from '@/context/financeContext';
import { cn } from '@/lib/cn';
import { formatCurrency, formatMonthKey, parseDay, todayISO } from '@/lib/format';
import { buildMonthlyPlan, getPlannerMonths, parsePurchaseInput } from '@/lib/planner';

interface MonthlyPlannerProps {
  /** Optional clock override for deterministic tests. */
  now?: Date;
}

export function MonthlyPlanner({ now }: MonthlyPlannerProps = {}) {
  const { transactions, settings } = useFinance();
  const today = todayISO(now);
  const current = today.slice(0, 7);

  const [month, setMonth] = useState(current);
  const [purchase, setPurchase] = useState('');
  const [purchaseBadInput, setPurchaseBadInput] = useState(false);
  const purchaseInputRef = useRef<HTMLInputElement>(null);

  const months = useMemo(
    () => getPlannerMonths(transactions, parseDay(today) ?? undefined),
    [transactions, today],
  );
  const selectedMonth = months.includes(month) ? month : current;

  const parsed = useMemo(
    () => parsePurchaseInput(purchase, purchaseBadInput),
    [purchase, purchaseBadInput],
  );

  const plan = useMemo(
    () =>
      buildMonthlyPlan({
        transactions,
        settings,
        month: selectedMonth,
        purchaseAmount: parsed.valid ? parsed.amount : 0,
        now: parseDay(today) ?? undefined,
      }),
    [transactions, settings, selectedMonth, parsed, today],
  );

  const money = (value: number) => formatCurrency(value, settings.currency, settings.locale);
  const selectedLabel = formatMonthKey(plan.month, settings.locale);
  const previousLabel = formatMonthKey(plan.previousMonth, settings.locale);
  const priorPeriodText = plan.isCurrentMonth
    ? `the full month of ${previousLabel}`
    : previousLabel;

  const comparisonText = !plan.hasPriorExpenses
    ? `No expenses recorded in ${previousLabel} to compare.`
    : plan.expenseDifference === 0
      ? `Same spending as ${priorPeriodText}.`
      : `${money(Math.abs(plan.expenseDifference))} ${
          plan.expenseDifference > 0 ? 'more' : 'less'
        } compared with ${priorPeriodText}.`;

  const clearPurchase = () => {
    setPurchase('');
    setPurchaseBadInput(false);
    const el = purchaseInputRef.current;
    if (el) {
      // In Chromium, assigning `""` when `validity.badInput` is true can leave
      // stale invalid text (like "1e") visible unless transitioned through a valid value.
      if (el.validity.badInput) el.value = '0';
      el.value = '';
    }
  };

  const errorMessage = parsed.valid
    ? null
    : parsed.reason === 'negative'
      ? 'Enter a positive amount or zero.'
      : parsed.reason === 'too-large'
        ? `Enter an amount up to ${money(MAX_AMOUNT)}.`
        : 'Enter a valid amount of 0 or more.';

  const budgetBadge =
    plan.budgetStatus === 'over'
      ? { tone: 'negative' as const, label: 'Over budget' }
      : plan.budgetStatus === 'warning'
        ? { tone: 'warning' as const, label: plan.budgetRemaining === 0 ? 'At limit' : 'Near limit' }
        : plan.budgetStatus === 'within'
          ? { tone: 'positive' as const, label: 'Within budget' }
          : null;

  const previewHeading =
    !parsed.valid || plan.purchaseAmount > 0 ? 'After this purchase' : `${selectedLabel} outlook`;

  const hasPurchaseDraft = purchase !== '' || purchaseBadInput;

  return (
    <section className="surface-card overflow-hidden" aria-labelledby="planner-heading">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
        <h2 id="planner-heading" className="flex items-center gap-2 font-semibold text-fg">
          <CalendarDays size={18} className="text-accent" aria-hidden="true" />
          Monthly planner
        </h2>
        <select
          aria-label="Planner month"
          className="cursor-pointer rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm text-fg transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
          value={selectedMonth}
          onChange={(event) => {
            setMonth(event.target.value);
            clearPurchase();
          }}
        >
          {months.map((key) => (
            <option key={key} value={key}>
              {formatMonthKey(key, settings.locale)}
            </option>
          ))}
        </select>
      </div>

      <div className="grid md:grid-cols-2">
        <div className="space-y-4 p-5">
          <div>
            <p className="text-sm text-muted">Recorded spending</p>
            <p className="text-3xl font-semibold tracking-tight text-fg tabular">
              {money(plan.recordedExpense)}
            </p>
          </div>
          <p className="text-sm text-muted">{comparisonText}</p>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-3">
              <label className="block text-sm font-medium text-fg" htmlFor="purchase">
                Try a purchase ({settings.currency})
              </label>
              {hasPurchaseDraft ? (
                <button
                  type="button"
                  onClick={() => {
                    clearPurchase();
                    purchaseInputRef.current?.focus();
                  }}
                  className="text-xs font-medium text-muted transition-colors hover:text-fg"
                >
                  Clear
                </button>
              ) : null}
            </div>
            <input
              ref={purchaseInputRef}
              id="purchase"
              type="number"
              inputMode="decimal"
              min="0"
              max={MAX_AMOUNT}
              step="any"
              placeholder="0"
              value={purchase}
              aria-invalid={!parsed.valid || undefined}
              aria-describedby={parsed.valid ? 'purchase-hint' : 'purchase-error'}
              onChange={(event) => {
                setPurchase(event.target.value);
                setPurchaseBadInput(event.target.validity.badInput);
              }}
              className={cn(
                'w-full rounded-lg border bg-surface px-3 py-2 text-fg placeholder:text-subtle transition-colors focus:outline-none focus:ring-2',
                parsed.valid
                  ? 'border-border focus:border-accent focus:ring-accent/30'
                  : 'border-negative focus:border-negative focus:ring-negative/30',
              )}
            />
            <p id="purchase-hint" className="text-xs text-muted">
              Preview how an expense would affect {plan.isCurrentMonth ? 'this month' : selectedLabel}.
            </p>
          </div>
        </div>

        <div
          className="border-t border-border bg-surface-2 p-5 md:border-t-0 md:border-l"
          aria-live="polite"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-fg">{previewHeading}</h3>
            {parsed.valid && budgetBadge ? (
              <Badge tone={budgetBadge.tone}>{budgetBadge.label}</Badge>
            ) : null}
          </div>

          {parsed.valid ? (
            <>
              {plan.hasMonthlyBudget ? (
                <ProgressBar
                  value={plan.budgetPercent}
                  color={
                    plan.budgetStatus === 'over'
                      ? 'var(--negative)'
                      : plan.budgetStatus === 'warning'
                        ? 'var(--warning)'
                        : 'var(--accent)'
                  }
                  className="mb-4 bg-border"
                />
              ) : null}

              <dl className="space-y-3 text-sm">
                {plan.purchaseAmount > 0 ? (
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted">Projected spending</dt>
                    <dd className="shrink-0 whitespace-nowrap text-right font-semibold text-fg tabular">
                      {money(plan.projectedExpense)}
                    </dd>
                  </div>
                ) : null}

                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted">Net savings</dt>
                  <dd
                    className={cn(
                      'shrink-0 whitespace-nowrap text-right font-semibold tabular',
                      plan.netSavings < 0
                        ? 'text-negative'
                        : plan.netSavings > 0
                          ? 'text-positive'
                          : 'text-fg',
                    )}
                  >
                    {money(plan.netSavings)}
                  </dd>
                </div>

                {plan.hasMonthlyBudget ? (
                  <>
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-muted">
                        {plan.budgetRemaining < 0 ? 'Over budget by' : 'Budget left'}
                      </dt>
                      <dd
                        className={cn(
                          'shrink-0 whitespace-nowrap text-right font-semibold tabular',
                          plan.budgetRemaining < 0
                            ? 'text-negative'
                            : plan.budgetStatus === 'warning'
                              ? 'text-warning'
                              : 'text-fg',
                        )}
                      >
                        {money(Math.abs(plan.budgetRemaining))}
                      </dd>
                    </div>

                    {plan.daysLeft !== null && plan.dailyAllowance !== null ? (
                      <div className="flex items-baseline justify-between gap-3">
                        <dt className="text-muted">
                          Daily allowance · {plan.daysLeft}{' '}
                          {plan.daysLeft === 1 ? 'day' : 'days'} left
                        </dt>
                        <dd
                          className={cn(
                            'shrink-0 whitespace-nowrap text-right font-semibold tabular',
                            plan.budgetRemaining < 0
                              ? 'text-negative'
                              : plan.budgetRemaining === 0
                                ? 'text-warning'
                                : 'text-fg',
                          )}
                        >
                          {money(plan.dailyAllowance)}
                        </dd>
                      </div>
                    ) : null}
                  </>
                ) : null}

                {plan.hasSavingsGoal ? (
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted">
                      {plan.savingsDelta > 0
                        ? 'Savings goal surplus'
                        : plan.savingsDelta === 0
                          ? 'Savings goal'
                          : 'Savings goal gap'}
                    </dt>
                    <dd
                      className={cn(
                        'shrink-0 whitespace-nowrap text-right font-semibold tabular',
                        plan.savingsDelta >= 0
                          ? 'text-positive'
                          : plan.netSavings < 0
                            ? 'text-negative'
                            : 'text-warning',
                      )}
                    >
                      {plan.savingsDelta === 0 ? 'Met' : money(Math.abs(plan.savingsDelta))}
                    </dd>
                  </div>
                ) : null}
              </dl>

              {plan.income === 0 && (plan.projectedExpense > 0 || plan.hasSavingsGoal) ? (
                <p className="mt-3 text-xs text-muted">
                  No income recorded for {selectedLabel} yet.
                </p>
              ) : !plan.hasMonthlyBudget && !plan.hasSavingsGoal ? (
                <p className="mt-3 text-xs text-muted">
                  Set a monthly budget or savings target to see budget room and daily allowance.
                </p>
              ) : null}
            </>
          ) : (
            <p id="purchase-error" role="alert" className="text-sm font-medium text-negative">
              {errorMessage}
            </p>
          )}

          <Link
            className="mt-5 inline-block text-sm font-semibold text-accent underline underline-offset-4 transition-colors hover:text-accent-hover"
            to="/budgets"
          >
            Adjust budget and savings target
          </Link>
        </div>
      </div>
    </section>
  );
}
