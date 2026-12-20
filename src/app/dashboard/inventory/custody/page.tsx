'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCheck,
  CheckCircle2,
  HandCoins,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanBarcode,
  User,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  CUSTODY_STATUS_META,
  InventoryCustodyRecord,
  InventoryItemRecord,
  formatUtcDate,
} from '@/lib/inventory-types';
import BarcodeScannerModal, {
  playScanBeep,
  useUsbBarcodeListener,
} from '@/components/inventory/BarcodeScannerModal';

export default function InventoryCustodyPage() {
  const [records, setRecords] = useState<InventoryCustodyRecord[]>([]);
  const [items, setItems] = useState<InventoryItemRecord[]>([]);
  const [clinics, setClinics] = useState<string[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [employees, setEmployees] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'RETURNED' | 'CONSUMED'>(
    'ALL'
  );
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [recipientType, setRecipientType] = useState<'CLINIC' | 'EMPLOYEE'>('CLINIC');
  const [recipientName, setRecipientName] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [notes, setNotes] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/custody', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل العهدة');
      setRecords(Array.isArray(data.records) ? data.records : []);
      setItems(Array.isArray(data.items) ? data.items : []);
      setClinics(Array.isArray(data.clinics) ? data.clinics : []);
      setDepartments(Array.isArray(data.departments) ? data.departments : []);
      setEmployees(Array.isArray(data.employees) ? data.employees : []);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحميل سجلات العهدة',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    if (statusFilter === 'ALL') return records;
    return records.filter((r) => r.status === statusFilter);
  }, [records, statusFilter]);

  const stats = useMemo(() => {
    const active = records.filter((r) => r.status === 'ACTIVE').length;
    const returned = records.filter((r) => r.status === 'RETURNED').length;
    const consumed = records.filter((r) => r.status === 'CONSUMED').length;
    return { active, returned, consumed };
  }, [records]);

  const openModal = () => {
    setItemId(items[0]?.id || '');
    setQuantity('1');
    setRecipientType('CLINIC');
    setRecipientName(clinics[0] || '');
    setDepartmentName(departments[0] || '');
    setNotes('');
    setModalOpen(true);
  };

  const handleCustodyBarcodeScan = useCallback(
    (rawCode: string): { ok?: boolean; message?: string } => {
      const code = rawCode.trim();
      if (!code) return { ok: false, message: 'باركود فارغ' };
      const norm = code.toLowerCase();
      const matched = items.find(
        (it) =>
          (it.barcode || '').trim().toLowerCase() === norm ||
          (it.sku || '').trim().toLowerCase() === norm
      );
      if (!matched) {
        return { ok: false, message: `لا يوجد صنف بهذا الباركود: ${code}` };
      }
      setItemId(matched.id);
      return {
        ok: true,
        message: `تم اختيار «${matched.name}» (المتاح: ${matched.mainStockQty} ${matched.unit})`,
      };
    },
    [items]
  );

  useUsbBarcodeListener(modalOpen && !scannerOpen, (code) => {
    const res = handleCustodyBarcodeScan(code);
    playScanBeep(res?.ok !== false);
  });

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/custody', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          itemId,
          quantity: Number(quantity) || 1,
          recipientType,
          recipientName,
          departmentName: departmentName || null,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر صرف العهدة');

      setModalOpen(false);
      setFeedback({
        type: 'success',
        text: 'تم تسجيل صرف العهدة وخصم الكمية من رصيد المخزن بنجاح',
      });
      await loadData();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر صرف العهدة',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCustodyAction = async (
    record: InventoryCustodyRecord,
    action: 'RETURN' | 'CONSUME'
  ) => {
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/custody', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ id: record.id, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحديث حالة العهدة');

      setFeedback({
        type: 'success',
        text:
          action === 'RETURN'
            ? `تم استرداد عهدة (${record.itemName}) وإعادة الكمية إلى المخزن بنجاح`
            : `تم إقفال عهدة (${record.itemName}) كمستهلكة بنجاح`,
      });
      await loadData();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحديث العهدة',
      });
    } finally {
      setSaving(false);
    }
  };

  const recipientSuggestions = recipientType === 'CLINIC' ? clinics : employees;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <HandCoins className="w-6 h-6 text-[#0284c7]" />
            عهدة العيادات والموظفين
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            صرف المستلزمات والأصناف للعيادات أو الموظفين ومتابعة الاسترداد أو الاستهلاك مع خصم تلقائي من الرصيد
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
          <button
            type="button"
            onClick={openModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            صرف عهدة جديدة
          </button>
        </div>
      </div>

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
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <AlertTriangle className="w-4 h-4" />
            )}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">عهدة قائمة حالياً</div>
          <div className="text-2xl font-bold text-amber-600 font-mono tabular-nums mt-1">
            {stats.active}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">عهدة تم استردادها للمخزن</div>
          <div className="text-2xl font-bold text-emerald-600 font-mono tabular-nums mt-1">
            {stats.returned}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">عهدة مستهلكة بالعيادات</div>
          <div className="text-2xl font-bold text-slate-700 font-mono tabular-nums mt-1">
            {stats.consumed}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl w-fit text-xs">
        {(
          [
            { id: 'ALL', label: `الكل (${records.length})` },
            { id: 'ACTIVE', label: 'عهدة قائمة' },
            { id: 'RETURNED', label: 'مستردة' },
            { id: 'CONSUMED', label: 'مستهلكة' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
              statusFilter === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="p-3.5 font-bold">الصنف</th>
                <th className="p-3.5 font-bold">الكمية</th>
                <th className="p-3.5 font-bold">جهة الاستلام</th>
                <th className="p-3.5 font-bold">القسم</th>
                <th className="p-3.5 font-bold">تاريخ الصرف</th>
                <th className="p-3.5 font-bold">الحالة</th>
                <th className="p-3.5 font-bold text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400">
                    جاري تحميل سجلات العهدة...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400">
                    لا توجد سجلات عهدة مطابقة حالياً.
                  </td>
                </tr>
              ) : (
                filtered.map((rec) => {
                  const meta = CUSTODY_STATUS_META[rec.status] || CUSTODY_STATUS_META.ACTIVE;
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/80">
                      <td className="p-3.5">
                        <div className="font-bold text-slate-900">{rec.itemName}</div>
                        {rec.notes && (
                          <div className="text-[11px] text-slate-400">{rec.notes}</div>
                        )}
                      </td>
                      <td className="p-3.5 font-mono font-bold text-slate-900 tabular-nums">
                        {rec.quantity} {rec.unit}
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                          {rec.recipientType === 'CLINIC' ? (
                            <Building2 className="w-3.5 h-3.5 text-[#0284c7]" />
                          ) : (
                            <User className="w-3.5 h-3.5 text-slate-500" />
                          )}
                          <span>{rec.recipientName}</span>
                        </div>
                      </td>
                      <td className="p-3.5 text-slate-600">{rec.departmentName || '—'}</td>
                      <td className="p-3.5 font-mono text-slate-500">
                        {formatUtcDate(rec.issuedAt)}
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-lg border font-semibold ${meta.className}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="p-3.5">
                        {rec.status === 'ACTIVE' ? (
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleCustodyAction(rec, 'RETURN')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 font-semibold cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" /> استرداد
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleCustodyAction(rec, 'CONSUME')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                            >
                              <CheckCheck className="w-3.5 h-3.5" /> استُهلك
                            </button>
                          </div>
                        ) : (
                          <div className="text-center text-slate-400 font-mono">
                            {formatUtcDate(rec.returnedAt)}
                          </div>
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

      {/* Issue Custody Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">صرف عهدة من المخزن</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {items.length === 0 ? (
              <div className="p-5 text-center text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl">
                لا توجد أصناف متاحة في المخزن بعد. يرجى إضافة أصناف أولاً.
              </div>
            ) : (
              <form onSubmit={handleIssue} className="space-y-3 text-xs">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">الصنف *</label>
                    <button
                      type="button"
                      onClick={() => setScannerOpen(true)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 font-bold cursor-pointer"
                    >
                      <ScanBarcode className="w-3.5 h-3.5" />
                      اختيار بالباركود
                    </button>
                  </div>
                  <select
                    required
                    value={itemId}
                    onChange={(e) => setItemId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    <option value="">اختر الصنف...</option>
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} — المتاح: {it.mainStockQty} {it.unit}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">الكمية المصروفة *</label>
                  <input
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRecipientType('CLINIC');
                      setRecipientName(clinics[0] || '');
                    }}
                    className={`py-2 rounded-xl border font-bold cursor-pointer ${
                      recipientType === 'CLINIC'
                        ? 'bg-sky-50 border-[#0284c7] text-[#0284c7]'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    عيادة / غرفة
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRecipientType('EMPLOYEE');
                      setRecipientName(employees[0] || '');
                    }}
                    className={`py-2 rounded-xl border font-bold cursor-pointer ${
                      recipientType === 'EMPLOYEE'
                        ? 'bg-sky-50 border-[#0284c7] text-[#0284c7]'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    موظف
                  </button>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {recipientType === 'CLINIC' ? 'اسم العيادة / الغرفة *' : 'اسم الموظف المستلم *'}
                  </label>
                  <input
                    required
                    list="custody-recipient-list"
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder={
                      recipientType === 'CLINIC' ? 'مثال: عيادة الأسنان 1' : 'اكتب أو اختر اسم الموظف'
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                  <datalist id="custody-recipient-list">
                    {recipientSuggestions.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">القسم (اختياري)</label>
                  <input
                    list="custody-dept-list"
                    type="text"
                    value={departmentName}
                    onChange={(e) => setDepartmentName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                  <datalist id="custody-dept-list">
                    {departments.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">ملاحظات</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold cursor-pointer"
                  >
                    {saving ? 'جاري التسجيل...' : 'تأكيد صرف العهدة'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleCustodyBarcodeScan}
        continuous={false}
        title="اختيار صنف العهدة بالباركود"
        subtitle="امسح باركود الصنف لتحديده مباشرة في نموذج صرف العهدة"
      />
    </div>
  );
}
