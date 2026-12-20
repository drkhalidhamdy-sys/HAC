'use client';

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getAuthHeaders, onAnyAuthStateChanged } from "@/lib/firebase";
import { SYSTEM_NAVIGATION } from "@/lib/navigation";
import type {
  AnnouncementSeverity,
  CenterAnnouncement,
} from "@/lib/announcements";
import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  Megaphone,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
  ExternalLink,
  X,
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

export default function AnnouncementsPage() {
  const [items, setItems] = useState<CenterAnnouncement[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [targetModuleId, setTargetModuleId] = useState("all");
  const [severity, setSeverity] = useState<AnnouncementSeverity>("warning");
  const [body, setBody] = useState("");

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchAnnouncements = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }
      const res = await fetch("/api/management/announcements", { headers });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر تحميل التعميمات الإدارية",
        });
        return;
      }
      setItems(Array.isArray(data?.announcements) ? data.announcements : []);
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء الاتصال بالخادم",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const unsub = onAnyAuthStateChanged((user) => {
      if (user && active) {
        fetchAnnouncements();
      } else if (active) {
        setLoading(false);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [fetchAnnouncements]);

  const publish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      setFeedback({
        type: "error",
        text: "يرجى إدخال عنوان التعميم ونص الرسالة",
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/management/announcements", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          title: title.trim(),
          targetModuleId,
          severity,
          body: body.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر نشر التعميم الإداري",
        });
        return;
      }
      if (data?.announcement) {
        setItems((prev) => [data.announcement, ...prev]);
      } else {
        await fetchAnnouncements();
      }
      setTitle("");
      setBody("");
      setFeedback({
        type: "success",
        text: "تم نشر التعميم الإداري وإرساله تلقائياً إلى قسم الإشعارات المستهدف",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء نشر التعميم الإداري",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/management/announcements?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر حذف التعميم",
        });
        return;
      }
      setItems((prev) => prev.filter((item) => item.id !== id));
      setConfirmDeleteId(null);
      setFeedback({
        type: "success",
        text: "تم حذف التعميم وإزالته من إشعارات الأقسام",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء حذف التعميم",
      });
    } finally {
      setBusyId(null);
    }
  };

  const renderSeverityIcon = (sev: AnnouncementSeverity) => {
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

  const severityLabel = (sev: AnnouncementSeverity) =>
    sev === "urgent" ? "تعميم عاجل" : sev === "warning" ? "تعميم مهم" : "تعميم عام";

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="text-right space-y-1">
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-2">
            <span>الإدارة</span>
            <span aria-hidden="true">/</span>
            <span>التعميمات الإدارية</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <Megaphone className="w-6 h-6 text-[#0284c7]" />
            <span>التعميمات الإدارية</span>
          </h1>
          <p className="text-sm text-slate-500">
            إصدار التعميمات والقرارات الإدارية مع ربطها المباشر بمركز الإشعارات في الأقسام المستهدفة
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={fetchAnnouncements}
            disabled={loading}
            className="bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            تحديث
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

      {/* Compose Announcement Card */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h2 className="text-sm font-black text-slate-900">
            إصدار تعميم إداري جديد
          </h2>
          <span className="text-xs font-semibold text-[#0284c7]">
            يُرسل تلقائياً إلى إشعارات القسم المختار وإدارة المركز
          </span>
        </div>

        <form onSubmit={publish} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                عنوان التعميم *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: تعميم بخصوص مواعيد إغلاق الخزينة اليومية"
                className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-800 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                القسم / الجهة المستهدفة
              </label>
              <select
                value={targetModuleId}
                onChange={(e) => setTargetModuleId(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none"
              >
                <option value="all">جميع الأقسام والموظفين</option>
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
                value={severity}
                onChange={(e) =>
                  setSeverity(e.target.value as AnnouncementSeverity)
                }
                className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none"
              >
                <option value="info">تعميم عام (معلومة)</option>
                <option value="warning">تعميم مهم (تحذير)</option>
                <option value="urgent">تعميم عاجل (أولوية قصوى)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              نص التعميم الإداري *
            </label>
            <textarea
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="اكتب تفاصيل التعميم الإداري والتعليمات المطلوب تنفيذها..."
              className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-800 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none resize-none"
              required
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition shadow-xs disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? "جاري النشر والربط..." : "نشر التعميم وإرسال الإشعار"}
            </button>
          </div>
        </form>
      </div>

      {/* Published Announcements Feed */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between text-xs font-bold text-slate-600">
          <span>سجل التعميمات المنشورة ({items.length})</span>
          <span>متزامن مع نظام الإشعارات</span>
        </div>

        {loading ? (
          <div className="p-12 text-center text-sm font-bold text-slate-400">
            جاري تحميل التعميمات الإدارية...
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center space-y-2.5">
            <Megaphone className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="text-sm font-bold text-slate-700">
              لا توجد تعميمات منشورة حالياً
            </div>
            <p className="text-xs text-slate-500">
              عند نشر أي تعميم إداري سيظهر هنا ويصل فوراً إلى إشعارات القسم المستهدف
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map((item) => {
              const targetNotificationsHref =
                item.targetModuleId === "all"
                  ? "/dashboard/workspace/notifications"
                  : `/dashboard/${item.targetModuleId}/notifications`;

              return (
                <div
                  key={item.id}
                  className="p-5 flex flex-wrap items-start justify-between gap-4 hover:bg-slate-50/60 transition-colors"
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    {renderSeverityIcon(item.severity)}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span className="font-bold text-slate-700">
                          {item.targetLabel}
                        </span>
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
                        <span aria-hidden="true">·</span>
                        <span>بواسطة: {item.createdBy}</span>
                      </div>

                      <h3 className="text-sm font-black text-slate-900">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                        {item.body}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link
                      href={targetNotificationsHref}
                      className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-[#dff0fc] text-slate-700 hover:text-[#0284c7] text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      عرض في الإشعارات
                    </Link>

                    {confirmDeleteId === item.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleDelete(item.id)}
                          className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition disabled:opacity-50 whitespace-nowrap"
                        >
                          تأكيد الحذف
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900 text-xs font-bold transition"
                        >
                          إلغاء
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => setConfirmDeleteId(item.id)}
                        title="حذف التعميم من السجل والإشعارات"
                        className="p-2 rounded-xl bg-white border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 transition"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
