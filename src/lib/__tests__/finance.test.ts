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
import { buildFinanceAudit, buildOfflineAdvisorAnswer } from '@/lib/finance-advisor';
import type {
  AccountBalance,
  CreditCardSummary,
  EmiRecord,
  LoanSummary,
  TransactionRecord,
} from '@/lib/types';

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

describe('Hindi Finance Advisor Audit Engine', () => {
  it('computes principal paid, detects overdue EMIs, high card utilization, tracking gaps, and ranks high-interest loans first', () => {
    const accounts: AccountBalance[] = [
      {
        id: 'acc-cash',
        name: 'Shop Cash',
        account_type: 'cash',
        institution_name: null,
        account_number_last4: null,
        color: '#10b981',
        opening_balance: 5000,
        current_balance: 5000,
        signed_balance: 5000,
        total_in: 0,
        total_out: 0,
        transfer_in: 0,
        transfer_out: 0,
        is_default: false,
        created_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'acc-bank',
        name: 'HDFC Bank',
        account_type: 'bank',
        institution_name: 'HDFC',
        account_number_last4: '1234',
        color: '#4f46e5',
        opening_balance: 10000,
        current_balance: 8000,
        signed_balance: 8000,
        total_in: 30000,
        total_out: 2500,
        transfer_in: 0,
        transfer_out: 0,
        is_default: true,
        created_at: '2026-01-01T00:00:00Z',
      },
    ];

    const loans: LoanSummary[] = [
      {
        id: 'loan-home',
        loan_name: 'Home Loan',
        lender: 'SBI',
        principal: 500000,
        interest_rate: 8.5,
        tenure_months: 60,
        emi_amount: 10258,
        emi_date: 5,
        start_date: '2025-01-05',
        default_account_id: 'acc-bank',
        opening_outstanding: 500000,
        notes: null,
        created_at: '2025-01-01T00:00:00Z',
        outstanding_balance: 420000,
        total_emis: 60,
        paid_emis: 8,
        pending_emis: 52,
        total_paid_via_app: 90000,
        next_emi_due_date: '2026-12-05',
      },
      {
        id: 'loan-personal',
        loan_name: 'Personal Loan',
        lender: 'HDFC',
        principal: 100000,
        interest_rate: 15.5,
        tenure_months: 24,
        emi_amount: 4872,
        emi_date: 10,
        start_date: '2026-01-10',
        default_account_id: 'acc-bank',
        opening_outstanding: 100000,
        notes: null,
        created_at: '2026-01-01T00:00:00Z',
        outstanding_balance: 70000,
        total_emis: 24,
        paid_emis: 7,
        pending_emis: 17,
        total_paid_via_app: 35000,
        next_emi_due_date: '2026-12-01',
      },
    ];

    const emis: EmiRecord[] = [
      {
        id: 'emi-overdue',
        loan_id: 'loan-personal',
        installment_number: 8,
        due_date: '2026-12-01',
        amount: 4872,
        principal_component: 3900,
        interest_component: 972,
        status: 'pending',
        paid_at: null,
        paid_account_id: null,
        paid_by: null,
        transaction_id: null,
        is_preexisting: false,
      },
      {
        id: 'emi-upcoming',
        loan_id: 'loan-home',
        installment_number: 9,
        due_date: '2026-12-12',
        amount: 10258,
        principal_component: 7200,
        interest_component: 3058,
        status: 'pending',
        paid_at: null,
        paid_account_id: null,
        paid_by: null,
        transaction_id: null,
        is_preexisting: false,
      },
    ];

    const cards: CreditCardSummary[] = [
      {
        id: 'card-1',
        account_id: 'acc-card-1',
        card_name: 'HDFC Millennia',
        issuer: 'HDFC',
        last4: '4321',
        credit_limit: 50000,
        billing_date: 15,
        due_date: 5,
        holder_name: 'Shared',
        opening_outstanding: 0,
        outstanding: 28000,
        available_credit: 22000,
        utilization_pct: 56,
        created_at: '2026-01-01T00:00:00Z',
      },
    ];

    const transactions: TransactionRecord[] = [
      {
        id: 'tx-inc',
        occurred_at: '2026-12-01T10:00:00+05:30',
        type: 'cash_in',
        amount: 30000,
        account_id: 'acc-bank',
        to_account_id: null,
        category_id: 'cat-salary',
        party_id: null,
        payment_mode: 'bank',
        note: 'Salary',
        source: 'manual',
        created_by: 'u1',
        updated_by: 'u1',
        deleted_at: null,
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:00:00Z',
        category: { id: 'cat-salary', name: 'Salary', color: '#10b981', icon: 'wallet' },
      },
      {
        id: 'tx-exp-uncat',
        occurred_at: '2026-12-05T12:00:00+05:30',
        type: 'cash_out',
        amount: 2500,
        account_id: 'acc-bank',
        to_account_id: null,
        category_id: null,
        party_id: null,
        payment_mode: 'upi',
        note: null,
        source: 'manual',
        created_by: 'u1',
        updated_by: 'u1',
        deleted_at: null,
        created_at: '2026-12-05T12:00:00Z',
        updated_at: '2026-12-05T12:00:00Z',
      },
    ];

    const report = buildFinanceAudit({
      accounts,
      transactions,
      loans,
      emis,
      cards,
      pendingImportsCount: 2,
      todayKey: '2026-12-08',
    });

    expect(report.snapshot.totalLoanPrincipal).toBe(600000);
    expect(report.snapshot.totalLoanOutstanding).toBe(490000);
    expect(report.snapshot.totalPrincipalPaid).toBe(110000);
    expect(report.snapshot.loansRankedByInterest[0]?.loanName).toBe('Personal Loan');
    expect(report.snapshot.loansRankedByInterest[0]?.principalPaid).toBe(30000);
    expect(report.snapshot.overdueEmiCount).toBe(1);
    expect(report.snapshot.uncategorizedExpenseCount).toBe(1);

    const mistakeIds = report.mistakes.map((m) => m.id);
    expect(mistakeIds).toContain('overdue_emis');
    expect(mistakeIds).toContain('card_utilization');
    expect(mistakeIds).toContain('liquidity_crunch');
    expect(mistakeIds).toContain('loan_avalanche_priority');
    expect(mistakeIds).toContain('tracking_gaps');
    expect(report.healthScore).toBeLessThan(65);
  });

  it('gives a strong health score and Hindi strengths when cashflow, utilization, and emergency reserves are healthy', () => {
    const report = buildFinanceAudit({
      accounts: [
        {
          id: 'acc-bank',
          name: 'SBI Savings',
          account_type: 'bank',
          institution_name: 'SBI',
          account_number_last4: '5678',
          color: '#4f46e5',
          opening_balance: 200000,
          current_balance: 200000,
          signed_balance: 200000,
          total_in: 100000,
          total_out: 25000,
          transfer_in: 0,
          transfer_out: 0,
          is_default: true,
          created_at: '2026-01-01T00:00:00Z',
        },
      ],
      transactions: [
        {
          id: 'tx-in',
          occurred_at: '2026-12-01T09:00:00+05:30',
          type: 'cash_in',
          amount: 100000,
          account_id: 'acc-bank',
          to_account_id: null,
          category_id: 'cat-1',
          party_id: null,
          payment_mode: 'bank',
          note: 'Business profit',
          source: 'manual',
          created_by: 'u1',
          updated_by: 'u1',
          deleted_at: null,
          created_at: '2026-12-01T09:00:00Z',
          updated_at: '2026-12-01T09:00:00Z',
          category: { id: 'cat-1', name: 'Business', color: '#10b981', icon: 'wallet' },
        },
        {
          id: 'tx-out',
          occurred_at: '2026-12-04T09:00:00+05:30',
          type: 'cash_out',
          amount: 25000,
          account_id: 'acc-bank',
          to_account_id: null,
          category_id: 'cat-2',
          party_id: null,
          payment_mode: 'upi',
          note: 'Household expenses',
          source: 'manual',
          created_by: 'u1',
          updated_by: 'u1',
          deleted_at: null,
          created_at: '2026-12-04T09:00:00Z',
          updated_at: '2026-12-04T09:00:00Z',
          category: { id: 'cat-2', name: 'Home', color: '#ef4444', icon: 'home' },
        },
      ],
      loans: [],
      emis: [],
      cards: [
        {
          id: 'card-ok',
          account_id: 'acc-card-ok',
          card_name: 'ICICI Amazon',
          issuer: 'ICICI',
          last4: '9999',
          credit_limit: 100000,
          billing_date: 20,
          due_date: 10,
          holder_name: 'Shared',
          opening_outstanding: 0,
          outstanding: 5000,
          available_credit: 95000,
          utilization_pct: 5,
          created_at: '2026-01-01T00:00:00Z',
        },
      ],
      pendingImportsCount: 0,
      todayKey: '2026-12-08',
    });

    expect(report.healthScore).toBeGreaterThanOrEqual(90);
    expect(report.mistakes).toHaveLength(0);
    expect(report.strengthsHindi.length).toBeGreaterThan(0);
  });

  it('builds a helpful Hindi offline CA answer when live cloud models hit temporary 503 traffic', () => {
    const report = buildFinanceAudit({
      accounts: [],
      transactions: [],
      loans: [],
      emis: [],
      cards: [],
      pendingImportsCount: 0,
      todayKey: '2026-12-08',
    });

    const hindiAnswer = buildOfflineAdvisorAnswer(report, 'कौन सा लोन पहले बंद करूँ?', 'hindi');
    expect(hindiAnswer).toContain('Health Score');
    expect(hindiAnswer).toContain('एक्शन प्लान');

    const hinglishAnswer = buildOfflineAdvisorAnswer(report, 'budget plan', 'hinglish');
    expect(hinglishAnswer).toContain('CashBook numbers');
  });
});
