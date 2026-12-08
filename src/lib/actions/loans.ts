'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireAuthorizedMember } from '@/lib/supabase/require-member';
import { buildEmiDueDate, generateLoanAmortizationSchedule } from '@/lib/finance-math';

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

export interface UpdateLoanInput extends CreateLoanInput {
  regenerate_schedule?: boolean;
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
  const hasOpening =
    input.opening_outstanding !== undefined &&
    input.opening_outstanding !== null &&
    Number.isFinite(Number(input.opening_outstanding));
  const openingOutstanding = hasOpening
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
  revalidatePath('/advisor');
  return { ok: true as const, id: loan.id };
}

export async function updateLoanAction(loanId: string, input: UpdateLoanInput) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const principal = Number(input.principal);
  const emiAmount = Number(input.emi_amount);
  const tenure = Math.trunc(Number(input.tenure_months));
  const emiDate = Math.min(31, Math.max(1, Math.trunc(Number(input.emi_date))));
  const rate = Math.max(0, Number(input.interest_rate ?? 0));
  const prePaid = Math.max(0, Math.min(tenure, Math.trunc(Number(input.pre_paid_count ?? 0))));
  const hasOpening =
    input.opening_outstanding !== undefined &&
    input.opening_outstanding !== null &&
    Number.isFinite(Number(input.opening_outstanding));
  const openingOutstanding = hasOpening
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

  const { data: existingEmis, error: fetchErr } = await supabase
    .from('emis')
    .select('id, installment_number, status, is_preexisting, principal_component')
    .eq('loan_id', loanId)
    .is('deleted_at', null);

  if (fetchErr) {
    return { ok: false as const, error: fetchErr.message };
  }

  const appPaidEmis = (existingEmis ?? []).filter(
    (e) => e.status === 'paid' && !e.is_preexisting
  );
  const maxPaidInstallment = appPaidEmis.reduce(
    (mx, e) => Math.max(mx, Number(e.installment_number)),
    0
  );

  if (input.regenerate_schedule !== false && maxPaidInstallment > tenure) {
    return {
      ok: false as const,
      error: `Cannot reduce tenure to ${tenure} because EMI #${maxPaidInstallment} is already marked paid in Cashbook.`,
    };
  }

  const { error: loanUpdateErr } = await supabase
    .from('loans')
    .update({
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
      updated_by: ctx.userId,
    })
    .eq('id', loanId)
    .is('deleted_at', null);

  if (loanUpdateErr) {
    return { ok: false as const, error: loanUpdateErr.message };
  }

  if (input.regenerate_schedule !== false) {
    const now = new Date().toISOString();
    const removableIds = (existingEmis ?? [])
      .filter((e) => !(e.status === 'paid' && !e.is_preexisting))
      .map((e) => e.id);

    if (removableIds.length > 0) {
      const { error: delErr } = await supabase
        .from('emis')
        .update({
          deleted_at: now,
          deleted_by: ctx.userId,
          updated_by: ctx.userId,
        })
        .in('id', removableIds);

      if (delErr) {
        return { ok: false as const, error: delErr.message };
      }
    }

    const occupiedNumbers = new Set(appPaidEmis.map((e) => Number(e.installment_number)));
    const unoccupiedSlots = Array.from({ length: tenure }, (_, idx) => idx + 1).filter(
      (n) => !occupiedNumbers.has(n)
    );

    const preExistingSlots = unoccupiedSlots.slice(0, Math.min(prePaid, unoccupiedSlots.length));
    const pendingSlots = unoccupiedSlots.slice(preExistingSlots.length);

    const paidViaAppPrincipal = appPaidEmis.reduce(
      (sum, e) => sum + Number(e.principal_component ?? 0),
      0
    );
    const remainingToAmortize = Math.max(
      0,
      Math.round((openingOutstanding - paidViaAppPrincipal) * 100) / 100
    );

    const rowsToInsert: {
      loan_id: string;
      installment_number: number;
      due_date: string;
      amount: number;
      principal_component: number;
      interest_component: number;
      status: 'paid' | 'pending';
      is_preexisting: boolean;
      paid_at: string | null;
      created_by: string;
    }[] = [];

    for (const slot of preExistingSlots) {
      const dueDate = buildEmiDueDate(input.start_date, slot - 1, emiDate);
      rowsToInsert.push({
        loan_id: loanId,
        installment_number: slot,
        due_date: dueDate,
        amount: Math.round(emiAmount * 100) / 100,
        principal_component: 0,
        interest_component: 0,
        status: 'paid',
        is_preexisting: true,
        paid_at: new Date(`${dueDate}T10:00:00+05:30`).toISOString(),
        created_by: ctx.userId,
      });
    }

    if (pendingSlots.length > 0) {
      const generatedPending = generateLoanAmortizationSchedule({
        principal: remainingToAmortize > 0 ? remainingToAmortize : principal,
        annualInterestRatePct: rate,
        tenureMonths: pendingSlots.length,
        emiAmount,
        emiDate,
        startDate: input.start_date,
        prePaidCount: 0,
        openingOutstanding: remainingToAmortize,
      });

      generatedPending.forEach((row, idx) => {
        const slot = pendingSlots[idx];
        const dueDate = buildEmiDueDate(input.start_date, slot - 1, emiDate);
        rowsToInsert.push({
          loan_id: loanId,
          installment_number: slot,
          due_date: dueDate,
          amount: row.amount,
          principal_component: remainingToAmortize > 0 ? row.principalComponent : 0,
          interest_component: remainingToAmortize > 0 ? row.interestComponent : row.amount,
          status: 'pending',
          is_preexisting: false,
          paid_at: null,
          created_by: ctx.userId,
        });
      });
    }

    if (rowsToInsert.length > 0) {
      const { error: insertErr } = await supabase.from('emis').insert(rowsToInsert);
      if (insertErr) {
        return { ok: false as const, error: insertErr.message };
      }
    }
  }

  revalidatePath('/');
  revalidatePath('/loans');
  revalidatePath('/advisor');
  revalidatePath('/reports');
  return { ok: true as const };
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
  revalidatePath('/advisor');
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
  revalidatePath('/advisor');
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
  revalidatePath('/advisor');
  return { ok: true as const };
}
