'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireAuthorizedMember } from '@/lib/supabase/require-member';
import type { EntryFieldSettings } from '@/lib/types';

export async function createCategoryAction(input: {
  name: string;
  type: 'cash_in' | 'cash_out' | 'both';
  color?: string;
}) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const name = input.name.trim();
  if (!name) return { ok: false as const, error: 'Category name is required.' };

  const { error } = await supabase.from('categories').insert({
    name,
    type: input.type,
    color: input.color || '#4f46e5',
    created_by: ctx.userId,
  });

  if (error) return { ok: false as const, error: error.message };

  revalidatePath('/settings');
  revalidatePath('/cashbook');
  revalidatePath('/reports');
  return { ok: true as const };
}

export async function updateCategoryAction(
  id: string,
  input: { name: string; type: 'cash_in' | 'cash_out' | 'both'; color?: string }
) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const { error } = await supabase
    .from('categories')
    .update({
      name: input.name.trim(),
      type: input.type,
      color: input.color || '#4f46e5',
      updated_by: ctx.userId,
    })
    .eq('id', id)
    .is('deleted_at', null);

  if (error) return { ok: false as const, error: error.message };

  revalidatePath('/settings');
  revalidatePath('/cashbook');
  revalidatePath('/reports');
  return { ok: true as const };
}

export async function softDeleteCategoryAction(id: string) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const { error } = await supabase
    .from('categories')
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: ctx.userId,
      updated_by: ctx.userId,
    })
    .eq('id', id)
    .is('deleted_at', null);

  if (error) return { ok: false as const, error: error.message };

  revalidatePath('/settings');
  revalidatePath('/cashbook');
  return { ok: true as const };
}

export async function createPartyAction(input: {
  name: string;
  phone?: string;
  party_type: 'person' | 'merchant' | 'lender' | 'utility' | 'other';
  notes?: string;
}) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const name = input.name.trim();
  if (!name) return { ok: false as const, error: 'Party name is required.' };

  const { error } = await supabase.from('parties').insert({
    name,
    phone: input.phone?.trim() || null,
    party_type: input.party_type,
    notes: input.notes?.trim() || null,
    created_by: ctx.userId,
  });

  if (error) return { ok: false as const, error: error.message };

  revalidatePath('/settings');
  revalidatePath('/cashbook');
  return { ok: true as const };
}

export async function updatePartyAction(
  id: string,
  input: {
    name: string;
    phone?: string;
    party_type: 'person' | 'merchant' | 'lender' | 'utility' | 'other';
    notes?: string;
  }
) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const { error } = await supabase
    .from('parties')
    .update({
      name: input.name.trim(),
      phone: input.phone?.trim() || null,
      party_type: input.party_type,
      notes: input.notes?.trim() || null,
      updated_by: ctx.userId,
    })
    .eq('id', id)
    .is('deleted_at', null);

  if (error) return { ok: false as const, error: error.message };

  revalidatePath('/settings');
  revalidatePath('/cashbook');
  return { ok: true as const };
}

export async function softDeletePartyAction(id: string) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const { error } = await supabase
    .from('parties')
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: ctx.userId,
      updated_by: ctx.userId,
    })
    .eq('id', id)
    .is('deleted_at', null);

  if (error) return { ok: false as const, error: error.message };

  revalidatePath('/settings');
  revalidatePath('/cashbook');
  return { ok: true as const };
}

export async function updateAppSettingsAction(input: {
  book_name: string;
  entry_fields: EntryFieldSettings;
  payment_modes: string[];
}) {
  const ctx = await requireAuthorizedMember();
  const supabase = await createClient();

  const modes = input.payment_modes
    .map((m) => m.trim())
    .filter(Boolean);

  const { error } = await supabase
    .from('app_settings')
    .update({
      book_name: input.book_name.trim() || 'Pawan & Dev CashBook',
      entry_fields: input.entry_fields,
      payment_modes: modes.length > 0 ? modes : ['Cash', 'UPI', 'Bank Transfer'],
      updated_by: ctx.userId,
    })
    .eq('id', 'default');

  if (error) return { ok: false as const, error: error.message };

  revalidatePath('/', 'layout');
  revalidatePath('/settings');
  revalidatePath('/cashbook');
  return { ok: true as const };
}
