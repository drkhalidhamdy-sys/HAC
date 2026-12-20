'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { PlusCircle, Search, RefreshCw, CheckCircle2, Trash2, X } from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';

interface ScheduleItem {
  id: string;
  deviceId: string | null;
  deviceName: string;
  vendorName: string | null;
  taskType: string;
  scheduledDate: string;
  completedDate: string | null;
  technicianName: string | null;
  cost: number;
  status: string;
  notes: string | null;
}

const TASK_TYPES: Record<string, string> = {
  PREVENTIVE: 'صيانة وقائية',
  CALIBRATION: 'معايرة فنية',
  CLEANING: 'تنظيف وتعقيم تقني',
  INSPECTION: 'فحص دوري',
};

const STATUS_META: Record<string, { label: string; tone: string; bar: string }> = {
  SCHEDULED: { label: 'مجدول', tone: 'text-sky-600', bar: 'bg-sky-500' },
  IN_PROGRESS: { label: 'قيد التنفيذ', tone: 'text-amber-600', bar: 'bg-amber-400' },
  COMPLETED: { label: 'مكتمل', tone: 'text-emerald-600', bar: 'bg-[#10b981]' },
  OVERDUE: { label: 'متأخر', tone: 'text-rose-600', bar: 'bg-rose-400' },
  CANCELLED: { label: 'ملغي', tone: 'text-slate-400', bar: 'bg-slate-300' },
};

function fmtMoney(v: number) {
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function EquipmentSchedulePage() {
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [devices, setDevices] = useState<{ id: string; name: string }[]>([]);
  const [vendors, setVendors] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    deviceId: '',
    deviceName: '',
    vendorId: '',
    vendorName: '',
    taskType: 'PREVENTIVE',
    scheduledDate: today,
    technicianName: '',
    cost: '',
    notes: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/equipment/schedule', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل جدول الصيانة');
      setSchedules(data.schedules || []);
      setDevices(data.devices || []);
      setVendors(data.vendors || []);
    } catch (e: any) {
      setError(e.message || 'تعذر تحميل الجدول');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schedules.filter((s) => {
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.deviceName.toLowerCase().includes(q) ||
        (s.vendorName || '').toLowerCase().includes(q) ||
        (s.technicianName || '').toLowerCase().includes(q)
      );
    });
  }, [schedules, search, statusFilter]);

  const totalCost = useMemo(
    () => schedules.reduce((sum, s) => sum + Number(s.cost || 0), 0),
    [schedules]
  );

  const filteredCost = useMemo(
    () => filtered.reduce((sum, s) => sum + Number(s.cost || 0), 0),
    [filtered]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/equipment/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ ...form, cost: Number(form.cost || 0) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر جدولة الموعد');
      setShowModal(false);
      setForm({
        deviceId: '',
        deviceName: '',
        vendorId: '',
        vendorName: '',
        taskType: 'PREVENTIVE',
        scheduledDate: today,
        technicianName: '',
        cost: '',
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
    const res = await fetch('/api/equipment/schedule', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) await loadData();
  };

  const handleDelete = async (id: string) => {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/equipment/schedule?id=${encodeURIComponent(id)}`, {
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
          <h1 className="text-xl font-bold text-slate-900">جدول الصيانة الدورية</h1>
          <p className="text-xs text-slate-500 mt-1">
            جدولة مواعيد الفحص والمعايرة الوقائية وتحديث موعد الصيانة القادم تلقائياً عند الإتمام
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
            جدولة صيانة دورية
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">مواعيد مجدولة / قيد التنفيذ</div>
          <div className="text-lg font-bold text-sky-600 mt-1 font-mono tabular-nums">
            {
              schedules.filter(
                (s) => s.status === 'SCHEDULED' || s.status === 'IN_PROGRESS'
              ).length
            }
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">صيانات مكتملة</div>
          <div className="text-lg font-bold text-emerald-600 mt-1 font-mono tabular-nums">
            {schedules.filter((s) => s.status === 'COMPLETED').length}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">إجمالي تكاليف الصيانة الدورية</div>
          <div
            className="text-lg font-bold text-slate-900 mt-1 font-mono tabular-nums"
            dir="ltr"
          >
            EGP {fmtMoney(totalCost)}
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
              placeholder="بحث بالجهاز أو الفني أو شركة الصيانة..."
              className="w-full border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex items-center gap-4 overflow-x-auto">
            {[
              { id: 'ALL', label: 'الكل' },
              { id: 'SCHEDULED', label: 'مجدول' },
              { id: 'IN_PROGRESS', label: 'قيد التنفيذ' },
              { id: 'COMPLETED', label: 'مكتمل' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusFilter(t.id)}
                className={`py-1 text-xs font-semibold border-b-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
                  statusFilter === t.id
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
              لا توجد مواعيد صيانة دورية مسجلة حالياً
            </div>
          ) : (
            <div className="space-y-5">
              {filtered.map((s) => {
                const meta = STATUS_META[s.status] || STATUS_META.SCHEDULED;
                const cost = Number(s.cost || 0);
                const pct =
                  filteredCost > 0 ? Math.round((cost / filteredCost) * 100) : 0;
                const barWidth =
                  s.status === 'COMPLETED'
                    ? 100
                    : s.status === 'IN_PROGRESS'
                      ? 55
                      : cost > 0
                        ? Math.max(pct, 10)
                        : 20;

                return (
                  <div
                    key={s.id}
                    className="group rounded-xl -mx-2 px-2 py-1.5 hover:bg-slate-50/80 transition"
                  >
                    <div className="flex items-baseline justify-between gap-4 mb-2">
                      <div className="min-w-0">
                        <div className="text-[15px] font-bold text-slate-900 truncate">
                          {s.deviceName}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-slate-600">
                            {TASK_TYPES[s.taskType] || s.taskType}
                          </span>
                          <span>·</span>
                          <span>الموعد: {s.scheduledDate}</span>
                          {s.completedDate && (
                            <>
                              <span>·</span>
                              <span className="text-emerald-600">
                                تم التنفيذ: {s.completedDate}
                              </span>
                            </>
                          )}
                          {s.vendorName && (
                            <>
                              <span>·</span>
                              <span>{s.vendorName}</span>
                            </>
                          )}
                          {s.technicianName && (
                            <>
                              <span>·</span>
                              <span>المهندس: {s.technicianName}</span>
                            </>
                          )}
                          <span>·</span>
                          <span className={`font-semibold ${meta.tone}`}>{meta.label}</span>
                          <span>·</span>
                          {s.status !== 'COMPLETED' && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(s.id, 'COMPLETED')}
                              className="text-emerald-600 hover:text-emerald-700 font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" /> تأكيد الإتمام
                            </button>
                          )}
                          {confirmDeleteId === s.id ? (
                            <span className="inline-flex items-center gap-1.5 text-rose-600 font-semibold">
                              <button
                                type="button"
                                onClick={() => handleDelete(s.id)}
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
                              onClick={() => setConfirmDeleteId(s.id)}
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
              <h2 className="text-base font-bold text-slate-900">جدولة صيانة دورية جديدة</h2>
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
                <div className="sm:col-span-2">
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
                    نوع الصيانة
                  </label>
                  <select
                    value={form.taskType}
                    onChange={(e) => setForm({ ...form, taskType: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                  >
                    <option value="PREVENTIVE">صيانة وقائية</option>
                    <option value="CALIBRATION">معايرة فنية</option>
                    <option value="CLEANING">تنظيف وتعقيم تقني</option>
                    <option value="INSPECTION">فحص دوري</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    التاريخ المجدول *
                  </label>
                  <input
                    required
                    type="date"
                    value={form.scheduledDate}
                    onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    شركة الصيانة
                  </label>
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
                    <option value="">— غير محدد —</option>
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    المهندس المسؤول
                  </label>
                  <input
                    value={form.technicianName}
                    onChange={(e) => setForm({ ...form, technicianName: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    التكلفة المتوقعة (EGP)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.cost}
                    onChange={(e) => setForm({ ...form, cost: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ملاحظات الفحص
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
                  {saving ? 'جاري الحفظ...' : 'حفظ الموعد'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
