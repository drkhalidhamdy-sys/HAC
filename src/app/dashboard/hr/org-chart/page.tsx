import { db } from "@/db/index.ts";
import { users } from "@/db/schema.ts";
import { desc } from "drizzle-orm";
import { getDepartmentsList } from "../departments/actions";

export const dynamic = "force-dynamic";

export default async function HrSubModulePage() {
  const departments = await getDepartmentsList();
  let employees: any[] = [];
  try {
    employees = await db.select().from(users).orderBy(desc(users.createdAt));
  } catch (error) {
    console.error("HrOrgChartPage query error:", error);
  }

  return (
    <div className="p-6 w-full space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap justify-between items-center gap-4">
        <div>
          <span className="text-[11px] font-bold bg-sky-50 text-sky-700 px-2.5 py-1 rounded-full">
            {"التنظيم الإداري"}
          </span>
          <h1 className="text-xl font-black text-slate-800 mt-2">{"الهيكل الإداري للمركز"}</h1>
          <p className="text-xs text-slate-500 mt-1">{"عرض التوزيع الإداري للأقسام والمشرفين وعدد الموظفين التابعين لكل قسم."}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {departments.map((d: any) => {
          const deptEmps = employees.filter((e: any) => e.department === d.name);
          return (
            <div key={d.id} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
              <div className="flex justify-between items-center border-b pb-2">
                <h3 className="font-black text-sm text-slate-800">{d.name}</h3>
                <span className="text-xs font-bold bg-sky-50 text-sky-700 px-2.5 py-0.5 rounded-full">
                  {deptEmps.length} موظف
                </span>
              </div>
              {d.managerName && <p className="text-xs text-slate-500 font-bold">المشرف: {d.managerName}</p>}
              <div className="space-y-1">
                {deptEmps.length > 0 ? (
                  deptEmps.map((emp: any) => (
                    <div key={emp.id} className="text-xs bg-slate-50 px-3 py-1.5 rounded-lg flex justify-between">
                      <span className="font-bold text-slate-700">{emp.fullName || emp.name}</span>
                      <span className="text-slate-400">{emp.role}</span>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-400">لا يوجد موظفون مسجلون بهذا القسم بعد</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
