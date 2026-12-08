'use client';

import * as React from 'react';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { TransactionModal } from '@/components/cashbook/transaction-modal';
import {
  formatINR,
  formatISTDate,
  formatISTTime,
  getNextDayOfMonthIST,
  toISTDateKey,
  toISTMonthKey,
} from '@/lib/format';
import type {
  AccountBalance,
  AppSettings,
  Category,
  CreditCardSummary,
  EmiRecord,
  LoanSummary,
  MemberProfile,
  Party,
  TransactionRecord,
  TransactionType,
} from '@/lib/types';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Wallet,
  Banknote,
  Building2,
  CalendarClock,
  CreditCard,
  MailCheck,
  ArrowRight,
  TrendingUp,
  TrendingDown,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface DashboardViewProps {
  profile: MemberProfile;
  accounts: AccountBalance[];
  transactions: TransactionRecord[];
  categories: Category[];
  parties: Party[];
  loans: LoanSummary[];
  emis: EmiRecord[];
  cards: CreditCardSummary[];
  settings: AppSettings;
  pendingImportsCount: number;
}

export function DashboardView({
  profile,
  accounts,
  transactions,
  categories,
  parties: initialParties,
  loans,
  emis,
  cards,
  settings,
  pendingImportsCount,
}: DashboardViewProps) {
  const [parties, setParties] = useState<Party[]>(initialParties);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalType, setModalType] = useState<TransactionType>('cash_out');

  const [todayLabel] = useState(() => formatISTDate(new Date()));
  const [todayKey] = useState(() => toISTDateKey(new Date()));
  const [thisMonthKey] = useState(() => toISTMonthKey(new Date()));
  const [in15DaysKey] = useState(() =>
    toISTDateKey(new Date(Date.now() + 15 * 86_400_000))
  );

  const metrics = useMemo(() => {
    const cashInHand = accounts
      .filter((a) => a.account_type === 'cash')
      .reduce((s, a) => s + Number(a.current_balance), 0);

    const bankAndUpi = accounts
      .filter((a) => a.account_type === 'bank' || a.account_type === 'upi')
      .reduce((s, a) => s + Number(a.current_balance), 0);

    const totalAssets = cashInHand + bankAndUpi;

    const cardLiabilities = cards.reduce((s, c) => s + Number(c.outstanding), 0);
    const loanLiabilities = loans.reduce((s, l) => s + Number(l.outstanding_balance), 0);
    const totalLiabilities = cardLiabilities + loanLiabilities;
    const netWorth = totalAssets - totalLiabilities;

    let totalIn = 0;
    let totalOut = 0;
    let monthIn = 0;
    let monthOut = 0;

    for (const tx of transactions) {
      if (tx.type === 'transfer') continue; // Transfers do NOT affect Income/Expense/Net Worth
      const amt = Number(tx.amount);
      const txMonth = toISTMonthKey(tx.occurred_at);
      if (tx.type === 'cash_in') {
        totalIn += amt;
        if (txMonth === thisMonthKey) monthIn += amt;
      } else if (tx.type === 'cash_out') {
        totalOut += amt;
        if (txMonth === thisMonthKey) monthOut += amt;
      }
    }

    return {
      cashInHand,
      bankAndUpi,
      totalAssets,
      cardLiabilities,
      loanLiabilities,
      totalLiabilities,
      netWorth,
      totalIn,
      totalOut,
      monthIn,
      monthOut,
      monthNet: monthIn - monthOut,
    };
  }, [accounts, cards, loans, transactions, thisMonthKey]);

  const loanMap = useMemo(() => new Map(loans.map((l) => [l.id, l])), [loans]);

  const upcomingEmis = useMemo(() => {
    return emis
      .filter((e) => e.status === 'pending' && e.due_date <= in15DaysKey)
      .sort((a, b) => a.due_date.localeCompare(b.due_date))
      .slice(0, 5);
  }, [emis, in15DaysKey]);

  const upcomingCards = useMemo(() => {
    return cards
      .map((card) => ({
        card,
        nextDue: getNextDayOfMonthIST(card.due_date),
      }))
      .filter((x) => x.nextDue.daysLeft <= 15 || x.card.outstanding > 0)
      .sort((a, b) => a.nextDue.daysLeft - b.nextDue.daysLeft)
      .slice(0, 4);
  }, [cards]);

  const recentEntries = transactions.slice(0, 6);

  function openQuickEntry(type: TransactionType) {
    setModalType(type);
    setModalOpen(true);
  }

  const maxMonthBar = Math.max(metrics.monthIn, metrics.monthOut, 1);

  return (
    <div className="space-y-5">
      {/* Greeting + Pending Import Alert */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Namaste, {profile.full_name}
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Shared INR summary · All dates in IST · {todayLabel}
          </p>
        </div>

        {/* Desktop Quick Actions */}
        <div className="hidden sm:flex sm:items-center sm:gap-2">
          <Button variant="success" onClick={() => openQuickEntry('cash_in')}>
            <ArrowDownLeft className="h-4 w-4" />
            Cash In
          </Button>
          <Button variant="destructive" onClick={() => openQuickEntry('cash_out')}>
            <ArrowUpRight className="h-4 w-4" />
            Cash Out
          </Button>
          <Button variant="default" onClick={() => openQuickEntry('transfer')}>
            <ArrowLeftRight className="h-4 w-4" />
            Transfer
          </Button>
        </div>
      </div>

      {pendingImportsCount > 0 && (
        <Link
          href="/imports"
          className="flex items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-indigo-900 transition hover:bg-indigo-100/80"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <MailCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold">
                {pendingImportsCount} Bank / UPI Alert{pendingImportsCount > 1 ? 's' : ''} Waiting Approval
              </p>
              <p className="text-xs text-indigo-700">
                Review parsed Gmail alerts before they hit your Cashbook
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-indigo-600" />
        </Link>
      )}

      {/* Net Worth Hero Card */}
      <Card className="overflow-hidden border-0 bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 text-white shadow-lg shadow-indigo-600/20">
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-indigo-200">
                <Wallet className="h-4 w-4" />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Combined Net Worth
                </span>
              </div>
              <p className="tabular-nums mt-1.5 text-3xl font-extrabold tracking-tight sm:text-4xl">
                {formatINR(metrics.netWorth)}
              </p>
              <p className="mt-1 text-xs text-indigo-200">
                Assets ({formatINR(metrics.totalAssets)}) − Liabilities ({formatINR(metrics.totalLiabilities)})
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:gap-5">
              <div className="rounded-xl bg-white/10 px-3.5 py-2.5 backdrop-blur-xs">
                <p className="text-[11px] font-medium text-indigo-200">Cash in Hand</p>
                <p className="tabular-nums mt-0.5 text-base font-bold sm:text-lg">
                  {formatINR(metrics.cashInHand)}
                </p>
              </div>
              <div className="rounded-xl bg-white/10 px-3.5 py-2.5 backdrop-blur-xs">
                <p className="text-[11px] font-medium text-indigo-200">Bank + UPI</p>
                <p className="tabular-nums mt-0.5 text-base font-bold sm:text-lg">
                  {formatINR(metrics.bankAndUpi)}
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Big Green / Red / Indigo Quick Buttons (Mobile-first!) */}
      <div className="grid grid-cols-3 gap-2.5 sm:hidden">
        <Button
          variant="success"
          size="lg"
          className="h-14 flex-col gap-0.5 rounded-2xl px-2 text-xs font-bold shadow-md shadow-emerald-600/20"
          onClick={() => openQuickEntry('cash_in')}
        >
          <ArrowDownLeft className="h-4 w-4" />
          Cash In
        </Button>
        <Button
          variant="destructive"
          size="lg"
          className="h-14 flex-col gap-0.5 rounded-2xl px-2 text-xs font-bold shadow-md shadow-rose-600/20"
          onClick={() => openQuickEntry('cash_out')}
        >
          <ArrowUpRight className="h-4 w-4" />
          Cash Out
        </Button>
        <Button
          variant="default"
          size="lg"
          className="h-14 flex-col gap-0.5 rounded-2xl px-2 text-xs font-bold shadow-md shadow-indigo-600/20"
          onClick={() => openQuickEntry('transfer')}
        >
          <ArrowLeftRight className="h-4 w-4" />
          Transfer
        </Button>
      </div>

      {/* 1-Tap AI Finance Guru CTA */}
      <Link href="/advisor" className="block group">
        <Card className="border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-emerald-50 transition-all hover:border-indigo-300 hover:shadow-sm">
          <CardContent className="flex items-center justify-between gap-3 p-3.5 sm:px-5 sm:py-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/25">
                <Sparkles className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-slate-900">
                    AI Finance Guru (हिंदी सलाहकार)
                  </p>
                  <Badge className="bg-indigo-100 text-indigo-800 hover:bg-indigo-100 text-[10px]">
                    Health Audit
                  </Badge>
                </div>
                <p className="truncate text-xs text-slate-600">
                  Loans, EMI, Credit Card और खर्च की गलतियाँ देखकर हिंदी में सलाह पाएं
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-indigo-600 transition-transform group-hover:translate-x-0.5" />
          </CardContent>
        </Card>
      </Link>

      {/* Total In / Total Out & This Month Income vs Expense */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="grid grid-cols-2 gap-3 lg:col-span-5">
          <Card className="border-emerald-200/70 bg-emerald-50/40">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-emerald-700">
                <span className="text-xs font-semibold uppercase">Total In</span>
                <TrendingUp className="h-4 w-4" />
              </div>
              <p className="tabular-nums mt-2 text-xl font-bold text-emerald-700 sm:text-2xl">
                {formatINR(metrics.totalIn)}
              </p>
              <p className="mt-1 text-[11px] text-emerald-700/80">
                All-time income entries
              </p>
            </CardContent>
          </Card>

          <Card className="border-rose-200/70 bg-rose-50/40">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-rose-700">
                <span className="text-xs font-semibold uppercase">Total Out</span>
                <TrendingDown className="h-4 w-4" />
              </div>
              <p className="tabular-nums mt-2 text-xl font-bold text-rose-700 sm:text-2xl">
                {formatINR(metrics.totalOut)}
              </p>
              <p className="mt-1 text-[11px] text-rose-700/80">
                All-time expense entries
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-1.5 text-slate-500">
                <Banknote className="h-3.5 w-3.5 text-indigo-600" />
                <span className="text-[11px] font-semibold uppercase">Loans Due</span>
              </div>
              <p className="tabular-nums mt-1.5 text-lg font-bold text-slate-900">
                {formatINR(metrics.loanLiabilities)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-1.5 text-slate-500">
                <Building2 className="h-3.5 w-3.5 text-rose-600" />
                <span className="text-[11px] font-semibold uppercase">Card Bills</span>
              </div>
              <p className="tabular-nums mt-1.5 text-lg font-bold text-slate-900">
                {formatINR(metrics.cardLiabilities)}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* This Month Income vs Expense */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle>This Month Income vs Expense</CardTitle>
              <p className="text-xs text-slate-500">
                {thisMonthKey} (Transfers excluded)
              </p>
            </div>
            <Badge variant={metrics.monthNet >= 0 ? 'success' : 'danger'}>
              Net {formatINR(metrics.monthNet, { showSign: true })}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-emerald-700">Income (Cash In)</span>
                <span className="tabular-nums text-emerald-700">
                  {formatINR(metrics.monthIn)}
                </span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${Math.round((metrics.monthIn / maxMonthBar) * 100)}%` }}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-rose-700">Expense (Cash Out)</span>
                <span className="tabular-nums text-rose-700">
                  {formatINR(metrics.monthOut)}
                </span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-rose-500 transition-all"
                  style={{ width: `${Math.round((metrics.monthOut / maxMonthBar) * 100)}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
              <span>
                Savings Rate:{' '}
                <strong className="text-slate-800">
                  {metrics.monthIn > 0
                    ? `${Math.round(((metrics.monthIn - metrics.monthOut) / metrics.monthIn) * 100)}%`
                    : '0%'}
                </strong>
              </span>
              <Link
                href="/reports"
                className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-700"
              >
                Full Reports <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Upcoming EMIs & Card Due Dates + Recent Entries */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Upcoming Obligations */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-indigo-600" />
              Upcoming EMIs &amp; Card Due Dates
            </CardTitle>
            <Link
              href="/loans"
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Manage
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {upcomingEmis.length === 0 && upcomingCards.length === 0 ? (
              <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                No EMIs or Credit Card bills due in the next 15 days.
              </p>
            ) : (
              <>
                {upcomingEmis.map((emi) => {
                  const loan = loanMap.get(emi.loan_id);
                  if (!loan) return null;
                  const overdue = emi.due_date < todayKey;
                  return (
                    <Link
                      key={emi.id}
                      href="/loans"
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5 transition hover:border-indigo-200"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-bold text-slate-900">
                            {loan.loan_name} (EMI #{emi.installment_number})
                          </span>
                          <Badge variant={overdue ? 'danger' : 'warning'} className="text-[10px]">
                            {overdue ? 'Overdue' : 'EMI Due'}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {loan.lender} · {formatISTDate(`${emi.due_date}T00:00:00+05:30`)}
                        </p>
                      </div>
                      <span className="tabular-nums text-sm font-bold text-slate-900">
                        {formatINR(emi.amount)}
                      </span>
                    </Link>
                  );
                })}

                {upcomingCards.map(({ card, nextDue }) => (
                  <Link
                    key={card.id}
                    href="/cards"
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5 transition hover:border-indigo-200"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <CreditCard className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                        <span className="truncate text-xs font-bold text-slate-900">
                          {card.card_name}
                        </span>
                        <Badge
                          variant={nextDue.daysLeft <= 5 && card.outstanding > 0 ? 'danger' : 'secondary'}
                          className="text-[10px]"
                        >
                          {nextDue.daysLeft === 0 ? 'Due Today' : `${nextDue.daysLeft}d`}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Due {formatISTDate(`${nextDue.dateKey}T00:00:00+05:30`)}
                      </p>
                    </div>
                    <span className="tabular-nums text-sm font-bold text-rose-600">
                      {formatINR(card.outstanding)}
                    </span>
                  </Link>
                ))}
              </>
            )}
          </CardContent>
        </Card>

        {/* Recent Cashbook Entries */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle>Recent Cashbook Activity</CardTitle>
            <Link
              href="/cashbook"
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              View All
            </Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {recentEntries.length === 0 ? (
              <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                No transactions yet. Tap Cash In or Cash Out to add your first entry!
              </p>
            ) : (
              recentEntries.map((tx) => {
                const isTransfer = tx.type === 'transfer';
                const isIn = tx.type === 'cash_in';
                const label = isTransfer
                  ? `${tx.account?.name ?? 'Account'} → ${tx.to_account?.name ?? 'Account'}`
                  : tx.party?.name || tx.category?.name || (isIn ? 'Cash In' : 'Cash Out');
                return (
                  <Link
                    key={tx.id}
                    href="/cashbook"
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2.5 transition hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {label}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        Entry by {tx.creator?.full_name ?? 'Member'} at{' '}
                        {formatISTTime(tx.occurred_at)} · {tx.account?.name}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'tabular-nums shrink-0 text-sm font-bold',
                        isTransfer
                          ? 'text-indigo-600'
                          : isIn
                          ? 'text-emerald-600'
                          : 'text-rose-600'
                      )}
                    >
                      {isTransfer
                        ? formatINR(tx.amount)
                        : isIn
                        ? `+${formatINR(tx.amount)}`
                        : `-${formatINR(tx.amount)}`}
                    </span>
                  </Link>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      <TransactionModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        initialType={modalType}
        accounts={accounts}
        categories={categories}
        parties={parties}
        settings={settings}
        onPartyCreated={(p) => setParties((prev) => [...prev, p])}
      />
    </div>
  );
}
