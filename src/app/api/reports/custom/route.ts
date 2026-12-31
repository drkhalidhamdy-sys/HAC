import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  appointments,
  doctors,
  expenseCategories,
  expenses,
  hrPointTransactions,
  inventoryItems,
  invoices,
  patients,
  specialties,
  users,
} from '@/db/schema.ts';
import { parseDateRange, requireReportsAuth } from '@/lib/reports-auth';
import { getLeadSourceLabel } from '@/lib/crm';

export type CustomDatasetId =
  | 'invoices'
  | 'expenses'
  | 'appointments'
  | 'patients'
  | 'inventory'
  | 'employee_points';

export async function GET(req: Request) {
  const auth = await requireReportsAuth(req, 'custom');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const dataset = (searchParams.get('dataset') || 'invoices') as CustomDatasetId;
    const statusFilter = searchParams.get('status') || 'ALL';
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const { isInRange, fromParam, toParam } = parseDateRange(searchParams);
    const hasRange = Boolean(fromParam || toParam);

    if (dataset === 'invoices') {
      const rows = await db
        .select({
          id: invoices.id,
          invoiceNumber: invoices.invoiceNumber,
          patientName: patients.fullName,
          doctorName: doctors.fullName,
          specialtyName: specialties.name,
          subtotal: invoices.subtotal,
          discount: invoices.discount,
          totalAmount: invoices.totalAmount,
          paidAmount: invoices.paidAmount,
          status: invoices.status,
          createdAt: invoices.createdAt,
        })
        .from(invoices)
        .leftJoin(patients, eq(invoices.patientId, patients.id))
        .leftJoin(doctors, eq(invoices.doctorId, doctors.id))
        .leftJoin(specialties, eq(invoices.specialtyId, specialties.id))
        .orderBy(desc(invoices.createdAt))
        .limit(500);

      const filtered = rows.filter((r) => {
        if (hasRange && !isInRange(r.createdAt)) return false;
        if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
        if (!search) return true;
        return (
          r.invoiceNumber.toLowerCase().includes(search) ||
          (r.patientName || '').toLowerCase().includes(search) ||
          (r.doctorName || '').toLowerCase().includes(search) ||
          (r.specialtyName || '').toLowerCase().includes(search)
        );
      });

      const totalBilled = filtered.reduce((s, r) => s + Number(r.totalAmount || 0), 0);
      const totalPaid = filtered.reduce((s, r) => s + Number(r.paidAmount || 0), 0);

      return NextResponse.json({
        dataset,
        columns: [
          { key: 'invoiceNumber', label: 'رقم الفاتورة' },
          { key: 'date', label: 'التاريخ' },
          { key: 'patientName', label: 'المريض' },
          { key: 'doctorName', label: 'الطبيب' },
          { key: 'specialtyName', label: 'التخصص' },
          { key: 'totalAmount', label: 'الإجمالي' },
          { key: 'paidAmount', label: 'المدفوع' },
          { key: 'remaining', label: 'المتبقي' },
          { key: 'status', label: 'الحالة' },
        ],
        summary: [
          { label: 'عدد الفواتير', value: String(filtered.length) },
          { label: 'إجمالي الفواتير', value: `${totalBilled.toFixed(2)} ج.م` },
          { label: 'إجمالي المحصّل', value: `${totalPaid.toFixed(2)} ج.م` },
          { label: 'المتبقي', value: `${Math.max(0, totalBilled - totalPaid).toFixed(2)} ج.م` },
        ],
        rows: filtered.map((r) => ({
          id: r.id,
          invoiceNumber: r.invoiceNumber,
          date: r.createdAt ? r.createdAt.toISOString().slice(0, 10) : '—',
          patientName: r.patientName || '—',
          doctorName: r.doctorName || '—',
          specialtyName: r.specialtyName || '—',
          totalAmount: Number(r.totalAmount || 0).toFixed(2),
          paidAmount: Number(r.paidAmount || 0).toFixed(2),
          remaining: Math.max(0, Number(r.totalAmount || 0) - Number(r.paidAmount || 0)).toFixed(2),
          status: r.status,
        })),
      });
    }

    if (dataset === 'expenses') {
      const rows = await db
        .select({
          id: expenses.id,
          voucherNo: expenses.voucherNo,
          categoryName: expenseCategories.name,
          amount: expenses.amount,
          description: expenses.description,
          expenseDate: expenses.expenseDate,
        })
        .from(expenses)
        .leftJoin(expenseCategories, eq(expenses.categoryId, expenseCategories.id))
        .orderBy(desc(expenses.expenseDate))
        .limit(500);

      const filtered = rows.filter((r) => {
        if (hasRange && !isInRange(r.expenseDate)) return false;
        if (!search) return true;
        return (
          r.voucherNo.toLowerCase().includes(search) ||
          (r.categoryName || '').toLowerCase().includes(search) ||
          (r.description || '').toLowerCase().includes(search)
        );
      });

      const totalAmount = filtered.reduce((s, r) => s + Number(r.amount || 0), 0);

      return NextResponse.json({
        dataset,
        columns: [
          { key: 'voucherNo', label: 'رقم السند' },
          { key: 'date', label: 'التاريخ' },
          { key: 'categoryName', label: 'بند المصروف' },
          { key: 'description', label: 'البيان' },
          { key: 'amount', label: 'المبلغ (ج.م)' },
        ],
        summary: [
          { label: 'عدد السندات', value: String(filtered.length) },
          { label: 'إجمالي المصروفات', value: `${totalAmount.toFixed(2)} ج.م` },
          {
            label: 'متوسط السند',
            value: `${filtered.length > 0 ? (totalAmount / filtered.length).toFixed(2) : '0.00'} ج.م`,
          },
        ],
        rows: filtered.map((r) => ({
          id: r.id,
          voucherNo: r.voucherNo,
          date: r.expenseDate ? r.expenseDate.toISOString().slice(0, 10) : '—',
          categoryName: r.categoryName || 'مصروف عام',
          description: r.description || '—',
          amount: Number(r.amount || 0).toFixed(2),
        })),
      });
    }

    if (dataset === 'appointments') {
      const rows = await db
        .select({
          id: appointments.id,
          patientName: patients.fullName,
          patientPhone: patients.phone,
          doctorName: doctors.fullName,
          specialtyName: specialties.name,
          status: appointments.status,
          appointmentDate: appointments.appointmentDate,
          startTime: appointments.timeSlot,
        })
        .from(appointments)
        .leftJoin(patients, eq(appointments.patientId, patients.id))
        .leftJoin(doctors, eq(appointments.doctorId, doctors.id))
        .leftJoin(specialties, eq(appointments.specialtyId, specialties.id))
        .orderBy(desc(appointments.appointmentDate))
        .limit(500);

      const filtered = rows.filter((r) => {
        if (hasRange && !isInRange(r.appointmentDate)) return false;
        if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
        if (!search) return true;
        return (
          (r.patientName || '').toLowerCase().includes(search) ||
          (r.doctorName || '').toLowerCase().includes(search) ||
          (r.specialtyName || '').toLowerCase().includes(search)
        );
      });

      const completed = filtered.filter(
        (r) => r.status === 'COMPLETED' || r.status === 'CHECKED_OUT'
      ).length;

      return NextResponse.json({
        dataset,
        columns: [
          { key: 'date', label: 'التاريخ' },
          { key: 'startTime', label: 'الوقت' },
          { key: 'patientName', label: 'المريض' },
          { key: 'patientPhone', label: 'الهاتف' },
          { key: 'doctorName', label: 'الطبيب' },
          { key: 'specialtyName', label: 'التخصص' },
          { key: 'status', label: 'الحالة' },
        ],
        summary: [
          { label: 'إجمالي المواعيد', value: String(filtered.length) },
          { label: 'المكتملة', value: String(completed) },
          {
            label: 'نسبة الإتمام',
            value: `${filtered.length > 0 ? Math.round((completed / filtered.length) * 100) : 0}%`,
          },
        ],
        rows: filtered.map((r) => ({
          id: r.id,
          date: r.appointmentDate ? r.appointmentDate.toISOString().slice(0, 10) : '—',
          startTime: r.startTime || '—',
          patientName: r.patientName || '—',
          patientPhone: r.patientPhone || '—',
          doctorName: r.doctorName || '—',
          specialtyName: r.specialtyName || '—',
          status: r.status,
        })),
      });
    }

    if (dataset === 'patients') {
      const rows = await db
        .select()
        .from(patients)
        .orderBy(desc(patients.createdAt))
        .limit(500);

      const filtered = rows.filter((r) => {
        if (hasRange && !isInRange(r.createdAt)) return false;
        if (!search) return true;
        return (
          r.fullName.toLowerCase().includes(search) ||
          r.fileNumber.toLowerCase().includes(search) ||
          r.phone.toLowerCase().includes(search) ||
          (r.leadSource || '').toLowerCase().includes(search) ||
          getLeadSourceLabel(r.leadSource).toLowerCase().includes(search)
        );
      });

      return NextResponse.json({
        dataset,
        columns: [
          { key: 'fileNumber', label: 'رقم الملف' },
          { key: 'fullName', label: 'اسم المريض' },
          { key: 'phone', label: 'الهاتف' },
          { key: 'gender', label: 'النوع' },
          { key: 'leadSource', label: 'مصدر المعرفة' },
          { key: 'loyaltyPoints', label: 'نقاط الولاء' },
          { key: 'createdAt', label: 'تاريخ التسجيل' },
        ],
        summary: [
          { label: 'عدد المرضى', value: String(filtered.length) },
          {
            label: 'إجمالي نقاط الولاء',
            value: String(filtered.reduce((s, r) => s + Number(r.loyaltyPoints || 0), 0)),
          },
        ],
        rows: filtered.map((r) => ({
          id: r.id,
          fileNumber: r.fileNumber,
          fullName: r.fullName,
          phone: r.phone,
          gender: r.gender || '—',
          leadSource: getLeadSourceLabel(r.leadSource),
          loyaltyPoints: String(r.loyaltyPoints || 0),
          createdAt: r.createdAt ? r.createdAt.toISOString().slice(0, 10) : '—',
        })),
      });
    }

    if (dataset === 'inventory') {
      const rows = await db
        .select()
        .from(inventoryItems)
        .where(eq(inventoryItems.isActive, true))
        .orderBy(inventoryItems.name);

      const filtered = rows.filter((r) => {
        if (statusFilter === 'LOW' && r.mainStockQty > r.minStockAlert) return false;
        if (statusFilter === 'OUT' && r.mainStockQty > 0) return false;
        if (!search) return true;
        return (
          r.name.toLowerCase().includes(search) ||
          (r.sku || '').toLowerCase().includes(search) ||
          r.category.toLowerCase().includes(search)
        );
      });

      const totalVal = filtered.reduce(
        (s, r) => s + Number(r.mainStockQty || 0) * Number(r.unitCost || 0),
        0
      );

      return NextResponse.json({
        dataset,
        columns: [
          { key: 'sku', label: 'الكود' },
          { key: 'name', label: 'الصنف' },
          { key: 'category', label: 'التصنيف' },
          { key: 'unit', label: 'الوحدة' },
          { key: 'mainStockQty', label: 'الرصيد' },
          { key: 'minStockAlert', label: 'الحد الأدنى' },
          { key: 'unitCost', label: 'تكلفة الوحدة' },
          { key: 'stockValue', label: 'القيمة الإجمالية' },
        ],
        summary: [
          { label: 'عدد الأصناف', value: String(filtered.length) },
          { label: 'قيمة المخزون', value: `${totalVal.toFixed(2)} ج.م` },
          {
            label: 'نواقص',
            value: String(filtered.filter((r) => r.mainStockQty <= r.minStockAlert).length),
          },
        ],
        rows: filtered.map((r) => ({
          id: r.id,
          sku: r.sku || '—',
          name: r.name,
          category: r.category,
          unit: r.unit,
          mainStockQty: String(r.mainStockQty),
          minStockAlert: String(r.minStockAlert),
          unitCost: Number(r.unitCost || 0).toFixed(2),
          stockValue: (Number(r.mainStockQty || 0) * Number(r.unitCost || 0)).toFixed(2),
        })),
      });
    }

    // employee_points
    const rows = await db
      .select({
        id: hrPointTransactions.id,
        employeeName: users.fullName,
        sourceType: hrPointTransactions.sourceType,
        title: hrPointTransactions.title,
        points: hrPointTransactions.points,
        pointValue: hrPointTransactions.pointValueSnapshot,
        month: hrPointTransactions.month,
        createdAt: hrPointTransactions.createdAt,
      })
      .from(hrPointTransactions)
      .leftJoin(users, eq(hrPointTransactions.employeeId, users.id))
      .orderBy(desc(hrPointTransactions.createdAt))
      .limit(500);

    const filtered = rows.filter((r) => {
      if (hasRange && !isInRange(r.createdAt)) return false;
      if (!search) return true;
      return (
        (r.employeeName || '').toLowerCase().includes(search) ||
        r.title.toLowerCase().includes(search) ||
        r.sourceType.toLowerCase().includes(search)
      );
    });

    const totalPts = filtered.reduce((s, r) => s + Number(r.points || 0), 0);
    const totalVal = filtered.reduce(
      (s, r) => s + Number(r.points || 0) * Number(r.pointValue || 1),
      0
    );

    return NextResponse.json({
      dataset,
      columns: [
        { key: 'date', label: 'التاريخ' },
        { key: 'employeeName', label: 'الموظف' },
        { key: 'sourceType', label: 'المصدر' },
        { key: 'title', label: 'البيان' },
        { key: 'points', label: 'النقاط' },
        { key: 'value', label: 'القيمة المالية (ج.م)' },
        { key: 'month', label: 'الشهر' },
      ],
      summary: [
        { label: 'عدد الحركات', value: String(filtered.length) },
        { label: 'إجمالي النقاط', value: totalPts.toFixed(2) },
        { label: 'إجمالي القيمة', value: `${totalVal.toFixed(2)} ج.م` },
      ],
      rows: filtered.map((r) => ({
        id: r.id,
        date: r.createdAt ? r.createdAt.toISOString().slice(0, 10) : '—',
        employeeName: r.employeeName || '—',
        sourceType: r.sourceType,
        title: r.title,
        points: Number(r.points || 0).toFixed(2),
        value: (Number(r.points || 0) * Number(r.pointValue || 1)).toFixed(2),
        month: r.month,
      })),
    });
  } catch (error) {
    console.error('GET /api/reports/custom error:', error);
    return NextResponse.json(
      { error: 'تعذر تشغيل التقرير المخصص' },
      { status: 500 }
    );
  }
}
