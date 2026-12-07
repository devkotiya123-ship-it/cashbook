export type AccountType = 'cash' | 'bank' | 'upi' | 'credit_card';
export type TransactionType = 'cash_in' | 'cash_out' | 'transfer';

export interface EmiScheduleRow {
  installmentNumber: number;
  dueDate: string; // YYYY-MM-DD
  amount: number;
  principalComponent: number;
  interestComponent: number;
  status: 'pending' | 'paid';
  isPreexisting: boolean;
}

/**
 * Standard reducing-balance monthly EMI calculator (Indian banking formula).
 */
export function calculateMonthlyEMI(
  principal: number,
  annualInterestRatePct: number,
  tenureMonths: number
): number {
  if (principal <= 0 || tenureMonths <= 0) return 0;
  if (annualInterestRatePct <= 0) {
    return Math.round((principal / tenureMonths) * 100) / 100;
  }
  const r = annualInterestRatePct / 12 / 100;
  const factor = Math.pow(1 + r, tenureMonths);
  const emi = (principal * r * factor) / (factor - 1);
  return Math.round(emi * 100) / 100;
}

/**
 * Adds months to a YYYY-MM-DD date while clamping to the target day-of-month (1-31).
 */
export function buildEmiDueDate(startDate: string, monthOffset: number, emiDay: number): string {
  const [yStr, mStr] = startDate.split('-');
  const startYear = Number(yStr);
  const startMonthZeroBased = Number(mStr) - 1;
  const totalMonths = startYear * 12 + startMonthZeroBased + monthOffset;
  const year = Math.floor(totalMonths / 12);
  const month = (totalMonths % 12) + 1;
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const day = Math.min(Math.max(1, emiDay), maxDay);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Generates an amortization schedule for a loan.
 * Supports ongoing loans via prePaidCount & openingOutstanding.
 */
export function generateLoanAmortizationSchedule(params: {
  principal: number;
  annualInterestRatePct: number;
  tenureMonths: number;
  emiAmount: number;
  emiDate: number;
  startDate: string;
  prePaidCount?: number;
  openingOutstanding?: number;
}): EmiScheduleRow[] {
  const {
    principal,
    annualInterestRatePct,
    tenureMonths,
    emiAmount,
    emiDate,
    startDate,
    prePaidCount = 0,
    openingOutstanding,
  } = params;

  const r = annualInterestRatePct > 0 ? annualInterestRatePct / 12 / 100 : 0;
  const rows: EmiScheduleRow[] = [];

  // If openingOutstanding is provided for an ongoing loan, use it for remaining EMIs
  let balance =
    prePaidCount > 0 && openingOutstanding !== undefined ? openingOutstanding : principal;

  // First record pre-paid installments if any
  for (let i = 1; i <= Math.min(prePaidCount, tenureMonths); i++) {
    rows.push({
      installmentNumber: i,
      dueDate: buildEmiDueDate(startDate, i - 1, emiDate),
      amount: Math.round(emiAmount * 100) / 100,
      principalComponent: 0,
      interestComponent: 0,
      status: 'paid',
      isPreexisting: true,
    });
  }

  const remainingCount = tenureMonths - Math.min(prePaidCount, tenureMonths);
  for (let idx = 1; idx <= remainingCount; idx++) {
    const installmentNumber = Math.min(prePaidCount, tenureMonths) + idx;
    const dueDate = buildEmiDueDate(startDate, installmentNumber - 1, emiDate);
    const interest = Math.round(balance * r * 100) / 100;

    let principalComp = Math.round((emiAmount - interest) * 100) / 100;
    if (principalComp < 0) principalComp = 0;

    const isLast = idx === remainingCount;
    if (isLast || principalComp >= balance) {
      principalComp = Math.round(balance * 100) / 100;
    }

    const rowAmount =
      isLast && balance > 0 && principalComp + interest < emiAmount
        ? Math.round((principalComp + interest) * 100) / 100
        : Math.round(emiAmount * 100) / 100;

    balance = Math.max(0, Math.round((balance - principalComp) * 100) / 100);

    rows.push({
      installmentNumber,
      dueDate,
      amount: rowAmount,
      principalComponent: principalComp,
      interestComponent: interest,
      status: 'pending',
      isPreexisting: false,
    });
  }

  return rows;
}

export interface LedgerTransactionLike {
  id: string;
  type: TransactionType;
  amount: number;
  account_id: string;
  to_account_id: string | null;
  occurred_at: string;
  created_at?: string;
}

export interface AccountOpeningLike {
  id: string;
  account_type: AccountType;
  opening_balance: number;
}

/**
 * Computes running balances chronologically (oldest -> newest) for either:
 * - A specific account_id (if selectedAccountId is provided), OR
 * - Combined CashBook liquid/net balance across selected accounts (excluding credit_card unless filtered).
 * Transfers within the viewed set net to 0 so they do not inflate income/expense.
 */
export function computeRunningBalances(
  transactions: LedgerTransactionLike[],
  accounts: AccountOpeningLike[],
  selectedAccountId?: string | null
): Record<string, number> {
  const accountMap = new Map(accounts.map((a) => [a.id, a]));

  let running = 0;
  if (selectedAccountId) {
    const acc = accountMap.get(selectedAccountId);
    if (acc) {
      running = acc.account_type === 'credit_card' ? -Number(acc.opening_balance) : Number(acc.opening_balance);
    }
  } else {
    // Overall liquid cashbook starting balance (Cash + Bank + UPI opening balances)
    for (const acc of accounts) {
      if (acc.account_type !== 'credit_card') {
        running += Number(acc.opening_balance);
      }
    }
  }

  // Sort oldest -> newest chronologically
  const chronological = [...transactions].sort((a, b) => {
    const timeDiff = new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime();
    if (timeDiff !== 0) return timeDiff;
    return new Date(a.created_at ?? a.occurred_at).getTime() - new Date(b.created_at ?? b.occurred_at).getTime();
  });

  const result: Record<string, number> = {};

  for (const tx of chronological) {
    const amt = Number(tx.amount);
    if (selectedAccountId) {
      if (tx.type === 'cash_in' && tx.account_id === selectedAccountId) {
        running += amt;
      } else if (tx.type === 'cash_out' && tx.account_id === selectedAccountId) {
        running -= amt;
      } else if (tx.type === 'transfer') {
        if (tx.account_id === selectedAccountId) running -= amt;
        if (tx.to_account_id === selectedAccountId) running += amt;
      }
    } else {
      const srcType = accountMap.get(tx.account_id)?.account_type;
      const dstType = tx.to_account_id ? accountMap.get(tx.to_account_id)?.account_type : undefined;

      if (tx.type === 'cash_in' && srcType !== 'credit_card') {
        running += amt;
      } else if (tx.type === 'cash_out' && srcType !== 'credit_card') {
        running -= amt;
      } else if (tx.type === 'transfer') {
        // Liquid -> Liquid nets to 0; Liquid -> Credit Card reduces liquid pool by amt
        if (srcType !== 'credit_card' && dstType === 'credit_card') {
          running -= amt;
        } else if (srcType === 'credit_card' && dstType !== 'credit_card') {
          running += amt;
        }
      }
    }
    result[tx.id] = Math.round(running * 100) / 100;
  }

  return result;
}
