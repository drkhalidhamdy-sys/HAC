import { asc, eq } from "drizzle-orm";
import { db } from "@/db/index.ts";
import { services, specialties } from "@/db/schema.ts";
import ServicesClient from "./ServicesClient";

export const dynamic = "force-dynamic";

export default async function ServicesPage() {
  let specialtyRows: { id: string; name: string; isActive: boolean }[] = [];
  let serviceRows: {
    id: string;
    name: string;
    code: string;
    specialtyId: string;
    specialty: string;
    price: number;
    type: string;
    isPackage: boolean;
    sessionsCount: number;
    isActive: boolean;
  }[] = [];

  try {
    const [rawSpecialties, rawServices] = await Promise.all([
      db
        .select({
          id: specialties.id,
          name: specialties.name,
          isActive: specialties.isActive,
        })
        .from(specialties)
        .orderBy(asc(specialties.name)),
      db
        .select({
          id: services.id,
          name: services.name,
          code: services.code,
          specialtyId: services.specialtyId,
          specialtyName: specialties.name,
          price: services.price,
          type: services.type,
          isPackage: services.isPackage,
          sessionsCount: services.sessionsCount,
          isActive: services.isActive,
        })
        .from(services)
        .leftJoin(specialties, eq(services.specialtyId, specialties.id))
        .orderBy(asc(services.name)),
    ]);

    specialtyRows = rawSpecialties.map((s) => ({
      id: s.id,
      name: s.name,
      isActive: Boolean(s.isActive),
    }));

    serviceRows = rawServices.map((srv) => ({
      id: srv.id,
      name: srv.name,
      code: srv.code || "",
      specialtyId: srv.specialtyId,
      specialty: srv.specialtyName || "غير محدد",
      price: Number(srv.price || 0),
      type: srv.type || "CONSULTATION",
      isPackage: Boolean(srv.isPackage),
      sessionsCount: Number(srv.sessionsCount || 1),
      isActive: Boolean(srv.isActive),
    }));
  } catch (error) {
    console.error("ServicesPage query error:", error);
  }

  return (
    <ServicesClient
      initialSpecialties={JSON.parse(JSON.stringify(specialtyRows))}
      initialServices={JSON.parse(JSON.stringify(serviceRows))}
    />
  );
}
