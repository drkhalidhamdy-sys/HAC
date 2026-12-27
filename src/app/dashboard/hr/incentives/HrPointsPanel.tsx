'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Coins,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  HR_POINT_SOURCE_LABELS,
  type EmployeeMonthlyPointsRow,
  type HrPointsConfig,
  type HrPointSourceType,
  type HrPointTransactionItem,
} from '@/lib/hr-points';
import { formatEGP } from '@/lib/safes';
import type { SimpleEmployeeOption } from './IncentivesClient';

interface HrPointsPanelProps {
  initialConfig: HrPointsConfig;
  initialMonth: string;
  initialSummary: EmployeeMonthlyPointsRow[];
  initialTransactions: HrPointTransactionItem[];
  employees: SimpleEmployeeOption[];
  onIncentivePosted?: () => void;
}

export default function HrPointsPanel({
  initialConfig,
  initialMonth,
  initialSummary,
  initialTransactions,
  employees,
  onIncentivePosted,
}: HrPointsPanelProps) {
  const [config, setConfig] = useState<HrPointsConfig>(initialConfig);
  const [month, setMonth] = useState<string>(initialMonth);
  const [summary, setSummary] =
    useState<EmployeeMonthlyPointsRow[]>(initialSummary);
  const [transactions, setTransactions] =
    useState<HrPointTransactionItem[]>(initialTransactions);

  const [loadingMonth, setLoadingMonth] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [txSourceFilter, setTxSourceFilter] = useState<
    'ALL' | HrPointSourceType
  >('ALL');

  // Config Modal
  const [configOpen, setConfigOpen] = useState(false);
  const [cfgEnabled, setCfgEnabled] = useState(initialConfig.enabled);
  const [cfgPointValue, setCfgPointValue] = useState(
    String(initialConfig.pointValueEgp)
  );
  const [cfgInvoicePoints, setCfgInvoicePoints] = useState(
    String(initialConfig.invoicePoints)
  );
  const [cfgInvoiceOnlyPaid, setCfgInvoiceOnlyPaid] = useState(
    initialConfig.invoiceOnlyPaid
  );
  const [cfgExcludeRefunded, setCfgExcludeRefunded] = useState(
    initialConfig.excludeRefundedInvoices
  );
  const [cfgAppointmentPoints, setCfgAppointmentPoints] = useState(
    String(initialConfig.appointmentPoints)
  );
  const [cfgManagerConfirmPoints, setCfgManagerConfirmPoints] = useState(
    String(initialConfig.managerConfirmationPoints)
  );
  const [cfgDefaultDuty, setCfgDefaultDuty] = useState(
    String(initialConfig.defaultJobDutyPoints)
  );
  const [cfgDefaultDaily, setCfgDefaultDaily] = useState(
    String(initialConfig.defaultDailyTaskPoints)
  );
  const [savingConfig, setSavingConfig] = useState(false);

  // Manual Points Modal
  const [manualOpen, setManualOpen] = useState(false);
  const [manualEmpId, setManualEmpId] = useState(employees[0]?.id || '');
  const [manualTitle, setManualTitle] = useState('');
  const [manualPoints, setManualPoints] = useState('10');
  const [manualMode, setManualMode] = useState<'ADD' | 'DEDUCT'>('ADD');
  const [manualNotes, setManualNotes] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(
    null
  );

  const loadMonthData = useCallback(async (targetMonth: string) => {
    setLoadingMonth(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/hr/points?month=${encodeURIComponent(targetMonth)}`,
        { headers }
      );
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر تحميل بيانات النقاط للشهر المحدد',
        });
        return;
      }
      if (data.config) setConfig(data.config);
      if (Array.isArray(data.summary)) setSummary(data.summary);
      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء الاتصال بالخادم' });
    } finally {
      setLoadingMonth(false);
    }
  }, []);

  const handleMonthChange = (nextMonth: string) => {
    setMonth(nextMonth);
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(nextMonth)) {
      loadMonthData(nextMonth);
    }
  };

  const openConfigModal = () => {
    setCfgEnabled(config.enabled);
    setCfgPointValue(String(config.pointValueEgp));
    setCfgInvoicePoints(String(config.invoicePoints));
    setCfgInvoiceOnlyPaid(config.invoiceOnlyPaid);
    setCfgExcludeRefunded(config.excludeRefundedInvoices);
    setCfgAppointmentPoints(String(config.appointmentPoints));
    setCfgManagerConfirmPoints(String(config.managerConfirmationPoints));
    setCfgDefaultDuty(String(config.defaultJobDutyPoints));
    setCfgDefaultDaily(String(config.defaultDailyTaskPoints));
    setConfigOpen(true);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const pv = Number(cfgPointValue);
    const invPts = Number(cfgInvoicePoints);
    const apptPts = Number(cfgAppointmentPoints);
    const mgrConfirmPts = Number(cfgManagerConfirmPoints);
    if (!Number.isFinite(pv) || pv <= 0) {
      setFeedback({
        type: 'error',
        text: 'يجب أن تكون قيمة النقطة بالجنيه أكبر من صفر',
      });
      return;
    }
    setSavingConfig(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/points', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          month,
          enabled: cfgEnabled,
          pointValueEgp: pv,
          invoicePoints: Math.max(0, Number.isFinite(invPts) ? invPts : 0),
          invoiceOnlyPaid: cfgInvoiceOnlyPaid,
          excludeRefundedInvoices: cfgExcludeRefunded,
          appointmentPoints: Math.max(
            0,
            Number.isFinite(apptPts) ? apptPts : 0
          ),
          managerConfirmationPoints: Math.max(
            0,
            Number.isFinite(mgrConfirmPts) ? mgrConfirmPts : 0
          ),
          defaultJobDutyPoints: Math.max(0, Number(cfgDefaultDuty) || 0),
          defaultDailyTaskPoints: Math.max(0, Number(cfgDefaultDaily) || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر حفظ إعدادات نظام النقاط',
        });
        return;
      }
      if (data.config) setConfig(data.config);
      if (Array.isArray(data.summary)) setSummary(data.summary);
      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
      setConfigOpen(false);
      setFeedback({
        type: 'success',
        text: 'تم تحديث إعدادات نظام النقاط والحوافز بنجاح',
      });
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء الاتصال بالخادم' });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveManualPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    const absPts = Math.abs(Number(manualPoints));
    if (!manualEmpId || !manualTitle.trim() || !(absPts > 0)) {
      setFeedback({
        type: 'error',
        text: 'يرجى اختيار الموظف وإدخال السبب وعدد نقاط أكبر من صفر',
      });
      return;
    }

    setSavingManual(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const signedPoints = manualMode === 'DEDUCT' ? -absPts : absPts;
      const res = await fetch('/api/hr/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          action: 'manual_points',
          month,
          employeeId: manualEmpId,
          title: manualTitle.trim(),
          points: signedPoints,
          notes: manualNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر تسجيل حركة النقاط',
        });
        return;
      }
      if (Array.isArray(data.summary)) setSummary(data.summary);
      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
      setManualOpen(false);
      setManualTitle('');
      setManualNotes('');
      setFeedback({
        type: 'success',
        text: 'تم تسجيل حركة النقاط اليدوية بنجاح',
      });
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء الحفظ' });
    } finally {
      setSavingManual(false);
    }
  };

  const handlePostIncentive = async (employeeId?: string) => {
    const key = employeeId ? `post:${employeeId}` : 'post:ALL';
    setBusyKey(key);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          action: employeeId ? 'post_incentive' : 'post_all_incentives',
          month,
          ...(employeeId ? { employeeId } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر ترحيل النقاط كحافز مالي',
        });
        return;
      }
      if (Array.isArray(data.summary)) setSummary(data.summary);
      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
      setFeedback({
        type: 'success',
        text: employeeId
          ? 'تم ترحيل رصيد نقاط الموظف كحافز معتمد في سجل الحوافز'
          : `تم ترحيل حوافز النقاط لعدد ${data.postedCount || 0} موظف بنجاح`,
      });
      onIncentivePosted?.();
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء الترحيل' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteTransaction = async (id: string) => {
    setBusyKey(`del:${id}`);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/hr/points?id=${encodeURIComponent(id)}&month=${encodeURIComponent(
          month
        )}`,
        { method: 'DELETE', headers }
      );
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر حذف حركة النقاط',
        });
        return;
      }
      if (Array.isArray(data.summary)) setSummary(data.summary);
      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
      setConfirmDeleteTxId(null);
      setFeedback({ type: 'success', text: 'تم حذف حركة النقاط بنجاح' });
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء الحذف' });
    } finally {
      setBusyKey(null);
    }
  };

  const deptOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of summary) {
      if (r.employeeDepartment && r.employeeDepartment !== 'غير محدد') {
        set.add(r.employeeDepartment);
      }
    }
    return Array.from(set);
  }, [summary]);

  const filteredSummary = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summary.filter((row) => {
      if (deptFilter !== 'ALL' && row.employeeDepartment !== deptFilter)
        return false;
      if (q) {
        const hay = [
          row.employeeName,
          row.employeeDepartment,
          row.employeeJobTitle,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [summary, searchQuery, deptFilter]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (txSourceFilter !== 'ALL' && tx.sourceType !== txSourceFilter)
        return false;
      if (deptFilter !== 'ALL' && tx.employeeDepartment !== deptFilter)
        return false;
      if (q) {
        const hay = [
          tx.employeeName,
          tx.title,
          tx.notes,
          HR_POINT_SOURCE_LABELS[tx.sourceType] || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, txSourceFilter, deptFilter, searchQuery]);

  const totals = useMemo(() => {
    let totalPoints = 0;
    let totalEgp = 0;
    let eligibleCount = 0;
    for (const r of filteredSummary) {
      totalPoints += r.totalPoints;
      totalEgp += r.estimatedAmountEgp;
      if (r.totalPoints > 0) eligibleCount += 1;
    }
    return {
      totalPoints: Math.round(totalPoints * 100) / 100,
      totalEgp: Math.round(totalEgp * 100) / 100,
      eligibleCount,
    };
  }, [filteredSummary]);

  return (
    <div className="space-y-6">
      {/* Feedback */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-bold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Rules Summary Strip + Actions */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-sm font-black text-slate-900 flex items-center gap-2">
            <Coins className="w-5 h-5 text-[#0284c7]" />
            <span>قواعد احتساب النقاط وتحويلها إلى حوافز مالية</span>
          </div>
          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>
              الحالة:{' '}
              <strong
                className={
                  config.enabled ? 'text-emerald-700' : 'text-rose-600'
                }
              >
                {config.enabled ? 'مفعّل تلقائياً' : 'متوقف مؤقتاً'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              1 نقطة = <strong className="text-slate-900">{config.pointValueEgp} ج.م</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              تسجيل الفاتورة:{' '}
              <strong className="text-[#0284c7]">
                {config.invoicePoints} نقطة
              </strong>{' '}
              ({config.invoiceOnlyPaid ? 'عند السداد الكامل' : 'عند التسجيل'}
              {config.excludeRefundedInvoices ? ' · بدون المرتجعات' : ''})
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              حجز موعد جديد:{' '}
              <strong className="text-[#0284c7]">
                {config.appointmentPoints} نقطة
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              تأكيد مهمة (المدير المباشر):{' '}
              <strong className="text-[#0284c7]">
                {config.managerConfirmationPoints} نقطة
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>نقاط المهام تُحدد لكل مهمة في المهام الوظيفية واليومية</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openConfigModal}
            className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Settings2 className="w-4 h-4 text-[#0284c7]" />
            إعدادات قيمة النقطة
          </button>

          <button
            type="button"
            onClick={() => {
              setManualEmpId(employees[0]?.id || '');
              setManualTitle('');
              setManualPoints('10');
              setManualMode('ADD');
              setManualNotes('');
              setManualOpen(true);
            }}
            className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            إضافة / خصم نقاط يدوي
          </button>

          <button
            type="button"
            disabled={busyKey === 'post:ALL' || totals.eligibleCount === 0}
            onClick={() => handlePostIncentive()}
            className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
          >
            <Award className="w-4 h-4" />
            {busyKey === 'post:ALL'
              ? 'جاري الترحيل...'
              : `ترحيل حوافز الشهر (${totals.eligibleCount})`}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="bg-white rounded-2xl border border-slate-200 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-slate-100">
        <div className="p-5">
          <div className="text-xs text-slate-500 font-medium">
            إجمالي النقاط المكتسبة ({month})
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono tabular-nums mt-1">
            {totals.totalPoints} نقطة
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500 font-medium">
            إجمالي الحافز المالي المقابل
          </div>
          <div className="text-2xl font-black text-emerald-600 font-mono tabular-nums mt-1">
            {formatEGP(totals.totalEgp)}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500 font-medium">
            موظفون لديهم رصيد نقاط
          </div>
          <div className="text-2xl font-black text-[#0284c7] font-mono tabular-nums mt-1">
            {totals.eligibleCount}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500 font-medium">
            حركات النقاط المسجلة بالشهر
          </div>
          <div className="text-2xl font-black text-slate-800 font-mono tabular-nums mt-1">
            {transactions.length}
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label className="text-xs font-bold text-slate-600 whitespace-nowrap">
            الشهر:
          </label>
          <input
            type="month"
            value={month}
            onChange={(e) => handleMonthChange(e.target.value)}
            className="border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono tabular-nums bg-white text-slate-800 outline-none focus:border-[#0284c7]"
          />
          <button
            type="button"
            disabled={loadingMonth}
            onClick={() => loadMonthData(month)}
            className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            title="تحديث البيانات"
          >
            <RefreshCw
              className={`w-4 h-4 ${loadingMonth ? 'animate-spin' : ''}`}
            />
          </button>
        </div>

        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث باسم الموظف أو عنوان الحركة..."
            className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-[#0284c7]"
          />
        </div>

        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white text-slate-700 outline-none focus:border-[#0284c7]"
        >
          <option value="ALL">جميع الأقسام</option>
          {deptOptions.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>

      {/* Employee Monthly Points Summary Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-slate-900">
              كشف نقاط الموظفين الشهري ({month})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              تجميع تلقائي لنقاط المهام الوظيفية واليومية، الفواتير، حجز المواعيد، تأكيد المهام للمدير المباشر، والتعديلات اليدوية
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {filteredSummary.length} موظف
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-100">
              <tr>
                <th className="py-3 px-4 font-bold">الموظف</th>
                <th className="py-3 px-3 font-bold text-center">مهام وظيفية</th>
                <th className="py-3 px-3 font-bold text-center">مهام يومية</th>
                <th className="py-3 px-3 font-bold text-center">فواتير</th>
                <th className="py-3 px-3 font-bold text-center">حجز مواعيد</th>
                <th className="py-3 px-3 font-bold text-center">تأكيد مهام</th>
                <th className="py-3 px-3 font-bold text-center">يدوي</th>
                <th className="py-3 px-3 font-bold text-center">الإجمالي</th>
                <th className="py-3 px-4 font-bold">الحافز المستحق</th>
                <th className="py-3 px-4 font-bold">الحالة والترحيل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSummary.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="py-10 text-center text-slate-400 font-medium"
                  >
                    لا توجد بيانات مطابقة للفلتر المختار.
                  </td>
                </tr>
              ) : (
                filteredSummary.map((row) => {
                  const isPosting = busyKey === `post:${row.employeeId}`;
                  const needsSync =
                    row.postedIncentiveId &&
                    Math.abs(
                      row.postedIncentiveAmount - row.estimatedAmountEgp
                    ) > 0.01;

                  return (
                    <tr
                      key={row.employeeId}
                      className="hover:bg-slate-50/70 transition"
                    >
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">
                          {row.employeeName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.employeeDepartment}
                          {row.employeeJobTitle
                            ? ` · ${row.employeeJobTitle}`
                            : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center font-mono tabular-nums text-slate-700">
                        {row.jobDutyPoints}
                      </td>
                      <td className="py-3 px-3 text-center font-mono tabular-nums text-slate-700">
                        {row.dailyTaskPoints}
                      </td>
                      <td className="py-3 px-3 text-center font-mono tabular-nums text-slate-700">
                        {row.invoicePoints}
                      </td>
                      <td className="py-3 px-3 text-center font-mono tabular-nums text-slate-700">
                        {row.appointmentPoints}
                      </td>
                      <td className="py-3 px-3 text-center font-mono tabular-nums text-slate-700">
                        {row.managerConfirmationPoints}
                      </td>
                      <td className="py-3 px-3 text-center font-mono tabular-nums text-slate-700">
                        {row.manualPoints}
                      </td>
                      <td className="py-3 px-3 text-center font-mono tabular-nums font-black text-[#0284c7]">
                        {row.totalPoints}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums font-black text-emerald-700">
                        {formatEGP(row.estimatedAmountEgp)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-2">
                          {row.postedIncentiveId ? (
                            <span className="text-[11px] font-bold text-emerald-700">
                              مرحّل ({formatEGP(row.postedIncentiveAmount)})
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              غير مرحّل
                            </span>
                          )}

                          {row.totalPoints > 0 && (
                            <button
                              type="button"
                              disabled={isPosting}
                              onClick={() =>
                                handlePostIncentive(row.employeeId)
                              }
                              className="bg-slate-900 hover:bg-slate-800 text-white px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap"
                            >
                              <ArrowUpRight className="w-3 h-3" />
                              {isPosting
                                ? '...'
                                : needsSync
                                ? 'تحديث الحافز'
                                : row.postedIncentiveId
                                ? 'إعادة مطابقة'
                                : 'ترحيل كحافز'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Points Ledger Transactions */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-black text-slate-900">
              سجل حركات النقاط التفصيلي ({month})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              كل مهمة مكتملة أو فاتورة مسجلة أو حجز موعد أو تأكيد مهمة للمدير المباشر يُسجل هنا تلقائياً
            </p>
          </div>

          <select
            value={txSourceFilter}
            onChange={(e) =>
              setTxSourceFilter(e.target.value as 'ALL' | HrPointSourceType)
            }
            className="border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold bg-white text-slate-700 outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">جميع المصادر</option>
            <option value="JOB_DUTY">مهام وظيفية ثابتة</option>
            <option value="DAILY_TASK">مهام يومية خاصة</option>
            <option value="INVOICE">تسجيل فواتير</option>
            <option value="INVOICE_REFUND">مرتجعات فواتير</option>
            <option value="APPOINTMENT">تسجيل حجز موعد جديد</option>
            <option value="MANAGER_CONFIRMATION">تأكيد تنفيذ مهمة (المدير المباشر)</option>
            <option value="MANUAL">تعديلات يدوية</option>
          </select>
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            لا توجد حركات نقاط مسجلة في هذا الشهر بعد. عند إتمام مهمة أو تسجيل فاتورة أو حجز موعد أو تأكيد تنفيذ مهمة، ستظهر الحركة هنا فوراً.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredTransactions.map((tx) => (
              <div
                key={tx.id}
                className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 transition"
              >
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-800">
                      {tx.employeeName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#0284c7] font-semibold">
                      {HR_POINT_SOURCE_LABELS[tx.sourceType] || tx.sourceType}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {tx.createdAt
                        ? new Date(tx.createdAt).toLocaleDateString('ar-EG')
                        : tx.month}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-slate-900">
                    {tx.title}
                  </div>
                  {tx.notes && (
                    <div className="text-[11px] text-slate-500">{tx.notes}</div>
                  )}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`font-mono tabular-nums text-sm font-black ${
                      tx.points >= 0 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {tx.points >= 0 ? `+${tx.points}` : tx.points} نقطة
                  </span>

                  {confirmDeleteTxId === tx.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyKey === `del:${tx.id}`}
                        onClick={() => handleDeleteTransaction(tx.id)}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                      >
                        تأكيد
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTxId(null)}
                        className="px-2 py-1 rounded-lg border border-slate-200 text-slate-600 text-[11px] font-bold"
                      >
                        إلغاء
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteTxId(tx.id)}
                      title="حذف الحركة"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Points Settings Modal */}
      {configOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">
                إعدادات نظام النقاط والحوافز
              </h3>
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveConfig} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    تفعيل الاحتساب التلقائي للنقاط
                  </div>
                  <div className="text-[11px] text-slate-500">
                    إضافة نقاط المهام والفواتير وحجز المواعيد وتأكيد المهام تلقائياً في سجل كل موظف
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={cfgEnabled}
                  onChange={(e) => setCfgEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#0284c7]"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    قيمة النقطة الواحدة (ج.م) *
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.25"
                    required
                    value={cfgPointValue}
                    onChange={(e) => setCfgPointValue(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono tabular-nums font-bold text-slate-900 outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    نقاط تسجيل الفاتورة الواحدة *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    required
                    value={cfgInvoicePoints}
                    onChange={(e) => setCfgInvoicePoints(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono tabular-nums font-bold text-slate-900 outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    نقاط تسجيل حجز موعد جديد
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={cfgAppointmentPoints}
                    onChange={(e) => setCfgAppointmentPoints(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono tabular-nums font-bold text-slate-900 outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    نقاط تأكيد تنفيذ مهمة (للمدير المباشر)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={cfgManagerConfirmPoints}
                    onChange={(e) =>
                      setCfgManagerConfirmPoints(e.target.value)
                    }
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono tabular-nums font-bold text-slate-900 outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    احتساب نقاط الفاتورة عند السداد الكامل فقط
                  </div>
                  <div className="text-[11px] text-slate-500">
                    عند التفعيل لا تُضاف نقاط الفاتورة إلا بعد تحصيل كامل قيمتها
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={cfgInvoiceOnlyPaid}
                  onChange={(e) => setCfgInvoiceOnlyPaid(e.target.checked)}
                  className="w-4 h-4 accent-[#0284c7]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    عدم احتساب فواتير المرتجع
                  </div>
                  <div className="text-[11px] text-slate-500">
                    عند التفعيل لا تُحتسب نقاط الفواتير المستردة وتُخصم تلقائياً عند عمل مرتجع
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={cfgExcludeRefunded}
                  onChange={(e) => setCfgExcludeRefunded(e.target.checked)}
                  className="w-4 h-4 accent-[#0284c7]"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    نقاط المهمات الاضافية
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={cfgDefaultDuty}
                    onChange={(e) => setCfgDefaultDuty(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono tabular-nums bg-white text-slate-800 outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    نقاط المهام اليومية
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={cfgDefaultDaily}
                    onChange={(e) => setCfgDefaultDaily(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono tabular-nums bg-white text-slate-800 outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setConfigOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="px-5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold disabled:opacity-50"
                >
                  {savingConfig ? 'جاري الحفظ...' : 'حفظ الإعدادات'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Points Modal */}
      {manualOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">
                إضافة أو خصم نقاط يدوي ({month})
              </h3>
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveManualPoints} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setManualMode('ADD')}
                  className={`py-2 rounded-lg text-xs font-bold transition ${
                    manualMode === 'ADD'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  إضافة نقاط (+)
                </button>
                <button
                  type="button"
                  onClick={() => setManualMode('DEDUCT')}
                  className={`py-2 rounded-lg text-xs font-bold transition ${
                    manualMode === 'DEDUCT'
                      ? 'bg-white text-rose-600 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  خصم نقاط (-)
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  الموظف *
                </label>
                <select
                  value={manualEmpId}
                  onChange={(e) => setManualEmpId(e.target.value)}
                  required
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white text-slate-800 outline-none focus:border-[#0284c7]"
                >
                  <option value="">— اختر الموظف —</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.fullName}
                      {e.department ? ` (${e.department})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  عدد النقاط *
                </label>
                <input
                  type="number"
                  min="0.5"
                  step="0.5"
                  required
                  value={manualPoints}
                  onChange={(e) => setManualPoints(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono tabular-nums font-bold text-slate-900 outline-none focus:border-[#0284c7]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  السبب / البيان *
                </label>
                <input
                  type="text"
                  required
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="مثال: تميز في خدمة المرضى أو تسوية نقاط..."
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-900 outline-none focus:border-[#0284c7]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ملاحظات (اختياري)
                </label>
                <input
                  type="text"
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 outline-none focus:border-[#0284c7]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setManualOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingManual}
                  className="px-5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold disabled:opacity-50"
                >
                  {savingManual ? 'جاري الحفظ...' : 'حفظ الحركة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
