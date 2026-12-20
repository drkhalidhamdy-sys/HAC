'use client';

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { formatEGP } from '@/lib/safes';

export interface StatementPatientRow {
  id: string;
  fullName: string;
  fileNumber: string;
  phone: string;
}

export interface StatementInvoiceRow {
  id: string;
  invoiceNumber: string;
  patientId: string;
  patientName: string;
  patientFileNumber: string;
  doctorName: string;
  specialtyName: string;
  totalAmount: number;
  paidAmount: number;
  discount: number;
  status: string;
  notes: string;
  date: string;
  createdAt: string;
}

export interface StatementPaymentRow {
  id: string;
  receiptNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  patientId: string;
  patientName: string;
  safeName: string;
  methodName: string;
  amount: number;
  date: string;
  paidAt: string;
}

export interface StatementRefundRow {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  patientId: string;
  patientName: string;
  amount: number;
  reason: string;
  date: string;
  createdAt: string;
}

interface LedgerEntry {
  id: string;
  date: string;
  timestamp: string;
  patientId: string;
  patientName: string;
  kind: 'INVOICE' | 'PAYMENT' | 'REFUND';
  refNumber: string;
  description: string;
  debit: number; // مستحق على المريض
  credit: number; // مدفوع من المريض
}

export default function PatientStatementClient({
  patients = [],
  invoices = [],
  payments = [],
  refunds = [],
}: {
  patients: StatementPatientRow[];
  invoices: StatementInvoiceRow[];
  payments: StatementPaymentRow[];
  refunds: StatementRefundRow[];
}) {
  const [selectedPatientId, setSelectedPatientId] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [balanceFilter, setBalanceFilter] = useState<'ALL' | 'DUE' | 'SETTLED'>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [activeTab, setActiveTab] = useState<'SUMMARY' | 'LEDGER'>('SUMMARY');

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) || null,
    [patients, selectedPatientId]
  );

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (selectedPatientId !== 'ALL' && inv.patientId !== selectedPatientId) {
        return false;
      }
      if (dateFrom && inv.date < dateFrom) return false;
      if (dateTo && inv.date > dateTo) return false;
      return true;
    });
  }, [invoices, selectedPatientId, dateFrom, dateTo]);

  const filteredPayments = useMemo(() => {
    return payments.filter((pay) => {
      if (selectedPatientId !== 'ALL' && pay.patientId !== selectedPatientId) {
        return false;
      }
      if (dateFrom && pay.date < dateFrom) return false;
      if (dateTo && pay.date > dateTo) return false;
      return true;
    });
  }, [payments, selectedPatientId, dateFrom, dateTo]);

  const filteredRefunds = useMemo(() => {
    return refunds.filter((ref) => {
      if (selectedPatientId !== 'ALL' && ref.patientId !== selectedPatientId) {
        return false;
      }
      if (dateFrom && ref.date < dateFrom) return false;
      if (dateTo && ref.date > dateTo) return false;
      return true;
    });
  }, [refunds, selectedPatientId, dateFrom, dateTo]);

  const patientSummaries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const map = new Map<
      string,
      {
        patient: StatementPatientRow;
        invoicesCount: number;
        totalBilled: number;
        totalPaid: number;
        totalRefunded: number;
        balance: number;
      }
    >();

    for (const p of patients) {
      if (selectedPatientId !== 'ALL' && p.id !== selectedPatientId) continue;
      map.set(p.id, {
        patient: p,
        invoicesCount: 0,
        totalBilled: 0,
        totalPaid: 0,
        totalRefunded: 0,
        balance: 0,
      });
    }

    for (const inv of filteredInvoices) {
      if (inv.status === 'CANCELLED') continue;
      const entry = map.get(inv.patientId);
      if (!entry) continue;
      entry.invoicesCount += 1;
      entry.totalBilled += Number(inv.totalAmount || 0);
      entry.totalPaid += Number(inv.paidAmount || 0);
    }

    for (const ref of filteredRefunds) {
      const entry = map.get(ref.patientId);
      if (!entry) continue;
      entry.totalRefunded += Number(ref.amount || 0);
    }

    return Array.from(map.values())
      .map((row) => ({
        ...row,
        balance: Math.max(0, row.totalBilled - row.totalPaid),
      }))
      .filter((row) => {
        if (balanceFilter === 'DUE' && row.balance <= 0.01) return false;
        if (balanceFilter === 'SETTLED' && row.balance > 0.01) return false;
        if (q) {
          const hay = [
            row.patient.fullName,
            row.patient.fileNumber,
            row.patient.phone,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.balance - a.balance || b.totalBilled - a.totalBilled);
  }, [patients, selectedPatientId, filteredInvoices, filteredRefunds, balanceFilter, searchQuery]);

  const ledgerEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rows: LedgerEntry[] = [];

    for (const inv of filteredInvoices) {
      if (inv.status === 'CANCELLED') continue;
      rows.push({
        id: `inv-${inv.id}`,
        date: inv.date,
        timestamp: inv.createdAt,
        patientId: inv.patientId,
        patientName: inv.patientName,
        kind: 'INVOICE',
        refNumber: inv.invoiceNumber,
        description: `فاتورة خدمات طبية${inv.specialtyName ? ` (${inv.specialtyName})` : ''}${inv.doctorName ? ` — د. ${inv.doctorName}` : ''}`,
        debit: Number(inv.totalAmount || 0),
        credit: 0,
      });
    }

    for (const pay of filteredPayments) {
      rows.push({
        id: `pay-${pay.id}`,
        date: pay.date,
        timestamp: pay.paidAt,
        patientId: pay.patientId,
        patientName: pay.patientName,
        kind: 'PAYMENT',
        refNumber: pay.receiptNumber,
        description: `سند قبض للفاتورة ${pay.invoiceNumber} — ${pay.methodName}${pay.safeName ? ` (${pay.safeName})` : ''}`,
        debit: 0,
        credit: Number(pay.amount || 0),
      });
    }

    for (const ref of filteredRefunds) {
      rows.push({
        id: `ref-${ref.id}`,
        date: ref.date,
        timestamp: ref.createdAt,
        patientId: ref.patientId,
        patientName: ref.patientName,
        kind: 'REFUND',
        refNumber: ref.invoiceNumber,
        description: `مرتجع مالي: ${ref.reason}`,
        debit: Number(ref.amount || 0),
        credit: 0,
      });
    }

    const filtered = rows
      .filter((r) => {
        if (!q) return true;
        return [r.patientName, r.refNumber, r.description]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    let running = 0;
    return filtered.map((r) => {
      running = running + r.debit - r.credit;
      return { ...r, runningBalance: running };
    });
  }, [filteredInvoices, filteredPayments, filteredRefunds, searchQuery]);

  const totals = useMemo(() => {
    const totalBilled = filteredInvoices
      .filter((i) => i.status !== 'CANCELLED')
      .reduce((acc, i) => acc + Number(i.totalAmount || 0), 0);
    const totalPaid = filteredInvoices
      .filter((i) => i.status !== 'CANCELLED')
      .reduce((acc, i) => acc + Number(i.paidAmount || 0), 0);
    const totalRefunded = filteredRefunds.reduce(
      (acc, r) => acc + Number(r.amount || 0),
      0
    );
    const remaining = Math.max(0, totalBilled - totalPaid);
    return { totalBilled, totalPaid, totalRefunded, remaining };
  }, [filteredInvoices, filteredRefunds]);

  const hasActiveFilters =
    selectedPatientId !== 'ALL' ||
    Boolean(searchQuery.trim()) ||
    balanceFilter !== 'ALL' ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const resetFilters = () => {
    setSelectedPatientId('ALL');
    setSearchQuery('');
    setBalanceFilter('ALL');
    setDateFrom('');
    setDateTo('');
  };

  const handleSelectPatientDetail = (pid: string) => {
    setSelectedPatientId(pid);
    setActiveTab('LEDGER');
  };

  const handleExportCsv = () => {
    const bom = '\uFEFF';
    const headers = ['التاريخ', 'المريض', 'نوع الحركة', 'المرجع', 'البيان', 'مدين (مستحق)', 'دائن (مدفوع)', 'الرصيد التراكمي'];
    const lines = ledgerEntries.map((r) => [
      r.date,
      `"${r.patientName.replace(/"/g, '""')}"`,
      r.kind === 'INVOICE' ? 'فاتورة' : r.kind === 'PAYMENT' ? 'دفعة سداد' : 'مرتجع',
      r.refNumber,
      `"${r.description.replace(/"/g, '""')}"`,
      r.debit.toFixed(2),
      r.credit.toFixed(2),
      r.runningBalance.toFixed(2),
    ]);
    const csv = bom + [headers.join(','), ...lines.map((l) => l.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `patient-statement-${selectedPatient ? selectedPatient.fileNumber : 'all'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 w-full space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <FileSpreadsheet className="w-6 h-6 text-sky-600" />
            كشف حساب مريض
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            متابعة الفواتير الصادرة، سندات القبض، المرتجعات، والرصيد المتبقي لكل مريض
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            تصدير CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            طباعة كشف الحساب
          </button>
        </div>
      </div>

      {/* Selected Patient Banner */}
      {selectedPatient && (
        <div className="bg-white rounded-2xl border border-sky-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center">
              <UserCheck className="w-5 h-5" />
            </span>
            <div>
              <div className="font-bold text-slate-900">
                {selectedPatient.fullName}
                <span className="mr-2 text-xs font-mono text-sky-700 bg-sky-50 px-2 py-0.5 rounded">
                  {selectedPatient.fileNumber}
                </span>
              </div>
              <div className="text-xs text-slate-500 font-mono mt-0.5">
                {selectedPatient.phone}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedPatientId('ALL');
              setActiveTab('SUMMARY');
            }}
            className="text-xs font-semibold text-sky-700 hover:underline cursor-pointer print:hidden"
          >
            عرض جميع المرضى
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              إجمالي الفواتير
            </span>
            <span className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatEGP(totals.totalBilled)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {filteredInvoices.filter((i) => i.status !== 'CANCELLED').length} فاتورة
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              إجمالي المدفوعات
            </span>
            <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <ArrowDownLeft className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
            {formatEGP(totals.totalPaid)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {filteredPayments.length} سند قبض مسجل
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              إجمالي المرتجعات
            </span>
            <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <ArrowUpRight className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-amber-700 font-mono tabular-nums">
            {formatEGP(totals.totalRefunded)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {filteredRefunds.length} عملية مرتجع
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              الرصيد المتبقي (المديونية)
            </span>
            <span className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </span>
          </div>
          <div
            className={`mt-3 text-2xl font-bold font-mono tabular-nums ${
              totals.remaining > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {formatEGP(totals.remaining)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {totals.remaining > 0 ? 'مبالغ مستحقة التحصيل' : 'الحساب خالص بالكامل'}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70">
            <button
              type="button"
              onClick={() => setActiveTab('SUMMARY')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'SUMMARY'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ملخص حسابات المرضى ({patientSummaries.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('LEDGER')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'LEDGER'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              كشف الحركة التفصيلي ({ledgerEntries.length})
            </button>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              إعادة ضبط الفلاتر
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث باسم المريض، رقم فاتورة..."
              className="w-full pr-9 pl-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <select
            value={selectedPatientId}
            onChange={(e) => {
              setSelectedPatientId(e.target.value);
              if (e.target.value !== 'ALL') setActiveTab('LEDGER');
            }}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
          >
            <option value="ALL">كل المرضى ({patients.length})</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName} ({p.fileNumber})
              </option>
            ))}
          </select>

          <select
            value={balanceFilter}
            onChange={(e) => setBalanceFilter(e.target.value as any)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
          >
            <option value="ALL">كل الأرصدة</option>
            <option value="DUE">عليهم مديونية متبقية</option>
            <option value="SETTLED">مسدد بالكامل</option>
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            title="من تاريخ"
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none font-mono"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            title="إلى تاريخ"
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none font-mono"
          />
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {activeTab === 'SUMMARY' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-right">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="py-3.5 px-4">المريض</th>
                  <th className="py-3.5 px-4">الهاتف</th>
                  <th className="py-3.5 px-4">عدد الفواتير</th>
                  <th className="py-3.5 px-4">إجمالي الفواتير</th>
                  <th className="py-3.5 px-4">المدفوع</th>
                  <th className="py-3.5 px-4">المرتجعات</th>
                  <th className="py-3.5 px-4">المتبقي</th>
                  <th className="py-3.5 px-4 text-center print:hidden">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {patientSummaries.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 px-4 text-center text-slate-400">
                      <AlertCircle className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                      لا توجد حسابات مرضى مطابقة للفلتر
                    </td>
                  </tr>
                ) : (
                  patientSummaries.map((row) => (
                    <tr
                      key={row.patient.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="inline-flex items-center gap-2 whitespace-nowrap">
                          <span className="font-semibold text-slate-900">
                            {row.patient.fullName}
                          </span>
                          <span
                            className="text-xs text-slate-500 font-mono bg-slate-100 px-1.5 py-0.5 rounded"
                            dir="ltr"
                          >
                            {row.patient.fileNumber}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-600">
                        {row.patient.phone}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                        {row.invoicesCount}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-slate-900">
                        {formatEGP(row.totalBilled)}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-emerald-700">
                        {formatEGP(row.totalPaid)}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-amber-700">
                        {formatEGP(row.totalRefunded)}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums font-bold">
                        <span
                          className={
                            row.balance > 0 ? 'text-rose-700' : 'text-emerald-700'
                          }
                        >
                          {formatEGP(row.balance)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center print:hidden">
                        <button
                          type="button"
                          onClick={() => handleSelectPatientDetail(row.patient.id)}
                          className="px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold transition-colors cursor-pointer"
                        >
                          كشف تفصيلي
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="py-3.5 px-4">التاريخ</th>
                  <th className="py-3.5 px-4">المريض</th>
                  <th className="py-3.5 px-4">نوع الحركة</th>
                  <th className="py-3.5 px-4">المرجع</th>
                  <th className="py-3.5 px-4">البيان</th>
                  <th className="py-3.5 px-4">مدين (مستحق)</th>
                  <th className="py-3.5 px-4">دائن (مدفوع)</th>
                  <th className="py-3.5 px-4">الرصيد</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {ledgerEntries.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 px-4 text-center text-slate-400">
                      لا توجد حركات مالية في الفترة المحددة
                    </td>
                  </tr>
                ) : (
                  ledgerEntries.map((row) => (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-600">
                        {row.date}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-900">
                        {row.patientName}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                            row.kind === 'INVOICE'
                              ? 'bg-sky-50 text-sky-700 border-sky-200'
                              : row.kind === 'PAYMENT'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {row.kind === 'INVOICE'
                            ? 'فاتورة'
                            : row.kind === 'PAYMENT'
                            ? 'سند قبض'
                            : 'مرتجع'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-700">
                        {row.refNumber}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 max-w-md">
                        {row.description}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-900">
                        {row.debit > 0 ? formatEGP(row.debit) : '—'}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-emerald-700 font-semibold">
                        {row.credit > 0 ? formatEGP(row.credit) : '—'}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums font-bold text-slate-900">
                        {formatEGP(row.runningBalance)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
