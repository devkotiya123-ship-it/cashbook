import * as React from 'react';
import { fetchActivityLogs, fetchCoreLookups } from '@/lib/data-queries';
import { SettingsView } from '@/components/settings/settings-view';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const [{ categories, parties, members, settings }, activityLogs] = await Promise.all([
    fetchCoreLookups(),
    fetchActivityLogs(120),
  ]);

  return (
    <SettingsView
      categories={categories}
      parties={parties}
      members={members}
      settings={settings}
      activityLogs={activityLogs}
    />
  );
}
