import type { Metadata } from 'next';
import React from 'react';
import { AdminShell } from '@/components/admin/AdminShell';

export const metadata: Metadata = {
  title: {
    default: 'Admin ERP Portal | Ecreation IT Solution',
    template: '%s | Ecreation Admin ERP',
  },
  manifest: '/manifest.webmanifest',
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
  appleWebApp: {
    capable: true,
    title: 'Ecreation ERP',
    statusBarStyle: 'black-translucent',
  },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
