import Link from "next/link";
import { ArrowRight, Landmark, ShieldCheck } from "lucide-react";

export default function GovernmentCompliancePage() {
  const records = [
    { title: "ترخيص مزاولة المنشأة الطبية (وزارة الصحة)", number: "MOH-EG-2026-991", expiry: "2028-06-30", status: "ساري" },
    { title: "التسجيل الضريبي والفاتورة الإلكترونية (ETA)", number: "TAX-412-889-102", expiry: "مفعل ومربوط", status: "ساري" },
    { title: "عقد التخلص الآمن من النفايات الطبية الخطرة", number: "ENV-2026-304", expiry: "2027-03-15", status: "ساري" },
    { title: "شهادة الدفاع المدني واشتراطات السلامة", number: "CD-2026-771", expiry: "2027-01-20", status: "ساري" },
  ];

  return (
    <div className="p-6 w-full space-y-6">
      <Link href="/dashboard/government" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
        <ArrowRight className="w-4 h-4" /> العودة إلى الجهات الحكومية والتأمين
      </Link>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Landmark className="w-6 h-6 text-teal-600" />
          التراخيص الحكومية، الضرائب، والامتثال الصحي
        </h1>

        <div className="divide-y border rounded-xl">
          {records.map((r, i) => (
            <div key={i} className="p-4 flex flex-wrap justify-between items-center gap-3 text-xs">
              <div>
                <div className="font-bold text-slate-800 text-sm">{r.title}</div>
                <div className="text-slate-500 mt-0.5">رقم المرجع: <span className="font-mono font-bold">{r.number}</span> • الصلاحية: {r.expiry}</div>
              </div>
              <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 font-bold flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> {r.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
