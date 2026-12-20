'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  PlusCircle,
  Search,
  RefreshCw,
  Edit3,
  Trash2,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';

interface DeviceItem {
  id: string;
  code: string;
  name: string;
  brand: string | null;
  model: string | null;
  serialNumber: string | null;
  category: string;
  roomLocation: string;
  vendorId: string | null;
  vendorName?: string | null;
  purchaseDate: string | null;
  purchaseCost: number;
  warrantyExpiry: string | null;
  nextMaintenanceDate: string | null;
  maintenanceCycleDays: number;
  status: string;
  notes: string | null;
}

interface VendorOption {
  id: string;
  name: string;
}

const CATEGORIES = [
  'أجهزة تصوير وأشعة',
  'أجهزة ليزر وتجميل',
  'أجهزة أسنان',
  'أجهزة مختبر وتحاليل',
  'أجهزة تعقيم',
  'أجهزة طوارئ ومراقبة',
  'أجهزة طبية عامة',
];

const STATUS_META: Record<string, { label: string; tone: string; bar: string }> = {
  ACTIVE: { label: 'يعمل بكفاءة', tone: 'text-emerald-600', bar: 'bg-[#10b981]' },
  MAINTENANCE: { label: 'تحت الصيانة', tone: 'text-amber-600', bar: 'bg-amber-400' },
  OUT_OF_SERVICE: { label: 'متوقف عن العمل', tone: 'text-rose-600', bar: 'bg-rose-400' },
  RETIRED: { label: 'خارج الخدمة', tone: 'text-slate-400', bar: 'bg-slate-300' },
};

const EMPTY_FORM = {
  id: '',
  code: '',
  name: '',
  brand: '',
  model: '',
  serialNumber: '',
  category: 'أجهزة طبية عامة',
  roomLocation: '',
  vendorId: '',
  purchaseDate: new Date().toISOString().slice(0, 10),
  purchaseCost: '',
  warrantyExpiry: '',
  nextMaintenanceDate: '',
  maintenanceCycleDays: '90',
  status: 'ACTIVE',
  notes: '',
};

function fmtMoney(v: number) {
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function EquipmentDevicesPage() {
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [vendors, setVendors] = useState<VendorOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/equipment/devices', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل الأجهزة');
      setDevices(data.devices || []);
      setVendors(data.vendors || []);
    } catch (e: any) {
      setError(e.message || 'حدث خطأ أثناء تحميل الأجهزة');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return devices.filter((d) => {
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q) ||
        (d.serialNumber || '').toLowerCase().includes(q) ||
        d.roomLocation.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q)
      );
    });
  }, [devices, search, statusFilter]);

  const totalCost = useMemo(
    () => devices.reduce((s, d) => s + Number(d.purchaseCost || 0), 0),
    [devices]
  );

  const filteredCost = useMemo(
    () => filtered.reduce((s, d) => s + Number(d.purchaseCost || 0), 0),
    [filtered]
  );

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setFormError('');
    setShowModal(true);
  };

  const openEdit = (d: DeviceItem) => {
    setForm({
      id: d.id,
      code: d.code,
      name: d.name,
      brand: d.brand || '',
      model: d.model || '',
      serialNumber: d.serialNumber || '',
      category: d.category,
      roomLocation: d.roomLocation,
      vendorId: d.vendorId || '',
      purchaseDate: d.purchaseDate || '',
      purchaseCost: d.purchaseCost ? String(d.purchaseCost) : '',
      warrantyExpiry: d.warrantyExpiry || '',
      nextMaintenanceDate: d.nextMaintenanceDate || '',
      maintenanceCycleDays: String(d.maintenanceCycleDays || 90),
      status: d.status,
      notes: d.notes || '',
    });
    setFormError('');
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const headers = await getAuthHeaders();
      const method = form.id ? 'PATCH' : 'POST';
      const res = await fetch('/api/equipment/devices', {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          ...form,
          purchaseCost: Number(form.purchaseCost || 0),
          maintenanceCycleDays: Number(form.maintenanceCycleDays || 90),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ الجهاز');
      setShowModal(false);
      await loadData();
    } catch (e: any) {
      setFormError(e.message || 'حدث خطأ أثناء الحفظ');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusQuickChange = async (id: string, status: string) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/equipment/devices', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ id, status }),
      });
      if (res.ok) await loadData();
    } catch {
      // handled silently
    }
  };

  const handleArchive = async (id: string) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/equipment/devices?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      if (res.ok) {
        setConfirmDeleteId(null);
        await loadData();
      }
    } catch {
      // ignore
    }
  };

  const activeCount = devices.filter((d) => d.status === 'ACTIVE').length;
  const maintenanceCount = devices.filter(
    (d) => d.status === 'MAINTENANCE' || d.status === 'OUT_OF_SERVICE'
  ).length;

  return (
    <div className="p-5 sm:p-8 max-w-6xl mx-auto w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">الأجهزة الطبية</h1>
          <p className="text-xs text-slate-500 mt-1">
            قاعدة بيانات الأجهزة الطبية، مواقع الغرف، وحالة التشغيل ومواعيد الصيانة
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="p-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition cursor-pointer"
            title="تحديث"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <PlusCircle className="w-4 h-4" />
            إضافة جهاز طبي
          </button>
        </div>
      </div>

      {/* مؤشرات سريعة */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">إجمالي الأجهزة</div>
          <div className="text-lg font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {devices.length}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">تعمل بكفاءة</div>
          <div className="text-lg font-bold text-emerald-600 mt-1 font-mono tabular-nums">
            {activeCount}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">تحت الصيانة / متوقفة</div>
          <div className="text-lg font-bold text-amber-600 mt-1 font-mono tabular-nums">
            {maintenanceCount}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">القيمة الإجمالية</div>
          <div
            className="text-lg font-bold text-slate-900 mt-1 font-mono tabular-nums"
            dir="ltr"
          >
            EGP {fmtMoney(totalCost)}
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs font-medium">
          {error}
        </div>
      )}

      {/* البطاقة الرئيسية */}
      <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden">
        <div className="px-5 sm:px-7 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم الجهاز أو الكود أو الغرفة أو السيريال..."
              className="w-full border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs text-slate-700 outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex items-center gap-4 overflow-x-auto">
            {[
              { id: 'ALL', label: 'الكل' },
              { id: 'ACTIVE', label: 'يعمل' },
              { id: 'MAINTENANCE', label: 'تحت الصيانة' },
              { id: 'OUT_OF_SERVICE', label: 'متوقف' },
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
            <div className="py-12 text-center text-xs text-slate-400">
              جاري تحميل سجل الأجهزة الطبية...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <p className="text-sm text-slate-500 font-medium">
                لا توجد أجهزة طبية مسجلة مطابقة للبحث
              </p>
              <button
                type="button"
                onClick={openCreate}
                className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer"
              >
                + تسجيل أول جهاز طبي الآن
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {filtered.map((d) => {
                const meta = STATUS_META[d.status] || STATUS_META.ACTIVE;
                const cost = Number(d.purchaseCost || 0);
                const pct =
                  filteredCost > 0 ? Math.round((cost / filteredCost) * 100) : 0;
                const barWidth =
                  cost > 0 ? Math.min(100, Math.max(pct, 1.5)) : d.status === 'ACTIVE' ? 100 : 30;

                return (
                  <div
                    key={d.id}
                    className="group rounded-xl -mx-2 px-2 py-1.5 hover:bg-slate-50/80 transition"
                  >
                    <div className="flex items-baseline justify-between gap-4 mb-2">
                      <div className="min-w-0">
                        <div className="text-[15px] font-bold text-slate-900 truncate">
                          {d.name}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono text-slate-500">{d.code}</span>
                          <span>·</span>
                          <span className="text-slate-600">{d.roomLocation}</span>
                          <span>·</span>
                          <span>{d.category}</span>
                          {d.serialNumber && (
                            <>
                              <span>·</span>
                              <span className="font-mono">SN: {d.serialNumber}</span>
                            </>
                          )}
                          {d.nextMaintenanceDate && (
                            <>
                              <span>·</span>
                              <span>الصيانة القادمة: {d.nextMaintenanceDate}</span>
                            </>
                          )}
                          <span>·</span>
                          <span className={`font-semibold ${meta.tone}`}>{meta.label}</span>

                          <span className="inline-flex items-center gap-2 mr-1">
                            <span>·</span>
                            <select
                              value={d.status}
                              onChange={(e) => handleStatusQuickChange(d.id, e.target.value)}
                              className="text-[11px] text-slate-600 bg-transparent border-b border-slate-200 outline-none cursor-pointer"
                            >
                              <option value="ACTIVE">يعمل بكفاءة</option>
                              <option value="MAINTENANCE">تحت الصيانة</option>
                              <option value="OUT_OF_SERVICE">متوقف</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => openEdit(d)}
                              className="text-slate-500 hover:text-slate-900 inline-flex items-center gap-0.5 cursor-pointer"
                              title="تعديل"
                            >
                              <Edit3 className="w-3 h-3" /> تعديل
                            </button>
                            {confirmDeleteId === d.id ? (
                              <span className="inline-flex items-center gap-1.5 text-rose-600 font-semibold">
                                <button
                                  type="button"
                                  onClick={() => handleArchive(d.id)}
                                  className="underline cursor-pointer"
                                >
                                  تأكيد الأرشفة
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
                                onClick={() => setConfirmDeleteId(d.id)}
                                className="text-rose-500 hover:text-rose-700 inline-flex items-center gap-0.5 cursor-pointer"
                                title="أرشفة"
                              >
                                <Trash2 className="w-3 h-3" /> حذف
                              </button>
                            )}
                          </span>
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

      {/* نافذة إضافة / تعديل جهاز */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {form.id ? 'تعديل بيانات الجهاز الطبي' : 'تسجيل جهاز طبي جديد'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="bg-rose-50 text-rose-700 p-3 rounded-xl text-xs font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    اسم الجهاز الطبي *
                  </label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="مثال: جهاز سونار رباعي الأبعاد Mindray DC-80"
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    كود الجهاز (اختياري)
                  </label>
                  <input
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="يُنشأ تلقائياً إن تُرك فارغاً"
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الرقم التسلسلي (Serial)
                  </label>
                  <input
                    value={form.serialNumber}
                    onChange={(e) => setForm({ ...form, serialNumber: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الشركة المصنّعة / الموديل
                  </label>
                  <input
                    value={form.brand}
                    onChange={(e) => setForm({ ...form, brand: e.target.value })}
                    placeholder="مثال: Mindray / Candela"
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    التصنيف
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-emerald-500"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الموقع / الغرفة *
                  </label>
                  <input
                    required
                    value={form.roomLocation}
                    onChange={(e) => setForm({ ...form, roomLocation: e.target.value })}
                    placeholder="مثال: غرفة 102 - النساء والتوليد"
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    شركة الصيانة المعتمدة
                  </label>
                  <select
                    value={form.vendorId}
                    onChange={(e) => setForm({ ...form, vendorId: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-emerald-500"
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
                    تكلفة الشراء (EGP)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.purchaseCost}
                    onChange={(e) => setForm({ ...form, purchaseCost: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    تاريخ الشراء
                  </label>
                  <input
                    type="date"
                    value={form.purchaseDate}
                    onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    انتهاء الضمان
                  </label>
                  <input
                    type="date"
                    value={form.warrantyExpiry}
                    onChange={(e) => setForm({ ...form, warrantyExpiry: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    موعد الصيانة الدورية القادم
                  </label>
                  <input
                    type="date"
                    value={form.nextMaintenanceDate}
                    onChange={(e) =>
                      setForm({ ...form, nextMaintenanceDate: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    دورية الصيانة (بالأيام)
                  </label>
                  <input
                    type="number"
                    min="7"
                    value={form.maintenanceCycleDays}
                    onChange={(e) =>
                      setForm({ ...form, maintenanceCycleDays: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الحالة التشغيلية
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-emerald-500"
                  >
                    <option value="ACTIVE">يعمل بكفاءة</option>
                    <option value="MAINTENANCE">تحت الصيانة</option>
                    <option value="OUT_OF_SERVICE">متوقف عن العمل</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    ملاحظات فنية
                  </label>
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-emerald-500"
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
                  {saving ? 'جاري الحفظ...' : form.id ? 'حفظ التعديلات' : 'حفظ الجهاز'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
