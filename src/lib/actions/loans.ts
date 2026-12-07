'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireAuthorizedMember } from '@/lib/supabase/require-member';
import { generateLoanAmortizationSchedule } from '@/lib/finance-math';

export interface CreateLoanInput {
  lender: string;
  loan_name: string;
  principal: number;
  opening_outstanding?: number;
  interest_rate: number;
  emi_amount: number;
  emi_date: number;
  tenure_months: number;
  start_date: string; // YYYY-MM-DD
  pre_paid_count?: number;
  default_account_id?: string | null;
  notes?: string | null;
}

export async function createLoanAction(input: CreateLoanInput) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const principal = Number(input.principal);
  const emiAmount = Number(input.emi_amount);
  const tenure = Math.trunc(Number(input.tenure_months));
  const emiDate = Math.min(31, Math.max(1, Math.trunc(Number(input.emi_date))));
  const rate = Math.max(0, Number(input.interest_rate ?? 0));
  const prePaid = Math.max(0, Math.min(tenure, Math.trunc(Number(input.pre_paid_count ?? 0))));
  const openingOutstanding =
    input.opening_outstanding !== undefined && prePaid > 0
      ? Math.max(0, Number(input.opening_outstanding))
      : principal;

  if (!input.lender.trim() || !input.loan_name.trim()) {
    return { ok: false as const, error: 'Lender and loan name are required.' };
  }
  if (!Number.isFinite(principal) || principal <= 0) {
    return { ok: false as const, error: 'Principal must be greater than zero.' };
  }
  if (!Number.isFinite(emiAmount) || emiAmount <= 0) {
    return { ok: false as const, error: 'EMI amount must be greater than zero.' };
  }
  if (!Number.isFinite(tenure) || tenure <= 0 || tenure > 600) {
    return { ok: false as const, error: 'Tenure must be between 1 and 600 months.' };
  }

  const { data: loan, error: loanError } = await supabase
    .from('loans')
    .insert({
      lender: input.lender.trim(),
      loan_name: input.loan_name.trim(),
      principal: Math.round(principal * 100) / 100,
      opening_outstanding: Math.round(openingOutstanding * 100) / 100,
      interest_rate: Math.round(rate * 1000) / 1000,
      emi_amount: Math.round(emiAmount * 100) / 100,
      emi_date: emiDate,
      tenure_months: tenure,
      start_date: input.start_date,
      default_account_id: input.default_account_id || null,
      notes: input.notes?.trim() || null,
      created_by: ctx.userId,
    })
    .select('id')
    .single();

  if (loanError || !loan) {
    return { ok: false as const, error: loanError?.message ?? 'Failed to create loan.' };
  }

  const schedule = generateLoanAmortizationSchedule({
    principal,
    annualInterestRatePct: rate,
    tenureMonths: tenure,
    emiAmount,
    emiDate,
    startDate: input.start_date,
    prePaidCount: prePaid,
    openingOutstanding,
  });

  const emiRows = schedule.map((row) => ({
    loan_id: loan.id,
    installment_number: row.installmentNumber,
    due_date: row.dueDate,
    amount: row.amount,
    principal_component: row.principalComponent,
    interest_component: row.interestComponent,
    status: row.status,
    is_preexisting: row.isPreexisting,
    paid_at: row.isPreexisting ? new Date(`${row.dueDate}T10:00:00+05:30`).toISOString() : null,
    created_by: ctx.userId,
  }));

  const { error: emiError } = await supabase.from('emis').insert(emiRows);
  if (emiError) {
    return { ok: false as const, error: emiError.message };
  }

  revalidatePath('/');
  revalidatePath('/loans');
  return { ok: true as const, id: loan.id };
}

export async function markEmiPaidAction(params: {
  emiId: string;
  accountId: string;
  paymentMode?: string;
  paidAtIso?: string;
  note?: string;
}) {
  await requireAuthorizedMember();
  const supabase = await createClient();

  const { data, error } = await supabase.rpc('mark_emi_paid', {
    p_emi_id: params.emiId,
    p_account_id: params.accountId,
    p_payment_mode: params.paymentMode || 'Auto Debit / NACH',
    p_paid_at: params.paidAtIso || new Date().toISOString(),
    p_note: params.note || null,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath('/');
  revalidatePath('/loans');
  revalidatePath('/cashbook');
  revalidatePath('/accounts');
  revalidatePath('/reports');
  return { ok: true as const, transactionId: data as string };
}

export async function unmarkEmiPaidAction(emiId: string) {
  await requireAuthorizedMember();
  const supabase = await createClient();

  const { error } = await supabase.rpc('unmark_emi_paid', {
    p_emi_id: emiId,
  });

  if (error) {
    return { ok: false as const, error: error.message };
  }

  revalidatePath('/');
  revalidatePath('/loans');
  revalidatePath('/cashbook');
  revalidatePath('/accounts');
  revalidatePath('/reports');
  return { ok: true as const };
}

export async function softDeleteLoanAction(loanId: string) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();
  const now = new Date().toISOString();

  const { error } = await supabase
    .from('loans')
    .update({
      deleted_at: now,
      deleted_by: ctx.userId,
      updated_by: ctx.userId,
    })
    .eq('id', loanId)
    .is('deleted_at', null);

  if (error) {
    return { ok: false as const, error: error.message };
  }

  await supabase
    .from('emis')
    .update({
      deleted_at: now,
      deleted_by: ctx.userId,
      updated_by: ctx.userId,
    })
    .eq('loan_id', loanId)
    .is('deleted_at', null);

  revalidatePath('/');
  revalidatePath('/loans');
  return { ok: true as const };
}
