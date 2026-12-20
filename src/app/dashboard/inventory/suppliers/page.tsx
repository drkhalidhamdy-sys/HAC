'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Edit3,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Star,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  InventorySupplierRecord,
  SUPPLIER_CATEGORIES,
  formatCurrency,
} from '@/lib/inventory-types';

const EMPTY_FORM = {
  name: '',
  contactPerson: '',
  phone: '',
  email: '',
  address: '',
  taxNumber: '',
  category: SUPPLIER_CATEGORIES[0] as string,
  rating: '5',
  paymentTerms: 'نقدي عند الاستلام',
  notes: '',
};

export default function InventorySuppliersPage() {
  const [suppliers, setSuppliers] = useState<InventorySupplierRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InventorySupplierRecord | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadSuppliers = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/suppliers', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر جلب الموردين');
      setSuppliers(Array.isArray(data.suppliers) ? data.suppliers : []);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر جلب الموردين',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSuppliers();
  }, [loadSuppliers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (categoryFilter !== 'ALL' && s.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.contactPerson || '').toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
      );
    });
  }, [suppliers, search, categoryFilter]);

  const totals = useMemo(() => {
    const activeCount = suppliers.filter((s) => s.isActive).length;
    const totalPurchased = suppliers.reduce(
      (sum, s) => sum + Number(s.totalPurchased || 0),
      0
    );
    const avgRating =
      suppliers.length > 0
        ? suppliers.reduce((sum, s) => sum + Number(s.rating || 0), 0) / suppliers.length
        : 0;
    return { activeCount, totalPurchased, avgRating };
  }, [suppliers]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (sup: InventorySupplierRecord) => {
    setEditing(sup);
    setForm({
      name: sup.name,
      contactPerson: sup.contactPerson || '',
      phone: sup.phone || '',
      email: sup.email || '',
      address: sup.address || '',
      taxNumber: sup.taxNumber || '',
      category: sup.category || SUPPLIER_CATEGORIES[0],
      rating: String(sup.rating || 5),
      paymentTerms: sup.paymentTerms || '',
      notes: sup.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/suppliers', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          ...(editing ? { id: editing.id } : {}),
          ...form,
          rating: Number(form.rating) || 5,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ بيانات المورد');

      setModalOpen(false);
      setFeedback({
        type: 'success',
        text: editing ? 'تم تحديث بيانات المورد بنجاح' : 'تمت إضافة المورد بنجاح',
      });
      await loadSuppliers();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر حفظ المورد',
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (sup: InventorySupplierRecord) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/inventory/suppliers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ id: sup.id, isActive: !sup.isActive }),
      });
      if (!res.ok) throw new Error('تعذر تغيير حالة المورد');
      await loadSuppliers();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تغيير حالة المورد',
      });
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-6 h-6 text-[#0284c7]" />
            دليل الموردين وتقييمهم
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            بيانات شركات التوريد الطبية، شروط السداد، التقييم، وإجمالي حجم المشتريات لكل مورد
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadSuppliers}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            إضافة مورد جديد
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

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">الموردون النشطون</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {totals.activeCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">صافي المشتريات المسجلة</div>
          <div className="text-2xl font-bold text-[#0284c7] font-mono tabular-nums mt-1">
            {formatCurrency(totals.totalPurchased)} <span className="text-xs font-sans">ج.م</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">متوسط تقييم الموردين</div>
          <div className="text-2xl font-bold text-amber-600 font-mono tabular-nums mt-1">
            {totals.avgRating.toFixed(1)} / 5
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم المورد أو المسؤول أو رقم الهاتف..."
            className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 text-xs outline-none focus:border-[#0284c7]"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white outline-none focus:border-[#0284c7]"
        >
          <option value="ALL">كل التخصصات</option>
          {SUPPLIER_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="p-3.5 font-bold">اسم المورد</th>
                <th className="p-3.5 font-bold">التخصص</th>
                <th className="p-3.5 font-bold">التواصل</th>
                <th className="p-3.5 font-bold">شروط السداد</th>
                <th className="p-3.5 font-bold">التقييم</th>
                <th className="p-3.5 font-bold">الفواتير / الإجمالي</th>
                <th className="p-3.5 font-bold">الحالة</th>
                <th className="p-3.5 font-bold text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-10 text-center text-slate-400">
                    جاري تحميل قائمة الموردين...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-10 text-center text-slate-400">
                    لا يوجد موردون مسجلون حالياً. اضغط &quot;إضافة مورد جديد&quot; للبدء.
                  </td>
                </tr>
              ) : (
                filtered.map((sup) => (
                  <tr key={sup.id} className="hover:bg-slate-50/80">
                    <td className="p-3.5">
                      <div className="font-bold text-slate-900">{sup.name}</div>
                      {sup.contactPerson && (
                        <div className="text-[11px] text-slate-500">المسؤول: {sup.contactPerson}</div>
                      )}
                    </td>
                    <td className="p-3.5 text-slate-600">{sup.category}</td>
                    <td className="p-3.5">
                      <div className="flex items-center gap-1 font-mono text-slate-700">
                        <Phone className="w-3 h-3 text-slate-400" />
                        {sup.phone || '—'}
                      </div>
                      {sup.email && (
                        <div className="text-[11px] text-slate-400 font-mono">{sup.email}</div>
                      )}
                    </td>
                    <td className="p-3.5 text-slate-600">{sup.paymentTerms || '—'}</td>
                    <td className="p-3.5">
                      <div className="flex items-center gap-0.5 text-amber-500">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={`w-3.5 h-3.5 ${
                              i < sup.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-200'
                            }`}
                          />
                        ))}
                      </div>
                    </td>
                    <td className="p-3.5 font-mono tabular-nums">
                      <div className="font-bold text-slate-900">
                        {formatCurrency(sup.totalPurchased || 0)} ج.م
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {sup.invoiceCount || 0} فاتورة
                      </div>
                    </td>
                    <td className="p-3.5">
                      <button
                        type="button"
                        onClick={() => toggleActive(sup)}
                        className={`px-2 py-0.5 rounded-lg border font-semibold cursor-pointer ${
                          sup.isActive
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {sup.isActive ? 'نشط' : 'موقوف'}
                      </button>
                    </td>
                    <td className="p-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => openEdit(sup)}
                        className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                        title="تعديل"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editing ? 'تعديل بيانات المورد' : 'إضافة مورد جديد'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">اسم المورد / الشركة *</label>
                  <input
                    required
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">التخصص</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    {SUPPLIER_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">الشخص المسؤول</label>
                  <input
                    type="text"
                    value={form.contactPerson}
                    onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم الهاتف</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">البريد الإلكتروني</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">شروط السداد</label>
                  <input
                    type="text"
                    value={form.paymentTerms}
                    onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}
                    placeholder="مثال: آجل 30 يوم / نقدي"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">التقييم (1 إلى 5)</label>
                  <select
                    value={form.rating}
                    onChange={(e) => setForm({ ...form, rating: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    <option value="5">5 - ممتاز</option>
                    <option value="4">4 - جيد جداً</option>
                    <option value="3">3 - جيد</option>
                    <option value="2">2 - مقبول</option>
                    <option value="1">1 - ضعيف</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">الرقم الضريبي</label>
                  <input
                    type="text"
                    value={form.taxNumber}
                    onChange={(e) => setForm({ ...form, taxNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">العنوان</label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">ملاحظات</label>
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>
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
                  className="px-5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'جاري الحفظ...' : editing ? 'حفظ التعديلات' : 'إضافة المورد'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
