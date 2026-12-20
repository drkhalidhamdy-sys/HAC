'use client';

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getAuthHeaders, onAnyAuthStateChanged } from "@/lib/firebase";
import { SYSTEM_NAVIGATION } from "@/lib/navigation";
import type {
  NotificationItem,
  NotificationSeverity,
} from "@/app/api/notifications/route";
import {
  Bell,
  BellRing,
  AlertTriangle,
  Info,
  ShieldAlert,
  CheckCheck,
  Check,
  Trash2,
  Plus,
  Search,
  ExternalLink,
  X,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
} from "lucide-react";

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}/${mm}/${dd} · ${hh}:${min}`;
}

export default function DepartmentNotificationsClient({
  moduleId,
}: {
  moduleId: string;
}) {
  const mod = useMemo(
    () => SYSTEM_NAVIGATION.find((m) => m.id === moduleId),
    [moduleId]
  );

  const [scope, setScope] = useState<"module" | "all">(
    moduleId === "workspace" ? "all" : "module"
  );
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState<string>("");
  const [filterMode, setFilterMode] = useState<
    "all" | "unread" | "urgent" | "warning" | "info"
  >("all");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Create notification modal
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState<string>("");
  const [newMessage, setNewMessage] = useState<string>("");
  const [newTargetModule, setNewTargetModule] = useState<string>(
    moduleId === "workspace" ? "all" : moduleId
  );
  const [newSeverity, setNewSeverity] = useState<NotificationSeverity>("info");
  const [submitting, setSubmitting] = useState<boolean>(false);

  const fetchNotifications = useCallback(
    async (targetScope: "module" | "all") => {
      setLoading(true);
      try {
        const headers = await getAuthHeaders();
        if (!headers.Authorization) {
          setLoading(false);
          return;
        }
        const queryMod = targetScope === "all" ? "all" : moduleId;
        const res = await fetch(
          `/api/notifications?module=${encodeURIComponent(queryMod)}`,
          { headers }
        );
        const data = await res.json();
        if (!res.ok) {
          setFeedback({
            type: "error",
            text: data?.error || "تعذر تحميل الإشعارات",
          });
          return;
        }
        setItems(Array.isArray(data?.notifications) ? data.notifications : []);
      } catch (err) {
        console.error("Error loading notifications:", err);
        setFeedback({
          type: "error",
          text: "حدث خطأ أثناء الاتصال بالخادم",
        });
      } finally {
        setLoading(false);
      }
    },
    [moduleId]
  );

  useEffect(() => {
    let active = true;
    const unsub = onAnyAuthStateChanged((user) => {
      if (user && active) {
        fetchNotifications(scope);
      } else if (active) {
        setLoading(false);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [fetchNotifications, scope]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filterMode === "unread" && item.isRead) return false;
      if (
        (filterMode === "urgent" ||
          filterMode === "warning" ||
          filterMode === "info") &&
        item.severity !== filterMode
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        item.moduleLabel.toLowerCase().includes(q)
      );
    });
  }, [items, filterMode, search]);

  const stats = useMemo(() => {
    const total = items.length;
    const urgent = items.filter((i) => i.severity === "urgent" && !i.isRead).length;
    const unread = items.filter((i) => !i.isRead).length;
    return { total, urgent, unread };
  }, [items]);

  const handleMarkRead = async (ids: string[]) => {
    if (ids.length === 0) return;
    setBusyId(ids.length === 1 ? ids[0] : "bulk");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ markReadIds: ids }),
      });
      if (res.ok) {
        const idSet = new Set(ids);
        setItems((prev) =>
          prev.map((item) =>
            idSet.has(item.id) ? { ...item, isRead: true } : item
          )
        );
        if (ids.length > 1) {
          setFeedback({
            type: "success",
            text: "تم تحديد جميع الإشعارات المعروضة كمقروءة",
          });
        }
      }
    } catch {
      setFeedback({ type: "error", text: "تعذر تحديث حالة الإشعار" });
    } finally {
      setBusyId(null);
    }
  };

  const handleDismiss = async (id: string) => {
    setBusyId(id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/notifications?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers,
        }
      );
      if (res.ok) {
        setItems((prev) => prev.filter((item) => item.id !== id));
      }
    } catch {
      setFeedback({ type: "error", text: "تعذر إخفاء الإشعار" });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newMessage.trim()) {
      setFeedback({
        type: "error",
        text: "يرجى إدخال عنوان الإشعار ونص الرسالة",
      });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/notifications", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          moduleId: newTargetModule,
          title: newTitle.trim(),
          message: newMessage.trim(),
          severity: newSeverity,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر إرسال الإشعار",
        });
        return;
      }
      setModalOpen(false);
      setNewTitle("");
      setNewMessage("");
      setFeedback({
        type: "success",
        text: "تم إرسال الإشعار وتعميمه بنجاح",
      });
      await fetchNotifications(scope);
    } catch {
      setFeedback({ type: "error", text: "حدث خطأ أثناء إرسال الإشعار" });
    } finally {
      setSubmitting(false);
    }
  };

  const renderSeverityIcon = (sev: NotificationSeverity) => {
    if (sev === "urgent") {
      return (
        <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center shrink-0">
          <ShieldAlert className="w-5 h-5" />
        </div>
      );
    }
    if (sev === "warning") {
      return (
        <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center shrink-0">
          <AlertTriangle className="w-5 h-5" />
        </div>
      );
    }
    return (
      <div className="w-10 h-10 rounded-xl bg-[#dff0fc] text-[#0284c7] border border-sky-200 flex items-center justify-center shrink-0">
        <Info className="w-5 h-5" />
      </div>
    );
  };

  const severityLabel = (sev: NotificationSeverity) =>
    sev === "urgent" ? "عاجل" : sev === "warning" ? "تحذير" : "معلومة";

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="text-right space-y-1">
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-2">
            <span>{mod?.label || "النظام"}</span>
            <span aria-hidden="true">/</span>
            <span>الإشعارات والتنبيهات</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <BellRing className="w-6 h-6 text-[#0284c7]" />
            <span>
              {moduleId === "workspace"
                ? "مركز الإشعارات والتنبيهات الموحد"
                : `إشعارات قسم: ${mod?.label || moduleId}`}
            </span>
          </h1>
          <p className="text-sm text-slate-500">
            متابعة التنبيهات الحية المرتبطة ببيانات القسم وإصدار إشعارات داخلية لفريق العمل
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => fetchNotifications(scope)}
            disabled={loading}
            className="bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            تحديث
          </button>

          {stats.unread > 0 && (
            <button
              type="button"
              disabled={busyId === "bulk"}
              onClick={() =>
                handleMarkRead(
                  items.filter((i) => !i.isRead).map((i) => i.id)
                )
              }
              className="bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <CheckCheck className="w-4 h-4 text-[#0284c7]" />
              تحديد الكل كمقروء
            </button>
          )}

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition shadow-sm whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            إشعار جديد
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-bold ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-slate-500">
              إجمالي الإشعارات النشطة
            </div>
            <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">
              {stats.total}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-slate-500">
              إشعارات غير مقروءة
            </div>
            <div className="text-2xl font-black text-[#0284c7] mt-1 tabular-nums">
              {stats.unread}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-[#0284c7] flex items-center justify-center shrink-0">
            <BellRing className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-slate-500">
              تنبيهات عاجلة تحتاج إجراء
            </div>
            <div className="text-2xl font-black text-rose-600 mt-1 tabular-nums">
              {stats.urgent}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث في عنوان أو تفاصيل الإشعار..."
            className="w-full pr-10 pl-4 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-semibold text-slate-800"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Severity filter tabs */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: "all", label: "الكل" },
                { id: "unread", label: "غير مقروء" },
                { id: "urgent", label: "عاجل" },
                { id: "warning", label: "تحذير" },
                { id: "info", label: "معلومة" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                  filterMode === tab.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Scope switcher */}
          {moduleId !== "workspace" && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setScope("module")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                  scope === "module"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                هذا القسم فقط
              </button>
              <button
                type="button"
                onClick={() => setScope("all")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                  scope === "all"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                جميع الأقسام
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Notifications Feed */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between text-xs font-bold text-slate-600">
          <span>قائمة الإشعارات ({filteredItems.length})</span>
          <span>مرتبة حسب الأولوية والأحدث</span>
        </div>

        {loading ? (
          <div className="p-12 text-center text-sm font-bold text-slate-400">
            جاري فحص التنبيهات الحية من قاعدة البيانات...
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Bell className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="text-sm font-bold text-slate-700">
              لا توجد إشعارات مطابقة في هذا القسم حالياً
            </div>
            <p className="text-xs text-slate-500">
              تظهر هنا تلقائياً التنبيهات المرتبطة بالبيانات أو يمكنك إرسال إشعار جديد للفريق
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className={`p-5 flex flex-wrap items-start justify-between gap-4 transition-colors ${
                  item.isRead ? "bg-white opacity-80" : "bg-[#dff0fc]/15"
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  {renderSeverityIcon(item.severity)}
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span className="font-bold text-slate-700">
                        {item.moduleLabel}
                      </span>
                      {item.source === "announcement" && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-black text-[#0284c7]">
                            تعميم إداري
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-bold ${
                          item.severity === "urgent"
                            ? "text-rose-600"
                            : item.severity === "warning"
                            ? "text-amber-700"
                            : "text-[#0284c7]"
                        }`}
                      >
                        {severityLabel(item.severity)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {formatDateTime(item.createdAt)}
                      </span>
                      {item.createdBy && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>بواسطة: {item.createdBy}</span>
                        </>
                      )}
                      {!item.isRead && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-black text-[#0284c7]">جديد</span>
                        </>
                      )}
                    </div>

                    <h3 className="text-sm font-black text-slate-900">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {item.message}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {item.actionHref && (
                    <Link
                      href={item.actionHref}
                      className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-[#dff0fc] text-slate-700 hover:text-[#0284c7] text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {item.actionLabel || "فتح الشاشة"}
                    </Link>
                  )}

                  {!item.isRead && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleMarkRead([item.id])}
                      title="تحديد كمقروء"
                      className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#0284c7] text-slate-700 hover:text-[#0284c7] text-xs font-bold flex items-center gap-1 transition whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      تمت القراءة
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => handleDismiss(item.id)}
                    title={
                      item.source === "custom"
                        ? "حذف الإشعار"
                        : item.source === "announcement"
                        ? "إخفاء التعميم من قائمتي"
                        : "إخفاء الإشعار"
                    }
                    className="p-2 rounded-xl bg-white border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* New Notification Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">
                إرسال إشعار / تنبيه جديد
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateNotification} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    القسم المستهدف
                  </label>
                  <select
                    value={newTargetModule}
                    onChange={(e) => setNewTargetModule(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-bold text-slate-800"
                  >
                    <option value="all">جميع أقسام المركز</option>
                    {SYSTEM_NAVIGATION.filter((m) => m.id !== "dashboard").map(
                      (m) => (
                        <option key={m.id} value={m.id}>
                          {m.number}. {m.label}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    درجة الأهمية
                  </label>
                  <select
                    value={newSeverity}
                    onChange={(e) =>
                      setNewSeverity(e.target.value as NotificationSeverity)
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-bold text-slate-800"
                  >
                    <option value="info">معلومة / تنبيه عام</option>
                    <option value="warning">تحذير / متابعة مهمة</option>
                    <option value="urgent">عاجل / أولوية قصوى</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  عنوان الإشعار *
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="مثال: تنبيه بخصوص مواعيد عيادة الأسنان غداً"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-semibold text-slate-800"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  تفاصيل الإشعار *
                </label>
                <textarea
                  rows={3}
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder="اكتب نص الإشعار أو التعليمات المطلوبة..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-semibold text-slate-800 resize-none"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-black transition disabled:opacity-50"
                >
                  {submitting ? "جاري الإرسال..." : "إرسال الإشعار"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
