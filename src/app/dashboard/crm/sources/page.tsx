'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Share2,
  Users,
  UserPlus,
  TrendingUp,
  Wallet,
  RefreshCw,
  Megaphone,
  Award,
  AlertCircle,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import { PastelKpiCard } from '@/components/PastelReportKit';
import { CAMPAIGN_CHANNEL_LABELS } from '@/lib/crm';

interface ChannelStat {
  sourceId: string;
  label: string;
  patientsCount: number;
  leadsCount: number;
  convertedLeadsCount: number;
  totalContacts: number;
  sharePercent: number;
  conversionRate: number;
  revenue: number;
}

interface TopCampaign {
  id: string;
  name: string;
  channel: string;
  status: string;
  budget: number;
  spent: number;
  leadsCount: number;
  convertedCount: number;
  costPerLead: number;
}

interface SourcesPayload {
  summary: {
    totalPatients: number;
    patientsWithSource: number;
    totalLeads: number;
    convertedLeadsTotal: number;
    overallConversionRate: number;
    totalPatientRevenue: number;
    topSourceLabel: string;
  };
  channels: ChannelStat[];
  topCampaigns: TopCampaign[];
}

export default function CrmSourcesPage() {
  const [data, setData] = useState<SourcesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadSources = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }
      const res = await fetch('/api/crm/sources', { headers });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload?.error || 'تعذر تحميل تحليل مصادر المرضى');
      setData(payload);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء تحميل البيانات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAnyAuthStateChanged((user) => {
      if (user) loadSources();
      else setLoading(false);
    });
    return () => unsub();
  }, [loadSources]);

  const summary = data?.summary;

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <Share2 className="w-6 h-6 text-[#0284c7] shrink-0" />
            <span>مصادر المرضى وتحليل القنوات</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            قياس أداء قنوات الاستقطاب (سوشيال ميديا، جوجل، إحالات المرضى) وربطها بالتحويلات والإيرادات الفعلية
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/reports/marketing"
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold"
          >
            تقرير التسويق التفصيلي
          </Link>
          <Link
            href="/dashboard/crm/leads"
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold"
          >
            إدارة العملاء المحتملين
          </Link>
          <button
            type="button"
            onClick={loadSources}
            className="px-3.5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            تحديث التحليل
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <PastelKpiCard
          tone="sky"
          icon={Users}
          label="إجمالي المرضى المسجلين"
          value={summary?.totalPatients ?? 0}
          subtitle={`${summary?.patientsWithSource ?? 0} مريض بمصدر محدد`}
        />
        <PastelKpiCard
          tone="slate"
          icon={UserPlus}
          label="إجمالي العملاء المحتملين"
          value={summary?.totalLeads ?? 0}
          subtitle={`معدل التحويل: ${summary?.overallConversionRate ?? 0}%`}
        />
        <PastelKpiCard
          tone="amber"
          icon={Award}
          label="أقوى قناة استقطاب"
          value={summary?.topSourceLabel || '—'}
        />
        <PastelKpiCard
          tone="mint"
          icon={Wallet}
          label="إيرادات المرضى المحصّلة"
          value={(summary?.totalPatientRevenue ?? 0).toLocaleString('en-US', {
            maximumFractionDigits: 2,
          })}
        />
      </div>

      {/* Channels Breakdown */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#0284c7]" />
            توزيع المرضى والعملاء المحتملين حسب المصدر
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3.5 font-bold">القناة / المصدر</th>
                <th className="p-3.5 font-bold">عدد المرضى</th>
                <th className="p-3.5 font-bold">العملاء المحتملون</th>
                <th className="p-3.5 font-bold">معدل التحويل</th>
                <th className="p-3.5 font-bold">الحصة من الإجمالي</th>
                <th className="p-3.5 font-bold">الإيرادات المحصّلة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-10 text-center text-slate-400">
                    جاري تحليل مصادر المرضى...
                  </td>
                </tr>
              ) : !data || data.channels.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-10 text-center text-slate-400">
                    لا توجد بيانات كافية بعد.
                  </td>
                </tr>
              ) : (
                data.channels.map((ch) => (
                  <tr key={ch.sourceId} className="hover:bg-slate-50/70">
                    <td className="p-3.5 font-bold text-slate-900">{ch.label}</td>
                    <td className="p-3.5 font-mono tabular-nums font-bold text-slate-800">
                      {ch.patientsCount}
                    </td>
                    <td className="p-3.5 font-mono tabular-nums text-slate-700">
                      {ch.leadsCount}
                    </td>
                    <td className="p-3.5 font-mono tabular-nums text-emerald-700 font-bold">
                      {ch.conversionRate}%
                    </td>
                    <td className="p-3.5 min-w-[160px]">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#0284c7]"
                            style={{ width: `${Math.min(100, ch.sharePercent)}%` }}
                          />
                        </div>
                        <span className="font-mono text-[11px] font-bold text-slate-600 w-9 text-left">
                          {ch.sharePercent}%
                        </span>
                      </div>
                    </td>
                    <td className="p-3.5 font-mono tabular-nums font-bold text-[#0284c7]">
                      {ch.revenue.toLocaleString('en-US', {
                        maximumFractionDigits: 2,
                      })}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Top Campaigns Summary */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-[#0284c7]" />
            أداء أبرز الحملات الإعلانية المرتبطة
          </h2>
          <Link
            href="/dashboard/crm/campaigns"
            className="text-xs font-bold text-[#0284c7] hover:underline"
          >
            عرض كل الحملات ←
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3.5 font-bold">اسم الحملة</th>
                <th className="p-3.5 font-bold">القناة</th>
                <th className="p-3.5 font-bold">المنصرف / الميزانية</th>
                <th className="p-3.5 font-bold">العملاء المحتملون</th>
                <th className="p-3.5 font-bold">التحويلات</th>
                <th className="p-3.5 font-bold">تكلفة العميل (CPL)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!data || data.topCampaigns.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    لم يتم ربط حملات إعلانية بعد. أضف حملة من شاشة «الحملات الإعلانية» لقياس العائد هنا.
                  </td>
                </tr>
              ) : (
                data.topCampaigns.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="p-3.5 font-bold text-slate-900">{c.name}</td>
                    <td className="p-3.5 text-slate-700">
                      {CAMPAIGN_CHANNEL_LABELS[c.channel] || c.channel}
                    </td>
                    <td className="p-3.5 font-mono tabular-nums text-slate-700">
                      {c.spent.toLocaleString('en-US')} / {c.budget.toLocaleString('en-US')}
                    </td>
                    <td className="p-3.5 font-mono font-bold text-slate-800">
                      {c.leadsCount}
                    </td>
                    <td className="p-3.5 font-mono font-bold text-emerald-700">
                      {c.convertedCount}
                    </td>
                    <td className="p-3.5 font-mono font-bold text-[#0284c7]">
                      {c.costPerLead.toLocaleString('en-US')}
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
