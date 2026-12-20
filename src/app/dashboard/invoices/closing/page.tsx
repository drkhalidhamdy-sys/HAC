'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, RefreshCw, CheckCircle2, X } from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';

interface SafeSummary {
  id: string;
  name: string;
  type: string;
  currentBalance: number;
  todayIncome: number;
  todayExpense: number;
  todayTxCount: number;
  isClosedToday: boolean;
}

interface ClosingRecord {
  id: string;
  safeId: string;
  safeName: string;
  closingDate: string;
  expectedBalance: number;
  actualBalance: number;
  difference: number;
  isClosed: boolean;
  closedByName: string;
}

function fmtMoney(v: number) {
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function DailyClosingPage() {
  const [safes, setSafes] = useState<SafeSummary[]>([]);
  const [closings, setClosings] = useState<ClosingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // نافذة اعتماد إقفال خزينة
  const [targetSafe, setTargetSafe] = useState<SafeSummary | null>(null);
  const [closingDate, setClosingDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [actualBalance, setActualBalance] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/finance/safe-closing', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل بيانات الجرد والإقفال');
      setSafes(data.safes || []);
      setClosings(data.closings || []);
    } catch (e: any) {
      setError(e.message || 'تعذر تحميل البيانات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totals = useMemo(() => {
    const totalBalance = safes.reduce((s, x) => s + Number(x.currentBalance || 0), 0);
    const totalTodayIncome = safes.reduce((s, x) => s + Number(x.todayIncome || 0), 0);
    const totalTodayExpense = safes.reduce((s, x) => s + Number(x.todayExpense || 0), 0);
    const closedCount = safes.filter((x) => x.isClosedToday).length;
    return { totalBalance, totalTodayIncome, totalTodayExpense, closedCount };
  }, [safes]);

  const openCloseModal = (safe: SafeSummary) => {
    setTargetSafe(safe);
    setActualBalance(String(Number(safe.currentBalance || 0).toFixed(2)));
    setClosingDate(new Date().toISOString().slice(0, 10));
    setSubmitError('');
  };

  const handleConfirmClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetSafe) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/finance/safe-closing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          safeId: targetSafe.id,
          closingDate,
          actualBalance: Number(actualBalance),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر اعتماد الإقفال');
      setTargetSafe(null);
      await loadData();
    } catch (e: any) {
      setSubmitError(e.message || 'تعذر اعتماد الإقفال');
    } finally {
      setSubmitting(false);
    }
  };

  const liveDiff =
    targetSafe && actualBalance !== ''
      ? Math.round((Number(actualBalance) - Number(targetSafe.currentBalance || 0)) * 100) /
        100
      : 0;

  return (
    <div className="p-5 sm:p-8 max-w-6xl mx-auto w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">الجرد والإقفال اليومي</h1>
          <p className="text-xs text-slate-500 mt-1">
            مطابقة النقدية الفعلية بالخزائن مع الرصيد الدفتري واعتماد إغلاق اليومية
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="p-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
          title="تحديث"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* مؤشرات سريعة */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">إجمالي أرصدة الخزائن</div>
          <div
            className="text-lg font-bold text-slate-900 mt-1 font-mono tabular-nums"
            dir="ltr"
          >
            EGP {fmtMoney(totals.totalBalance)}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">وارد اليوم</div>
          <div
            className="text-lg font-bold text-emerald-600 mt-1 font-mono tabular-nums"
            dir="ltr"
          >
            EGP {fmtMoney(totals.totalTodayIncome)}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">منصرف اليوم</div>
          <div
            className="text-lg font-bold text-rose-600 mt-1 font-mono tabular-nums"
            dir="ltr"
          >
            EGP {fmtMoney(totals.totalTodayExpense)}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">خزائن مقفلة اليوم</div>
          <div className="text-lg font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {totals.closedCount} / {safes.length}
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs">
          {error}
        </div>
      )}

      {/* حالة الخزائن اليوم */}
      <div className="bg-white rounded-2xl border border-slate-200/70 px-5 sm:px-7 py-6">
        <h2 className="text-sm font-bold text-slate-900 mb-5">الخزائن المتاحة للجرد والإقفال</h2>
        {loading ? (
          <div className="py-10 text-center text-xs text-slate-400">
            جاري تحميل بيانات الخزائن...
          </div>
        ) : safes.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            لا توجد خزائن نشطة مسجلة حالياً
          </div>
        ) : (
          <div className="space-y-5">
            {safes.map((safe) => {
              const bal = Number(safe.currentBalance || 0);
              const pct =
                totals.totalBalance > 0
                  ? Math.round((Math.max(0, bal) / totals.totalBalance) * 100)
                  : 0;
              const barWidth = bal > 0 ? Math.min(100, Math.max(pct, 1.5)) : 0;

              return (
                <div
                  key={safe.id}
                  className="rounded-xl -mx-2 px-2 py-1.5 hover:bg-slate-50/80 transition"
                >
                  <div className="flex items-baseline justify-between gap-4 mb-2">
                    <div className="min-w-0">
                      <div className="text-[15px] font-bold text-slate-900 truncate">
                        {safe.name}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>وارد اليوم: EGP {fmtMoney(safe.todayIncome)}</span>
                        <span>·</span>
                        <span>منصرف اليوم: EGP {fmtMoney(safe.todayExpense)}</span>
                        <span>·</span>
                        <span>{safe.todayTxCount} حركة</span>
                        <span>·</span>
                        {safe.isClosedToday ? (
                          <span className="text-emerald-600 font-semibold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> تم الإقفال اليوم
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openCloseModal(safe)}
                            className="text-emerald-600 hover:text-emerald-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Lock className="w-3 h-3" /> جرد وإقفال الآن
                          </button>
                        )}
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
                        {fmtMoney(bal)}
                      </span>
                    </div>
                  </div>

                  <div className="w-full h-[7px] rounded-full bg-[#eef2f6] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        safe.isClosedToday ? 'bg-[#10b981]' : 'bg-sky-500'
                      }`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* سجل الإقفالات السابقة */}
      <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden">
        <div className="px-5 sm:px-7 py-4 border-b border-slate-100">
          <h2 className="text-sm font-bold text-slate-900">سجل الإقفالات اليومية المعتمدة</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50/70 border-b border-slate-100 text-slate-500 font-semibold">
              <tr>
                <th className="px-5 py-3.5">التاريخ</th>
                <th className="px-5 py-3.5">الخزينة</th>
                <th className="px-5 py-3.5">الرصيد الدفتري</th>
                <th className="px-5 py-3.5">الجرد الفعلي</th>
                <th className="px-5 py-3.5">الفارق (العجز / الزيادة)</th>
                <th className="px-5 py-3.5">بواسطة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {closings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-10 text-center text-slate-400">
                    لا توجد إقفالات يومية مسجلة حتى الآن
                  </td>
                </tr>
              ) : (
                closings.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 font-mono text-slate-600">
                      {c.closingDate
                        ? new Date(c.closingDate).toISOString().slice(0, 10)
                        : '—'}
                    </td>
                    <td className="px-5 py-3.5 font-bold text-slate-900">{c.safeName}</td>
                    <td
                      className="px-5 py-3.5 font-mono tabular-nums text-slate-700"
                      dir="ltr"
                    >
                      {fmtMoney(Number(c.expectedBalance || 0))}
                    </td>
                    <td
                      className="px-5 py-3.5 font-mono tabular-nums font-bold text-slate-900"
                      dir="ltr"
                    >
                      {fmtMoney(Number(c.actualBalance || 0))}
                    </td>
                    <td
                      className={`px-5 py-3.5 font-mono tabular-nums font-bold ${
                        c.difference === 0
                          ? 'text-emerald-600'
                          : c.difference > 0
                            ? 'text-sky-600'
                            : 'text-rose-600'
                      }`}
                      dir="ltr"
                    >
                      {c.difference > 0 ? '+' : ''}
                      {fmtMoney(Number(c.difference || 0))}
                    </td>
                    <td className="px-5 py-3.5 text-slate-500">{c.closedByName}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* نافذة اعتماد الجرد والإقفال */}
      {targetSafe && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setTargetSafe(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                جرد وإقفال: {targetSafe.name}
              </h3>
              <button
                type="button"
                onClick={() => setTargetSafe(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 rounded-xl p-3.5 flex items-center justify-between text-xs">
              <span className="text-slate-600">الرصيد الدفتري المتوقع</span>
              <span className="font-mono font-bold text-slate-900" dir="ltr">
                EGP {fmtMoney(Number(targetSafe.currentBalance || 0))}
              </span>
            </div>

            {submitError && (
              <div className="bg-rose-50 text-rose-700 p-3 rounded-xl text-xs">
                {submitError}
              </div>
            )}

            <form onSubmit={handleConfirmClose} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  تاريخ الإقفال *
                </label>
                <input
                  required
                  type="date"
                  value={closingDate}
                  onChange={(e) => setClosingDate(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  النقدية الفعلية بعد الجرد (EGP) *
                </label>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={actualBalance}
                  onChange={(e) => setActualBalance(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex items-center justify-between text-xs px-1">
                <span className="text-slate-500">الفارق المحسوب</span>
                <span
                  className={`font-mono font-bold ${
                    liveDiff === 0
                      ? 'text-emerald-600'
                      : liveDiff > 0
                        ? 'text-sky-600'
                        : 'text-rose-600'
                  }`}
                  dir="ltr"
                >
                  {liveDiff === 0
                    ? 'مطابق تماماً (0.00)'
                    : `${liveDiff > 0 ? '+' : ''}${fmtMoney(liveDiff)} EGP`}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTargetSafe(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'جاري الاعتماد...' : 'اعتماد الإقفال اليومي'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
