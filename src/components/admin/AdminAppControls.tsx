'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  Smartphone,
  RefreshCw,
  Sparkles,
  Wifi
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { APP_VERSION } from '@/lib/appVersion';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    AndroidBridge?: {
      getAppVersion: () => string;
      shareContent: (title: string, text: string, url: string) => void;
      openExternal: (url: string) => void;
      clearCacheAndReload: () => void;
    };
  }
}

interface AdminAppControlsProps {
  onManualSync?: () => void;
}

export const AdminAppControls: React.FC<AdminAppControlsProps> = ({ onManualSync }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [liveVersion, setLiveVersion] = useState(APP_VERSION);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const checkLiveVersion = useCallback(async (manual = false) => {
    if (manual) setSyncing(true);
    try {
      const res = await fetch('/api/app-version', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.version) {
          setLiveVersion(data.version);
          if (data.version !== APP_VERSION) {
            setUpdateAvailable(true);
          }
        }
      }
      if (manual) {
        window.dispatchEvent(new CustomEvent('ecreation:admin-sync'));
        onManualSync?.();
      }
    } catch {
      // ignore transient offline
    } finally {
      if (manual) {
        setTimeout(() => setSyncing(false), 500);
      }
    }
  }, [onManualSync]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (
        window.AndroidBridge?.getAppVersion ||
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone
      ) {
        setIsInstalled(true);
      }

      if ('serviceWorker' in navigator) {
        navigator.serviceWorker
          .register('/sw.js', { scope: '/admin' })
          .then((reg) => {
            reg.addEventListener('updatefound', () => {
              const newWorker = reg.installing;
              if (newWorker) {
                newWorker.addEventListener('statechange', () => {
                  if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                    setUpdateAvailable(true);
                  }
                });
              }
            });
          })
          .catch(() => {});
      }

      const handleBeforeInstall = (e: Event) => {
        e.preventDefault();
        setDeferredPrompt(e as BeforeInstallPromptEvent);
      };

      const handleAppInstalled = () => {
        setIsInstalled(true);
        setDeferredPrompt(null);
      };

      window.addEventListener('beforeinstallprompt', handleBeforeInstall);
      window.addEventListener('appinstalled', handleAppInstalled);

      checkLiveVersion(false);
      const savedInterval = Number(localStorage.getItem('ecreation_sync_interval') || '30');
      const intervalMs = Math.max(15, savedInterval) * 1000;
      const timer = setInterval(() => {
        if (document.visibilityState === 'hidden') return;
        checkLiveVersion(false);
        window.dispatchEvent(new CustomEvent('ecreation:admin-sync'));
      }, intervalMs);

      return () => {
        window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
        window.removeEventListener('appinstalled', handleAppInstalled);
        clearInterval(timer);
      };
    }
  }, [checkLiveVersion]);

  const handleInstallPwa = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
    }
  };

  const handleApplyUpdate = () => {
    if (window.AndroidBridge?.clearCacheAndReload) {
      window.AndroidBridge.clearCacheAndReload();
      return;
    }
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'SKIP_WAITING' });
    }
    window.location.reload();
  };

  return (
    <div className="w-full min-w-0 space-y-2">
      {/* Live Auto-Update Banner (only shown when a newer version is available) */}
      {updateAvailable && (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm">
          <div className="flex min-w-0 items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className="truncate">Update v{liveVersion} ready</span>
          </div>
          <Button
            size="sm"
            onClick={handleApplyUpdate}
            className="h-6 shrink-0 rounded-lg bg-white px-2.5 text-[10px] font-black text-emerald-800 hover:bg-emerald-50 cursor-pointer"
          >
            Update
          </Button>
        </div>
      )}

      {/* Clean Single-Line Native App Header Strip */}
      <div className="flex w-full min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-black tracking-tight text-stone-950 dark:text-white sm:text-base">
            Ecreation ERP
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
            <Wifi className="h-2.5 w-2.5 text-emerald-600" />
            Live
          </span>
          <span className="hidden shrink-0 rounded-full border border-stone-200 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-stone-600 sm:inline-flex">
            v{liveVersion}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {!isInstalled && deferredPrompt && (
            <button
              type="button"
              onClick={handleInstallPwa}
              className="inline-flex h-8 items-center gap-1 rounded-xl bg-stone-950 px-2.5 text-[11px] font-bold text-amber-300 shadow-2xs transition hover:bg-stone-800 cursor-pointer"
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>Install</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => checkLiveVersion(true)}
            aria-label="Sync Now"
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-amber-500/35 bg-white px-2.5 text-[11px] font-bold text-stone-800 shadow-2xs transition hover:bg-amber-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-amber-600 ${syncing ? 'animate-spin' : ''}`} />
            <span className="hidden xs:inline sm:inline">{syncing ? 'Syncing' : 'Sync'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
