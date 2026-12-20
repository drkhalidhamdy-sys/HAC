'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { PlusCircle, Search, RefreshCw, CheckCircle2, Trash2, X } from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';

interface RentalItem {
  id: string;
  rentalNumber: string;
  deviceName: string;
  direction: string;
  partyName: string;
  partyPhone: string | null;
  startDate: string;
  endDate: string;
  rateType: string;
  rateAmount: number;
  totalAmount: number;
  depositAmount: number;
  status: string;
  notes: string | null;
}

const RATE_LABELS: Record<string, string> = {
  DAILY: 'يومي',
  WEEKLY: 'أسبوعي',
  MONTHLY: 'شهري',
};

const STATUS_META: Record<string, { label: string; tone: string; bar: string }> = {
  ACTIVE: { label: 'جاري', tone: 'text-emerald-600', bar: 'bg-[#10b981]' },
  RETURNED: { label: 'تم الاستلام / الإرجاع', tone: 'text-slate-500', bar: 'bg-slate-400' },
  OVERDUE: { label: 'متأخر', tone: 'text-rose-600', bar: 'bg-rose-400' },
  CANCELLED: { label: 'ملغي', tone: 'text-slate-400', bar: 'bg-slate-300' },
};

function fmtMoney(v: number) {
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function EquipmentRentalsPage() {
  const [rentals, setRentals] = useState<RentalItem[]>([]);
  const [devices, setDevices] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [directionFilter, setDirectionFilter] = useState('ALL');
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const nextMonth = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  const [form, setForm] = useState({
    deviceId: '',
    deviceName: '',
    direction: 'OUTBOUND',
    partyName: '',
    partyPhone: '',
    startDate: today,
    endDate: nextMonth,
    rateType: 'MONTHLY',
    rateAmount: '',
    totalAmount: '',
    depositAmount: '',
    notes: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/equipment/rentals', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل عقود التأجير');
      setRentals(data.rentals || []);
      setDevices(data.devices || []);
    } catch (e: any) {
      setError(e.message || 'تعذر التحميل');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rentals.filter((r) => {
      if (directionFilter !== 'ALL' && r.direction !== directionFilter) return false;
      if (!q) return true;
      return (
        r.deviceName.toLowerCase().includes(q) ||
        r.partyName.toLowerCase().includes(q) ||
        r.rentalNumber.toLowerCase().includes(q)
      );
    });
  }, [rentals, search, directionFilter]);

  const outboundTotal = useMemo(
    () =>
      rentals
        .filter((r) => r.direction === 'OUTBOUND' && r.status !== 'CANCELLED')
        .reduce((s, r) => s + Number(r.totalAmount || 0), 0),
    [rentals]
  );

  const inboundTotal = useMemo(
    () =>
      rentals
        .filter((r) => r.direction === 'INBOUND' && r.status !== 'CANCELLED')
        .reduce((s, r) => s + Number(r.totalAmount || 0), 0),
    [rentals]
  );

  const filteredTotal = useMemo(
    () => filtered.reduce((s, r) => s + Number(r.totalAmount || 0), 0),
    [filtered]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/equipment/rentals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          ...form,
          rateAmount: Number(form.rateAmount || 0),
          totalAmount: Number(form.totalAmount || form.rateAmount || 0),
          depositAmount: Number(form.depositAmount || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ عقد التأجير');
      setShowModal(false);
      setForm({
        deviceId: '',
        deviceName: '',
        direction: 'OUTBOUND',
        partyName: '',
        partyPhone: '',
        startDate: today,
        endDate: nextMonth,
        rateType: 'MONTHLY',
        rateAmount: '',
        totalAmount: '',
        depositAmount: '',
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
    const res = await fetch('/api/equipment/rentals', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) await loadData();
  };

  const handleDelete = async (id: string) => {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/equipment/rentals?id=${encodeURIComponent(id)}`, {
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
          <h1 className="text-xl font-bold text-slate-900">تأجير الأجهزة</h1>
          <p className="text-xs text-slate-500 mt-1">
            إدارة الأجهزة المؤجرة للغير والأجهزة المستأجرة للمركز ومواعيد الإرجاع والتأمين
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
            عقد تأجير جديد
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">إيرادات التأجير للغير</div>
          <div
            className="text-lg font-bold text-emerald-600 mt-1 font-mono tabular-nums"
            dir="ltr"
          >
            EGP {fmtMoney(outboundTotal)}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">تكلفة الاستئجار للمركز</div>
          <div
            className="text-lg font-bold text-amber-600 mt-1 font-mono tabular-nums"
            dir="ltr"
          >
            EGP {fmtMoney(inboundTotal)}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">العقود الجارية</div>
          <div className="text-lg font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {rentals.filter((r) => r.status === 'ACTIVE').length}
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden">
        <div className="px-5 sm:px-7 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالجهاز أو اسم الجهة أو رقم العقد..."
              className="w-full border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex items-center gap-4">
            {[
              { id: 'ALL', label: 'الكل' },
              { id: 'OUTBOUND', label: 'مؤجّر للغير' },
              { id: 'INBOUND', label: 'مستأجَر للمركز' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setDirectionFilter(t.id)}
                className={`py-1 text-xs font-semibold border-b-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
                  directionFilter === t.id
                    ? 'border-emerald-500 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="px-5 sm:px-7 py-6">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">جاري التحميل...</div>
          ) : filtered.length === 0 ? (
            <div className="py-14 text-center text-sm text-slate-400">
              لا توجد عقود تأجير أجهزة مسجلة حالياً
            </div>
          ) : (
            <div className="space-y-5">
              {filtered.map((r) => {
                const st = STATUS_META[r.status] || STATUS_META.ACTIVE;
                const amt = Number(r.totalAmount || 0);
                const pct =
                  filteredTotal > 0 ? Math.round((amt / filteredTotal) * 100) : 0;
                const barWidth = amt > 0 ? Math.min(100, Math.max(pct, 1.5)) : 0;

                return (
                  <div
                    key={r.id}
                    className="group rounded-xl -mx-2 px-2 py-1.5 hover:bg-slate-50/80 transition"
                  >
                    <div className="flex items-baseline justify-between gap-4 mb-2">
                      <div className="min-w-0">
                        <div className="text-[15px] font-bold text-slate-900 truncate">
                          {r.deviceName}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono text-slate-500">{r.rentalNumber}</span>
                          <span>·</span>
                          <span
                            className={
                              r.direction === 'OUTBOUND'
                                ? 'text-emerald-600 font-medium'
                                : 'text-amber-600 font-medium'
                            }
                          >
                            {r.direction === 'OUTBOUND' ? 'مؤجّر للغير' : 'مستأجَر للمركز'}
                          </span>
                          <span>·</span>
                          <span className="text-slate-600">{r.partyName}</span>
                          <span>·</span>
                          <span>
                            {r.startDate} → {r.endDate} ({RATE_LABELS[r.rateType] || r.rateType})
                          </span>
                          {r.depositAmount > 0 && (
                            <>
                              <span>·</span>
                              <span>تأمين: EGP {fmtMoney(r.depositAmount)}</span>
                            </>
                          )}
                          <span>·</span>
                          <span className={`font-semibold ${st.tone}`}>{st.label}</span>
                          <span>·</span>
                          {r.status === 'ACTIVE' && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(r.id, 'RETURNED')}
                              className="text-emerald-600 hover:text-emerald-700 font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" /> تأكيد الإرجاع
                            </button>
                          )}
                          {confirmDeleteId === r.id ? (
                            <span className="inline-flex items-center gap-1.5 text-rose-600 font-semibold">
                              <button
                                type="button"
                                onClick={() => handleDelete(r.id)}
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
                              onClick={() => setConfirmDeleteId(r.id)}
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
                        className={`h-full rounded-full transition-all duration-300 ${st.bar}`}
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
              <h2 className="text-base font-bold text-slate-900">تسجيل عقد تأجير جهاز</h2>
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
                    نوع العملية
                  </label>
                  <select
                    value={form.direction}
                    onChange={(e) => setForm({ ...form, direction: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                  >
                    <option value="OUTBOUND">تأجير جهاز للغير (إيراد)</option>
                    <option value="INBOUND">استئجار جهاز للمركز (مصروف)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الجهاز الطبي *
                  </label>
                  {devices.length > 0 && form.direction === 'OUTBOUND' && (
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
                  {(!form.deviceId || form.direction === 'INBOUND') && (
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
                    اسم الجهة / العيادة *
                  </label>
                  <input
                    required
                    value={form.partyName}
                    onChange={(e) => setForm({ ...form, partyName: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    رقم التواصل
                  </label>
                  <input
                    value={form.partyPhone}
                    onChange={(e) => setForm({ ...form, partyPhone: e.target.value })}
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
                    تاريخ النهاية *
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
                    نظام المحاسبة
                  </label>
                  <select
                    value={form.rateType}
                    onChange={(e) => setForm({ ...form, rateType: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                  >
                    <option value="DAILY">يومي</option>
                    <option value="WEEKLY">أسبوعي</option>
                    <option value="MONTHLY">شهري</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    إجمالي قيمة العقد (EGP)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.totalAmount}
                    onChange={(e) => setForm({ ...form, totalAmount: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    مبلغ التأمين (EGP)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.depositAmount}
                    onChange={(e) => setForm({ ...form, depositAmount: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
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
                  {saving ? 'جاري الحفظ...' : 'حفظ عقد التأجير'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
