import * as React from 'react';
import { requireAuthorizedMember } from '@/lib/supabase/require-member';
import { fetchCoreLookups, fetchEmailImports } from '@/lib/data-queries';
import { ImportsView } from '@/components/imports/imports-view';

export const dynamic = 'force-dynamic';

export default async function ImportsPage() {
  const { profile } = await requireAuthorizedMember();
  const [{ accounts, categories, parties, settings }, { imports, gmailConnections }] =
    await Promise.all([fetchCoreLookups(), fetchEmailImports()]);

  return (
    <ImportsView
      profile={profile}
      imports={imports}
      gmailConnections={gmailConnections}
      accounts={accounts}
      categories={categories}
      parties={parties}
      settings={settings}
    />
  );
}
