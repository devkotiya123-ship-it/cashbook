import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getAllowedMember, type AllowedMember } from '@/lib/auth-constants';
import type { MemberProfile } from '@/lib/types';

export interface AuthenticatedContext {
  userId: string;
  email: string;
  member: AllowedMember;
  profile: MemberProfile;
}

/**
 * Server-side auth + allowlist guard for Server Components and Server Actions.
 */
export async function requireAuthorizedMember(): Promise<AuthenticatedContext> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const allowed = getAllowedMember(user.email);
  if (!allowed) {
    await supabase.auth.signOut();
    redirect('/unauthorized');
  }

  const { data: profileRow } = await supabase
    .from('profiles')
    .select('id, email, full_name, phone, role, avatar_url, is_active')
    .eq('id', user.id)
    .maybeSingle();

  const profile: MemberProfile = profileRow ?? {
    id: user.id,
    email: allowed.email,
    full_name: allowed.name,
    phone: allowed.phone,
    role: 'admin',
    avatar_url: (user.user_metadata?.avatar_url as string | undefined) ?? null,
    is_active: true,
  };

  if (!profile.is_active) {
    await supabase.auth.signOut();
    redirect('/unauthorized');
  }

  return {
    userId: user.id,
    email: allowed.email,
    member: allowed,
    profile,
  };
}
