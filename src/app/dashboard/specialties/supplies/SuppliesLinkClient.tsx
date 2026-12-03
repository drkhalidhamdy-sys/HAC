'use client';

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Link2, PlusCircle, Trash2 } from "lucide-react";

export default function SuppliesLinkClient({ services }: any) {
  const [links, setLinks] = useState([
    { id: "1", serviceName: services[0]?.name || "كشف طبي عام", itemName: "قفازات فحص طبية (زوج)", quantity: 1, unitCost: 5 },
    { id: "2", serviceName: services[0]?.name || "كشف طبي عام", itemName: "خافض لسان خشبي معقم", quantity: 1, unitCost: 2 },
  ]);

  const [serviceName, setServiceName] = useState(services[0]?.name || "خدمة طبية");
  const [itemName, setItemName] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitCost, setUnitCost] = useState("10");

  const addLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName) return;
    setLinks([
      {
        id: Date.now().toString(),
        serviceName,
        itemName,
        quantity: Number(quantity || 1),
        unitCost: Number(unitCost || 0),
      },
      ...links,
    ]);
    setItemName("");
  };

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex items-center justify-between">
        <Link href="/dashboard/specialties" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى العيادات والخدمات
        </Link>
        <Link href="/dashboard/inventory" className="text-xs font-bold bg-slate-800 text-white px-3.5 py-2 rounded-xl">
          إدارة أصناف المخزن
        </Link>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Link2 className="w-6 h-6 text-teal-600" />
            ربط الخدمات الطبية بمستلزمات المخزن (BOM)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            تحديد المستلزمات المستهلكة تلقائياً عند تنفيذ كل خدمة لحساب صافي ربح الخدمة بدقة وضبط جرد المخزن
          </p>
        </div>

        <form onSubmit={addLink} className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end bg-slate-50 p-4 rounded-xl">
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">الخدمة الطبية</label>
            {services.length > 0 ? (
              <select
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
              >
                {services.map((s: any) => (
                  <option key={s.id} value={s.name}>{s.name}</option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
              />
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">الصنف المستهلك *</label>
            <input
              type="text"
              placeholder="مثال: سرنجة 5 سم / شاش معقم"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">الكمية لكل جلسة</label>
            <input
              type="number"
              min="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
            />
          </div>
          <button
            type="submit"
            className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 h-[36px]"
          >
            <PlusCircle className="w-4 h-4" /> ربط الصنف
          </button>
        </form>

        <div className="border rounded-xl overflow-hidden">
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b">
              <tr>
                <th className="p-3">الخدمة الطبية</th>
                <th className="p-3">المستلزم المخزني</th>
                <th className="p-3">الكمية المستهلكة</th>
                <th className="p-3">التكلفة التقديرية</th>
                <th className="p-3">حذف</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {links.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="p-3 font-bold text-teal-800 text-xs">{l.serviceName}</td>
                  <td className="p-3 text-xs font-bold text-slate-800">{l.itemName}</td>
                  <td className="p-3 text-xs">{l.quantity} وحدة</td>
                  <td className="p-3 text-xs font-bold text-slate-600">{l.quantity * l.unitCost} ج.م</td>
                  <td className="p-3">
                    <button
                      onClick={() => setLinks(links.filter((x) => x.id !== l.id))}
                      className="text-rose-500 hover:text-rose-700"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
