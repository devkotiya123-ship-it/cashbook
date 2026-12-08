'use client';

import * as React from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  BookOpenText,
  Landmark,
  CalendarClock,
  CreditCard,
  BarChart3,
  MailCheck,
  Settings,
  LogOut,
  Menu,
  X,
  Sparkles,
  Smartphone,
  Share,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { BrandLogo } from '@/components/ui/brand-logo';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { MemberProfile } from '@/lib/types';

interface AppShellProps {
  profile: MemberProfile;
  bookName: string;
  pendingImportsCount: number;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/cashbook', label: 'Cashbook', icon: BookOpenText },
  { href: '/accounts', label: 'Accounts', icon: Landmark },
  { href: '/loans', label: 'Loans & EMIs', icon: CalendarClock },
  { href: '/cards', label: 'Credit Cards', icon: CreditCard },
  { href: '/advisor', label: 'AI Finance Guru', icon: Sparkles },
  { href: '/reports', label: 'Reports', icon: BarChart3 },
  { href: '/imports', label: 'Email Import', icon: MailCheck },
  { href: '/settings', label: 'Settings', icon: Settings },
] as const;

const MOBILE_TABS = [
  { href: '/', label: 'Home', icon: LayoutDashboard },
  { href: '/cashbook', label: 'Cashbook', icon: BookOpenText },
  { href: '/accounts', label: 'Accounts', icon: Landmark },
  { href: '/loans', label: 'Loans', icon: CalendarClock },
] as const;

export function AppShell({
  profile,
  bookName,
  pendingImportsCount,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const [installHelpOpen, setInstallHelpOpen] = useState(false);
  const [pendingNav, setPendingNav] = useState<{ target: string; from: string } | null>(null);

  const activePath =
    pendingNav && pendingNav.from === pathname ? pendingNav.target : pathname;

  function markNavigating(href: string) {
    if (href !== pathname) {
      setPendingNav({ target: href, from: pathname });
    }
    setMoreOpen(false);
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  }

  const isMoreActive = ['/cards', '/advisor', '/reports', '/imports', '/settings'].some(
    (p) => activePath === p || activePath.startsWith(`${p}/`)
  );

  const initials = profile.full_name.slice(0, 1).toUpperCase();

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 md:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:border-r md:border-slate-200 md:bg-white">
        <div className="flex h-16 items-center gap-3 border-b border-slate-100 px-5">
          <BrandLogo size="md" />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900">{bookName}</p>
            <p className="text-[11px] font-medium text-slate-500">
              Pawan &amp; Dev · INR
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/'
                ? activePath === '/'
                : activePath === item.href || activePath.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                onClick={() => markNavigating(item.href)}
                className={cn(
                  'flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                  active
                    ? 'bg-indigo-50 text-indigo-700 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                )}
              >
                <span className="flex items-center gap-3">
                  <Icon className={cn('h-4 w-4 shrink-0', item.href === '/advisor' && 'text-indigo-600')} />
                  {item.label}
                </span>
                {item.href === '/imports' && pendingImportsCount > 0 && (
                  <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-bold text-white">
                    {pendingImportsCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-3">
          <div className="flex items-center justify-between rounded-xl bg-slate-50 p-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900">
                  {profile.full_name}
                </p>
                <p className="truncate text-[11px] text-slate-500">Admin · IST</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-rose-600"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur md:hidden">
          <Link href="/" prefetch={false} onClick={() => markNavigating('/')} className="flex min-w-0 items-center gap-2.5">
            <BrandLogo size="sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">{bookName}</p>
              <p className="text-[10px] font-medium text-slate-500">
                Signed in as {profile.full_name} (Admin)
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-1">
            <Link
              href="/advisor"
              prefetch={false}
              onClick={() => markNavigating('/advisor')}
              className="rounded-xl p-2 text-indigo-600 hover:bg-indigo-50"
              aria-label="AI Finance Guru"
              title="AI Finance Guru"
            >
              <Sparkles className="h-5 w-5" />
            </Link>
            <Link
              href="/imports"
              prefetch={false}
              onClick={() => markNavigating('/imports')}
              className="relative rounded-xl p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Pending email imports"
            >
              <MailCheck className="h-5 w-5" />
              {pendingImportsCount > 0 && (
                <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white">
                  {pendingImportsCount}
                </span>
              )}
            </Link>
            <Link
              href="/settings"
              prefetch={false}
              onClick={() => markNavigating('/settings')}
              className="rounded-xl p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Settings"
            >
              <Settings className="h-5 w-5" />
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-3.5 pt-4 pb-24 sm:px-6 md:py-6 md:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile Navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur md:hidden"
      >
        <div className="grid grid-cols-5">
          {MOBILE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active =
              tab.href === '/'
                ? activePath === '/'
                : activePath === tab.href || activePath.startsWith(`${tab.href}/`);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                prefetch={false}
                onClick={() => markNavigating(tab.href)}
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium',
                  active ? 'text-indigo-600 font-semibold' : 'text-slate-500'
                )}
              >
                <Icon className="h-5 w-5" />
                <span>{tab.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            className={cn(
              'relative flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium',
              isMoreActive || moreOpen
                ? 'text-indigo-600 font-semibold'
                : 'text-slate-500'
            )}
          >
            {moreOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            <span>More</span>
            {pendingImportsCount > 0 && !moreOpen && (
              <span className="absolute top-1.5 right-4 h-2 w-2 rounded-full bg-indigo-600" />
            )}
          </button>
        </div>
      </nav>

      {/* Mobile "More" Drawer Sheet */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/40 md:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="absolute inset-x-0 bottom-16 rounded-t-3xl border-t border-slate-200 bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between px-1">
              <div>
                <p className="text-sm font-bold text-slate-900">More Sections</p>
                <p className="text-xs text-slate-500">
                  {profile.full_name} · {profile.email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { href: '/advisor', label: 'AI Finance Guru', icon: Sparkles },
                { href: '/cards', label: 'Credit Cards', icon: CreditCard },
                { href: '/reports', label: 'Reports & Export', icon: BarChart3 },
                {
                  href: '/imports',
                  label: 'Email Import',
                  icon: MailCheck,
                  badge: pendingImportsCount,
                },
                { href: '/settings', label: 'Settings & Logs', icon: Settings },
              ].map((item) => {
                const Icon = item.icon;
                const active = activePath === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    onClick={() => markNavigating(item.href)}
                    className={cn(
                      'flex items-center justify-between rounded-2xl border p-3.5 text-sm font-semibold',
                      active
                        ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 text-indigo-600" />
                      {item.label}
                    </span>
                    {item.badge ? (
                      <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-bold text-white">
                        {item.badge}
                      </span>
                    ) : null}
                  </Link>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setInstallHelpOpen(true);
                }}
                className="flex items-center gap-2.5 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-left text-sm font-semibold text-indigo-800"
              >
                <Smartphone className="h-4 w-4 text-indigo-600 shrink-0" />
                iPhone Shortcut
              </button>
            </div>
          </div>
        </div>
      )}

      {/* iPhone / Mobile Add to Home Screen Guide Dialog */}
      <Dialog open={installHelpOpen} onOpenChange={setInstallHelpOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Smartphone className="h-5 w-5 text-indigo-600" />
              iPhone Home Screen Shortcut Guide
            </DialogTitle>
            <DialogDescription>
              Follow these exact steps in iPhone Safari to install CashBook on your Home Screen.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs text-slate-700">
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
              <strong>Important:</strong> iPhone par <strong>Safari browser</strong> se open karein (WhatsApp/Instagram ke inside browser ya Chrome par aksar Add to Home Screen option nahi dikhta).
            </div>

            <ol className="list-decimal space-y-2 pl-4">
              <li>
                iPhone mein <strong>Safari</strong> kholein aur{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
                  cashbook-flame.vercel.app
                </code>{' '}
                open karein.
              </li>
              <li>
                Bottom bar mein{' '}
                <span className="inline-flex items-center gap-1 font-semibold text-indigo-700">
                  <Share className="h-3.5 w-3.5" /> Share button
                </span>{' '}
                (box with upward arrow) dabaein.
              </li>
              <li>
                Neeche scroll karke <strong>&ldquo;Add to Home Screen&rdquo;</strong> tap karein.
              </li>
              <li>
                Upar right corner mein <strong>Add</strong> dabate hi CashBook app icon ke saath Home Screen par aa jayega!
              </li>
            </ol>

            <div className="flex justify-end pt-1">
              <Button size="sm" onClick={() => setInstallHelpOpen(false)}>
                Got it
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
