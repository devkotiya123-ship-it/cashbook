'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { requireAuthorizedMember } from '@/lib/supabase/require-member';
import { parseBankAlertEmail } from '@/lib/email-parser';
import type { TransactionType } from '@/lib/types';

export async function approveEmailImportAction(params: {
  importId: string;
  type: TransactionType;
  amount: number;
  accountId: string;
  toAccountId?: string | null;
  categoryId?: string | null;
  partyId?: string | null;
  paymentMode: string;
  note?: string;
  occurredAtIso: string;
}) {
  await requireAuthorizedMember();
  const supabase = await createClient();

  const { data, error } = await supabase.rpc('approve_email_import', {
    p_import_id: params.importId,
    p_type: params.type,
    p_amount: Math.round(Number(params.amount) * 100) / 100,
    p_account_id: params.accountId,
    p_to_account_id: params.type === 'transfer' ? params.toAccountId || null : null,
    p_category_id: params.type === 'transfer' ? null : params.categoryId || null,
    p_party_id: params.type === 'transfer' ? null : params.partyId || null,
    p_payment_mode: params.paymentMode || 'UPI',
    p_note: params.note?.trim() || null,
    p_occurred_at: params.occurredAtIso,
  });

  if (error) return { ok: false as const, error: error.message };

  revalidatePath('/');
  revalidatePath('/imports');
  revalidatePath('/cashbook');
  revalidatePath('/accounts');
  revalidatePath('/cards');
  revalidatePath('/reports');
  return { ok: true as const, transactionId: data as string };
}

export async function rejectEmailImportAction(importId: string) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const { error } = await supabase
    .from('email_imports')
    .update({
      status: 'rejected',
      reviewed_by: ctx.userId,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', importId)
    .eq('status', 'pending');

  if (error) return { ok: false as const, error: error.message };

  revalidatePath('/imports');
  revalidatePath('/');
  return { ok: true as const };
}

export async function disconnectGmailAction() {
  const ctx = await requireAuthorizedMember();
  const admin = createAdminClient();

  const { error } = await admin
    .from('gmail_connections')
    .delete()
    .eq('user_id', ctx.userId);

  if (error) return { ok: false as const, error: error.message };

  revalidatePath('/imports');
  return { ok: true as const };
}

export async function parseTestAlertEmailAction(input: {
  from: string;
  subject: string;
  body: string;
}) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const parsed = parseBankAlertEmail({
    from: input.from,
    subject: input.subject,
    body: input.body,
    receivedAt: new Date().toISOString(),
  });

  if (!parsed.matched || !parsed.amount) {
    return {
      ok: false as const,
      error:
        'Could not detect a valid INR debit/credit amount in that email text. Include Rs./INR/₹ and debited/credited keywords.',
    };
  }

  // Try matching an account by last4 or bank name hint
  const { data: accounts } = await supabase
    .from('account_balances')
    .select('id, name, institution_name, account_number_last4, account_type');

  let matchedAccountId: string | null = null;
  if (accounts && accounts.length > 0) {
    if (parsed.accountLast4) {
      const byLast4 = accounts.find((a) => a.account_number_last4 === parsed.accountLast4);
      if (byLast4) matchedAccountId = byLast4.id;
    }
    if (!matchedAccountId && parsed.accountHint) {
      const hintWord = parsed.accountHint.split(' ')[0].toLowerCase();
      const byName = accounts.find(
        (a) =>
          a.name.toLowerCase().includes(hintWord) ||
          (a.institution_name ?? '').toLowerCase().includes(hintWord)
      );
      if (byName) matchedAccountId = byName.id;
    }
  }

  // Try matching party
  let matchedPartyId: string | null = null;
  if (parsed.merchant) {
    const { data: parties } = await supabase
      .from('parties')
      .select('id, name')
      .is('deleted_at', null);
    const mLower = parsed.merchant.toLowerCase();
    const matchParty = parties?.find(
      (p) => mLower.includes(p.name.toLowerCase()) || p.name.toLowerCase().includes(mLower)
    );
    if (matchParty) matchedPartyId = matchParty.id;
  }

  const { error } = await supabase.from('email_imports').insert({
    owner_user_id: ctx.userId,
    gmail_message_id: `manual_test_${Date.now()}`,
    email_from: input.from.trim() || 'alerts@bank.in',
    email_subject: input.subject.trim() || 'Transaction Alert',
    email_snippet: input.body.trim().slice(0, 280),
    email_received_at: new Date().toISOString(),
    parsed_type: parsed.type,
    parsed_amount: parsed.amount,
    parsed_merchant: parsed.merchant,
    parsed_account_hint: parsed.accountHint,
    suggested_account_id: matchedAccountId,
    suggested_party_id: matchedPartyId,
    parsed_payment_mode: parsed.paymentMode,
    parsed_occurred_at: parsed.occurredAt,
    confidence: parsed.confidence,
    parser_rule: parsed.rule,
    status: 'pending',
  });

  if (error) return { ok: false as const, error: error.message };

  revalidatePath('/imports');
  revalidatePath('/');
  return { ok: true as const };
}
