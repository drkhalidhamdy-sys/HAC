'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Banknote,
  BarChart3,
  Bot,
  Building2,
  CalendarCheck,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Cpu,
  CreditCard,
  Crown,
  DoorOpen,
  FileText,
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
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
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
  WORKSPACE_PRESET_BUNDLES,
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
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeSection, setActiveSection] = useState<string>('ALL');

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

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return availableSections
      .filter((sec) => {
        if (activeSection === 'ALL' || activeSection === 'SELECTED') return true;
        return sec.id === activeSection;
      })
      .map((sec) => {
        const cards = availableCatalog.filter((card) => {
          if (card.sectionId !== sec.id) return false;
          if (activeSection === 'SELECTED' && !draftSet.has(card.id)) return false;
          if (!q) return true;
          return (
            card.title.toLowerCase().includes(q) ||
            card.description.toLowerCase().includes(q) ||
            card.sectionLabel.toLowerCase().includes(q)
          );
        });
        return { section: sec, cards };
      })
      .filter((group) => group.cards.length > 0);
  }, [availableCatalog, availableSections, activeSection, searchQuery, draftSet]);

  if (!open) return null;

  const toggleCard = (id: string) => {
    setDraftIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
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

  const applyPreset = (presetCardIds: string[]) => {
    const filtered = presetCardIds.filter((id) => allowedSet.has(id));
    setDraftIds(filtered);
  };

  const handleResetDefault = () => {
    setDraftIds(
      DEFAULT_WORKSPACE_CARD_IDS.filter((id) => allowedSet.has(id))
    );
  };

  const handleSubmit = async () => {
    await onSave(draftIds);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
      dir="rtl"
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-50 text-[#0284c7] flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-slate-900 truncate">
                تخصيص بطاقات مساحتي
              </h2>
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 mt-0.5 tabular-nums">
                <span>المفعّلة حالياً: {draftIds.length} بطاقة</span>
                <span aria-hidden="true">·</span>
                <span>
                  متاح {availableCatalog.length} بطاقة من {availableSections.length} قسماً بالنظام
                </span>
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
          {/* Quick Suggested Bundles */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-slate-800">
                اقتراحات مبدئية سريعة للبطاقات
              </div>
              <span className="text-[11px] text-slate-500">
                اختر باقة جاهزة أو أضف وأزل البطاقات يدوياً بالأسفل
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {WORKSPACE_PRESET_BUNDLES.map((preset) => {
                const validIds = preset.cardIds.filter((id) => allowedSet.has(id));
                const isExactMatch =
                  validIds.length === draftIds.length &&
                  validIds.every((id) => draftSet.has(id));

                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.cardIds)}
                    className={`text-right p-3.5 rounded-xl border transition cursor-pointer ${
                      isExactMatch
                        ? 'bg-sky-50/70 border-[#0284c7] ring-1 ring-[#0284c7]/20'
                        : 'bg-slate-50/70 border-slate-200 hover:border-slate-300 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-slate-900">
                        {preset.label}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums font-bold text-[#0284c7] shrink-0">
                        {validIds.length}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Order Strip */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-slate-800">
                ترتيب البطاقات الظاهرة في مساحتي ({draftIds.length})
              </div>
              {draftIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraftIds([])}
                  className="text-[11px] font-bold text-rose-600 hover:text-rose-700 hover:underline cursor-pointer whitespace-nowrap"
                >
                  إخفاء جميع البطاقات
                </button>
              )}
            </div>

            {draftIds.length === 0 ? (
              <p className="text-xs text-slate-500 py-1">
                لم يتم اختيار أي بطاقة حالياً. يمكنك إضافة بطاقات من الأقسام بالأسفل أو اختيار إحدى الباقات المقترحة.
              </p>
            ) : (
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
            )}
          </div>

          {/* Search & 16-Section Filter Bar */}
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث باسم البطاقة أو القسم (مثال: المرتب، السلف، مواعيد، المخزن، الإيرادات)..."
                className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-[#0284c7]"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setActiveSection('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  activeSection === 'ALL'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                }`}
              >
                جميع الأقسام ({availableSections.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('SELECTED')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  activeSection === 'SELECTED'
                    ? 'bg-[#0284c7] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                }`}
              >
                المفعّلة فقط ({draftIds.length})
              </button>

              {availableSections.map((sec) => {
                const selectedInSection = availableCatalog.filter(
                  (c) => c.sectionId === sec.id && draftSet.has(c.id)
                ).length;

                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setActiveSection(sec.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                      activeSection === sec.id
                        ? 'bg-[#0284c7] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                    }`}
                  >
                    {sec.number}. {sec.label}
                    {selectedInSection > 0 ? ` (${selectedInSection})` : ''}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Grouped Catalog by 16 Sections */}
          {filteredSections.length === 0 ? (
            <div className="py-10 text-center text-xs font-bold text-slate-400">
              لا توجد بطاقات مطابقة لنتيجة البحث الحالية
            </div>
          ) : (
            <div className="space-y-5">
              {filteredSections.map(({ section, cards }) => (
                <div key={section.id} className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                    <h3 className="text-xs font-black text-slate-900">
                      {String(section.number).padStart(2, '0')}. {section.label}
                    </h3>
                    <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                      {cards.filter((c) => draftSet.has(c.id)).length} / {cards.length} مفعّلة
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {cards.map((card: WorkspaceCardDefinition) => {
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
                              ? 'bg-sky-50/45 border-[#0284c7]'
                              : 'bg-white border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? 'bg-[#0284c7] text-white'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-black text-slate-900">
                                  {card.title}
                                </span>
                                {card.isDefault ? (
                                  <span className="text-[10px] font-bold text-emerald-700">
                                    · أساسي
                                  </span>
                                ) : card.isSuggested ? (
                                  <span className="text-[10px] font-bold text-[#0284c7]">
                                    · مقترح
                                  </span>
                                ) : null}
                              </div>

                              {live && (
                                <div
                                  dir={live.dir || 'rtl'}
                                  className="text-xs font-mono tabular-nums font-bold text-slate-600 mt-0.5 text-right"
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
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {isSelected ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                مفعّلة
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
              ))}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 sm:px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={handleResetDefault}
            disabled={saving}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            استعادة الافتراضي (5 بطاقات)
          </button>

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
                  حفظ التخصيص ({draftIds.length})
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
