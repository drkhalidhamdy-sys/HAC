'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Award,
  Banknote,
  BarChart3,
  Bot,
  Building2,
  CalendarCheck,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Cpu,
  CreditCard,
  Crown,
  DoorOpen,
  FileText,
  FolderKanban,
  Gift,
  Heart,
  History,
  Landmark,
  ListChecks,
  Loader2,
  Megaphone,
  MessageSquare,
  Package,
  Plus,
  RotateCcw,
  Scale,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Stethoscope,
  Tag,
  TrendingUp,
  UserCheck,
  UserCog,
  Users,
  UsersRound,
  UserX,
  Vault,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import {
  DEFAULT_WORKSPACE_CARD_IDS,
  WORKSPACE_CARD_CATALOG,
  WORKSPACE_CARD_MAP,
  WORKSPACE_SECTIONS_META,
  type WorkspaceCardDefinition,
  type WorkspaceCardIconName,
  type WorkspaceCardRuntimeData,
} from '@/lib/workspace-cards';

export const WORKSPACE_CARD_ICONS: Record<
  WorkspaceCardIconName,
  React.ComponentType<{ className?: string }>
> = {
  Wallet,
  Banknote,
  Award,
  UserCheck,
  UserX,
  CheckSquare,
  Gift,
  CalendarCheck,
  Clock,
  ClipboardList,
  Users,
  Heart,
  Stethoscope,
  Activity,
  Building2,
  DoorOpen,
  Megaphone,
  Tag,
  TrendingUp,
  CreditCard,
  Vault,
  Landmark,
  Scale,
  Package,
  ShoppingCart,
  Wrench,
  Cpu,
  ShieldCheck,
  FileText,
  UserCog,
  UsersRound,
  Bot,
  Sparkles,
  Crown,
  ListChecks,
  BarChart3,
  MessageSquare,
  Settings,
  History,
};

interface WorkspaceCardsCustomizerProps {
  open: boolean;
  initialSelectedIds: string[];
  allowedCardIds: string[];
  cardsData: Record<string, WorkspaceCardRuntimeData>;
  saving: boolean;
  onClose: () => void;
  onSave: (nextCardIds: string[]) => Promise<void> | void;
}

export default function WorkspaceCardsCustomizer({
  open,
  initialSelectedIds,
  allowedCardIds,
  cardsData,
  saving,
  onClose,
  onSave,
}: WorkspaceCardsCustomizerProps) {
  const [draftIds, setDraftIds] = useState<string[]>(initialSelectedIds);
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');

  useEffect(() => {
    if (open) {
      setDraftIds(initialSelectedIds);
      setSelectedSectionId('');
    }
  }, [open, initialSelectedIds]);

  const allowedSet = useMemo(() => new Set(allowedCardIds), [allowedCardIds]);

  const availableCatalog = useMemo(
    () => WORKSPACE_CARD_CATALOG.filter((c) => allowedSet.has(c.id)),
    [allowedSet]
  );

  const availableSections = useMemo(() => {
    const present = new Set(availableCatalog.map((c) => c.sectionId));
    return WORKSPACE_SECTIONS_META.filter((s) => present.has(s.id));
  }, [availableCatalog]);

  const draftSet = useMemo(() => new Set(draftIds), [draftIds]);

  const cardsBySection = useMemo(() => {
    const map = new Map<string, WorkspaceCardDefinition[]>();
    for (const card of availableCatalog) {
      const list = map.get(card.sectionId) || [];
      list.push(card);
      map.set(card.sectionId, list);
    }
    return map;
  }, [availableCatalog]);

  const selectedSectionMeta = useMemo(
    () => availableSections.find((s) => s.id === selectedSectionId) || null,
    [availableSections, selectedSectionId]
  );

  const selectedSectionCards = useMemo(() => {
    if (!selectedSectionId) return [];
    return cardsBySection.get(selectedSectionId) || [];
  }, [cardsBySection, selectedSectionId]);

  const defaultAllowedIds = useMemo(
    () => DEFAULT_WORKSPACE_CARD_IDS.filter((id) => allowedSet.has(id)),
    [allowedSet]
  );

  if (!open) return null;

  const toggleCard = (id: string) => {
    setDraftIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const addAllInSelectedSection = () => {
    if (selectedSectionCards.length === 0) return;
    setDraftIds((prev) => {
      const next = new Set(prev);
      for (const card of selectedSectionCards) {
        next.add(card.id);
      }
      return Array.from(next);
    });
  };

  const moveCard = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draftIds.length) return;
    setDraftIds((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleResetDefault = () => {
    setDraftIds(defaultAllowedIds);
  };

  const handleSubmit = async () => {
    await onSave(draftIds);
  };

  const selectedSectionAddedCount = selectedSectionCards.filter((c) =>
    draftSet.has(c.id)
  ).length;
  const selectedSectionAvailableToAddCount =
    selectedSectionCards.length - selectedSectionAddedCount;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
      dir="rtl"
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-50 text-[#0284c7] flex items-center justify-center shrink-0">
              <Plus className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-slate-900 truncate">
                إضافة بطاقة
              </h2>
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 mt-0.5 tabular-nums">
                <span>اختر القسم لعرض البطاقات المتاحة للإضافة</span>
                <span aria-hidden="true">·</span>
                <span>المضافة حالياً: {draftIds.length}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Step 1: Select Section Dropdown */}
          <div className="space-y-2">
            <label
              htmlFor="workspace-card-section-select"
              className="block text-xs font-black text-slate-800"
            >
              اختر القسم
            </label>
            <div className="relative">
              <select
                id="workspace-card-section-select"
                value={selectedSectionId}
                onChange={(e) => setSelectedSectionId(e.target.value)}
                className="w-full appearance-none rounded-xl border border-slate-300 bg-white pr-4 pl-10 py-3 text-sm font-bold text-slate-800 outline-none focus:border-[#0284c7] focus:ring-2 focus:ring-[#0284c7]/15 transition cursor-pointer"
              >
                <option value="">-- اختر القسم --</option>
                {availableSections.map((sec) => {
                  const secCards = cardsBySection.get(sec.id) || [];
                  const addedCount = secCards.filter((c) => draftSet.has(c.id)).length;
                  return (
                    <option key={sec.id} value={sec.id}>
                      {String(sec.number).padStart(2, '0')}. {sec.label} ({secCards.length} بطاقات
                      {addedCount > 0 ? ` · ${addedCount} مضافة` : ''})
                    </option>
                  );
                })}
              </select>
              <ChevronDown className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Step 2: Either Section Picker Grid OR Available Cards in Selected Section */}
          {availableSections.length === 0 ? (
            <div className="py-10 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 space-y-1.5">
              <p className="text-sm font-bold text-slate-700">
                لا توجد أقسام متاحة لك لإضافة بطاقات منها حالياً
              </p>
              <p className="text-xs text-slate-500">
                تواصل مع مسؤول النظام لمنحك صلاحيات الأقسام المطلوبة.
              </p>
            </div>
          ) : !selectedSectionMeta ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-700">
                  الأقسام المتاحة ({availableSections.length})
                </span>
                <span className="text-[11px] text-slate-500">
                  اضغط على القسم لعرض بطاقاته المتاحة للإضافة
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {availableSections.map((sec) => {
                  const secCards = cardsBySection.get(sec.id) || [];
                  const addedCount = secCards.filter((c) => draftSet.has(c.id)).length;
                  const remainingCount = secCards.length - addedCount;

                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => setSelectedSectionId(sec.id)}
                      className="text-right p-3.5 rounded-xl border border-slate-200 bg-white hover:border-[#0284c7] hover:bg-sky-50/35 transition cursor-pointer flex items-center justify-between gap-3 group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-slate-100 group-hover:bg-[#0284c7] group-hover:text-white text-slate-600 flex items-center justify-center shrink-0 transition">
                          <FolderKanban className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-black text-slate-900 truncate">
                            {sec.label}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums flex items-center gap-1.5 flex-wrap">
                            <span>
                              {remainingCount > 0
                                ? `${remainingCount} متاحة للإضافة`
                                : 'جميع البطاقات مضافة'}
                            </span>
                            {addedCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-700 font-bold">
                                  {addedCount} مضافة
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <ChevronLeft className="w-4 h-4 text-slate-400 group-hover:text-[#0284c7] shrink-0 transition" />
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Selected Section Header Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedSectionId('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition cursor-pointer shrink-0"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                    الأقسام
                  </button>
                  <div className="min-w-0">
                    <h3 className="text-sm font-black text-slate-900 truncate">
                      {selectedSectionMeta.label}
                    </h3>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {selectedSectionAvailableToAddCount > 0
                        ? `${selectedSectionAvailableToAddCount} بطاقة متاحة للإضافة`
                        : 'تمت إضافة جميع بطاقات هذا القسم'}{' '}
                      · ({selectedSectionAddedCount} / {selectedSectionCards.length} مضافة)
                    </p>
                  </div>
                </div>

                {selectedSectionAvailableToAddCount > 0 && (
                  <button
                    type="button"
                    onClick={addAllInSelectedSection}
                    className="px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-[#0284c7] text-[11px] font-bold flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    إضافة كل بطاقات القسم
                  </button>
                )}
              </div>

              {/* Cards in Selected Section */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {selectedSectionCards.map((card: WorkspaceCardDefinition) => {
                  const isSelected = draftSet.has(card.id);
                  const Icon = WORKSPACE_CARD_ICONS[card.icon];
                  const live = cardsData[card.id];

                  return (
                    <div
                      key={card.id}
                      onClick={() => toggleCard(card.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleCard(card.id);
                        }
                      }}
                      className={`rounded-xl border px-3.5 py-3 transition cursor-pointer flex items-center justify-between gap-3 ${
                        isSelected
                          ? 'bg-emerald-50/45 border-emerald-500/60'
                          : 'bg-white border-slate-200 hover:border-[#0284c7] hover:bg-sky-50/25'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-black text-slate-900">
                            {card.title}
                          </div>
                          {card.description && (
                            <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                              {card.description}
                            </p>
                          )}
                          {live && (
                            <div
                              dir={live.dir || 'rtl'}
                              className="text-xs font-mono tabular-nums font-bold text-slate-700 mt-1 text-right"
                            >
                              {live.value}
                            </div>
                          )}
                        </div>
                      </div>

                      <div
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0 whitespace-nowrap transition ${
                          isSelected
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[#0284c7] text-white'
                        }`}
                      >
                        {isSelected ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            تمت الإضافة
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" />
                            إضافة
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Compact Currently Added Cards Strip (Reorder / Remove) */}
          {draftIds.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-slate-800">
                  البطاقات المضافة حالياً ({draftIds.length})
                </div>
                <button
                  type="button"
                  onClick={() => setDraftIds([])}
                  className="text-[11px] font-bold text-rose-600 hover:text-rose-700 hover:underline cursor-pointer whitespace-nowrap"
                >
                  إزالة الكل
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {draftIds.map((id, idx) => {
                  const def = WORKSPACE_CARD_MAP.get(id);
                  if (!def) return null;
                  return (
                    <div
                      key={id}
                      className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
                    >
                      <span className="text-[10px] font-mono tabular-nums text-slate-400 font-bold">
                        {idx + 1}
                      </span>
                      <span className="font-bold text-slate-800 whitespace-nowrap">
                        {def.title}
                      </span>
                      <div className="flex items-center gap-0.5 mr-1 border-r border-slate-200 pr-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveCard(idx, -1)}
                          title="تحريك للأمام"
                          className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draftIds.length - 1}
                          onClick={() => moveCard(idx, 1)}
                          title="تحريك للخلف"
                          className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCard(id)}
                          title="إزالة البطاقة"
                          className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 sm:px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {defaultAllowedIds.length > 0 ? (
            <button
              type="button"
              onClick={handleResetDefault}
              disabled={saving}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              استعادة الافتراضي
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  جاري الحفظ...
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  حفظ ({draftIds.length})
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
