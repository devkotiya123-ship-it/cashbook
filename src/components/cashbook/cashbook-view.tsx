'use client';

import * as React from 'react';
import { useDeferredValue, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input, Select } from '@/components/ui/input';
import { TransactionModal } from '@/components/cashbook/transaction-modal';
import { computeRunningBalances } from '@/lib/finance-math';
import {
  formatINR,
  formatISTGroupHeader,
  formatISTTime,
  toISTDateKey,
  toISTMonthKey,
} from '@/lib/format';
import type {
  AccountBalance,
  AppSettings,
  Category,
  MemberProfile,
  Party,
  TransactionRecord,
  TransactionType,
} from '@/lib/types';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Search,
  SlidersHorizontal,
  X,
  BookOpenText,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface CashbookViewProps {
  transactions: TransactionRecord[];
  accounts: AccountBalance[];
  categories: Category[];
  parties: Party[];
  members: MemberProfile[];
  settings: AppSettings;
  initialAccountId?: string;
}

export function CashbookView({
  transactions,
  accounts,
  categories,
  parties: initialParties,
  members,
  settings,
  initialAccountId = '',
}: CashbookViewProps) {
  const [parties, setParties] = useState<Party[]>(initialParties);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [visibleLimit, setVisibleLimit] = useState(80);
  const [showFilters, setShowFilters] = useState(Boolean(initialAccountId));
  const [datePreset, setDatePreset] = useState<'all' | 'today' | 'this_month' | 'custom'>('this_month');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [accountFilter, setAccountFilter] = useState(initialAccountId);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [memberFilter, setMemberFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [modalType, setModalType] = useState<TransactionType>('cash_out');
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);

  // True chronological running balance across ALL non-deleted entries (either overall liquid or per selected account)
  const runningBalances = useMemo(() => {
    return computeRunningBalances(
      transactions,
      accounts,
      accountFilter || null
    );
  }, [transactions, accounts, accountFilter]);

  const [todayIST] = useState(() => toISTDateKey(new Date()));
  const [thisMonthIST] = useState(() => toISTMonthKey(new Date()));

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();

    return transactions.filter((tx) => {
      const txDateKey = toISTDateKey(tx.occurred_at);
      if (datePreset === 'today' && txDateKey !== todayIST) return false;
      if (datePreset === 'this_month' && !txDateKey.startsWith(thisMonthIST)) return false;
      if (datePreset === 'custom') {
        if (startDate && txDateKey < startDate) return false;
        if (endDate && txDateKey > endDate) return false;
      }

      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;

      if (
        accountFilter &&
        tx.account_id !== accountFilter &&
        tx.to_account_id !== accountFilter
      ) {
        return false;
      }

      if (categoryFilter && tx.category_id !== categoryFilter) return false;
      if (memberFilter && tx.created_by !== memberFilter) return false;

      if (q) {
        const hay = [
          tx.note ?? '',
          tx.category?.name ?? '',
          tx.party?.name ?? '',
          tx.account?.name ?? '',
          tx.to_account?.name ?? '',
          tx.payment_mode ?? '',
          tx.creator?.full_name ?? '',
          String(tx.amount),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [
    transactions,
    deferredSearch,
    datePreset,
    todayIST,
    thisMonthIST,
    startDate,
    endDate,
    typeFilter,
    accountFilter,
    categoryFilter,
    memberFilter,
  ]);

  // Totals for the filtered view (transfers excluded from Income/Expense unless filtered by specific account)
  const totals = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    let transferTotal = 0;

    for (const tx of filtered) {
      const amt = Number(tx.amount);
      if (tx.type === 'cash_in') {
        totalIn += amt;
      } else if (tx.type === 'cash_out') {
        totalOut += amt;
      } else if (tx.type === 'transfer') {
        transferTotal += amt;
        if (accountFilter) {
          if (tx.to_account_id === accountFilter) totalIn += amt;
          if (tx.account_id === accountFilter) totalOut += amt;
        }
      }
    }

    return {
      totalIn,
      totalOut,
      net: totalIn - totalOut,
      transferTotal,
    };
  }, [filtered, accountFilter]);

  // Group visible entries by IST Date
  const visibleEntries = useMemo(
    () => filtered.slice(0, visibleLimit),
    [filtered, visibleLimit]
  );

  const grouped = useMemo(() => {
    const map = new Map<string, TransactionRecord[]>();
    for (const tx of visibleEntries) {
      const key = toISTDateKey(tx.occurred_at);
      const list = map.get(key) ?? [];
      list.push(tx);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [visibleEntries]);

  function openNewModal(txType: TransactionType) {
    setEditingTx(null);
    setModalType(txType);
    setModalOpen(true);
  }

  function openEditModal(tx: TransactionRecord) {
    setEditingTx(tx);
    setModalType(tx.type);
    setModalOpen(true);
  }

  function resetFilters() {
    setSearch('');
    setDatePreset('all');
    setStartDate('');
    setEndDate('');
    setTypeFilter('all');
    setAccountFilter('');
    setCategoryFilter('');
    setMemberFilter('');
  }

  const hasActiveFilters =
    Boolean(search) ||
    datePreset !== 'this_month' ||
    typeFilter !== 'all' ||
    Boolean(accountFilter) ||
    Boolean(categoryFilter) ||
    Boolean(memberFilter);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Cashbook
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            {filtered.length} entries · Indian Rupee (₹) · Running balance in IST
          </p>
        </div>

        {/* Desktop Quick Action Buttons */}
        <div className="hidden sm:flex sm:items-center sm:gap-2">
          <Button variant="success" onClick={() => openNewModal('cash_in')}>
            <ArrowDownLeft className="h-4 w-4" />
            Cash In
          </Button>
          <Button variant="destructive" onClick={() => openNewModal('cash_out')}>
            <ArrowUpRight className="h-4 w-4" />
            Cash Out
          </Button>
          <Button variant="default" onClick={() => openNewModal('transfer')}>
            <ArrowLeftRight className="h-4 w-4" />
            Transfer
          </Button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <Card className="border-emerald-200/70 bg-emerald-50/40">
          <CardContent className="p-3 sm:p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
              {accountFilter ? 'Inflows' : 'Total In'}
            </p>
            <p className="tabular-nums mt-1 text-base font-bold text-emerald-700 sm:text-xl">
              {formatINR(totals.totalIn)}
            </p>
          </CardContent>
        </Card>
        <Card className="border-rose-200/70 bg-rose-50/40">
          <CardContent className="p-3 sm:p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">
              {accountFilter ? 'Outflows' : 'Total Out'}
            </p>
            <p className="tabular-nums mt-1 text-base font-bold text-rose-700 sm:text-xl">
              {formatINR(totals.totalOut)}
            </p>
          </CardContent>
        </Card>
        <Card className="border-indigo-200/70 bg-indigo-50/40">
          <CardContent className="p-3 sm:p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
              Net Flow
            </p>
            <p
              className={cn(
                'tabular-nums mt-1 text-base font-bold sm:text-xl',
                totals.net >= 0 ? 'text-indigo-700' : 'text-rose-700'
              )}
            >
              {formatINR(totals.net, { showSign: true })}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Search & Filters */}
      <Card>
        <CardContent className="space-y-3 p-3.5 sm:p-4">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search note, party, category, account, amount..."
                className="pl-9"
              />
            </div>
            <Button
              type="button"
              variant={showFilters ? 'default' : 'outline'}
              onClick={() => setShowFilters((v) => !v)}
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span className="hidden sm:inline">Filters</span>
            </Button>
            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={resetFilters}
                title="Reset filters"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>

          {/* Quick Date Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['this_month', 'This Month'],
                ['today', 'Today'],
                ['all', 'All Time'],
                ['custom', 'Custom Dates'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setDatePreset(key)}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-semibold transition',
                  datePreset === key
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                )}
              >
                {label}
              </button>
            ))}

            {totals.transferTotal > 0 && !accountFilter && (
              <span className="ml-auto text-[11px] font-medium text-slate-500">
                Transfers excluded from In/Out: {formatINR(totals.transferTotal)}
              </span>
            )}
          </div>

          {datePreset === 'custom' && (
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                aria-label="Start date"
              />
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                aria-label="End date"
              />
            </div>
          )}

          {showFilters && (
            <div className="grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-4">
              <Select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'all' | TransactionType)}
                aria-label="Filter by type"
              >
                <option value="all">All Types</option>
                <option value="cash_in">Cash In</option>
                <option value="cash_out">Cash Out</option>
                <option value="transfer">Transfer</option>
              </Select>

              <Select
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value)}
                aria-label="Filter by account"
              >
                <option value="">All Accounts</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </Select>

              <Select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
              >
                <option value="">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </Select>

              <Select
                value={memberFilter}
                onChange={(e) => setMemberFilter(e.target.value)}
                aria-label="Filter by member"
              >
                <option value="">Both Members</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    By {m.full_name}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Big Mobile Action Buttons (CashBook Signature!) */}
      <div className="grid grid-cols-3 gap-2 sm:hidden">
        <Button
          variant="success"
          size="lg"
          className="h-12 flex-col gap-0.5 rounded-2xl px-2 text-xs font-bold shadow-md shadow-emerald-600/20"
          onClick={() => openNewModal('cash_in')}
        >
          <span className="flex items-center gap-1">
            <ArrowDownLeft className="h-4 w-4" /> Cash In
          </span>
        </Button>
        <Button
          variant="destructive"
          size="lg"
          className="h-12 flex-col gap-0.5 rounded-2xl px-2 text-xs font-bold shadow-md shadow-rose-600/20"
          onClick={() => openNewModal('cash_out')}
        >
          <span className="flex items-center gap-1">
            <ArrowUpRight className="h-4 w-4" /> Cash Out
          </span>
        </Button>
        <Button
          variant="default"
          size="lg"
          className="h-12 flex-col gap-0.5 rounded-2xl px-2 text-xs font-bold shadow-md shadow-indigo-600/20"
          onClick={() => openNewModal('transfer')}
        >
          <span className="flex items-center gap-1">
            <ArrowLeftRight className="h-4 w-4" /> Transfer
          </span>
        </Button>
      </div>

      {/* Date-grouped Cashbook List */}
      {grouped.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              <BookOpenText className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-800">No entries found</p>
            <p className="mt-1 max-w-xs text-xs text-slate-500">
              Tap Cash In, Cash Out, or Transfer above to record a transaction, or adjust your filters.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {grouped.map(([dateKey, rows]) => (
            <div key={dateKey} className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {formatISTGroupHeader(dateKey)}
                </h2>
                <span className="text-[11px] font-medium text-slate-400">
                  {rows.length} {rows.length === 1 ? 'entry' : 'entries'}
                </span>
              </div>

              <Card className="overflow-hidden divide-y divide-slate-100">
                {rows.map((tx) => {
                  const isTransfer = tx.type === 'transfer';
                  const isCashIn = tx.type === 'cash_in';
                  const isIncomingToFiltered =
                    isTransfer && accountFilter && tx.to_account_id === accountFilter;
                  const runningBal = runningBalances[tx.id];

                  const title = isTransfer
                    ? `${tx.account?.name ?? 'Account'} → ${tx.to_account?.name ?? 'Account'}`
                    : tx.party?.name || tx.category?.name || (isCashIn ? 'Cash In' : 'Cash Out');

                  const creatorName = tx.creator?.full_name ?? 'Member';

                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => openEditModal(tx)}
                      className="flex w-full items-start justify-between gap-3 px-3.5 py-3 text-left transition-colors hover:bg-slate-50/90 sm:px-4"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div
                          className={cn(
                            'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                            isTransfer
                              ? 'bg-indigo-50 text-indigo-600'
                              : isCashIn
                              ? 'bg-emerald-50 text-emerald-600'
                              : 'bg-rose-50 text-rose-600'
                          )}
                        >
                          {isTransfer ? (
                            <ArrowLeftRight className="h-4 w-4" />
                          ) : isCashIn ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4" />
                          )}
                        </div>

                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-sm font-semibold text-slate-900">
                              {title}
                            </p>
                            {tx.source === 'emi' && (
                              <Badge variant="warning" className="text-[10px]">
                                EMI
                              </Badge>
                            )}
                            {tx.source === 'card_payment' && (
                              <Badge variant="default" className="text-[10px]">
                                Card Bill
                              </Badge>
                            )}
                            {tx.source === 'email_import' && (
                              <Badge variant="secondary" className="text-[10px]">
                                Email Sync
                              </Badge>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            {!isTransfer && tx.category && (
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                                {tx.category.name}
                              </span>
                            )}
                            {!isTransfer && tx.account && (
                              <span className="rounded-md bg-indigo-50/80 px-1.5 py-0.5 font-medium text-indigo-700">
                                {tx.account.name}
                              </span>
                            )}
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5">
                              {tx.payment_mode}
                            </span>
                          </div>

                          {tx.note && (
                            <p className="line-clamp-1 text-xs text-slate-600">{tx.note}</p>
                          )}

                          <p className="text-[11px] text-slate-400">
                            Entry by <span className="font-medium text-slate-600">{creatorName}</span> at{' '}
                            {formatISTTime(tx.occurred_at)}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <p
                          className={cn(
                            'tabular-nums text-sm font-bold sm:text-base',
                            isTransfer
                              ? isIncomingToFiltered
                                ? 'text-emerald-600'
                                : 'text-indigo-600'
                              : isCashIn
                              ? 'text-emerald-600'
                              : 'text-rose-600'
                          )}
                        >
                          {isTransfer
                            ? isIncomingToFiltered
                              ? `+${formatINR(tx.amount)}`
                              : formatINR(tx.amount)
                            : isCashIn
                            ? `+${formatINR(tx.amount)}`
                            : `-${formatINR(tx.amount)}`}
                        </p>
                        {runningBal !== undefined && (
                          <p className="tabular-nums mt-0.5 text-[11px] font-medium text-slate-400">
                            Bal: {formatINR(runningBal)}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </Card>
            </div>
          ))}

          {filtered.length > visibleLimit && (
            <div className="flex justify-center pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setVisibleLimit((n) => n + 80)}
              >
                Show more ({filtered.length - visibleLimit} remaining)
              </Button>
            </div>
          )}
        </div>
      )}

      <TransactionModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        initialType={modalType}
        editingTransaction={editingTx}
        accounts={accounts}
        categories={categories}
        parties={parties}
        settings={settings}
        onPartyCreated={(p) => setParties((prev) => [...prev, p])}
      />
    </div>
  );
}
