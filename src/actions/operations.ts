'use server';

import { prisma, logAudit } from '@/lib/security';
import { revalidatePath } from 'next/cache';

// ============================================================================
// 1. إدارة المواعيد وحركة العيادات (Appointments)
// ============================================================================

export async function getAppointmentsData() {
  const [appointments, patients, doctors, specialties] = await Promise.all([
    prisma.appointment.findMany({
      include: {
        patient: true,
        doctor: { include: { user: true } },
        specialty: true,
        invoice: true,
      },
      orderBy: { appointmentDate: 'desc' },
      take: 50,
    }),
    prisma.patient.findMany({ orderBy: { fullName: 'asc' } }),
    prisma.doctor.findMany({
      where: { isActive: true },
      include: { user: true, specialty: true },
    }),
    prisma.specialty.findMany({ where: { isActive: true } }),
  ]);

  return { appointments, patients, doctors, specialties };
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

  const appointment = await prisma.appointment.create({
    data: {
      patientId: data.patientId,
      doctorId: data.doctorId,
      specialtyId: data.specialtyId,
      appointmentDate: new Date(data.appointmentDate),
      timeSlot: data.timeSlot.trim(),
      type: data.type || 'EXAMINATION',
      status: 'SCHEDULED',
      notes: data.notes?.trim() || null,
    },
  });

  await logAudit({
    userId: data.userId,
    action: 'CREATE_APPOINTMENT',
    entity: 'Appointment',
    entityId: appointment.id,
    newData: appointment,
  });

  revalidatePath('/dashboard/appointments');
  return appointment;
}

export async function updateAppointmentStatus(data: {
  appointmentId: string;
  status: 'SCHEDULED' | 'ARRIVED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
  userId: string;
}) {
  const updated = await prisma.appointment.update({
    where: { id: data.appointmentId },
    data: { status: data.status },
  });

  await logAudit({
    userId: data.userId,
    action: 'UPDATE_APPOINTMENT_STATUS',
    entity: 'Appointment',
    entityId: updated.id,
    newData: { status: data.status },
  });

  revalidatePath('/dashboard/appointments');
  return updated;
}

// ============================================================================
// 2. الفوترة السريعة والتحصيل واحتساب عمولة الطبيب تلقائياً (Billing & Commissions)
// ============================================================================

export async function getBillingSetupData() {
  const [invoices, patients, doctors, services, safes, paymentMethods] = await Promise.all([
    prisma.invoice.findMany({
      include: {
        patient: true,
        doctor: { include: { user: true } },
        specialty: true,
        items: { include: { service: true } },
        payments: { include: { safe: true, paymentMethod: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 40,
    }),
    prisma.patient.findMany({ orderBy: { fullName: 'asc' } }),
    prisma.doctor.findMany({
      where: { isActive: true },
      include: { user: true, specialty: true, serviceRates: true },
    }),
    prisma.service.findMany({
      where: { isActive: true },
      include: { specialty: true },
    }),
    prisma.safe.findMany({ where: { isActive: true } }),
    prisma.paymentMethod.findMany({ where: { isActive: true } }),
  ]);

  return { invoices, patients, doctors, services, safes, paymentMethods };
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

  const result = await prisma.$transaction(async (tx) => {
    const service = await tx.service.findUnique({ where: { id: data.serviceId } });
    if (!service) throw new Error('الخدمة الطبية غير موجودة.');

    const doctor = await tx.doctor.findUnique({
      where: { id: data.doctorId },
      include: { serviceRates: { where: { serviceId: data.serviceId } } },
    });
    if (!doctor) throw new Error('الطبيب غير موجود.');

    const subtotal = Number(service.price);
    const discount = Math.max(0, data.discount || 0);
    const totalAmount = Math.max(0, subtotal - discount);
    const paidAmount = Math.max(0, data.paidAmount || 0);

    // احتساب عمولة الطبيب تلقائياً من قاعدة البيانات
    const customRate = doctor.serviceRates[0];
    let doctorShare = 0;
    if (customRate) {
      doctorShare =
        customRate.commissionType === 'PERCENTAGE'
          ? (totalAmount * Number(customRate.commissionValue)) / 100
          : Number(customRate.commissionValue);
    }

    // توليد رقم فاتورة تسلسلي
    const invCount = await tx.invoice.count();
    const invoiceNumber = `INV-${new Date().getFullYear()}-${String(invCount + 1001).padStart(5, '0')}`;

    const status =
      paidAmount >= totalAmount ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'NEW';

    const invoice = await tx.invoice.create({
      data: {
        invoiceNumber,
        patientId: data.patientId,
        doctorId: data.doctorId,
        specialtyId: service.specialtyId,
        appointmentId: data.appointmentId || null,
        createdById: data.userId,
        subtotal,
        discount,
        totalAmount,
        paidAmount,
        status,
        items: {
          create: {
            serviceId: service.id,
            quantity: 1,
            unitPrice: subtotal,
            totalPrice: totalAmount,
          },
        },
      },
    });

    // تسجيل مستحق الطبيب في دفتر الأستاذ (DoctorLedger) تلقائياً
    if (doctorShare > 0) {
      await tx.doctorLedger.create({
        data: {
          doctorId: doctor.id,
          invoiceId: invoice.id,
          type: 'EARNING',
          amount: doctorShare,
          notes: `مستحق كشف/خدمة (${service.name}) - فاتورة ${invoice.invoiceNumber}`,
        },
      });
    }

    // إذا تم تحصيل مبلغ: تسجيل إيصال الدفع وتحديث رصيد الخزينة في دفتر الأستاذ
    if (paidAmount > 0) {
      const safe = await tx.safe.findUnique({ where: { id: data.safeId } });
      if (!safe || !safe.isActive) {
        throw new Error('الخزينة المختارة غير موجودة أو مغلقة.');
      }

      let method = await tx.paymentMethod.findFirst({ where: { isActive: true } });
      if (!method) {
        method = await tx.paymentMethod.create({
          data: { name: data.paymentMethodName || 'كاش (نقدي)', isActive: true },
        });
      }

      const payCount = await tx.payment.count();
      const receiptNumber = `REC-${new Date().getFullYear()}-${String(payCount + 1001).padStart(5, '0')}`;

      await tx.payment.create({
        data: {
          receiptNumber,
          invoiceId: invoice.id,
          safeId: safe.id,
          paymentMethodId: method.id,
          amount: paidAmount,
        },
      });

      const balanceBefore = Number(safe.currentBalance);
      const balanceAfter = balanceBefore + paidAmount;

      await tx.safeTransaction.create({
        data: {
          safeId: safe.id,
          userId: data.userId,
          type: 'INCOME',
          amount: paidAmount,
          balanceBefore,
          balanceAfter,
          referenceId: invoice.invoiceNumber,
          notes: `تحصيل فاتورة رقم ${invoice.invoiceNumber} (${receiptNumber})`,
        },
      });

      await tx.safe.update({
        where: { id: safe.id },
        data: { currentBalance: balanceAfter },
      });
    }

    // تحديث حالة الموعد إلى مكتمل إذا كانت الفاتورة مرتبطة بموعد
    if (data.appointmentId) {
      await tx.appointment.update({
        where: { id: data.appointmentId },
        data: { status: 'COMPLETED' },
      });
    }

    return { invoice, doctorShare };
  });

  await logAudit({
    userId: data.userId,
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
