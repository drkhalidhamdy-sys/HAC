'use client';

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { SYSTEM_NAVIGATION, QuickActionItem } from "@/lib/navigation";
import { MODAL_QUICK_ACTION_OPTIONS } from "@/lib/quick-action-modal";
import { getAuthHeaders, onAnyAuthStateChanged } from "@/lib/firebase";
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Pencil,
  Save,
  X,
  Layers,
  Sparkles,
} from "lucide-react";

const CUSTOM_URL_VALUE = "__custom__";

export default function QuickActionsManagerClient({
  initialModuleId,
}: {
  initialModuleId?: string;
}) {
  const configurableModules = useMemo(
    () => SYSTEM_NAVIGATION.filter((m) => m.id !== "dashboard"),
    []
  );

  const defaultSelectedId = useMemo(() => {
    if (
      initialModuleId &&
      configurableModules.some((m) => m.id === initialModuleId)
    ) {
      return initialModuleId;
    }
    return "appointments";
  }, [initialModuleId, configurableModules]);

  const [selectedModuleId, setSelectedModuleId] =
    useState<string>(defaultSelectedId);
  const [customMap, setCustomMap] = useState<
    Record<string, QuickActionItem[]>
  >({});
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Add new action state
  const [newLabel, setNewLabel] = useState<string>("");
  const [selectedHrefOption, setSelectedHrefOption] = useState<string>("");
  const [customHref, setCustomHref] = useState<string>("/dashboard/");

  // Inline editing state
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editLabel, setEditLabel] = useState<string>("");
  const [editHref, setEditHref] = useState<string>("");

  const activeModule = useMemo(
    () =>
      configurableModules.find((m) => m.id === selectedModuleId) ||
      configurableModules[0],
    [configurableModules, selectedModuleId]
  );

  // Sub-screens of the currently selected module (excluding its quick-actions link)
  const activeSubScreens = useMemo(() => {
    if (!activeModule) return [];
    return activeModule.children.filter((c) => !c.isQuickAction);
  }, [activeModule]);

  // All navigable screens across all modules for cross-department quick links
  const allScreenGroups = useMemo(() => {
    return configurableModules.map((mod) => ({
      moduleId: mod.id,
      moduleLabel: `${mod.number}. ${mod.label}`,
      items: [
        { label: `الرئيسية — ${mod.label}`, href: mod.href },
        ...mod.children
          .filter((c) => !c.isQuickAction)
          .map((c) => ({ label: c.label, href: c.href })),
      ],
    }));
  }, [configurableModules]);

  useEffect(() => {
    if (!activeModule) return;
    const firstScreen = activeModule.children.find((c) => !c.isQuickAction);
    setSelectedHrefOption(firstScreen ? firstScreen.href : activeModule.href);
    setNewLabel("");
    setCustomHref(`${activeModule.href}/`);
    setEditingIndex(null);
  }, [selectedModuleId, activeModule]);

  useEffect(() => {
    let active = true;
    const loadSavedActions = async () => {
      try {
        const headers = await getAuthHeaders();
        if (!headers.Authorization) {
          if (active) setLoading(false);
          return;
        }
        const res = await fetch("/api/settings/quick-actions", { headers });
        if (res.ok) {
          const data = await res.json();
          if (active && data?.quickActions) {
            setCustomMap(data.quickActions);
          }
        }
      } catch (err) {
        console.error("Error loading quick actions:", err);
      } finally {
        if (active) setLoading(false);
      }
    };

    const unsub = onAnyAuthStateChanged((user) => {
      if (user) {
        loadSavedActions();
      } else if (active) {
        setLoading(false);
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const getModuleActions = (moduleId: string): QuickActionItem[] => {
    if (Array.isArray(customMap[moduleId])) {
      return customMap[moduleId];
    }
    const mod = configurableModules.find((m) => m.id === moduleId);
    return mod?.quickActions || [];
  };

  const activeActions = getModuleActions(activeModule.id);
  const isCustomized = Array.isArray(customMap[activeModule.id]);

  const persistModuleActions = async (
    moduleId: string,
    nextActions: QuickActionItem[],
    successMsg: string
  ) => {
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/settings/quick-actions", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ moduleId, actions: nextActions }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر حفظ التعديلات",
        });
        return false;
      }
      if (data?.quickActions) {
        setCustomMap(data.quickActions);
      } else {
        setCustomMap((prev) => ({ ...prev, [moduleId]: nextActions }));
      }
      setFeedback({ type: "success", text: successMsg });
      return true;
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ في الاتصال أثناء الحفظ",
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAddAction = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newLabel.trim();
    const href =
      selectedHrefOption === CUSTOM_URL_VALUE
        ? customHref.trim()
        : selectedHrefOption.trim();

    if (!label) {
      setFeedback({ type: "error", text: "يرجى إدخال اسم الإجراء السريع" });
      return;
    }
    if (!href || !href.startsWith("/")) {
      setFeedback({
        type: "error",
        text: "يرجى اختيار شاشة أو إدخال مسار صحيح يبدأ بـ /",
      });
      return;
    }

    const updated = [...activeActions, { label, href }];
    const ok = await persistModuleActions(
      activeModule.id,
      updated,
      `تمت إضافة "${label}" إلى قسم ${activeModule.label} وحفظه بنجاح`
    );
    if (ok) {
      setNewLabel("");
    }
  };

  const handleDeleteAction = async (idx: number) => {
    const target = activeActions[idx];
    const updated = activeActions.filter((_, i) => i !== idx);
    await persistModuleActions(
      activeModule.id,
      updated,
      `تم حذف الإجراء "${target.label}" من قسم ${activeModule.label}`
    );
    if (editingIndex === idx) setEditingIndex(null);
  };

  const handleMoveAction = async (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= activeActions.length) return;
    const updated = [...activeActions];
    const temp = updated[idx];
    updated[idx] = updated[targetIdx];
    updated[targetIdx] = temp;
    await persistModuleActions(
      activeModule.id,
      updated,
      "تم تحديث ترتيب الإجراءات السريعة"
    );
  };

  const handleStartEdit = (idx: number) => {
    setEditingIndex(idx);
    setEditLabel(activeActions[idx].label);
    setEditHref(activeActions[idx].href);
  };

  const handleSaveEdit = async (idx: number) => {
    const label = editLabel.trim();
    const href = editHref.trim();
    if (!label || !href.startsWith("/")) {
      setFeedback({
        type: "error",
        text: "يرجى إدخال اسم صحيح ومسار يبدأ بـ /",
      });
      return;
    }
    const updated = activeActions.map((item, i) =>
      i === idx ? { label, href } : item
    );
    const ok = await persistModuleActions(
      activeModule.id,
      updated,
      "تم تعديل الإجراء السريع وحفظه بنجاح"
    );
    if (ok) {
      setEditingIndex(null);
    }
  };

  const handleResetModule = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/settings/quick-actions", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ resetModuleId: activeModule.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر استعادة الاختصارات الافتراضية",
        });
        return;
      }
      if (data?.quickActions) {
        setCustomMap(data.quickActions);
      } else {
        setCustomMap((prev) => {
          const copy = { ...prev };
          delete copy[activeModule.id];
          return copy;
        });
      }
      setFeedback({
        type: "success",
        text: `تمت استعادة الإجراءات الافتراضية لقسم ${activeModule.label}`,
      });
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء استعادة الإعدادات الافتراضية",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="text-right">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#dff0fc] text-[#0284c7] text-xs font-bold mb-2">
            الإعدادات المركزية للإجراءات السريعة
          </div>
          <h1 className="text-2xl font-black text-slate-900">
            إدارة وإضافة الإجراءات السريعة للأقسام
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            اختر أي قسم من أقسام النظام لإضافة أزرار اختصار جديدة أو تعديل وترتيب الإجراءات السريعة الخاصة به
          </p>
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

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Departments List (Right column in RTL) */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-3xl p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between px-2 py-1">
            <div className="flex items-center gap-2 text-slate-800 font-black text-sm">
              <Layers className="w-4 h-4 text-[#0284c7]" />
              <span>أقسام النظام ({configurableModules.length})</span>
            </div>
            {loading && (
              <span className="text-[11px] font-bold text-slate-400">
                جاري التحميل...
              </span>
            )}
          </div>

          <div className="space-y-1.5 max-h-[680px] overflow-y-auto pl-1">
            {configurableModules.map((mod) => {
              const count = getModuleActions(mod.id).length;
              const customized = Array.isArray(customMap[mod.id]);
              const isSelected = mod.id === activeModule.id;

              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    setSelectedModuleId(mod.id);
                    setFeedback(null);
                  }}
                  className={`w-full text-right px-3.5 py-3 rounded-2xl border transition flex items-center justify-between gap-2 ${
                    isSelected
                      ? "bg-[#dff0fc] border-[#0284c7]/40 text-[#0369a1]"
                      : "bg-slate-50/70 hover:bg-slate-100 border-transparent text-slate-700"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-black truncate">
                      {mod.number}. {mod.label}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {count} {count === 1 ? "إجراء سريع" : "إجراءات سريعة"}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {customized && (
                      <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-700 text-[10px] font-bold">
                        مخصص
                      </span>
                    )}
                    <span
                      className={`w-6 h-6 rounded-full text-[11px] font-black flex items-center justify-center ${
                        isSelected
                          ? "bg-[#0284c7] text-white"
                          : "bg-white border border-slate-200 text-slate-600"
                      }`}
                    >
                      {count}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Department Quick Actions Editor (Left column in RTL) */}
        <div className="lg:col-span-8 space-y-6">
          {/* Active Department Header Card */}
          <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg bg-[#dff0fc] text-[#0284c7] text-xs font-black">
                  القسم {activeModule.number}
                </span>
                {isCustomized && (
                  <span className="px-2.5 py-1 rounded-lg bg-teal-50 text-teal-700 border border-teal-200 text-xs font-bold">
                    معدل ومخصص
                  </span>
                )}
              </div>
              <h2 className="text-xl font-black text-slate-900 mt-2">
                إجراءات قسم: {activeModule.label}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {activeModule.description}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeModule.id !== "settings" && (
                <Link
                  href={
                    activeModule.children.find((c) => c.isQuickAction)?.href ||
                    `/dashboard/${activeModule.id}/quick-actions`
                  }
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  معاينة شاشة القسم
                </Link>
              )}

              {isCustomized && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleResetModule}
                  className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  استعادة الافتراضي
                </button>
              )}
            </div>
          </div>

          {/* Add New Quick Action Form */}
          <form
            onSubmit={handleAddAction}
            className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-5"
          >
            <div className="flex items-center gap-2 text-slate-900 font-black text-base">
              <Plus className="w-5 h-5 text-[#0284c7]" />
              <span>إضافة إجراء سريع جديد لقسم {activeModule.label}</span>
            </div>

            {/* Quick-fill popup modal chips */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-500">
                نوافذ منبثقة فورية (تفتح مباشرة دون مغادرة الشاشة):
              </p>
              <div className="flex flex-wrap gap-2">
                {MODAL_QUICK_ACTION_OPTIONS.map((opt) => (
                  <button
                    key={opt.actionType}
                    type="button"
                    onClick={() => {
                      setNewLabel(opt.label.replace("نافذة منبثقة: ", ""));
                      setSelectedHrefOption(opt.href);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-xs font-bold transition"
                  >
                    {opt.label.replace("نافذة منبثقة: ", "")}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick-fill chips from this department's screens */}
            {activeSubScreens.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-500">
                  اختيار سريع من شاشات {activeModule.label}:
                </p>
                <div className="flex flex-wrap gap-2">
                  {activeSubScreens.map((screen) => (
                    <button
                      key={screen.id}
                      type="button"
                      onClick={() => {
                        setNewLabel(screen.label);
                        setSelectedHrefOption(screen.href);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#f8fafc] hover:bg-[#dff0fc] border border-slate-200 hover:border-[#0284c7]/40 text-slate-700 hover:text-[#0284c7] text-xs font-bold transition"
                    >
                      + {screen.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  اسم الزر / الإجراء السريع *
                </label>
                <input
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="مثال: تسجيل مريض جديد أو صرف فاتورة"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-sm font-semibold text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  الشاشة المستهدفة عند الضغط *
                </label>
                <select
                  value={selectedHrefOption}
                  onChange={(e) => setSelectedHrefOption(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-sm font-semibold text-slate-800"
                >
                  <optgroup label="نوافذ منبثقة فورية (فتح مباشر)">
                    {MODAL_QUICK_ACTION_OPTIONS.map((opt) => (
                      <option key={opt.actionType} value={opt.href}>
                        {opt.label}
                      </option>
                    ))}
                  </optgroup>
                  {allScreenGroups.map((group) => (
                    <optgroup key={group.moduleId} label={group.moduleLabel}>
                      {group.items.map((item) => (
                        <option
                          key={`${group.moduleId}-${item.href}-${item.label}`}
                          value={item.href}
                        >
                          {item.label} ({item.href})
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  <option value={CUSTOM_URL_VALUE}>
                    إدخال مسار مخصص يدوياً...
                  </option>
                </select>
              </div>
            </div>

            {selectedHrefOption === CUSTOM_URL_VALUE && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  المسار المخصص (يبدأ بـ /)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={customHref}
                  onChange={(e) => setCustomHref(e.target.value)}
                  placeholder="/dashboard/patients/list"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-sm font-mono text-slate-800 text-left"
                />
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white px-6 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition shadow-sm"
              >
                <Plus className="w-4 h-4" />
                {saving
                  ? "جاري الحفظ..."
                  : `إضافة وحفظ في قسم ${activeModule.label}`}
              </button>
            </div>
          </form>

          {/* Configured Quick Actions List */}
          <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">
                الإجراءات السريعة الحالية ({activeActions.length})
              </h3>
              <span className="text-xs text-slate-500 font-medium">
                تظهر هذه الأزرار في صفحة &quot;إجراءات سريعة&quot; الخاصة بالقسم
              </span>
            </div>

            {activeActions.length === 0 ? (
              <div className="py-10 px-6 rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-center space-y-2">
                <Sparkles className="w-7 h-7 text-[#0284c7] mx-auto" />
                <p className="text-sm font-bold text-slate-700">
                  لا توجد إجراءات سريعة مفعلة لهذا القسم حالياً
                </p>
                <p className="text-xs text-slate-500">
                  استخدم النموذج بالأعلى لإضافة اختصارات جديدة لقسم {activeModule.label}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {activeActions.map((act, idx) => {
                  const isEditing = editingIndex === idx;
                  return (
                    <div
                      key={`${act.href}-${idx}`}
                      className="p-4 rounded-2xl border border-slate-200 bg-[#f8fafc] flex flex-wrap items-center justify-between gap-3"
                    >
                      {isEditing ? (
                        <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-3">
                          <input
                            type="text"
                            value={editLabel}
                            onChange={(e) => setEditLabel(e.target.value)}
                            className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
                            placeholder="اسم الإجراء"
                          />
                          <input
                            type="text"
                            dir="ltr"
                            value={editHref}
                            onChange={(e) => setEditHref(e.target.value)}
                            className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono text-slate-800 text-left"
                            placeholder="/dashboard/..."
                          />
                        </div>
                      ) : (
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-7 h-7 rounded-full bg-[#dff0fc] text-[#0284c7] text-xs font-black flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-black text-slate-800 truncate">
                              {act.label}
                            </div>
                            <div
                              dir="ltr"
                              className="text-[11px] font-mono text-slate-500 truncate text-right"
                            >
                              {act.href}
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleSaveEdit(idx)}
                              className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1"
                            >
                              <Save className="w-3.5 h-3.5" />
                              حفظ
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingIndex(null)}
                              className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-600 text-xs font-bold flex items-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" />
                              إلغاء
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={saving || idx === 0}
                              onClick={() => handleMoveAction(idx, -1)}
                              title="تحريك لأعلى"
                              className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900 disabled:opacity-40"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={
                                saving || idx === activeActions.length - 1
                              }
                              onClick={() => handleMoveAction(idx, 1)}
                              title="تحريك لأسفل"
                              className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900 disabled:opacity-40"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleStartEdit(idx)}
                              title="تعديل"
                              className="p-2 rounded-xl bg-white border border-slate-200 text-[#0284c7] hover:bg-[#dff0fc]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <Link
                              href={act.href}
                              title="فتح الرابط"
                              className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-[#0284c7]"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleDeleteAction(idx)}
                              title="حذف"
                              className="p-2 rounded-xl bg-white border border-slate-200 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
