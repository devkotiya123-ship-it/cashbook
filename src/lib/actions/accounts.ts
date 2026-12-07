'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireAuthorizedMember } from '@/lib/supabase/require-member';
import type { AccountType } from '@/lib/types';

export interface CreateAccountInput {
  name: string;
  account_type: AccountType;
  institution_name?: string | null;
  account_number_last4?: string | null;
  opening_balance: number;
  color?: string;
  // Extra fields when account_type === 'credit_card'
  credit_limit?: number;
  billing_date?: number;
  due_date?: number;
  holder_name?: string;
}

export async function createAccountAction(input: CreateAccountInput) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const name = input.name.trim();
  if (!name) {
    return { ok: false as const, error: 'Account name is required.' };
  }

  const opening = Number(input.opening_balance ?? 0);
  if (!Number.isFinite(opening)) {
    return { ok: false as const, error: 'Invalid opening balance.' };
  }
  if (input.account_type === 'credit_card' && opening < 0) {
    return { ok: false as const, error: 'Opening outstanding for credit card cannot be negative.' };
  }

  const { data: acc, error: accError } = await supabase
    .from('accounts')
    .insert({
      name,
      account_type: input.account_type,
      institution_name: input.institution_name?.trim() || null,
      account_number_last4: input.account_number_last4?.trim().slice(-4) || null,
      opening_balance: Math.round(opening * 100) / 100,
      color: input.color || '#4f46e5',
      created_by: ctx.userId,
    })
    .select('id')
    .single();

  if (accError || !acc) {
    return { ok: false as const, error: accError?.message ?? 'Failed to create account.' };
  }

  if (input.account_type === 'credit_card') {
    const limit = Number(input.credit_limit ?? 0);
    const billingDate = Math.min(31, Math.max(1, Number(input.billing_date ?? 15)));
    const dueDate = Math.min(31, Math.max(1, Number(input.due_date ?? 5)));

    const { error: cardError } = await supabase.from('credit_cards').insert({
      account_id: acc.id,
      card_name: name,
      issuer: input.institution_name?.trim() || name,
      last4: input.account_number_last4?.trim().slice(-4) || null,
      credit_limit: Math.max(0, Math.round(limit * 100) / 100),
      billing_date: billingDate,
      due_date: dueDate,
      holder_name: input.holder_name?.trim() || 'Shared',
      created_by: ctx.userId,
    });

    if (cardError) {
      return { ok: false as const, error: cardError.message };
    }
  }

  revalidatePath('/');
  revalidatePath('/accounts');
  revalidatePath('/cashbook');
  revalidatePath('/cards');
  return { ok: true as const, id: acc.id };
}

export async function updateAccountMetadataAction(
  id: string,
  input: {
    name: string;
    institution_name?: string | null;
    account_number_last4?: string | null;
    color?: string;
  }
) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const name = input.name.trim();
  if (!name) return { ok: false as const, error: 'Account name is required.' };

  // Explicitly never updates opening_balance or computed balance
  const { error } = await supabase
    .from('accounts')
    .update({
      name,
      institution_name: input.institution_name?.trim() || null,
      account_number_last4: input.account_number_last4?.trim().slice(-4) || null,
      color: input.color || '#4f46e5',
      updated_by: ctx.userId,
    })
    .eq('id', id)
    .is('deleted_at', null);

  if (error) return { ok: false as const, error: error.message };

  revalidatePath('/');
  revalidatePath('/accounts');
  revalidatePath('/cashbook');
  revalidatePath('/cards');
  return { ok: true as const };
}

export async function softDeleteAccountAction(id: string) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const { count } = await supabase
    .from('transactions')
    .select('id', { count: 'exact', head: true })
    .is('deleted_at', null)
    .or(`account_id.eq.${id},to_account_id.eq.${id}`);

  if ((count ?? 0) > 0) {
    return {
      ok: false as const,
      error: `Cannot delete account with ${count} active transaction(s). Delete or reassign those entries first.`,
    };
  }

  const now = new Date().toISOString();
  const { error } = await supabase
    .from('accounts')
    .update({
      deleted_at: now,
      deleted_by: ctx.userId,
      updated_by: ctx.userId,
    })
    .eq('id', id)
    .is('deleted_at', null);

  if (error) return { ok: false as const, error: error.message };

  await supabase
    .from('credit_cards')
    .update({
      deleted_at: now,
      deleted_by: ctx.userId,
      updated_by: ctx.userId,
    })
    .eq('account_id', id)
    .is('deleted_at', null);

  revalidatePath('/');
  revalidatePath('/accounts');
  revalidatePath('/cards');
  return { ok: true as const };
}
