'use client';

import * as React from 'react';
import { useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import {
  createLoanAction,
  markEmiPaidAction,
  softDeleteLoanAction,
  unmarkEmiPaidAction,
  updateLoanAction,
} from '@/lib/actions/loans';
import { DeleteConfirmDialog } from '@/components/ui/delete-confirm-dialog';
import { calculateMonthlyEMI } from '@/lib/finance-math';
import {
  formatINR,
  formatISTDate,
  istDateTimeLocalToISO,
  toISTDateKey,
  toISTDateTimeLocalValue,
} from '@/lib/format';
import type { AccountBalance, AppSettings, EmiRecord, LoanSummary } from '@/lib/types';
import {
  Plus,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Calculator,
  Pencil,
  Trash2,
  RotateCcw,
  AlertCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface LoansViewProps {
  loans: LoanSummary[];
  emis: EmiRecord[];
  accounts: AccountBalance[];
  settings: AppSettings;
}

export function LoansView({ loans, emis, accounts, settings }: LoansViewProps) {
  const [expandedLoanId, setExpandedLoanId] = useState<string | null>(
    loans[0]?.id ?? null
  );
  const [addOpen, setAddOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState<LoanSummary | null>(null);
  const [deletingLoan, setDeletingLoan] = useState<LoanSummary | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [payingEmi, setPayingEmi] = useState<{
    emi: EmiRecord;
    loan: LoanSummary;
  } | null>(null);

  // Add/Edit Loan Form
  const [lender, setLender] = useState('');
  const [loanName, setLoanName] = useState('');
  const [principal, setPrincipal] = useState('');
  const [interestRate, setInterestRate] = useState('9.5');
  const [tenureMonths, setTenureMonths] = useState('24');
  const [emiAmount, setEmiAmount] = useState('');
  const [emiDate, setEmiDate] = useState('5');
  const [startDate, setStartDate] = useState(toISTDateKey(new Date()));
  const [prePaidCount, setPrePaidCount] = useState('0');
  const [openingOutstanding, setOpeningOutstanding] = useState('');
  const [defaultAccountId, setDefaultAccountId] = useState(
    accounts.find((a) => a.account_type === 'bank')?.id ?? accounts[0]?.id ?? ''
  );
  const [notes, setNotes] = useState('');
  const [regenerateSchedule, setRegenerateSchedule] = useState(true);

  // Mark Paid Form
  const [payAccountId, setPayAccountId] = useState(
    accounts.find((a) => a.account_type === 'bank')?.id ?? accounts[0]?.id ?? ''
  );
  const [payMode, setPayMode] = useState('Auto Debit / NACH');
  const [payDateTime, setPayDateTime] = useState(toISTDateTimeLocalValue(new Date()));
  const [payNote, setPayNote] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [todayKey] = useState(() => toISTDateKey(new Date()));
  const [in15DaysKey] = useState(() =>
    toISTDateKey(new Date(Date.now() + 15 * 86_400_000))
  );

  const loanById = useMemo(
    () => new Map(loans.map((l) => [l.id, l])),
    [loans]
  );

  const reminders = useMemo(() => {
    return emis
      .filter((e) => e.status === 'pending' && e.due_date <= in15DaysKey)
      .sort((a, b) => a.due_date.localeCompare(b.due_date));
  }, [emis, in15DaysKey]);

  const totalOriginalPrincipal = loans.reduce(
    (s, l) => s + Number(l.principal),
    0
  );
  const totalOutstanding = loans.reduce(
    (s, l) => s + Number(l.outstanding_balance),
    0
  );
  const totalPrincipalPaid = Math.max(
    0,
    Math.round((totalOriginalPrincipal - totalOutstanding) * 100) / 100
  );
  const monthlyEmiCommitment = loans
    .filter((l) => l.pending_emis > 0)
    .reduce((s, l) => s + Number(l.emi_amount), 0);

  function handleAutoCalculateEmi() {
    const p = Number(principal);
    const r = Number(interestRate);
    const n = Number(tenureMonths);
    if (p > 0 && n > 0) {
      setEmiAmount(String(calculateMonthlyEMI(p, r, n)));
    }
  }

  function openAddLoan() {
    setEditingLoan(null);
    setError(null);
    setLender('');
    setLoanName('');
    setPrincipal('');
    setInterestRate('9.5');
    setTenureMonths('24');
    setEmiAmount('');
    setEmiDate('5');
    setStartDate(toISTDateKey(new Date()));
    setPrePaidCount('0');
    setOpeningOutstanding('');
    setDefaultAccountId(
      accounts.find((a) => a.account_type === 'bank')?.id ?? accounts[0]?.id ?? ''
    );
    setNotes('');
    setRegenerateSchedule(true);
    setAddOpen(true);
  }

  function openEditLoan(loan: LoanSummary) {
    const loanEmis = emis.filter((e) => e.loan_id === loan.id);
    const prePaid = loanEmis.filter((e) => e.is_preexisting).length;
    setEditingLoan(loan);
    setError(null);
    setLender(loan.lender);
    setLoanName(loan.loan_name);
    setPrincipal(String(loan.principal));
    setInterestRate(String(loan.interest_rate));
    setTenureMonths(String(loan.tenure_months));
    setEmiAmount(String(loan.emi_amount));
    setEmiDate(String(loan.emi_date));
    setStartDate(loan.start_date);
    setPrePaidCount(String(prePaid));
    setOpeningOutstanding(String(loan.opening_outstanding));
    setDefaultAccountId(loan.default_account_id ?? '');
    setNotes(loan.notes ?? '');
    setRegenerateSchedule(true);
    setAddOpen(true);
  }

  function openPayModal(emi: EmiRecord, loan: LoanSummary) {
    setPayingEmi({ emi, loan });
    setPayAccountId(
      loan.default_account_id ??
        accounts.find((a) => a.account_type === 'bank')?.id ??
        accounts[0]?.id ??
        ''
    );
    setPayMode('Auto Debit / NACH');
    setPayDateTime(toISTDateTimeLocalValue(new Date()));
    setPayNote(`EMI #${emi.installment_number}/${loan.tenure_months} - ${loan.loan_name}`);
    setError(null);
  }

  async function handleSaveLoan(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const p = Number(principal);
      const r = Number(interestRate || 0);
      const n = Number(tenureMonths);
      const computedEmi = emiAmount ? Number(emiAmount) : calculateMonthlyEMI(p, r, n);
      const prePaid = Number(prePaidCount || 0);
      const openOutVal =
        openingOutstanding !== '' ? Number(openingOutstanding) : p;

      if (editingLoan) {
        const res = await updateLoanAction(editingLoan.id, {
          lender,
          loan_name: loanName,
          principal: p,
          interest_rate: r,
          tenure_months: n,
          emi_amount: computedEmi,
          emi_date: Number(emiDate || 5),
          start_date: startDate,
          pre_paid_count: prePaid,
          opening_outstanding: openOutVal,
          default_account_id: defaultAccountId || null,
          notes,
          regenerate_schedule: regenerateSchedule,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setAddOpen(false);
        setExpandedLoanId(editingLoan.id);
      } else {
        const res = await createLoanAction({
          lender,
          loan_name: loanName,
          principal: p,
          interest_rate: r,
          tenure_months: n,
          emi_amount: computedEmi,
          emi_date: Number(emiDate || 5),
          start_date: startDate,
          pre_paid_count: prePaid,
          opening_outstanding: openOutVal,
          default_account_id: defaultAccountId || null,
          notes,
        });

        if (!res.ok) {
          setError(res.error);
          return;
        }
        setAddOpen(false);
        setExpandedLoanId(res.id);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmMarkPaid(e: React.FormEvent) {
    e.preventDefault();
    if (!payingEmi) return;
    setError(null);
    setSaving(true);
    try {
      const res = await markEmiPaidAction({
        emiId: payingEmi.emi.id,
        accountId: payAccountId,
        paymentMode: payMode,
        paidAtIso: istDateTimeLocalToISO(payDateTime),
        note: payNote,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setPayingEmi(null);
    } finally {
      setSaving(false);
    }
  }

  async function handleUndoPaid(emiId: string) {
    setSaving(true);
    try {
      await unmarkEmiPaidAction(emiId);
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDeleteLoan() {
    if (!deletingLoan) return;
    setDeleteError(null);
    setSaving(true);
    try {
      const res = await softDeleteLoanAction(deletingLoan.id);
      if (!res.ok) {
        setDeleteError(res.error);
        return;
      }
      setDeletingLoan(null);
    } finally {
      setSaving(false);
    }
  }

  const assetAccounts = accounts.filter((a) => a.account_type !== 'credit_card');

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Loans &amp; EMIs
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Track principal paid vs remaining balance; marking an EMI paid auto-creates a Cash Out entry
          </p>
        </div>

        <Button onClick={openAddLoan}>
          <Plus className="h-4 w-4" />
          Add Loan
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="border-rose-200/70 bg-rose-50/40">
          <CardContent className="p-3.5 sm:p-4">
            <p className="text-[11px] font-semibold uppercase text-rose-700">
              Remaining Principal
            </p>
            <p className="tabular-nums mt-1 text-lg font-bold text-rose-700 sm:text-xl">
              {formatINR(totalOutstanding)}
            </p>
          </CardContent>
        </Card>
        <Card className="border-emerald-200/70 bg-emerald-50/40">
          <CardContent className="p-3.5 sm:p-4">
            <p className="text-[11px] font-semibold uppercase text-emerald-700">
              Principal Paid
            </p>
            <p className="tabular-nums mt-1 text-lg font-bold text-emerald-700 sm:text-xl">
              {formatINR(totalPrincipalPaid)}
            </p>
            <p className="text-[10px] text-emerald-700/80">
              of {formatINR(totalOriginalPrincipal)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5 sm:p-4">
            <p className="text-[11px] font-semibold uppercase text-slate-500">
              Monthly EMI Total
            </p>
            <p className="tabular-nums mt-1 text-lg font-bold text-slate-900 sm:text-xl">
              {formatINR(monthlyEmiCommitment)}
            </p>
          </CardContent>
        </Card>
        <Card className="border-amber-200/70 bg-amber-50/50">
          <CardContent className="p-3.5 sm:p-4">
            <p className="text-[11px] font-semibold uppercase text-amber-800">
              Due Soon / Overdue
            </p>
            <p className="tabular-nums mt-1 text-lg font-bold text-amber-800 sm:text-xl">
              {reminders.length}
            </p>
            <p className="text-[10px] text-amber-700">
              {loans.filter((l) => l.pending_emis > 0).length} active loans
            </p>
          </CardContent>
        </Card>
      </div>

      {/* EMI Reminders */}
      {reminders.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/60">
          <CardContent className="space-y-2.5 p-4">
            <div className="flex items-center gap-2 text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <h2 className="text-sm font-bold">Upcoming &amp; Overdue EMI Reminders</h2>
            </div>
            <div className="divide-y divide-amber-200/60 rounded-xl bg-white/80 px-3">
              {reminders.map((emi) => {
                const loan = loanById.get(emi.loan_id);
                if (!loan) return null;
                const isOverdue = emi.due_date < todayKey;
                return (
                  <div
                    key={emi.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          {loan.loan_name} · {loan.lender}
                        </p>
                        <Badge variant={isOverdue ? 'danger' : 'warning'}>
                          {isOverdue ? 'Overdue' : 'Due Soon'}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-500">
                        EMI #{emi.installment_number} · Due{' '}
                        {formatISTDate(`${emi.due_date}T00:00:00+05:30`)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="tabular-nums text-sm font-bold text-slate-900">
                        {formatINR(emi.amount)}
                      </span>
                      <Button
                        size="sm"
                        variant="success"
                        onClick={() => openPayModal(emi, loan)}
                      >
                        Mark Paid
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Loans List & Schedules */}
      {loans.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <CalendarClock className="mb-3 h-10 w-10 text-slate-300" />
            <p className="text-sm font-semibold text-slate-800">No loans tracked yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Add home, car, personal, or bike loans to generate EMI schedules and reminders.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {loans.map((loan) => {
            const loanEmis = emis.filter((e) => e.loan_id === loan.id);
            const isExpanded = expandedLoanId === loan.id;

            const principalNum = Number(loan.principal);
            const remainingNum = Number(loan.outstanding_balance);
            const principalPaid = Math.max(
              0,
              Math.round((principalNum - remainingNum) * 100) / 100
            );
            const principalPaidPct =
              principalNum > 0
                ? Math.min(100, Math.round((principalPaid / principalNum) * 100))
                : 0;
            const emiProgressPct =
              loan.total_emis > 0
                ? Math.round((loan.paid_emis / loan.total_emis) * 100)
                : 0;
            const appPrincipalPaid = Math.max(
              0,
              Math.round((Number(loan.opening_outstanding) - remainingNum) * 100) / 100
            );
            const priorPrincipalPaid = Math.max(
              0,
              Math.round((principalNum - Number(loan.opening_outstanding)) * 100) / 100
            );

            return (
              <Card key={loan.id} className="overflow-hidden">
                <div className="p-4 sm:p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">
                          {loan.loan_name}
                        </h3>
                        <Badge variant="secondary">{loan.lender}</Badge>
                        <Badge variant="default">{loan.interest_rate}% p.a.</Badge>
                      </div>
                      <p className="text-xs text-slate-500">
                        Total Principal: {formatINR(principalNum)} · EMI: {formatINR(loan.emi_amount)}/mo on {loan.emi_date}th · {loan.paid_emis}/{loan.total_emis} EMIs paid
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                      <div className="mr-1 sm:text-right">
                        <p className="text-[11px] font-medium text-slate-400">
                          Remaining Principal
                        </p>
                        <p className="tabular-nums text-lg font-bold text-rose-600">
                          {formatINR(remainingNum)}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openEditLoan(loan)}
                        title="Edit Loan"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                        onClick={() => {
                          setDeleteError(null);
                          setDeletingLoan(loan);
                        }}
                        title="Delete Loan"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setExpandedLoanId(isExpanded ? null : loan.id)
                        }
                      >
                        {isExpanded ? (
                          <>
                            Hide <ChevronUp className="h-4 w-4" />
                          </>
                        ) : (
                          <>
                            Schedule <ChevronDown className="h-4 w-4" />
                          </>
                        )}
                      </Button>
                    </div>
                  </div>

                  {/* Principal Paid Breakdown */}
                  <div className="mt-3.5 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-xs">
                    <div>
                      <p className="text-[10px] font-semibold uppercase text-slate-400">
                        Principal Paid
                      </p>
                      <p className="tabular-nums font-bold text-emerald-700">
                        {formatINR(principalPaid)}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {principalPaidPct}% of {formatINR(principalNum)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase text-slate-400">
                        Remaining
                      </p>
                      <p className="tabular-nums font-bold text-rose-600">
                        {formatINR(remainingNum)}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {loan.pending_emis} EMIs left
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase text-slate-400">
                        EMI Paid (App)
                      </p>
                      <p className="tabular-nums font-bold text-slate-900">
                        {formatINR(loan.total_paid_via_app)}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {priorPrincipalPaid > 0
                          ? `Prior ${formatINR(priorPrincipalPaid)} + App ${formatINR(appPrincipalPaid)}`
                          : `Principal ${formatINR(appPrincipalPaid)}`}
                      </p>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="mt-3 space-y-1">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all"
                        style={{ width: `${principalPaidPct}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>
                        {principalPaidPct}% principal paid · {emiProgressPct}% EMIs done
                      </span>
                      {loan.next_emi_due_date ? (
                        <span>
                          Next EMI:{' '}
                          {formatISTDate(`${loan.next_emi_due_date}T00:00:00+05:30`)}
                        </span>
                      ) : (
                        <span className="font-semibold text-emerald-600">Fully Paid</span>
                      )}
                    </div>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/70 p-3 sm:p-4">
                    <div className="mb-2.5 flex items-center justify-between">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                        Installment Schedule ({loanEmis.length})
                      </p>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                        disabled={saving}
                        onClick={() => {
                          setDeleteError(null);
                          setDeletingLoan(loan);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove Loan
                      </Button>
                    </div>

                    <div className="max-h-96 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                      {loanEmis.map((emi) => {
                        const isOverdue = emi.status === 'pending' && emi.due_date < todayKey;
                        return (
                          <div
                            key={emi.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs sm:px-4"
                          >
                            <div className="flex items-center gap-2.5">
                              {emi.status === 'paid' ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                              ) : (
                                <Clock
                                  className={cn(
                                    'h-4 w-4 shrink-0',
                                    isOverdue ? 'text-rose-600' : 'text-amber-500'
                                  )}
                                />
                              )}
                              <div>
                                <p className="font-semibold text-slate-800">
                                  EMI #{emi.installment_number} ·{' '}
                                  {formatISTDate(`${emi.due_date}T00:00:00+05:30`)}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {emi.is_preexisting
                                    ? 'Pre-paid before tracking'
                                    : emi.status === 'paid'
                                    ? `Paid via ${emi.paid_account?.name ?? 'Account'} by ${emi.payer?.full_name ?? 'Member'} (Principal ${formatINR(emi.principal_component)})`
                                    : `Principal ${formatINR(emi.principal_component)} + Interest ${formatINR(emi.interest_component)}`}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2.5">
                              <span className="tabular-nums font-bold text-slate-900">
                                {formatINR(emi.amount)}
                              </span>
                              {emi.status === 'pending' ? (
                                <Button
                                  size="sm"
                                  variant={isOverdue ? 'destructive' : 'success'}
                                  onClick={() => openPayModal(emi, loan)}
                                >
                                  Mark Paid
                                </Button>
                              ) : !emi.is_preexisting ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={saving}
                                  onClick={() => handleUndoPaid(emi.id)}
                                  title="Revert to pending and soft-delete linked Cashbook entry"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                </Button>
                              ) : (
                                <Badge variant="secondary">Prior</Badge>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Add / Edit Loan Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingLoan ? 'Edit Loan & Schedule' : 'Add Loan & Generate EMI Schedule'}
            </DialogTitle>
            <DialogDescription>
              {editingLoan
                ? 'Update loan terms safely. Any EMIs already marked paid in Cashbook remain untouched.'
                : 'Creates reducing-balance amortization installments automatically.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveLoan} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="loan-name">Loan Name</Label>
                <Input
                  id="loan-name"
                  required
                  placeholder="e.g. Home Loan"
                  value={loanName}
                  onChange={(e) => setLoanName(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="loan-lender">Lender</Label>
                <Input
                  id="loan-lender"
                  required
                  placeholder="e.g. HDFC Bank"
                  value={lender}
                  onChange={(e) => setLender(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <Label htmlFor="loan-principal">Principal (₹)</Label>
                <Input
                  id="loan-principal"
                  type="number"
                  required
                  min="1"
                  value={principal}
                  onChange={(e) => setPrincipal(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="loan-rate">Rate (% p.a.)</Label>
                <Input
                  id="loan-rate"
                  type="number"
                  step="0.01"
                  min="0"
                  value={interestRate}
                  onChange={(e) => setInterestRate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="loan-tenure">Tenure (mo)</Label>
                <Input
                  id="loan-tenure"
                  type="number"
                  required
                  min="1"
                  max="600"
                  value={tenureMonths}
                  onChange={(e) => setTenureMonths(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label htmlFor="loan-emi">Monthly EMI (₹)</Label>
                  <button
                    type="button"
                    onClick={handleAutoCalculateEmi}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline"
                  >
                    <Calculator className="h-3 w-3" /> Calc
                  </button>
                </div>
                <Input
                  id="loan-emi"
                  type="number"
                  step="0.01"
                  required
                  min="1"
                  value={emiAmount}
                  onChange={(e) => setEmiAmount(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="loan-emi-day">EMI Day (1-31)</Label>
                <Input
                  id="loan-emi-day"
                  type="number"
                  min="1"
                  max="31"
                  required
                  value={emiDate}
                  onChange={(e) => setEmiDate(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="loan-start">First EMI Date</Label>
                <Input
                  id="loan-start"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="loan-acct">Default Payment Account</Label>
                <Select
                  id="loan-acct"
                  value={defaultAccountId}
                  onChange={(e) => setDefaultAccountId(e.target.value)}
                >
                  <option value="">Select later</option>
                  {assetAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
              <div className="space-y-1">
                <Label htmlFor="loan-prepaid">Already Paid EMIs (Prior)</Label>
                <Input
                  id="loan-prepaid"
                  type="number"
                  min="0"
                  value={prePaidCount}
                  onChange={(e) => setPrePaidCount(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="loan-open-out">Opening Balance (₹)</Label>
                <Input
                  id="loan-open-out"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Equals principal if new"
                  value={openingOutstanding}
                  onChange={(e) => setOpeningOutstanding(e.target.value)}
                />
              </div>
            </div>

            {editingLoan && (
              <label className="flex items-start gap-2 rounded-xl border border-indigo-200 bg-indigo-50/50 px-3 py-2 text-xs text-indigo-900">
                <input
                  type="checkbox"
                  checked={regenerateSchedule}
                  onChange={(e) => setRegenerateSchedule(e.target.checked)}
                  className="mt-0.5 accent-indigo-600"
                />
                <span>
                  Regenerate pending EMI dates &amp; split using updated details (keeps all Cashbook-paid EMIs safe)
                </span>
              </label>
            )}

            <div className="space-y-1">
              <Label htmlFor="loan-notes">Notes</Label>
              <Textarea
                id="loan-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Loan account number or remarks..."
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving
                  ? 'Saving...'
                  : editingLoan
                  ? 'Save Loan Changes'
                  : 'Create Loan'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={Boolean(deletingLoan)}
        onOpenChange={(o) => !o && setDeletingLoan(null)}
        title="Delete Loan & EMI Schedule"
        description="This soft-deletes the loan and its EMI schedule (existing paid EMI Cashbook entries remain in Cashbook unless deleted individually)."
        itemLabel={
          deletingLoan
            ? `${deletingLoan.loan_name} (${deletingLoan.lender}) · Remaining ${formatINR(deletingLoan.outstanding_balance)}`
            : undefined
        }
        confirmWord="DELETE"
        busy={saving}
        error={deleteError}
        onConfirm={handleConfirmDeleteLoan}
      />

      {/* Mark EMI Paid Dialog */}
      <Dialog open={Boolean(payingEmi)} onOpenChange={(o) => !o && setPayingEmi(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark EMI Paid &amp; Log Cash Out</DialogTitle>
            <DialogDescription>
              {payingEmi
                ? `EMI #${payingEmi.emi.installment_number} for ${payingEmi.loan.loan_name} (${formatINR(payingEmi.emi.amount)}) will auto-create a Cash Out entry.`
                : ''}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmMarkPaid} className="space-y-3.5">
            <div className="space-y-1">
              <Label htmlFor="emi-pay-acct">Paid From Account</Label>
              <Select
                id="emi-pay-acct"
                value={payAccountId}
                onChange={(e) => setPayAccountId(e.target.value)}
                required
              >
                {assetAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatINR(a.current_balance)})
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="emi-pay-mode">Payment Mode</Label>
                <Select
                  id="emi-pay-mode"
                  value={payMode}
                  onChange={(e) => setPayMode(e.target.value)}
                >
                  {settings.payment_modes.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="emi-pay-time">Paid Date &amp; Time (IST)</Label>
                <Input
                  id="emi-pay-time"
                  type="datetime-local"
                  value={payDateTime}
                  onChange={(e) => setPayDateTime(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="emi-pay-note">Note</Label>
              <Input
                id="emi-pay-note"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPayingEmi(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="success" disabled={saving}>
                {saving ? 'Recording...' : 'Confirm & Create Cash Out'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
