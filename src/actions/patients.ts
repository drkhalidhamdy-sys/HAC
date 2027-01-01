'use server';

import { count, desc, eq, ilike, or } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { appointments, invoices, patients } from '@/db/schema.ts';
import { logAudit } from '@/lib/security';
import { generateNextPatientFileNumber } from '@/lib/numbering';
import { filterAndRankByName } from '@/lib/name-search';
import { normalizeLeadSourceForStorage } from '@/lib/crm';
import {
  normalizePatientNameForMatch,
  normalizePatientPhoneForImport,
} from '@/lib/data-management';
import { revalidatePath } from 'next/cache';

export async function getPatients(search?: string) {
  try {
    const term = search?.trim();
    const list = await db
      .select()
      .from(patients)
      .where(
        term
          ? or(
              ilike(patients.fullName, `%${term}%`),
              ilike(patients.phone, `%${term}%`),
              ilike(patients.fileNumber, `%${term}%`)
            )
          : undefined
      )
      .orderBy(desc(patients.createdAt));

    const [aptCounts, invRows] = await Promise.all([
      db
        .select({ patientId: appointments.patientId, total: count() })
        .from(appointments)
        .groupBy(appointments.patientId),
      db
        .select({
          patientId: invoices.patientId,
          totalAmount: invoices.totalAmount,
          paidAmount: invoices.paidAmount,
          status: invoices.status,
        })
        .from(invoices),
    ]);

    const aptMap = new Map(aptCounts.map((r) => [r.patientId, Number(r.total)]));
    const invSummaryMap = new Map<
      string,
      { count: number; totalBilled: number; totalPaid: number }
    >();

    for (const row of invRows) {
      if (!row.patientId) continue;
      const prev = invSummaryMap.get(row.patientId) ?? {
        count: 0,
        totalBilled: 0,
        totalPaid: 0,
      };
      prev.count += 1;
      if (row.status !== 'CANCELLED' && row.status !== 'REFUNDED') {
        prev.totalBilled += Number(row.totalAmount ?? 0);
        prev.totalPaid += Number(row.paidAmount ?? 0);
      }
      invSummaryMap.set(row.patientId, prev);
    }

    const mapped = list.map((p) => {
      const fin = invSummaryMap.get(p.id) ?? {
        count: 0,
        totalBilled: 0,
        totalPaid: 0,
      };
      return {
        ...p,
        totalBilled: fin.totalBilled,
        totalPaid: fin.totalPaid,
        balanceDue: Math.max(0, fin.totalBilled - fin.totalPaid),
        _count: {
          appointments: aptMap.get(p.id) ?? 0,
          invoices: fin.count,
        },
      };
    });

    if (term) {
      return filterAndRankByName(
        mapped,
        term,
        (p) => [p.fullName],
        (p) => [p.phone, p.fileNumber]
      );
    }

    return mapped;
  } catch (error) {
    console.error('Database query failed:', error);
    return [];
  }
}

export async function createPatient(data: {
  fullName: string;
  phone: string;
  gender?: string;
  birthDate?: string;
  nationalId?: string;
  address?: string;
  leadSource?: string;
  medicalHistory?: string;
  allergies?: string;
  userId: string;
}) {
  const fullName = data.fullName.replace(/\s+/g, ' ').trim();
  const rawPhone = data.phone.trim();
  if (!fullName || !rawPhone) {
    throw new Error('اسم المريض ورقم الهاتف حقول إجبارية.');
  }

  const phoneInfo = normalizePatientPhoneForImport(rawPhone);
  const phone = phoneInfo.stored;

  if (!phoneInfo.isPlaceholder) {
    const samePhonePatients = await db
      .select({ id: patients.id, fullName: patients.fullName })
      .from(patients)
      .where(eq(patients.phone, phone));

    const normNewName = normalizePatientNameForMatch(fullName);
    const exactDuplicate = samePhonePatients.find(
      (p) => normalizePatientNameForMatch(p.fullName) === normNewName
    );

    if (exactDuplicate) {
      throw new Error('يوجد مريض مسجل بالفعل بنفس الاسم ورقم الهاتف.');
    }
  }

  try {
    const fileNumber = await generateNextPatientFileNumber(db);

    const [patient] = await db
      .insert(patients)
      .values({
        fileNumber,
        fullName,
        phone,
        gender: data.gender || 'MALE',
        birthDate: data.birthDate ? new Date(data.birthDate) : null,
        nationalId: data.nationalId?.trim() || null,
        address: data.address?.trim() || null,
        leadSource: normalizeLeadSourceForStorage(data.leadSource),
        chronicDiseases: data.medicalHistory?.trim() || null,
        allergies: data.allergies?.trim() || null,
      })
      .returning();

    if (data.userId) {
      await logAudit({
        userId: data.userId,
        action: 'CREATE_PATIENT',
        entity: 'Patient',
        entityId: patient.id,
        newData: patient,
      });
    }

    revalidatePath('/dashboard/patients');
    revalidatePath('/dashboard/patients/list');
    revalidatePath('/dashboard/patients/reports');
    revalidatePath('/dashboard/crm/sources');
    revalidatePath('/dashboard/reports/marketing');
    revalidatePath('/dashboard');
    return patient;
  } catch (error) {
    console.error('Database query failed:', error);
    throw new Error('تعذر تسجيل بيانات المريض. يرجى المحاولة مرة أخرى.', { cause: error });
  }
}
