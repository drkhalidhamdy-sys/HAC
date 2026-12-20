import { asc, eq } from "drizzle-orm";
import { db } from "@/db/index.ts";
import {
  doctors,
  doctorServiceRates,
  services,
  specialties,
} from "@/db/schema.ts";
import CommissionsClient from "./CommissionsClient";

export const dynamic = "force-dynamic";

export default async function DoctorCommissionsPage() {
  let rateRows: any[] = [];
  let doctorRows: any[] = [];
  let serviceRows: any[] = [];

  try {
    [rateRows, doctorRows, serviceRows] = await Promise.all([
      db
        .select({
          id: doctorServiceRates.id,
          doctorId: doctorServiceRates.doctorId,
          doctorName: doctors.fullName,
          specialtyId: doctors.specialtyId,
          specialtyName: specialties.name,
          serviceId: doctorServiceRates.serviceId,
          serviceName: services.name,
          servicePrice: services.price,
          commissionType: doctorServiceRates.commissionType,
          commissionValue: doctorServiceRates.commissionValue,
        })
        .from(doctorServiceRates)
        .innerJoin(doctors, eq(doctorServiceRates.doctorId, doctors.id))
        .innerJoin(services, eq(doctorServiceRates.serviceId, services.id))
        .leftJoin(specialties, eq(doctors.specialtyId, specialties.id))
        .orderBy(asc(doctors.fullName), asc(services.name)),
      db
        .select({
          id: doctors.id,
          fullName: doctors.fullName,
          specialtyId: doctors.specialtyId,
          specialtyName: specialties.name,
          isActive: doctors.isActive,
        })
        .from(doctors)
        .leftJoin(specialties, eq(doctors.specialtyId, specialties.id))
        .orderBy(asc(doctors.fullName)),
      db
        .select({
          id: services.id,
          name: services.name,
          specialtyId: services.specialtyId,
          specialtyName: specialties.name,
          price: services.price,
          isActive: services.isActive,
        })
        .from(services)
        .leftJoin(specialties, eq(services.specialtyId, specialties.id))
        .orderBy(asc(services.name)),
    ]);
  } catch (error) {
    console.error("DoctorCommissionsPage query error:", error);
  }

  return (
    <CommissionsClient
      initialRates={JSON.parse(
        JSON.stringify(
          rateRows.map((r) => ({
            id: r.id,
            doctorId: r.doctorId,
            doctorName: r.doctorName,
            specialtyId: r.specialtyId,
            specialtyName: r.specialtyName || "غير محدد",
            serviceId: r.serviceId,
            serviceName: r.serviceName,
            servicePrice: Number(r.servicePrice || 0),
            commissionType:
              r.commissionType === "FIXED" ? "FIXED" : "PERCENTAGE",
            commissionValue: Number(r.commissionValue || 0),
          }))
        )
      )}
      doctorsList={JSON.parse(
        JSON.stringify(
          doctorRows.map((d) => ({
            id: d.id,
            fullName: d.fullName,
            specialtyId: d.specialtyId,
            specialtyName: d.specialtyName || "غير محدد",
            isActive: Boolean(d.isActive),
          }))
        )
      )}
      servicesList={JSON.parse(
        JSON.stringify(
          serviceRows.map((s) => ({
            id: s.id,
            name: s.name,
            specialtyId: s.specialtyId,
            specialtyName: s.specialtyName || "غير محدد",
            price: Number(s.price || 0),
            isActive: Boolean(s.isActive),
          }))
        )
      )}
    />
  );
}
