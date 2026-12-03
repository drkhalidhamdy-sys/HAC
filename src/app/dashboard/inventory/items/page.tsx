'use client';

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Package, PlusCircle, AlertTriangle } from "lucide-react";

export default function InventoryItemsPage() {
  const [items, setItems] = useState([
    { id: "1", sku: "MED-001", name: "قفازات فحص طبية معقمة (علبة 100)", category: "مستلزمات استهلاكية", stock: 24, minStock: 10, unitPrice: 180 },
    { id: "2", sku: "MED-002", name: "سرنجات 5 سم معقمة (علبة 100)", category: "مستلزمات حقن", stock: 6, minStock: 10, unitPrice: 220 },
    { id: "3", sku: "MED-003", name: "جل سونار طبي 5 لتر", category: "أشعة وسونار", stock: 8, minStock: 4, unitPrice: 150 },
    { id: "4", sku: "MED-004", name: "شاش طبي معقم وقطن", category: "غيار وجراحة", stock: 3, minStock: 8, unitPrice: 95 },
  ]);

  const [name, setName] = useState("");
  const [category, setCategory] = useState("مستلزمات استهلاكية");
  const [stock, setStock] = useState("10");
  const [minStock, setMinStock] = useState("5");
  const [unitPrice, setUnitPrice] = useState("100");

  const addItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) return;
    setItems([
      {
        id: Date.now().toString(),
        sku: "MED-00" + (items.length + 1),
        name,
        category,
        stock: Number(stock),
        minStock: Number(minStock),
        unitPrice: Number(unitPrice),
      },
      ...items,
    ]);
    setName("");
  };

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex items-center justify-between">
        <Link href="/dashboard/inventory" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى المخزون
        </Link>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Package className="w-6 h-6 text-teal-600" />
          أصناف المخزن الطبي والأرصدة
        </h1>

        <form onSubmit={addItem} className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end bg-slate-50 p-4 rounded-xl">
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">اسم الصنف *</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: خيط جراحي 3/0" className="w-full border rounded-xl px-3 py-2 text-xs bg-white" required />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">الكمية الحالية</label>
            <input type="number" value={stock} onChange={(e) => setStock(e.target.value)} className="w-full border rounded-xl px-3 py-2 text-xs bg-white font-bold" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">حد إعادة الطلب</label>
            <input type="number" value={minStock} onChange={(e) => setMinStock(e.target.value)} className="w-full border rounded-xl px-3 py-2 text-xs bg-white" />
          </div>
          <button type="submit" className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 h-[36px]">
            <PlusCircle className="w-4 h-4" /> إضافة صنف
          </button>
        </form>

        <div className="border rounded-xl overflow-hidden">
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b">
              <tr>
                <th className="p-3">الكود</th>
                <th className="p-3">الصنف</th>
                <th className="p-3">التصنيف</th>
                <th className="p-3">الرصيد الحالي</th>
                <th className="p-3">سعر الوحدة</th>
                <th className="p-3">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((item) => {
                const isLow = item.stock <= item.minStock;
                return (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono text-xs">{item.sku}</td>
                    <td className="p-3 font-bold text-slate-800">{item.name}</td>
                    <td className="p-3 text-xs text-slate-500">{item.category}</td>
                    <td className="p-3 font-black text-teal-800">{item.stock}</td>
                    <td className="p-3 text-xs">{item.unitPrice} ج.م</td>
                    <td className="p-3">
                      {isLow ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 bg-rose-50 px-2.5 py-0.5 rounded-full">
                          <AlertTriangle className="w-3.5 h-3.5" /> منخفض
                        </span>
                      ) : (
                        <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">متوفر</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
