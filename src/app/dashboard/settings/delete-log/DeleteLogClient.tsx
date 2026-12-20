'use client';

import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  FolderArchive,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';

export interface DeleteLogRow {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userRole: string;
  entity: string;
  entityId: string;
  reason: string;
  snapshot: unknown;
  deletedAt: string;
}

export default function DeleteLogClient({
  initialItems,
}: {
  initialItems: DeleteLogRow[];
}) {
  const [items, setItems] = useState<DeleteLogRow[]>(initialItems);
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const entities = useMemo(() => {
    return Array.from(new Set(items.map((i) => i.entity).filter(Boolean))).sort();
  }, [items]);

  const stats = useMemo(() => {
    const todayIso = new Date().toISOString().split('T')[0];
    const todayCount = items.filter((i) => i.deletedAt.startsWith(todayIso)).length;
    return {
      total: items.length,
      todayCount,
      entitiesCount: entities.length,
    };
  }, [items, entities]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (entityFilter !== 'ALL' && item.entity !== entityFilter) return false;
      if (!q) return true;
      const hay = `${item.userName} ${item.entity} ${item.entityId} ${item.reason}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, search, entityFilter]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/logs?type=delete&limit=250', {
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

  return (
    <div
      className="p-4 sm:p-6 md:p-8 w-full max-w-6xl mx-auto space-y-6"
      dir="rtl"
    >
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-black text-slate-900">سجل الحذف</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              أرشيف كامل لجميع السجلات المحذوفة مع نسخة من بياناتها ومن قام بعملية الحذف وسببه
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          تحديث السجل
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between gap-3 min-w-0 overflow-hidden">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-500">إجمالي المحذوفات</div>
            <div className="text-2xl font-black text-rose-700 tabular-nums mt-1">
              {stats.total}
            </div>
          </div>
          <Trash2 className="w-8 h-8 shrink-0 text-rose-600 bg-rose-50 p-1.5 rounded-xl" />
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between gap-3 min-w-0 overflow-hidden">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-500">محذوفات اليوم</div>
            <div className="text-2xl font-black text-amber-700 tabular-nums mt-1">
              {stats.todayCount}
            </div>
          </div>
          <Clock className="w-8 h-8 shrink-0 text-amber-600 bg-amber-50 p-1.5 rounded-xl" />
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between gap-3 min-w-0 overflow-hidden">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-500">الجداول المتأثرة</div>
            <div className="text-2xl font-black text-slate-900 tabular-nums mt-1">
              {stats.entitiesCount}
            </div>
          </div>
          <FolderArchive className="w-8 h-8 shrink-0 text-teal-600 bg-teal-50 p-1.5 rounded-xl" />
        </div>
      </div>

      {/* Search & Filter */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالمستخدم، الجدول، معرف السجل، أو سبب الحذف..."
            className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs"
          />
        </div>
        <select
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs font-semibold text-slate-700"
        >
          <option value="ALL">كل الأقسام ({items.length})</option>
          {entities.map((ent) => (
            <option key={ent} value={ent}>
              {ent}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
        <table className="w-full text-right border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
            <tr>
              <th className="p-3.5">تاريخ الحذف</th>
              <th className="p-3.5">المستخدم</th>
              <th className="p-3.5">الجدول / الكيان</th>
              <th className="p-3.5">السبب</th>
              <th className="p-3.5 text-center">نسخة البيانات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-10 text-center text-slate-400">
                  لا توجد عناصر محذوفة مسجلة في سجل الحذف حتى الآن.
                </td>
              </tr>
            ) : (
              filtered.map((row) => {
                const isOpen = expandedId === row.id;
                return (
                  <tr key={row.id} className="hover:bg-slate-50/70 align-top">
                    <td className="p-3.5 text-slate-500 tabular-nums">
                      {row.deletedAt
                        ? new Date(row.deletedAt).toLocaleString('ar-EG')
                        : '—'}
                    </td>
                    <td className="p-3.5">
                      <div className="font-bold text-slate-800">{row.userName}</div>
                      {row.userEmail && (
                        <div className="text-[11px] text-slate-400" dir="ltr">
                          {row.userEmail}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5">
                      <div className="font-semibold text-rose-700">{row.entity}</div>
                      <div className="text-[11px] text-slate-400 font-mono" dir="ltr">
                        {row.entityId}
                      </div>
                      {isOpen && (
                        <div className="mt-3 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                          <div className="font-bold text-slate-700 mb-1 text-[11px]">
                            لقطة البيانات قبل الحذف (Snapshot)
                          </div>
                          <pre
                            dir="ltr"
                            className="whitespace-pre-wrap break-all text-slate-700 text-[10px] max-h-48 overflow-y-auto"
                          >
                            {JSON.stringify(row.snapshot, null, 2)}
                          </pre>
                        </div>
                      )}
                    </td>
                    <td className="p-3.5 text-slate-600">{row.reason}</td>
                    <td className="p-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : row.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold cursor-pointer"
                      >
                        {isOpen ? (
                          <>
                            إخفاء <ChevronUp className="w-3.5 h-3.5" />
                          </>
                        ) : (
                          <>
                            معاينة <ChevronDown className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>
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
