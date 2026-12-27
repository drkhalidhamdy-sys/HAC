'use server';

import { and, asc, count, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  appointments,
  doctorLedgers,
  doctors,
  doctorServiceRates,
  invoiceItems,
  invoices,
  patients,
  paymentMethods,
  payments,
  safes,
  safeTransactions,
  services,
  specialties,
  users,
} from '@/db/schema.ts';
import { logAudit } from '@/lib/security';
import {
  generateNextInvoiceNumber,
  generateNextReceiptNumber,
} from '@/lib/numbering';
import { awardAppointmentPointsIfEligible } from '@/lib/hr-points-server';
import { revalidatePath } from 'next/cache';

export async function getAppointmentsData() {
  try {
    const [appointmentList, patientList, doctorList, specialtyList] = await Promise.all([
      db.query.appointments.findMany({
        with: {
          patient: true,
          doctor: { with: { user: true } },
          specialty: true,
          invoice: {
            with: {
              items: {
                with: {
                  service: true,
                },
              },
            },
          },
        },
        orderBy: [desc(appointments.appointmentDate)],
        limit: 50,
      }),
      db.select().from(patients).orderBy(asc(patients.fullName)),
      db.query.doctors.findMany({
        where: eq(doctors.isActive, true),
        with: { user: true, specialty: true },
      }),
      db.select().from(specialties).where(eq(specialties.isActive, true)),
    ]);

    return {
      appointments: appointmentList,
      patients: patientList,
      doctors: doctorList,
      specialties: specialtyList,
    };
  } catch (error) {
    console.error('Database query failed:', error);
    return { appointments: [], patients: [], doctors: [], specialties: [] };
  }
}

export async function createAppointment(data: {
  patientId: string;
  doctorId: string;
  specialtyId: string;
  appointmentDate: string;
  timeSlot: string;
  type?: string;
  notes?: string;
  userId: string;
}) {
  if (!data.patientId || !data.doctorId || !data.specialtyId || !data.appointmentDate || !data.timeSlot) {
    throw new Error('جميع الحقول الأساسية للموعد (المريض، الطبيب، التخصص، التاريخ، والوقت) مطلوبة.');
  }

  const [appointment] = await db
    .insert(appointments)
    .values({
      patientId: data.patientId,
      doctorId: data.doctorId,
      specialtyId: data.specialtyId,
      appointmentDate: new Date(data.appointmentDate),
      timeSlot: data.timeSlot.trim(),
      type: data.type || 'EXAMINATION',
      status: 'SCHEDULED',
      notes: data.notes?.trim() || null,
    })
    .returning();

  if (data.userId) {
    const [actor] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, data.userId))
      .limit(1);

    if (actor) {
      const [pat] = await db
        .select({ fullName: patients.fullName })
        .from(patients)
        .where(eq(patients.id, data.patientId))
        .limit(1);

      await awardAppointmentPointsIfEligible({
        appointmentId: appointment.id,
        employeeId: actor.id,
        patientName: pat?.fullName || '',
        timeSlot: appointment.timeSlot,
        createdAt: appointment.createdAt || new Date(),
        createdById: actor.id,
      });

      await logAudit({
        userId: actor.id,
        action: 'CREATE_APPOINTMENT',
        entity: 'Appointment',
        entityId: appointment.id,
        newData: appointment,
      });
    }
  }

  revalidatePath('/dashboard/appointments');
  revalidatePath('/dashboard/appointments/booking');
  revalidatePath('/dashboard/appointments/waiting-list');
  revalidatePath('/dashboard/appointments/reception-log');
  revalidatePath('/dashboard/hr/incentives');
  revalidatePath('/dashboard/hr/performance');
  revalidatePath('/dashboard/workspace/my-tasks');
  revalidatePath('/dashboard');
  return appointment;
}

export async function updateAppointmentStatus(data: {
  appointmentId: string;
  status: 'SCHEDULED' | 'ARRIVED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
  userId: string;
}) {
  const [updated] = await db
    .update(appointments)
    .set({ status: data.status })
    .where(eq(appointments.id, data.appointmentId))
    .returning();

  if (data.userId) {
    await logAudit({
      userId: data.userId,
      action: 'UPDATE_APPOINTMENT_STATUS',
      entity: 'Appointment',
      entityId: updated.id,
      newData: { status: data.status },
    });
  }

  revalidatePath('/dashboard/appointments');
  revalidatePath('/dashboard/appointments/booking');
  revalidatePath('/dashboard/appointments/waiting-list');
  revalidatePath('/dashboard/appointments/reception-log');
  revalidatePath('/dashboard');
  return updated;
}

export async function getBillingSetupData() {
  try {
    const [invoiceList, patientList, doctorList, serviceList, safeList, methodList] =
      await Promise.all([
        db.query.invoices.findMany({
          with: {
            patient: true,
            doctor: { with: { user: true } },
            specialty: true,
            items: { with: { service: true } },
            payments: { with: { safe: true, paymentMethod: true } },
          },
          orderBy: [desc(invoices.createdAt)],
          limit: 40,
        }),
        db.select().from(patients).orderBy(asc(patients.fullName)),
        db.query.doctors.findMany({
          where: eq(doctors.isActive, true),
          with: { user: true, specialty: true, serviceRates: true },
        }),
        db.query.services.findMany({
          where: eq(services.isActive, true),
          with: { specialty: true },
        }),
        db.select().from(safes).where(eq(safes.isActive, true)),
        db.select().from(paymentMethods).where(eq(paymentMethods.isActive, true)),
      ]);

    return {
      invoices: invoiceList,
      patients: patientList,
      doctors: doctorList,
      services: serviceList,
      safes: safeList,
      paymentMethods: methodList,
    };
  } catch (error) {
    console.error('Database query failed:', error);
    return {
      invoices: [],
      patients: [],
      doctors: [],
      services: [],
      safes: [],
      paymentMethods: [],
    };
  }
}

export async function createFastInvoiceAndCollect(data: {
  patientId: string;
  doctorId: string;
  serviceId: string;
  discount: number;
  paidAmount: number;
  safeId: string;
  paymentMethodName?: string;
  appointmentId?: string;
  userId: string;
}) {
  if (!data.patientId || !data.doctorId || !data.serviceId) {
    throw new Error('يجب اختيار المريض والطبيب والخدمة الطبية.');
  }
  if (data.paidAmount > 0 && !data.safeId) {
    throw new Error('يجب اختيار الخزينة التي سيتم إيداع المبلغ المحصل بها.');
  }

  let resolvedUserId = data.userId;
  if (!resolvedUserId) {
    const [firstUser] = await db.select().from(users).limit(1);
    resolvedUserId = firstUser?.id || '';
  }

  const result = await db.transaction(async (tx) => {
    const [service] = await tx.select().from(services).where(eq(services.id, data.serviceId));
    if (!service) throw new Error('الخدمة الطبية غير موجودة.');

    const [doctor] = await tx.select().from(doctors).where(eq(doctors.id, data.doctorId));
    if (!doctor) throw new Error('الطبيب غير موجود.');

    const [customRate] = await tx
      .select()
      .from(doctorServiceRates)
      .where(
        and(
          eq(doctorServiceRates.doctorId, data.doctorId),
          eq(doctorServiceRates.serviceId, data.serviceId)
        )
      );

    const subtotal = Number(service.price);
    const discount = Math.max(0, data.discount || 0);
    const totalAmount = Math.max(0, subtotal - discount);
    const paidAmount = Math.max(0, data.paidAmount || 0);

    let doctorShare = 0;
    if (customRate) {
      doctorShare =
        customRate.commissionType === 'PERCENTAGE'
          ? (totalAmount * Number(customRate.commissionValue)) / 100
          : Number(customRate.commissionValue);
    }

    const invoiceNumber = await generateNextInvoiceNumber(tx);

    const status = paidAmount >= totalAmount ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'NEW';

    const [invoice] = await tx
      .insert(invoices)
      .values({
        invoiceNumber,
        patientId: data.patientId,
        doctorId: data.doctorId,
        specialtyId: service.specialtyId,
        appointmentId: data.appointmentId || null,
        createdById: resolvedUserId || null,
        subtotal,
        discount,
        totalAmount,
        paidAmount,
        status,
      })
      .returning();

    await tx.insert(invoiceItems).values({
      invoiceId: invoice.id,
      serviceId: service.id,
      quantity: 1,
      unitPrice: subtotal,
      totalPrice: totalAmount,
    });

    if (doctorShare > 0) {
      await tx.insert(doctorLedgers).values({
        doctorId: doctor.id,
        invoiceId: invoice.id,
        type: 'EARNING',
        amount: doctorShare,
        notes: `مستحق كشف/خدمة (${service.name}) - فاتورة ${invoice.invoiceNumber}`,
      });
    }

    if (paidAmount > 0) {
      const [safe] = await tx.select().from(safes).where(eq(safes.id, data.safeId));
      if (!safe || !safe.isActive) {
        throw new Error('الخزينة المختارة غير موجودة أو مغلقة.');
      }

      let [method] = await tx
        .select()
        .from(paymentMethods)
        .where(eq(paymentMethods.isActive, true))
        .limit(1);

      if (!method) {
        [method] = await tx
          .insert(paymentMethods)
          .values({ name: data.paymentMethodName || 'كاش (نقدي)', isActive: true })
          .returning();
      }

      const receiptNumber = await generateNextReceiptNumber(tx);

      await tx.insert(payments).values({
        receiptNumber,
        invoiceId: invoice.id,
        safeId: safe.id,
        paymentMethodId: method.id,
        amount: paidAmount,
      });

      const balanceBefore = Number(safe.currentBalance);
      const balanceAfter = balanceBefore + paidAmount;

      if (resolvedUserId) {
        await tx.insert(safeTransactions).values({
          safeId: safe.id,
          userId: resolvedUserId,
          type: 'INCOME',
          amount: paidAmount,
          balanceBefore,
          balanceAfter,
          referenceId: invoice.invoiceNumber,
          notes: `تحصيل فاتورة رقم ${invoice.invoiceNumber} (${receiptNumber})`,
        });
      }

      await tx.update(safes).set({ currentBalance: balanceAfter }).where(eq(safes.id, safe.id));
    }

    if (data.appointmentId) {
      await tx
        .update(appointments)
        .set({ status: 'COMPLETED' })
        .where(eq(appointments.id, data.appointmentId));
    }

    return { invoice, doctorShare };
  });

  if (resolvedUserId) {
    await logAudit({
      userId: resolvedUserId,
      action: 'CREATE_FAST_INVOICE',
      entity: 'Invoice',
      entityId: result.invoice.id,
      newData: {
        invoiceNumber: result.invoice.invoiceNumber,
        totalAmount: Number(result.invoice.totalAmount),
        paidAmount: Number(result.invoice.paidAmount),
        doctorShare: result.doctorShare,
      },
    });
  }

  revalidatePath('/dashboard/invoices');
  revalidatePath('/dashboard/safes');
  revalidatePath('/dashboard/appointments');
  revalidatePath('/dashboard/doctors');

  return {
    id: result.invoice.id,
    invoiceNumber: result.invoice.invoiceNumber,
    totalAmount: Number(result.invoice.totalAmount),
    paidAmount: Number(result.invoice.paidAmount),
    doctorShare: result.doctorShare,
  };
}
