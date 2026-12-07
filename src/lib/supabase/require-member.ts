import { cache } from 'react';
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
 * Request-scoped cached auth + allowlist guard so layout and page
 * never duplicate Supabase Auth or profiles queries in the same render.
 */
export const requireAuthorizedMember = cache(async (): Promise<AuthenticatedContext> => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();

  let userId = claimsData?.claims?.sub as string | undefined;
  let userEmail = claimsData?.claims?.email as string | undefined;
  let metaAvatar: string | null = null;

  if (!userId || !userEmail) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      redirect('/login');
    }
    userId = user.id;
    userEmail = user.email;
    metaAvatar = (user.user_metadata?.avatar_url as string | undefined) ?? null;
  }

  const allowed = getAllowedMember(userEmail);
  if (!allowed) {
    await supabase.auth.signOut();
    redirect('/unauthorized');
  }

  const { data: profileRow } = await supabase
    .from('profiles')
    .select('id, email, full_name, phone, role, avatar_url, is_active')
    .eq('id', userId)
    .maybeSingle();

  const profile: MemberProfile = profileRow ?? {
    id: userId,
    email: allowed.email,
    full_name: allowed.name,
    phone: allowed.phone,
    role: 'admin',
    avatar_url: metaAvatar,
    is_active: true,
  };

  if (!profile.is_active) {
    await supabase.auth.signOut();
    redirect('/unauthorized');
  }

  return {
    userId,
    email: allowed.email,
    member: allowed,
    profile,
  };
});
