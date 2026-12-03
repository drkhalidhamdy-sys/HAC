import { getDepartmentsList } from "./departments/actions";
import Link from "next/link";
import { prisma } from "@/lib/security";
import {
  Users,
  UserPlus,
  Clock,
  Banknote,
  CalendarOff,
  CalendarClock,
  Award,
  ArrowLeft,
} from "lucide-react";

export const dynamic = "force-dynamic";

export default async function HrHubPage() {
  let employeesCount = 0;
  try {
    employeesCount = await (prisma as any).user.count();
  } catch {}

  let hrExpenses: any[] = [];
  try {
    hrExpenses = await (prisma as any).expense.findMany({
      where: { description: { contains: "[HR_" } },
    });
  } catch {}

  const totalPayrollOut = hrExpenses.reduce((acc, e) => acc + Number(e.amount || 0), 0);

  const cards = [
    {
      title: "قائمة الموظفين وإضافة موظف",
      desc: "تسجيل بيانات الموظفين، المسميات الوظيفية، الأقسام، والرواتب الأساسية",
      href: "/dashboard/hr/employees",
      icon: Users,
      badge: `${employeesCount} موظف`,
    },
    {
      title: "الحضور والانصراف اليومي",
      desc: "تسجيل الحضور والانصراف الفوري ومتابعة التزام الموظفين بمواعيد العمل",
      href: "/dashboard/hr/attendance",
      icon: Clock,
      badge: "سجل اليوم",
    },
    {
      title: "الرواتب والسلف والحوافز",
      desc: "صرف السلف والرواتب والمكافآت مع الخصم المباشر من خزينة المركز",
      href: "/dashboard/hr/payroll",
      icon: Banknote,
      badge: `${totalPayrollOut.toLocaleString()} ج.م`,
    },
    {
      title: "الإجازات والأذونات",
      desc: "تسجيل واعتماد الإجازات السنوية والمرضية وأذونات الانصراف المبكر",
      href: "/dashboard/hr/leaves",
      icon: CalendarOff,
      badge: "إدارة الطلبات",
    },
    {
      title: "الورديات وجداول العمل",
      desc: "تنظيم ورديات الصباح والمساء لموظفي الاستقبال والتمريض والخدمات",
      href: "/dashboard/hr/shifts",
      icon: CalendarClock,
      badge: "جداول الورديات",
    },
    {
      title: "تقييم الأداء والجزاءات",
      desc: "متابعة مؤشرات أداء الموظفين، الالتزام، والانضباط الوظيفي",
      href: "/dashboard/hr/evaluations",
      icon: Award,
      badge: "التقييم الشهري",
    },
  ];

  const departments = await getDepartmentsList();
  return (
    <div className="p-6 w-full space-y-6">
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-800">إدارة الموارد البشرية وشؤون الموظفين (HR)</h1>
          <p className="text-xs text-slate-500 mt-1">
            منظومة متكاملة لإدارة ملفات الموظفين، الحضور والانصراف، الورديات، الإجازات، والرواتب المربوطة بالخزينة
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/dashboard/hr/employees"
            className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
          >
            <UserPlus className="w-4 h-4" /> + إضافة موظف جديد
          </Link>
          <Link
            href="/dashboard/hr/payroll"
            className="bg-slate-800 hover:bg-slate-900 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Banknote className="w-4 h-4" /> صرف سلفة / راتب
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.href}
              href={card.href}
              className="bg-white p-5 rounded-2xl border border-slate-200 hover:border-teal-500 hover:shadow-md transition flex flex-col justify-between space-y-4 group"
            >
              <div>
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center group-hover:bg-teal-600 group-hover:text-white transition">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-bold bg-slate-100 text-slate-700 px-2.5 py-1 rounded-full">
                    {card.badge}
                  </span>
                </div>
                <h2 className="font-bold text-slate-800 text-base mt-4">{card.title}</h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">{card.desc}</p>
              </div>
              <div className="text-xs font-bold text-teal-700 flex items-center gap-1 pt-2 border-t border-slate-100">
                فتح الشاشة <ArrowLeft className="w-3.5 h-3.5" />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
