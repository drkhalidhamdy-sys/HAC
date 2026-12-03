import { prisma } from "@/lib/security";
import { getDepartmentsList } from "../departments/actions";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function HrSubModulePage() {
  const departments = await getDepartmentsList();
  let employees: any[] = [];
  try {
    employees = await (prisma as any).user.findMany({ orderBy: { createdAt: "desc" } });
  } catch {}

  return (
    <div className="p-6 w-full space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap justify-between items-center gap-4">
        <div>
          <span className="text-[11px] font-bold bg-sky-50 text-sky-700 px-2.5 py-1 rounded-full">
            {"التنبيهات والتعميمات"}
          </span>
          <h1 className="text-xl font-black text-slate-800 mt-2">{"إشعارات الموارد البشرية"}</h1>
          <p className="text-xs text-slate-500 mt-1">{"تنبيهات انتهاء العقود والتراخيص الطبية وتعميمات الإدارة الداخلية للموظفين."}</p>
        </div>
        <div className="flex gap-2">
          <Link href="/dashboard/hr/departments" className="bg-sky-50 text-sky-700 hover:bg-sky-100 px-4 py-2 rounded-xl text-xs font-bold">
            إدارة الأقسام ({departments.length})
          </Link>
          <Link href="/dashboard/hr/employees" className="bg-sky-600 text-white hover:bg-sky-700 px-4 py-2 rounded-xl text-xs font-bold">
            إدارة الموظفين ({employees.length})
          </Link>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="p-4 border-b bg-slate-50 font-bold text-xs text-slate-700">
                سجل الموظفين والأقسام المرتبطة ({employees.length})
              </div>
              <div className="divide-y">
                {employees.map((emp: any) => (
                  <div key={emp.id} className="p-4 flex flex-wrap justify-between items-center gap-2 text-xs">
                    <div>
                      <p className="font-black text-slate-800">{emp.name}</p>
                      <p className="text-slate-500">{emp.department || emp.specialty || "غير محدد القسم"} — {emp.role}</p>
                    </div>
                    <span className="bg-emerald-50 text-emerald-700 font-bold px-3 py-1 rounded-full">
                      نشط بالخدمة
                    </span>
                  </div>
                ))}
              </div>
            </div>
    </div>
  );
}
