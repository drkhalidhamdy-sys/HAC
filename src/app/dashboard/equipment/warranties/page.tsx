'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { PlusCircle, Search, RefreshCw, Trash2, X } from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';

interface WarrantyItem {
  id: string;
  invoiceNumber: string;
  deviceName: string;
  vendorName: string;
  purchaseDate: string;
  amount: number;
  warrantyMonths: number;
  warrantyEndDate: string;
  certificateNumber: string | null;
  coverageType: string;
  status: string;
  notes: string | null;
}

const COVERAGE_LABELS: Record<string, string> = {
  FULL: 'ضمان شامل',
  PARTS_ONLY: 'قطع غيار فقط',
  LABOR_ONLY: 'صيانة ومصنعية فقط',
};

const STATUS_META: Record<string, { label: string; tone: string; bar: string }> = {
  VALID: { label: 'ساري', tone: 'text-emerald-600', bar: 'bg-[#10b981]' },
  EXPIRING_SOON: { label: 'ينتهي قريباً', tone: 'text-amber-600', bar: 'bg-amber-400' },
  EXPIRED: { label: 'منتهي', tone: 'text-rose-600', bar: 'bg-rose-400' },
};

function fmtMoney(v: number) {
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function EquipmentWarrantiesPage() {
  const [warranties, setWarranties] = useState<WarrantyItem[]>([]);
  const [devices, setDevices] = useState<{ id: string; name: string }[]>([]);
  const [vendors, setVendors] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    invoiceNumber: '',
    deviceId: '',
    deviceName: '',
    vendorId: '',
    vendorName: '',
    purchaseDate: today,
    amount: '',
    warrantyMonths: '12',
    warrantyEndDate: '',
    certificateNumber: '',
    coverageType: 'FULL',
    notes: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/equipment/warranties', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل فواتير الأجهزة والضمان');
      setWarranties(data.warranties || []);
      setDevices(data.devices || []);
      setVendors(data.vendors || []);
    } catch (e: any) {
      setError(e.message || 'تعذر تحميل البيانات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return warranties;
    return warranties.filter(
      (w) =>
        w.deviceName.toLowerCase().includes(q) ||
        w.vendorName.toLowerCase().includes(q) ||
        w.invoiceNumber.toLowerCase().includes(q) ||
        (w.certificateNumber || '').toLowerCase().includes(q)
    );
  }, [warranties, search]);

  const totalAmount = useMemo(
    () => warranties.reduce((s, w) => s + Number(w.amount || 0), 0),
    [warranties]
  );

  const filteredAmount = useMemo(
    () => filtered.reduce((s, w) => s + Number(w.amount || 0), 0),
    [filtered]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/equipment/warranties', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          ...form,
          amount: Number(form.amount || 0),
          warrantyMonths: Number(form.warrantyMonths || 12),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ مستند الشراء والضمان');
      setShowModal(false);
      setForm({
        invoiceNumber: '',
        deviceId: '',
        deviceName: '',
        vendorId: '',
        vendorName: '',
        purchaseDate: today,
        amount: '',
        warrantyMonths: '12',
        warrantyEndDate: '',
        certificateNumber: '',
        coverageType: 'FULL',
        notes: '',
      });
      await loadData();
    } catch (e: any) {
      setFormError(e.message || 'تعذر الحفظ');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/equipment/warranties?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    if (res.ok) {
      setConfirmDeleteId(null);
      await loadData();
    }
  };

  return (
    <div className="p-5 sm:p-8 max-w-6xl mx-auto w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">فواتير الأجهزة والضمان</h1>
          <p className="text-xs text-slate-500 mt-1">
            توثيق فواتير شراء الأجهزة الطبية وشهادات الضمان ومتابعة تواريخ انتهائها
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
            onClick={() => {
              setFormError('');
              setShowModal(true);
            }}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <PlusCircle className="w-4 h-4" />
            تسجيل فاتورة وضمان
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">إجمالي قيمة المشتريات</div>
          <div
            className="text-lg font-bold text-slate-900 mt-1 font-mono tabular-nums"
            dir="ltr"
          >
            EGP {fmtMoney(totalAmount)}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">ضمانات سارية</div>
          <div className="text-lg font-bold text-emerald-600 mt-1 font-mono tabular-nums">
            {warranties.filter((w) => w.status === 'VALID').length}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">ينتهي قريباً / منتهي</div>
          <div className="text-lg font-bold text-amber-600 mt-1 font-mono tabular-nums">
            {warranties.filter((w) => w.status !== 'VALID').length}
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden">
        <div className="px-5 sm:px-7 py-4 border-b border-slate-100">
          <div className="relative max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث برقم الفاتورة أو الشهادة أو الجهاز..."
              className="w-full border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="px-5 sm:px-7 py-6">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">جاري التحميل...</div>
          ) : filtered.length === 0 ? (
            <div className="py-14 text-center text-sm text-slate-400">
              لا توجد فواتير شراء أو شهادات ضمان مسجلة حالياً
            </div>
          ) : (
            <div className="space-y-5">
              {filtered.map((w) => {
                const meta = STATUS_META[w.status] || STATUS_META.VALID;
                const amt = Number(w.amount || 0);
                const pct =
                  filteredAmount > 0 ? Math.round((amt / filteredAmount) * 100) : 0;
                const barWidth = amt > 0 ? Math.min(100, Math.max(pct, 1.5)) : 0;

                return (
                  <div
                    key={w.id}
                    className="group rounded-xl -mx-2 px-2 py-1.5 hover:bg-slate-50/80 transition"
                  >
                    <div className="flex items-baseline justify-between gap-4 mb-2">
                      <div className="min-w-0">
                        <div className="text-[15px] font-bold text-slate-900 truncate">
                          {w.deviceName}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono text-slate-500">{w.invoiceNumber}</span>
                          <span>·</span>
                          <span className="text-slate-600">{w.vendorName}</span>
                          <span>·</span>
                          <span>{COVERAGE_LABELS[w.coverageType] || w.coverageType}</span>
                          <span>·</span>
                          <span>الشراء: {w.purchaseDate}</span>
                          <span>·</span>
                          <span>ينتهي الضمان: {w.warrantyEndDate}</span>
                          {w.certificateNumber && (
                            <>
                              <span>·</span>
                              <span className="font-mono">شهادة: {w.certificateNumber}</span>
                            </>
                          )}
                          <span>·</span>
                          <span className={`font-semibold ${meta.tone}`}>{meta.label}</span>
                          <span>·</span>
                          {confirmDeleteId === w.id ? (
                            <span className="inline-flex items-center gap-1.5 text-rose-600 font-semibold">
                              <button
                                type="button"
                                onClick={() => handleDelete(w.id)}
                                className="underline cursor-pointer"
                              >
                                تأكيد الحذف
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-slate-500 cursor-pointer"
                              >
                                إلغاء
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(w.id)}
                              className="text-rose-500 hover:text-rose-700 inline-flex items-center gap-0.5 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" /> حذف
                            </button>
                          )}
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
                          {fmtMoney(amt)}
                        </span>
                      </div>
                    </div>

                    <div className="w-full h-[7px] rounded-full bg-[#eef2f6] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${meta.bar}`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">تسجيل فاتورة شراء وضمان</h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="bg-rose-50 text-rose-700 p-3 rounded-xl text-xs">{formError}</div>
            )}

            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الجهاز الطبي *
                  </label>
                  {devices.length > 0 && (
                    <select
                      value={form.deviceId}
                      onChange={(e) => {
                        const found = devices.find((d) => d.id === e.target.value);
                        setForm({
                          ...form,
                          deviceId: e.target.value,
                          deviceName: found?.name || '',
                        });
                      }}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                    >
                      <option value="">اختر جهازاً أو اكتبه أدناه</option>
                      {devices.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {!form.deviceId && (
                    <input
                      required
                      value={form.deviceName}
                      onChange={(e) => setForm({ ...form, deviceName: e.target.value })}
                      placeholder="اسم الجهاز..."
                      className="mt-1.5 w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    المورّد / الوكيل *
                  </label>
                  {vendors.length > 0 && (
                    <select
                      value={form.vendorId}
                      onChange={(e) => {
                        const found = vendors.find((v) => v.id === e.target.value);
                        setForm({
                          ...form,
                          vendorId: e.target.value,
                          vendorName: found?.name || '',
                        });
                      }}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                    >
                      <option value="">اختر مورّداً أو اكتبه أدناه</option>
                      {vendors.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {!form.vendorId && (
                    <input
                      required
                      value={form.vendorName}
                      onChange={(e) => setForm({ ...form, vendorName: e.target.value })}
                      placeholder="اسم الشركة الموردة..."
                      className="mt-1.5 w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    رقم الفاتورة
                  </label>
                  <input
                    value={form.invoiceNumber}
                    onChange={(e) => setForm({ ...form, invoiceNumber: e.target.value })}
                    placeholder="يُنشأ تلقائياً"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    قيمة الفاتورة (EGP)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    تاريخ الشراء *
                  </label>
                  <input
                    required
                    type="date"
                    value={form.purchaseDate}
                    onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    مدة الضمان (بالأشهر)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.warrantyMonths}
                    onChange={(e) => setForm({ ...form, warrantyMonths: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    رقم شهادة الضمان
                  </label>
                  <input
                    value={form.certificateNumber}
                    onChange={(e) => setForm({ ...form, certificateNumber: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    نوع التغطية
                  </label>
                  <select
                    value={form.coverageType}
                    onChange={(e) => setForm({ ...form, coverageType: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                  >
                    <option value="FULL">ضمان شامل</option>
                    <option value="PARTS_ONLY">قطع غيار فقط</option>
                    <option value="LABOR_ONLY">صيانة ومصنعية فقط</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'جاري الحفظ...' : 'حفظ السجل'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
