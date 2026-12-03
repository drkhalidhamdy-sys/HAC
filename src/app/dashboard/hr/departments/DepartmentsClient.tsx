'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createDepartmentAction } from "./actions";
import { Building2, PlusCircle, Users, ArrowRight, CheckCircle2 } from "lucide-react";

export default function DepartmentsClient({ departments = [], employees = [] }: any) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [managerName, setManagerName] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    try {
      await createDepartmentAction({ name, managerName, description });
      setName("");
      setManagerName("");
      setDescription("");
      alert("✅ تم إضافة القسم بنجاح وإدراجه في قائمة الموظفين!");
      router.refresh();
    } catch (err: any) {
      alert("خطأ: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 w-full space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 flex items-center gap-2">
            <Building2 className="w-6 h-6 text-sky-600" />
            الأقسام والوظائف
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            أضف أقسام المركز هنا لتظهر تلقائياً كخيار إجباري عند إضافة أي موظف جديد
          </p>
        </div>

        <Link
          href="/dashboard/hr/employees"
          className="bg-sky-600 hover:bg-sky-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5"
        >
          <ArrowRight className="w-4 h-4" />
          الانتقال لشاشة إضافة موظف
        </Link>
      </div>

      {/* نموذج إضافة قسم جديد */}
      <form onSubmit={handleCreate} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <h2 className="font-bold text-sm text-slate-800 flex items-center gap-2 border-b pb-2.5">
          <PlusCircle className="w-4 h-4 text-sky-600" />
          إضافة قسم جديد
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">اسم القسم *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: قسم الأشعة / المعمل / التمريض..."
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">مشرف / رئيس القسم</label>
            <input
              type="text"
              value={managerName}
              onChange={(e) => setManagerName(e.target.value)}
              placeholder="اسم المسؤول عن القسم..."
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">وصف القسم</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="نبذة مختصرة عن مهام القسم..."
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={loading}
            className="bg-sky-600 hover:bg-sky-700 text-white px-6 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" />
            {loading ? "جاري الحفظ..." : "حفظ القسم الجديد"}
          </button>
        </div>
      </form>

      {/* قائمة الأقسام المسجلة */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {departments.map((dept: any) => {
          const count = employees.filter(
            (e: any) => (e.department || e.departmentId || e.specialty) === dept.name
          ).length;
          return (
            <div
              key={dept.id}
              className="bg-white p-5 rounded-2xl border border-slate-200 hover:border-sky-300 transition space-y-2"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-black text-base text-slate-800">{dept.name}</h3>
                <span className="text-xs font-bold bg-sky-50 text-sky-700 px-2.5 py-1 rounded-full flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" /> {count} موظف
                </span>
              </div>
              {dept.managerName && (
                <p className="text-xs text-slate-500 font-bold">المشرف: {dept.managerName}</p>
              )}
              {dept.description && <p className="text-xs text-slate-500">{dept.description}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
