import { asc, eq } from "drizzle-orm";
import { db } from "@/db/index.ts";
import { clinicRooms, doctors, specialties } from "@/db/schema.ts";
import { sanitizeWorkSchedule } from "@/lib/doctor-schedule";
import RoomOccupancyClient, {
  type OccupancyDoctorItem,
  type OccupancyRoomItem,
} from "./RoomOccupancyClient";

export const dynamic = "force-dynamic";

export default async function RoomOccupancyPage() {
  let roomRows: OccupancyRoomItem[] = [];
  let doctorRows: OccupancyDoctorItem[] = [];

  try {
    const [rawRooms, rawDoctors] = await Promise.all([
      db
        .select({
          id: clinicRooms.id,
          name: clinicRooms.name,
          roomNumber: clinicRooms.roomNumber,
          floor: clinicRooms.floor,
          specialtyId: clinicRooms.specialtyId,
          specialtyName: specialties.name,
          status: clinicRooms.status,
          isActive: clinicRooms.isActive,
        })
        .from(clinicRooms)
        .leftJoin(specialties, eq(clinicRooms.specialtyId, specialties.id))
        .where(eq(clinicRooms.isActive, true))
        .orderBy(
          asc(clinicRooms.floor),
          asc(clinicRooms.roomNumber),
          asc(clinicRooms.name)
        ),
      db
        .select({
          id: doctors.id,
          fullName: doctors.fullName,
          specialtyId: doctors.specialtyId,
          specialtyName: specialties.name,
          workSchedule: doctors.workSchedule,
          isActive: doctors.isActive,
        })
        .from(doctors)
        .leftJoin(specialties, eq(doctors.specialtyId, specialties.id))
        .where(eq(doctors.isActive, true))
        .orderBy(asc(doctors.fullName)),
    ]);

    roomRows = rawRooms.map((r) => ({
      id: r.id,
      name: r.name,
      roomNumber: r.roomNumber || null,
      floor: r.floor || "غير محدد",
      specialtyId: r.specialtyId || null,
      specialtyName: r.specialtyName || null,
      status: r.status || "AVAILABLE",
    }));

    doctorRows = rawDoctors.map((d) => ({
      id: d.id,
      fullName: d.fullName,
      specialtyId: d.specialtyId,
      specialtyName: d.specialtyName || "غير محدد",
      slots: sanitizeWorkSchedule(d.workSchedule).filter((s) => s.isActive),
    }));
  } catch (error) {
    console.error("RoomOccupancyPage query error:", error);
  }

  return (
    <RoomOccupancyClient
      rooms={JSON.parse(JSON.stringify(roomRows))}
      doctors={JSON.parse(JSON.stringify(doctorRows))}
    />
  );
}
