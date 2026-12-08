'use client';

import * as React from 'react';
import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input, Label, Select } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { DeleteConfirmDialog } from '@/components/ui/delete-confirm-dialog';
import {
  createCategoryAction,
  createPartyAction,
  softDeleteCategoryAction,
  softDeletePartyAction,
  updateAppSettingsAction,
  updateCategoryAction,
  updatePartyAction,
} from '@/lib/actions/settings';
import { restoreTransactionAction } from '@/lib/actions/transactions';
import { ALLOWED_MEMBERS } from '@/lib/auth-constants';
import { formatISTDateTime } from '@/lib/format';
import type {
  ActivityLog,
  AppSettings,
  Category,
  EntryFieldSettings,
  MemberProfile,
  Party,
} from '@/lib/types';
import {
  Tags,
  Users,
  Shield,
  Sliders,
  History,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  RotateCcw,
  AlertCircle,
  Smartphone,
  Share,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface SettingsViewProps {
  categories: Category[];
  parties: Party[];
  members: MemberProfile[];
  settings: AppSettings;
  activityLogs: ActivityLog[];
}

type SettingsTab = 'categories' | 'parties' | 'members' | 'fields' | 'activity';

export function SettingsView({
  categories,
  parties,
  members,
  settings,
  activityLogs,
}: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>('categories');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Category state
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<'cash_in' | 'cash_out' | 'both'>('cash_out');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatType, setEditCatType] = useState<'cash_in' | 'cash_out' | 'both'>('cash_out');
  const [deletingCat, setDeletingCat] = useState<Category | null>(null);

  // Party state
  const [partyName, setPartyName] = useState('');
  const [partyPhone, setPartyPhone] = useState('');
  const [partyType, setPartyType] = useState<'person' | 'merchant' | 'lender' | 'utility' | 'other'>('merchant');
  const [editingPartyId, setEditingPartyId] = useState<string | null>(null);
  const [editPartyName, setEditPartyName] = useState('');
  const [editPartyPhone, setEditPartyPhone] = useState('');
  const [deletingParty, setDeletingParty] = useState<Party | null>(null);

  // Entry fields & Book Settings
  const [bookName, setBookName] = useState(settings.book_name);
  const [entryFields, setEntryFields] = useState<EntryFieldSettings>(settings.entry_fields);
  const [paymentModesText, setPaymentModesText] = useState(
    settings.payment_modes.join(', ')
  );

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await createCategoryAction({ name: catName, type: catType });
      if (!res.ok) setError(res.error);
      else setCatName('');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveCategoryEdit(id: string) {
    setError(null);
    setSaving(true);
    try {
      const res = await updateCategoryAction(id, {
        name: editCatName,
        type: editCatType,
      });
      if (!res.ok) setError(res.error);
      else setEditingCatId(null);
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDeleteCat() {
    if (!deletingCat) return;
    setError(null);
    setSaving(true);
    try {
      const res = await softDeleteCategoryAction(deletingCat.id);
      if (!res.ok) setError(res.error);
      else setDeletingCat(null);
    } finally {
      setSaving(false);
    }
  }

  async function handleAddParty(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await createPartyAction({
        name: partyName,
        phone: partyPhone,
        party_type: partyType,
      });
      if (!res.ok) setError(res.error);
      else {
        setPartyName('');
        setPartyPhone('');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleSavePartyEdit(p: Party) {
    setError(null);
    setSaving(true);
    try {
      const res = await updatePartyAction(p.id, {
        name: editPartyName,
        phone: editPartyPhone,
        party_type: p.party_type,
      });
      if (!res.ok) setError(res.error);
      else setEditingPartyId(null);
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDeleteParty() {
    if (!deletingParty) return;
    setError(null);
    setSaving(true);
    try {
      const res = await softDeletePartyAction(deletingParty.id);
      if (!res.ok) setError(res.error);
      else setDeletingParty(null);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const modes = paymentModesText
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean);
      const res = await updateAppSettingsAction({
        book_name: bookName,
        entry_fields: entryFields,
        payment_modes: modes,
      });
      if (!res.ok) setError(res.error);
      else setNotice('Entry fields & book settings saved.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRestoreTx(txId: string) {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await restoreTransactionAction(txId);
      if (!res.ok) setError(res.error);
      else setNotice('Transaction restored to Cashbook and balances recalculated.');
    } finally {
      setSaving(false);
    }
  }

  const tabs: { id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'categories', label: 'Categories', icon: Tags },
    { id: 'parties', label: 'Parties', icon: Users },
    { id: 'members', label: 'Members', icon: Shield },
    { id: 'fields', label: 'Entry Fields', icon: Sliders },
    { id: 'activity', label: 'Activity Log', icon: History },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
          Settings &amp; Audit Log
        </h1>
        <p className="text-xs text-slate-500 sm:text-sm">
          Manage categories, parties, members, entry form fields &amp; full edit/delete history
        </p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setError(null);
                setNotice(null);
              }}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition',
                tab === t.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
          {notice}
        </div>
      )}

      {/* Categories Tab */}
      {tab === 'categories' && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Add Category</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddCategory} className="flex flex-col gap-2.5 sm:flex-row">
                <Input
                  required
                  placeholder="Category name (e.g. Milk & Dairy)"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  className="flex-1"
                />
                <Select
                  value={catType}
                  onChange={(e) => setCatType(e.target.value as 'cash_in' | 'cash_out' | 'both')}
                  className="sm:w-40"
                >
                  <option value="cash_out">Cash Out</option>
                  <option value="cash_in">Cash In</option>
                  <option value="both">Both</option>
                </Select>
                <Button type="submit" disabled={saving}>
                  <Plus className="h-4 w-4" /> Add
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="divide-y divide-slate-100 p-0">
              {categories.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 px-4 py-3 text-sm"
                >
                  {editingCatId === c.id ? (
                    <div className="flex flex-1 items-center gap-2">
                      <Input
                        value={editCatName}
                        onChange={(e) => setEditCatName(e.target.value)}
                        className="h-8"
                      />
                      <Select
                        value={editCatType}
                        onChange={(e) =>
                          setEditCatType(e.target.value as 'cash_in' | 'cash_out' | 'both')
                        }
                        className="h-8 w-28"
                      >
                        <option value="cash_out">Out</option>
                        <option value="cash_in">In</option>
                        <option value="both">Both</option>
                      </Select>
                      <Button size="icon" onClick={() => handleSaveCategoryEdit(c.id)}>
                        <Check className="h-4 w-4" />
                      </Button>
                      <Button size="icon" variant="ghost" onClick={() => setEditingCatId(null)}>
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2.5">
                        <span className="font-semibold text-slate-900">{c.name}</span>
                        <Badge
                          variant={
                            c.type === 'cash_in'
                              ? 'success'
                              : c.type === 'cash_out'
                              ? 'danger'
                              : 'secondary'
                          }
                        >
                          {c.type === 'cash_in' ? 'In' : c.type === 'cash_out' ? 'Out' : 'Both'}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => {
                            setEditingCatId(c.id);
                            setEditCatName(c.name);
                            setEditCatType(c.type);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="text-rose-600 hover:bg-rose-50"
                          onClick={() => setDeletingCat(c)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Parties Tab */}
      {tab === 'parties' && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Add Party / Vendor / Person</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddParty} className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                <Input
                  required
                  placeholder="Name (e.g. D-Mart, Landlord)"
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                />
                <Input
                  placeholder="Phone (optional)"
                  value={partyPhone}
                  onChange={(e) => setPartyPhone(e.target.value)}
                />
                <Select
                  value={partyType}
                  onChange={(e) =>
                    setPartyType(
                      e.target.value as 'person' | 'merchant' | 'lender' | 'utility' | 'other'
                    )
                  }
                >
                  <option value="merchant">Merchant / Shop</option>
                  <option value="person">Person / Friend</option>
                  <option value="utility">Utility / Bill</option>
                  <option value="lender">Lender / Bank</option>
                  <option value="other">Other</option>
                </Select>
                <Button type="submit" disabled={saving}>
                  <Plus className="h-4 w-4" /> Add Party
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="divide-y divide-slate-100 p-0">
              {parties.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">
                  No parties saved yet. Add vendors, shops, or contacts here or inline when logging Cashbook entries.
                </p>
              ) : (
                parties.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-4 py-3 text-sm"
                  >
                    {editingPartyId === p.id ? (
                      <div className="flex flex-1 items-center gap-2">
                        <Input
                          value={editPartyName}
                          onChange={(e) => setEditPartyName(e.target.value)}
                          className="h-8"
                        />
                        <Input
                          value={editPartyPhone}
                          onChange={(e) => setEditPartyPhone(e.target.value)}
                          placeholder="Phone"
                          className="h-8 w-32"
                        />
                        <Button size="icon" onClick={() => handleSavePartyEdit(p)}>
                          <Check className="h-4 w-4" />
                        </Button>
                        <Button size="icon" variant="ghost" onClick={() => setEditingPartyId(null)}>
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900">{p.name}</span>
                            <Badge variant="secondary">{p.party_type}</Badge>
                          </div>
                          {p.phone && (
                            <p className="text-xs text-slate-500">{p.phone}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => {
                              setEditingPartyId(p.id);
                              setEditPartyName(p.name);
                              setEditPartyPhone(p.phone ?? '');
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="text-rose-600 hover:bg-rose-50"
                            onClick={() => setDeletingParty(p)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Members Tab */}
      {tab === 'members' && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Authorized Members (Admin Only)</CardTitle>
              <CardDescription>
                Access is enforced by Supabase Auth triggers, Row Level Security, and Edge middleware. Only these two accounts are permitted.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {ALLOWED_MEMBERS.map((am) => {
                const joined = members.find(
                  (m) => m.email.toLowerCase() === am.email.toLowerCase()
                );
                return (
                  <div
                    key={am.email}
                    className="flex items-center justify-between rounded-2xl border border-slate-200 p-4"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold text-white"
                        style={{ backgroundColor: am.avatarColor }}
                      >
                        {am.name[0]}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900">{am.name}</p>
                        <p className="text-xs text-slate-500">
                          {am.email} · {am.phone}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="default">Admin</Badge>
                      <Badge variant={joined ? 'success' : 'secondary'}>
                        {joined ? 'Active' : 'Invited'}
                      </Badge>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card className="border-indigo-200 bg-indigo-50/40">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Smartphone className="h-4 w-4 text-indigo-600" />
                Add Home Screen Shortcut (iPhone &amp; Android)
              </CardTitle>
              <CardDescription>
                Use CashBook like a native mobile app with its custom icon.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-slate-700">
              <p className="flex items-center gap-1.5 font-semibold text-indigo-900">
                <Share className="h-3.5 w-3.5" />
                iPhone (iOS Safari):
              </p>
              <ol className="list-decimal space-y-1 pl-4">
                <li>
                  Open <strong>cashbook-flame.vercel.app</strong> in <strong>Safari browser</strong> (not Chrome/in-app browser).
                </li>
                <li>
                  Tap the <strong>Share</strong> icon (square with upward arrow at bottom).
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong> → <strong>Add</strong>.
                </li>
              </ol>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Entry Fields Tab */}
      {tab === 'fields' && (
        <Card>
          <CardHeader>
            <CardTitle>CashBook Book &amp; Entry Fields</CardTitle>
            <CardDescription>
              Customize which optional fields show or are required when recording Cash In / Cash Out entries.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveSettings} className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="book-name">Book Name</Label>
                <Input
                  id="book-name"
                  value={bookName}
                  onChange={(e) => setBookName(e.target.value)}
                />
              </div>

              <div className="space-y-2.5">
                <Label>Entry Form Fields</Label>
                {(
                  [
                    ['Party / Merchant', 'showParty', 'requireParty'],
                    ['Category', 'showCategory', 'requireCategory'],
                    ['Payment Mode', 'showPaymentMode', 'requirePaymentMode'],
                    ['Note / Remark', 'showNote', 'requireNote'],
                  ] as const
                ).map(([label, showKey, reqKey]) => (
                  <div
                    key={showKey}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-3"
                  >
                    <span className="text-sm font-semibold text-slate-800">{label}</span>
                    <div className="flex items-center gap-4">
                      <label className="flex items-center gap-2 text-xs text-slate-600">
                        <Switch
                          checked={entryFields[showKey]}
                          onCheckedChange={(v) =>
                            setEntryFields((prev) => ({
                              ...prev,
                              [showKey]: v,
                              [reqKey]: v ? prev[reqKey] : false,
                            }))
                          }
                        />
                        Show
                      </label>
                      <label className="flex items-center gap-2 text-xs text-slate-600">
                        <Switch
                          disabled={!entryFields[showKey]}
                          checked={entryFields[reqKey]}
                          onCheckedChange={(v) =>
                            setEntryFields((prev) => ({ ...prev, [reqKey]: v }))
                          }
                        />
                        Required
                      </label>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="payment-modes">Payment Modes (comma-separated)</Label>
                <Input
                  id="payment-modes"
                  value={paymentModesText}
                  onChange={(e) => setPaymentModesText(e.target.value)}
                />
              </div>

              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Save Entry Field Settings'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Activity Log Tab */}
      {tab === 'activity' && (
        <Card>
          <CardHeader>
            <CardTitle>Activity &amp; Soft-Delete Audit Log</CardTitle>
            <CardDescription>
              Every create, edit, mark-paid, and soft-delete is automatically recorded with who and when (IST).
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100 p-0">
            {activityLogs.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">
                No audit events logged yet.
              </p>
            ) : (
              activityLogs.map((log) => (
                <div key={log.id} className="space-y-1 px-4 py-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          log.action === 'delete'
                            ? 'danger'
                            : log.action === 'create' || log.action === 'mark_paid'
                            ? 'success'
                            : 'secondary'
                        }
                      >
                        {log.action.replace('_', ' ').toUpperCase()}
                      </Badge>
                      <span className="font-semibold text-slate-900">{log.summary}</span>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {formatISTDateTime(log.created_at)}
                    </span>
                  </div>

                  {log.entity_type === 'transactions' &&
                    log.action === 'delete' &&
                    log.entity_id && (
                      <div className="pt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={saving}
                          onClick={() => handleRestoreTx(log.entity_id!)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Restore Deleted Transaction
                        </Button>
                      </div>
                    )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      <DeleteConfirmDialog
        open={Boolean(deletingCat)}
        onOpenChange={(o) => !o && setDeletingCat(null)}
        title="Delete Category"
        description="Existing Cashbook transactions retain their label history, while this category is removed from new entry forms."
        itemLabel={deletingCat ? `${deletingCat.name} (${deletingCat.type})` : undefined}
        confirmWord="DELETE"
        busy={saving}
        onConfirm={handleConfirmDeleteCat}
      />

      <DeleteConfirmDialog
        open={Boolean(deletingParty)}
        onOpenChange={(o) => !o && setDeletingParty(null)}
        title="Delete Party"
        description="Removes this party/merchant from the selection list."
        itemLabel={deletingParty ? `${deletingParty.name} (${deletingParty.party_type})` : undefined}
        confirmWord="DELETE"
        busy={saving}
        onConfirm={handleConfirmDeleteParty}
      />
    </div>
  );
}
