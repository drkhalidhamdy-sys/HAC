'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createInventoryItem } from '@/actions/inventory';
import { Package, Plus, AlertTriangle } from 'lucide-react';

export default function InventoryClient({
  initialItems,
  currentUserId,
}: {
  initialItems: {
    id: string;
    sku: string;
    name: string;
    unit: string;
    currentStock: number;
    minStock: number;
    unitCost: number;
  }[];
  currentUserId: string;
}) {
  const router = useRouter();
  const [showModal, setShowModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: '',
    sku: '',
    unit: 'علبة',
    currentStock: 10,
    minStock: 5,
    unitCost: 0,
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await createInventoryItem({ ...form, userId: currentUserId });
      setShowModal(false);
      setForm({ name: '', sku: '', unit: 'علبة', currentStock: 10, minStock: 5, unitCost: 0 });
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'تعذر حفظ الصنف');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Package className="w-7 h-7 text-teal-600" />
            المخزن والمستلزمات الطبية
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            متابعة الأرصدة، حد الطلب، وتكلفة المستهلكات الطبية المرتبطة بالعيادات
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-lg text-sm font-medium flex items-center gap-2"
        >
          <Plus className="w-4 h-4" /> إضافة صنف جديد
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-x-auto">
        <table className="w-full text-right border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-sm">
            <tr>
              <th className="p-4">الكود</th>
              <th className="p-4">اسم الصنف</th>
              <th className="p-4">الوحدة</th>
              <th className="p-4">الرصيد الحالي</th>
              <th className="p-4">الحد الأدنى</th>
              <th className="p-4">تكلفة الوحدة</th>
              <th className="p-4">الحالة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {initialItems.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-400">
                  لا توجد أصناف مسجلة بالمخزن بعد.
                </td>
              </tr>
            ) : (
              initialItems.map((item) => {
                const isLow = item.currentStock <= item.minStock;
                return (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="p-4 font-mono text-xs text-slate-500">{item.sku}</td>
                    <td className="p-4 font-bold text-slate-800">{item.name}</td>
                    <td className="p-4 text-slate-600">{item.unit}</td>
                    <td className="p-4 font-mono font-bold text-slate-800">{item.currentStock}</td>
                    <td className="p-4 font-mono text-slate-500">{item.minStock}</td>
                    <td className="p-4 font-mono text-slate-700">{item.unitCost.toFixed(2)} ج.م</td>
                    <td className="p-4">
                      {isLow ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-amber-50 text-amber-700 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5" /> وصل للحد الأدنى
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full text-xs bg-emerald-50 text-emerald-700 font-medium">
                          متوفر
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-800">إضافة صنف للمخزن</h2>
            {error && <div className="bg-rose-50 text-rose-700 p-3 rounded-lg text-sm">{error}</div>}
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">اسم الصنف *</label>
                <input
                  required
                  type="text"
                  placeholder="مثال: سرنجات 5 سم / بنج أسنان"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">الوحدة</label>
                  <input
                    type="text"
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">تكلفة الوحدة</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.unitCost}
                    onChange={(e) => setForm({ ...form, unitCost: Number(e.target.value) })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">الرصيد الافتتاحي</label>
                  <input
                    type="number"
                    value={form.currentStock}
                    onChange={(e) => setForm({ ...form, currentStock: Number(e.target.value) })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">الحد الأدنى للتنبيه</label>
                  <input
                    type="number"
                    value={form.minStock}
                    onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-teal-600 text-white px-5 py-2 rounded-lg text-sm font-medium"
                >
                  {loading ? 'جاري الحفظ...' : 'حفظ الصنف'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}