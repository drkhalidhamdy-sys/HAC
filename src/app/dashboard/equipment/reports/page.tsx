'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Printer } from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';

interface ReportData {
  kpis: {
    totalDevices: number;
    operationalCount: number;
    maintenanceCount: number;
    outOfServiceCount: number;
    operationalRatePct: number;
    totalAssetValue: number;
    totalContractsCost: number;
    totalRepairCost: number;
    totalPreventiveCost: number;
    totalMaintenanceSpend: number;
    activeVendors: number;
    openTickets: number;
    resolvedTickets: number;
    totalDowntimeHours: number;
    scheduleCompliancePct: number;
    outboundRentalRevenue: number;
    inboundRentalCost: number;
    expiringWarranties: number;
    expiringContracts: number;
  };
  deviceCosts: {
    name: string;
    repairCost: number;
    preventiveCost: number;
    contractCost: number;
    tickets: number;
    totalCost: number;
  }[];
  categories: {
    category: string;
    count: number;
    value: number;
  }[];
}

function fmtMoney(v: number) {
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function EquipmentReportsPage() {
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/equipment/reports', { headers });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل تقارير الأجهزة');
      setData(json);
    } catch (e: any) {
      setError(e.message || 'تعذر التحميل');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totalCostSum = (data?.deviceCosts || []).reduce((s, d) => s + d.totalCost, 0);
  const totalCatValue = (data?.categories || []).reduce((s, c) => s + c.value, 0);

  return (
    <div className="p-5 sm:p-8 max-w-6xl mx-auto w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">تقارير الأجهزة والصيانة</h1>
          <p className="text-xs text-slate-500 mt-1">
            تحليل تكاليف الصيانة والعقود وكفاءة التشغيل وساعات التوقف
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="p-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            طباعة التقرير
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs">
          {error}
        </div>
      )}

      {loading || !data ? (
        <div className="bg-white rounded-2xl border border-slate-200/70 p-12 text-center text-xs text-slate-400">
          جاري إعداد تحليلات الأجهزة والصيانة...
        </div>
      ) : (
        <>
          {/* مؤشرات الكفاءة والتكلفة */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
              <div className="text-xs text-slate-500">كفاءة التشغيل</div>
              <div className="text-lg font-bold text-emerald-600 mt-1 font-mono tabular-nums">
                {data.kpis.operationalRatePct}%
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {data.kpis.operationalCount} من {data.kpis.totalDevices} جهاز يعمل
              </div>
            </div>

            <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
              <div className="text-xs text-slate-500">إجمالي إنفاق الصيانة</div>
              <div
                className="text-lg font-bold text-slate-900 mt-1 font-mono tabular-nums"
                dir="ltr"
              >
                EGP {fmtMoney(data.kpis.totalMaintenanceSpend)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                عقود + إصلاح + صيانة دورية
              </div>
            </div>

            <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
              <div className="text-xs text-slate-500">الالتزام بالصيانة الدورية</div>
              <div className="text-lg font-bold text-sky-600 mt-1 font-mono tabular-nums">
                {data.kpis.scheduleCompliancePct}%
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                بلاغات مفتوحة: {data.kpis.openTickets} · توقف {data.kpis.totalDowntimeHours} س
              </div>
            </div>

            <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
              <div className="text-xs text-slate-500">إجمالي قيمة الأصول الطبية</div>
              <div
                className="text-lg font-bold text-slate-900 mt-1 font-mono tabular-nums"
                dir="ltr"
              >
                EGP {fmtMoney(data.kpis.totalAssetValue)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                تنبيهات قرب الانتهاء: {data.kpis.expiringContracts + data.kpis.expiringWarranties}
              </div>
            </div>
          </div>

          {/* تكاليف الصيانة والعقود حسب الجهاز */}
          <div className="bg-white rounded-2xl border border-slate-200/70 px-5 sm:px-7 py-6">
            <h2 className="text-sm font-bold text-slate-900 mb-5">
              تكاليف الصيانة والعقود حسب الجهاز
            </h2>
            {data.deviceCosts.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                لا توجد بيانات تكاليف مسجلة بعد
              </div>
            ) : (
              <div className="space-y-5">
                {data.deviceCosts.map((item) => {
                  const pct =
                    totalCostSum > 0
                      ? Math.round((item.totalCost / totalCostSum) * 100)
                      : 0;
                  const barWidth =
                    item.totalCost > 0 ? Math.min(100, Math.max(pct, 1.5)) : 0;

                  return (
                    <div key={item.name}>
                      <div className="flex items-baseline justify-between gap-4 mb-2">
                        <div className="min-w-0">
                          <div className="text-[15px] font-bold text-slate-900 truncate">
                            {item.name}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            إصلاح: {fmtMoney(item.repairCost)} · صيانة دورية:{' '}
                            {fmtMoney(item.preventiveCost)} · عقود:{' '}
                            {fmtMoney(item.contractCost)} · {item.tickets} بلاغ
                          </div>
                        </div>
                        <div
                          className="flex items-baseline gap-2.5 shrink-0 font-mono tabular-nums"
                          dir="ltr"
                        >
                          <span className="text-[13px] font-semibold text-slate-600">
                            EGP({pct}%)
                          </span>
                          <span className="text-[15px] font-bold text-slate-900">
                            {fmtMoney(item.totalCost)}
                          </span>
                        </div>
                      </div>
                      <div className="w-full h-[7px] rounded-full bg-[#eef2f6] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#10b981] transition-all duration-300"
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* توزيع قيمة الأجهزة حسب التصنيف */}
          <div className="bg-white rounded-2xl border border-slate-200/70 px-5 sm:px-7 py-6">
            <h2 className="text-sm font-bold text-slate-900 mb-5">
              توزيع الأجهزة الطبية حسب التصنيف
            </h2>
            {data.categories.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                لا توجد أجهزة مصنّفة مسجلة بعد
              </div>
            ) : (
              <div className="space-y-5">
                {data.categories.map((cat) => {
                  const pct =
                    totalCatValue > 0 ? Math.round((cat.value / totalCatValue) * 100) : 0;
                  const barWidth =
                    cat.value > 0 ? Math.min(100, Math.max(pct, 1.5)) : 0;

                  return (
                    <div key={cat.category}>
                      <div className="flex items-baseline justify-between gap-4 mb-2">
                        <div className="min-w-0">
                          <div className="text-[15px] font-bold text-slate-900 truncate">
                            {cat.category}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {cat.count} جهاز مسجل
                          </div>
                        </div>
                        <div
                          className="flex items-baseline gap-2.5 shrink-0 font-mono tabular-nums"
                          dir="ltr"
                        >
                          <span className="text-[13px] font-semibold text-slate-600">
                            EGP({pct}%)
                          </span>
                          <span className="text-[15px] font-bold text-slate-900">
                            {fmtMoney(cat.value)}
                          </span>
                        </div>
                      </div>
                      <div className="w-full h-[7px] rounded-full bg-[#eef2f6] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#10b981] transition-all duration-300"
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
