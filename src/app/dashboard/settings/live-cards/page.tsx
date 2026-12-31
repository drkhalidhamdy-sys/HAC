"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getAuthHeaders, onAnyAuthStateChanged } from "@/lib/firebase";
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  ExternalLink,
  Layers,
  LayoutGrid,
  Loader2,
  Lock,
  RotateCcw,
  Search,
  Settings2,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Unlock,
  User,
  Users,
  X,
} from "lucide-react";
import { PastelKpiCard } from "@/components/PastelReportKit";
import WorkspaceCardsCustomizer, {
  WORKSPACE_CARD_ICONS,
} from "@/components/WorkspaceCardsCustomizer";
import {
  DEFAULT_WORKSPACE_CARD_IDS,
  WORKSPACE_CARD_CATALOG,
  WORKSPACE_CARD_MAP,
  WORKSPACE_PRESET_BUNDLES,
  WORKSPACE_SECTIONS_META,
  type WorkspaceCardRuntimeData,
} from "@/lib/workspace-cards";
import {
  createDefaultSystemLiveCardsConfig,
  getDefaultSectionCardIds,
  resolveEffectiveRoleDefaultCards,
  SYSTEM_LIVE_CARD_SECTIONS,
  type SystemLiveCardsConfig,
} from "@/lib/live-cards-config";
import { ROLE_DEFINITIONS } from "@/lib/permissions";

type TabId = "sections" | "roles" | "users" | "global" | "my-workspace";

interface ManagedUserItem {
  id: string;
  fullName: string;
  username: string;
  role: string;
  jobTitle: string | null;
  departmentName: string | null;
  isActive: boolean;
  hasCustomWorkspaceCards: boolean;
  selectedCardIds: string[];
  allowedCardIds: string[];
}

type CustomizerTarget =
  | { kind: "section"; sectionId: string; title: string }
  | { kind: "role"; roleId: string; title: string }
  | { kind: "user"; userId: string; title: string }
  | { kind: "personal"; title: string };

const ROLE_LABEL_MAP = new Map(ROLE_DEFINITIONS.map((r) => [r.id, r]));

const SECTION_HREF_MAP: Record<string, string> = {
  appointments: "/dashboard/appointments",
  patients: "/dashboard/patients",
  doctors: "/dashboard/doctors",
  specialties: "/dashboard/specialties",
  crm: "/dashboard/crm",
  invoices: "/dashboard/invoices",
  finance: "/dashboard/finance",
  inventory: "/dashboard/inventory",
  equipment: "/dashboard/equipment",
  government: "/dashboard/government",
  hr: "/dashboard/hr",
  ai: "/dashboard/ai",
  management: "/dashboard/management",
  reports: "/dashboard/reports",
  settings: "/dashboard/settings",
};

export default function LiveCardsSettingsPage() {
  const [activeTab, setActiveTab] = useState<TabId>("sections");
  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    SYSTEM_LIVE_CARD_SECTIONS[0]?.id || "appointments"
  );
  const [selectedRoleId, setSelectedRoleId] = useState<string>(
    ROLE_DEFINITIONS[0]?.id || "SUPER_ADMIN"
  );
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [userSearch, setUserSearch] = useState<string>("");
  const [catalogSearch, setCatalogSearch] = useState<string>("");
  const [catalogSectionFilter, setCatalogSectionFilter] = useState<string>("all");

  // System-wide config state
  const [systemConfig, setSystemConfig] = useState<SystemLiveCardsConfig>(
    createDefaultSystemLiveCardsConfig()
  );
  const [canManageSystem, setCanManageSystem] = useState<boolean>(false);
  const [managedUsers, setManagedUsers] = useState<ManagedUserItem[]>([]);

  // Personal workspace cards + live runtime data
  const [personalCardIds, setPersonalCardIds] = useState<string[]>(
    DEFAULT_WORKSPACE_CARD_IDS
  );
  const [allowedCardIds, setAllowedCardIds] = useState<string[]>(
    DEFAULT_WORKSPACE_CARD_IDS
  );
  const [allowSelfCustomization, setAllowSelfCustomization] =
    useState<boolean>(true);
  const [cardsData, setCardsData] = useState<
    Record<string, WorkspaceCardRuntimeData>
  >({});
  const [cardsMonth, setCardsMonth] = useState<string>("");

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [customizerTarget, setCustomizerTarget] =
    useState<CustomizerTarget | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Read optional query params (?tab=sections&section=crm)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    const secParam = params.get("section");
    if (
      tabParam === "sections" ||
      tabParam === "roles" ||
      tabParam === "users" ||
      tabParam === "global" ||
      tabParam === "my-workspace"
    ) {
      setActiveTab(tabParam);
    }
    if (
      secParam &&
      SYSTEM_LIVE_CARD_SECTIONS.some((s) => s.id === secParam)
    ) {
      setSelectedSectionId(secParam);
    }
  }, []);

  const fetchAllData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }

      const [sysRes, cardsRes] = await Promise.all([
        fetch("/api/settings/live-cards", { headers }),
        fetch("/api/workspace/cards", { headers }),
      ]);

      const [sysData, wsData] = await Promise.all([
        sysRes.json(),
        cardsRes.json(),
      ]);

      if (sysRes.ok) {
        if (sysData?.config) {
          setSystemConfig(sysData.config);
        }
        const canManage = Boolean(sysData?.canManageSystem);
        setCanManageSystem(canManage);
        if (!canManage) {
          setActiveTab("my-workspace");
        }
        if (Array.isArray(sysData?.users)) {
          setManagedUsers(sysData.users);
          setSelectedUserId((prev) =>
            prev && sysData.users.some((u: ManagedUserItem) => u.id === prev)
              ? prev
              : sysData.users[0]?.id || ""
          );
        }
      }

      if (cardsRes.ok) {
        if (Array.isArray(wsData?.selectedCardIds)) {
          setPersonalCardIds(wsData.selectedCardIds);
        }
        if (Array.isArray(wsData?.allowedCardIds)) {
          setAllowedCardIds(wsData.allowedCardIds);
        }
        if (typeof wsData?.allowUserSelfCustomization === "boolean") {
          setAllowSelfCustomization(wsData.allowUserSelfCustomization);
        }
        if (wsData?.cardsData && typeof wsData.cardsData === "object") {
          setCardsData(wsData.cardsData);
        }
        if (typeof wsData?.month === "string") {
          setCardsMonth(wsData.month);
        }
      } else {
        setFeedback({
          type: "error",
          text: wsData?.error || "تعذر تحميل بيانات البطاقات الحية",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء تحميل إعدادات البطاقات الحية",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const unsub = onAnyAuthStateChanged((user) => {
      if (user && active) {
        fetchAllData();
      } else if (active) {
        setLoading(false);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [fetchAllData]);

  const disabledSet = useMemo(
    () => new Set(systemConfig.disabledCardIds),
    [systemConfig.disabledCardIds]
  );

  const allEnabledCatalogIds = useMemo(
    () =>
      WORKSPACE_CARD_CATALOG.filter((c) => !disabledSet.has(c.id)).map(
        (c) => c.id
      ),
    [disabledSet]
  );

  const allowedSet = useMemo(() => new Set(allowedCardIds), [allowedCardIds]);
  const personalSelectedSet = useMemo(
    () => new Set(personalCardIds),
    [personalCardIds]
  );

  // Active section helpers
  const activeSectionMeta = useMemo(
    () =>
      SYSTEM_LIVE_CARD_SECTIONS.find((s) => s.id === selectedSectionId) ||
      SYSTEM_LIVE_CARD_SECTIONS[0],
    [selectedSectionId]
  );

  const activeSectionEnabled =
    systemConfig.sectionEnabled[selectedSectionId] !== false;

  const activeSectionCardIds = useMemo(() => {
    const raw = Array.isArray(systemConfig.sectionCards[selectedSectionId])
      ? systemConfig.sectionCards[selectedSectionId]
      : getDefaultSectionCardIds(selectedSectionId);
    return raw.filter((id) => !disabledSet.has(id));
  }, [systemConfig.sectionCards, selectedSectionId, disabledSet]);

  const nativeCardsForActiveSection = useMemo(
    () =>
      WORKSPACE_CARD_CATALOG.filter((c) => c.sectionId === selectedSectionId),
    [selectedSectionId]
  );

  // Active role helpers
  const activeRoleMeta = useMemo(
    () =>
      ROLE_DEFINITIONS.find((r) => r.id === selectedRoleId) ||
      ROLE_DEFINITIONS[0],
    [selectedRoleId]
  );

  const activeRoleCardIds = useMemo(
    () =>
      resolveEffectiveRoleDefaultCards(systemConfig, selectedRoleId).filter(
        (id) => !disabledSet.has(id)
      ),
    [systemConfig, selectedRoleId, disabledSet]
  );

  const roleUsersCount = useMemo(
    () => managedUsers.filter((u) => u.role === selectedRoleId).length,
    [managedUsers, selectedRoleId]
  );

  // Active user helpers
  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return managedUsers;
    return managedUsers.filter((u) => {
      const roleLabel = ROLE_LABEL_MAP.get(u.role as never)?.label || u.role;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.jobTitle || "").toLowerCase().includes(q) ||
        (u.departmentName || "").toLowerCase().includes(q) ||
        roleLabel.toLowerCase().includes(q)
      );
    });
  }, [managedUsers, userSearch]);

  const activeUser = useMemo(
    () => managedUsers.find((u) => u.id === selectedUserId) || null,
    [managedUsers, selectedUserId]
  );

  // Global catalog filter
  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return WORKSPACE_CARD_CATALOG.filter((card) => {
      if (
        catalogSectionFilter !== "all" &&
        card.sectionId !== catalogSectionFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        card.title.toLowerCase().includes(q) ||
        card.description.toLowerCase().includes(q) ||
        card.sectionLabel.toLowerCase().includes(q)
      );
    });
  }, [catalogSearch, catalogSectionFilter]);

  // API mutation helper for system-wide settings
  const mutateSystemConfig = async (
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/settings/live-cards", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر حفظ إعدادات البطاقات الحية",
        });
        return false;
      }
      if (data?.config) {
        setSystemConfig(data.config);
        setAllowSelfCustomization(
          Boolean(data.config.allowUserSelfCustomization)
        );
      }
      if (Array.isArray(data?.users)) {
        setManagedUsers(data.users);
      }
      setFeedback({ type: "success", text: successMsg });
      return true;
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء حفظ إعدادات البطاقات الحية",
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  // Save personal workspace cards
  const savePersonalCards = async (nextIds: string[]) => {
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/workspace/cards", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ cardIds: nextIds }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر حفظ إعدادات بطاقات مساحتي",
        });
        return false;
      }
      setPersonalCardIds(
        Array.isArray(data?.selectedCardIds) ? data.selectedCardIds : nextIds
      );
      setFeedback({
        type: "success",
        text: "تم حفظ بطاقات مساحتي الشخصية بنجاح",
      });
      return true;
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء حفظ بطاقات مساحتي الشخصية",
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  // Handle modal save depending on target
  const handleCustomizerSave = async (nextIds: string[]) => {
    if (!customizerTarget) return;

    let ok = false;
    if (customizerTarget.kind === "section") {
      ok = await mutateSystemConfig(
        {
          action: "update_section",
          sectionId: customizerTarget.sectionId,
          cardIds: nextIds,
          enabled: true,
        },
        `تم تحديث البطاقات الحية لقسم "${activeSectionMeta?.label || ""}" بنجاح`
      );
    } else if (customizerTarget.kind === "role") {
      ok = await mutateSystemConfig(
        {
          action: "update_role",
          roleId: customizerTarget.roleId,
          cardIds: nextIds,
        },
        `تم تحديث البطاقات الافتراضية لدور "${activeRoleMeta?.label || ""}" بنجاح`
      );
    } else if (customizerTarget.kind === "user") {
      ok = await mutateSystemConfig(
        {
          action: "update_user",
          userId: customizerTarget.userId,
          cardIds: nextIds,
        },
        `تم حفظ البطاقات الحية للموظف "${activeUser?.fullName || ""}" بنجاح`
      );
    } else if (customizerTarget.kind === "personal") {
      ok = await savePersonalCards(nextIds);
    }

    if (ok) {
      setCustomizerTarget(null);
    }
  };

  // Quick reorder or toggle for section cards
  const moveSectionCard = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= activeSectionCardIds.length) return;
    const next = [...activeSectionCardIds];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    void mutateSystemConfig(
      {
        action: "update_section",
        sectionId: selectedSectionId,
        cardIds: next,
      },
      "تم تحديث ترتيب بطاقات القسم بنجاح"
    );
  };

  const toggleSectionCard = (cardId: string) => {
    const exists = activeSectionCardIds.includes(cardId);
    const next = exists
      ? activeSectionCardIds.filter((id) => id !== cardId)
      : [...activeSectionCardIds, cardId];
    void mutateSystemConfig(
      {
        action: "update_section",
        sectionId: selectedSectionId,
        cardIds: next,
      },
      exists ? "تمت إزالة البطاقة من القسم" : "تمت إضافة البطاقة إلى القسم"
    );
  };

  const toggleGlobalCardEnabled = (cardId: string) => {
    const isCurrentlyDisabled = disabledSet.has(cardId);
    const nextDisabled = isCurrentlyDisabled
      ? systemConfig.disabledCardIds.filter((id) => id !== cardId)
      : [...systemConfig.disabledCardIds, cardId];
    void mutateSystemConfig(
      {
        action: "update_global",
        disabledCardIds: nextDisabled,
      },
      isCurrentlyDisabled
        ? "تم تفعيل البطاقة على مستوى النظام"
        : "تم إيقاف البطاقة على مستوى النظام بالكامل"
    );
  };

  // Customizer modal initial props
  const customizerProps = useMemo(() => {
    if (!customizerTarget) {
      return { initialIds: [] as string[], allowedIds: allEnabledCatalogIds };
    }
    if (customizerTarget.kind === "section") {
      return {
        initialIds: activeSectionCardIds,
        allowedIds: allEnabledCatalogIds,
      };
    }
    if (customizerTarget.kind === "role") {
      return {
        initialIds: activeRoleCardIds,
        allowedIds: allEnabledCatalogIds,
      };
    }
    if (customizerTarget.kind === "user") {
      return {
        initialIds: activeUser?.selectedCardIds || [],
        allowedIds: activeUser?.allowedCardIds || [],
      };
    }
    return {
      initialIds: personalCardIds,
      allowedIds: allowedCardIds,
    };
  }, [
    customizerTarget,
    activeSectionCardIds,
    activeRoleCardIds,
    activeUser,
    personalCardIds,
    allowedCardIds,
    allEnabledCatalogIds,
  ]);

  const activeSectionsCount = useMemo(
    () =>
      SYSTEM_LIVE_CARD_SECTIONS.filter(
        (s) => systemConfig.sectionEnabled[s.id] !== false
      ).length,
    [systemConfig.sectionEnabled]
  );

  const canEditOwnWorkspace = allowSelfCustomization || canManageSystem;

  return (
    <div
      className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6"
      dir="rtl"
    >
      {/* Page Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-sky-50 text-[#0284c7] flex items-center justify-center shrink-0">
            <LayoutGrid className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <h1 className="text-xl md:text-2xl font-black text-slate-900 truncate">
              إدارة البطاقات الحية للنظام
            </h1>
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 tabular-nums">
              {canManageSystem ? (
                <>
                  <span>
                    الأقسام المفعّلة: {activeSectionsCount} /{" "}
                    {SYSTEM_LIVE_CARD_SECTIONS.length}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    البطاقات النشطة بالنظام:{" "}
                    {WORKSPACE_CARD_CATALOG.length -
                      systemConfig.disabledCardIds.length}{" "}
                    / {WORKSPACE_CARD_CATALOG.length}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>الموظفون: {managedUsers.length}</span>
                </>
              ) : (
                <>
                  <span>المفعّلة حالياً: {personalCardIds.length} بطاقة</span>
                  <span aria-hidden="true">·</span>
                  <span>المتاحة: {allowedCardIds.length} بطاقة</span>
                </>
              )}
              {cardsMonth && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold">{cardsMonth}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canManageSystem && (
            <button
              type="button"
              onClick={() => setConfirmResetAll(true)}
              disabled={saving}
              className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              إعادة ضبط النظام
            </button>
          )}
          <Link
            href="/dashboard/workspace"
            className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold flex items-center gap-1.5 transition"
          >
            الانتقال إلى مساحتي
            <ArrowLeft className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-bold ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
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
            className="opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="إغلاق الرسالة"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs (System Admins see all 5 tabs) */}
      {canManageSystem && (
        <div className="bg-white p-2 rounded-2xl border border-slate-200 flex flex-wrap items-center gap-1.5">
          {(
            [
              {
                id: "sections",
                label: "بطاقات أقسام النظام",
                icon: Layers,
                badge: `${SYSTEM_LIVE_CARD_SECTIONS.length}`,
              },
              {
                id: "roles",
                label: "الأدوار الوظيفية",
                icon: Shield,
                badge: `${ROLE_DEFINITIONS.length}`,
              },
              {
                id: "users",
                label: "بطاقات الموظفين",
                icon: Users,
                badge: `${managedUsers.length}`,
              },
              {
                id: "global",
                label: "كتالوج البطاقات والإعدادات",
                icon: Settings2,
                badge: `${WORKSPACE_CARD_CATALOG.length}`,
              },
              {
                id: "my-workspace",
                label: "بطاقات مساحتي",
                icon: User,
                badge: `${personalCardIds.length}`,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 transition cursor-pointer ${
                  active
                    ? "bg-[#0284c7] text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {tab.badge}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 flex flex-col items-center justify-center gap-3 text-slate-500">
          <Loader2 className="w-7 h-7 animate-spin text-[#0284c7]" />
          <span className="text-sm font-bold">
            جاري تحميل إعدادات البطاقات الحية...
          </span>
        </div>
      ) : (
        <>
          {/* TAB 1: SYSTEM SECTIONS */}
          {canManageSystem && activeTab === "sections" && activeSectionMeta && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Sections list */}
              <div className="lg:col-span-4 xl:col-span-3 bg-white rounded-2xl border border-slate-200 p-3 space-y-1.5 h-fit">
                <div className="px-2.5 py-2 text-xs font-black text-slate-700 border-b border-slate-100">
                  أقسام النظام ({SYSTEM_LIVE_CARD_SECTIONS.length})
                </div>
                <div className="space-y-1 max-h-[620px] overflow-y-auto pl-1">
                  {SYSTEM_LIVE_CARD_SECTIONS.map((sec) => {
                    const isActive = sec.id === selectedSectionId;
                    const isEnabled =
                      systemConfig.sectionEnabled[sec.id] !== false;
                    const rawList = Array.isArray(
                      systemConfig.sectionCards[sec.id]
                    )
                      ? systemConfig.sectionCards[sec.id]
                      : getDefaultSectionCardIds(sec.id);
                    const count = rawList.filter(
                      (id) => !disabledSet.has(id)
                    ).length;

                    return (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => setSelectedSectionId(sec.id)}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-right transition cursor-pointer ${
                          isActive
                            ? "bg-sky-50 border border-sky-200 text-[#0284c7]"
                            : "hover:bg-slate-50 border border-transparent text-slate-700"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-lg text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums ${
                              isActive
                                ? "bg-[#0284c7] text-white"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {sec.number}
                          </span>
                          <span className="text-xs font-bold truncate">
                            {sec.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isEnabled && (
                            <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                          )}
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums ${
                              isEnabled
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-400"
                            }`}
                          >
                            {isEnabled ? count : "مخفي"}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active section editor */}
              <div className="lg:col-span-8 xl:col-span-9 space-y-5">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
                  {/* Section header controls */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                    <div>
                      <div className="text-xs font-bold text-[#0284c7]">
                        القسم رقم {activeSectionMeta.number}
                      </div>
                      <h2 className="text-lg font-black text-slate-900">
                        {activeSectionMeta.label}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        تظهر هذه البطاقات الحية في أعلى صفحة القسم لكل مستخدم
                        يمتلك صلاحية الاطلاع عليها
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void mutateSystemConfig(
                            {
                              action: "update_section",
                              sectionId: selectedSectionId,
                              enabled: !activeSectionEnabled,
                            },
                            !activeSectionEnabled
                              ? `تم إظهار البطاقات الحية في قسم "${activeSectionMeta.label}"`
                              : `تم إخفاء البطاقات الحية في قسم "${activeSectionMeta.label}"`
                          )
                        }
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer disabled:opacity-50 ${
                          activeSectionEnabled
                            ? "bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100"
                            : "bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {activeSectionEnabled ? (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            ظاهر للمستخدمين
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            مخفي في هذا القسم
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          setCustomizerTarget({
                            kind: "section",
                            sectionId: selectedSectionId,
                            title: activeSectionMeta.label,
                          })
                        }
                        className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer disabled:opacity-50"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        إضافة أو تعديل البطاقات
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void mutateSystemConfig(
                            {
                              action: "update_section",
                              sectionId: selectedSectionId,
                              reset: true,
                            },
                            `تمت استعادة البطاقات الافتراضية لقسم "${activeSectionMeta.label}"`
                          )
                        }
                        className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 text-xs font-bold flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        الافتراضي
                      </button>

                      {SECTION_HREF_MAP[selectedSectionId] && (
                        <Link
                          href={SECTION_HREF_MAP[selectedSectionId]}
                          className="px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold flex items-center gap-1 transition"
                        >
                          معاينة القسم
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>

                  {/* Active cards preview with reorder & remove */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-700">
                        البطاقات المعروضة حالياً في القسم (
                        {activeSectionCardIds.length})
                      </span>
                      {!activeSectionEnabled && (
                        <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                          شريط البطاقات مخفي حالياً في هذا القسم
                        </span>
                      )}
                    </div>

                    {activeSectionCardIds.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-2">
                        <div className="text-sm font-bold text-slate-700">
                          لا توجد بطاقات حية مفعّلة لهذا القسم
                        </div>
                        <p className="text-xs text-slate-500">
                          اضغط على &quot;إضافة أو تعديل البطاقات&quot; لاختيار
                          البطاقات التي تريد عرضها في أعلى هذا القسم.
                        </p>
                      </div>
                    ) : (
                      <div
                        className={`grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5 ${
                          !activeSectionEnabled ? "opacity-55" : ""
                        }`}
                      >
                        {activeSectionCardIds.map((id, idx) => {
                          const def = WORKSPACE_CARD_MAP.get(id);
                          if (!def) return null;
                          const live = cardsData[id];
                          const Icon = WORKSPACE_CARD_ICONS[def.icon];
                          return (
                            <div
                              key={id}
                              className="relative group rounded-2xl border border-slate-200/80 bg-slate-50/50 p-2 space-y-2"
                            >
                              <PastelKpiCard
                                label={def.title}
                                value={live?.value ?? "—"}
                                tone={def.tone}
                                icon={Icon}
                                dir={live?.dir || "rtl"}
                                compact
                              />
                              <div className="flex items-center justify-between px-1.5 text-[11px]">
                                <span className="text-slate-500 font-semibold truncate">
                                  {def.sectionLabel}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    disabled={saving || idx === 0}
                                    onClick={() => moveSectionCard(idx, -1)}
                                    className="p-1 rounded-lg hover:bg-white text-slate-500 hover:text-slate-800 disabled:opacity-30 cursor-pointer"
                                    title="تقديم للأمام"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={
                                      saving ||
                                      idx === activeSectionCardIds.length - 1
                                    }
                                    onClick={() => moveSectionCard(idx, 1)}
                                    className="p-1 rounded-lg hover:bg-white text-slate-500 hover:text-slate-800 disabled:opacity-30 cursor-pointer"
                                    title="تأخير للخلف"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => toggleSectionCard(id)}
                                    className="p-1 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer"
                                    title="إزالة من القسم"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Quick-toggle native cards of this section */}
                  {nativeCardsForActiveSection.length > 0 && (
                    <div className="pt-4 border-t border-slate-100 space-y-2.5">
                      <div className="text-xs font-extrabold text-slate-700">
                        البطاقات الأساسية التابعة لقسم {activeSectionMeta.label}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {nativeCardsForActiveSection.map((card) => {
                          const isGloballyDisabled = disabledSet.has(card.id);
                          const isIncluded = activeSectionCardIds.includes(
                            card.id
                          );
                          const Icon = WORKSPACE_CARD_ICONS[card.icon];
                          return (
                            <button
                              key={card.id}
                              type="button"
                              disabled={saving || isGloballyDisabled}
                              onClick={() => toggleSectionCard(card.id)}
                              className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-right transition cursor-pointer disabled:opacity-50 ${
                                isIncluded
                                  ? "bg-sky-50/70 border-sky-200"
                                  : "bg-white border-slate-200 hover:border-slate-300"
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-[#0284c7] shrink-0">
                                  <Icon className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs font-extrabold text-slate-900 truncate">
                                    {card.title}
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate">
                                    {isGloballyDisabled
                                      ? "معطّلة على مستوى النظام"
                                      : card.description}
                                  </div>
                                </div>
                              </div>
                              <div
                                className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                                  isIncluded
                                    ? "bg-[#0284c7] text-white"
                                    : "border border-slate-300 bg-white"
                                }`}
                              >
                                {isIncluded && <Check className="w-3.5 h-3.5" />}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ROLES DEFAULTS */}
          {canManageSystem && activeTab === "roles" && activeRoleMeta && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Roles list */}
              <div className="lg:col-span-4 xl:col-span-3 bg-white rounded-2xl border border-slate-200 p-3 space-y-1.5 h-fit">
                <div className="px-2.5 py-2 text-xs font-black text-slate-700 border-b border-slate-100">
                  الأدوار الوظيفية ({ROLE_DEFINITIONS.length})
                </div>
                <div className="space-y-1">
                  {ROLE_DEFINITIONS.map((role) => {
                    const isActive = role.id === selectedRoleId;
                    const count = resolveEffectiveRoleDefaultCards(
                      systemConfig,
                      role.id
                    ).filter((id) => !disabledSet.has(id)).length;
                    const hasCustom = Array.isArray(
                      systemConfig.roleDefaultCards[role.id]
                    );
                    return (
                      <button
                        key={role.id}
                        type="button"
                        onClick={() => setSelectedRoleId(role.id)}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-right transition cursor-pointer ${
                          isActive
                            ? "bg-sky-50 border border-sky-200 text-[#0284c7]"
                            : "hover:bg-slate-50 border border-transparent text-slate-700"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold truncate">
                            {role.label}
                          </div>
                          <div className="text-[10px] text-slate-400 font-semibold">
                            {hasCustom ? "مخصّص للدور" : "الافتراضي العام"}
                          </div>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 tabular-nums shrink-0">
                          {count} بطاقة
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active role panel */}
              <div className="lg:col-span-8 xl:col-span-9 bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-black text-slate-900">
                        {activeRoleMeta.label}
                      </h2>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600">
                        {roleUsersCount} موظف
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {activeRoleMeta.description}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        setCustomizerTarget({
                          kind: "role",
                          roleId: selectedRoleId,
                          title: activeRoleMeta.label,
                        })
                      }
                      className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      تخصيص بطاقات الدور
                    </button>

                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void mutateSystemConfig(
                          {
                            action: "update_role",
                            roleId: selectedRoleId,
                            cardIds: activeRoleCardIds,
                            applyToExistingUsers: true,
                          },
                          `تم تعميم بطاقات دور "${activeRoleMeta.label}" على جميع موظفي هذا الدور بنجاح`
                        )
                      }
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      تعميم على جميع موظفي الدور
                    </button>

                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void mutateSystemConfig(
                          {
                            action: "update_role",
                            roleId: selectedRoleId,
                            reset: true,
                          },
                          `تمت استعادة البطاقات الافتراضية لدور "${activeRoleMeta.label}"`
                        )
                      }
                      className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 text-xs font-bold flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      الافتراضي
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="text-xs font-extrabold text-slate-700">
                    البطاقات الافتراضية التي تظهر في &quot;مساحتي&quot; لهذا
                    الدور ({activeRoleCardIds.length})
                  </div>
                  <p className="text-[11px] text-slate-500">
                    ملاحظة: يرى كل موظف فقط البطاقات المتوافقة مع صلاحياته
                    الفعلية في النظام، ولن تُعرض أي بيانات مالية أو حساسة دون
                    صلاحية صريحة.
                  </p>

                  {activeRoleCardIds.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs font-bold text-slate-500">
                      لا توجد بطاقات مفعّلة افتراضياً لهذا الدور حالياً
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
                      {activeRoleCardIds.map((id) => {
                        const def = WORKSPACE_CARD_MAP.get(id);
                        if (!def) return null;
                        const live = cardsData[id];
                        const Icon = WORKSPACE_CARD_ICONS[def.icon];
                        return (
                          <PastelKpiCard
                            key={id}
                            label={def.title}
                            value={live?.value ?? "—"}
                            meta={def.sectionLabel}
                            tone={def.tone}
                            icon={Icon}
                            dir={live?.dir || "rtl"}
                            compact
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: PER-USER MANAGEMENT */}
          {canManageSystem && activeTab === "users" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Users list */}
              <div className="lg:col-span-5 xl:col-span-4 bg-white rounded-2xl border border-slate-200 p-3 space-y-3 h-fit">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="بحث باسم الموظف أو الوظيفة أو الدور..."
                    className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#0284c7]/30"
                  />
                </div>

                <div className="space-y-1 max-h-[580px] overflow-y-auto pl-1">
                  {filteredUsers.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400 font-semibold">
                      لا يوجد موظفون مطابقون للبحث
                    </div>
                  ) : (
                    filteredUsers.map((u) => {
                      const isActive = u.id === selectedUserId;
                      const roleInfo = ROLE_LABEL_MAP.get(u.role as never);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => setSelectedUserId(u.id)}
                          className={`w-full flex items-center justify-between gap-2.5 p-3 rounded-xl text-right transition cursor-pointer ${
                            isActive
                              ? "bg-sky-50 border border-sky-200"
                              : "hover:bg-slate-50 border border-transparent"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-slate-900 truncate flex items-center gap-1.5">
                              <span>{u.fullName}</span>
                              {!u.isActive && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 font-bold">
                                  موقوف
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate mt-0.5">
                              {roleInfo?.label || u.role}
                              {u.jobTitle ? ` · ${u.jobTitle}` : ""}
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 tabular-nums">
                              {u.selectedCardIds.length} بطاقة
                            </span>
                            <span
                              className={`text-[10px] font-bold ${
                                u.hasCustomWorkspaceCards
                                  ? "text-[#0284c7]"
                                  : "text-slate-400"
                              }`}
                            >
                              {u.hasCustomWorkspaceCards ? "مخصّص" : "حسب الدور"}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Active user editor */}
              <div className="lg:col-span-7 xl:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
                {!activeUser ? (
                  <div className="p-10 text-center text-sm text-slate-400 font-bold">
                    اختر موظفاً من القائمة لعرض وتعديل بطاقاته الحية
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
                      <div className="space-y-1">
                        <h2 className="text-lg font-black text-slate-900">
                          {activeUser.fullName}
                        </h2>
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                          <span>
                            {ROLE_LABEL_MAP.get(activeUser.role as never)
                              ?.label || activeUser.role}
                          </span>
                          {activeUser.departmentName && (
                            <>
                              <span>·</span>
                              <span>{activeUser.departmentName}</span>
                            </>
                          )}
                          <span>·</span>
                          <span>
                            متاح له بصلاحياته: {activeUser.allowedCardIds.length}{" "}
                            بطاقة
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            setCustomizerTarget({
                              kind: "user",
                              userId: activeUser.id,
                              title: activeUser.fullName,
                            })
                          }
                          className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          تخصيص بطاقات الموظف
                        </button>

                        {activeUser.hasCustomWorkspaceCards && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() =>
                              void mutateSystemConfig(
                                {
                                  action: "update_user",
                                  userId: activeUser.id,
                                  resetToRoleDefault: true,
                                },
                                `تمت إعادة بطاقات "${activeUser.fullName}" للافتراضي الخاص بدوره`
                              )
                            }
                            className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            إعادة لافتراضي الدور
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-700">
                          البطاقات الحية المفعّلة للموظف (
                          {activeUser.selectedCardIds.length})
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2.5 py-1 rounded-lg ${
                            activeUser.hasCustomWorkspaceCards
                              ? "bg-sky-50 text-[#0284c7] border border-sky-200"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {activeUser.hasCustomWorkspaceCards
                            ? "تخصيص فردي"
                            : "يتبع إعدادات الدور الوظيفي"}
                        </span>
                      </div>

                      {activeUser.selectedCardIds.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs font-bold text-slate-500">
                          لا توجد بطاقات حية مفعّلة لهذا الموظف حالياً
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
                          {activeUser.selectedCardIds.map((id) => {
                            const def = WORKSPACE_CARD_MAP.get(id);
                            if (!def) return null;
                            const Icon = WORKSPACE_CARD_ICONS[def.icon];
                            return (
                              <PastelKpiCard
                                key={id}
                                label={def.title}
                                value={def.sectionLabel}
                                tone={def.tone}
                                icon={Icon}
                                compact
                              />
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: GLOBAL CATALOG & POLICY */}
          {canManageSystem && activeTab === "global" && (
            <div className="space-y-5">
              {/* Self customization policy card */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 max-w-2xl">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      systemConfig.allowUserSelfCustomization
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {systemConfig.allowUserSelfCustomization ? (
                      <Unlock className="w-5 h-5" />
                    ) : (
                      <Lock className="w-5 h-5" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-sm font-black text-slate-900">
                      السماح للموظفين بتخصيص بطاقات &quot;مساحتي&quot; بأنفسهم
                    </h2>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      عند التفعيل، يستطيع كل موظف اختيار بطاقاته داخل
                      &quot;مساحتي&quot; ضمن حدود صلاحياته. عند الإيقاف، تصبح
                      الإدارة مركزية بالكامل من قِبل مدير النظام عبر هذه الشاشة
                      فقط.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void mutateSystemConfig(
                      {
                        action: "update_global",
                        allowUserSelfCustomization:
                          !systemConfig.allowUserSelfCustomization,
                      },
                      !systemConfig.allowUserSelfCustomization
                        ? "تم السماح للموظفين بتخصيص بطاقات مساحتي بأنفسهم"
                        : "تم تحويل تخصيص البطاقات الحية للإدارة المركزية فقط"
                    )
                  }
                  className={`px-4 py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer disabled:opacity-50 ${
                    systemConfig.allowUserSelfCustomization
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : "bg-amber-600 hover:bg-amber-700 text-white"
                  }`}
                >
                  {systemConfig.allowUserSelfCustomization
                    ? "مسموح للموظفين (اضغط للتقييد)"
                    : "إدارة مركزية فقط (اضغط للسماح)"}
                </button>
              </div>

              {/* Global card catalog enable/disable */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-black text-slate-900">
                      كتالوج البطاقات الحية على مستوى النظام (
                      {WORKSPACE_CARD_CATALOG.length} بطاقة)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      أي بطاقة يتم إيقافها هنا تُخفى تلقائياً من جميع الأقسام
                      والأدوار ومساحات الموظفين
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[210px]">
                      <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={catalogSearch}
                        onChange={(e) => setCatalogSearch(e.target.value)}
                        placeholder="بحث في البطاقات..."
                        className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#0284c7]/30"
                      />
                    </div>
                    <select
                      value={catalogSectionFilter}
                      onChange={(e) => setCatalogSectionFilter(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-[#0284c7]/30"
                    >
                      <option value="all">كل الأقسام (16)</option>
                      {WORKSPACE_SECTIONS_META.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.number}. {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {filteredCatalog.map((card) => {
                    const isDisabled = disabledSet.has(card.id);
                    const Icon = WORKSPACE_CARD_ICONS[card.icon];
                    return (
                      <div
                        key={card.id}
                        className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 transition ${
                          isDisabled
                            ? "bg-slate-50 border-slate-200 opacity-70"
                            : "bg-white border-slate-200"
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                              isDisabled
                                ? "bg-slate-200 text-slate-500"
                                : "bg-sky-50 text-[#0284c7]"
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-xs font-extrabold text-slate-900 truncate">
                              {card.title}
                            </div>
                            <div className="text-[11px] font-bold text-[#0284c7]">
                              {card.sectionNumber}. {card.sectionLabel}
                            </div>
                            <p className="text-[11px] text-slate-500 line-clamp-2">
                              {card.description}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => toggleGlobalCardEnabled(card.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold shrink-0 transition cursor-pointer disabled:opacity-50 ${
                            isDisabled
                              ? "bg-slate-200 hover:bg-emerald-600 text-slate-700 hover:text-white"
                              : "bg-emerald-50 hover:bg-rose-50 text-emerald-700 hover:text-rose-700 border border-emerald-200 hover:border-rose-200"
                          }`}
                        >
                          {isDisabled ? "معطّلة" : "مفعّلة"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: MY WORKSPACE (also fallback view for non-admins) */}
          {(!canManageSystem || activeTab === "my-workspace") && (
            <div className="space-y-6">
              {!canEditOwnWorkspace && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center gap-3 text-amber-900 text-xs font-bold">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>
                    يتم التحكم في البطاقات الحية لحسابك مركزياً من قِبل مدير
                    النظام.
                  </span>
                </div>
              )}

              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm font-black text-slate-900">
                    البطاقات الحية المفعّلة في مساحتي ({personalCardIds.length})
                  </div>
                  {canEditOwnWorkspace && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          setCustomizerTarget({
                            kind: "personal",
                            title: "مساحتي الشخصية",
                          })
                        }
                        className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        إضافة أو إزالة بطاقات
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void savePersonalCards(
                            DEFAULT_WORKSPACE_CARD_IDS.filter((id) =>
                              allowedSet.has(id)
                            )
                          )
                        }
                        className="text-xs font-bold text-slate-500 hover:text-[#0284c7] flex items-center gap-1.5 px-3 py-2 rounded-xl hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        استعادة الافتراضي
                      </button>
                    </div>
                  )}
                </div>

                {personalCardIds.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs font-bold text-slate-500">
                    لا توجد بطاقات حية مفعّلة في مساحتي حالياً
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
                    {personalCardIds.map((id) => {
                      const def = WORKSPACE_CARD_MAP.get(id);
                      if (!def) return null;
                      const live = cardsData[id];
                      const Icon = WORKSPACE_CARD_ICONS[def.icon];
                      return (
                        <Link
                          key={id}
                          href={def.href}
                          className="block group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284c7] rounded-2xl"
                        >
                          <PastelKpiCard
                            label={def.title}
                            value={live?.value ?? "—"}
                            meta={id === "my_salary" ? live?.meta : undefined}
                            subtitle={
                              id === "my_salary" ? live?.subtitle : undefined
                            }
                            tone={def.tone}
                            icon={Icon}
                            dir={live?.dir || "rtl"}
                            compact
                            className="h-full group-hover:-translate-y-0.5 transition-transform duration-150"
                          />
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>

              {canEditOwnWorkspace && (
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-black text-slate-900">
                      باقات جاهزة لمساحتي
                    </h2>
                    <span className="text-[11px] font-semibold text-slate-500">
                      تطبيق سريع بنقرة واحدة
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                    {WORKSPACE_PRESET_BUNDLES.map((preset) => {
                      const applicable = preset.cardIds.filter((id) =>
                        allowedSet.has(id)
                      );
                      const isCurrent =
                        applicable.length === personalCardIds.length &&
                        applicable.every((id) => personalSelectedSet.has(id));
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={saving || applicable.length === 0}
                          onClick={() => void savePersonalCards(applicable)}
                          className={`text-right p-4 rounded-xl border transition cursor-pointer disabled:opacity-50 ${
                            isCurrent
                              ? "bg-sky-50/70 border-[#0284c7]/40 ring-1 ring-[#0284c7]/20"
                              : "bg-white border-slate-200 hover:border-[#0284c7]/50 hover:bg-slate-50/70"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-slate-900">
                              {preset.label}
                            </span>
                            {isCurrent && (
                              <span className="w-5 h-5 rounded-full bg-[#0284c7] text-white flex items-center justify-center shrink-0">
                                <Check className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                            {applicable.length} بطاقات
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Customizer Modal */}
      <WorkspaceCardsCustomizer
        open={Boolean(customizerTarget)}
        initialSelectedIds={customizerProps.initialIds}
        allowedCardIds={customizerProps.allowedIds}
        cardsData={cardsData}
        saving={saving}
        onClose={() => setCustomizerTarget(null)}
        onSave={handleCustomizerSave}
      />

      {/* Confirm Reset All Modal */}
      {confirmResetAll && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setConfirmResetAll(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <RotateCcw className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900">
                  إعادة ضبط إعدادات البطاقات الحية للنظام
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  سيتم استعادة إعدادات الأقسام والأدوار والكتالوج العام إلى
                  الحالة الافتراضية.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmResetAll(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  const ok = await mutateSystemConfig(
                    { action: "reset_all" },
                    "تمت إعادة ضبط إعدادات البطاقات الحية للنظام بالكامل بنجاح"
                  );
                  if (ok) setConfirmResetAll(false);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                تأكيد إعادة الضبط
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
