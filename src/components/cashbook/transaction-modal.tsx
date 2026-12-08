'use client';

import * as React from 'react';
import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import {
  formatINR,
  formatISTDateTime,
  istDateTimeLocalToISO,
  toISTDateTimeLocalValue,
} from '@/lib/format';
import {
  createTransactionAction,
  quickCreatePartyAction,
  softDeleteTransactionAction,
  updateTransactionAction,
} from '@/lib/actions/transactions';
import type {
  AccountBalance,
  AppSettings,
  Category,
  Party,
  TransactionRecord,
  TransactionType,
} from '@/lib/types';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Trash2,
  Plus,
  AlertCircle,
  UserCheck,
} from 'lucide-react';
import { DeleteConfirmDialog } from '@/components/ui/delete-confirm-dialog';
import { cn } from '@/lib/utils';

interface TransactionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialType?: TransactionType;
  editingTransaction?: TransactionRecord | null;
  accounts: AccountBalance[];
  categories: Category[];
  parties: Party[];
  settings: AppSettings;
  onPartyCreated?: (party: Party) => void;
}

export function TransactionModal(props: TransactionModalProps) {
  const modalKey = `${props.editingTransaction?.id ?? 'new'}-${props.initialType ?? 'cash_out'}`;
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      {props.open && <TransactionModalContent key={modalKey} {...props} />}
    </Dialog>
  );
}

function TransactionModalContent({
  onOpenChange,
  initialType = 'cash_out',
  editingTransaction = null,
  accounts,
  categories,
  parties,
  settings,
  onPartyCreated,
}: TransactionModalProps) {
  const nonCardAccounts = accounts.filter((a) => a.account_type !== 'credit_card');
  const defaultSource =
    accounts.find((a) => a.is_default)?.id ?? nonCardAccounts[0]?.id ?? accounts[0]?.id ?? '';
  const defaultDest = accounts.find((a) => a.id !== defaultSource)?.id ?? '';

  const getDefaultMode = () => {
    if (editingTransaction) {
      return editingTransaction.payment_mode || settings.payment_modes[0] || 'UPI';
    }
    const selectedAcc = accounts.find((a) => a.id === defaultSource);
    if (selectedAcc?.account_type === 'cash') return 'Cash';
    if (selectedAcc?.account_type === 'credit_card') return 'Credit Card';
    return settings.payment_modes.includes('UPI')
      ? 'UPI'
      : settings.payment_modes[0] ?? 'UPI';
  };

  const [type, setType] = useState<TransactionType>(
    editingTransaction ? editingTransaction.type : initialType
  );
  const [amount, setAmount] = useState(
    editingTransaction ? String(editingTransaction.amount) : ''
  );
  const [accountId, setAccountId] = useState(
    editingTransaction ? editingTransaction.account_id : defaultSource
  );
  const [toAccountId, setToAccountId] = useState(
    editingTransaction ? (editingTransaction.to_account_id ?? defaultDest) : defaultDest
  );
  const [categoryId, setCategoryId] = useState(
    editingTransaction ? (editingTransaction.category_id ?? '') : ''
  );
  const [partyId, setPartyId] = useState(
    editingTransaction ? (editingTransaction.party_id ?? '') : ''
  );
  const [paymentMode, setPaymentMode] = useState(getDefaultMode);
  const [note, setNote] = useState(editingTransaction ? (editingTransaction.note ?? '') : '');
  const [occurredAtLocal, setOccurredAtLocal] = useState(() =>
    editingTransaction
      ? toISTDateTimeLocalValue(editingTransaction.occurred_at)
      : toISTDateTimeLocalValue(new Date())
  );
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Inline quick-add party
  const [addingParty, setAddingParty] = useState(false);
  const [newPartyName, setNewPartyName] = useState('');

  const filteredCategories = categories.filter(
    (c) => c.type === 'both' || c.type === type
  );

  const ef = settings.entry_fields;

  async function handleQuickParty() {
    if (!newPartyName.trim()) return;
    const res = await quickCreatePartyAction(newPartyName, 'merchant');
    if (res.ok && res.party) {
      onPartyCreated?.(res.party as Party);
      setPartyId(res.party.id);
      setNewPartyName('');
      setAddingParty(false);
    } else {
      setError(res.error ?? 'Failed to add party.');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError('Enter a valid amount greater than ₹0.');
      return;
    }

    if (type !== 'transfer') {
      if (ef.showCategory && ef.requireCategory && !categoryId) {
        setError('Category is required by Entry Field settings.');
        return;
      }
      if (ef.showParty && ef.requireParty && !partyId) {
        setError('Party is required by Entry Field settings.');
        return;
      }
    }
    if (ef.showNote && ef.requireNote && !note.trim()) {
      setError('Note is required by Entry Field settings.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        type,
        amount: numAmount,
        account_id: accountId,
        to_account_id: type === 'transfer' ? toAccountId : null,
        category_id: type === 'transfer' ? null : categoryId || null,
        party_id: type === 'transfer' ? null : partyId || null,
        payment_mode: paymentMode || 'UPI',
        note: note.trim() || null,
        occurred_at: istDateTimeLocalToISO(occurredAtLocal),
      };

      const res = editingTransaction
        ? await updateTransactionAction(editingTransaction.id, payload)
        : await createTransactionAction(payload);

      if (!res.ok) {
        setError(res.error);
        return;
      }
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleSoftDelete() {
    if (!editingTransaction) return;
    setSaving(true);
    setDeleteError(null);
    try {
      const res = await softDeleteTransactionAction(editingTransaction.id);
      if (!res.ok) {
        setDeleteError(res.error);
        return;
      }
      setDeleteOpen(false);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  const parsedPreview = Number(amount);

  return (
    <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {editingTransaction ? 'Edit Cashbook Entry' : 'New Cashbook Entry'}
          </DialogTitle>
          <DialogDescription>
            {type === 'transfer'
              ? 'Moves money between Cash, UPI, Bank, or pays a Credit Card bill without affecting Income/Expense.'
              : 'All amounts in INR (₹) and timestamps in IST.'}
          </DialogDescription>
        </DialogHeader>

        {/* Type Switcher */}
        <div className="mb-4 grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setType('cash_in')}
            className={cn(
              'flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition',
              type === 'cash_in'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            <ArrowDownLeft className="h-3.5 w-3.5" />
            Cash In
          </button>
          <button
            type="button"
            onClick={() => setType('cash_out')}
            className={cn(
              'flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition',
              type === 'cash_out'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
            Cash Out
          </button>
          <button
            type="button"
            onClick={() => setType('transfer')}
            className={cn(
              'flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition',
              type === 'transfer'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Transfer
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Amount */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <Label htmlFor="tx-amount">Amount (₹ INR)</Label>
              {Number.isFinite(parsedPreview) && parsedPreview > 0 && (
                <span
                  className={cn(
                    'tabular-nums text-xs font-bold',
                    type === 'cash_in'
                      ? 'text-emerald-600'
                      : type === 'cash_out'
                      ? 'text-rose-600'
                      : 'text-indigo-600'
                  )}
                >
                  {formatINR(parsedPreview)}
                </span>
              )}
            </div>
            <Input
              id="tx-amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              required
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="tabular-nums h-12 text-xl font-bold"
              autoFocus
            />
          </div>

          {/* Account(s) */}
          <div className={cn('grid gap-3', type === 'transfer' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1')}>
            <div className="space-y-1">
              <Label htmlFor="tx-account">
                {type === 'transfer' ? 'From Account' : 'Account'}
              </Label>
              <Select
                id="tx-account"
                value={accountId}
                onChange={(e) => {
                  const id = e.target.value;
                  setAccountId(id);
                  const acc = accounts.find((a) => a.id === id);
                  if (acc?.account_type === 'cash') setPaymentMode('Cash');
                  else if (acc?.account_type === 'credit_card') setPaymentMode('Credit Card');
                  else if (acc?.account_type === 'upi') setPaymentMode('UPI');
                }}
                required
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.account_type.replace('_', ' ').toUpperCase()} ·{' '}
                    {formatINR(acc.current_balance)})
                  </option>
                ))}
              </Select>
            </div>

            {type === 'transfer' && (
              <div className="space-y-1">
                <Label htmlFor="tx-to-account">To Account</Label>
                <Select
                  id="tx-to-account"
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  required
                >
                  {accounts
                    .filter((a) => a.id !== accountId)
                    .map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.account_type.replace('_', ' ').toUpperCase()} ·{' '}
                        {formatINR(acc.current_balance)})
                      </option>
                    ))}
                </Select>
              </div>
            )}
          </div>

          {/* Category & Party (for Cash In / Cash Out) */}
          {type !== 'transfer' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {ef.showCategory && (
                <div className="space-y-1">
                  <Label htmlFor="tx-category">
                    Category {ef.requireCategory ? '*' : ''}
                  </Label>
                  <Select
                    id="tx-category"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    required={ef.requireCategory}
                  >
                    <option value="">Select category</option>
                    {filteredCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              {ef.showParty && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="tx-party">
                      Party / Merchant {ef.requireParty ? '*' : ''}
                    </Label>
                    <button
                      type="button"
                      onClick={() => setAddingParty((v) => !v)}
                      className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                      <Plus className="h-3 w-3" />
                      New
                    </button>
                  </div>
                  {addingParty ? (
                    <div className="flex gap-1.5">
                      <Input
                        placeholder="e.g. D-Mart"
                        value={newPartyName}
                        onChange={(e) => setNewPartyName(e.target.value)}
                        className="h-10"
                      />
                      <Button type="button" size="sm" onClick={handleQuickParty} className="h-10">
                        Add
                      </Button>
                    </div>
                  ) : (
                    <Select
                      id="tx-party"
                      value={partyId}
                      onChange={(e) => setPartyId(e.target.value)}
                      required={ef.requireParty}
                    >
                      <option value="">Select party (optional)</option>
                      {parties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Payment Mode & IST Date/Time */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {ef.showPaymentMode && (
              <div className="space-y-1">
                <Label htmlFor="tx-mode">
                  Payment Mode {ef.requirePaymentMode ? '*' : ''}
                </Label>
                <Select
                  id="tx-mode"
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value)}
                  required={ef.requirePaymentMode}
                >
                  {settings.payment_modes.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="tx-time">Date &amp; Time (IST)</Label>
              <Input
                id="tx-time"
                type="datetime-local"
                value={occurredAtLocal}
                onChange={(e) => setOccurredAtLocal(e.target.value)}
                required
              />
            </div>
          </div>

          {/* Note */}
          {ef.showNote && (
            <div className="space-y-1">
              <Label htmlFor="tx-note">
                Note / Remark {ef.requireNote ? '*' : ''}
              </Label>
              <Textarea
                id="tx-note"
                rows={2}
                placeholder="Add description, bill number, or remark..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                required={ef.requireNote}
              />
            </div>
          )}

          {editingTransaction && (
            <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <UserCheck className="h-4 w-4 text-indigo-600 shrink-0" />
              <span>
                Entry by <strong>{editingTransaction.creator?.full_name ?? 'Member'}</strong> at{' '}
                {formatISTDateTime(editingTransaction.created_at)}
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:items-center sm:justify-between">
            {editingTransaction ? (
              <Button
                type="button"
                variant="outline"
                className="border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                onClick={() => {
                  setDeleteError(null);
                  setDeleteOpen(true);
                }}
              >
                <Trash2 className="h-4 w-4" />
                Delete Entry
              </Button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="flex-1 sm:flex-none"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving}
                variant={
                  type === 'cash_in'
                    ? 'success'
                    : type === 'cash_out'
                    ? 'destructive'
                    : 'default'
                }
                className="flex-1 sm:flex-none"
              >
                {saving
                  ? 'Saving...'
                  : editingTransaction
                  ? 'Save Changes'
                  : type === 'cash_in'
                  ? 'Save Cash In'
                  : type === 'cash_out'
                  ? 'Save Cash Out'
                  : 'Save Transfer'}
              </Button>
            </div>
          </div>
        </form>

        {editingTransaction && (
          <DeleteConfirmDialog
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            title="Delete Cashbook Entry"
            description="This will soft-delete the entry, recalculate balances, and record the deletion in Activity Log."
            itemLabel={`${editingTransaction.type.replace('_', ' ').toUpperCase()} · ${formatINR(editingTransaction.amount)}${editingTransaction.note ? ` · ${editingTransaction.note}` : ''}`}
            confirmWord="DELETE"
            busy={saving}
            error={deleteError}
            onConfirm={handleSoftDelete}
          />
        )}
      </DialogContent>
  );
}
