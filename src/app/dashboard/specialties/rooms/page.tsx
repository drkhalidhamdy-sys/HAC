import { asc, eq } from "drizzle-orm";
import { db } from "@/db/index.ts";
import { clinicRooms, specialties } from "@/db/schema.ts";
import RoomsClient from "./RoomsClient";

export const dynamic = "force-dynamic";

export default async function ClinicRoomsPage() {
  let roomRows: any[] = [];
  let specialtyRows: any[] = [];

  try {
    [roomRows, specialtyRows] = await Promise.all([
      db
        .select({
          id: clinicRooms.id,
          name: clinicRooms.name,
          roomNumber: clinicRooms.roomNumber,
          floor: clinicRooms.floor,
          specialtyId: clinicRooms.specialtyId,
          specialtyName: specialties.name,
          status: clinicRooms.status,
          notes: clinicRooms.notes,
          isActive: clinicRooms.isActive,
          createdAt: clinicRooms.createdAt,
        })
        .from(clinicRooms)
        .leftJoin(specialties, eq(clinicRooms.specialtyId, specialties.id))
        .orderBy(
          asc(clinicRooms.floor),
          asc(clinicRooms.roomNumber),
          asc(clinicRooms.name)
        ),
      db.select().from(specialties).orderBy(asc(specialties.name)),
    ]);
  } catch (error) {
    console.error("ClinicRoomsPage query error:", error);
  }

  return (
    <RoomsClient
      initialRooms={JSON.parse(JSON.stringify(roomRows))}
      specialties={specialtyRows.map((s) => ({
        id: s.id,
        name: s.name,
        isActive: Boolean(s.isActive),
      }))}
    />
  );
}
