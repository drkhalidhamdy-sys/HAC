'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Biohazard,
  Plus,
  RefreshCw,
  Search,
  Pencil,
  Trash2,
  X,
  FileText,
  Truck,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';

interface WasteRecord {
  id: string;
  recordKind: string; // MANIFEST | CONTRACT
  manifestNumber: string;
  contractorName: string;
  contractNumber: string | null;
  pickupDate: string;
  expiryDate: string | null;
  wasteCategory: string;
  weightKg: number;
  bagsCount: number;
  cost: number;
  handedOverBy: string | null;
  receivedByDriver: string | null;
  vehiclePlate: string | null;
  status: string;
  daysUntilExpiry: number | null;
  notes: string | null;
}

const WASTE_CATEGORIES: Record<string, string> = {
  INFECTIOUS: 'نفايات معدية (أكياس حمراء)',
  SHARPS: 'أدوات حادة وإبر (صناديق الأمان)',
  PHARMACEUTICAL: 'مخلفات دوائية منتهية',
  CHEMICAL: 'مخلفات كيميائية ومعامل',
  PATHOLOGICAL: 'مخلفات باثولوجية وأنسجة',
};

const STATUS_META: Record<string, { label: string; textClass: string }> = {
  HANDED_OVER: { label: 'تم التسليم للمندوب', textClass: 'text-sky-700' },
  VERIFIED: { label: 'موثّق بإيصال المحرقة', textClass: 'text-emerald-700' },
  ACTIVE_CONTRACT: { label: 'عقد ساري', textClass: 'text-emerald-700' },
  EXPIRED_CONTRACT: { label: 'عقد منتهي', textClass: 'text-rose-700' },
};

function fmtMoney(v: number) {
  return Number(v || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function MedicalWastePage() {
  const [records, setRecords] = useState<WasteRecord[]>([]);
  const [staffNames, setStaffNames] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'MANIFEST' | 'CONTRACT'>('MANIFEST');
  const [search, setSearch] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const nextYear = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);

  const makeEmptyForm = (kind: 'MANIFEST' | 'CONTRACT') => ({
    recordKind: kind,
    manifestNumber: '',
    contractorName: '',
    contractNumber: '',
    pickupDate: today,
    expiryDate: kind === 'CONTRACT' ? nextYear : '',
    wasteCategory: 'INFECTIOUS',
    weightKg: '',
    bagsCount: '',
    cost: '',
    handedOverBy: '',
    receivedByDriver: '',
    vehiclePlate: '',
    status: kind === 'CONTRACT' ? 'ACTIVE_CONTRACT' : 'HANDED_OVER',
    notes: '',
  });

  const [form, setForm] = useState(makeEmptyForm('MANIFEST'));

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/government/medical-waste', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل سجلات النفايات الطبية');
      setRecords(data.records || []);
      setStaffNames(data.staffNames || []);
    } catch (e: any) {
      setError(e.message || 'تعذر تحميل البيانات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAnyAuthStateChanged((u) => {
      if (u) loadData();
    });
    return () => unsub();
  }, [loadData]);

  const manifests = useMemo(() => records.filter((r) => r.recordKind === 'MANIFEST'), [records]);
  const contracts = useMemo(() => records.filter((r) => r.recordKind === 'CONTRACT'), [records]);

  const stats = useMemo(() => {
    const totalWeight = manifests.reduce((s, r) => s + Number(r.weightKg || 0), 0);
    const totalBags = manifests.reduce((s, r) => s + Number(r.bagsCount || 0), 0);
    const totalCost = records.reduce((s, r) => s + Number(r.cost || 0), 0);
    const activeContracts = contracts.filter(
      (c) => c.status === 'ACTIVE_CONTRACT' && (c.daysUntilExpiry === null || c.daysUntilExpiry >= 0)
    ).length;
    return {
      manifestCount: manifests.length,
      totalWeight,
      totalBags,
      totalCost,
      activeContracts,
    };
  }, [records, manifests, contracts]);

  const filtered = useMemo(() => {
    const list = activeTab === 'MANIFEST' ? manifests : contracts;
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (r) =>
        r.manifestNumber.toLowerCase().includes(q) ||
        r.contractorName.toLowerCase().includes(q) ||
        (r.contractNumber || '').toLowerCase().includes(q) ||
        (r.handedOverBy || '').toLowerCase().includes(q) ||
        (r.receivedByDriver || '').toLowerCase().includes(q)
    );
  }, [activeTab, manifests, contracts, search]);

  const openCreateModal = (kind: 'MANIFEST' | 'CONTRACT') => {
    setEditingId(null);
    const activeContract = contracts[0];
    const base = makeEmptyForm(kind);
    if (kind === 'MANIFEST' && activeContract) {
      base.contractorName = activeContract.contractorName;
      base.contractNumber = activeContract.contractNumber || activeContract.manifestNumber;
    }
    setForm(base);
    setFormError('');
    setShowModal(true);
  };

  const openEditModal = (r: WasteRecord) => {
    setEditingId(r.id);
    setForm({
      recordKind: r.recordKind as 'MANIFEST' | 'CONTRACT',
      manifestNumber: r.manifestNumber,
      contractorName: r.contractorName,
      contractNumber: r.contractNumber || '',
      pickupDate: r.pickupDate,
      expiryDate: r.expiryDate || '',
      wasteCategory: r.wasteCategory,
      weightKg: r.weightKg ? String(r.weightKg) : '',
      bagsCount: r.bagsCount ? String(r.bagsCount) : '',
      cost: r.cost ? String(r.cost) : '',
      handedOverBy: r.handedOverBy || '',
      receivedByDriver: r.receivedByDriver || '',
      vehiclePlate: r.vehiclePlate || '',
      status: r.status,
      notes: r.notes || '',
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
      const method = editingId ? 'PATCH' : 'POST';
      const payload = editingId ? { id: editingId, ...form } : form;
      const res = await fetch('/api/government/medical-waste', {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ السجل');
      setShowModal(false);
      await loadData();
    } catch (e: any) {
      setFormError(e.message || 'حدث خطأ');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/government/medical-waste?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    if (res.ok) {
      setConfirmDeleteId(null);
      await loadData();
    }
  };

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">النفايات الطبية (سجلات الاستلام)</h1>
          <p className="text-xs text-slate-500 mt-1">
            عقود المحرقة والتخلص الآمن وسجلات الاستلام الدورية للأكياس الحمراء وصناديق الأمان بأوزانها وتوقيعات التسليم
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="p-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => openCreateModal('CONTRACT')}
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileText className="w-4 h-4 text-teal-600" />
            إضافة عقد محرقة
          </button>
          <button
            type="button"
            onClick={() => openCreateModal('MANIFEST')}
            className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            تسجيل إذن تسليم نفايات
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">إجمالي أذون التسليم</div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {stats.manifestCount}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">إجمالي الأوزان المسلّمة</div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {stats.totalWeight.toFixed(1)} <span className="text-xs font-medium text-slate-500">كجم</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            {stats.totalBags} كيس / صندوق أمان
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">عقود التخلص السارية</div>
          <div className="text-xl font-bold text-emerald-600 mt-1 tabular-nums">
            {stats.activeContracts}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">إجمالي التكلفة المسجلة</div>
          <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums" dir="ltr">
            EGP {fmtMoney(stats.totalCost)}
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('MANIFEST')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'MANIFEST'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              سجلات الاستلام الدورية ({manifests.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('CONTRACT')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'CONTRACT'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              عقود المحرقة والتخلص ({contracts.length})
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث برقم الإذن، جهة التخلص، المندوب..."
              className="w-full border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="py-14 text-center text-xs text-slate-400">
              جاري تحميل سجلات النفايات الطبية...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-3">
              <Biohazard className="w-9 h-9 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-slate-700">
                {activeTab === 'MANIFEST'
                  ? 'لا توجد أذون تسليم نفايات مسجلة بعد'
                  : 'لا توجد عقود تخلص من النفايات الطبية مسجلة بعد'}
              </div>
              <p className="text-xs text-slate-500">
                توثيق أذون تسليم النفايات الخطرة وعقد المحرقة ضروري للتفتيش الدوري لوزارة الصحة والبيئة.
              </p>
              <button
                type="button"
                onClick={() => openCreateModal(activeTab)}
                className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {activeTab === 'MANIFEST' ? 'تسجيل أول إذن تسليم' : 'إضافة عقد محرقة'}
              </button>
            </div>
          ) : activeTab === 'MANIFEST' ? (
            <table className="w-full text-right border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                <tr>
                  <th className="px-4 py-3">رقم الإذن والتاريخ</th>
                  <th className="px-4 py-3">جهة التخلص / المحرقة</th>
                  <th className="px-4 py-3">التصنيف والكمية</th>
                  <th className="px-4 py-3">المسلّم / المستلم</th>
                  <th className="px-4 py-3">الحالة</th>
                  <th className="px-4 py-3 text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((r) => {
                  const meta = STATUS_META[r.status] || STATUS_META.HANDED_OVER;
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-slate-900">{r.manifestNumber}</div>
                        <div className="text-[11px] text-slate-500 tabular-nums">{r.pickupDate}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-800">{r.contractorName}</div>
                        {r.contractNumber && (
                          <div className="text-[11px] text-slate-500 font-mono">
                            عقد: {r.contractNumber}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-slate-800">
                          {WASTE_CATEGORIES[r.wasteCategory] || r.wasteCategory}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {r.weightKg} كجم · {r.bagsCount} كيس/صندوق
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-slate-700">المسلّم: {r.handedOverBy || '—'}</div>
                        <div className="text-[11px] text-slate-500">
                          المندوب: {r.receivedByDriver || '—'}
                          {r.vehiclePlate ? ` · لوحة ${r.vehiclePlate}` : ''}
                        </div>
                      </td>
                      <td className={`px-4 py-3 font-bold ${meta.textClass}`}>{meta.label}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(r)}
                            className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            تعديل
                          </button>
                          <span className="text-slate-300">|</span>
                          {confirmDeleteId === r.id ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDelete(r.id)}
                                className="text-rose-700 font-bold underline cursor-pointer"
                              >
                                تأكيد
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
                              className="text-rose-600 hover:text-rose-800 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              حذف
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-right border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                <tr>
                  <th className="px-4 py-3">رقم العقد</th>
                  <th className="px-4 py-3">جهة المحرقة / التعاقد</th>
                  <th className="px-4 py-3">تاريخ البداية ← الانتهاء</th>
                  <th className="px-4 py-3">قيمة العقد</th>
                  <th className="px-4 py-3">الحالة</th>
                  <th className="px-4 py-3 text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((c) => {
                  const isExpired = c.daysUntilExpiry !== null && c.daysUntilExpiry < 0;
                  const tone = isExpired
                    ? 'text-rose-700'
                    : c.daysUntilExpiry !== null && c.daysUntilExpiry <= 30
                    ? 'text-amber-700'
                    : 'text-emerald-700';
                  const statusLabel = isExpired
                    ? 'عقد منتهي'
                    : c.daysUntilExpiry !== null && c.daysUntilExpiry <= 30
                    ? 'قرب انتهاء العقد'
                    : 'عقد ساري';
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">
                        {c.contractNumber || c.manifestNumber}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-800">{c.contractorName}</td>
                      <td className="px-4 py-3 tabular-nums">
                        <div>
                          {c.pickupDate} → {c.expiryDate || '—'}
                        </div>
                        {c.daysUntilExpiry !== null && (
                          <div className={`text-[11px] ${tone}`}>
                            {c.daysUntilExpiry < 0
                              ? `منتهي منذ ${Math.abs(c.daysUntilExpiry)} يوم`
                              : `متبقي ${c.daysUntilExpiry} يوم`}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-800" dir="ltr">
                        EGP {fmtMoney(c.cost)}
                      </td>
                      <td className={`px-4 py-3 font-bold ${tone}`}>{statusLabel}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(c)}
                            className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            تعديل
                          </button>
                          <span className="text-slate-300">|</span>
                          {confirmDeleteId === c.id ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDelete(c.id)}
                                className="text-rose-700 font-bold underline cursor-pointer"
                              >
                                تأكيد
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
                              className="text-rose-600 hover:text-rose-800 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              حذف
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {editingId
                  ? 'تعديل سجل النفايات الطبية'
                  : form.recordKind === 'CONTRACT'
                  ? 'إضافة عقد محرقة / تخلص من النفايات'
                  : 'تسجيل إذن تسليم نفايات طبية'}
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
              <div className="bg-rose-50 border border-rose-200 text-rose-700 px-3 py-2.5 rounded-xl text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    اسم جهة التخلص / المحرقة / مديرية الصحة *
                  </label>
                  <input
                    required
                    value={form.contractorName}
                    onChange={(e) => setForm({ ...form, contractorName: e.target.value })}
                    placeholder="مثال: وحدة التخلص الآمن من النفايات — مديرية الصحة"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {form.recordKind === 'CONTRACT' ? 'رقم العقد' : 'رقم إيصال / إذن التسليم'}
                  </label>
                  <input
                    value={form.manifestNumber}
                    onChange={(e) => setForm({ ...form, manifestNumber: e.target.value })}
                    placeholder="يُنشأ تلقائياً إذا تُرك فارغاً"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {form.recordKind === 'CONTRACT' ? 'تاريخ بداية العقد *' : 'تاريخ التسليم *'}
                  </label>
                  <input
                    required
                    type="date"
                    value={form.pickupDate}
                    onChange={(e) => setForm({ ...form, pickupDate: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                {form.recordKind === 'CONTRACT' ? (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        تاريخ انتهاء العقد *
                      </label>
                      <input
                        required
                        type="date"
                        value={form.expiryDate}
                        onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        قيمة العقد السنوي (EGP)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.cost}
                        onChange={(e) => setForm({ ...form, cost: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        تصنيف النفايات
                      </label>
                      <select
                        value={form.wasteCategory}
                        onChange={(e) => setForm({ ...form, wasteCategory: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                      >
                        <option value="INFECTIOUS">نفايات معدية (أكياس حمراء)</option>
                        <option value="SHARPS">أدوات حادة وإبر (صناديق الأمان)</option>
                        <option value="PHARMACEUTICAL">مخلفات دوائية منتهية</option>
                        <option value="CHEMICAL">مخلفات كيميائية ومعامل</option>
                        <option value="PATHOLOGICAL">مخلفات باثولوجية وأنسجة</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        رقم العقد المرتبط
                      </label>
                      <input
                        value={form.contractNumber}
                        onChange={(e) => setForm({ ...form, contractNumber: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        الوزن الإجمالي (كجم)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={form.weightKg}
                        onChange={(e) => setForm({ ...form, weightKg: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        عدد الأكياس / صناديق الأمان
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={form.bagsCount}
                        onChange={(e) => setForm({ ...form, bagsCount: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        الموظف المسلّم من المركز
                      </label>
                      <input
                        list="gov-waste-staff"
                        value={form.handedOverBy}
                        onChange={(e) => setForm({ ...form, handedOverBy: e.target.value })}
                        placeholder="اسم مسؤول التمريض / مكافحة العدوى"
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                      />
                      <datalist id="gov-waste-staff">
                        {staffNames.map((name) => (
                          <option key={name} value={name} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        مندوب / سائق شركة التخلص
                      </label>
                      <input
                        value={form.receivedByDriver}
                        onChange={(e) => setForm({ ...form, receivedByDriver: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        رقم لوحة السيارة
                      </label>
                      <input
                        value={form.vehiclePlate}
                        onChange={(e) => setForm({ ...form, vehiclePlate: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        التكلفة / رسوم النقلة (EGP)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.cost}
                        onChange={(e) => setForm({ ...form, cost: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        حالة التوثيق
                      </label>
                      <select
                        value={form.status}
                        onChange={(e) => setForm({ ...form, status: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                      >
                        <option value="HANDED_OVER">تم التسليم للمندوب</option>
                        <option value="VERIFIED">موثّق بإيصال المحرقة الرسمي</option>
                      </select>
                    </div>
                  </>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    ملاحظات
                  </label>
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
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
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white cursor-pointer disabled:opacity-50"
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
