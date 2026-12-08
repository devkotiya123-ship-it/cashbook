'use client';

import * as React from 'react';
import { useState } from 'react';
import Link from 'next/link';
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
import { Input, Label, Select } from '@/components/ui/input';
import {
  createCreditCardAction,
  payCreditCardBillAction,
  softDeleteCreditCardAction,
  updateCreditCardMetadataAction,
} from '@/lib/actions/cards';
import { DeleteConfirmDialog } from '@/components/ui/delete-confirm-dialog';
import {
  formatINR,
  formatISTDate,
  getNextDayOfMonthIST,
  istDateTimeLocalToISO,
  toISTDateTimeLocalValue,
} from '@/lib/format';
import type { AccountBalance, AppSettings, CreditCardSummary } from '@/lib/types';
import {
  CreditCard,
  Plus,
  Pencil,
  Trash2,
  IndianRupee,
  ExternalLink,
  Calendar,
  AlertCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface CardsViewProps {
  cards: CreditCardSummary[];
  accounts: AccountBalance[];
  settings: AppSettings;
}

export function CardsView({ cards, accounts, settings }: CardsViewProps) {
  const [addOpen, setAddOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCardSummary | null>(null);
  const [deletingCard, setDeletingCard] = useState<CreditCardSummary | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [payingCard, setPayingCard] = useState<CreditCardSummary | null>(null);

  // Add/Edit card state
  const [cardName, setCardName] = useState('');
  const [issuer, setIssuer] = useState('');
  const [last4, setLast4] = useState('');
  const [creditLimit, setCreditLimit] = useState('100000');
  const [openingOutstanding, setOpeningOutstanding] = useState('0');
  const [billingDate, setBillingDate] = useState('15');
  const [dueDate, setDueDate] = useState('5');
  const [holderName, setHolderName] = useState('Shared');

  // Pay Bill state
  const assetAccounts = accounts.filter((a) => a.account_type !== 'credit_card');
  const [fromAccountId, setFromAccountId] = useState(
    assetAccounts.find((a) => a.account_type === 'bank')?.id ?? assetAccounts[0]?.id ?? ''
  );
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState('UPI');
  const [payDateTime, setPayDateTime] = useState(toISTDateTimeLocalValue(new Date()));
  const [payNote, setPayNote] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalOutstanding = cards.reduce((s, c) => s + Number(c.outstanding), 0);
  const totalLimit = cards.reduce((s, c) => s + Number(c.credit_limit), 0);
  const totalAvailable = Math.max(0, totalLimit - totalOutstanding);
  const overallUtil =
    totalLimit > 0 ? Math.round((totalOutstanding / totalLimit) * 1000) / 10 : 0;

  function openAdd() {
    setEditingCard(null);
    setCardName('');
    setIssuer('');
    setLast4('');
    setCreditLimit('100000');
    setOpeningOutstanding('0');
    setBillingDate('15');
    setDueDate('5');
    setHolderName('Shared');
    setError(null);
    setAddOpen(true);
  }

  function openEdit(card: CreditCardSummary) {
    setEditingCard(card);
    setCardName(card.card_name);
    setIssuer(card.issuer);
    setLast4(card.last4 ?? '');
    setCreditLimit(String(card.credit_limit));
    setBillingDate(String(card.billing_date));
    setDueDate(String(card.due_date));
    setHolderName(card.holder_name ?? 'Shared');
    setError(null);
    setAddOpen(true);
  }

  function requestDeleteCard(card: CreditCardSummary) {
    setDeleteError(null);
    setDeletingCard(card);
  }

  async function handleConfirmDeleteCard() {
    if (!deletingCard) return;
    setDeleteError(null);
    setSaving(true);
    try {
      const res = await softDeleteCreditCardAction(deletingCard.account_id);
      if (!res.ok) {
        setDeleteError(res.error);
        return;
      }
      setDeletingCard(null);
      setAddOpen(false);
    } finally {
      setSaving(false);
    }
  }

  function openPayBill(card: CreditCardSummary) {
    setPayingCard(card);
    setFromAccountId(
      assetAccounts.find((a) => a.account_type === 'bank')?.id ??
        assetAccounts[0]?.id ??
        ''
    );
    setPayAmount(card.outstanding > 0 ? String(card.outstanding) : '');
    setPayMode('UPI');
    setPayDateTime(toISTDateTimeLocalValue(new Date()));
    setPayNote(`Bill payment for ${card.card_name}`);
    setError(null);
  }

  async function handleSaveCard(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = editingCard
        ? await updateCreditCardMetadataAction(editingCard.id, editingCard.account_id, {
            card_name: cardName,
            issuer,
            last4,
            credit_limit: Number(creditLimit || 0),
            billing_date: Number(billingDate || 15),
            due_date: Number(dueDate || 5),
            holder_name: holderName,
          })
        : await createCreditCardAction({
            card_name: cardName,
            issuer,
            last4,
            credit_limit: Number(creditLimit || 0),
            opening_outstanding: Number(openingOutstanding || 0),
            billing_date: Number(billingDate || 15),
            due_date: Number(dueDate || 5),
            holder_name: holderName,
          });

      if (!res.ok) {
        setError(res.error);
        return;
      }
      setAddOpen(false);
    } finally {
      setSaving(false);
    }
  }

  async function handlePayBill(e: React.FormEvent) {
    e.preventDefault();
    if (!payingCard) return;
    setError(null);
    setSaving(true);
    try {
      const res = await payCreditCardBillAction({
        cardAccountId: payingCard.account_id,
        cardName: payingCard.card_name,
        fromAccountId,
        amount: Number(payAmount),
        paymentMode: payMode,
        occurredAtIso: istDateTimeLocalToISO(payDateTime),
        note: payNote,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setPayingCard(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Credit Cards
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Track card outstanding, due dates, utilization &amp; record bill payments via Transfer
          </p>
        </div>

        <Button onClick={openAdd}>
          <Plus className="h-4 w-4" />
          Add Credit Card
        </Button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="border-rose-200/70 bg-rose-50/40">
          <CardContent className="p-3.5 sm:p-4">
            <p className="text-[11px] font-semibold uppercase text-rose-700">
              Total Outstanding
            </p>
            <p className="tabular-nums mt-1 text-lg font-bold text-rose-700 sm:text-xl">
              {formatINR(totalOutstanding)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5 sm:p-4">
            <p className="text-[11px] font-semibold uppercase text-slate-500">
              Total Credit Limit
            </p>
            <p className="tabular-nums mt-1 text-lg font-bold text-slate-900 sm:text-xl">
              {formatINR(totalLimit)}
            </p>
          </CardContent>
        </Card>
        <Card className="border-emerald-200/70 bg-emerald-50/40">
          <CardContent className="p-3.5 sm:p-4">
            <p className="text-[11px] font-semibold uppercase text-emerald-700">
              Available Limit
            </p>
            <p className="tabular-nums mt-1 text-lg font-bold text-emerald-700 sm:text-xl">
              {formatINR(totalAvailable)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5 sm:p-4">
            <p className="text-[11px] font-semibold uppercase text-slate-500">
              Utilization
            </p>
            <p className="tabular-nums mt-1 text-lg font-bold text-indigo-700 sm:text-xl">
              {overallUtil}%
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Cards Grid */}
      {cards.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <CreditCard className="mb-3 h-10 w-10 text-slate-300" />
            <p className="text-sm font-semibold text-slate-800">No credit cards added</p>
            <p className="mt-1 text-xs text-slate-500">
              Add your credit cards to track spending, billing cycles, and bill payment due dates.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {cards.map((card) => {
            const nextDue = getNextDayOfMonthIST(card.due_date);
            const isDueSoon = nextDue.daysLeft <= 7 && card.outstanding > 0;
            const utilPct = Math.min(100, Number(card.utilization_pct));

            return (
              <Card key={card.id} className="overflow-hidden">
                <div className="bg-gradient-to-br from-indigo-600 to-slate-900 p-4 text-white sm:p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-indigo-200">
                        {card.issuer} · {card.holder_name || 'Shared'}
                      </p>
                      <h3 className="text-lg font-bold">{card.card_name}</h3>
                    </div>
                    <div className="flex items-center gap-1">
                      <Badge className="border-white/20 bg-white/10 text-white">
                        {card.last4 ? `•••• ${card.last4}` : 'CARD'}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => openEdit(card)}
                        className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
                        aria-label={`Edit ${card.card_name}`}
                        title="Edit card"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => requestDeleteCard(card)}
                        className="rounded-lg p-1.5 text-white/80 hover:bg-rose-500/30 hover:text-rose-200"
                        aria-label={`Delete ${card.card_name}`}
                        title="Delete card"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-5 flex items-end justify-between">
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-indigo-200">
                        Current Outstanding
                      </p>
                      <p className="tabular-nums text-2xl font-bold">
                        {formatINR(card.outstanding)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-indigo-200">
                        Limit {formatINR(card.credit_limit)}
                      </p>
                      <p className="tabular-nums text-xs font-semibold text-emerald-300">
                        Avail: {formatINR(card.available_credit)}
                      </p>
                    </div>
                  </div>
                </div>

                <CardContent className="space-y-3.5 p-4 sm:p-5">
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>Credit Utilization</span>
                      <span className="font-semibold">{card.utilization_pct}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={cn(
                          'h-full rounded-full transition-all',
                          utilPct > 70
                            ? 'bg-rose-600'
                            : utilPct > 35
                            ? 'bg-amber-500'
                            : 'bg-emerald-600'
                        )}
                        style={{ width: `${utilPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs">
                    <div className="flex items-center gap-2 text-slate-600">
                      <Calendar className="h-4 w-4 text-indigo-600" />
                      <span>
                        Bill: {card.billing_date}th · Next Due:{' '}
                        <strong>
                          {formatISTDate(`${nextDue.dateKey}T00:00:00+05:30`)}
                        </strong>
                      </span>
                    </div>
                    <Badge variant={isDueSoon ? 'danger' : 'secondary'}>
                      {nextDue.daysLeft === 0 ? 'Due Today' : `${nextDue.daysLeft}d left`}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/cashbook?account=${card.account_id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                      Card Transactions
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                    <Button
                      size="sm"
                      variant="default"
                      onClick={() => openPayBill(card)}
                    >
                      <IndianRupee className="h-3.5 w-3.5" />
                      Pay Card Bill
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add / Edit Credit Card Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingCard ? 'Edit Credit Card' : 'Add Credit Card'}
            </DialogTitle>
            <DialogDescription>
              Card outstanding is computed automatically from swipes and bill payment transfers.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveCard} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="cc-name">Card Name</Label>
                <Input
                  id="cc-name"
                  required
                  placeholder="e.g. HDFC Millennia"
                  value={cardName}
                  onChange={(e) => setCardName(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cc-issuer">Issuer Bank</Label>
                <Input
                  id="cc-issuer"
                  required
                  placeholder="e.g. HDFC / ICICI / SBI"
                  value={issuer}
                  onChange={(e) => setIssuer(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="cc-last4-input">Last 4 Digits</Label>
                <Input
                  id="cc-last4-input"
                  maxLength={4}
                  inputMode="numeric"
                  placeholder="5678"
                  value={last4}
                  onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cc-holder-input">Card Holder</Label>
                <Select
                  id="cc-holder-input"
                  value={holderName}
                  onChange={(e) => setHolderName(e.target.value)}
                >
                  <option value="Shared">Shared</option>
                  <option value="Pawan">Pawan</option>
                  <option value="Dev">Dev</option>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="cc-limit-input">Credit Limit (₹)</Label>
                <Input
                  id="cc-limit-input"
                  type="number"
                  min="0"
                  required
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                />
              </div>
              {!editingCard && (
                <div className="space-y-1">
                  <Label htmlFor="cc-open-input">Opening Outstanding (₹)</Label>
                  <Input
                    id="cc-open-input"
                    type="number"
                    min="0"
                    step="0.01"
                    value={openingOutstanding}
                    onChange={(e) => setOpeningOutstanding(e.target.value)}
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="cc-bill-day">Billing Date (1-31)</Label>
                <Input
                  id="cc-bill-day"
                  type="number"
                  min="1"
                  max="31"
                  required
                  value={billingDate}
                  onChange={(e) => setBillingDate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cc-due-day">Due Date (1-31)</Label>
                <Input
                  id="cc-due-day"
                  type="number"
                  min="1"
                  max="31"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2">
              {editingCard ? (
                <Button
                  type="button"
                  variant="outline"
                  className="border-rose-200 text-rose-600 hover:bg-rose-50"
                  disabled={saving}
                  onClick={() => requestDeleteCard(editingCard)}
                >
                  <Trash2 className="h-4 w-4" />
                  Delete Card
                </Button>
              ) : (
                <div />
              )}
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? 'Saving...' : editingCard ? 'Save Card' : 'Add Card'}
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={Boolean(deletingCard)}
        onOpenChange={(o) => !o && setDeletingCard(null)}
        title="Delete Credit Card"
        description="This soft-deletes the credit card and linked card account. Cards with active Cashbook transactions require deleting or clearing those entries first."
        itemLabel={
          deletingCard
            ? `${deletingCard.card_name} (${deletingCard.issuer}) · Outstanding ${formatINR(deletingCard.outstanding)}`
            : undefined
        }
        confirmWord="DELETE"
        busy={saving}
        error={deleteError}
        onConfirm={handleConfirmDeleteCard}
      />

      {/* Pay Card Bill Dialog */}
      <Dialog open={Boolean(payingCard)} onOpenChange={(o) => !o && setPayingCard(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pay Credit Card Bill</DialogTitle>
            <DialogDescription>
              Creates a Transfer from your Bank/UPI account to {payingCard?.card_name} so your card outstanding decreases without double-counting expenses.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handlePayBill} className="space-y-3.5">
            <div className="space-y-1">
              <Label htmlFor="bill-amount">Payment Amount (₹)</Label>
              <Input
                id="bill-amount"
                type="number"
                step="0.01"
                min="1"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="tabular-nums text-lg font-bold"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="bill-from">Pay From Account</Label>
              <Select
                id="bill-from"
                value={fromAccountId}
                onChange={(e) => setFromAccountId(e.target.value)}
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
                <Label htmlFor="bill-mode">Payment Mode</Label>
                <Select
                  id="bill-mode"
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
                <Label htmlFor="bill-time">Date &amp; Time (IST)</Label>
                <Input
                  id="bill-time"
                  type="datetime-local"
                  value={payDateTime}
                  onChange={(e) => setPayDateTime(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="bill-note">Note</Label>
              <Input
                id="bill-note"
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
                onClick={() => setPayingCard(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Recording...' : 'Record Bill Payment'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
