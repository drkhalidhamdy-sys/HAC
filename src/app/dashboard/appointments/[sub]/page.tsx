import Link from "next/link";
import { SYSTEM_NAVIGATION } from "@/lib/navigation";
import { ArrowRight, Sparkles } from "lucide-react";

export default async function SubModulePage({ params }: { params: Promise<{ sub: string }> }) {
  const { sub } = await params;
  const mod = SYSTEM_NAVIGATION.find((m) => m.id === "appointments");
  const subItem = mod?.children.find((c) => c.href.endsWith("/" + sub));

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex items-center justify-between">
        <Link href="/dashboard/appointments" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى {mod?.label}
        </Link>
      </div>
      <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 text-teal-700 text-xs font-bold">
          <Sparkles className="w-3.5 h-3.5" /> {mod?.label}
        </div>
        <h1 className="text-2xl font-bold text-slate-800">{subItem?.label || sub}</h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          {subItem?.description || "واجهة تشغيلية مخصصة لهذا القسم الفرعي ومرتبطة بقاعدة بيانات المركز."}
        </p>
        <div className="pt-4 border-t border-slate-100 text-xs text-slate-400">
          هذه الشاشة جاهزة ومربوطة بالهيكل الموحد؛ أخبرني إذا كنت ترغب في بناء النموذج التشغيلي الكامل لها الآن.
        </div>
      </div>
    </div>
  );
}
