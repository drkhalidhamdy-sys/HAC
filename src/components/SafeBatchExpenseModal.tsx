'use client';

import { useMemo, useState } from 'react';
import { Loader2, Plus, Trash2, X } from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';

export interface SafeBatchExpenseSafe {
  id: string;
  name: string;
  currentBalance: number;
}

export interface SafeBatchExpenseCategory {
  id: string;
  name: string;
  parentId?: string | null;
}

interface ExpenseRowDraft {
  id: string;
  amount: string;
  title: string;
  categoryId: string;
  expenseDate: string;
  forDate: string;
}

interface SafeBatchExpenseModalProps {
  safe: SafeBatchExpenseSafe;
  categories: SafeBatchExpenseCategory[];
  onClose: () => void;
  onSuccess: (summary: { count: number; totalAmount: number }) => Promise<void> | void;
}

function getTodayYmd(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function createEmptyRow(defaultDate: string): ExpenseRowDraft {
  return {
    id: `row_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    amount: '',
    title: '',
    categoryId: '',
    expenseDate: defaultDate,
    forDate: '',
  };
}

function formatEGP(val: number): string {
  return `EGP ${Number(val || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function SafeBatchExpenseModal({
  safe,
  categories,
  onClose,
  onSuccess,
}: SafeBatchExpenseModalProps) {
  const todayYmd = useMemo(() => getTodayYmd(), []);
  const [rows, setRows] = useState<ExpenseRowDraft[]>(() => [
    createEmptyRow(todayYmd),
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState('');

  // Build ordered category options: parents first, with their subcategories nested cleanly underneath
  const orderedCategories = useMemo(() => {
    const parents = categories.filter((c) => !c.parentId);
    const childrenByParent = new Map<string, SafeBatchExpenseCategory[]>();
    for (const c of categories) {
      if (c.parentId) {
        const list = childrenByParent.get(c.parentId) || [];
        list.push(c);
        childrenByParent.set(c.parentId, list);
      }
    }

    const result: Array<{ id: string; label: string; parentId: string | null }> = [];
    for (const p of parents) {
      result.push({ id: p.id, label: p.name, parentId: null });
      const subs = childrenByParent.get(p.id) || [];
      for (const s of subs) {
        result.push({
          id: s.id,
          label: `↳ ${p.name} / ${s.name}`,
          parentId: p.id,
        });
      }
    }
    return result;
  }, [categories]);

  const categoryMetaById = useMemo(
    () => new Map(orderedCategories.map((c) => [c.id, c])),
    [orderedCategories]
  );

  const totalAmount = useMemo(
    () =>
      Math.round(
        rows.reduce((sum, r) => {
          const n = Number(r.amount);
          return sum + (Number.isFinite(n) && n > 0 ? n : 0);
        }, 0) * 100
      ) / 100,
    [rows]
  );

  const projectedBalance = useMemo(
    () => Math.round((Number(safe.currentBalance ?? 0) - totalAmount) * 100) / 100,
    [safe.currentBalance, totalAmount]
  );

  const updateRow = (
    id: string,
    patch: Partial<Omit<ExpenseRowDraft, 'id'>>
  ) => {
    setError('');
    setRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  };

  const addRow = () => {
    setError('');
    setRows((prev) => [...prev, createEmptyRow(todayYmd)]);
  };

  const removeRow = (id: string) => {
    setError('');
    setRows((prev) => {
      if (prev.length <= 1) {
        return [createEmptyRow(todayYmd)];
      }
      return prev.filter((row) => row.id !== id);
    });
  };

  const handleSubmitAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // Validate all rows before posting
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const amt = Number(r.amount);
      if (!Number.isFinite(amt) || amt <= 0) {
        setError(`يرجى إدخال مبلغ صحيح أكبر من الصفر في المصروف رقم ${i + 1}`);
        return;
      }
      if (!r.title.trim()) {
        setError(`يرجى كتابة العنوان / البيان في المصروف رقم ${i + 1}`);
        return;
      }
      if (!r.categoryId) {
        setError(`يرجى اختيار البند في المصروف رقم ${i + 1}`);
        return;
      }
      if (!r.expenseDate) {
        setError(`يرجى تحديد التاريخ في المصروف رقم ${i + 1}`);
        return;
      }
    }

    setSubmitting(true);
    let savedCount = 0;
    let savedTotal = 0;
    const savedIds = new Set<string>();

    try {
      const authHeaders = await getAuthHeaders();

      for (let i = 0; i < rows.length; i += 1) {
        const r = rows[i];
        setProgressText(
          rows.length > 1
            ? `جاري الحفظ (${i + 1}/${rows.length})...`
            : 'جاري الحفظ...'
        );

        const amt = Math.round(Number(r.amount) * 100) / 100;
        const catMeta = categoryMetaById.get(r.categoryId);
        const parentCatId = catMeta?.parentId || r.categoryId;
        const subCatId = catMeta?.parentId ? r.categoryId : undefined;

        const baseTitle = r.title.trim();
        const description = r.forDate
          ? `${baseTitle} — يخص يوم ${r.forDate}`
          : baseTitle;

        const res = await fetch('/api/finance/expenses', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
          },
          body: JSON.stringify({
            safeId: safe.id,
            categoryId: parentCatId,
            subCategoryId: subCatId,
            amount: amt,
            description,
            expenseDate: r.expenseDate,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            data?.error
              ? `المصروف رقم ${i + 1}: ${data.error}`
              : `تعذر حفظ المصروف رقم ${i + 1}`
          );
        }

        savedIds.add(r.id);
        savedCount += 1;
        savedTotal = Math.round((savedTotal + amt) * 100) / 100;
      }

      await onSuccess({ count: savedCount, totalAmount: savedTotal });
    } catch (err: unknown) {
      // Remove rows that already succeeded so the user cannot accidentally save them twice
      if (savedIds.size > 0) {
        setRows((prev) => prev.filter((row) => !savedIds.has(row.id)));
      }
      setError(
        err instanceof Error ? err.message : 'تعذر تسجيل المصروفات'
      );
    } finally {
      setSubmitting(false);
      setProgressText('');
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <h2 className="text-lg font-black text-slate-900">
            مصروفات من {safe.name}
          </h2>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmitAll}
          className="flex-1 flex flex-col min-h-0"
        >
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
            {error && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                {error}
              </div>
            )}

            {/* Expense Rows */}
            <div className="space-y-3">
              {rows.map((row, idx) => (
                <div
                  key={row.id}
                  className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs"
                >
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    {/* 1. المبلغ * (BEFORE Title as requested) */}
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        المبلغ *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        autoFocus={idx === rows.length - 1}
                        dir="ltr"
                        placeholder="0.00"
                        value={row.amount}
                        onChange={(e) =>
                          updateRow(row.id, { amount: e.target.value })
                        }
                        className="w-full h-10 border border-slate-200 bg-slate-50/70 focus:bg-white rounded-xl px-3 text-sm font-mono font-bold text-right outline-none focus:border-[#0284c7] transition"
                      />
                    </div>

                    {/* 2. العنوان * */}
                    <div className="md:col-span-3">
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        العنوان *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="مثال: أدوات نظافة"
                        value={row.title}
                        onChange={(e) =>
                          updateRow(row.id, { title: e.target.value })
                        }
                        className="w-full h-10 border border-slate-200 bg-slate-50/70 focus:bg-white rounded-xl px-3.5 text-sm text-slate-800 outline-none focus:border-[#0284c7] transition"
                      />
                    </div>

                    {/* 3. البند * */}
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        البند *
                      </label>
                      <select
                        required
                        value={row.categoryId}
                        onChange={(e) =>
                          updateRow(row.id, { categoryId: e.target.value })
                        }
                        className="w-full h-10 border border-slate-200 bg-slate-50/70 focus:bg-white rounded-xl px-3 text-sm text-slate-800 outline-none focus:border-[#0284c7] transition"
                      >
                        <option value="">اختر</option>
                        {orderedCategories.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* 4. التاريخ * */}
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        التاريخ *
                      </label>
                      <input
                        type="date"
                        required
                        value={row.expenseDate}
                        onChange={(e) =>
                          updateRow(row.id, { expenseDate: e.target.value })
                        }
                        className="w-full h-10 border border-slate-200 bg-slate-50/70 focus:bg-white rounded-xl px-2.5 text-xs font-mono text-slate-800 outline-none focus:border-[#0284c7] transition"
                      />
                    </div>

                    {/* 5. يخص يوم */}
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        يخص يوم
                      </label>
                      <input
                        type="date"
                        value={row.forDate}
                        onChange={(e) =>
                          updateRow(row.id, { forDate: e.target.value })
                        }
                        className="w-full h-10 border border-slate-200 bg-slate-50/70 focus:bg-white rounded-xl px-2.5 text-xs font-mono text-slate-800 outline-none focus:border-[#0284c7] transition"
                      />
                    </div>

                    {/* 6. حذف الصف */}
                    <div className="md:col-span-1 flex justify-end md:justify-center">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => removeRow(row.id)}
                        title={
                          rows.length > 1
                            ? 'حذف هذا المصروف'
                            : 'تفريغ بيانات الصف'
                        }
                        aria-label="حذف المصروف"
                        className="h-10 w-10 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Add Another Row Button */}
            <div className="flex justify-start">
              <button
                type="button"
                disabled={submitting}
                onClick={addRow}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-[#0284c7] text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                إضافة مصروف آخر
              </button>
            </div>

            {/* Total Summary Bar */}
            <div className="space-y-2 pt-1">
              <div className="rounded-xl bg-slate-100/90 px-4 py-3 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-700">
                  إجمالي المصروفات ({rows.length})
                </span>
                <span
                  className="text-sm font-black text-slate-900 font-mono tabular-nums"
                  dir="ltr"
                >
                  {formatEGP(totalAmount)}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
                <span>
                  رصيد الخزنة الحالي:{' '}
                  <strong className="font-mono text-slate-700" dir="ltr">
                    {formatEGP(safe.currentBalance)}
                  </strong>
                </span>
                {totalAmount > 0 && (
                  <span
                    className={
                      projectedBalance < 0
                        ? 'font-bold text-rose-600'
                        : 'font-semibold text-slate-600'
                    }
                  >
                    الرصيد المتوقع بعد الصرف:{' '}
                    <strong className="font-mono" dir="ltr">
                      {formatEGP(projectedBalance)}
                    </strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Footer Actions (left-aligned in RTL, matching reference layout) */}
          <div className="px-6 py-4 border-t border-slate-100 bg-white flex items-center justify-end gap-3 shrink-0">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-slate-700 hover:bg-slate-100 text-sm font-bold transition cursor-pointer disabled:opacity-50"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting || totalAmount <= 0}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] disabled:bg-sky-300 text-white text-sm font-black transition cursor-pointer disabled:cursor-not-allowed"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? progressText || 'جاري الحفظ...' : 'حفظ الكل'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
