'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createEmployeeAction, deleteEmployeeAction } from "./actions";
import { ArrowRight, UserPlus, Users, Trash2, Phone, Briefcase, Banknote } from "lucide-react";

export default function EmployeesClient({  employees , departments = [] }: any) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [jobTitle, setJobTitle] = useState("موظف استقبال");
  const [department, setDepartment] = useState("الاستقبال وخدمة العملاء");
  const [baseSalary, setBaseSalary] = useState("5000");
  const [role, setRole] = useState("RECEPTIONIST");
  const [loading, setLoading] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    try {
      const res = await fetch("/api/hr/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
        name,
        phone,
        email,
        jobTitle,
        department,
        baseSalary: Number(baseSalary || 0),
        role,
      }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "فشل حفظ الموظف");
      alert(`✅ تم إضافة الموظف "${name}" بنجاح!`);
      setName("");
      setPhone("");
      setEmail("");
      router.refresh();
    } catch (err: any) {
      alert("حدث خطأ أثناء الإضافة: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string, empName: string) => {
    if (!confirm(`هل أنت متأكد من حذف الموظف "${empName}"؟`)) return;
    try {
      const res = await fetch(`/api/hr/employees?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "فشل حذف الموظف");
      router.refresh();
    } catch (err: any) {
      alert(err.message);
    }
  };

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/dashboard/hr" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى الموارد البشرية (HR)
        </Link>
        <div className="flex items-center gap-2">
          <Link href="/dashboard/hr/attendance" className="text-xs font-bold bg-white border border-slate-200 px-3.5 py-2 rounded-xl text-slate-700">
            الحضور والانصراف
          </Link>
          <Link href="/dashboard/hr/payroll" className="text-xs font-bold bg-slate-800 text-white px-3.5 py-2 rounded-xl">
            الرواتب والسلف
          </Link>
        </div>
      </div>

      {/* نموذج إضافة موظف جديد */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <UserPlus className="w-6 h-6 text-teal-600" />
            إضافة موظف جديد وإدارة فريق العمل
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            تسجيل بيانات الموظفين الجدد وربطهم تلقائياً بسجل الحضور والانصراف وكشوف الرواتب والسلف
          </p>
        </div>

        <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4 bg-slate-50 p-4 rounded-xl">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">اسم الموظف بالكامل *</label>
            <input
              type="text"
              placeholder="الاسم الثلاثي"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white font-bold"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">رقم الهاتف</label>
            <input
              type="text"
              placeholder="01xxxxxxxxx"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">المسمى الوظيفي</label>
            <input
              type="text"
              placeholder="مثال: ممرضة / محاسب / استقبال"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">القسم</label>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white font-bold"
            >
              <option value="">-- اختر القسم (إجباري) --</option>
              {(departments.length > 0
                ? departments
                : [
                    { id: "1", name: "الاستقبال وخدمة العملاء" },
                    { id: "2", name: "العيادات والتمريض" },
                    { id: "3", name: "الحسابات والخزينة" },
                    { id: "4", name: "الصيدلية والمخازن" },
                    { id: "5", name: "الإدارة والشؤون الإدارية" },
                  ]
              ).map((d: any) => (
                <option key={d.id} value={d.name}>{d.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">الراتب الأساسي (ج.م)</label>
            <input
              type="number"
              min="0"
              value={baseSalary}
              onChange={(e) => setBaseSalary(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">دور الصلاحية في النظام</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
            >
              <option value="RECEPTIONIST">موظف استقبال</option>
              <option value="NURSE">تمريض</option>
              <option value="ACCOUNTANT">محاسب</option>
              <option value="ADMIN">مدير نظام</option>
              <option value="STAFF">موظف إداري / خدمات</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">البريد الإلكتروني (اختياري)</label>
            <input
              type="email"
              placeholder="يُنشأ تلقائياً إذا تُرك فارغاً"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 h-[36px] shadow-sm"
            >
              <UserPlus className="w-4 h-4" />
              {loading ? "جاري الحفظ..." : "+ إضافة الموظف"}
            </button>
          </div>
        </form>
      </div>

      {/* قائمة الموظفين المسجلين */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b bg-slate-50 flex items-center justify-between">
          <span className="font-bold text-sm text-slate-800 flex items-center gap-2">
            <Users className="w-4 h-4 text-teal-600" />
            قائمة الموظفين المسجلين ({employees.length})
          </span>
        </div>

        {employees.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            لا يوجد موظفون مسجلون حالياً. استخدم النموذج أعلاه لإضافة أول موظف.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b">
                <tr>
                  <th className="p-3.5">اسم الموظف</th>
                  <th className="p-3.5">الهاتف</th>
                  <th className="p-3.5">المسمى / الدور</th>
                  <th className="p-3.5">الراتب الأساسي</th>
                  <th className="p-3.5">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {employees.map((emp: any) => (
                  <tr key={emp.id} className="hover:bg-slate-50">
                    <td className="p-3.5 font-bold text-slate-800">{emp.name || emp.fullName || emp.email}</td>
                    <td className="p-3.5 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5 text-slate-400" /> {emp.phone || "—"}
                      </span>
                    </td>
                    <td className="p-3.5 text-xs">
                      <span className="inline-flex items-center gap-1 bg-teal-50 text-teal-700 px-2.5 py-1 rounded-full font-bold">
                        <Briefcase className="w-3 h-3" /> {emp.jobTitle || emp.role || "موظف"}
                      </span>
                    </td>
                    <td className="p-3.5 text-xs font-bold text-slate-700">
                      <span className="inline-flex items-center gap-1">
                        <Banknote className="w-3.5 h-3.5 text-emerald-600" />
                        {Number(emp.baseSalary ?? emp.salary ?? 0).toLocaleString()} ج.م
                      </span>
                    </td>
                    <td className="p-3.5">
                      <button
                        onClick={() => handleDelete(emp.id, emp.name || emp.email)}
                        className="text-rose-500 hover:text-rose-700 p-1.5 rounded-lg hover:bg-rose-50"
                        title="حذف الموظف"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
