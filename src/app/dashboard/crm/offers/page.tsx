import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db/index.ts";
import { packagesOffers, services, specialties } from "@/db/schema.ts";
import PackagesClient from "@/app/dashboard/specialties/packages/PackagesClient";

export const dynamic = "force-dynamic";

export default async function CrmOffersPage() {
  let pkgRows: any[] = [];
  let specialtyRows: any[] = [];
  let serviceRows: any[] = [];

  try {
    [pkgRows, specialtyRows, serviceRows] = await Promise.all([
      db
        .select({
          id: packagesOffers.id,
          name: packagesOffers.name,
          code: packagesOffers.code,
          kind: packagesOffers.kind,
          specialtyId: packagesOffers.specialtyId,
          specialtyName: specialties.name,
          serviceId: packagesOffers.serviceId,
          originalPrice: packagesOffers.originalPrice,
          finalPrice: packagesOffers.finalPrice,
          discountPercent: packagesOffers.discountPercent,
          sessionsCount: packagesOffers.sessionsCount,
          validityDays: packagesOffers.validityDays,
          startDate: packagesOffers.startDate,
          endDate: packagesOffers.endDate,
          includedServices: packagesOffers.includedServices,
          description: packagesOffers.description,
          isActive: packagesOffers.isActive,
          createdAt: packagesOffers.createdAt,
        })
        .from(packagesOffers)
        .leftJoin(specialties, eq(packagesOffers.specialtyId, specialties.id))
        .orderBy(desc(packagesOffers.createdAt), asc(packagesOffers.name)),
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
          specialtyId: services.specialtyId,
          price: services.price,
          isPackage: services.isPackage,
        })
        .from(services)
        .orderBy(asc(services.name)),
    ]);
  } catch (error) {
    console.error("CrmOffersPage query error:", error);
  }

  return (
    <PackagesClient
      defaultKindFilter="ALL"
      pageTitle="العروض التسويقية والباقات"
      pageSubtitle="إدارة العروض الترويجية النشطة وباقات الجلسات المرتبطة بالعيادات والتخصصات"
      initialItems={JSON.parse(
        JSON.stringify(
          pkgRows.map((row) => ({
            id: row.id,
            name: row.name,
            code: row.code || "",
            kind: row.kind === "OFFER" ? "OFFER" : "PACKAGE",
            specialtyId: row.specialtyId,
            specialtyName: row.specialtyName || "غير محدد",
            serviceId: row.serviceId || null,
            originalPrice: Number(row.originalPrice || 0),
            finalPrice: Number(row.finalPrice || 0),
            discountPercent: Number(row.discountPercent || 0),
            sessionsCount: Number(row.sessionsCount || 1),
            validityDays: row.validityDays !== null ? Number(row.validityDays) : null,
            startDate: row.startDate ? row.startDate.toISOString() : null,
            endDate: row.endDate ? row.endDate.toISOString() : null,
            includedServices: Array.isArray(row.includedServices)
              ? row.includedServices
              : [],
            description: row.description || "",
            isActive: Boolean(row.isActive),
            createdAt: row.createdAt ? row.createdAt.toISOString() : null,
          }))
        )
      )}
      initialSpecialties={JSON.parse(
        JSON.stringify(
          specialtyRows.map((s) => ({
            id: s.id,
            name: s.name,
            isActive: Boolean(s.isActive),
          }))
        )
      )}
      initialServices={JSON.parse(
        JSON.stringify(
          serviceRows.map((s) => ({
            id: s.id,
            name: s.name,
            specialtyId: s.specialtyId,
            price: Number(s.price || 0),
            isPackage: Boolean(s.isPackage),
          }))
        )
      )}
    />
  );
}
