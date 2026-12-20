import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  doctors,
  invoices,
  patients,
  paymentMethods,
  payments,
  refunds,
  safes,
  specialties,
} from '@/db/schema.ts';
import PatientStatementClient from './PatientStatementClient';

export const dynamic = 'force-dynamic';

export default async function PatientStatementPage() {
  const [patientRows, invoiceRows, paymentRows, refundRows] = await Promise.all([
    db
      .select({
        id: patients.id,
        fullName: patients.fullName,
        fileNumber: patients.fileNumber,
        phone: patients.phone,
      })
      .from(patients)
      .orderBy(asc(patients.fullName)),
    db
      .select({
        id: invoices.id,
        invoiceNumber: invoices.invoiceNumber,
        patientId: invoices.patientId,
        patientName: patients.fullName,
        patientFileNumber: patients.fileNumber,
        doctorName: doctors.fullName,
        specialtyName: specialties.name,
        totalAmount: invoices.totalAmount,
        paidAmount: invoices.paidAmount,
        discount: invoices.discount,
        status: invoices.status,
        notes: invoices.notes,
        createdAt: invoices.createdAt,
      })
      .from(invoices)
      .leftJoin(patients, eq(invoices.patientId, patients.id))
      .leftJoin(doctors, eq(invoices.doctorId, doctors.id))
      .leftJoin(specialties, eq(invoices.specialtyId, specialties.id))
      .orderBy(desc(invoices.createdAt)),
    db
      .select({
        id: payments.id,
        receiptNumber: payments.receiptNumber,
        invoiceId: payments.invoiceId,
        invoiceNumber: invoices.invoiceNumber,
        patientId: invoices.patientId,
        patientName: patients.fullName,
        safeName: safes.name,
        methodName: paymentMethods.name,
        amount: payments.amount,
        paidAt: payments.paidAt,
      })
      .from(payments)
      .leftJoin(invoices, eq(payments.invoiceId, invoices.id))
      .leftJoin(patients, eq(invoices.patientId, patients.id))
      .leftJoin(safes, eq(payments.safeId, safes.id))
      .leftJoin(paymentMethods, eq(payments.paymentMethodId, paymentMethods.id))
      .orderBy(desc(payments.paidAt)),
    db
      .select({
        id: refunds.id,
        invoiceId: refunds.invoiceId,
        invoiceNumber: invoices.invoiceNumber,
        patientId: invoices.patientId,
        patientName: patients.fullName,
        amount: refunds.amount,
        reason: refunds.reason,
        createdAt: refunds.createdAt,
      })
      .from(refunds)
      .leftJoin(invoices, eq(refunds.invoiceId, invoices.id))
      .leftJoin(patients, eq(invoices.patientId, patients.id))
      .orderBy(desc(refunds.createdAt)),
  ]);

  return (
    <PatientStatementClient
      patients={patientRows}
      invoices={invoiceRows.map((i) => ({
        id: i.id,
        invoiceNumber: i.invoiceNumber,
        patientId: i.patientId,
        patientName: i.patientName || 'مريض غير محدد',
        patientFileNumber: i.patientFileNumber || '',
        doctorName: i.doctorName || '',
        specialtyName: i.specialtyName || '',
        totalAmount: Number(i.totalAmount || 0),
        paidAmount: Number(i.paidAmount || 0),
        discount: Number(i.discount || 0),
        status: i.status,
        notes: i.notes || '',
        date: i.createdAt ? i.createdAt.toISOString().slice(0, 10) : '',
        createdAt: i.createdAt?.toISOString() || new Date().toISOString(),
      }))}
      payments={paymentRows.map((p) => ({
        id: p.id,
        receiptNumber: p.receiptNumber,
        invoiceId: p.invoiceId,
        invoiceNumber: p.invoiceNumber || '',
        patientId: p.patientId || '',
        patientName: p.patientName || 'مريض غير محدد',
        safeName: p.safeName || '',
        methodName: p.methodName || 'نقدي',
        amount: Number(p.amount || 0),
        date: p.paidAt ? p.paidAt.toISOString().slice(0, 10) : '',
        paidAt: p.paidAt?.toISOString() || new Date().toISOString(),
      }))}
      refunds={refundRows.map((r) => ({
        id: r.id,
        invoiceId: r.invoiceId,
        invoiceNumber: r.invoiceNumber || '',
        patientId: r.patientId || '',
        patientName: r.patientName || 'مريض غير محدد',
        amount: Number(r.amount || 0),
        reason: r.reason,
        date: r.createdAt ? r.createdAt.toISOString().slice(0, 10) : '',
        createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
      }))}
    />
  );
}
