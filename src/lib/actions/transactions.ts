'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireAuthorizedMember } from '@/lib/supabase/require-member';
import type { TransactionType } from '@/lib/types';

export interface TransactionInput {
  type: TransactionType;
  amount: number;
  account_id: string;
  to_account_id?: string | null;
  category_id?: string | null;
  party_id?: string | null;
  payment_mode: string;
  note?: string | null;
  occurred_at: string; // ISO string
  source?: 'manual' | 'emi' | 'card_payment' | 'email_import';
}

function revalidateFinancePaths() {
  revalidatePath('/');
  revalidatePath('/cashbook');
  revalidatePath('/accounts');
  revalidatePath('/cards');
  revalidatePath('/loans');
  revalidatePath('/reports');
  revalidatePath('/settings');
  revalidatePath('/imports');
}

export async function createTransactionAction(input: TransactionInput) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false as const, error: 'Amount must be greater than zero.' };
  }
  if (!input.account_id) {
    return { ok: false as const, error: 'Please select an account.' };
  }
  if (input.type === 'transfer') {
    if (!input.to_account_id) {
      return { ok: false as const, error: 'Please select a destination account for transfer.' };
    }
    if (input.to_account_id === input.account_id) {
      return { ok: false as const, error: 'Source and destination accounts cannot be the same.' };
    }
  }

  const { data, error } = await supabase
    .from('transactions')
    .insert({
      type: input.type,
      amount: Math.round(amount * 100) / 100,
      account_id: input.account_id,
      to_account_id: input.type === 'transfer' ? input.to_account_id : null,
      category_id: input.type === 'transfer' ? null : input.category_id || null,
      party_id: input.type === 'transfer' ? null : input.party_id || null,
      payment_mode: input.payment_mode?.trim() || 'UPI',
      note: input.note?.trim() || null,
      occurred_at: input.occurred_at || new Date().toISOString(),
      source: input.source ?? 'manual',
      created_by: ctx.userId,
    })
    .select('id')
    .single();

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidateFinancePaths();
  return { ok: true as const, id: data.id };
}

export async function updateTransactionAction(id: string, input: TransactionInput) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false as const, error: 'Amount must be greater than zero.' };
  }
  if (input.type === 'transfer') {
    if (!input.to_account_id || input.to_account_id === input.account_id) {
      return { ok: false as const, error: 'Valid distinct destination account required for transfer.' };
    }
  }

  const { error } = await supabase
    .from('transactions')
    .update({
      type: input.type,
      amount: Math.round(amount * 100) / 100,
      account_id: input.account_id,
      to_account_id: input.type === 'transfer' ? input.to_account_id : null,
      category_id: input.type === 'transfer' ? null : input.category_id || null,
      party_id: input.type === 'transfer' ? null : input.party_id || null,
      payment_mode: input.payment_mode?.trim() || 'UPI',
      note: input.note?.trim() || null,
      occurred_at: input.occurred_at,
      updated_by: ctx.userId,
    })
    .eq('id', id)
    .is('deleted_at', null);

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidateFinancePaths();
  return { ok: true as const };
}

export async function softDeleteTransactionAction(id: string) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const { error } = await supabase
    .from('transactions')
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: ctx.userId,
      updated_by: ctx.userId,
    })
    .eq('id', id)
    .is('deleted_at', null);

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidateFinancePaths();
  return { ok: true as const };
}

export async function restoreTransactionAction(id: string) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const { error } = await supabase
    .from('transactions')
    .update({
      deleted_at: null,
      deleted_by: null,
      updated_by: ctx.userId,
    })
    .eq('id', id);

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidateFinancePaths();
  return { ok: true as const };
}

export async function quickCreatePartyAction(
  name: string,
  partyType: 'person' | 'merchant' | 'lender' | 'utility' | 'other' = 'merchant'
) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const trimmed = name.trim();
  if (!trimmed) {
    return { ok: false as const, error: 'Party name is required.' };
  }

  const { data, error } = await supabase
    .from('parties')
    .insert({
      name: trimmed,
      party_type: partyType,
      created_by: ctx.userId,
    })
    .select('id, name, phone, party_type, notes')
    .single();

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath('/cashbook');
  revalidatePath('/settings');
  return { ok: true as const, party: data };
}
