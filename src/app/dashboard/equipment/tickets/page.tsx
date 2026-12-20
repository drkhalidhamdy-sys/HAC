'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { PlusCircle, Search, RefreshCw, CheckCircle2, Trash2, X } from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';

interface TicketItem {
  id: string;
  ticketNumber: string;
  deviceId: string | null;
  deviceName: string;
  vendorName: string | null;
  title: string;
  description: string | null;
  priority: string;
  status: string;
  reportedByName: string | null;
  assignedTechnician: string | null;
  repairCost: number;
  downtimeHours: number;
  resolutionNotes: string | null;
  createdAt: string;
}

const PRIORITY_META: Record<string, { label: string; tone: string }> = {
  URGENT: { label: 'عاجل جداً', tone: 'text-rose-600' },
  HIGH: { label: 'مرتفع', tone: 'text-amber-600' },
  MEDIUM: { label: 'متوسط', tone: 'text-sky-600' },
  LOW: { label: 'منخفض', tone: 'text-slate-500' },
};

const STATUS_META: Record<string, { label: string; tone: string; bar: string }> = {
  OPEN: { label: 'مفتوح', tone: 'text-rose-600', bar: 'bg-rose-400' },
  IN_PROGRESS: { label: 'قيد الإصلاح', tone: 'text-amber-600', bar: 'bg-amber-400' },
  WAITING_PARTS: { label: 'بانتظار قطع غيار', tone: 'text-orange-600', bar: 'bg-orange-400' },
  RESOLVED: { label: 'تم الإصلاح', tone: 'text-emerald-600', bar: 'bg-[#10b981]' },
  CLOSED: { label: 'مغلق', tone: 'text-slate-500', bar: 'bg-slate-400' },
};

function fmtMoney(v: number) {
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function EquipmentTicketsPage() {
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [devices, setDevices] = useState<{ id: string; name: string }[]>([]);
  const [vendors, setVendors] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showModal, setShowModal] = useState(false);
  const [resolveTarget, setResolveTarget] = useState<TicketItem | null>(null);
  const [resolveForm, setResolveForm] = useState({
    repairCost: '',
    downtimeHours: '',
    assignedTechnician: '',
    resolutionNotes: '',
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState({
    deviceId: '',
    deviceName: '',
    vendorId: '',
    vendorName: '',
    title: '',
    description: '',
    priority: 'HIGH',
    assignedTechnician: '',
    markDeviceOutOfService: true,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/equipment/tickets', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل بلاغات الأعطال');
      setTickets(data.tickets || []);
      setDevices(data.devices || []);
      setVendors(data.vendors || []);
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
    return tickets.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.deviceName.toLowerCase().includes(q) ||
        t.ticketNumber.toLowerCase().includes(q) ||
        (t.assignedTechnician || '').toLowerCase().includes(q)
      );
    });
  }, [tickets, search, statusFilter]);

  const totalRepairCost = useMemo(
    () => tickets.reduce((s, t) => s + Number(t.repairCost || 0), 0),
    [tickets]
  );

  const filteredCost = useMemo(
    () => filtered.reduce((s, t) => s + Number(t.repairCost || 0), 0),
    [filtered]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/equipment/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تسجيل بلاغ العطل');
      setShowModal(false);
      setForm({
        deviceId: '',
        deviceName: '',
        vendorId: '',
        vendorName: '',
        title: '',
        description: '',
        priority: 'HIGH',
        assignedTechnician: '',
        markDeviceOutOfService: true,
      });
      await loadData();
    } catch (e: any) {
      setFormError(e.message || 'تعذر التسجيل');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (id: string, status: string) => {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/equipment/tickets', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) await loadData();
  };

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolveTarget) return;
    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/equipment/tickets', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          id: resolveTarget.id,
          status: 'RESOLVED',
          repairCost: Number(resolveForm.repairCost || 0),
          downtimeHours: Number(resolveForm.downtimeHours || 0),
          assignedTechnician: resolveForm.assignedTechnician,
          resolutionNotes: resolveForm.resolutionNotes,
        }),
      });
      if (res.ok) {
        setResolveTarget(null);
        await loadData();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/equipment/tickets?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    if (res.ok) {
      setConfirmDeleteId(null);
      await loadData();
    }
  };

  const openCount = tickets.filter(
    (t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS' || t.status === 'WAITING_PARTS'
  ).length;

  return (
    <div className="p-5 sm:p-8 max-w-6xl mx-auto w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">بلاغات الأعطال</h1>
          <p className="text-xs text-slate-500 mt-1">
            تسجيل ومتابعة أعطال الأجهزة الطبية وتكاليف الإصلاح وساعات التوقف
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
            بلاغ عطل جديد
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">بلاغات مفتوحة / قيد الإصلاح</div>
          <div className="text-lg font-bold text-rose-600 mt-1 font-mono tabular-nums">
            {openCount}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">بلاغات تم إصلاحها</div>
          <div className="text-lg font-bold text-emerald-600 mt-1 font-mono tabular-nums">
            {tickets.filter((t) => t.status === 'RESOLVED' || t.status === 'CLOSED').length}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">إجمالي تكاليف الإصلاح</div>
          <div
            className="text-lg font-bold text-slate-900 mt-1 font-mono tabular-nums"
            dir="ltr"
          >
            EGP {fmtMoney(totalRepairCost)}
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
              placeholder="بحث برقم البلاغ أو الجهاز أو الوصف..."
              className="w-full border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex items-center gap-4 overflow-x-auto">
            {[
              { id: 'ALL', label: 'الكل' },
              { id: 'OPEN', label: 'مفتوح' },
              { id: 'IN_PROGRESS', label: 'قيد الإصلاح' },
              { id: 'WAITING_PARTS', label: 'بانتظار قطع' },
              { id: 'RESOLVED', label: 'تم الإصلاح' },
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
              لا توجد بلاغات أعطال مسجلة حالياً
            </div>
          ) : (
            <div className="space-y-5">
              {filtered.map((t) => {
                const st = STATUS_META[t.status] || STATUS_META.OPEN;
                const pr = PRIORITY_META[t.priority] || PRIORITY_META.MEDIUM;
                const cost = Number(t.repairCost || 0);
                const pct =
                  filteredCost > 0 ? Math.round((cost / filteredCost) * 100) : 0;
                const barWidth =
                  t.status === 'RESOLVED' || t.status === 'CLOSED'
                    ? 100
                    : t.status === 'IN_PROGRESS'
                      ? 55
                      : 25;

                return (
                  <div
                    key={t.id}
                    className="group rounded-xl -mx-2 px-2 py-1.5 hover:bg-slate-50/80 transition"
                  >
                    <div className="flex items-baseline justify-between gap-4 mb-2">
                      <div className="min-w-0">
                        <div className="text-[15px] font-bold text-slate-900 truncate">
                          {t.deviceName} — <span className="font-semibold text-slate-700">{t.title}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono text-slate-500">{t.ticketNumber}</span>
                          <span>·</span>
                          <span className={`font-semibold ${pr.tone}`}>أولوية: {pr.label}</span>
                          <span>·</span>
                          <select
                            value={t.status}
                            onChange={(e) => handleQuickStatus(t.id, e.target.value)}
                            className={`text-[11px] font-semibold bg-transparent outline-none cursor-pointer ${st.tone}`}
                          >
                            <option value="OPEN">مفتوح</option>
                            <option value="IN_PROGRESS">قيد الإصلاح</option>
                            <option value="WAITING_PARTS">بانتظار قطع غيار</option>
                            <option value="RESOLVED">تم الإصلاح</option>
                            <option value="CLOSED">مغلق</option>
                          </select>
                          {t.assignedTechnician && (
                            <>
                              <span>·</span>
                              <span>المهندس: {t.assignedTechnician}</span>
                            </>
                          )}
                          {t.downtimeHours > 0 && (
                            <>
                              <span>·</span>
                              <span>توقف {t.downtimeHours} ساعة</span>
                            </>
                          )}
                          <span>·</span>
                          {t.status !== 'RESOLVED' && t.status !== 'CLOSED' && (
                            <button
                              type="button"
                              onClick={() => {
                                setResolveTarget(t);
                                setResolveForm({
                                  repairCost: String(t.repairCost || ''),
                                  downtimeHours: String(t.downtimeHours || ''),
                                  assignedTechnician: t.assignedTechnician || '',
                                  resolutionNotes: t.resolutionNotes || '',
                                });
                              }}
                              className="text-emerald-600 hover:text-emerald-700 font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" /> إغلاق وتكلفة الإصلاح
                            </button>
                          )}
                          {confirmDeleteId === t.id ? (
                            <span className="inline-flex items-center gap-1.5 text-rose-600 font-semibold">
                              <button
                                type="button"
                                onClick={() => handleDelete(t.id)}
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
                              onClick={() => setConfirmDeleteId(t.id)}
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

      {/* نافذة تسجيل بلاغ جديد */}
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
              <h2 className="text-base font-bold text-slate-900">تسجيل بلاغ عطل جديد</h2>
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
                  عنوان العطل *
                </label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="مثال: توقف شاشة العرض / انخفاض طاقة الليزر"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الأولوية
                  </label>
                  <select
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                  >
                    <option value="URGENT">عاجل جداً</option>
                    <option value="HIGH">مرتفع</option>
                    <option value="MEDIUM">متوسط</option>
                    <option value="LOW">منخفض</option>
                  </select>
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
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  تفاصيل العطل
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.markDeviceOutOfService}
                  onChange={(e) =>
                    setForm({ ...form, markDeviceOutOfService: e.target.checked })
                  }
                  className="rounded border-slate-300"
                />
                تحويل حالة الجهاز تلقائياً إلى «تحت الصيانة»
              </label>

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
                  {saving ? 'جاري التسجيل...' : 'تسجيل البلاغ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* نافذة إغلاق البلاغ وتسجيل التكلفة */}
      {resolveTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setResolveTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900">
              تأكيد إصلاح: {resolveTarget.deviceName}
            </h3>
            <form onSubmit={handleResolveSubmit} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    تكلفة الإصلاح (EGP)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={resolveForm.repairCost}
                    onChange={(e) =>
                      setResolveForm({ ...resolveForm, repairCost: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    ساعات التوقف
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={resolveForm.downtimeHours}
                    onChange={(e) =>
                      setResolveForm({ ...resolveForm, downtimeHours: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  المهندس المنفذ
                </label>
                <input
                  value={resolveForm.assignedTechnician}
                  onChange={(e) =>
                    setResolveForm({ ...resolveForm, assignedTechnician: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  تقرير الإصلاح وقطع الغيار
                </label>
                <textarea
                  rows={2}
                  value={resolveForm.resolutionNotes}
                  onChange={(e) =>
                    setResolveForm({ ...resolveForm, resolutionNotes: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResolveTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'جاري الحفظ...' : 'تأكيد الإصلاح وإعادة التشغيل'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
