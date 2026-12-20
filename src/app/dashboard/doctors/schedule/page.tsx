import { asc, eq } from "drizzle-orm";
import { db } from "@/db/index.ts";
import { clinicRooms, doctors, specialties } from "@/db/schema.ts";
import { sanitizeWorkSchedule } from "@/lib/doctor-schedule";
import ScheduleClient from "./ScheduleClient";

export const dynamic = "force-dynamic";

export default async function DoctorSchedulePage() {
  let doctorRows: any[] = [];
  let roomRows: any[] = [];

  try {
    [doctorRows, roomRows] = await Promise.all([
      db
        .select({
          id: doctors.id,
          fullName: doctors.fullName,
          phone: doctors.phone,
          specialtyId: doctors.specialtyId,
          specialtyName: specialties.name,
          workSchedule: doctors.workSchedule,
          isActive: doctors.isActive,
        })
        .from(doctors)
        .leftJoin(specialties, eq(doctors.specialtyId, specialties.id))
        .orderBy(asc(doctors.fullName)),
      db
        .select({
          id: clinicRooms.id,
          name: clinicRooms.name,
          floor: clinicRooms.floor,
          specialtyId: clinicRooms.specialtyId,
        })
        .from(clinicRooms)
        .where(eq(clinicRooms.isActive, true))
        .orderBy(asc(clinicRooms.floor), asc(clinicRooms.name)),
    ]);
  } catch (error) {
    console.error("DoctorSchedulePage query error:", error);
  }

  return (
    <ScheduleClient
      readOnly
      initialDoctors={JSON.parse(
        JSON.stringify(
          doctorRows.map((d) => ({
            id: d.id,
            fullName: d.fullName,
            phone: d.phone || "",
            specialtyId: d.specialtyId,
            specialtyName: d.specialtyName || "غير محدد",
            isActive: Boolean(d.isActive),
            slots: sanitizeWorkSchedule(d.workSchedule),
          }))
        )
      )}
      roomsList={JSON.parse(
        JSON.stringify(
          roomRows.map((r) => ({
            id: r.id,
            name: r.name,
            floor: r.floor || "",
            specialtyId: r.specialtyId || null,
          }))
        )
      )}
    />
  );
}
