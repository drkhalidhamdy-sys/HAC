'use client';

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Building, DoorOpen, PlusCircle } from "lucide-react";

interface ClinicRoom {
  id: string;
  floor: string;
  roomNumber: string;
  name: string;
  specialty: string;
  status: "AVAILABLE" | "OCCUPIED" | "CLEANING";
}

export default function RoomsClient({ specialties }: any) {
  const [rooms, setRooms] = useState<ClinicRoom[]>([
    { id: "1", floor: "الدور الأرضي", roomNumber: "G-01", name: "عيادة الفحص الأولي والطوارئ", specialty: "باطنة وطوارئ", status: "AVAILABLE" },
    { id: "2", floor: "الدور الأول", roomNumber: "101", name: "عيادة الجلدية والليزر", specialty: "جلدية وتجميل", status: "OCCUPIED" },
    { id: "3", floor: "الدور الأول", roomNumber: "102", name: "عيادة النساء والتوليد والسونار", specialty: "نساء وتوليد", status: "AVAILABLE" },
    { id: "4", floor: "الدور الثاني", roomNumber: "201", name: "غرفة العمليات الصغرى والمناظير", specialty: "جراحة عامة", status: "CLEANING" },
  ]);

  const [floor, setFloor] = useState("الدور الأول");
  const [roomNumber, setRoomNumber] = useState("");
  const [name, setName] = useState("");
  const [specialty, setSpecialty] = useState(specialties[0]?.name || "تخصص عام");
  const [floorFilter, setFloorFilter] = useState("ALL");

  const addRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomNumber || !name) return;
    setRooms([
      ...rooms,
      { id: Date.now().toString(), floor, roomNumber, name, specialty, status: "AVAILABLE" },
    ]);
    setRoomNumber("");
    setName("");
  };

  const cycleStatus = (id: string) => {
    const order: ClinicRoom["status"][] = ["AVAILABLE", "OCCUPIED", "CLEANING"];
    setRooms(
      rooms.map((r) => {
        if (r.id !== id) return r;
        const next = order[(order.indexOf(r.status) + 1) % order.length];
        return { ...r, status: next };
      })
    );
  };

  const floors = Array.from(new Set(rooms.map((r) => r.floor)));
  const visibleRooms = floorFilter === "ALL" ? rooms : rooms.filter((r) => r.floor === floorFilter);

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex items-center justify-between">
        <Link href="/dashboard/specialties" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى العيادات والخدمات
        </Link>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <div className="flex flex-wrap justify-between items-center gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
              <Building className="w-6 h-6 text-teal-600" />
              أدوار وغرف العيادات (إدارة الطوابق)
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              توزيع الغرف الطبية على طوابق المركز ومتابعة حالة كل غرفة (اضغط على الحالة لتحديثها فوراً)
            </p>
          </div>

          <select
            value={floorFilter}
            onChange={(e) => setFloorFilter(e.target.value)}
            className="border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-700"
          >
            <option value="ALL">جميع الأدوار ({rooms.length} غرفة)</option>
            {floors
mkdir -p src/app/dashboard/specialties/packages && cat << 'EOF' > src/app/dashboard/specialties/packages/PackagesClient.tsx
'use client';

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Gift, PlusCircle } from "lucide-react";

export default function PackagesClient() {
  const [packages, setPackages] = useState([
    { id: "1", name: "باقة الفحص الطبي الشامل", sessions: 1, originalPrice: 1200, offerPrice: 850, validUntil: "2026-12-31" },
    { id: "2", name: "باقة 6 جلسات ليزر للجسم كامل", sessions: 6, originalPrice: 6000, offerPrice: 4500, validUntil: "2026-12-31" },
    { id: "3", name: "باقة متابعة الحمل الكاملة", sessions: 9, originalPrice: 3600, offerPrice: 2800, validUntil: "2026-12-31" },
  ]);

  const [name, setName] = useState("");
  const [sessions, setSessions] = useState("1");
  const [originalPrice, setOriginalPrice] = useState("");
  const [offerPrice, setOfferPrice] = useState("");

  const addPackage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !offerPrice) return;
    setPackages([
      {
        id: Date.now().toString(),
        name,
        sessions: Number(sessions || 1),
        originalPrice: Number(originalPrice || offerPrice),
        offerPrice: Number(offerPrice),
        validUntil: "2026-12-31",
      },
      ...packages,
    ]);
    setName("");
    setSessions("1");
    setOriginalPrice("");
    setOfferPrice("");
  };

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex items-center justify-between">
        <Link href="/dashboard/specialties" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى العيادات والخدمات
        </Link>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Gift className="w-6 h-6 text-teal-600" />
          الباقات العلاجية والعروض الترويجية
        </h1>

        <form onSubmit={addPackage} className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end bg-slate-50 p-4 rounded-xl">
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">اسم الباقة أو العرض *</label>
            <input
              type="text"
              placeholder="مثال: باقة 4 جلسات علاج طبيعي"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">عدد الجلسات</label>
            <input
              type="number"
              min="1"
              value={sessions}
              onChange={(e) => setSessions(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">السعر الأصلي (ج.م)</label>
            <input
              type="number"
              value={originalPrice}
              onChange={(e) => setOriginalPrice(e.target.value)}
              placeholder="0"
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-teal-700 mb-1">سعر العرض (ج.م) *</label>
            <input
              type="number"
              value={offerPrice}
              onChange={(e) => setOfferPrice(e.target.value)}
              placeholder="0"
              className="w-full border-2 border-teal-500 rounded-xl px-3 py-2 text-xs bg-white font-bold"
              required
            />
          </div>
          <div className="md:col-span-5 flex justify-end">
            <button
              type="submit"
              className="bg-teal-600 hover:bg-teal-700 text-white px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <PlusCircle className="w-4 h-4" /> حفظ الباقة
            </button>
          </div>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {packages.map((pkg) => {
            const discount = pkg.originalPrice > pkg.offerPrice
              ? Math.round(((pkg.originalPrice - pkg.offerPrice) / pkg.originalPrice) * 100)
              : 0;
            return (
              <div key={pkg.id} className="border border-slate-200 rounded-2xl p-5 flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex justify-between items-center">
                    <span className="text-[11px] font-bold bg-teal-50 text-teal-700 px-2.5 py-0.5 rounded-full">
                      {pkg.sessions} {pkg.sessions > 1 ? "جلسات" : "جلسة"}
                    </span>
                    {discount > 0 && (
                      <span className="text-[11px] font-bold bg-rose-50 text-rose-600 px-2 py-0.5 rounded-full">
                        خصم {discount}%
                      </span>
                    )}
                  </div>
                  <h3 className="font-bold text-slate-800 text-base mt-2">{pkg.name}</h3>
                </div>
                <div className="pt-3 border-t border-slate-100 flex items-baseline justify-between">
                  <div>
                    <span className="text-lg font-black text-teal-700">{pkg.offerPrice.toLocaleString()} ج.م</span>
                    {pkg.originalPrice > pkg.offerPrice && (
                      <span className="text-xs text-slate-400 line-through mr-2">
                        {pkg.originalPrice.toLocaleString()} ج.م
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
