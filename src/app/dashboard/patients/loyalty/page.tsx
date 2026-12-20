import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  centerSettings,
  invoices,
  patientLoyaltyTransactions,
  patients,
} from '@/db/schema.ts';
import {
  computeAutoPoints,
  computeLoyaltyTier,
  extractLoyaltySettingsFromTemplates,
} from '@/lib/loyalty-settings';
import LoyaltyClient from './LoyaltyClient';

export const dynamic = 'force-dynamic';

export default async function PatientLoyaltyPage() {
  const [[settingsRow], patientRows, invoiceRows, txRows] = await Promise.all([
    db
      .select({
        printTemplates: centerSettings.printTemplates,
      })
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1),
    db
      .select({
        id: patients.id,
        fullName: patients.fullName,
        fileNumber: patients.fileNumber,
        phone: patients.phone,
        loyaltyPoints: patients.loyaltyPoints,
      })
      .from(patients)
      .orderBy(desc(patients.createdAt)),
    db
      .select({
        patientId: invoices.patientId,
        paidAmount: invoices.paidAmount,
        status: invoices.status,
      })
      .from(invoices),
    db
      .select({
        id: patientLoyaltyTransactions.id,
        patientId: patientLoyaltyTransactions.patientId,
        patientName: patients.fullName,
        patientFileNumber: patients.fileNumber,
        type: patientLoyaltyTransactions.type,
        points: patientLoyaltyTransactions.points,
        amountValue: patientLoyaltyTransactions.amountValue,
        reason: patientLoyaltyTransactions.reason,
        referenceNo: patientLoyaltyTransactions.referenceNo,
        createdAt: patientLoyaltyTransactions.createdAt,
      })
      .from(patientLoyaltyTransactions)
      .leftJoin(patients, eq(patientLoyaltyTransactions.patientId, patients.id))
      .orderBy(desc(patientLoyaltyTransactions.createdAt)),
  ]);

  const loyaltySettings = extractLoyaltySettingsFromTemplates(
    settingsRow?.printTemplates
  );

  const initialTransactions = txRows.map((t) => ({
    id: t.id,
    patientId: t.patientId,
    patientName: t.patientName || 'مريض غير محدد',
    patientFileNumber: t.patientFileNumber || '',
    type: t.type,
    points: Number(t.points || 0),
    amountValue: Number(t.amountValue || 0),
    reason: t.reason,
    referenceNo: t.referenceNo || '',
    createdAt: t.createdAt?.toISOString() || new Date().toISOString(),
  }));

  const initialPatients = patientRows.map((p) => {
    const paidSum = invoiceRows
      .filter((i) => i.patientId === p.id && i.status !== 'CANCELLED')
      .reduce((acc, i) => acc + Number(i.paidAmount || 0), 0);
    const autoPoints = computeAutoPoints(paidSum, loyaltySettings);
    const pTxs = initialTransactions.filter((t) => t.patientId === p.id);
    const manualAdded = pTxs
      .filter((t) => t.type === 'EARN' || t.type === 'BONUS')
      .reduce((acc, t) => acc + t.points, 0);
    const redeemedPoints = pTxs
      .filter((t) => t.type === 'REDEEM' || t.type === 'DEDUCT')
      .reduce((acc, t) => acc + t.points, 0);
    const netPoints = Math.max(0, autoPoints + manualAdded - redeemedPoints);
    const tier = computeLoyaltyTier(netPoints, loyaltySettings);

    return {
      id: p.id,
      fullName: p.fullName,
      fileNumber: p.fileNumber,
      phone: p.phone,
      paidSum,
      autoPoints,
      manualAdded,
      redeemedPoints,
      netPoints,
      tier,
    };
  });

  return (
    <LoyaltyClient
      initialPatients={initialPatients}
      initialTransactions={initialTransactions}
      loyaltySettings={loyaltySettings}
    />
  );
}
