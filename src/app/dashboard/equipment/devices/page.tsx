'use client';

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Cpu, Wrench, PlusCircle } from "lucide-react";

export default function EquipmentDevicesPage() {
  const [devices, setDevices] = useState([
    { id: "1", name: "جهاز سونار رباعي الأبعاد Mindray DC-80", room: "غرفة 102 - النساء والتوليد", nextMaintenance: "2026-12-15", status: "ACTIVE" },
    { id: "2", name: "جهاز ليزر إزالة الشعر Candela GentleMax", room: "غرفة 101 - الجلدية", nextMaintenance: "2026-12-05", status: "ACTIVE" },
    { id: "3", name: "جهاز تخطيط القلب ECG 12-Channel", room: "غرفة G-01 - الطوارئ", nextMaintenance: "2026-11-30", status: "MAINTENANCE" },
  ]);

  const [name, setName] = useState("");
  const [room, setRoom] = useState("");
  const [nextMaintenance, setNextMaintenance] = useState("2027-01-15");

  const addDevice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) return;
    setDevices([{ id: Date.now().toString(), name, room: room || "العيادة الرئيسية", nextMaintenance, status: "ACTIVE" }, ...devices]);
    setName("");
    setRoom("");
  };

  return (
    <div className="p-6 w-full space-y-6">
      <Link href="/dashboard/equipment" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
        <ArrowRight className="w-4 h-4" /> العودة إلى الأجهزة الطبية
      </Link>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Cpu className="w-6 h-6 text-teal-600" />
          سجل الأجهزة الطبية وجدول الصيانة الوقائية
        </h1>

        <form onSubmit={addDevice} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end bg-slate-50 p-4 rounded-xl">
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">اسم الجهاز الطبي والموديل *</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: جهاز أشعة سينية متنقل" className="w-full border rounded-xl px-3 py-2 text-xs bg-white" required />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">الموقع / الغرفة</label>
            <input value={room} onChange={(e) => setRoom(e.target.value)} placeholder="غرفة 104" className="w-full border rounded-xl px-3 py-2 text-xs bg-white" />
          </div>
          <button type="submit" className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 h-[36px]">
            <PlusCircle className="w-4 h-4" /> تسجيل جهاز
          </button>
        </form>

        <div className="divide-y border rounded-xl">
          {devices.map((d) => (
            <div key={d.id} className="p-4 flex flex-wrap justify-between items-center gap-3 text-xs">
              <div>
                <div className="font-bold text-slate-800 text-sm">{d.name}</div>
                <div className="text-slate-500 mt-0.5">الموقع: {d.room} • موعد الصيانة القادم: <b>{d.nextMaintenance}</b></div>
              </div>
              <span className={d.status === "ACTIVE" ? "px-3 py-1 rounded-full font-bold flex items-center gap-1 bg-emerald-50 text-emerald-700" : "px-3 py-1 rounded-full font-bold flex items-center gap-1 bg-amber-50 text-amber-800"}>
                <Wrench className="w-3.5 h-3.5" />
                {d.status === "ACTIVE" ? "يعمل بكفاءة" : "مطلوب صيانة دورية"}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
