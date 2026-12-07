import * as React from 'react';
import { requireAuthorizedMember } from '@/lib/supabase/require-member';
import { fetchCoreLookups, fetchEmailImports } from '@/lib/data-queries';
import { ImportsView } from '@/components/imports/imports-view';

export const dynamic = 'force-dynamic';

export default async function ImportsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; connected?: string }>;
}) {
  const params = await searchParams;
  const { profile } = await requireAuthorizedMember();
  const [{ accounts, categories, parties, settings }, { imports, gmailConnections }] =
    await Promise.all([fetchCoreLookups(), fetchEmailImports()]);

  const isGmailOAuthConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );

  return (
    <ImportsView
      profile={profile}
      imports={imports}
      gmailConnections={gmailConnections}
      accounts={accounts}
      categories={categories}
      parties={parties}
      settings={settings}
      oauthError={params.error ?? null}
      oauthConnected={params.connected === '1'}
      isGmailOAuthConfigured={isGmailOAuthConfigured}
    />
  );
}
