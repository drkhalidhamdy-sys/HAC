'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { PlusCircle, Search, RefreshCw, Trash2, X } from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';

interface ContractItem {
  id: string;
  contractNumber: string;
  deviceId: string | null;
  deviceName: string;
  vendorId: string | null;
  vendorName: string;
  contractType: string;
  startDate: string;
  endDate: string;
  annualCost: number;
  visitsPerYear: number;
  status: string;
  notes: string | null;
}

const CONTRACT_TYPES: Record<string, string> = {
  PREVENTIVE: 'صيانة وقائية',
  COMPREHENSIVE: 'شامل قطع الغيار',
  ON_CALL: 'عند الطلب',
  CALIBRATION: 'معايرة دورية',
};

const STATUS_META: Record<string, { label: string; tone: string; bar: string }> = {
  ACTIVE: { label: 'ساري', tone: 'text-emerald-600', bar: 'bg-[#10b981]' },
  EXPIRING: { label: 'قرب الانتهاء', tone: 'text-amber-600', bar: 'bg-amber-400' },
  EXPIRED: { label: 'منتهي', tone: 'text-rose-600', bar: 'bg-rose-400' },
  CANCELLED: { label: 'ملغي', tone: 'text-slate-400', bar: 'bg-slate-300' },
};

function fmtMoney(v: number) {
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function EquipmentContractsPage() {
  const [contracts, setContracts] = useState<ContractItem[]>([]);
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
  const nextYear = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);

  const [form, setForm] = useState({
    contractNumber: '',
    deviceId: '',
    deviceName: '',
    vendorId: '',
    vendorName: '',
    contractType: 'PREVENTIVE',
    startDate: today,
    endDate: nextYear,
    annualCost: '',
    visitsPerYear: '4',
    notes: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/equipment/contracts', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل عقود الصيانة');
      setContracts(data.contracts || []);
      setDevices(data.devices || []);
      setVendors(data.vendors || []);
    } catch (e: any) {
      setError(e.message || 'تعذر تحميل العقود');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contracts;
    return contracts.filter(
      (c) =>
        c.deviceName.toLowerCase().includes(q) ||
        c.vendorName.toLowerCase().includes(q) ||
        c.contractNumber.toLowerCase().includes(q)
    );
  }, [contracts, search]);

  const totalAnnualCost = useMemo(
    () =>
      contracts
        .filter((c) => c.status !== 'CANCELLED')
        .reduce((s, c) => s + Number(c.annualCost || 0), 0),
    [contracts]
  );

  const filteredCost = useMemo(
    () => filtered.reduce((s, c) => s + Number(c.annualCost || 0), 0),
    [filtered]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/equipment/contracts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          ...form,
          annualCost: Number(form.annualCost || 0),
          visitsPerYear: Number(form.visitsPerYear || 4),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ العقد');
      setShowModal(false);
      setForm({
        contractNumber: '',
        deviceId: '',
        deviceName: '',
        vendorId: '',
        vendorName: '',
        contractType: 'PREVENTIVE',
        startDate: today,
        endDate: nextYear,
        annualCost: '',
        visitsPerYear: '4',
        notes: '',
      });
      await loadData();
    } catch (e: any) {
      setFormError(e.message || 'تعذر الحفظ');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: string) => {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/equipment/contracts', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) await loadData();
  };

  const handleDelete = async (id: string) => {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/equipment/contracts?id=${encodeURIComponent(id)}`, {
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
          <h1 className="text-xl font-bold text-slate-900">عقود الصيانة</h1>
          <p className="text-xs text-slate-500 mt-1">
            إدارة عقود الصيانة السنوية والوقائية ومواعيد التجديد والتكلفة السنوية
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
            عقد صيانة جديد
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">إجمالي العقود</div>
          <div className="text-lg font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {contracts.length}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">العقود السارية</div>
          <div className="text-lg font-bold text-emerald-600 mt-1 font-mono tabular-nums">
            {contracts.filter((c) => c.status === 'ACTIVE').length}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">التكلفة السنوية الإجمالية</div>
          <div
            className="text-lg font-bold text-slate-900 mt-1 font-mono tabular-nums"
            dir="ltr"
          >
            EGP {fmtMoney(totalAnnualCost)}
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden">
        <div className="px-5 sm:px-7 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث برقم العقد أو الجهاز أو الشركة..."
              className="w-full border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="px-5 sm:px-7 py-6">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">جاري تحميل العقود...</div>
          ) : filtered.length === 0 ? (
            <div className="py-14 text-center text-sm text-slate-400">
              لا توجد عقود صيانة مسجلة حالياً
            </div>
          ) : (
            <div className="space-y-5">
              {filtered.map((c) => {
                const meta = STATUS_META[c.status] || STATUS_META.ACTIVE;
                const cost = Number(c.annualCost || 0);
                const pct =
                  filteredCost > 0 ? Math.round((cost / filteredCost) * 100) : 0;
                const barWidth = cost > 0 ? Math.min(100, Math.max(pct, 1.5)) : 0;

                return (
                  <div
                    key={c.id}
                    className="group rounded-xl -mx-2 px-2 py-1.5 hover:bg-slate-50/80 transition"
                  >
                    <div className="flex items-baseline justify-between gap-4 mb-2">
                      <div className="min-w-0">
                        <div className="text-[15px] font-bold text-slate-900 truncate">
                          {c.deviceName}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono text-slate-500">{c.contractNumber}</span>
                          <span>·</span>
                          <span className="text-slate-600">{c.vendorName}</span>
                          <span>·</span>
                          <span>{CONTRACT_TYPES[c.contractType] || c.contractType}</span>
                          <span>·</span>
                          <span>
                            {c.startDate} → {c.endDate}
                          </span>
                          <span>·</span>
                          <span>{c.visitsPerYear} زيارات/سنة</span>
                          <span>·</span>
                          <select
                            value={c.status}
                            onChange={(e) => handleStatusChange(c.id, e.target.value)}
                            className={`text-[11px] font-semibold bg-transparent outline-none cursor-pointer ${meta.tone}`}
                          >
                            <option value="ACTIVE">ساري</option>
                            <option value="EXPIRING">قرب الانتهاء</option>
                            <option value="EXPIRED">منتهي</option>
                            <option value="CANCELLED">ملغي</option>
                          </select>
                          <span>·</span>
                          {confirmDeleteId === c.id ? (
                            <span className="inline-flex items-center gap-1.5 text-rose-600 font-semibold">
                              <button
                                type="button"
                                onClick={() => handleDelete(c.id)}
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
                              onClick={() => setConfirmDeleteId(c.id)}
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
                          {fmtMoney(cost)}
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
              <h2 className="text-base font-bold text-slate-900">إضافة عقد صيانة جديد</h2>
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
                  {devices.length > 0 ? (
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
                  ) : null}
                  {!form.deviceId && (
                    <input
                      required
                      value={form.deviceName}
                      onChange={(e) => setForm({ ...form, deviceName: e.target.value })}
                      placeholder="اسم الجهاز الطبي..."
                      className="mt-1.5 w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    شركة الصيانة *
                  </label>
                  {vendors.length > 0 ? (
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
                      <option value="">اختر شركة أو اكتبها أدناه</option>
                      {vendors.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  {!form.vendorId && (
                    <input
                      required
                      value={form.vendorName}
                      onChange={(e) => setForm({ ...form, vendorName: e.target.value })}
                      placeholder="اسم شركة الصيانة..."
                      className="mt-1.5 w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    نوع العقد
                  </label>
                  <select
                    value={form.contractType}
                    onChange={(e) => setForm({ ...form, contractType: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                  >
                    <option value="PREVENTIVE">صيانة وقائية</option>
                    <option value="COMPREHENSIVE">شامل قطع الغيار</option>
                    <option value="CALIBRATION">معايرة دورية</option>
                    <option value="ON_CALL">عند الطلب</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    رقم العقد (اختياري)
                  </label>
                  <input
                    value={form.contractNumber}
                    onChange={(e) => setForm({ ...form, contractNumber: e.target.value })}
                    placeholder="يُنشأ تلقائياً"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    تاريخ البداية *
                  </label>
                  <input
                    required
                    type="date"
                    value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    تاريخ الانتهاء *
                  </label>
                  <input
                    required
                    type="date"
                    value={form.endDate}
                    onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    التكلفة السنوية (EGP)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.annualCost}
                    onChange={(e) => setForm({ ...form, annualCost: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    عدد الزيارات السنوية
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={form.visitsPerYear}
                    onChange={(e) => setForm({ ...form, visitsPerYear: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  شروط وملاحظات العقد
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                />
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
                  {saving ? 'جاري الحفظ...' : 'حفظ العقد'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
