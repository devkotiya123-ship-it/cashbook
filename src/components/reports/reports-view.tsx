'use client';

import * as React from 'react';
import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { exportCashbookPDF } from '@/lib/export-pdf';
import { formatINR, toISTMonthKey } from '@/lib/format';
import type { AppSettings, MemberProfile, TransactionRecord } from '@/lib/types';
import { Download, FileSpreadsheet, FileText, PieChart as PieIcon, BarChart3 } from 'lucide-react';

interface ReportsViewProps {
  transactions: TransactionRecord[];
  members: MemberProfile[];
  settings: AppSettings;
}

const CHART_COLORS = [
  '#4f46e5',
  '#10b981',
  '#f97316',
  '#ec4899',
  '#06b6d4',
  '#8b5cf6',
  '#eab308',
  '#e11d48',
  '#14b8a6',
  '#64748b',
];

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  const d = new Date(Date.UTC(Number(y), Number(m) - 1, 1));
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  }).format(d);
}

export function ReportsView({ transactions, members, settings }: ReportsViewProps) {
  const [selectedMonth, setSelectedMonth] = useState(() => toISTMonthKey(new Date()));
  const [scope, setScope] = useState<'month' | 'all'>('month');

  const scopedTransactions = useMemo(() => {
    if (scope === 'all') return transactions;
    return transactions.filter((t) => toISTMonthKey(t.occurred_at) === selectedMonth);
  }, [transactions, scope, selectedMonth]);

  const summary = useMemo(() => {
    let income = 0;
    let expense = 0;
    let transfers = 0;
    for (const tx of scopedTransactions) {
      const amt = Number(tx.amount);
      if (tx.type === 'cash_in') income += amt;
      else if (tx.type === 'cash_out') expense += amt;
      else transfers += amt;
    }
    const net = income - expense;
    const savingsRate = income > 0 ? Math.round((net / income) * 100) : 0;
    return { income, expense, transfers, net, savingsRate };
  }, [scopedTransactions]);

  // Expense by Category
  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; amount: number; color: string }>();
    for (const tx of scopedTransactions) {
      if (tx.type !== 'cash_out') continue;
      const key = tx.category?.name ?? 'Uncategorized';
      const color = tx.category?.color ?? '#64748b';
      const prev = map.get(key) ?? { name: key, amount: 0, color };
      prev.amount += Number(tx.amount);
      map.set(key, prev);
    }
    const total = Array.from(map.values()).reduce((s, c) => s + c.amount, 0);
    return Array.from(map.values())
      .sort((a, b) => b.amount - a.amount)
      .map((c, idx) => ({
        ...c,
        color: CHART_COLORS[idx % CHART_COLORS.length],
        pct: total > 0 ? (c.amount / total) * 100 : 0,
      }));
  }, [scopedTransactions]);

  // 6-month Income vs Expense Trend (ending at selectedMonth)
  const monthlyTrend = useMemo(() => {
    const [yStr, mStr] = selectedMonth.split('-');
    const baseYear = Number(yStr);
    const baseMonth = Number(mStr) - 1;
    const months: string[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(baseYear, baseMonth - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      months.push(key);
    }

    const bucket = new Map<string, { income: number; expense: number }>();
    for (const m of months) bucket.set(m, { income: 0, expense: 0 });

    for (const tx of transactions) {
      if (tx.type === 'transfer') continue;
      const mKey = toISTMonthKey(tx.occurred_at);
      const entry = bucket.get(mKey);
      if (!entry) continue;
      if (tx.type === 'cash_in') entry.income += Number(tx.amount);
      else if (tx.type === 'cash_out') entry.expense += Number(tx.amount);
    }

    return months.map((m) => ({
      month: formatMonthLabel(m),
      income: Math.round(bucket.get(m)?.income ?? 0),
      expense: Math.round(bucket.get(m)?.expense ?? 0),
    }));
  }, [transactions, selectedMonth]);

  // Member breakdown
  const memberSplit = useMemo(() => {
    return members.map((m) => {
      const memberTx = scopedTransactions.filter((t) => t.created_by === m.id);
      const inSum = memberTx
        .filter((t) => t.type === 'cash_in')
        .reduce((s, t) => s + Number(t.amount), 0);
      const outSum = memberTx
        .filter((t) => t.type === 'cash_out')
        .reduce((s, t) => s + Number(t.amount), 0);
      return {
        member: m,
        count: memberTx.length,
        inSum,
        outSum,
      };
    });
  }, [members, scopedTransactions]);

  function handleExportPDF() {
    exportCashbookPDF({
      bookName: settings.book_name,
      periodLabel: scope === 'month' ? selectedMonth : 'All Time',
      totalIn: summary.income,
      totalOut: summary.expense,
      categoryBreakdown,
      transactions: scopedTransactions,
    });
  }

  async function handleExportExcel() {
    const query = scope === 'month' ? `?month=${encodeURIComponent(selectedMonth)}` : '';
    const res = await fetch(`/api/export/excel${query}`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cashbook-report-${scope === 'month' ? selectedMonth : 'all'}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Reports &amp; Analytics
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Category breakdown, Income vs Expense trends &amp; PDF/Excel export (transfers excluded)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExportPDF}>
            <FileText className="h-4 w-4 text-rose-600" />
            Export PDF
          </Button>
          <Button variant="default" size="sm" onClick={handleExportExcel}>
            <FileSpreadsheet className="h-4 w-4" />
            Export Excel (.xlsx)
          </Button>
        </div>
      </div>

      {/* Period Picker */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3.5 sm:p-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setScope('month')}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                scope === 'month'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                scope === 'all'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All Time
            </button>
          </div>

          {scope === 'month' && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Month (IST):</span>
              <Input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-40"
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="border-emerald-200/70 bg-emerald-50/40">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase text-emerald-700">Income</p>
            <p className="tabular-nums mt-1 text-lg font-bold text-emerald-700 sm:text-xl">
              {formatINR(summary.income)}
            </p>
          </CardContent>
        </Card>
        <Card className="border-rose-200/70 bg-rose-50/40">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase text-rose-700">Expense</p>
            <p className="tabular-nums mt-1 text-lg font-bold text-rose-700 sm:text-xl">
              {formatINR(summary.expense)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase text-slate-500">Net Savings</p>
            <p
              className={`tabular-nums mt-1 text-lg font-bold sm:text-xl ${
                summary.net >= 0 ? 'text-indigo-700' : 'text-rose-700'
              }`}
            >
              {formatINR(summary.net, { showSign: true })}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase text-slate-500">Savings Rate</p>
            <p className="tabular-nums mt-1 text-lg font-bold text-slate-900 sm:text-xl">
              {summary.savingsRate}%
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Monthly Expense by Category */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PieIcon className="h-4 w-4 text-indigo-600" />
              Expense by Category
            </CardTitle>
          </CardHeader>
          <CardContent>
            {categoryBreakdown.length === 0 ? (
              <p className="py-12 text-center text-xs text-slate-500">
                No expense entries in this period.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <PieChart>
                      <Pie
                        data={categoryBreakdown}
                        dataKey="amount"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={86}
                        paddingAngle={2}
                      >
                        {categoryBreakdown.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value) => formatINR(Number(value))}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="space-y-2 border-t border-slate-100 pt-3">
                  {categoryBreakdown.map((c) => (
                    <div
                      key={c.name}
                      className="flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: c.color }}
                        />
                        <span className="truncate font-medium text-slate-800">
                          {c.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-slate-400">{c.pct.toFixed(1)}%</span>
                        <span className="tabular-nums font-bold text-slate-900">
                          {formatINR(c.amount)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Income vs Expense Trend */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-indigo-600" />
              Income vs Expense (6 Months)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v) => `₹${Math.round(Number(v) / 1000)}k`}
                  />
                  <Tooltip formatter={(value) => formatINR(Number(value))} />
                  <Legend />
                  <Bar
                    dataKey="income"
                    name="Cash In"
                    fill="#10b981"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="expense"
                    name="Cash Out"
                    fill="#f43f5e"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Member Split */}
            <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Entries by Member ({scope === 'month' ? selectedMonth : 'All Time'})
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {memberSplit.map((ms) => (
                  <div
                    key={ms.member.id}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-900">{ms.member.full_name}</p>
                      <p className="text-[11px] text-slate-500">{ms.count} entries</p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-semibold text-emerald-700">
                        +{formatINR(ms.inSum)}
                      </p>
                      <p className="font-semibold text-rose-700">
                        -{formatINR(ms.outSum)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              {summary.transfers > 0 && (
                <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
                  <span>Internal Transfers (Cash ↔ Bank/UPI / Card Bills)</span>
                  <Badge variant="secondary">{formatINR(summary.transfers)}</Badge>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Quick Download Banner */}
      <Card className="border-indigo-100 bg-indigo-50/40">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2.5 text-xs text-indigo-900">
            <Download className="h-4 w-4 text-indigo-600" />
            <span>
              Exports include IST timestamps, Indian currency values, and member attribution.
            </span>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={handleExportPDF}>
              PDF
            </Button>
            <Button size="sm" onClick={handleExportExcel}>
              Excel
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
