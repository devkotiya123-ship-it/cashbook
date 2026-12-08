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
  createAccountAction,
  softDeleteAccountAction,
  updateAccountMetadataAction,
} from '@/lib/actions/accounts';
import { TransactionModal } from '@/components/cashbook/transaction-modal';
import { DeleteConfirmDialog } from '@/components/ui/delete-confirm-dialog';
import { formatINR } from '@/lib/format';
import type {
  AccountBalance,
  AccountType,
  AppSettings,
  Category,
  Party,
} from '@/lib/types';
import {
  Banknote,
  Building2,
  Smartphone,
  CreditCard,
  Plus,
  Pencil,
  Trash2,
  ArrowLeftRight,
  Lock,
  ExternalLink,
  AlertCircle,
} from 'lucide-react';

interface AccountsViewProps {
  accounts: AccountBalance[];
  categories: Category[];
  parties: Party[];
  settings: AppSettings;
}

const GROUP_META: {
  type: AccountType;
  title: string;
  subtitle: string;
  addLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    type: 'cash',
    title: 'Cash Accounts',
    subtitle: 'Cash in hand, wallets, home & shop cash',
    addLabel: 'Add Cash',
    icon: Banknote,
  },
  {
    type: 'bank',
    title: 'Bank Accounts',
    subtitle: 'Savings & joint bank accounts',
    addLabel: 'Add Bank',
    icon: Building2,
  },
  {
    type: 'upi',
    title: 'UPI Wallets',
    subtitle: 'GPay, PhonePe, Paytm & UPI Lite',
    addLabel: 'Add UPI',
    icon: Smartphone,
  },
  {
    type: 'credit_card',
    title: 'Credit Cards (Liabilities)',
    subtitle: 'Current card outstanding balances',
    addLabel: 'Add Card',
    icon: CreditCard,
  },
];

export function AccountsView({
  accounts,
  categories,
  parties,
  settings,
}: AccountsViewProps) {
  const [addOpen, setAddOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AccountBalance | null>(null);
  const [deletingAccount, setDeletingAccount] = useState<AccountBalance | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);

  // Form states
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('bank');
  const [institution, setInstitution] = useState('');
  const [last4, setLast4] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [creditLimit, setCreditLimit] = useState('100000');
  const [billingDate, setBillingDate] = useState('15');
  const [dueDate, setDueDate] = useState('5');
  const [holderName, setHolderName] = useState('Shared');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const assetTotal = accounts
    .filter((a) => a.account_type !== 'credit_card')
    .reduce((sum, a) => sum + Number(a.current_balance), 0);

  const cardLiabilityTotal = accounts
    .filter((a) => a.account_type === 'credit_card')
    .reduce((sum, a) => sum + Number(a.current_balance), 0);

  const cashBalance = accounts
    .filter((a) => a.account_type === 'cash')
    .reduce((sum, a) => sum + Number(a.current_balance), 0);

  const bankAndUpiBalance = accounts
    .filter((a) => a.account_type === 'bank' || a.account_type === 'upi')
    .reduce((sum, a) => sum + Number(a.current_balance), 0);

  function openAdd(defaultType: AccountType = 'bank') {
    setEditingAccount(null);
    setName('');
    setAccountType(defaultType);
    setInstitution('');
    setLast4('');
    setOpeningBalance('0');
    setCreditLimit('100000');
    setBillingDate('15');
    setDueDate('5');
    setHolderName('Shared');
    setError(null);
    setAddOpen(true);
  }

  function openEdit(acc: AccountBalance) {
    setEditingAccount(acc);
    setName(acc.name);
    setAccountType(acc.account_type);
    setInstitution(acc.institution_name ?? '');
    setLast4(acc.account_number_last4 ?? '');
    setError(null);
    setAddOpen(true);
  }

  function requestDelete(acc: AccountBalance) {
    setDeleteError(null);
    setDeletingAccount(acc);
  }

  async function handleConfirmDelete() {
    if (!deletingAccount) return;
    setDeleteError(null);
    setSaving(true);
    try {
      const res = await softDeleteAccountAction(deletingAccount.id);
      if (!res.ok) {
        setDeleteError(res.error);
        return;
      }
      setDeletingAccount(null);
      setAddOpen(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = editingAccount
        ? await updateAccountMetadataAction(editingAccount.id, {
            name,
            institution_name: institution,
            account_number_last4: last4,
            color: editingAccount.color,
          })
        : await createAccountAction({
            name,
            account_type: accountType,
            institution_name: institution,
            account_number_last4: last4,
            opening_balance: Number(openingBalance || 0),
            credit_limit: Number(creditLimit || 0),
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

  const activeFormType = editingAccount ? editingAccount.account_type : accountType;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Accounts
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            All Cash, Bank, UPI, and Credit Card balances computed live from Cashbook entries
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setTransferOpen(true)}>
            <ArrowLeftRight className="h-4 w-4" />
            Transfer
          </Button>
          <Button variant="outline" onClick={() => openAdd('cash')}>
            <Plus className="h-4 w-4" />
            Add Cash
          </Button>
          <Button onClick={() => openAdd('bank')}>
            <Plus className="h-4 w-4" />
            Add Account
          </Button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="border-indigo-200/70 bg-indigo-50/50">
          <CardContent className="p-3.5 sm:p-4">
            <p className="text-[11px] font-semibold uppercase text-indigo-700">
              Total Liquid Assets
            </p>
            <p className="tabular-nums mt-1 text-lg font-bold text-indigo-900 sm:text-xl">
              {formatINR(assetTotal)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5 sm:p-4">
            <p className="text-[11px] font-semibold uppercase text-slate-500">
              Total Cash
            </p>
            <p className="tabular-nums mt-1 text-lg font-bold text-emerald-700 sm:text-xl">
              {formatINR(cashBalance)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5 sm:p-4">
            <p className="text-[11px] font-semibold uppercase text-slate-500">
              Bank + UPI
            </p>
            <p className="tabular-nums mt-1 text-lg font-bold text-slate-900 sm:text-xl">
              {formatINR(bankAndUpiBalance)}
            </p>
          </CardContent>
        </Card>
        <Card className="border-rose-200/70 bg-rose-50/40">
          <CardContent className="p-3.5 sm:p-4">
            <p className="text-[11px] font-semibold uppercase text-rose-700">
              Card Outstanding
            </p>
            <p className="tabular-nums mt-1 text-lg font-bold text-rose-700 sm:text-xl">
              {formatINR(cardLiabilityTotal)}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600">
        <Lock className="h-4 w-4 text-indigo-600 shrink-0" />
        <span>
          Balances are computed strictly from opening balance + transactions. To change a balance, add a Cash In, Cash Out, or Transfer entry.
        </span>
      </div>

      {/* Grouped Accounts */}
      <div className="space-y-5">
        {GROUP_META.map((group) => {
          const Icon = group.icon;
          const items = accounts.filter((a) => a.account_type === group.type);

          return (
            <section key={group.type} className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-indigo-600" />
                  <h2 className="text-sm font-bold text-slate-900">{group.title}</h2>
                  <Badge variant="secondary">{items.length}</Badge>
                </div>
                <div className="flex items-center gap-3">
                  <span className="hidden text-xs text-slate-500 sm:inline">
                    {group.subtitle}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => openAdd(group.type)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {group.addLabel}
                  </Button>
                </div>
              </div>

              {items.length === 0 ? (
                <Card>
                  <CardContent className="flex items-center justify-between p-4 text-xs text-slate-500">
                    <span>No {group.title.toLowerCase()} added yet.</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openAdd(group.type)}
                    >
                      <Plus className="h-3.5 w-3.5" /> {group.addLabel}
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((acc) => {
                    const isCard = acc.account_type === 'credit_card';
                    return (
                      <Card key={acc.id} className="transition hover:border-indigo-200">
                        <CardContent className="p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-slate-900">
                                {acc.name}
                              </p>
                              <p className="truncate text-xs text-slate-500">
                                {acc.institution_name || group.title}
                                {acc.account_number_last4
                                  ? ` · ••${acc.account_number_last4}`
                                  : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEdit(acc)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                aria-label={`Edit ${acc.name}`}
                                title="Edit account"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => requestDelete(acc)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                aria-label={`Delete ${acc.name}`}
                                title="Delete account"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="mt-4 flex items-baseline justify-between">
                            <div>
                              <p className="text-[11px] font-medium text-slate-400">
                                {isCard ? 'Current Outstanding' : 'Computed Balance'}
                              </p>
                              <p
                                className={`tabular-nums text-xl font-bold ${
                                  isCard ? 'text-rose-600' : 'text-slate-900'
                                }`}
                              >
                                {formatINR(acc.current_balance)}
                              </p>
                            </div>
                            <Link
                              href={`/cashbook?account=${acc.id}`}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                            >
                              Ledger
                              <ExternalLink className="h-3 w-3" />
                            </Link>
                          </div>

                          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                            <span>Opening: {formatINR(acc.opening_balance)}</span>
                            <span>
                              In {formatINR(acc.total_in + acc.transfer_in)} · Out{' '}
                              {formatINR(acc.total_out + acc.transfer_out)}
                            </span>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Add / Edit Account Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingAccount ? 'Edit Account Details' : 'Add New Account'}
            </DialogTitle>
            <DialogDescription>
              {editingAccount
                ? 'Update account name or label. Balances remain strictly computed from transactions.'
                : 'Set an opening balance once; future balances update automatically from transactions.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-3.5">
            {!editingAccount && (
              <div className="space-y-1">
                <Label htmlFor="acc-type">Account Type</Label>
                <Select
                  id="acc-type"
                  value={accountType}
                  onChange={(e) => setAccountType(e.target.value as AccountType)}
                >
                  <option value="cash">Cash Account (Cash in Hand / Wallet / Locker)</option>
                  <option value="bank">Bank Account</option>
                  <option value="upi">UPI Wallet</option>
                  <option value="credit_card">Credit Card (Liability)</option>
                </Select>
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="acc-name">Account Name</Label>
              <Input
                id="acc-name"
                required
                placeholder={
                  activeFormType === 'cash'
                    ? 'e.g. Pawan Cash Wallet, Home Locker, Shop Cash'
                    : activeFormType === 'upi'
                    ? 'e.g. GPay Pawan, PhonePe Dev'
                    : 'e.g. HDFC Joint Savings'
                }
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className={activeFormType === 'cash' ? 'space-y-1' : 'grid grid-cols-2 gap-3'}>
              <div className="space-y-1">
                <Label htmlFor="acc-inst">
                  {activeFormType === 'cash'
                    ? 'Location / Label (Optional)'
                    : 'Bank / App / Issuer'}
                </Label>
                <Input
                  id="acc-inst"
                  placeholder={
                    activeFormType === 'cash'
                      ? 'e.g. Pocket Wallet, Home Safe'
                      : 'e.g. HDFC Bank, SBI'
                  }
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                />
              </div>
              {activeFormType !== 'cash' && (
                <div className="space-y-1">
                  <Label htmlFor="acc-last4">Last 4 Digits</Label>
                  <Input
                    id="acc-last4"
                    maxLength={4}
                    inputMode="numeric"
                    placeholder="1234"
                    value={last4}
                    onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  />
                </div>
              )}
            </div>

            {!editingAccount && (
              <div className="space-y-1">
                <Label htmlFor="acc-opening">
                  {accountType === 'credit_card'
                    ? 'Opening Outstanding Debt (₹)'
                    : 'Opening Balance (₹)'}
                </Label>
                <Input
                  id="acc-opening"
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                />
              </div>
            )}

            {!editingAccount && accountType === 'credit_card' && (
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
                <div className="space-y-1 col-span-2">
                  <Label htmlFor="cc-limit">Credit Limit (₹)</Label>
                  <Input
                    id="cc-limit"
                    type="number"
                    min="0"
                    value={creditLimit}
                    onChange={(e) => setCreditLimit(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="cc-bill">Billing Day (1-31)</Label>
                  <Input
                    id="cc-bill"
                    type="number"
                    min="1"
                    max="31"
                    value={billingDate}
                    onChange={(e) => setBillingDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="cc-due">Due Day (1-31)</Label>
                  <Input
                    id="cc-due"
                    type="number"
                    min="1"
                    max="31"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1 col-span-2">
                  <Label htmlFor="cc-holder">Card Holder</Label>
                  <Select
                    id="cc-holder"
                    value={holderName}
                    onChange={(e) => setHolderName(e.target.value)}
                  >
                    <option value="Shared">Shared</option>
                    <option value="Pawan">Pawan</option>
                    <option value="Dev">Dev</option>
                  </Select>
                </div>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2">
              {editingAccount ? (
                <Button
                  type="button"
                  variant="outline"
                  className="border-rose-200 text-rose-600 hover:bg-rose-50"
                  disabled={saving}
                  onClick={() => requestDelete(editingAccount)}
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </Button>
              ) : (
                <div />
              )}

              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? 'Saving...' : editingAccount ? 'Save Changes' : 'Create Account'}
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={Boolean(deletingAccount)}
        onOpenChange={(o) => !o && setDeletingAccount(null)}
        title="Delete Account"
        description="This soft-deletes the account from CashBook (accounts with active Cashbook transactions must have those entries deleted or moved first)."
        itemLabel={
          deletingAccount
            ? `${deletingAccount.name} (${deletingAccount.account_type.replace('_', ' ').toUpperCase()}) · ${formatINR(deletingAccount.current_balance)}`
            : undefined
        }
        confirmWord="DELETE"
        busy={saving}
        error={deleteError}
        onConfirm={handleConfirmDelete}
      />

      <TransactionModal
        open={transferOpen}
        onOpenChange={setTransferOpen}
        initialType="transfer"
        accounts={accounts}
        categories={categories}
        parties={parties}
        settings={settings}
      />
    </div>
  );
}
