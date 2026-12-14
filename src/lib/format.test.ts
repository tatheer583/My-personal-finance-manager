import { describe, expect, it } from 'vitest';
import {
  addMonths,
  currentMonthKey,
  daysInMonth,
  formatCompact,
  formatCompactCurrency,
  formatCurrency,
  isDayInRange,
  monthEndISO,
  percentOf,
  roundMoney,
  todayISO,
} from './format';

describe('formatCompact', () => {
  it('keeps small values readable instead of collapsing them to 0k', () => {
    expect(formatCompact(0)).toBe('0');
    expect(formatCompact(750)).toBe('750');
    expect(formatCompact(1_500)).toBe('1.5K');
    expect(formatCompact(12_400)).toBe('12K');
    expect(formatCompact(1_250_000)).toBe('1.3M');
  });
});

describe('formatCompactCurrency', () => {
  it('falls back gracefully for an unknown currency code', () => {
    expect(formatCompactCurrency(1500, 'PKR', 'en-PK')).toContain('1.5');
  });
});

describe('isDayInRange', () => {
  it('compares calendar days inclusively', () => {
    expect(isDayInRange('2026-03-05', '2026-03-01', '2026-03-31')).toBe(true);
    expect(isDayInRange('2026-03-05', '2026-03-06', null)).toBe(false);
    expect(isDayInRange('2026-03-05', null, null)).toBe(true);
  });
});

describe('addMonths', () => {
  it('rolls over year boundaries', () => {
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-06', 0)).toBe('2026-06');
  });
});

describe('percentOf', () => {
  it('clamps to the 0-100 range', () => {
    expect(percentOf(50, 100)).toBe(50);
    expect(percentOf(150, 100)).toBe(100);
    expect(percentOf(-10, 100)).toBe(0);
    expect(percentOf(10, 0)).toBe(0);
  });
});

describe('todayISO / currentMonthKey', () => {
  it('uses local time rather than UTC', () => {
    // 23:30 local on the 31st must not roll over to the next day in UTC.
    const lateEvening = new Date(2026, 2, 31, 23, 30);
    expect(todayISO(lateEvening)).toBe('2026-03-31');
    expect(currentMonthKey(lateEvening)).toBe('2026-03');
  });
});

describe('roundMoney / formatCurrency', () => {
  it('eliminates IEEE 754 drift and negative zero', () => {
    expect(roundMoney(1000.3 - 1000.1 - 0.2)).toBe(0);
    expect(Object.is(roundMoney(-0), -0)).toBe(false);
    expect(roundMoney(1.005)).toBe(1.01);
    expect(formatCurrency(-0, 'PKR', 'en-PK')).not.toContain('-');
    expect(formatCurrency(-0.001, 'PKR', 'en-PK')).not.toContain('-');
  });
});

describe('daysInMonth / monthEndISO', () => {
  it('returns exact month lengths including leap years', () => {
    expect(daysInMonth('2026-02')).toBe(28);
    expect(daysInMonth('2028-02')).toBe(29);
    expect(daysInMonth('2026-04')).toBe(30);
    expect(daysInMonth('2026-12')).toBe(31);
    expect(monthEndISO('2026-02')).toBe('2026-02-28');
    expect(monthEndISO('2028-02')).toBe('2028-02-29');
    expect(monthEndISO('2026-04')).toBe('2026-04-30');
  });
});
