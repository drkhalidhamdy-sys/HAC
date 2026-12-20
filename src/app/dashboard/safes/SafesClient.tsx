'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  createSafe,
  recordSafeMovement,
  closeSafeShift,
  reopenSafe,
} from '@/actions/safes';
import {
  Vault,
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  Lock,
  Unlock,
  ShieldAlert,
  AlertCircle,
  CheckCircle2,
  ReceiptText,
} from 'lucide-react';

type TransactionItem = {
  id: string;
  type: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
  user: { fullName: string };
};

type SafeItem = {
  id: string;
  name: string;
  type: string;
  balance: number;
  isOpen: boolean;
  transactions: TransactionItem[];
  _count: { transactions: number; payments: number; expenses: number };
};

export default function SafesClient({
  initialSafes,
  currentUserId,
  currentUserRole,
}: {
  initialSafes: SafeItem[];
  currentUserId: string;
  currentUserRole: string;
}) {
  const router = useRouter();
  // حالة إنشاء خزينة جديدة
  const [safeName, setSafeName] = useState('');
  const [safeType, setSafeType] = useState<'CASH' | 'BANK' | 'POS'>('CASH');
  const [initialBalance, setInitialBalance] = useState('0');

  // حالة تسجيل حركة مالية
  const [selectedSafeId, setSelectedSafeId] = useState(initialSafes[0]?.id || '');

  useEffect(() => {
    if (!selectedSafeId && initialSafes.length > 0) {
      setSelectedSafeId(initialSafes[0].id);
    }
  }, [initialSafes, selectedSafeId]);
  const [moveType, setMoveType] = useState<'DEPOSIT' | 'WITHDRAWAL'>('DEPOSIT');
  const [moveAmount, setMoveAmount] = useState('');
  const [moveDesc, setMoveDesc] = useState('');

  // حالة إغلاق الوردية أو إعادة الفتح
  const [closingSafeId, setClosingSafeId] = useState<string | null>(null);
  const [countedAmount, setCountedAmount] = useState('');
  const [closeNotes, setCloseNotes] = useState('');

  const [reopeningSafeId, setReopeningSafeId] = useState<string | null>(null);
  const [reopenReason, setReopenReason] = useState('');

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const totalLiquidity = initialSafes.reduce((sum, s) => sum + s.balance, 0);

  const handleCreateSafe = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      const created = await createSafe({
        name: safeName,
        type: safeType,
        initialBalance: Number(initialBalance),
        userId: currentUserId,
      });
      if (!selectedSafeId && created?.id) setSelectedSafeId(created.id);
      setSafeName('');
      setInitialBalance('0');
      setMessage({ type: 'success', text: 'تم إنشاء الخزينة وتوثيق رصيدها الافتتاحي بنجاح.' });
      router.refresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      await recordSafeMovement({
        safeId: selectedSafeId,
        type: moveType,
        amount: Number(moveAmount),
        description: moveDesc,
        userId: currentUserId,
      });
      setMoveAmount('');
      setMoveDesc('');
      setMessage({ type: 'success', text: 'تم تسجيل القيد المالي وتحديث رصيد الخزينة بنجاح.' });
      router.refresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closingSafeId) return;
    setLoading(true);
    setMessage(null);
    try {
      const res = await closeSafeShift({
        safeId: closingSafeId,
        countedAmount: Number(countedAmount),
        notes: closeNotes,
        userId: currentUserId,
      });
      setClosingSafeId(null);
      setCountedAmount('');
      setCloseNotes('');
      const varianceText =
        res.variance === 0
          ? 'الجرد مطابق تماماً للرصيد الدفتري (0.00).'
          : `تنبيه: يوجد فرق جرد بمقدار ${res.variance > 0 ? '+' : ''}${res.variance.toFixed(2)}.`;
      setMessage({ type: 'success', text: `تم إغلاق الخزينة بنجاح. ${varianceText}` });
      router.refresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleReopen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reopeningSafeId) return;
    setLoading(true);
    setMessage(null);
    try {
      await reopenSafe({
        safeId: reopeningSafeId,
        reason: reopenReason,
        userId: currentUserId,
      });
      setReopeningSafeId(null);
      setReopenReason('');
      setMessage({ type: 'success', text: 'تم إعادة فتح الخزينة بصلاحية المدير العام وتوثيق السبب.' });
      router.refresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  const getTypeLabel = (type: string) => {
    if (type === 'CASH') return 'خزينة نقدية';
    if (type === 'BANK') return 'حساب بنكي';
    return 'نقطة بيع / شبكة (POS)';
  };

  return (
    <div className="w-full p-6 space-y-8">
      {/* الترويسة وإجمالي السيولة */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Vault className="w-7 h-7 text-teal-600" />
            إدارة الخزائن والحسابات المالية (الرقابة الصارمة)
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            متابعة الأرصدة الحية، دفتر الأستاذ غير القابل للتعديل، وإغلاق ومطابقة الورديات
          </p>
        </div>
        <div className="bg-slate-900 text-white px-6 py-3 rounded-2xl text-left">
          <span className="text-xs text-slate-400 block">إجمالي السيولة المتاحة بالمركز</span>
          <span className="text-2xl font-bold text-teal-400 font-mono">
            {totalLiquidity.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </span>
        </div>
      </div>

      {message && (
        <div
          className={`p-4 rounded-xl flex items-center gap-3 border ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0" />
          )}
          <span className="font-medium">{message.text}</span>
        </div>
      )}

      {/* نماذج الإدارة: إنشاء خزينة + تسجيل حركة مالية */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. إنشاء خزينة */}
        <form onSubmit={handleCreateSafe} className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 space-y-4">
          <h2 className="text-lg font-bold text-slate-800 border-b pb-3 flex items-center gap-2">
            <Plus className="w-5 h-5 text-teal-600" />
            1. فتح خزينة أو حساب مالي جديد
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">اسم الخزينة / الحساب *</label>
              <input
                type="text"
                required
                placeholder="مثال: خزينة الاستقبال الصباحية"
                value={safeName}
                onChange={(e) => setSafeName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">نوع الحساب *</label>
              <select
                value={safeType}
                onChange={(e) => setSafeType(e.target.value as any)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:border-teal-500 focus:outline-none"
              >
                <option value="CASH">خزينة نقدية (Cash)</option>
                <option value="POS">ماكينة شبكة / فيزا (POS)</option>
                <option value="BANK">حساب بنكي (Bank)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">الرصيد الافتتاحي (عهدة البداية)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={initialBalance}
              onChange={(e) => setInitialBalance(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-teal-600 hover:bg-teal-700 text-white font-medium py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 transition disabled:opacity-50"
          >
            <Plus className="w-5 h-5" />
            إنشاء وتفعيل الخزينة
          </button>
        </form>

        {/* 2. حركة إيداع أو سحب يدوية */}
        <form onSubmit={handleMovement} className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 space-y-4">
          <h2 className="text-lg font-bold text-slate-800 border-b pb-3 flex items-center gap-2">
            <ReceiptText className="w-5 h-5 text-indigo-600" />
            2. تسجيل حركة إيداع أو سحب موثقة
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">الخزينة المستهدفة *</label>
              <select
                required
                value={selectedSafeId}
                onChange={(e) => setSelectedSafeId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="" disabled>-- اختر الخزينة --</option>
                {initialSafes.map((s) => (
                  <option key={s.id} value={s.id} disabled={!s.isOpen}>
                    {s.name} ({s.isOpen ? `${s.balance.toFixed(2)}` : 'مغلقة'})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">نوع الحركة *</label>
              <select
                value={moveType}
                onChange={(e) => setMoveType(e.target.value as any)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="DEPOSIT">إيداع / تغذية خزينة (+)</option>
                <option value="WITHDRAWAL">سحب / توريد للإدارة (-)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">المبلغ *</label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                placeholder="0.00"
                value={moveAmount}
                onChange={(e) => setMoveAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">البيان / سبب الحركة *</label>
              <input
                type="text"
                required
                placeholder="مثال: توريد إيراد الوردية الصباحية للخزينة الرئيسية"
                value={moveDesc}
                onChange={(e) => setMoveDesc(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading || initialSafes.length === 0}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 transition disabled:opacity-50"
          >
            توثيق القيد في دفتر الأستاذ
          </button>
        </form>
      </div>

      {/* بطاقات الخزائن ودفتر الأستاذ الخاص بكل خزينة */}
      <div className="space-y-6">
        <h2 className="text-xl font-bold text-slate-800">الخزائن المسجلة وسجل الحركات ({initialSafes.length})</h2>
        {initialSafes.length === 0 ? (
          <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-500">
            لا توجد خزائن مسجلة بعد. ابدأ بإنشاء خزينة الاستقبال والخزينة الرئيسية من النموذج أعلاه.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6">
            {initialSafes.map((safe) => (
              <div key={safe.id} className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                {/* شريط رأس الخزينة */}
                <div className="p-5 bg-slate-900 text-white flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className={`p-2.5 rounded-xl ${safe.isOpen ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'}`}>
                      {safe.isOpen ? <Unlock className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-lg font-bold">{safe.name}</h3>
                        <span className="text-xs bg-slate-800 text-slate-300 px-2.5 py-0.5 rounded-lg">
                          {getTypeLabel(safe.type)}
                        </span>
                        <span className={`text-xs px-2.5 py-0.5 rounded-lg font-medium ${safe.isOpen ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
                          {safe.isOpen ? 'مفتوحة ونشطة' : 'مغلقة ومجردة'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        إجمالي الحركات المسجلة: {safe._count.transactions} | الفواتير المحصلة: {safe._count.payments}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-left">
                      <span className="text-xs text-slate-400 block">الرصيد الدفتري الحالي</span>
                      <span className="text-2xl font-bold text-teal-400 font-mono">
                        {safe.balance.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </span>
                    </div>

                    {safe.isOpen ? (
                      <button
                        onClick={() => {
                          setClosingSafeId(safe.id);
                          setCountedAmount(String(safe.balance));
                        }}
                        className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold px-4 py-2 rounded-xl text-sm flex items-center gap-1.5 transition"
                      >
                        <Lock className="w-4 h-4" />
                        إغلاق الوردية والجرد
                      </button>
                    ) : (
                      currentUserRole === 'SUPER_ADMIN' && (
                        <button
                          onClick={() => setReopeningSafeId(safe.id)}
                          className="bg-rose-600 hover:bg-rose-700 text-white font-semibold px-4 py-2 rounded-xl text-sm flex items-center gap-1.5 transition"
                        >
                          <ShieldAlert className="w-4 h-4" />
                          إعادة فتح (مدير عام)
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* نموذج إغلاق الوردية عند الضغط عليه */}
                {closingSafeId === safe.id && (
                  <form onSubmit={handleCloseShift} className="bg-amber-50 p-5 border-b border-amber-200 flex flex-col md:flex-row items-end gap-4">
                    <div className="w-full md:w-1/4">
                      <label className="block text-xs font-bold text-amber-900 mb-1">المبلغ الفعلي المعدود باليد *</label>
                      <input
                        type="number"
                        required
                        step="0.01"
                        value={countedAmount}
                        onChange={(e) => setCountedAmount(e.target.value)}
                        className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div className="w-full md:w-2/4">
                      <label className="block text-xs font-bold text-amber-900 mb-1">ملاحظات تسليم الوردية</label>
                      <input
                        type="text"
                        placeholder="مثال: تم تسليم العهدة بالكامل لمسؤول الوردية المسائية"
                        value={closeNotes}
                        onChange={(e) => setCloseNotes(e.target.value)}
                        className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="flex gap-2 w-full md:w-auto">
                      <button type="submit" className="bg-amber-600 hover:bg-amber-700 text-white font-medium px-4 py-2 rounded-xl text-sm">
                        تأكيد الإغلاق
                      </button>
                      <button type="button" onClick={() => setClosingSafeId(null)} className="bg-white border border-slate-300 px-3 py-2 rounded-xl text-sm">
                        إلغاء
                      </button>
                    </div>
                  </form>
                )}

                {/* نموذج إعادة الفتح للمدير العام */}
                {reopeningSafeId === safe.id && (
                  <form onSubmit={handleReopen} className="bg-rose-50 p-5 border-b border-rose-200 flex flex-col md:flex-row items-end gap-4">
                    <div className="w-full md:w-3/4">
                      <label className="block text-xs font-bold text-rose-900 mb-1">سبب إعادة فتح الخزينة المغلقة (يُسجّل في سجل الرقابة) *</label>
                      <input
                        type="text"
                        required
                        placeholder="اكتب السبب الإداري لإعادة الفتح..."
                        value={reopenReason}
                        onChange={(e) => setReopenReason(e.target.value)}
                        className="w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="flex gap-2 w-full md:w-auto">
                      <button type="submit" className="bg-rose-600 hover:bg-rose-700 text-white font-medium px-4 py-2 rounded-xl text-sm">
                        تأكيد إعادة الفتح
                      </button>
                      <button type="button" onClick={() => setReopeningSafeId(null)} className="bg-white border border-slate-300 px-3 py-2 rounded-xl text-sm">
                        إلغاء
                      </button>
                    </div>
                  </form>
                )}

                {/* جدول دفتر الأستاذ (Immutable Ledger) */}
                <div className="p-5 overflow-x-auto">
                  <h4 className="text-sm font-bold text-slate-700 mb-3">آخر الحركات في دفتر الأستاذ (غير قابل للتعديل)</h4>
                  {safe.transactions.length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-4">لا توجد حركات مالية مسجلة في هذه الخزينة بعد.</p>
                  ) : (
                    <table className="w-full text-sm text-right">
                      <thead className="bg-slate-50 text-slate-500 border-y border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3">نوع الحركة</th>
                          <th className="py-2.5 px-3">البيان</th>
                          <th className="py-2.5 px-3">المبلغ</th>
                          <th className="py-2.5 px-3">الرصيد قبل</th>
                          <th className="py-2.5 px-3">الرصيد بعد</th>
                          <th className="py-2.5 px-3">الموظف</th>
                          <th className="py-2.5 px-3">التوقيت</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {safe.transactions.map((tx) => {
                          const isPositive = tx.type === 'DEPOSIT' || tx.type === 'PAYMENT';
                          return (
                            <tr key={tx.id} className="hover:bg-slate-50/80">
                              <td className="py-2.5 px-3">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${
                                    isPositive
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-rose-50 text-rose-700'
                                  }`}
                                >
                                  {isPositive ? <ArrowDownLeft className="w-3.5 h-3.5" /> : <ArrowUpRight className="w-3.5 h-3.5" />}
                                  {tx.type === 'DEPOSIT' ? 'إيداع' : tx.type === 'WITHDRAWAL' ? 'سحب' : tx.type}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 font-medium text-slate-800">{tx.description}</td>
                              <td className={`py-2.5 px-3 font-mono font-bold ${isPositive ? 'text-emerald-600' : 'text-rose-600'}`}>
                                {isPositive ? '+' : '-'}{tx.amount.toFixed(2)}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-slate-500">{tx.balanceBefore.toFixed(2)}</td>
                              <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">{tx.balanceAfter.toFixed(2)}</td>
                              <td className="py-2.5 px-3 text-slate-600">{tx.user.fullName}</td>
                              <td className="py-2.5 px-3 text-xs text-slate-400 font-mono">
                                {new Date(tx.createdAt).toLocaleString('ar-EG')}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}