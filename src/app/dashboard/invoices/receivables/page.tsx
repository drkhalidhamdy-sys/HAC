'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, RefreshCw, Banknote, X } from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import { filterAndRankByName } from '@/lib/name-search';
import { useAuth } from '@/components/AuthProvider';
import { canViewSafeBalance } from '@/lib/permissions';

interface ReceivableItem {
  id: string;
  invoiceNumber: string;
  patientName: string;
  patientPhone: string;
  patientFileNumber: string;
  doctorName: string;
  specialtyName: string;
  totalAmount: number;
  paidAmount: number;
  remaining: number;
  status: string;
  createdAt: string;
}

interface SafeOption {
  id: string;
  name: string;
  currentBalance?: number | null;
}

interface MethodOption {
  id: string;
  name: string;
}

function fmtMoney(v: number) {
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function ReceivablesPage() {
  const { dbUser } = useAuth();
  const canSeeSafeBalance = Boolean(
    dbUser && canViewSafeBalance(dbUser.role, dbUser.permissions)
  );
  const [items, setItems] = useState<ReceivableItem[]>([]);
  const [safes, setSafes] = useState<SafeOption[]>([]);
  const [methods, setMethods] = useState<MethodOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  // نافذة تحصيل دفعة
  const [collectTarget, setCollectTarget] = useState<ReceivableItem | null>(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [safeId, setSafeId] = useState('');
  const [methodId, setMethodId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/finance/receivables', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل المديونيات المستحقة');
      setItems(data.receivables || []);
      setSafes(data.safes || []);
      setMethods(data.paymentMethods || []);
    } catch (e: any) {
      setError(e.message || 'تعذر التحميل');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    return filterAndRankByName(
      items,
      search,
      (i) => [i.patientName, i.doctorName],
      (i) => [i.patientPhone, i.invoiceNumber, i.patientFileNumber],
      (a, b) => b.remaining - a.remaining
    );
  }, [items, search]);

  const totalRemaining = useMemo(
    () => items.reduce((s, i) => s + i.remaining, 0),
    [items]
  );

  const filteredRemaining = useMemo(
    () => filtered.reduce((s, i) => s + i.remaining, 0),
    [filtered]
  );

  const openCollect = (inv: ReceivableItem) => {
    setCollectTarget(inv);
    setCollectAmount(inv.remaining.toFixed(2));
    setSafeId(safes[0]?.id || '');
    setMethodId(methods[0]?.id || '');
    setFormError('');
  };

  const handleCollectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectTarget) return;
    setSaving(true);
    setFormError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/finance/receivables', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          invoiceId: collectTarget.id,
          safeId,
          paymentMethodId: methodId || undefined,
          amount: Number(collectAmount),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحصيل الدفعة');
      setCollectTarget(null);
      await loadData();
    } catch (e: any) {
      setFormError(e.message || 'تعذر تحصيل الدفعة');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-5 sm:p-8 max-w-6xl mx-auto w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">المديونيات المستحقة</h1>
          <p className="text-xs text-slate-500 mt-1">
            متابعة المبالغ المتبقية على المرضى وتحصيل الدفعات مباشرة إلى الخزينة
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

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">إجمالي المديونيات المتبقية</div>
          <div
            className="text-lg font-bold text-amber-600 mt-1 font-mono tabular-nums"
            dir="ltr"
          >
            EGP {fmtMoney(totalRemaining)}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">عدد الفواتير غير المسددة بالكامل</div>
          <div className="text-lg font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {items.length}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/70">
          <div className="text-xs text-slate-500">إجمالي المحصل من هذه الفواتير</div>
          <div
            className="text-lg font-bold text-emerald-600 mt-1 font-mono tabular-nums"
            dir="ltr"
          >
            EGP {fmtMoney(items.reduce((s, i) => s + i.paidAmount, 0))}
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/70 overflow-hidden">
        <div className="px-5 sm:px-7 py-4 border-b border-slate-100">
          <div className="relative max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم المريض أو الهاتف أو رقم الفاتورة..."
              className="w-full border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="px-5 sm:px-7 py-6">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">
              جاري تحميل المديونيات...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-14 text-center text-sm text-slate-400">
              لا توجد مديونيات مستحقة حالياً — جميع الفواتير مسددة بالكامل
            </div>
          ) : (
            <div className="space-y-5">
              {filtered.map((inv) => {
                const sharePct =
                  filteredRemaining > 0
                    ? Math.round((inv.remaining / filteredRemaining) * 100)
                    : 0;
                const barWidth =
                  inv.remaining > 0 ? Math.min(100, Math.max(sharePct, 1.5)) : 0;

                return (
                  <div
                    key={inv.id}
                    className="group rounded-xl -mx-2 px-2 py-1.5 hover:bg-slate-50/80 transition"
                  >
                    <div className="flex items-baseline justify-between gap-4 mb-2">
                      <div className="min-w-0">
                        <div className="text-[15px] font-bold text-slate-900 truncate">
                          {inv.patientName}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono text-slate-500">
                            {inv.invoiceNumber}
                          </span>
                          {inv.patientPhone && (
                            <>
                              <span>·</span>
                              <span dir="ltr" className="font-mono">
                                {inv.patientPhone}
                              </span>
                            </>
                          )}
                          {inv.doctorName && (
                            <>
                              <span>·</span>
                              <span className="text-slate-600">{inv.doctorName}</span>
                            </>
                          )}
                          <span>·</span>
                          <span>
                            الإجمالي: {fmtMoney(inv.totalAmount)} · المدفوع:{' '}
                            {fmtMoney(inv.paidAmount)}
                          </span>
                          <span>·</span>
                          <button
                            type="button"
                            onClick={() => openCollect(inv)}
                            className="text-emerald-600 hover:text-emerald-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Banknote className="w-3.5 h-3.5" />
                            تحصيل دفعة
                          </button>
                        </div>
                      </div>

                      <div
                        className="flex items-baseline gap-2.5 shrink-0 font-mono tabular-nums"
                        dir="ltr"
                      >
                        <span className="text-[13px] font-semibold text-amber-600">
                          EGP({sharePct}%)
                        </span>
                        <span className="text-[15px] font-bold text-slate-900">
                          {fmtMoney(inv.remaining)}
                        </span>
                      </div>
                    </div>

                    <div className="w-full h-[7px] rounded-full bg-[#eef2f6] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-amber-400 transition-all duration-300"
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

      {/* نافذة تحصيل دفعة */}
      {collectTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setCollectTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                تحصيل مديونية: {collectTarget.patientName}
              </h3>
              <button
                type="button"
                onClick={() => setCollectTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 rounded-xl p-3.5 flex items-center justify-between text-xs">
              <span className="text-slate-600">
                المتبقي على فاتورة {collectTarget.invoiceNumber}
              </span>
              <span className="font-mono font-bold text-amber-600" dir="ltr">
                EGP {fmtMoney(collectTarget.remaining)}
              </span>
            </div>

            {formError && (
              <div className="bg-rose-50 text-rose-700 p-3 rounded-xl text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={handleCollectSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  مبلغ التحصيل (EGP) *
                </label>
                <input
                  required
                  type="number"
                  min="0.01"
                  max={collectTarget.remaining}
                  step="0.01"
                  value={collectAmount}
                  onChange={(e) => setCollectAmount(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-mono outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  الخزينة المستلمة *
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

              {methods.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    طريقة الدفع
                  </label>
                  <select
                    value={methodId}
                    onChange={(e) => setMethodId(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-emerald-500"
                  >
                    {methods.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCollectTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'جاري التحصيل...' : 'تأكيد التحصيل للخزينة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
