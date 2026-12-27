'use client';

import { useEffect } from 'react';
import { WifiOff, Wifi } from 'lucide-react';
import { useOnlineStatus } from '@/hooks/usePWAInstall';

export default function PWABootstrap() {
  const { isOnline, justRestored } = useOnlineStatus();

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    // Never run a Service Worker in development/preview so stale JS chunks never drift from SSR HTML
    if (process.env.NODE_ENV !== 'production') {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
      if ('caches' in window) {
        window.caches
          .keys()
          .then((keys) =>
            Promise.all(
              keys
                .filter((k) => k.startsWith('medical-erp-shell'))
                .map((k) => window.caches.delete(k))
            )
          )
          .catch(() => {});
      }
      return;
    }

    const register = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .catch(() => {
          // Silently ignore in restricted preview contexts
        });
    };

    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register, { once: true });
      return () => window.removeEventListener('load', register);
    }
  }, []);

  if (isOnline && !justRestored) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-20 md:bottom-4 left-1/2 -translate-x-1/2 z-[65] print:hidden px-4 py-2 rounded-full shadow-lg text-xs font-bold flex items-center gap-2 whitespace-nowrap transition-all ${
        !isOnline
          ? 'bg-amber-600 text-white'
          : 'bg-emerald-600 text-white'
      }`}
    >
      {!isOnline ? (
        <>
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>لا يوجد اتصال بالشبكة — بعض البيانات قد لا تتحدث</span>
        </>
      ) : (
        <>
          <Wifi className="w-3.5 h-3.5 shrink-0" />
          <span>تمت استعادة الاتصال بالشبكة</span>
        </>
      )}
    </div>
  );
}
