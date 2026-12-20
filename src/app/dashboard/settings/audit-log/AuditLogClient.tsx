'use client';

import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  RefreshCw,
  Search,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';

export interface AuditLogRow {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userRole: string;
  action: string;
  entity: string;
  entityId: string;
  oldData: unknown;
  newData: unknown;
  ipAddress: string;
  createdAt: string;
}

const ENTITY_LABELS: Record<string, string> = {
  center_settings: 'إعدادات المركز',
  users: 'المستخدمون',
  patients: 'المرضى',
  doctors: 'الأطباء',
  appointments: 'المواعيد',
  invoices: 'الفواتير',
  safes: 'الخزائن',
  expenses: 'المصروفات',
  consultations: 'الكشوفات الطبية',
  inventory: 'المخزون',
};

function formatEntityLabel(entity: string) {
  return ENTITY_LABELS[entity] || entity;
}

export default function AuditLogClient({
  initialItems,
}: {
  initialItems: AuditLogRow[];
}) {
  const [items, setItems] = useState<AuditLogRow[]>(initialItems);
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const entities = useMemo(() => {
    const set = new Set(items.map((i) => i.entity).filter(Boolean));
    return Array.from(set).sort();
  }, [items]);

  const stats = useMemo(() => {
    const todayIso = new Date().toISOString().split('T')[0];
    const todayCount = items.filter((i) => i.createdAt.startsWith(todayIso)).length;
    const uniqueUsers = new Set(items.map((i) => i.userId)).size;
    return { total: items.length, todayCount, uniqueUsers };
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (entityFilter !== 'ALL' && item.entity !== entityFilter) return false;
      if (!q) return true;
      const hay = `${item.userName} ${item.userEmail} ${item.action} ${item.entity} ${item.entityId}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, search, entityFilter]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/logs?type=audit&limit=250', {
        headers,
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.items)) setItems(data.items);
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['التوقيت', 'المستخدم', 'البريد', 'الإجراء', 'الجدول', 'معرف السجل'],
      ...filtered.map((r) => [
        r.createdAt ? new Date(r.createdAt).toLocaleString('ar-EG') : '',
        r.userName,
        r.userEmail,
        r.action,
        formatEntityLabel(r.entity),
        r.entityId,
      ]),
    ];
    const csv =
      '\uFEFF' +
      rows
        .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-log-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="p-4 sm:p-6 md:p-8 w-full max-w-6xl mx-auto space-y-6"
      dir="rtl"
    >
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-black text-slate-900">سجل التدقيق</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              توثيق غير قابل للتعديل لجميع التعديلات والعمليات الحساسة داخل النظام
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            تصدير CSV
          </button>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            تحديث
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between gap-3 min-w-0 overflow-hidden">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-500">إجمالي السجلات</div>
            <div className="text-2xl font-black text-slate-900 tabular-nums mt-1">
              {stats.total}
            </div>
          </div>
          <ShieldAlert className="w-8 h-8 shrink-0 text-teal-600 bg-teal-50 p-1.5 rounded-xl" />
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between gap-3 min-w-0 overflow-hidden">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-500">حركات اليوم</div>
            <div className="text-2xl font-black text-amber-700 tabular-nums mt-1">
              {stats.todayCount}
            </div>
          </div>
          <Clock className="w-8 h-8 shrink-0 text-amber-600 bg-amber-50 p-1.5 rounded-xl" />
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between gap-3 min-w-0 overflow-hidden">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-500">المستخدمون المسجّلون</div>
            <div className="text-2xl font-black text-emerald-700 tabular-nums mt-1">
              {stats.uniqueUsers}
            </div>
          </div>
          <Users className="w-8 h-8 shrink-0 text-emerald-600 bg-emerald-50 p-1.5 rounded-xl" />
        </div>
      </div>

      {/* Search & Entity Filter */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث باسم المستخدم، نوع الإجراء، الجدول، أو معرف السجل..."
            className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs"
          />
        </div>
        <select
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs font-semibold text-slate-700"
        >
          <option value="ALL">كل الأقسام والجداول ({items.length})</option>
          {entities.map((ent) => (
            <option key={ent} value={ent}>
              {formatEntityLabel(ent)}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
        <table className="w-full text-right border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
            <tr>
              <th className="p-3.5">التوقيت</th>
              <th className="p-3.5">المستخدم</th>
              <th className="p-3.5">الإجراء</th>
              <th className="p-3.5">الجدول / القسم</th>
              <th className="p-3.5 text-center">التفاصيل</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-10 text-center text-slate-400">
                  لا توجد سجلات تدقيق مطابقة حالياً.
                </td>
              </tr>
            ) : (
              filtered.map((log) => {
                const isOpen = expandedId === log.id;
                const hasDetails = Boolean(log.oldData || log.newData);
                return (
                  <tr key={log.id} className="hover:bg-slate-50/70 align-top">
                    <td className="p-3.5 text-slate-500 tabular-nums">
                      {log.createdAt
                        ? new Date(log.createdAt).toLocaleString('ar-EG')
                        : '—'}
                    </td>
                    <td className="p-3.5">
                      <div className="font-bold text-slate-800">{log.userName}</div>
                      {log.userEmail && (
                        <div className="text-[11px] text-slate-400" dir="ltr">
                          {log.userEmail}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5">
                      <span className="inline-block px-2.5 py-1 rounded-lg bg-teal-50 text-teal-700 font-mono font-bold text-[11px]">
                        {log.action}
                      </span>
                    </td>
                    <td className="p-3.5 text-slate-700">
                      <div className="font-semibold">
                        {formatEntityLabel(log.entity)}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono" dir="ltr">
                        {log.entityId}
                      </div>
                      {isOpen && hasDetails && (
                        <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                          {Boolean(log.oldData) && (
                            <div className="bg-rose-50/60 border border-rose-200 rounded-xl p-2.5">
                              <div className="font-bold text-rose-700 mb-1">
                                قبل التعديل
                              </div>
                              <pre
                                dir="ltr"
                                className="whitespace-pre-wrap break-all text-slate-700 text-[10px] max-h-40 overflow-y-auto"
                              >
                                {JSON.stringify(log.oldData, null, 2)}
                              </pre>
                            </div>
                          )}
                          {Boolean(log.newData) && (
                            <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-2.5">
                              <div className="font-bold text-emerald-700 mb-1">
                                بعد التعديل
                              </div>
                              <pre
                                dir="ltr"
                                className="whitespace-pre-wrap break-all text-slate-700 text-[10px] max-h-40 overflow-y-auto"
                              >
                                {JSON.stringify(log.newData, null, 2)}
                              </pre>
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5 text-center">
                      {hasDetails ? (
                        <button
                          type="button"
                          onClick={() => setExpandedId(isOpen ? null : log.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold cursor-pointer"
                        >
                          {isOpen ? (
                            <>
                              إخفاء <ChevronUp className="w-3.5 h-3.5" />
                            </>
                          ) : (
                            <>
                              عرض <ChevronDown className="w-3.5 h-3.5" />
                            </>
                          )}
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
