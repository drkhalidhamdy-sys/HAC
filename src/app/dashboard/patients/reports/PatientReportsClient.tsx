'use client';

import { useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarCheck,
  Download,
  Printer,
  RotateCcw,
  Search,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { formatEGP } from '@/lib/safes';
import { PastelKpiCard } from '@/components/PastelReportKit';
import {
  getLeadSourceLabel,
  LEAD_SOURCES,
  normalizeSourceKey,
  UNSPECIFIED_LEAD_SOURCE_ID,
  UNSPECIFIED_LEAD_SOURCE_LABEL,
} from '@/lib/crm';

export interface ReportPatient {
  id: string;
  fullName: string;
  fileNumber: string;
  phone: string;
  gender: string;
  leadSource: string;
  loyaltyPoints: number;
  createdDate: string;
}

export interface ReportAppointment {
  id: string;
  patientId: string;
  specialtyName: string;
  status: string;
  date: string;
}

export interface ReportInvoice {
  id: string;
  patientId: string;
  specialtyName: string;
  totalAmount: number;
  paidAmount: number;
  status: string;
  date: string;
}

export default function PatientReportsClient({
  patients = [],
  appointments = [],
  invoices = [],
  specialties = [],
}: {
  patients: ReportPatient[];
  appointments: ReportAppointment[];
  invoices: ReportInvoice[];
  specialties: string[];
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [specialtyFilter, setSpecialtyFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [genderFilter, setGenderFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const leadSources = useMemo(() => {
    const builtInIds = new Set<string>(LEAD_SOURCES.map((s) => s.id));
    const list: { id: string; label: string }[] = LEAD_SOURCES.map((s) => ({
      id: s.id,
      label: s.label,
    }));
    const customSeen = new Set<string>();
    let hasUnspecified = false;

    for (const p of patients) {
      const key = normalizeSourceKey(p.leadSource, {
        emptyAsUnspecified: true,
        preserveCustom: true,
      });
      if (key === UNSPECIFIED_LEAD_SOURCE_ID) {
        hasUnspecified = true;
      } else if (!builtInIds.has(key) && !customSeen.has(key)) {
        customSeen.add(key);
        list.push({ id: key, label: key });
      }
    }

    if (hasUnspecified) {
      list.push({
        id: UNSPECIFIED_LEAD_SOURCE_ID,
        label: UNSPECIFIED_LEAD_SOURCE_LABEL,
      });
    }
    return list;
  }, [patients]);

  const filteredAppointments = useMemo(() => {
    return appointments.filter((a) => {
      if (specialtyFilter !== 'ALL' && a.specialtyName !== specialtyFilter) {
        return false;
      }
      if (dateFrom && a.date < dateFrom) return false;
      if (dateTo && a.date > dateTo) return false;
      return true;
    });
  }, [appointments, specialtyFilter, dateFrom, dateTo]);

  const filteredInvoices = useMemo(() => {
    return invoices.filter((i) => {
      if (i.status === 'CANCELLED') return false;
      if (specialtyFilter !== 'ALL' && i.specialtyName !== specialtyFilter) {
        return false;
      }
      if (dateFrom && i.date < dateFrom) return false;
      if (dateTo && i.date > dateTo) return false;
      return true;
    });
  }, [invoices, specialtyFilter, dateFrom, dateTo]);

  const patientRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return patients
      .filter((p) => {
        const normalizedSource = normalizeSourceKey(p.leadSource, {
          emptyAsUnspecified: true,
          preserveCustom: true,
        });
        const sourceLabel = getLeadSourceLabel(p.leadSource);
        if (sourceFilter !== 'ALL' && normalizedSource !== sourceFilter) {
          return false;
        }
        if (genderFilter !== 'ALL' && (p.gender || 'غير محدد') !== genderFilter) {
          return false;
        }
        if (q) {
          const hay = [
            p.fullName,
            p.fileNumber,
            p.phone,
            p.leadSource,
            sourceLabel,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((p) => {
        const pApts = filteredAppointments.filter((a) => a.patientId === p.id);
        const pInvs = filteredInvoices.filter((i) => i.patientId === p.id);
        const totalBilled = pInvs.reduce((acc, i) => acc + i.totalAmount, 0);
        const totalPaid = pInvs.reduce((acc, i) => acc + i.paidAmount, 0);
        const balance = Math.max(0, totalBilled - totalPaid);
        const isNewInPeriod =
          (!dateFrom || p.createdDate >= dateFrom) &&
          (!dateTo || p.createdDate <= dateTo);

        return {
          ...p,
          visitsCount: pApts.length,
          invoicesCount: pInvs.length,
          totalBilled,
          totalPaid,
          balance,
          isNewInPeriod,
        };
      })
      .filter((row) => {
        if (specialtyFilter !== 'ALL') {
          return row.visitsCount > 0 || row.invoicesCount > 0;
        }
        return true;
      })
      .sort((a, b) => b.totalBilled - a.totalBilled || b.visitsCount - a.visitsCount);
  }, [
    patients,
    filteredAppointments,
    filteredInvoices,
    searchQuery,
    sourceFilter,
    genderFilter,
    specialtyFilter,
    dateFrom,
    dateTo,
  ]);

  const kpis = useMemo(() => {
    const totalPatients = patientRows.length;
    const newPatients = patientRows.filter((r) => r.isNewInPeriod).length;
    const returningPatients = patientRows.filter((r) => r.visitsCount >= 2).length;
    const totalVisits = patientRows.reduce((acc, r) => acc + r.visitsCount, 0);
    const totalRevenue = patientRows.reduce((acc, r) => acc + r.totalPaid, 0);
    const totalReceivables = patientRows.reduce((acc, r) => acc + r.balance, 0);
    const retentionRate =
      totalPatients > 0 ? Math.round((returningPatients / totalPatients) * 100) : 0;

    return {
      totalPatients,
      newPatients,
      totalVisits,
      totalRevenue,
      totalReceivables,
      retentionRate,
    };
  }, [patientRows]);

  const sourceBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of patientRows) {
      const label = getLeadSourceLabel(r.leadSource);
      map.set(label, (map.get(label) || 0) + 1);
    }
    const max = Math.max(1, ...Array.from(map.values()));
    return Array.from(map.entries())
      .map(([name, count]) => ({
        name,
        count,
        pct: Math.round((count / Math.max(1, patientRows.length)) * 100),
        barPct: Math.round((count / max) * 100),
      }))
      .sort((a, b) => b.count - a.count);
  }, [patientRows]);

  const specialtyBreakdown = useMemo(() => {
    const map = new Map<string, { visits: number; revenue: number }>();
    const validIds = new Set(patientRows.map((p) => p.id));

    for (const a of filteredAppointments) {
      if (!validIds.has(a.patientId)) continue;
      const key = a.specialtyName || 'عام';
      const prev = map.get(key) || { visits: 0, revenue: 0 };
      prev.visits += 1;
      map.set(key, prev);
    }
    for (const i of filteredInvoices) {
      if (!validIds.has(i.patientId)) continue;
      const key = i.specialtyName || 'عام';
      const prev = map.get(key) || { visits: 0, revenue: 0 };
      prev.revenue += i.paidAmount;
      map.set(key, prev);
    }
    return Array.from(map.entries())
      .map(([name, vals]) => ({ name, ...vals }))
      .sort((a, b) => b.revenue - a.revenue || b.visits - a.visits);
  }, [patientRows, filteredAppointments, filteredInvoices]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    specialtyFilter !== 'ALL' ||
    sourceFilter !== 'ALL' ||
    genderFilter !== 'ALL' ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const resetFilters = () => {
    setSearchQuery('');
    setSpecialtyFilter('ALL');
    setSourceFilter('ALL');
    setGenderFilter('ALL');
    setDateFrom('');
    setDateTo('');
  };

  const handleExportCsv = () => {
    const bom = '\uFEFF';
    const headers = [
      'رقم الملف',
      'اسم المريض',
      'الهاتف',
      'مصدر الوصول',
      'عدد الزيارات',
      'إجمالي الفواتير',
      'المدفوع',
      'المتبقي',
      'نقاط الولاء',
    ];
    const rows = patientRows.map((r) => [
      r.fileNumber,
      `"${r.fullName.replace(/"/g, '""')}"`,
      r.phone,
      `"${getLeadSourceLabel(r.leadSource).replace(/"/g, '""')}"`,
      r.visitsCount,
      r.totalBilled.toFixed(2),
      r.totalPaid.toFixed(2),
      r.balance.toFixed(2),
      r.loyaltyPoints,
    ]);
    const csv = bom + [headers.join(','), ...rows.map((l) => l.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `patients-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 w-full space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <BarChart3 className="w-6 h-6 text-sky-600" />
            تقارير وإحصائيات المرضى
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            تحليل قاعدة المرضى، مصادر الوصول، معدلات العودة، والإيرادات حسب التخصص
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            تصدير CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            طباعة التقرير
          </button>
        </div>
      </div>

      {/* Pastel KPI Cards */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <PastelKpiCard
            compact
            label="إجمالي المرضى"
            value={kpis.totalPatients}
            tone="sky"
            subtitle={`${kpis.newPatients} مسجل في الفترة`}
            icon={Users}
          />
          <PastelKpiCard
            compact
            label="إجمالي الزيارات والمواعيد"
            value={kpis.totalVisits}
            tone="slate"
            subtitle={`نسبة المرضى العائدين: ${kpis.retentionRate}%`}
            icon={CalendarCheck}
          />
          <PastelKpiCard
            compact
            label="إيرادات المرضى المحصّلة"
            value={formatEGP(kpis.totalRevenue)}
            tone="mint"
            subtitle="إجمالي المدفوعات"
            icon={TrendingUp}
          />
          <PastelKpiCard
            compact
            label="المديونيات المتبقية"
            value={formatEGP(kpis.totalReceivables)}
            tone="rose"
            subtitle="أرصدة غير مسددة"
            icon={Wallet}
          />
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3 print:hidden">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-600">تصفية التقرير</span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              إعادة ضبط الفلاتر
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث باسم المريض أو الهاتف..."
              className="w-full pr-9 pl-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <select
            value={specialtyFilter}
            onChange={(e) => setSpecialtyFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
          >
            <option value="ALL">كل التخصصات</option>
            {specialties.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
          >
            <option value="ALL">كل مصادر الوصول</option>
            {leadSources.map((src) => (
              <option key={src.id} value={src.id}>
                {src.label}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none font-mono"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none font-mono"
          />
        </div>
      </div>

      {/* Analytical Breakdown Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
          <h2 className="text-sm font-bold text-slate-900">
            توزيع المرضى حسب مصدر الوصول
          </h2>
          {sourceBreakdown.length === 0 ? (
            <p className="text-xs text-slate-400">لا توجد بيانات متاحة</p>
          ) : (
            <div className="space-y-3">
              {sourceBreakdown.slice(0, 6).map((item) => (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">
                      {item.name}
                    </span>
                    <span className="font-mono text-slate-600">
                      {item.count} مريض ({item.pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-sky-500"
                      style={{ width: `${item.barPct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
          <h2 className="text-sm font-bold text-slate-900">
            الزيارات والإيرادات حسب التخصص
          </h2>
          {specialtyBreakdown.length === 0 ? (
            <p className="text-xs text-slate-400">لا توجد زيارات أو فواتير في الفترة</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {specialtyBreakdown.slice(0, 6).map((sp) => (
                <div
                  key={sp.name}
                  className="py-2.5 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-800">{sp.name}</div>
                    <div className="text-slate-500 mt-0.5">
                      {sp.visits} زيارة/موعد
                    </div>
                  </div>
                  <div className="font-mono tabular-nums font-bold text-emerald-700">
                    {formatEGP(sp.revenue)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Detailed Patients Report Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            كشف المرضى التفصيلي
          </h2>
          <span className="text-xs text-slate-500">مرتب حسب إجمالي الفواتير</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="py-3.5 px-4">المريض</th>
                <th className="py-3.5 px-4">مصدر الوصول</th>
                <th className="py-3.5 px-4">تاريخ التسجيل</th>
                <th className="py-3.5 px-4">الزيارات</th>
                <th className="py-3.5 px-4">إجمالي الفواتير</th>
                <th className="py-3.5 px-4">المدفوع</th>
                <th className="py-3.5 px-4">المتبقي</th>
                <th className="py-3.5 px-4">نقاط الولاء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {patientRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 px-4 text-center text-slate-400">
                    لا توجد نتائج مطابقة لمعايير التقرير
                  </td>
                </tr>
              ) : (
                patientRows.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <div className="inline-flex items-center gap-2 whitespace-nowrap">
                        <span className="font-semibold text-slate-900">
                          {row.fullName}
                        </span>
                        <span
                          className="text-xs text-slate-500 font-mono bg-slate-100 px-1.5 py-0.5 rounded"
                          dir="ltr"
                        >
                          {row.fileNumber}
                        </span>
                        {row.phone && (
                          <span className="text-xs text-slate-400 font-mono" dir="ltr">
                            · {row.phone}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      {getLeadSourceLabel(row.leadSource)}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-600">
                      {row.createdDate}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                      {row.visitsCount}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-slate-900">
                      {formatEGP(row.totalBilled)}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-emerald-700 font-semibold">
                      {formatEGP(row.totalPaid)}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums font-bold">
                      <span
                        className={
                          row.balance > 0 ? 'text-rose-700' : 'text-slate-400'
                        }
                      >
                        {formatEGP(row.balance)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-amber-700 font-semibold">
                      {row.loyaltyPoints}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
