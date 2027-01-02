'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, RefreshCw, Banknote, X } from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import { useAuth } from '@/components/AuthProvider';
import { canViewSafeBalance } from '@/lib/permissions';

interface PayableInvoice {
  id: string;
  invoiceNumber: string;
  supplierName: string;
  invoiceDate: string;
  dueDate: string | null;
  isOverdue?: boolean;
  overdueDays?: number;
  paymentStatus: string;
  totalAmount: number;
  paidAmount: number;
  remaining: number;
  notes: string | null;
}

interface SupplierSummary {
  supplierName: string;
  totalBilled: number;
  totalPaid: number;
  remaining: number;
  invoiceCount: number;
}

interface SafeOption {
  id: string;
  name: string;
  currentBalance?: number | null;
}

function fmtMoney(v: number) {
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function PayablesPage() {
  const { dbUser } = useAuth();
  const canSeeSafeBalance = Boolean(
    dbUser && canViewSafeBalance(dbUser.role, dbUser.permissions)
  );
  const [payables, setPayables] = useState<PayableInvoice[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierSummary[]>([]);
  const [safes, setSafes] = useState<SafeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'invoices' | 'suppliers'>('invoices');

  // نافذة سداد دفعة لمورد
  const [payTarget, setPayTarget] = useState<PayableInvoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [safeId, setSafeId] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/finance/payables', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل مستحقات الموردين');
      setPayables(data.payables || []);
      setSuppliers(data.suppliers || []);
      setSafes(data.safes || []);
    } catch (e: any) {
      setError(e.message || 'تعذر التحميل');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredPayables = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payables
      .filter((p) => {
        if (!q) return true;
        return (
          p.supplierName.toLowerCase().includes(q) ||
          p.invoiceNumber.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.remaining - a.remaining);
  }, [payables, search]);

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) =>
      !q ? true : s.supplierName.toLowerCase().includes(q)
    );
  }, [suppliers, search]);

  const totalRemaining = useMemo(
    () => payables.reduce((s, p) => s + p.remaining, 0),
    [payables]
  );

  const overdueSummary = useMemo(() => {
    const overdue = payables.filter((p) => p.isOverdue);
    return {
      count: overdue.length,
      amount: overdue.reduce((s, p) => s + p.remaining, 0),
    };
  }, [payables]);

  const filteredRemaining = useMemo(
    () => filteredPayables.reduce((s, p) => s + p.remaining, 0),
    [filteredPayables]
  );

  const totalSupplierRemaining = useMemo(
    () => filteredSuppliers.reduce((s, x) => s + x.remaining, 0),
    [filteredSuppliers]
  );

  const openPay = (inv: PayableInvoice) => {
    setPayTarget(inv);
    setPayAmount(inv.remaining.toFixed(2));
    setSafeId(safes[0]?.id || '');
    setNotes('');
    setFormError('');
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setSaving(true);
    setFormError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/finance/payables', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          invoiceId: payTarget.id,
          safeId,
          amount: Number(payAmount),
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تسجيل الدفعة');
      setPayTarget(null);
      await loadData();
    } catch (e: any) {
      setFormError(e.message || 'تعذر تسجيل الدفعة');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-5 sm:p-8 max-w-6xl mx-auto w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">مستحقات الموردين</h1>
          <p className="text-xs text-slate-500 mt-1">
            متابعة الفواتير الآجلة والمبالغ المستحقة للموردين وسدادها من الخزائن مباشرة
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="p-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">إجمالي المستحقات للموردين</div>
          <div
            className="text-lg font-bold text-rose-600 mt-1 font-mono tabular-nums"
            dir="ltr"
          >
            EGP {fmtMoney(totalRemaining)}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-rose-200/80">
          <div className="text-xs text-rose-600 font-semibold">
            مديونيات متأخرة الاستحقاق
          </div>
          <div
            className="text-lg font-bold text-rose-700 mt-1 font-mono tabular-nums"
            dir="ltr"
          >
            EGP {fmtMoney(overdueSummary.amount)}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">فواتير شراء غير مسددة بالكامل</div>
          <div className="text-lg font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {payables.length}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">إجمالي المسدد للموردين</div>
          <div
            className="text-lg font-bold text-emerald-600 mt-1 font-mono tabular-nums"
            dir="ltr"
          >
            EGP {fmtMoney(suppliers.reduce((s, x) => s + x.totalPaid, 0))}
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden">
        <div className="px-5 sm:px-7 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم المورد أو رقم الفاتورة..."
              className="w-full border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs outline-none focus:border-emerald-500"
            />
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100/80 border border-slate-200/60">
            <button
              type="button"
              onClick={() => setTab('invoices')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'invoices'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              الفواتير المستحقة
            </button>
            <button
              type="button"
              onClick={() => setTab('suppliers')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'suppliers'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              ملخص حسب المورد
            </button>
          </div>
        </div>

        <div className="px-5 sm:px-7 py-6">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">جاري التحميل...</div>
          ) : tab === 'invoices' ? (
            filteredPayables.length === 0 ? (
              <div className="py-14 text-center text-sm text-slate-400">
                لا توجد مستحقات معلقة للموردين حالياً
              </div>
            ) : (
              <div className="space-y-5">
                {filteredPayables.map((inv) => {
                  const pct =
                    filteredRemaining > 0
                      ? Math.round((inv.remaining / filteredRemaining) * 100)
                      : 0;
                  const barWidth =
                    inv.remaining > 0 ? Math.min(100, Math.max(pct, 1.5)) : 0;

                  return (
                    <div
                      key={inv.id}
                      className="rounded-xl -mx-2 px-2 py-1.5 hover:bg-slate-50/80 transition"
                    >
                      <div className="flex items-baseline justify-between gap-4 mb-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[15px] font-bold text-slate-900 truncate">
                              {inv.supplierName}
                            </span>
                            {inv.isOverdue && (
                              <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold">
                                متأخرة {inv.overdueDays ? `${inv.overdueDays} يوم` : 'السداد'}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-mono text-slate-500">
                              {inv.invoiceNumber}
                            </span>
                            <span>·</span>
                            <span>
                              الإجمالي: {fmtMoney(inv.totalAmount)} · المسدد:{' '}
                              {fmtMoney(inv.paidAmount)}
                            </span>
                            <span>·</span>
                            <span>
                              تاريخ الفاتورة:{' '}
                              {inv.invoiceDate
                                ? new Date(inv.invoiceDate).toLocaleDateString('ar-EG')
                                : '—'}
                            </span>
                            {inv.dueDate && (
                              <>
                                <span>·</span>
                                <span
                                  className={
                                    inv.isOverdue
                                      ? 'text-rose-600 font-bold'
                                      : 'text-amber-700 font-semibold'
                                  }
                                >
                                  الاستحقاق:{' '}
                                  {new Date(inv.dueDate).toLocaleDateString('ar-EG')}
                                </span>
                              </>
                            )}
                            <span>·</span>
                            <button
                              type="button"
                              onClick={() => openPay(inv)}
                              className="text-emerald-600 hover:text-emerald-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Banknote className="w-3.5 h-3.5" />
                              سداد دفعة
                            </button>
                          </div>
                        </div>

                        <div
                          className="flex items-baseline gap-2.5 shrink-0 font-mono tabular-nums"
                          dir="ltr"
                        >
                          <span className="text-[13px] font-semibold text-rose-600">
                            EGP({pct}%)
                          </span>
                          <span className="text-[15px] font-bold text-slate-900">
                            {fmtMoney(inv.remaining)}
                          </span>
                        </div>
                      </div>

                      <div className="w-full h-[7px] rounded-full bg-[#eef2f6] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-rose-400 transition-all duration-300"
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : filteredSuppliers.length === 0 ? (
            <div className="py-14 text-center text-sm text-slate-400">
              لا توجد فواتير موردين مسجلة
            </div>
          ) : (
            <div className="space-y-5">
              {filteredSuppliers.map((sup) => {
                const pct =
                  totalSupplierRemaining > 0
                    ? Math.round((sup.remaining / totalSupplierRemaining) * 100)
                    : 0;
                const barWidth =
                  sup.remaining > 0 ? Math.min(100, Math.max(pct, 1.5)) : 0;

                return (
                  <div key={sup.supplierName}>
                    <div className="flex items-baseline justify-between gap-4 mb-2">
                      <div className="min-w-0">
                        <div className="text-[15px] font-bold text-slate-900 truncate">
                          {sup.supplierName}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {sup.invoiceCount} فاتورة · إجمالي المشتريات:{' '}
                          {fmtMoney(sup.totalBilled)} · المسدد: {fmtMoney(sup.totalPaid)}
                        </div>
                      </div>

                      <div
                        className="flex items-baseline gap-2.5 shrink-0 font-mono tabular-nums"
                        dir="ltr"
                      >
                        <span className="text-[13px] font-semibold text-slate-600">
                          EGP({pct}%)
                        </span>
                        <span className="text-[15px] font-bold text-slate-900">
                          {fmtMoney(sup.remaining)}
                        </span>
                      </div>
                    </div>

                    <div className="w-full h-[7px] rounded-full bg-[#eef2f6] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#10b981] transition-all duration-300"
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* نافذة سداد دفعة لمورد */}
      {payTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPayTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                سداد دفعة لمورد: {payTarget.supplierName}
              </h3>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 rounded-xl p-3.5 flex items-center justify-between text-xs">
              <span className="text-slate-600">
                المتبقي على فاتورة {payTarget.invoiceNumber}
              </span>
              <span className="font-mono font-bold text-rose-600" dir="ltr">
                EGP {fmtMoney(payTarget.remaining)}
              </span>
            </div>

            {formError && (
              <div className="bg-rose-50 text-rose-700 p-3 rounded-xl text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={handlePaySubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  مبلغ السداد (EGP) *
                </label>
                <input
                  required
                  type="number"
                  min="0.01"
                  max={payTarget.remaining}
                  step="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  الخزينة الصارف منها *
                </label>
                <select
                  required
                  value={safeId}
                  onChange={(e) => setSafeId(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-emerald-500"
                >
                  <option value="">اختر الخزينة</option>
                  {safes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {canSeeSafeBalance && s.currentBalance != null
                        ? `${s.name} (الرصيد: ${fmtMoney(Number(s.currentBalance))})`
                        : s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ملاحظات (اختياري)
                </label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="رقم إيصال التحويل أو ملاحظة..."
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'جاري السداد...' : 'تأكيد السداد'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
