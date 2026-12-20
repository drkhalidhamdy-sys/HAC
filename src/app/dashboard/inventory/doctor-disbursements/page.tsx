'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Eye,
  PackageMinus,
  Percent,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanBarcode,
  Search,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  DoctorDisbursementRecord,
  DoctorOptionRecord,
  InventoryItemRecord,
  formatCurrency,
  formatUtcDate,
} from '@/lib/inventory-types';
import BarcodeScannerModal, {
  playScanBeep,
  useUsbBarcodeListener,
} from '@/components/inventory/BarcodeScannerModal';

interface DraftDisbursementLine {
  itemId: string;
  qty: string;
  unitCost: string;
}

const SPLIT_PRESETS = [
  { label: '100% على العيادات', doctorPct: 0, storePct: 100 },
  { label: '50% طبيب / 50% عيادات', doctorPct: 50, storePct: 50 },
  { label: '70% طبيب / 30% عيادات', doctorPct: 70, storePct: 30 },
  { label: '100% على الطبيب', doctorPct: 100, storePct: 0 },
];

export default function InventoryDoctorDisbursementsPage() {
  const [disbursements, setDisbursements] = useState<DoctorDisbursementRecord[]>([]);
  const [items, setItems] = useState<InventoryItemRecord[]>([]);
  const [doctors, setDoctors] = useState<DoctorOptionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [doctorFilter, setDoctorFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [doctorId, setDoctorId] = useState('');
  const [disbursedDate, setDisbursedDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [doctorSharePercent, setDoctorSharePercent] = useState<number>(50);
  const [storeMarkupPercent, setStoreMarkupPercent] = useState<string>('0');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftDisbursementLine[]>([
    { itemId: '', qty: '1', unitCost: '0' },
  ]);

  // Inspect & Cancel modal states
  const [inspectVoucher, setInspectVoucher] =
    useState<DoctorDisbursementRecord | null>(null);
  const [cancelTarget, setCancelTarget] =
    useState<DoctorDisbursementRecord | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/doctor-disbursements', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر جلب فواتير صرف المستلزمات');
      setDisbursements(Array.isArray(data.disbursements) ? data.disbursements : []);
      setItems(Array.isArray(data.items) ? data.items : []);
      setDoctors(Array.isArray(data.doctors) ? data.doctors : []);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر جلب البيانات',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const storeSharePercent = useMemo(
    () => Number((100 - doctorSharePercent).toFixed(2)),
    [doctorSharePercent]
  );

  const draftBaseCost = useMemo(
    () =>
      Number(
        lines
          .reduce((sum, l) => {
            const matched = items.find((i) => i.id === l.itemId);
            const baseUnit = Number(matched?.unitCost ?? l.unitCost ?? 0);
            return sum + (Number(l.qty) || 0) * baseUnit;
          }, 0)
          .toFixed(2)
      ),
    [lines, items]
  );

  const draftTotalCost = useMemo(
    () =>
      Number(
        lines
          .reduce(
            (sum, l) => sum + (Number(l.qty) || 0) * (Number(l.unitCost) || 0),
            0
          )
          .toFixed(2)
      ),
    [lines]
  );

  const draftStoreProfit = useMemo(
    () => Number((draftTotalCost - draftBaseCost).toFixed(2)),
    [draftTotalCost, draftBaseCost]
  );

  const draftDoctorAmount = useMemo(
    () => Number(((draftTotalCost * doctorSharePercent) / 100).toFixed(2)),
    [draftTotalCost, doctorSharePercent]
  );

  const draftStoreAmount = useMemo(
    () => Number((draftTotalCost - draftDoctorAmount).toFixed(2)),
    [draftTotalCost, draftDoctorAmount]
  );

  const kpis = useMemo(() => {
    const posted = disbursements.filter((d) => d.status === 'POSTED');
    return {
      count: posted.length,
      totalCost: posted.reduce((s, d) => s + Number(d.totalCost || 0), 0),
      doctorTotal: posted.reduce((s, d) => s + Number(d.doctorShareAmount || 0), 0),
      storeTotal: posted.reduce((s, d) => s + Number(d.storeShareAmount || 0), 0),
    };
  }, [disbursements]);

  const filteredDisbursements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return disbursements.filter((d) => {
      if (doctorFilter !== 'ALL' && d.doctorId !== doctorFilter) return false;
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (q) {
        const itemsText = Array.isArray(d.itemsJson)
          ? d.itemsJson.map((l) => l.itemName).join(' ')
          : '';
        const hay =
          `${d.voucherNumber} ${d.doctorName} ${d.specialtyName || ''} ${itemsText} ${d.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [disbursements, doctorFilter, statusFilter, search]);

  const applyMarkupToPrice = (baseCost: number, markupRaw: string) => {
    const pct = Number(markupRaw);
    const safePct = Number.isFinite(pct) && pct >= 0 ? pct : 0;
    return Number((baseCost * (1 + safePct / 100)).toFixed(2));
  };

  const handleMarkupChange = (raw: string) => {
    setStoreMarkupPercent(raw);
    const pct = Number(raw);
    if (!Number.isFinite(pct) || pct < 0) return;
    setLines((prev) =>
      prev.map((l) => {
        const matched = items.find((i) => i.id === l.itemId);
        if (!matched) return l;
        return {
          ...l,
          unitCost: String(applyMarkupToPrice(Number(matched.unitCost || 0), raw)),
        };
      })
    );
  };

  const openCreateModal = () => {
    setDoctorId(doctors[0]?.id || '');
    setDisbursedDate(new Date().toISOString().slice(0, 10));
    setDoctorSharePercent(50);
    setStoreMarkupPercent('0');
    setNotes('');
    const firstInStock = items.find((i) => i.mainStockQty > 0) || items[0];
    setLines([
      {
        itemId: firstInStock?.id || '',
        qty: '1',
        unitCost: String(firstInStock?.unitCost ?? 0),
      },
    ]);
    setCreateOpen(true);
  };

  const handleDoctorPctChange = (raw: string) => {
    const n = Number(raw);
    if (!Number.isFinite(n)) {
      setDoctorSharePercent(0);
      return;
    }
    setDoctorSharePercent(Math.min(100, Math.max(0, Number(n.toFixed(2)))));
  };

  const handleStorePctChange = (raw: string) => {
    const n = Number(raw);
    if (!Number.isFinite(n)) {
      setDoctorSharePercent(100);
      return;
    }
    const clampedStore = Math.min(100, Math.max(0, Number(n.toFixed(2))));
    setDoctorSharePercent(Number((100 - clampedStore).toFixed(2)));
  };

  const handleBarcodeScan = useCallback(
    (code: string) => {
      const q = code.trim().toLowerCase();
      const matched = items.find(
        (it) =>
          (it.barcode && it.barcode.toLowerCase() === q) ||
          (it.sku && it.sku.toLowerCase() === q)
      );
      if (!matched) {
        playScanBeep(false);
        return {
          ok: false,
          message: `لم يتم العثور على صنف بالباركود (${code})`,
        };
      }
      if (matched.mainStockQty <= 0) {
        playScanBeep(false);
        return {
          ok: false,
          message: `الصنف (${matched.name}) رصيده صفر في المخزن`,
        };
      }

      setLines((prev) => {
        const existingIdx = prev.findIndex((l) => l.itemId === matched.id);
        if (existingIdx >= 0) {
          return prev.map((l, i) =>
            i === existingIdx
              ? {
                  ...l,
                  qty: String(
                    Math.min(matched.mainStockQty, (Number(l.qty) || 0) + 1)
                  ),
                }
              : l
          );
        }
        const emptyIdx = prev.findIndex((l) => !l.itemId);
        const newLine: DraftDisbursementLine = {
          itemId: matched.id,
          qty: '1',
          unitCost: String(matched.unitCost || 0),
        };
        if (emptyIdx >= 0) {
          return prev.map((l, i) => (i === emptyIdx ? newLine : l));
        }
        return [...prev, newLine];
      });

      playScanBeep(true);
      return { ok: true, message: `تمت إضافة: ${matched.name}` };
    },
    [items]
  );

  useUsbBarcodeListener(createOpen && !scannerOpen, (code) => {
    const res = handleBarcodeScan(code);
    if (res && !res.ok && res.message) {
      setFeedback({ type: 'error', text: res.message });
    }
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const validLines = lines
        .filter((l) => l.itemId && Number(l.qty) > 0)
        .map((l) => ({
          itemId: l.itemId,
          qty: Number(l.qty),
          unitCost: Number(l.unitCost) || 0,
        }));

      if (!doctorId) {
        throw new Error('يرجى اختيار الطبيب');
      }
      if (validLines.length === 0) {
        throw new Error('يرجى إضافة صنف واحد على الأقل بكمية صحيحة');
      }

      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/doctor-disbursements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          doctorId,
          disbursedDate,
          doctorSharePercent,
          notes,
          items: validLines,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ فاتورة الصرف');

      setCreateOpen(false);
      setFeedback({
        type: 'success',
        text:
          doctorSharePercent > 0
            ? `تم اعتماد فاتورة الصرف ${data.disbursement?.voucherNumber || ''} وخصم الكميات من المخزن وتحميل ${doctorSharePercent}% على حساب الطبيب`
            : `تم اعتماد فاتورة الصرف ${data.disbursement?.voucherNumber || ''} وخصم الكميات على حساب المخزن بالكامل`,
      });
      await loadData();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر حفظ فاتورة الصرف',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/doctor-disbursements', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ id: cancelTarget.id, action: 'CANCEL' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إلغاء فاتورة الصرف');

      setCancelTarget(null);
      setFeedback({
        type: 'success',
        text: `تم إلغاء فاتورة الصرف ${cancelTarget.voucherNumber} وإرجاع الكميات إلى المخزن وعكس القيد المالي للطبيب`,
      });
      await loadData();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر إلغاء فاتورة الصرف',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <PackageMinus className="w-6 h-6 text-[#0284c7]" />
            صرف مستلزمات للأطباء
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            صرف المستلزمات من المخزن مباشرة للطبيب مع اختيار نسبة تحميل المصروف بين الطبيب والمخزن عند كل فاتورة
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            فاتورة صرف مستلزمات لطبيب
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-semibold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs font-semibold text-slate-500">
            فواتير الصرف المعتمدة
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {kpis.count}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            إجمالي الفواتير النشطة
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs font-semibold text-slate-500">
            إجمالي تكلفة المستلزمات المصروفة
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatCurrency(kpis.totalCost)}{' '}
            <span className="text-xs font-sans font-semibold text-slate-400">ج.م</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            قيمة المنصرف من المخزن
          </div>
        </div>

        <div className="bg-white border border-amber-200/80 rounded-2xl p-4">
          <div className="text-xs font-semibold text-amber-700 flex items-center gap-1.5">
            <Stethoscope className="w-3.5 h-3.5" />
            إجمالي حصة الأطباء
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-700 font-mono tabular-nums">
            {formatCurrency(kpis.doctorTotal)}{' '}
            <span className="text-xs font-sans font-semibold text-amber-500">ج.م</span>
          </div>
          <div className="mt-1 text-[11px] text-amber-600/80">
            تُخصم تلقائياً من كشف حساب الطبيب
          </div>
        </div>

        <div className="bg-white border border-sky-200/80 rounded-2xl p-4">
          <div className="text-xs font-semibold text-sky-700 flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5" />
            إجمالي حصة المخزن / المركز
          </div>
          <div className="mt-2 text-2xl font-bold text-sky-700 font-mono tabular-nums">
            {formatCurrency(kpis.storeTotal)}{' '}
            <span className="text-xs font-sans font-semibold text-sky-500">ج.م</span>
          </div>
          <div className="mt-1 text-[11px] text-sky-600/80">
            مصروف مستلزمات متحمَّل على المخزن
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center gap-3 text-xs">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث برقم الفاتورة، اسم الطبيب، أو الصنف..."
            className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
          />
        </div>

        <select
          value={doctorFilter}
          onChange={(e) => setDoctorFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-700 outline-none focus:border-[#0284c7] cursor-pointer"
        >
          <option value="ALL">جميع الأطباء</option>
          {doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.fullName}
              {d.specialtyName ? ` (${d.specialtyName})` : ''}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-700 outline-none focus:border-[#0284c7] cursor-pointer"
        >
          <option value="ALL">جميع الحالات</option>
          <option value="POSTED">معتمدة</option>
          <option value="CANCELLED">ملغاة</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="p-3.5 font-bold">رقم الفاتورة</th>
                <th className="p-3.5 font-bold">التاريخ</th>
                <th className="p-3.5 font-bold">الطبيب</th>
                <th className="p-3.5 font-bold">الأصناف</th>
                <th className="p-3.5 font-bold">إجمالي التكلفة</th>
                <th className="p-3.5 font-bold">نسبة التحميل</th>
                <th className="p-3.5 font-bold">حصة الطبيب</th>
                <th className="p-3.5 font-bold">حصة المخزن</th>
                <th className="p-3.5 font-bold">الحالة</th>
                <th className="p-3.5 font-bold text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={10} className="p-10 text-center text-slate-400">
                    جاري تحميل فواتير صرف المستلزمات...
                  </td>
                </tr>
              ) : filteredDisbursements.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-10 text-center text-slate-400">
                    لا توجد فواتير صرف مستلزمات مطابقة. يمكنك إنشاء أول فاتورة صرف لطبيب من الزر أعلاه.
                  </td>
                </tr>
              ) : (
                filteredDisbursements.map((row) => {
                  const itemsCount = Array.isArray(row.itemsJson)
                    ? row.itemsJson.length
                    : 0;
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="p-3.5 font-mono font-bold text-slate-900">
                        {row.voucherNumber}
                      </td>
                      <td className="p-3.5 font-mono text-slate-500">
                        {formatUtcDate(row.disbursedDate)}
                      </td>
                      <td className="p-3.5">
                        <div className="font-bold text-slate-900">
                          {row.doctorName}
                        </div>
                        {row.specialtyName && (
                          <div className="text-[11px] text-slate-500">
                            {row.specialtyName}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 font-mono text-slate-600">
                        {itemsCount} صنف
                      </td>
                      <td className="p-3.5 font-mono font-bold text-slate-900 tabular-nums">
                        {formatCurrency(row.totalCost)} ج.م
                      </td>
                      <td className="p-3.5">
                        <div className="flex flex-col gap-1 min-w-[130px]">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span className="text-amber-700">
                              طبيب {row.doctorSharePercent}%
                            </span>
                            <span className="text-sky-700">
                              مخزن {row.storeSharePercent}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-sky-200 overflow-hidden flex">
                            <div
                              className="bg-amber-500 h-full"
                              style={{ width: `${row.doctorSharePercent}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="p-3.5 font-mono font-bold text-amber-700 tabular-nums">
                        {formatCurrency(row.doctorShareAmount)} ج.م
                      </td>
                      <td className="p-3.5 font-mono font-bold text-sky-700 tabular-nums">
                        {formatCurrency(row.storeShareAmount)} ج.م
                      </td>
                      <td className="p-3.5">
                        {row.status === 'POSTED' ? (
                          <span className="inline-flex px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                            معتمدة
                          </span>
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                            ملغاة
                          </span>
                        )}
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectVoucher(row)}
                            title="عرض التفاصيل"
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {row.status === 'POSTED' && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => setCancelTarget(row)}
                              title="إلغاء الفاتورة وإرجاع المخزون"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 font-semibold cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              إلغاء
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

      {/* Create Disbursement Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-4xl p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <PackageMinus className="w-5 h-5 text-[#0284c7]" />
                  فاتورة صرف مستلزمات جديدة لطبيب
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  اختر الطبيب والأصناف وحدد نسبة تحميل التكلفة بين الطبيب والمخزن لهذه الفاتورة
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {items.length === 0 || doctors.length === 0 ? (
              <div className="p-6 text-center text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl">
                {doctors.length === 0
                  ? 'لا يوجد أطباء نشطون مسجلون بالنظام. يرجى إضافة طبيب أولاً.'
                  : 'لا توجد أصناف نشطة في المخزن. يرجى إضافة أصناف المخزن أولاً.'}
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5 text-xs">
                {/* Doctor & Date */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      الطبيب المستلم <span className="text-rose-500">*</span>
                    </label>
                    <select
                      required
                      value={doctorId}
                      onChange={(e) => setDoctorId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                    >
                      <option value="">-- اختر الطبيب --</option>
                      {doctors.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.fullName}
                          {d.specialtyName ? ` — ${d.specialtyName}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      تاريخ الصرف
                    </label>
                    <input
                      type="date"
                      required
                      value={disbursedDate}
                      onChange={(e) => setDisbursedDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                    />
                  </div>
                </div>

                {/* Items Lines */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-700">
                      المستلزمات المصروفة من المخزن (فاتورة توريد داخلية)
                    </span>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-xl text-[11px] font-bold text-emerald-800">
                        <span>هامش ربح المخزن %</span>
                        <input
                          type="number"
                          min="0"
                          max="500"
                          step="1"
                          value={storeMarkupPercent}
                          onChange={(e) => handleMarkupChange(e.target.value)}
                          className="w-14 px-1.5 py-0.5 rounded-lg border border-emerald-300 bg-white font-mono text-center text-emerald-900 outline-none"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setScannerOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-700 font-bold cursor-pointer"
                      >
                        <ScanBarcode className="w-3.5 h-3.5" />
                        مسح باركود
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const first =
                            items.find((i) => i.mainStockQty > 0) || items[0];
                          setLines((prev) => [
                            ...prev,
                            {
                              itemId: first?.id || '',
                              qty: '1',
                              unitCost: String(
                                applyMarkupToPrice(
                                  Number(first?.unitCost ?? 0),
                                  storeMarkupPercent
                                )
                              ),
                            },
                          ]);
                        }}
                        className="text-[#0284c7] font-bold hover:underline cursor-pointer"
                      >
                        + إضافة صنف
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="grid grid-cols-12 gap-2 px-2.5 text-[11px] font-bold text-slate-500">
                      <div className="col-span-5">الصنف</div>
                      <div className="col-span-2">الكمية</div>
                      <div className="col-span-2">سعر التوريد</div>
                      <div className="col-span-2 text-left">الإجمالي</div>
                      <div className="col-span-1" />
                    </div>
                    {lines.map((line, idx) => {
                      const matchedItem = items.find((i) => i.id === line.itemId);
                      const lineTotal =
                        (Number(line.qty) || 0) * (Number(line.unitCost) || 0);
                      return (
                        <div
                          key={idx}
                          className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200/80"
                        >
                          <div className="col-span-5">
                            <select
                              required
                              value={line.itemId}
                              onChange={(e) => {
                                const found = items.find(
                                  (i) => i.id === e.target.value
                                );
                                setLines((prev) =>
                                  prev.map((l, i) =>
                                    i === idx
                                      ? {
                                          ...l,
                                          itemId: e.target.value,
                                          unitCost: found
                                            ? String(
                                                applyMarkupToPrice(
                                                  Number(found.unitCost || 0),
                                                  storeMarkupPercent
                                                )
                                              )
                                            : l.unitCost,
                                        }
                                      : l
                                  )
                                );
                              }}
                              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white outline-none"
                            >
                              <option value="">اختر الصنف...</option>
                              {items.map((it) => (
                                <option
                                  key={it.id}
                                  value={it.id}
                                  disabled={it.mainStockQty <= 0}
                                >
                                  {it.name} (متاح: {it.mainStockQty} {it.unit})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="col-span-2">
                            <input
                              required
                              type="number"
                              min="0.01"
                              max={
                                matchedItem ? matchedItem.mainStockQty : undefined
                              }
                              step="0.01"
                              value={line.qty}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((l, i) =>
                                    i === idx ? { ...l, qty: e.target.value } : l
                                  )
                                )
                              }
                              placeholder="الكمية"
                              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono outline-none"
                            />
                          </div>

                          <div className="col-span-2">
                            <input
                              required
                              type="number"
                              min="0"
                              step="0.01"
                              value={line.unitCost}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((l, i) =>
                                    i === idx
                                      ? { ...l, unitCost: e.target.value }
                                      : l
                                  )
                                )
                              }
                              placeholder="سعر الوحدة"
                              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white font-mono outline-none"
                            />
                          </div>

                          <div className="col-span-2 text-left font-mono font-bold text-slate-800 tabular-nums">
                            {formatCurrency(lineTotal)} ج.م
                          </div>

                          <div className="col-span-1 text-center">
                            {lines.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLines((prev) =>
                                    prev.filter((_, i) => i !== idx)
                                  )
                                }
                                className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Per-Voucher Doctor / Store Expense Split Card */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-slate-800">
                      <Percent className="w-4 h-4 text-[#0284c7]" />
                      توزيع نسبة تحميل المصروف لهذه الفاتورة (الطبيب والمخزن)
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {SPLIT_PRESETS.map((preset) => {
                        const active = doctorSharePercent === preset.doctorPct;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setDoctorSharePercent(preset.doctorPct)}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#0284c7] text-white border-[#0284c7]'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Slider + Synchronized Numeric Inputs */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                    <div>
                      <label className="block font-bold text-amber-700 mb-1">
                        نسبة تحمل الطبيب (%)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        value={doctorSharePercent}
                        onChange={(e) => handleDoctorPctChange(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white font-mono font-bold text-amber-800 outline-none focus:border-amber-500"
                      />
                    </div>

                    <div className="pt-3">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={doctorSharePercent}
                        onChange={(e) => handleDoctorPctChange(e.target.value)}
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                      <div className="flex justify-between text-[10px] font-bold text-slate-400 mt-1">
                        <span>0% طبيب</span>
                        <span>50% / 50%</span>
                        <span>100% طبيب</span>
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-sky-700 mb-1">
                        نسبة تحمل العيادات (%)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        value={storeSharePercent}
                        onChange={(e) => handleStorePctChange(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-sky-300 bg-white font-mono font-bold text-sky-800 outline-none focus:border-sky-500"
                      />
                    </div>
                  </div>

                  {/* Stacked Visual Bar */}
                  <div className="w-full h-2.5 rounded-full bg-sky-200 overflow-hidden flex">
                    <div
                      className="bg-amber-500 h-full transition-all"
                      style={{ width: `${doctorSharePercent}%` }}
                    />
                  </div>

                  {/* Financial Breakdown */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div className="bg-white border border-slate-200 rounded-xl p-3">
                      <div className="text-[11px] font-semibold text-slate-500">
                        إجمالي فاتورة التوريد (إيراد المخزن)
                      </div>
                      <div className="mt-1 text-base font-bold text-slate-900 font-mono tabular-nums">
                        {formatCurrency(draftTotalCost)} ج.م
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                        التكلفة: {formatCurrency(draftBaseCost)} ج.م
                        {draftStoreProfit !== 0 && (
                          <span
                            className={`mr-1.5 font-bold ${
                              draftStoreProfit > 0 ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            · ربح المخزن: {formatCurrency(draftStoreProfit)} ج.م
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                      <div className="text-[11px] font-semibold text-amber-700">
                        يتحمل الطبيب ({doctorSharePercent}%)
                      </div>
                      <div className="mt-1 text-base font-bold text-amber-800 font-mono tabular-nums">
                        {formatCurrency(draftDoctorAmount)} ج.م
                      </div>
                      <div className="text-[10px] text-amber-700/80 mt-0.5">
                        {draftDoctorAmount > 0
                          ? 'يُخصم تلقائياً من كشف حساب الطبيب'
                          : 'لا يوجد خصم على الطبيب'}
                      </div>
                    </div>

                    <div className="bg-sky-50 border border-sky-200 rounded-xl p-3">
                      <div className="text-[11px] font-semibold text-sky-700">
                        تتحمله العيادات ({storeSharePercent}%)
                      </div>
                      <div className="mt-1 text-base font-bold text-sky-800 font-mono tabular-nums">
                        {formatCurrency(draftStoreAmount)} ج.م
                      </div>
                      <div className="text-[10px] text-sky-700/80 mt-0.5">
                        مصروف توريد مستلزمات على العيادات
                      </div>
                    </div>
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    ملاحظات إضافية
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="مثال: مستلزمات عيادة الجلدية لليوم..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>

                {/* Footer Actions */}
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold cursor-pointer disabled:opacity-60"
                  >
                    {saving ? 'جاري الاعتماد...' : 'اعتماد فاتورة الصرف'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Inspect Voucher Modal */}
      {inspectVoucher && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  تفاصيل فاتورة صرف المستلزمات {inspectVoucher.voucherNumber}
                </h2>
                <div className="text-xs text-slate-500 mt-0.5">
                  الطبيب: {inspectVoucher.doctorName}
                  {inspectVoucher.specialtyName
                    ? ` (${inspectVoucher.specialtyName})`
                    : ''}{' '}
                  · التاريخ: {formatUtcDate(inspectVoucher.disbursedDate)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectVoucher(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-slate-500 font-semibold">إجمالي التكلفة</div>
                <div className="mt-1 font-mono font-bold text-slate-900 text-sm">
                  {formatCurrency(inspectVoucher.totalCost)} ج.م
                </div>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                <div className="text-amber-700 font-semibold">
                  حصة الطبيب ({inspectVoucher.doctorSharePercent}%)
                </div>
                <div className="mt-1 font-mono font-bold text-amber-800 text-sm">
                  {formatCurrency(inspectVoucher.doctorShareAmount)} ج.م
                </div>
              </div>
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
                <div className="text-sky-700 font-semibold">
                  حصة المخزن ({inspectVoucher.storeSharePercent}%)
                </div>
                <div className="mt-1 font-mono font-bold text-sky-800 text-sm">
                  {formatCurrency(inspectVoucher.storeShareAmount)} ج.م
                </div>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="p-3">الصنف</th>
                    <th className="p-3">الوحدة</th>
                    <th className="p-3">الكمية</th>
                    <th className="p-3">تكلفة الوحدة</th>
                    <th className="p-3">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(Array.isArray(inspectVoucher.itemsJson)
                    ? inspectVoucher.itemsJson
                    : []
                  ).map((line, i) => (
                    <tr key={i}>
                      <td className="p-3 font-bold text-slate-900">
                        {line.itemName}
                      </td>
                      <td className="p-3 text-slate-600">{line.unit}</td>
                      <td className="p-3 font-mono">{line.qty}</td>
                      <td className="p-3 font-mono">
                        {formatCurrency(line.unitCost)} ج.م
                      </td>
                      <td className="p-3 font-mono font-bold">
                        {formatCurrency(line.totalCost)} ج.م
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {inspectVoucher.notes && (
              <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200">
                ملاحظات: {inspectVoucher.notes}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-rose-50 text-rose-600">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  تأكيد إلغاء فاتورة صرف المستلزمات
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  هل تريد إلغاء الفاتورة{' '}
                  <span className="font-mono font-bold">
                    {cancelTarget.voucherNumber}
                  </span>{' '}
                  للطبيب <span className="font-bold">{cancelTarget.doctorName}</span>؟
                  سيتم إرجاع جميع الكميات إلى رصيد المخزن وحذف الخصم المسجّل في كشف حساب الطبيب إن وُجد.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmCancel}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'جاري الإلغاء...' : 'تأكيد الإلغاء والإرجاع'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Barcode Scanner Modal */}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleBarcodeScan}
        title="مسح باركود المستلزمات لصرفها للطبيب"
        continuous
      />
    </div>
  );
}
