'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireAuthorizedMember } from '@/lib/supabase/require-member';
import { createAccountAction, softDeleteAccountAction } from './accounts';

export async function softDeleteCreditCardAction(accountId: string) {
  return softDeleteAccountAction(accountId);
}

export async function createCreditCardAction(input: {
  card_name: string;
  issuer: string;
  last4?: string;
  credit_limit: number;
  opening_outstanding: number;
  billing_date: number;
  due_date: number;
  holder_name?: string;
  color?: string;
}) {
  return createAccountAction({
    name: input.card_name,
    account_type: 'credit_card',
    institution_name: input.issuer,
    account_number_last4: input.last4,
    opening_balance: input.opening_outstanding,
    color: input.color || '#6366f1',
    credit_limit: input.credit_limit,
    billing_date: input.billing_date,
    due_date: input.due_date,
    holder_name: input.holder_name || 'Shared',
  });
}

export async function updateCreditCardMetadataAction(
  cardId: string,
  accountId: string,
  input: {
    card_name: string;
    issuer: string;
    last4?: string;
    credit_limit: number;
    billing_date: number;
    due_date: number;
    holder_name?: string;
  }
) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const { error: cardErr } = await supabase
    .from('credit_cards')
    .update({
      card_name: input.card_name.trim(),
      issuer: input.issuer.trim(),
      last4: input.last4?.trim().slice(-4) || null,
      credit_limit: Math.max(0, Number(input.credit_limit)),
      billing_date: Math.min(31, Math.max(1, Number(input.billing_date))),
      due_date: Math.min(31, Math.max(1, Number(input.due_date))),
      holder_name: input.holder_name?.trim() || 'Shared',
      updated_by: ctx.userId,
    })
    .eq('id', cardId)
    .is('deleted_at', null);

  if (cardErr) return { ok: false as const, error: cardErr.message };

  await supabase
    .from('accounts')
    .update({
      name: input.card_name.trim(),
      institution_name: input.issuer.trim(),
      account_number_last4: input.last4?.trim().slice(-4) || null,
      updated_by: ctx.userId,
    })
    .eq('id', accountId)
    .is('deleted_at', null);

  revalidatePath('/');
  revalidatePath('/cards');
  revalidatePath('/accounts');
  return { ok: true as const };
}

export async function payCreditCardBillAction(params: {
  cardAccountId: string;
  cardName: string;
  fromAccountId: string;
  amount: number;
  paymentMode?: string;
  occurredAtIso?: string;
  note?: string;
}) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const amount = Number(params.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false as const, error: 'Payment amount must be positive.' };
  }
  if (!params.fromAccountId || params.fromAccountId === params.cardAccountId) {
    return { ok: false as const, error: 'Select a valid Bank, UPI, or Cash account.' };
  }

  const { error } = await supabase.from('transactions').insert({
    type: 'transfer',
    amount: Math.round(amount * 100) / 100,
    account_id: params.fromAccountId,
    to_account_id: params.cardAccountId,
    payment_mode: params.paymentMode || 'UPI',
    note: params.note?.trim() || `Credit card bill payment · ${params.cardName}`,
    occurred_at: params.occurredAtIso || new Date().toISOString(),
    source: 'card_payment',
    created_by: ctx.userId,
  });

  if (error) return { ok: false as const, error: error.message };

  revalidatePath('/');
  revalidatePath('/cards');
  revalidatePath('/accounts');
  revalidatePath('/cashbook');
  revalidatePath('/reports');
  return { ok: true as const };
}
