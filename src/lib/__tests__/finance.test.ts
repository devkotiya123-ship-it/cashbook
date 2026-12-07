import { describe, expect, it } from 'vitest';
import { getAllowedMember, isEmailAllowed } from '@/lib/auth-constants';
import {
  formatIndianNumber,
  formatINR,
  formatINRPlain,
  getNextDayOfMonthIST,
  istDateTimeLocalToISO,
  toISTDateKey,
  toISTMonthKey,
} from '@/lib/format';
import {
  calculateMonthlyEMI,
  computeRunningBalances,
  generateLoanAmortizationSchedule,
} from '@/lib/finance-math';
import { parseBankAlertEmail } from '@/lib/email-parser';

describe('Auth Allowlist', () => {
  it('allows only Pawan and Dev emails regardless of case/whitespace', () => {
    expect(isEmailAllowed('pavankotiya142@gmail.com')).toBe(true);
    expect(isEmailAllowed('  PavanKotiya142@Gmail.com ')).toBe(true);
    expect(isEmailAllowed('devkotiya123@gmail.com')).toBe(true);
    expect(getAllowedMember('devkotiya123@gmail.com')?.name).toBe('Dev');
    expect(getAllowedMember('pavankotiya142@gmail.com')?.phone).toBe('9111547890');
  });

  it('blocks any unauthorized email', () => {
    expect(isEmailAllowed('stranger@gmail.com')).toBe(false);
    expect(isEmailAllowed('pavankotiya142@yahoo.com')).toBe(false);
    expect(isEmailAllowed('')).toBe(false);
    expect(isEmailAllowed(null)).toBe(false);
  });
});

describe('INR Formatting & IST Dates', () => {
  it('formats numbers using Indian numbering system', () => {
    expect(formatIndianNumber(165728)).toBe('1,65,728');
    expect(formatINR(165728)).toBe('₹1,65,728');
    expect(formatINR(165728.5)).toBe('₹1,65,728.50');
    expect(formatINR(-2500)).toBe('-₹2,500');
    expect(formatINRPlain(165728)).toBe('Rs. 1,65,728.00');
  });

  it('converts timestamps accurately in IST (+05:30)', () => {
    // 2026-12-07T20:00:00Z is 2026-12-08 01:30 AM IST!
    expect(toISTDateKey('2026-12-07T20:00:00.000Z')).toBe('2026-12-08');
    expect(toISTMonthKey('2026-12-07T20:00:00.000Z')).toBe('2026-12');

    const utcIso = istDateTimeLocalToISO('2026-12-07T18:00');
    expect(utcIso).toBe('2026-12-07T12:30:00.000Z');
  });

  it('computes next credit card due date in IST', () => {
    const ref = new Date('2026-12-07T06:00:00.000Z'); // 2026-12-07 IST
    expect(getNextDayOfMonthIST(10, ref)).toEqual({
      dateKey: '2026-12-10',
      daysLeft: 3,
    });
    expect(getNextDayOfMonthIST(5, ref)).toEqual({
      dateKey: '2027-01-05',
      daysLeft: 29,
    });
  });
});

describe('Financial Math: Running Balance & Loans', () => {
  it('computes running balances accurately and keeps Cash<->Bank transfers neutral overall', () => {
    const accounts = [
      { id: 'cash', account_type: 'cash' as const, opening_balance: 5000 },
      { id: 'bank', account_type: 'bank' as const, opening_balance: 20000 },
      { id: 'card', account_type: 'credit_card' as const, opening_balance: 4000 },
    ];

    const txs = [
      {
        id: 't1',
        type: 'cash_in' as const,
        amount: 10000,
        account_id: 'bank',
        to_account_id: null,
        occurred_at: '2026-12-01T10:00:00Z',
      },
      {
        id: 't2',
        type: 'transfer' as const,
        amount: 3000,
        account_id: 'bank',
        to_account_id: 'cash',
        occurred_at: '2026-12-02T10:00:00Z',
      },
      {
        id: 't3',
        type: 'cash_out' as const,
        amount: 1200,
        account_id: 'cash',
        to_account_id: null,
        occurred_at: '2026-12-03T10:00:00Z',
      },
      {
        id: 't4',
        type: 'transfer' as const,
        amount: 4000,
        account_id: 'bank',
        to_account_id: 'card',
        occurred_at: '2026-12-04T10:00:00Z',
      },
    ];

    // Overall liquid pool starts at 5000 + 20000 = 25000
    const overall = computeRunningBalances(txs, accounts, null);
    expect(overall.t1).toBe(35000); // +10000 salary
    expect(overall.t2).toBe(35000); // Bank -> Cash transfer leaves liquid pool unchanged!
    expect(overall.t3).toBe(33800); // -1200 cash expense
    expect(overall.t4).toBe(29800); // -4000 liquid paid toward credit card debt

    // Per-account Cash view: starts 5000, receives +3000 transfer, spends -1200 -> 6800
    const cashOnly = computeRunningBalances(txs, accounts, 'cash');
    expect(cashOnly.t2).toBe(8000);
    expect(cashOnly.t3).toBe(6800);

    // Per-account Credit Card view: starts -4000 debt, receives +4000 payment -> 0
    const cardOnly = computeRunningBalances(txs, accounts, 'card');
    expect(cardOnly.t4).toBe(0);
  });

  it('calculates EMI and full amortization schedule', () => {
    const emi = calculateMonthlyEMI(100000, 12, 12);
    expect(emi).toBeCloseTo(8884.88, 2);

    const schedule = generateLoanAmortizationSchedule({
      principal: 100000,
      annualInterestRatePct: 12,
      tenureMonths: 12,
      emiAmount: emi,
      emiDate: 5,
      startDate: '2026-12-05',
    });

    expect(schedule).toHaveLength(12);
    expect(schedule[0].dueDate).toBe('2026-12-05');
    expect(schedule[1].dueDate).toBe('2027-01-05');

    const totalPrincipalRepaid = schedule.reduce((s, r) => s + r.principalComponent, 0);
    expect(Math.round(totalPrincipalRepaid)).toBe(100000);
  });
});

describe('Indian Bank/UPI/Card Email Parser', () => {
  it('parses HDFC UPI debit alert', () => {
    const res = parseBankAlertEmail({
      from: 'alerts@hdfcbank.net',
      subject: 'HDFC Bank UPI transaction alert',
      body: 'Rs. 1,450.00 debited from A/c XX4321 on 07-12-2026 at Swiggy Instamart via UPI.',
    });
    expect(res.matched).toBe(true);
    expect(res.type).toBe('cash_out');
    expect(res.amount).toBe(1450);
    expect(res.accountLast4).toBe('4321');
    expect(res.paymentMode).toBe('UPI');
    expect(res.merchant).toContain('Swiggy');
  });

  it('parses ICICI Credit Card spend alert', () => {
    const res = parseBankAlertEmail({
      from: 'credit_cards@icicibank.com',
      subject: 'Transaction Alert on ICICI Credit Card XX5678',
      body: 'INR 3,299.00 spent on ICICI Credit Card ending 5678 at Amazon India on 07-12-2026.',
    });
    expect(res.matched).toBe(true);
    expect(res.type).toBe('cash_out');
    expect(res.amount).toBe(3299);
    expect(res.accountLast4).toBe('5678');
    expect(res.paymentMode).toBe('Credit Card');
  });

  it('parses SBI salary credit alert', () => {
    const res = parseBankAlertEmail({
      from: 'alerts@sbi.co.in',
      subject: 'Credit Alert',
      body: 'Your A/c XX9012 is credited with Rs. 65,000.00 on 01-12-2026 towards Salary Deposit via NEFT.',
    });
    expect(res.matched).toBe(true);
    expect(res.type).toBe('cash_in');
    expect(res.amount).toBe(65000);
    expect(res.paymentMode).toBe('NEFT');
  });

  it('ignores OTP alerts without debit/spend', () => {
    const res = parseBankAlertEmail({
      subject: 'OTP for your transaction',
      body: 'Your One Time Password is 482910 for Rs. 500. Do not share OTP.',
    });
    expect(res.matched).toBe(false);
  });
});
