'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, ExternalLink, Lock, MapPin, MessageSquareLock, ShieldCheck, Sliders, Smartphone } from 'lucide-react';

const TABS = [
  { label: 'Overview', href: '/admin/messenger', icon: MessageSquareLock },
  { label: 'Private Access Groups', href: '/admin/messenger/groups', icon: Lock },
  { label: 'Mobiles & Desktops', href: '/admin/messenger/users', icon: Smartphone },
  { label: 'GPS & Live Map', href: '/admin/messenger/tracking', icon: MapPin },
  { label: 'Social Activity Report', href: '/admin/messenger/social-report', icon: BarChart3 },
  { label: 'Settings & APK/PWA', href: '/admin/messenger/settings', icon: Sliders }
];

export function MessengerSubNav({ version }: { version?: string }) {
  const pathname = usePathname();

  return (
    <div className="mb-6 rounded-2xl border border-emerald-200/80 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#075E54] text-white shadow">
            <ShieldCheck className="h-6 w-6 text-emerald-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-black text-stone-950">Ecreation SecureComm Control Center</h1>
              {version && (
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                  Live v{version}
                </span>
              )}
            </div>
            <p className="text-xs text-stone-500">
              Manage authorized SIM &amp; Wi-Fi mobiles, E2EE security, OTA updates, and APK/PWA downloads.
            </p>
          </div>
        </div>

        <Link
          href="/messenger"
          target="_blank"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#00A884] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#008F6F]"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Open Messenger App
        </Link>
      </div>

      <div className="mt-4 flex flex-wrap gap-2 border-t border-stone-100 pt-3">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-[#075E54] text-white shadow-sm'
                  : 'bg-stone-100 text-stone-700 hover:bg-emerald-50 hover:text-emerald-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
