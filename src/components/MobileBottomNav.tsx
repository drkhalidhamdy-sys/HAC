'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  CalendarCheck,
  Users,
  Calculator,
  Briefcase,
  Stethoscope,
  Menu,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { canAccessModule } from '@/lib/permissions';

interface NavTab {
  id: string;
  label: string;
  href: string;
  matchPrefixes: string[];
  icon: typeof LayoutDashboard;
}

export default function MobileBottomNav({
  onOpenMenu,
}: {
  onOpenMenu: () => void;
}) {
  const pathname = usePathname();
  const { dbUser } = useAuth();

  if (!dbUser) return null;

  const allow = (moduleId: string) =>
    canAccessModule(dbUser.role, dbUser.permissions, moduleId);

  const tabs: NavTab[] = [];

  if (allow('dashboard')) {
    tabs.push({
      id: 'dashboard',
      label: 'الرئيسية',
      href: '/dashboard',
      matchPrefixes: ['/dashboard'],
      icon: LayoutDashboard,
    });
  }

  if (allow('appointments')) {
    tabs.push({
      id: 'appointments',
      label: 'المواعيد',
      href: '/dashboard/appointments/booking',
      matchPrefixes: ['/dashboard/appointments'],
      icon: CalendarCheck,
    });
  }

  if (allow('patients')) {
    tabs.push({
      id: 'patients',
      label: 'المرضى',
      href: '/dashboard/patients/list',
      matchPrefixes: ['/dashboard/patients'],
      icon: Users,
    });
  }

  if (allow('invoices')) {
    tabs.push({
      id: 'invoices',
      label: 'الحسابات',
      href: '/dashboard/invoices/list',
      matchPrefixes: ['/dashboard/invoices', '/dashboard/treasury'],
      icon: Calculator,
    });
  } else if (allow('doctors')) {
    tabs.push({
      id: 'doctors',
      label: 'الكشف',
      href: '/dashboard/consultation',
      matchPrefixes: ['/dashboard/consultation', '/dashboard/doctors'],
      icon: Stethoscope,
    });
  } else if (allow('workspace')) {
    tabs.push({
      id: 'workspace',
      label: 'مساحتي',
      href: '/dashboard/workspace',
      matchPrefixes: ['/dashboard/workspace'],
      icon: Briefcase,
    });
  }

  // Fallback if user has limited custom permissions
  if (tabs.length < 4 && allow('workspace') && !tabs.some((t) => t.id === 'workspace')) {
    tabs.push({
      id: 'workspace',
      label: 'مساحتي',
      href: '/dashboard/workspace',
      matchPrefixes: ['/dashboard/workspace'],
      icon: Briefcase,
    });
  }

  const visibleTabs = tabs.slice(0, 4);

  const isTabActive = (tab: NavTab) => {
    if (tab.id === 'dashboard') {
      return pathname === '/dashboard';
    }
    return tab.matchPrefixes.some(
      (prefix) => pathname === prefix || pathname.startsWith(prefix + '/')
    );
  };

  return (
    <nav
      aria-label="التنقل السريع للجوال"
      dir="rtl"
      className="mobile-chrome-bottom md:hidden print:hidden fixed bottom-0 inset-x-0 z-40 border-t shadow-[0_-4px_20px_-8px_rgba(15,23,42,0.1)]"
    >
      <div className="flex items-stretch justify-around h-16 px-1">
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const active = isTabActive(tab);
          return (
            <Link
              key={tab.id}
              href={tab.href}
              className={`flex-1 flex flex-col items-center justify-center gap-1 rounded-xl mx-0.5 my-1.5 border transition-colors active:scale-95 ${
                active
                  ? 'text-[#0284c7] bg-sky-50 border-sky-200 font-bold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 border-transparent font-medium'
              }`}
            >
              <Icon
                className={`w-5 h-5 shrink-0 ${
                  active ? 'text-[#0284c7] stroke-[2.25]' : 'text-slate-500'
                }`}
              />
              <span className="text-[10px] leading-none truncate max-w-[68px]">
                {tab.label}
              </span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onOpenMenu}
          className="flex-1 flex flex-col items-center justify-center gap-1 rounded-xl mx-0.5 my-1.5 border border-transparent text-slate-600 hover:text-slate-900 active:scale-95 transition-colors font-medium cursor-pointer"
        >
          <Menu className="w-5 h-5 shrink-0" />
          <span className="text-[10px] leading-none">الأقسام</span>
        </button>
      </div>
    </nav>
  );
}
