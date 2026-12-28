'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  LogOut,
  ExternalLink,
  Layers,
  Briefcase,
  FileText,
  Users,
  Loader2,
  Lock,
  Bot,
  LayoutDashboard,
  Sparkles,
  Settings,
  Mail,
  Menu,
  X,
  ChevronRight,
  ChevronDown,
  MessageSquareLock,
  Smartphone,
  Sliders,
  MapPin,
  Route,
  Activity,
  BarChart3,
  FolderKanban,
  ShieldAlert
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/common/Logo';
import { AdminAppControls } from '@/components/admin/AdminAppControls';

interface NavGroup {
  heading: string;
  items: {
    label: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
  }[];
}

export default function AdminLayout({
  children
}: {
  children: React.ReactNode;
}) {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [userEmail, setUserEmail] = useState<string>('admin@ecreation.in');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Accordion state: null by default (all submenus minimized; only one group maximized at a time)
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const router = useRouter();
  const pathname = usePathname();

  const toggleGroup = (heading: string) => {
    setExpandedGroup((prev) => (prev === heading ? null : heading));
  };

  useEffect(() => {
    let cancelled = false;
    const verifyServerSession = async () => {
      try {
        const res = await fetch('/api/auth/login', { cache: 'no-store' });
        if (!res.ok) {
          throw new Error('Unauthorized');
        }
        const data = await res.json();
        if (!cancelled && data?.authenticated) {
          setIsAuthenticated(true);
          setUserEmail(data.email || localStorage.getItem('ecreation_admin_email') || 'admin@ecreate.in');
          return;
        }
      } catch {
        // Invalid or spoofed session — force real login
      }
      if (!cancelled) {
        localStorage.removeItem('ecreation_admin_auth');
        setIsAuthenticated(false);
        router.push(`/login?redirect=${encodeURIComponent(pathname)}`);
      }
    };
    verifyServerSession();
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    localStorage.removeItem('ecreation_admin_auth');
    localStorage.removeItem('ecreation_admin_email');
    document.cookie = 'ecreation_admin_auth=; path=/; max-age=0';
    window.dispatchEvent(new Event('storage'));
    router.push('/login');
  };

  if (isAuthenticated === null || isAuthenticated === false) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#FAF8F5] dark:bg-stone-950 px-4 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-stone-950 border border-amber-500/50 flex items-center justify-center text-amber-400 shadow-lg">
          <Lock className="w-6 h-6 animate-pulse" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-black text-stone-950 dark:text-white">
            Verifying Admin Authorization
          </h2>
          <p className="text-xs text-stone-500">
            Checking session credentials and role-based permissions...
          </p>
        </div>
        <Loader2 className="w-5 h-5 text-amber-600 animate-spin" />
      </div>
    );
  }

  const navGroups: NavGroup[] = [
    {
      heading: 'Operations & CRM',
      items: [
        { label: 'Overview & Reports', href: '/admin', icon: LayoutDashboard },
        { label: 'Live Projects Index', href: '/admin/project-index', icon: FolderKanban },
        { label: 'Enquiries & Reply CRM', href: '/admin/leads', icon: Users },
        { label: 'AI Chat Logs', href: '/admin/chats', icon: Bot }
      ]
    },
    {
      heading: 'Marketing & Promotion',
      items: [{ label: 'Social Promotion Studio', href: '/admin/social-studio', icon: Sparkles }]
    },
    {
      heading: 'Website CMS',
      items: [
        { label: 'Services CMS', href: '/admin/services', icon: Layers },
        { label: 'Projects CMS', href: '/admin/projects', icon: Briefcase },
        { label: 'Blog CMS', href: '/admin/blog', icon: FileText }
      ]
    },
    {
      heading: 'Secure Messenger App',
      items: [
        { label: 'Messenger Overview', href: '/admin/messenger', icon: MessageSquareLock },
        { label: 'Private Access Groups', href: '/admin/messenger/groups', icon: Lock },
        { label: 'Mobiles & Desktops', href: '/admin/messenger/users', icon: Smartphone },
        { label: 'GPS & Live Map', href: '/admin/messenger/tracking', icon: MapPin },
        { label: 'GPS Activity Report', href: '/admin/messenger/gps-report', icon: Route },
        { label: 'Live Apps (Today)', href: '/admin/messenger/live-apps', icon: Activity },
        { label: 'Social Activity Report', href: '/admin/messenger/social-report', icon: BarChart3 },
        { label: 'Kova Call Twin & Guard', href: '/admin/messenger/kova', icon: ShieldAlert },
        { label: 'Settings, Add-on & APK', href: '/admin/messenger/settings', icon: Sliders }
      ]
    },
    {
      heading: 'System Settings',
      items: [
        { label: 'Social & Mobile App', href: '/admin/settings', icon: Settings },
        { label: 'Kova Security & Voice Twin', href: '/admin/messenger/kova', icon: ShieldAlert },
        { label: 'Email SMTP & Templates', href: '/admin/settings/email', icon: Mail }
      ]
    }
  ];

  const mobileBottomNav = [
    { shortLabel: 'Home', href: '/admin', icon: LayoutDashboard },
    { shortLabel: 'Leads', href: '/admin/leads', icon: Users },
    { shortLabel: 'Messenger', href: '/admin/messenger', icon: MessageSquareLock },
    { shortLabel: 'Blogs', href: '/admin/blog', icon: FileText }
  ];

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-gradient-to-b from-[#E3F1EB] via-[#EFF4EC] to-[#F5EFE0] text-stone-950 border-r border-amber-500/35">
      {/* Sidebar Brand Header */}
      <div className="p-4 border-b border-amber-500/25 space-y-3">
        <div className="flex items-center justify-between">
          <Link href="/admin" className="inline-block">
            <Logo size="sm" theme="light" />
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden w-8 h-8 rounded-xl bg-white/80 text-stone-700 flex items-center justify-center border border-amber-500/30 cursor-pointer"
            aria-label="Close Sidebar Menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-3 py-2 rounded-xl bg-white/85 border border-amber-500/25 space-y-0.5">
          <div className="flex items-center gap-1.5 text-[10px] font-mono font-black text-emerald-800 uppercase">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Admin ERP Portal</span>
          </div>
          <div className="text-[11px] font-mono font-semibold text-stone-700 truncate">
            {userEmail}
          </div>
        </div>
      </div>

      {/* Left Menu Accordion Groups (Default minimized; strictly 1 maximized at a time) */}
      <nav aria-label="Admin Sidebar Navigation" className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
        {navGroups.map((group) => {
          const isOpen = expandedGroup === group.heading;
          const hasActiveChild = group.items.some((item) => pathname === item.href);
          const GroupIcon = group.items[0]?.icon || LayoutDashboard;

          return (
            <div
              key={group.heading}
              className={`rounded-2xl border transition-all ${
                isOpen
                  ? 'border-amber-500/45 bg-white/80 shadow-xs'
                  : 'border-amber-500/20 bg-white/55 hover:bg-white/85'
              }`}
            >
              {/* Primary Menu Header (Click to Maximize / Minimize) */}
              <button
                type="button"
                onClick={() => toggleGroup(group.heading)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between gap-2 px-3 py-3 text-left cursor-pointer"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                      isOpen || hasActiveChild
                        ? 'bg-stone-950 text-amber-400'
                        : 'bg-amber-100/80 text-amber-800'
                    }`}
                  >
                    <GroupIcon className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate text-xs font-black tracking-tight text-stone-900">
                    {group.heading}
                  </span>
                  {hasActiveChild && !isOpen && (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" title="Active section" />
                  )}
                </span>

                <span className="flex shrink-0 items-center gap-1.5">
                  <span className="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-500">
                    {group.items.length}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-stone-500 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-stone-950' : ''
                    }`}
                  />
                </span>
              </button>

              {/* Collapsible Submenu */}
              {isOpen && (
                <div className="space-y-1 border-t border-amber-500/15 px-2 py-2">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = pathname === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`group flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-all duration-150 ${
                          isActive
                            ? 'bg-stone-950 text-amber-400 shadow-sm border border-amber-500/40'
                            : 'text-stone-700 hover:bg-amber-50/90 hover:text-stone-950 border border-transparent'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isActive ? 'text-amber-400' : 'text-amber-700 group-hover:text-amber-600'
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <ChevronRight
                          className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                            isActive
                              ? 'text-amber-400 opacity-100'
                              : 'text-stone-400 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5'
                          }`}
                        />
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Sidebar Bottom Actions */}
      <div className="p-3 border-t border-amber-500/25 space-y-2 bg-white/50">
        <Link href="/" className="block">
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start h-9 text-xs font-bold bg-white text-stone-800 border-amber-500/30 hover:bg-amber-50 rounded-xl cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5 mr-2 text-amber-600" />
            View Public Website
          </Button>
        </Link>

        <Button
          size="sm"
          onClick={handleLogout}
          className="w-full justify-start h-9 text-xs font-black bg-red-600 hover:bg-red-500 text-white rounded-xl shadow-xs cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 mr-2" />
          Logout Admin Session
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen w-full max-w-[100vw] overflow-x-hidden bg-[#FAF8F5] dark:bg-stone-950 flex">
      {/* Desktop Sticky Left Sidebar */}
      <aside className="hidden lg:block w-64 xl:w-72 shrink-0 sticky top-0 h-screen z-30">
        <SidebarContent />
      </aside>

      {/* Mobile / Tablet Slide-Over Left Sidebar Drawer */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-stone-950/60 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10 shadow-2xl">
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Right Main Workspace */}
      <div className="flex-1 min-w-0 w-full flex flex-col pb-24 lg:pb-8">
        {/* Clean Single-Line App Header with iPhone Notch Safe-Area */}
        <header className="sticky top-0 z-20 bg-white/95 dark:bg-stone-950/95 backdrop-blur-md border-b border-amber-500/25 px-3 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] sm:px-6 shadow-2xs">
          <div className="max-w-7xl mx-auto flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden h-9 w-9 rounded-xl bg-stone-950 text-amber-400 flex items-center justify-center shrink-0 shadow-xs cursor-pointer"
              aria-label="Open Admin Menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="flex-1 min-w-0">
              <AdminAppControls />
            </div>
          </div>
        </header>

        {/* Active Admin Page Content */}
        <div className="flex-1 min-w-0 w-full">{children}</div>
      </div>

      {/* Native-Style Mobile Bottom Tab Bar (iPhone 13 Pro Max Home-Indicator Safe-Area) */}
      <nav
        aria-label="Mobile Admin Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/98 dark:bg-stone-950/98 backdrop-blur-xl border-t border-stone-200 px-1.5 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-6px_24px_rgba(0,0,0,0.08)]"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 gap-1">
          {mobileBottomNav.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === '/admin'
                ? pathname === '/admin'
                : pathname?.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-w-0 flex-col items-center justify-center rounded-xl py-1.5 px-1 text-[10px] font-bold transition-colors ${
                  isActive
                    ? 'bg-stone-950 text-amber-400 shadow-2xs'
                    : 'text-stone-600 dark:text-stone-400 hover:bg-stone-100'
                }`}
              >
                <Icon className={`h-4 w-4 mb-0.5 shrink-0 ${isActive ? 'text-amber-400' : 'text-stone-500'}`} />
                <span className="truncate max-w-full">{item.shortLabel}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="flex min-w-0 flex-col items-center justify-center rounded-xl py-1.5 px-1 text-[10px] font-bold text-stone-600 hover:bg-stone-100 cursor-pointer"
          >
            <Menu className="h-4 w-4 mb-0.5 shrink-0 text-amber-600" />
            <span className="truncate max-w-full">More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
