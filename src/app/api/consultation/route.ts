import { NextResponse } from 'next/server';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  appointments,
  centerSettings,
  clinicRooms,
  consultations,
  doctors,
  invoiceItems,
  invoices,
  patientMedicalEntries,
  patients,
  services,
  specialties,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit } from '@/lib/security';
import {
  normalizeGeneralMedicalProfile,
  summarizeChronicConditions,
} from '@/lib/specialty-emr';
import { generateNextInvoiceNumber } from '@/lib/numbering';
import { extractUnifiedSettings } from '@/lib/center-settings';

function canAccessConsultation(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(
    eff.subModules['doctors:consultation']?.[action] ||
      eff.subModules['patients:medical-file']?.[action]
  );
}

function statusPriority(status: string): number {
  switch (status) {
    case 'IN_PROGRESS':
      return 0;
    case 'CHECKED_IN':
    case 'WAITING':
      return 1;
    case 'CONFIRMED':
    case 'SCHEDULED':
      return 2;
    case 'COMPLETED':
      return 3;
    default:
      return 4;
  }
}

function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessConsultation(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية فتح شاشة الكشف الطبي' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const requestedPatientId = searchParams.get('patientId')?.trim() || '';
    const requestedAppointmentId = searchParams.get('appointmentId')?.trim() || '';
    const autoSelect = searchParams.get('auto') === '1';

    // 1. Identify linked doctor for logged-in user
    const [linkedDoctorRow] = await db
      .select({
        id: doctors.id,
        fullName: doctors.fullName,
        specialtyId: doctors.specialtyId,
        specialtyName: specialties.name,
        userId: doctors.userId,
      })
      .from(doctors)
      .leftJoin(specialties, eq(doctors.specialtyId, specialties.id))
      .where(eq(doctors.userId, auth.dbUser.id))
      .limit(1);

    const currentDoctor = linkedDoctorRow
      ? {
          id: linkedDoctorRow.id,
          fullName: linkedDoctorRow.fullName,
          specialtyId: linkedDoctorRow.specialtyId,
          specialtyName: linkedDoctorRow.specialtyName || 'عام',
        }
      : null;

    // 2. Fetch core lookup lists + appointment queue + center print settings
    const [
      allPatients,
      allSpecialties,
      allDoctors,
      allServices,
      rawAppointments,
      [centerSettingsRow],
    ] = await Promise.all([
        db
          .select({
            id: patients.id,
            fileNumber: patients.fileNumber,
            fullName: patients.fullName,
            phone: patients.phone,
            gender: patients.gender,
            birthDate: patients.birthDate,
            allergies: patients.allergies,
            chronicDiseases: patients.chronicDiseases,
          })
          .from(patients)
          .orderBy(desc(patients.createdAt))
          .limit(500),
        db
          .select({
            id: specialties.id,
            name: specialties.name,
          })
          .from(specialties)
          .where(eq(specialties.isActive, true))
          .orderBy(asc(specialties.name)),
        db
          .select({
            id: doctors.id,
            fullName: doctors.fullName,
            specialtyId: doctors.specialtyId,
            specialtyName: specialties.name,
            userId: doctors.userId,
          })
          .from(doctors)
          .leftJoin(specialties, eq(doctors.specialtyId, specialties.id))
          .where(eq(doctors.isActive, true))
          .orderBy(asc(doctors.fullName)),
        db
          .select({
            id: services.id,
            name: services.name,
            price: services.price,
            specialtyId: services.specialtyId,
          })
          .from(services)
          .where(eq(services.isActive, true))
          .orderBy(asc(services.name)),
        db
          .select({
            id: appointments.id,
            patientId: appointments.patientId,
            patientName: patients.fullName,
            patientFileNumber: patients.fileNumber,
            patientPhone: patients.phone,
            doctorId: appointments.doctorId,
            doctorName: doctors.fullName,
            specialtyId: appointments.specialtyId,
            specialtyName: specialties.name,
            roomName: clinicRooms.name,
            appointmentDate: appointments.appointmentDate,
            timeSlot: appointments.timeSlot,
            type: appointments.type,
            status: appointments.status,
            notes: appointments.notes,
          })
          .from(appointments)
          .leftJoin(patients, eq(appointments.patientId, patients.id))
          .leftJoin(doctors, eq(appointments.doctorId, doctors.id))
          .leftJoin(specialties, eq(appointments.specialtyId, specialties.id))
          .leftJoin(clinicRooms, eq(appointments.roomId, clinicRooms.id))
          .where(
            currentDoctor
              ? eq(appointments.doctorId, currentDoctor.id)
              : undefined
          )
          .orderBy(desc(appointments.appointmentDate), asc(appointments.timeSlot))
          .limit(60),
        db
          .select()
          .from(centerSettings)
          .where(eq(centerSettings.id, 'default'))
          .limit(1),
      ]);

    const today = new Date();
    const mappedQueue = rawAppointments
      .filter((a) => a.status !== 'CANCELLED' && a.status !== 'NO_SHOW')
      .map((a) => ({
        id: a.id,
        patientId: a.patientId,
        patientName: a.patientName || 'مريض',
        patientFileNumber: a.patientFileNumber || '',
        patientPhone: a.patientPhone || '',
        doctorId: a.doctorId,
        doctorName: a.doctorName || 'غير محدد',
        specialtyId: a.specialtyId,
        specialtyName: a.specialtyName || 'عام',
        roomName: a.roomName || '',
        appointmentDate: a.appointmentDate
          ? a.appointmentDate.toISOString().slice(0, 10)
          : '',
        isToday: a.appointmentDate
          ? isSameCalendarDay(a.appointmentDate, today)
          : false,
        timeSlot: a.timeSlot || '09:00',
        type: a.type || 'EXAMINATION',
        status: a.status || 'SCHEDULED',
        notes: a.notes || '',
      }))
      .sort((a, b) => {
        // Prioritize today's active appointments first
        const aActive = a.status !== 'COMPLETED';
        const bActive = b.status !== 'COMPLETED';
        if (a.isToday && aActive && !(b.isToday && bActive)) return -1;
        if (b.isToday && bActive && !(a.isToday && aActive)) return 1;
        const pDiff = statusPriority(a.status) - statusPriority(b.status);
        if (pDiff !== 0) return pDiff;
        if (a.appointmentDate !== b.appointmentDate) {
          return b.appointmentDate.localeCompare(a.appointmentDate);
        }
        return a.timeSlot.localeCompare(b.timeSlot);
      });

    // Auto-select top active appointment ONLY when logged-in user is linked to a doctor
    const autoSelectedAppointment = currentDoctor
      ? mappedQueue.find((a) => a.isToday && a.status !== 'COMPLETED') ||
        mappedQueue.find((a) => a.status !== 'COMPLETED') ||
        null
      : null;

    // 3. Determine active target patient/appointment to hydrate clinical bundle
    let targetAppointmentId = requestedAppointmentId;
    let targetPatientId = requestedPatientId;

    if (!targetAppointmentId && !targetPatientId && autoSelect && autoSelectedAppointment) {
      targetAppointmentId = autoSelectedAppointment.id;
      targetPatientId = autoSelectedAppointment.patientId;
    }

    let activeAppointment: (typeof mappedQueue)[number] | null = null;
    if (targetAppointmentId) {
      const fromQueue = mappedQueue.find((a) => a.id === targetAppointmentId);
      if (fromQueue) {
        activeAppointment = fromQueue;
        targetPatientId = fromQueue.patientId;
      } else {
        const [aptRow] = await db
          .select({
            id: appointments.id,
            patientId: appointments.patientId,
            patientName: patients.fullName,
            patientFileNumber: patients.fileNumber,
            patientPhone: patients.phone,
            doctorId: appointments.doctorId,
            doctorName: doctors.fullName,
            specialtyId: appointments.specialtyId,
            specialtyName: specialties.name,
            roomName: clinicRooms.name,
            appointmentDate: appointments.appointmentDate,
            timeSlot: appointments.timeSlot,
            type: appointments.type,
            status: appointments.status,
            notes: appointments.notes,
          })
          .from(appointments)
          .leftJoin(patients, eq(appointments.patientId, patients.id))
          .leftJoin(doctors, eq(appointments.doctorId, doctors.id))
          .leftJoin(specialties, eq(appointments.specialtyId, specialties.id))
          .leftJoin(clinicRooms, eq(appointments.roomId, clinicRooms.id))
          .where(eq(appointments.id, targetAppointmentId))
          .limit(1);
        if (aptRow) {
          activeAppointment = {
            id: aptRow.id,
            patientId: aptRow.patientId,
            patientName: aptRow.patientName || 'مريض',
            patientFileNumber: aptRow.patientFileNumber || '',
            patientPhone: aptRow.patientPhone || '',
            doctorId: aptRow.doctorId,
            doctorName: aptRow.doctorName || 'غير محدد',
            specialtyId: aptRow.specialtyId,
            specialtyName: aptRow.specialtyName || 'عام',
            roomName: aptRow.roomName || '',
            appointmentDate: aptRow.appointmentDate
              ? aptRow.appointmentDate.toISOString().slice(0, 10)
              : '',
            isToday: aptRow.appointmentDate
              ? isSameCalendarDay(aptRow.appointmentDate, today)
              : false,
            timeSlot: aptRow.timeSlot || '09:00',
            type: aptRow.type || 'EXAMINATION',
            status: aptRow.status || 'SCHEDULED',
            notes: aptRow.notes || '',
          };
          targetPatientId = aptRow.patientId;
        }
      }
    } else if (targetPatientId) {
      // If patient was manually picked and has an active appointment in queue, attach it automatically
      activeAppointment =
        mappedQueue.find(
          (a) => a.patientId === targetPatientId && a.status !== 'COMPLETED'
        ) || null;
    }

    let clinicalBundle: {
      patient: {
        id: string;
        fileNumber: string;
        fullName: string;
        phone: string;
        gender: string;
        birthDate: string;
        nationalId: string;
        address: string;
        allergies: string;
        chronicDiseases: string;
        generalMedicalProfile: ReturnType<typeof normalizeGeneralMedicalProfile>;
      };
      activeAppointment: (typeof mappedQueue)[number] | null;
      consultations: {
        id: string;
        appointmentId: string | null;
        patientId: string;
        doctorId: string;
        doctorName: string;
        specialtyId: string;
        specialtyName: string;
        vitals: Record<string, string>;
        complaint: string;
        diagnosis: string;
        prescription: { name: string; dose: string; duration: string }[];
        specialtyData: Record<string, unknown>;
        notes: string;
        createdAt: string;
        updatedAt: string;
      }[];
      medicalEntries: {
        id: string;
        doctorId: string;
        doctorName: string;
        specialtyId: string;
        specialtyName: string;
        category: string;
        title: string;
        summary: string;
        resultValue: string;
        attachmentUrl: string;
        status: string;
        recordDate: string;
        createdAt: string;
      }[];
      specialtySummaries: {
        specialtyId: string;
        specialtyName: string;
        consultationsCount: number;
        entriesCount: number;
        lastVisitDate: string;
      }[];
      invoices: {
        id: string;
        invoiceNumber: string;
        appointmentId: string | null;
        issueDate: string;
        status: string;
        subtotal: number;
        discount: number;
        tax: number;
        totalAmount: number;
        paidAmount: number;
        notes: string;
        items: {
          id: string;
          name: string;
          quantity: number;
          unitPrice: number;
          totalPrice: number;
        }[];
      }[];
    } | null = null;

    if (targetPatientId) {
      const [[patientRow], patientConsults, patientEntries, patientInvoiceRows] =
        await Promise.all([
          db
            .select()
            .from(patients)
            .where(eq(patients.id, targetPatientId))
            .limit(1),
          db
            .select({
              id: consultations.id,
              appointmentId: consultations.appointmentId,
              patientId: consultations.patientId,
              doctorId: consultations.doctorId,
              doctorName: doctors.fullName,
              doctorSpecialtyId: doctors.specialtyId,
              specialtyId: consultations.specialtyId,
              specialtyName: specialties.name,
              vitals: consultations.vitals,
              complaint: consultations.complaint,
              diagnosis: consultations.diagnosis,
              prescription: consultations.prescription,
              specialtyData: consultations.specialtyData,
              notes: consultations.notes,
              createdAt: consultations.createdAt,
              updatedAt: consultations.updatedAt,
            })
            .from(consultations)
            .leftJoin(doctors, eq(consultations.doctorId, doctors.id))
            .leftJoin(specialties, eq(consultations.specialtyId, specialties.id))
            .where(eq(consultations.patientId, targetPatientId))
            .orderBy(desc(consultations.createdAt)),
          db
            .select({
              id: patientMedicalEntries.id,
              doctorId: patientMedicalEntries.doctorId,
              doctorName: doctors.fullName,
              specialtyId: patientMedicalEntries.specialtyId,
              specialtyName: specialties.name,
              category: patientMedicalEntries.category,
              title: patientMedicalEntries.title,
              summary: patientMedicalEntries.summary,
              resultValue: patientMedicalEntries.resultValue,
              attachmentUrl: patientMedicalEntries.attachmentUrl,
              status: patientMedicalEntries.status,
              recordDate: patientMedicalEntries.recordDate,
              createdAt: patientMedicalEntries.createdAt,
            })
            .from(patientMedicalEntries)
            .leftJoin(doctors, eq(patientMedicalEntries.doctorId, doctors.id))
            .leftJoin(
              specialties,
              eq(patientMedicalEntries.specialtyId, specialties.id)
            )
            .where(eq(patientMedicalEntries.patientId, targetPatientId))
            .orderBy(
              desc(patientMedicalEntries.recordDate),
              desc(patientMedicalEntries.createdAt)
            ),
          db
            .select({
              id: invoices.id,
              invoiceNumber: invoices.invoiceNumber,
              appointmentId: invoices.appointmentId,
              subtotal: invoices.subtotal,
              discount: invoices.discount,
              tax: invoices.tax,
              totalAmount: invoices.totalAmount,
              paidAmount: invoices.paidAmount,
              status: invoices.status,
              notes: invoices.notes,
              invoiceDate: invoices.invoiceDate,
              createdAt: invoices.createdAt,
            })
            .from(invoices)
            .where(eq(invoices.patientId, targetPatientId))
            .orderBy(desc(invoices.createdAt))
            .limit(12),
        ]);

      if (patientRow) {
        const specNameById = new Map(allSpecialties.map((s) => [s.id, s.name]));

        const formattedConsults = patientConsults.map((c) => {
          const resolvedSpecId = c.specialtyId || c.doctorSpecialtyId || '';
          const resolvedSpecName =
            c.specialtyName || specNameById.get(resolvedSpecId) || 'تخصص عام';
          return {
            id: c.id,
            appointmentId: c.appointmentId || null,
            patientId: c.patientId,
            doctorId: c.doctorId || '',
            doctorName: c.doctorName || 'غير محدد',
            specialtyId: resolvedSpecId,
            specialtyName: resolvedSpecName,
            vitals: safeParseJson<Record<string, string>>(c.vitals, {}),
            complaint: c.complaint || '',
            diagnosis: c.diagnosis || '',
            prescription: safeParseJson<
              { name: string; dose: string; duration: string }[]
            >(c.prescription, []),
            specialtyData: safeParseJson<Record<string, unknown>>(
              c.specialtyData,
              {}
            ),
            notes: c.notes || '',
            createdAt: c.createdAt.toISOString(),
            updatedAt: c.updatedAt.toISOString(),
          };
        });

        const formattedEntries = patientEntries.map((e) => ({
          id: e.id,
          doctorId: e.doctorId || '',
          doctorName: e.doctorName || 'غير محدد',
          specialtyId: e.specialtyId || '',
          specialtyName: e.specialtyName || 'عام',
          category: e.category,
          title: e.title,
          summary: e.summary || '',
          resultValue: e.resultValue || '',
          attachmentUrl: e.attachmentUrl || '',
          status: e.status,
          recordDate: e.recordDate ? e.recordDate.toISOString().slice(0, 10) : '',
          createdAt: e.createdAt.toISOString(),
        }));

        // Build per-specialty summary across consultations + medical entries
        const summaryMap = new Map<
          string,
          {
            specialtyId: string;
            specialtyName: string;
            consultationsCount: number;
            entriesCount: number;
            lastVisitDate: string;
          }
        >();

        for (const c of formattedConsults) {
          const key = c.specialtyId || c.specialtyName;
          const dateStr = c.createdAt.slice(0, 10);
          const existing = summaryMap.get(key);
          if (existing) {
            existing.consultationsCount += 1;
            if (dateStr > existing.lastVisitDate) existing.lastVisitDate = dateStr;
          } else {
            summaryMap.set(key, {
              specialtyId: c.specialtyId,
              specialtyName: c.specialtyName,
              consultationsCount: 1,
              entriesCount: 0,
              lastVisitDate: dateStr,
            });
          }
        }

        for (const e of formattedEntries) {
          const key = e.specialtyId || e.specialtyName;
          const dateStr = e.recordDate || e.createdAt.slice(0, 10);
          const existing = summaryMap.get(key);
          if (existing) {
            existing.entriesCount += 1;
            if (dateStr > existing.lastVisitDate) existing.lastVisitDate = dateStr;
          } else {
            summaryMap.set(key, {
              specialtyId: e.specialtyId,
              specialtyName: e.specialtyName,
              consultationsCount: 0,
              entriesCount: 1,
              lastVisitDate: dateStr,
            });
          }
        }

        const patientInvoiceIds = patientInvoiceRows.map((i) => i.id);
        const rawInvoiceItems =
          patientInvoiceIds.length > 0
            ? await db
                .select({
                  id: invoiceItems.id,
                  invoiceId: invoiceItems.invoiceId,
                  serviceName: services.name,
                  quantity: invoiceItems.quantity,
                  unitPrice: invoiceItems.unitPrice,
                  totalPrice: invoiceItems.totalPrice,
                })
                .from(invoiceItems)
                .leftJoin(services, eq(invoiceItems.serviceId, services.id))
                .where(inArray(invoiceItems.invoiceId, patientInvoiceIds))
            : [];

        const itemsByInvoiceId = new Map<
          string,
          {
            id: string;
            name: string;
            quantity: number;
            unitPrice: number;
            totalPrice: number;
          }[]
        >();
        for (const it of rawInvoiceItems) {
          const arr = itemsByInvoiceId.get(it.invoiceId) || [];
          arr.push({
            id: it.id,
            name: it.serviceName || 'خدمة طبية',
            quantity: Number(it.quantity || 1),
            unitPrice: Number(it.unitPrice || 0),
            totalPrice: Number(it.totalPrice || 0),
          });
          itemsByInvoiceId.set(it.invoiceId, arr);
        }

        const formattedInvoices = patientInvoiceRows
          .filter((inv) => inv.status !== 'CANCELLED')
          .map((inv) => {
            const lineItems = itemsByInvoiceId.get(inv.id) || [];
            const fallbackItems =
              lineItems.length > 0
                ? lineItems
                : [
                    {
                      id: `${inv.id}-summary`,
                      name: inv.notes?.trim() || 'خدمات طبية وكشف',
                      quantity: 1,
                      unitPrice: Number(inv.totalAmount || inv.subtotal || 0),
                      totalPrice: Number(inv.totalAmount || inv.subtotal || 0),
                    },
                  ];
            const dateObj = inv.invoiceDate || inv.createdAt;
            return {
              id: inv.id,
              invoiceNumber: inv.invoiceNumber,
              appointmentId: inv.appointmentId || null,
              issueDate: dateObj ? new Date(dateObj).toISOString().slice(0, 10) : '',
              status: inv.status,
              subtotal: Number(inv.subtotal || 0),
              discount: Number(inv.discount || 0),
              tax: Number(inv.tax || 0),
              totalAmount: Number(inv.totalAmount || 0),
              paidAmount: Number(inv.paidAmount || 0),
              notes: inv.notes || '',
              items: fallbackItems,
            };
          })
          .sort((a, b) => {
            const aMatchesApt =
              activeAppointment && a.appointmentId === activeAppointment.id;
            const bMatchesApt =
              activeAppointment && b.appointmentId === activeAppointment.id;
            if (aMatchesApt && !bMatchesApt) return -1;
            if (bMatchesApt && !aMatchesApt) return 1;
            return 0;
          });

        clinicalBundle = {
          patient: {
            id: patientRow.id,
            fileNumber: patientRow.fileNumber,
            fullName: patientRow.fullName,
            phone: patientRow.phone,
            gender: patientRow.gender || '',
            birthDate: patientRow.birthDate
              ? patientRow.birthDate.toISOString().slice(0, 10)
              : '',
            nationalId: patientRow.nationalId || '',
            address: patientRow.address || '',
            allergies: patientRow.allergies || '',
            chronicDiseases: patientRow.chronicDiseases || '',
            generalMedicalProfile: normalizeGeneralMedicalProfile(
              patientRow.generalMedicalProfile,
              patientRow.allergies,
              patientRow.chronicDiseases
            ),
          },
          activeAppointment,
          consultations: formattedConsults,
          medicalEntries: formattedEntries,
          specialtySummaries: Array.from(summaryMap.values()).sort((a, b) =>
            b.lastVisitDate.localeCompare(a.lastVisitDate)
          ),
          invoices: formattedInvoices,
        };
      }
    }

    return NextResponse.json({
      currentUser: {
        id: auth.dbUser.id,
        name: auth.dbUser.fullName,
        email: auth.dbUser.email || '',
        role: auth.dbUser.role,
      },
      currentDoctor,
      autoSelectedAppointment,
      queue: mappedQueue,
      patients: allPatients.map((p) => ({
        id: p.id,
        fileNumber: p.fileNumber,
        fullName: p.fullName,
        phone: p.phone,
        gender: p.gender || '',
        birthDate: p.birthDate ? p.birthDate.toISOString().slice(0, 10) : '',
      })),
      specialties: allSpecialties,
      doctors: allDoctors.map((d) => ({
        id: d.id,
        fullName: d.fullName,
        specialtyId: d.specialtyId,
        specialtyName: d.specialtyName || 'عام',
        userId: d.userId || null,
      })),
      services: allServices.map((s) => ({
        id: s.id,
        name: s.name,
        price: Number(s.price || 0),
        specialtyId: s.specialtyId,
      })),
      centerSettings: extractUnifiedSettings(centerSettingsRow),
      clinicalBundle,
    });
  } catch (error: unknown) {
    console.error('GET /api/consultation error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'تعذر تحميل بيانات شاشة الكشف الطبي',
      },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessConsultation(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حفظ بيانات الكشف الطبي' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const patientId = String(body.patientId || '').trim();
    const appointmentId = String(body.appointmentId || '').trim() || null;
    const consultationId = String(body.consultationId || '').trim() || null;
    let doctorId = String(body.doctorId || '').trim() || null;
    let specialtyId = String(body.specialtyId || '').trim() || null;

    if (!patientId) {
      return NextResponse.json({ error: 'يرجى اختيار المريض أولاً' }, { status: 400 });
    }

    const [patientRow] = await db
      .select()
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1);
    if (!patientRow) {
      return NextResponse.json({ error: 'المريض المحدد غير موجود' }, { status: 404 });
    }

    // Resolve doctor & specialty
    if (!doctorId) {
      const [linkedDoc] = await db
        .select({ id: doctors.id, specialtyId: doctors.specialtyId })
        .from(doctors)
        .where(eq(doctors.userId, auth.dbUser.id))
        .limit(1);
      if (linkedDoc) {
        doctorId = linkedDoc.id;
        if (!specialtyId) specialtyId = linkedDoc.specialtyId;
      }
    } else if (!specialtyId) {
      const [doc] = await db
        .select({ specialtyId: doctors.specialtyId })
        .from(doctors)
        .where(eq(doctors.id, doctorId))
        .limit(1);
      if (doc) specialtyId = doc.specialtyId;
    }

    if (specialtyId) {
      const [specExists] = await db
        .select({ id: specialties.id })
        .from(specialties)
        .where(eq(specialties.id, specialtyId))
        .limit(1);
      if (!specExists) specialtyId = null;
    }

    const vitalsObj =
      body.vitals && typeof body.vitals === 'object' ? body.vitals : {};
    const complaint = String(body.complaint || '').trim();
    const diagnosis = String(body.diagnosis || '').trim();
    const notes = String(body.notes || '').trim();
    const prescriptionArr = Array.isArray(body.prescription)
      ? body.prescription
          .filter(
            (m: unknown) =>
              m && typeof m === 'object' && String((m as Record<string, unknown>).name || '').trim()
          )
          .map((m: Record<string, unknown>) => ({
            name: String(m.name || '').trim().slice(0, 160),
            dose: String(m.dose || '').trim().slice(0, 200),
            duration: String(m.duration || '').trim().slice(0, 100),
          }))
      : [];

    const specialtyDataObj =
      body.specialtyData && typeof body.specialtyData === 'object'
        ? body.specialtyData
        : {};

    const ordersArr = Array.isArray(body.orders)
      ? body.orders.filter(
          (o: unknown) =>
            o &&
            typeof o === 'object' &&
            String((o as Record<string, unknown>).title || '').trim()
        )
      : [];

    const selectedServiceIds: string[] = Array.isArray(body.selectedServiceIds)
      ? body.selectedServiceIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
      : [];

    const markCompleted = body.markCompleted !== false;
    const syncVitalsToGeneral = body.syncVitalsToGeneral !== false;

    let savedConsultation;
    if (consultationId) {
      const [updated] = await db
        .update(consultations)
        .set({
          doctorId,
          specialtyId,
          vitals: JSON.stringify(vitalsObj),
          complaint,
          diagnosis,
          prescription: JSON.stringify(prescriptionArr),
          specialtyData: specialtyDataObj,
          notes,
          updatedAt: new Date(),
        })
        .where(eq(consultations.id, consultationId))
        .returning();
      savedConsultation = updated;
    } else if (appointmentId) {
      const [upserted] = await db
        .insert(consultations)
        .values({
          appointmentId,
          patientId,
          doctorId,
          specialtyId,
          vitals: JSON.stringify(vitalsObj),
          complaint,
          diagnosis,
          prescription: JSON.stringify(prescriptionArr),
          specialtyData: specialtyDataObj,
          notes,
        })
        .onConflictDoUpdate({
          target: consultations.appointmentId,
          set: {
            doctorId,
            specialtyId,
            vitals: JSON.stringify(vitalsObj),
            complaint,
            diagnosis,
            prescription: JSON.stringify(prescriptionArr),
            specialtyData: specialtyDataObj,
            notes,
            updatedAt: new Date(),
          },
        })
        .returning();
      savedConsultation = upserted;
    } else {
      const [inserted] = await db
        .insert(consultations)
        .values({
          appointmentId: null,
          patientId,
          doctorId,
          specialtyId,
          vitals: JSON.stringify(vitalsObj),
          complaint,
          diagnosis,
          prescription: JSON.stringify(prescriptionArr),
          specialtyData: specialtyDataObj,
          notes,
        })
        .returning();
      savedConsultation = inserted;
    }

    // Update appointment status if linked
    if (appointmentId && markCompleted) {
      await db
        .update(appointments)
        .set({ status: 'COMPLETED' })
        .where(eq(appointments.id, appointmentId));
    }

    // Sync latest visit vitals into patient's general medical profile if non-empty
    if (syncVitalsToGeneral) {
      const currentProfile = normalizeGeneralMedicalProfile(
        patientRow.generalMedicalProfile,
        patientRow.allergies,
        patientRow.chronicDiseases
      );
      const nextVitals = { ...currentProfile.vitals };
      let changed = false;
      const mapPairs: [string, keyof typeof nextVitals][] = [
        ['bp', 'bp'],
        ['hr', 'pulse'],
        ['pulse', 'pulse'],
        ['temp', 'temp'],
        ['spo2', 'spo2'],
        ['sugar', 'bloodSugarRandom'],
        ['bloodSugarRandom', 'bloodSugarRandom'],
        ['weight', 'weightKg'],
        ['weightKg', 'weightKg'],
      ];
      for (const [srcKey, dstKey] of mapPairs) {
        const val = String((vitalsObj as Record<string, unknown>)[srcKey] || '').trim();
        if (val && nextVitals[dstKey] !== val) {
          nextVitals[dstKey] = val;
          changed = true;
        }
      }
      if (changed) {
        await db
          .update(patients)
          .set({
            generalMedicalProfile: {
              ...currentProfile,
              vitals: nextVitals,
              updatedAt: new Date().toISOString(),
              updatedBy: auth.dbUser.fullName,
            },
          })
          .where(eq(patients.id, patientId));
      }
    }

    // Save requested Lab / Radiology orders into patientMedicalEntries
    if (ordersArr.length > 0) {
      const entryValues = ordersArr.map((o: Record<string, unknown>) => {
        const cat = String(o.category || 'LAB').toUpperCase();
        return {
          patientId,
          doctorId,
          specialtyId,
          category: cat === 'RADIOLOGY' ? 'RADIOLOGY' : 'LAB',
          title: String(o.title || '').trim().slice(0, 200),
          summary: String(o.notes || '').trim() || null,
          status: 'PENDING',
          recordDate: new Date(),
          createdById: auth.dbUser.id,
        };
      });
      await db.insert(patientMedicalEntries).values(entryValues);
    }

    // Forward performed procedures/services to reception billing if selected
    if (selectedServiceIds.length > 0) {
      const selectedServices = await db
        .select()
        .from(services)
        .where(inArray(services.id, selectedServiceIds));
      const total = selectedServices.reduce(
        (acc, s) => acc + Number(s.price || 0),
        0
      );
      if (total > 0) {
        const invoiceNumber = await generateNextInvoiceNumber(db);
        const [createdInvoice] = await db
          .insert(invoices)
          .values({
            invoiceNumber,
            patientId,
            doctorId,
            specialtyId,
            subtotal: total,
            totalAmount: total,
            paidAmount: 0,
            status: 'UNPAID',
            notes:
              'خدمات محولة من عيادة الطبيب: ' +
              selectedServices.map((s) => s.name).join(' + '),
          })
          .returning({ id: invoices.id });
        if (createdInvoice) {
          await db.insert(invoiceItems).values(
            selectedServices.map((s) => ({
              invoiceId: createdInvoice.id,
              serviceId: s.id,
              quantity: 1,
              unitPrice: Number(s.price || 0),
              totalPrice: Number(s.price || 0),
            }))
          );
        }
      }
    }

    await logAudit({
      userId: auth.dbUser.id,
      action: consultationId ? 'UPDATE_CONSULTATION' : 'CREATE_CONSULTATION',
      entity: 'Consultation',
      entityId: savedConsultation?.id || patientId,
      newData: {
        patientId,
        doctorId,
        specialtyId,
        appointmentId,
        diagnosis,
      },
    });

    revalidatePath('/dashboard/consultation');
    revalidatePath('/dashboard/patients/medical-file');
    revalidatePath('/dashboard/appointments');
    revalidatePath('/dashboard/invoices');

    return NextResponse.json({
      success: true,
      consultation: savedConsultation,
    });
  } catch (error: unknown) {
    console.error('POST /api/consultation error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'تعذر حفظ بيانات الكشف الطبي',
      },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessConsultation(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تحديث الملف الطبي العام للمريض' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const patientId = String(body.patientId || '').trim();
    if (!patientId) {
      return NextResponse.json({ error: 'معرف المريض مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'المريض غير موجود' }, { status: 404 });
    }

    const normalized = normalizeGeneralMedicalProfile(body.generalMedicalProfile);
    normalized.updatedAt = new Date().toISOString();
    normalized.updatedBy = auth.dbUser.fullName;

    const syncedAllergies = normalized.allergies.trim() || null;
    const syncedChronic = summarizeChronicConditions(normalized) || null;

    await db
      .update(patients)
      .set({
        generalMedicalProfile: normalized,
        allergies: syncedAllergies,
        chronicDiseases: syncedChronic,
      })
      .where(eq(patients.id, patientId));

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_PATIENT_GENERAL_PROFILE',
      entity: 'Patient',
      entityId: patientId,
      oldData: {
        allergies: existing.allergies,
        chronicDiseases: existing.chronicDiseases,
      },
      newData: {
        allergies: syncedAllergies,
        chronicDiseases: syncedChronic,
        bloodType: normalized.bloodType,
      },
    });

    revalidatePath('/dashboard/consultation');
    revalidatePath('/dashboard/patients/medical-file');
    revalidatePath('/dashboard/patients');

    return NextResponse.json({
      success: true,
      generalMedicalProfile: normalized,
      allergies: syncedAllergies || '',
      chronicDiseases: syncedChronic || '',
    });
  } catch (error: unknown) {
    console.error('PATCH /api/consultation error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'تعذر حفظ الملف الطبي العام للمريض',
      },
      { status: 500 }
    );
  }
}
