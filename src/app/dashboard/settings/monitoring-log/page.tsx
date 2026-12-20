import Link from 'next/link';
import { desc, inArray } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  auditLogs,
  centerSettings,
  deletedLogs,
  retroactiveRequests,
  users,
} from '@/db/schema.ts';
import {
  Activity,
  Building2,
  Clock,
  Hash,
  History,
  Lock,
  Printer,
  ShieldAlert,
  Trash2,
  Users,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

const RETROACTIVE_ACTIONS = [
  'UPDATE_PERIOD_LOCK',
  'CREATE_RETROACTIVE_REQUEST',
  'APPROVE_RETROACTIVE_REQUEST',
  'REJECT_RETROACTIVE_REQUEST',
  'BACKDATED_EXPENSE_CREATE',
  'BACKDATED_INVOICE_CREATE',
  'BLOCKED_LOCKED_PERIOD_EXPENSE_CREATE',
  'BLOCKED_LOCKED_PERIOD_EXPENSE_DELETE',
  'BLOCKED_LOCKED_PERIOD_INVOICE_CREATE',
  'BLOCKED_LOCKED_PERIOD_INVOICE_EDIT',
];

const ACTION_LABELS: Record<string, string> = {
  UPDATE_PERIOD_LOCK: 'تحديث سياسة إقفال الفترات',
  CREATE_RETROACTIVE_REQUEST: 'رفع طلب أثر رجعي',
  APPROVE_RETROACTIVE_REQUEST: 'اعتماد وتنفيذ طلب أثر رجعي',
  REJECT_RETROACTIVE_REQUEST: 'رفض طلب أثر رجعي',
  BACKDATED_EXPENSE_CREATE: 'تسجيل مصروف بتاريخ سابق',
  BACKDATED_INVOICE_CREATE: 'تسجيل فاتورة بتاريخ سابق',
  BLOCKED_LOCKED_PERIOD_EXPENSE_CREATE: 'منع إدخال مصروف في فترة مقفلة',
  BLOCKED_LOCKED_PERIOD_EXPENSE_DELETE: 'منع حذف مصروف في فترة مقفلة',
  BLOCKED_LOCKED_PERIOD_INVOICE_CREATE: 'منع إنشاء فاتورة في فترة مقفلة',
  BLOCKED_LOCKED_PERIOD_INVOICE_EDIT: 'منع تعديل فاتورة في فترة مقفلة',
};

const ENTITY_TYPE_LABELS: Record<string, string> = {
  EXPENSE_ADD: 'إضافة مصروف (أثر رجعي)',
  EXPENSE_ADJUST: 'قيد تسوية مصروف',
  INVOICE_ADD: 'إضافة فاتورة (أثر رجعي)',
  INVOICE_ADJUST: 'تسوية / إشعار فاتورة',
};

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  PENDING: {
    label: 'بانتظار الاعتماد',
    cls: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  APPROVED: {
    label: 'معتمد ومنفّذ',
    cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  REJECTED: {
    label: 'مرفوض',
    cls: 'bg-rose-100 text-rose-800 border-rose-200',
  },
};

export default async function MonitoringLogPage() {
  let recentAudit: any[] = [];
  let retroAudit: any[] = [];
  let recentRetroRequests: any[] = [];
  let pendingRetroCount = 0;
  let accountingLockDate: string | null = null;
  let autoLockOnDailyClosing = true;
  let recentDeletedCount = 0;
  let activeUsersCount = 0;
  let totalUsersCount = 0;
  let userMap = new Map<string, { fullName: string; email: string | null }>();

  try {
    const [auditRows, retroAuditRows, retroReqRows, settingsRows, delRows, userRows] =
      await Promise.all([
        db
          .select()
          .from(auditLogs)
          .orderBy(desc(auditLogs.createdAt))
          .limit(50),
        db
          .select()
          .from(auditLogs)
          .where(inArray(auditLogs.action, RETROACTIVE_ACTIONS))
          .orderBy(desc(auditLogs.createdAt))
          .limit(20),
        db
          .select()
          .from(retroactiveRequests)
          .orderBy(desc(retroactiveRequests.createdAt))
          .limit(25),
        db
          .select({
            accountingLockDate: centerSettings.accountingLockDate,
            autoLockOnDailyClosing: centerSettings.autoLockOnDailyClosing,
          })
          .from(centerSettings)
          .limit(1),
        db.select({ id: deletedLogs.id }).from(deletedLogs),
        db
          .select({
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            isActive: users.isActive,
          })
          .from(users),
      ]);

    recentAudit = auditRows;
    retroAudit = retroAuditRows;
    recentRetroRequests = retroReqRows;
    pendingRetroCount = retroReqRows.filter((r) => r.status === 'PENDING').length;
    accountingLockDate = settingsRows[0]?.accountingLockDate ?? null;
    autoLockOnDailyClosing = settingsRows[0]?.autoLockOnDailyClosing ?? true;
    recentDeletedCount = delRows.length;
    totalUsersCount = userRows.length;
    activeUsersCount = userRows.filter((u) => u.isActive).length;
    userMap = new Map(
      userRows.map((u) => [u.id, { fullName: u.fullName, email: u.email }])
    );
  } catch (error) {
    console.error('MonitoringLogPage query error:', error);
  }

  const todayIso = new Date().toISOString().split('T')[0];
  const todayActions = recentAudit.filter((l) =>
    l.createdAt ? new Date(l.createdAt).toISOString().startsWith(todayIso) : false
  ).length;
  const blockedAttemptsCount = retroAudit.filter((l) =>
    String(l.action || '').startsWith('BLOCKED_')
  ).length;

  return (
    <div
      className="p-4 sm:p-6 md:p-8 w-full max-w-6xl mx-auto space-y-6"
      dir="rtl"
    >
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
            <Activity className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-black text-slate-900">
              سجل الرقابة ومتابعة النظام
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              مراقبة نشاط المستخدمين والحركات الحساسة وإقفال الفترات المحاسبية وطلبات الأثر الرجعي
            </p>
          </div>
        </div>

        <Link
          href="/dashboard/invoices/period-lock"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition shrink-0"
        >
          <Lock className="w-4 h-4" />
          إدارة إقفال الفترات والأثر الرجعي
        </Link>
      </div>

      {/* Live Governance KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between gap-3 min-w-0 overflow-hidden">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-500">حركات الرقابة اليوم</div>
            <div className="text-2xl font-black text-teal-700 tabular-nums mt-1">
              {todayActions}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              من آخر {recentAudit.length} حركة مسجلة
            </div>
          </div>
          <ShieldAlert className="w-8 h-8 shrink-0 text-teal-600 bg-teal-50 p-1.5 rounded-xl" />
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between gap-3 min-w-0 overflow-hidden">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-500">طلبات الأثر الرجعي</div>
            <div className="text-2xl font-black text-amber-700 tabular-nums mt-1">
              {pendingRetroCount}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              بانتظار الاعتماد · إقفال: {accountingLockDate || (autoLockOnDailyClosing ? 'جرد يومي' : 'مفتوح')}
            </div>
          </div>
          <History className="w-8 h-8 shrink-0 text-amber-600 bg-amber-50 p-1.5 rounded-xl" />
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between gap-3 min-w-0 overflow-hidden">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-500">المستخدمون النشطون</div>
            <div className="text-2xl font-black text-emerald-700 tabular-nums mt-1">
              {activeUsersCount}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              من إجمالي {totalUsersCount} حساب
            </div>
          </div>
          <Users className="w-8 h-8 shrink-0 text-emerald-600 bg-emerald-50 p-1.5 rounded-xl" />
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between gap-3 min-w-0 overflow-hidden">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-500">عمليات الحذف المؤرشفة</div>
            <div className="text-2xl font-black text-rose-700 tabular-nums mt-1">
              {recentDeletedCount}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              محاولات تعديل ممنوعة: {blockedAttemptsCount}
            </div>
          </div>
          <Trash2 className="w-8 h-8 shrink-0 text-rose-600 bg-rose-50 p-1.5 rounded-xl" />
        </div>
      </div>

      {/* Quick Links to Settings Screens */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        {[
          {
            href: '/dashboard/invoices/period-lock',
            label: 'إقفال الفترات والأثر الرجعي',
            icon: Lock,
          },
          {
            href: '/dashboard/settings/center-profile',
            label: 'ملف المركز',
            icon: Building2,
          },
          {
            href: '/dashboard/settings/numbering-tax',
            label: 'الترقيم والضريبة',
            icon: Hash,
          },
          {
            href: '/dashboard/settings/print-templates',
            label: 'قوالب الطباعة',
            icon: Printer,
          },
          {
            href: '/dashboard/settings/audit-log',
            label: 'سجل التدقيق الكامل',
            icon: ShieldAlert,
          },
          {
            href: '/dashboard/settings/delete-log',
            label: 'سجل الحذف',
            icon: Trash2,
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="bg-white p-3.5 rounded-xl border border-slate-200 hover:border-teal-500 hover:bg-teal-50/40 transition flex items-center gap-2.5 text-xs font-bold text-slate-800"
            >
              <Icon className="w-4 h-4 text-teal-600 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </div>

      {/* Retroactive & Period Lock Monitoring Section */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-amber-50/50">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-amber-700" />
            <span className="font-bold text-slate-900 text-sm">
              ملخص الأثر الرجعي وإقفال الفترات ({recentRetroRequests.length} طلب · {retroAudit.length} حدث رقابي)
            </span>
          </div>
          <Link
            href="/dashboard/invoices/period-lock"
            className="text-xs font-bold text-amber-800 hover:underline"
          >
            مراجعة واعتماد الطلبات ←
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-slate-100">
          {/* Latest Retroactive Requests */}
          <div className="p-4">
            <h3 className="text-xs font-black text-slate-700 mb-3 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              أحدث طلبات الأثر الرجعي
            </h3>
            {recentRetroRequests.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                لا توجد طلبات أثر رجعي مسجلة حتى الآن.
              </p>
            ) : (
              <div className="space-y-2.5">
                {recentRetroRequests.slice(0, 6).map((req) => {
                  const requester = userMap.get(req.requestedById);
                  const st = STATUS_BADGE[req.status] || {
                    label: req.status,
                    cls: 'bg-slate-100 text-slate-700 border-slate-200',
                  };
                  return (
                    <div
                      key={req.id}
                      className="p-3 rounded-xl border border-slate-100 bg-slate-50/60 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-700">
                            {req.requestNumber}
                          </span>
                          <span className="font-bold text-slate-900">
                            {ENTITY_TYPE_LABELS[req.entityType] || req.entityType}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 truncate">
                          {req.reason}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          بواسطة: {requester?.fullName || requester?.email || 'مستخدم'} · تاريخ المستند:{' '}
                          <span className="font-mono">{req.effectiveDate}</span>
                        </div>
                      </div>
                      <div className="text-left shrink-0 space-y-1">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md border text-[10px] font-bold ${st.cls}`}
                        >
                          {st.label}
                        </span>
                        <div className="font-mono font-black text-slate-800" dir="ltr">
                          {Number(req.amount || 0).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                          })}{' '}
                          EGP
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Retroactive & Blocked Attempts Audit Feed */}
          <div className="p-4">
            <h3 className="text-xs font-black text-slate-700 mb-3 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
              تنبيهات الإقفال ومحاولات التعديل الممنوعة
            </h3>
            {retroAudit.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                لا توجد أحداث إقفال أو محاولات تعديل ممنوعة مسجلة بعد.
              </p>
            ) : (
              <div className="space-y-2">
                {retroAudit.slice(0, 6).map((log) => {
                  const u = userMap.get(log.userId);
                  const isBlocked = String(log.action || '').startsWith('BLOCKED_');
                  return (
                    <div
                      key={log.id}
                      className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                        isBlocked
                          ? 'bg-rose-50/70 border-rose-200'
                          : 'bg-slate-50/60 border-slate-100'
                      }`}
                    >
                      <div className="min-w-0">
                        <div
                          className={`font-bold ${
                            isBlocked ? 'text-rose-800' : 'text-slate-800'
                          }`}
                        >
                          {ACTION_LABELS[log.action] || log.action}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {u?.fullName || u?.email || 'النظام'}
                        </div>
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono tabular-nums shrink-0">
                        {new Date(log.createdAt).toLocaleString('ar-EG')}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Monitoring Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <span className="font-bold text-slate-800 text-sm">
            آخر الحركات المسجلة على النظام ({recentAudit.length})
          </span>
          <Link
            href="/dashboard/settings/audit-log"
            className="text-xs font-bold text-teal-700 hover:underline"
          >
            عرض سجل التدقيق الكامل
          </Link>
        </div>
        <table className="w-full text-right border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
            <tr>
              <th className="p-3.5">التوقيت</th>
              <th className="p-3.5">المستخدم</th>
              <th className="p-3.5">الإجراء</th>
              <th className="p-3.5">الجدول / الكيان</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {recentAudit.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-8 text-center text-slate-400">
                  لا توجد سجلات رقابة بعد.
                </td>
              </tr>
            ) : (
              recentAudit.map((log) => {
                const u = userMap.get(log.userId);
                return (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="p-3.5 text-slate-500 tabular-nums">
                      {new Date(log.createdAt).toLocaleString('ar-EG')}
                    </td>
                    <td className="p-3.5 font-medium text-slate-800">
                      {u?.fullName || u?.email || 'النظام'}
                    </td>
                    <td className="p-3.5 font-mono text-teal-700 font-bold">
                      {ACTION_LABELS[log.action] || log.action}
                    </td>
                    <td className="p-3.5 text-slate-600">{log.entity}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}