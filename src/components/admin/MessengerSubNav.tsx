'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, BarChart3, ExternalLink, Lock, MapPin, MessageSquareLock, Route, ShieldAlert, ShieldCheck, Sliders, Smartphone } from 'lucide-react';

const TABS = [
  { label: 'Overview', href: '/admin/messenger', icon: MessageSquareLock },
  { label: 'Private Access Groups', href: '/admin/messenger/groups', icon: Lock },
  { label: 'Mobiles & Desktops', href: '/admin/messenger/users', icon: Smartphone },
  { label: 'GPS & Live Map', href: '/admin/messenger/tracking', icon: MapPin },
  { label: 'GPS Activity Report', href: '/admin/messenger/gps-report', icon: Route },
  { label: 'Live Apps (Today)', href: '/admin/messenger/live-apps', icon: Activity },
  { label: 'Social Activity Report', href: '/admin/messenger/social-report', icon: BarChart3 },
  { label: 'Kova Call Twin & Guard', href: '/admin/messenger/kova', icon: ShieldAlert },
  { label: 'Settings & APK/PWA', href: '/admin/messenger/settings', icon: Sliders }
];

export function MessengerSubNav({ version }: { version?: string }) {
  const pathname = usePathname();

  return (
    <div className="mb-5 w-full min-w-0 overflow-hidden rounded-2xl border border-emerald-200/80 bg-white p-3.5 shadow-sm sm:mb-6 sm:p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#075E54] text-white shadow sm:h-11 sm:w-11">
            <ShieldCheck className="h-5 w-5 text-emerald-300 sm:h-6 sm:w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <h1 className="truncate text-sm font-black text-stone-950 sm:text-lg">
                SecureComm Control Center
              </h1>
              {version && (
                <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 sm:text-[11px]">
                  v{version}
                </span>
              )}
            </div>
            <p className="hidden text-xs text-stone-500 sm:block">
              Manage authorized devices, private groups, GPS tracking, social reports &amp; OTA updates.
            </p>
          </div>
        </div>

        <Link
          href="/messenger"
          target="_blank"
          className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#00A884] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#008F6F] sm:w-auto sm:py-2.5"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Open Messenger App
        </Link>
      </div>

      {/* Swipeable single-row tabs on mobile, wrapped cleanly on desktop */}
      <div className="mt-3 flex gap-1.5 overflow-x-auto border-t border-stone-100 pt-3 pb-1 sm:mt-4 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:pb-0">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-[11px] font-bold transition sm:gap-2 sm:px-3.5 sm:text-xs ${
                active
                  ? 'bg-[#075E54] text-white shadow-sm'
                  : 'bg-stone-100 text-stone-700 hover:bg-emerald-50 hover:text-emerald-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              {tab.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
