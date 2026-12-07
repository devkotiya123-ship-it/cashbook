import { NextResponse, type NextRequest } from 'next/server';
import ExcelJS from 'exceljs';
import { createClient } from '@/lib/supabase/server';
import { isEmailAllowed } from '@/lib/auth-constants';
import {
  fetchCoreLookups,
  fetchLoansAndEmis,
  fetchTransactions,
} from '@/lib/data-queries';
import { formatISTDate, formatISTDateTime, formatISTTime, toISTMonthKey } from '@/lib/format';

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isEmailAllowed(user.email)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const month = request.nextUrl.searchParams.get('month') || '';

  const [{ accounts, settings }, allTransactions, { loans }] = await Promise.all([
    fetchCoreLookups(),
    fetchTransactions(),
    fetchLoansAndEmis(),
  ]);

  const transactions = month
    ? allTransactions.filter((t) => toISTMonthKey(t.occurred_at) === month)
    : allTransactions;

  const totalIn = transactions
    .filter((t) => t.type === 'cash_in')
    .reduce((s, t) => s + Number(t.amount), 0);
  const totalOut = transactions
    .filter((t) => t.type === 'cash_out')
    .reduce((s, t) => s + Number(t.amount), 0);

  const wb = new ExcelJS.Workbook();
  wb.creator = settings.book_name;
  wb.created = new Date();

  // Sheet 1: Summary
  const summarySheet = wb.addWorksheet('Summary');
  summarySheet.columns = [
    { header: 'Metric', key: 'metric', width: 32 },
    { header: 'Value', key: 'value', width: 28 },
  ];
  summarySheet.getRow(1).font = { bold: true };
  summarySheet.addRows([
    { metric: 'Book Name', value: settings.book_name },
    { metric: 'Period', value: month || 'All Time' },
    { metric: 'Exported At (IST)', value: formatISTDateTime(new Date()) },
    { metric: 'Total Cash In (INR)', value: totalIn },
    { metric: 'Total Cash Out (INR)', value: totalOut },
    { metric: 'Net Savings (INR)', value: totalIn - totalOut },
    { metric: 'Entries Included', value: transactions.length },
  ]);

  // Sheet 2: Transactions
  const txSheet = wb.addWorksheet('Cashbook Entries');
  txSheet.columns = [
    { header: 'Date (IST)', key: 'date', width: 14 },
    { header: 'Time (IST)', key: 'time', width: 12 },
    { header: 'Type', key: 'type', width: 12 },
    { header: 'Amount (INR)', key: 'amount', width: 15 },
    { header: 'Account', key: 'account', width: 20 },
    { header: 'To Account', key: 'toAccount', width: 20 },
    { header: 'Category', key: 'category', width: 20 },
    { header: 'Party', key: 'party', width: 20 },
    { header: 'Mode', key: 'mode', width: 16 },
    { header: 'Note', key: 'note', width: 30 },
    { header: 'Entry By', key: 'creator', width: 14 },
  ];
  txSheet.getRow(1).font = { bold: true };

  for (const tx of transactions) {
    txSheet.addRow({
      date: formatISTDate(tx.occurred_at),
      time: formatISTTime(tx.occurred_at),
      type: tx.type.toUpperCase(),
      amount: Number(tx.amount),
      account: tx.account?.name ?? '',
      toAccount: tx.to_account?.name ?? '',
      category: tx.category?.name ?? '',
      party: tx.party?.name ?? '',
      mode: tx.payment_mode,
      note: tx.note ?? '',
      creator: tx.creator?.full_name ?? '',
    });
  }

  // Sheet 3: Accounts
  const accSheet = wb.addWorksheet('Accounts');
  accSheet.columns = [
    { header: 'Account Name', key: 'name', width: 24 },
    { header: 'Type', key: 'type', width: 14 },
    { header: 'Institution', key: 'inst', width: 20 },
    { header: 'Opening Balance (INR)', key: 'opening', width: 22 },
    { header: 'Computed Balance (INR)', key: 'balance', width: 22 },
  ];
  accSheet.getRow(1).font = { bold: true };
  for (const a of accounts) {
    accSheet.addRow({
      name: a.name,
      type: a.account_type,
      inst: a.institution_name ?? '',
      opening: Number(a.opening_balance),
      balance: Number(a.current_balance),
    });
  }

  // Sheet 4: Loans
  const loanSheet = wb.addWorksheet('Loans');
  loanSheet.columns = [
    { header: 'Loan Name', key: 'name', width: 24 },
    { header: 'Lender', key: 'lender', width: 20 },
    { header: 'Principal (INR)', key: 'principal', width: 16 },
    { header: 'Interest %', key: 'rate', width: 12 },
    { header: 'EMI (INR)', key: 'emi', width: 14 },
    { header: 'Paid / Total EMIs', key: 'progress', width: 18 },
    { header: 'Outstanding (INR)', key: 'outstanding', width: 18 },
  ];
  loanSheet.getRow(1).font = { bold: true };
  for (const l of loans) {
    loanSheet.addRow({
      name: l.loan_name,
      lender: l.lender,
      principal: Number(l.principal),
      rate: Number(l.interest_rate),
      emi: Number(l.emi_amount),
      progress: `${l.paid_emis}/${l.total_emis}`,
      outstanding: Number(l.outstanding_balance),
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  const suffix = month || 'all';

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="cashbook-report-${suffix}.xlsx"`,
    },
  });
}
