import { getDepartmentsList } from "./departments/actions";
import Link from "next/link";
import { db } from "@/db/index.ts";
import { expenses, users } from "@/db/schema.ts";
import { count, like } from "drizzle-orm";
import {
  Users,
  Clock,
  Banknote,
  CalendarOff,
  CalendarClock,
  Award,
  ArrowLeft,
  ClipboardCheck,
} from "lucide-react";

export const dynamic = "force-dynamic";

export default async function HrHubPage() {
  let employeesCount = 0;
  let hrExpenses: any[] = [];

  try {
    const [uCountRes, expRows] = await Promise.all([
      db.select({ value: count() }).from(users),
      db
        .select()
        .from(expenses)
        .where(like(expenses.description, "%[HR_%")),
    ]);
    employeesCount = Number(uCountRes[0]?.value ?? 0);
    hrExpenses = expRows;
  } catch (error) {
    console.error("HrHubPage query error:", error);
  }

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
      title: "المهام اليومية الخاصة",
      desc: "تكليف موظف محدد أو قسم كامل بمهمة يومية مخصوصة ومتابعة حالة التنفيذ",
      href: "/dashboard/hr/daily-tasks",
      icon: ClipboardCheck,
      badge: "تكليف ومتابعة",
    },
    {
      title: "الحضور والانصراف وجهاز البصمة",
      desc: "ربط أجهزة البصمة (ZKTeco / Hikvision / USB)، استيراد الحركات، ومتابعة الحضور والتأخيرات تلقائياً",
      href: "/dashboard/hr/attendance",
      icon: Clock,
      badge: "البصمة واليوم",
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

  await getDepartmentsList();

  return (
    <div className="p-6 w-full space-y-6">
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-800">إدارة الموارد البشرية وشؤون الموظفين</h1>
          <p className="text-xs text-slate-500 mt-1">
            منظومة متكاملة لإدارة ملفات الموظفين، الحضور والانصراف، الورديات، الإجازات، والرواتب المربوطة بالخزينة
          </p>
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
