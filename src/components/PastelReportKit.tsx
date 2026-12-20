'use client';

import React, { useEffect, useState } from 'react';
import {
  readLocalAppearance,
  type AppearancePreferences,
  type ReportCardsStyleId,
} from '@/lib/appearance';

export type PastelTone = 'mint' | 'rose' | 'sky' | 'amber' | 'slate';

export function useReportCardsStyle(): ReportCardsStyleId {
  const [style, setStyle] = useState<ReportCardsStyleId>('pastel');

  useEffect(() => {
    const sync = (detail?: AppearancePreferences) => {
      if (detail?.reportCardsStyle) {
        setStyle(detail.reportCardsStyle);
        return;
      }
      const ds = document.documentElement.dataset.reportCardsStyle;
      if (ds === 'classic' || ds === 'pastel') {
        setStyle(ds);
        return;
      }
      const local = readLocalAppearance();
      if (local?.reportCardsStyle) {
        setStyle(local.reportCardsStyle);
      }
    };

    sync();

    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<AppearancePreferences>).detail;
      sync(detail);
    };
    window.addEventListener('appearance-change', onChange);
    return () => window.removeEventListener('appearance-change', onChange);
  }, []);

  return style;
}

const CLASSIC_TONE_TOKENS: Record<
  PastelTone,
  {
    value: string;
    iconBg: string;
    iconText: string;
  }
> = {
  mint: {
    value: 'text-emerald-700',
    iconBg: 'bg-emerald-50',
    iconText: 'text-emerald-600',
  },
  rose: {
    value: 'text-rose-700',
    iconBg: 'bg-rose-50',
    iconText: 'text-rose-600',
  },
  sky: {
    value: 'text-[#0284c7]',
    iconBg: 'bg-sky-50',
    iconText: 'text-[#0284c7]',
  },
  amber: {
    value: 'text-amber-700',
    iconBg: 'bg-amber-50',
    iconText: 'text-amber-600',
  },
  slate: {
    value: 'text-slate-900',
    iconBg: 'bg-slate-100',
    iconText: 'text-slate-600',
  },
};

export const PASTEL_TONE_TOKENS: Record<
  PastelTone,
  {
    bg: string;
    label: string;
    value: string;
    sub: string;
    iconBg: string;
    iconText: string;
    border: string;
  }
> = {
  mint: {
    bg: 'bg-[#E6F4EA]',
    label: 'text-[#1B7039]',
    value: 'text-[#176432]',
    sub: 'text-[#52725D]',
    iconBg: 'bg-white/75',
    iconText: 'text-[#1B7039]',
    border: 'border-[#D5EBD9]',
  },
  rose: {
    bg: 'bg-[#FBE9EA]',
    label: 'text-[#A8242C]',
    value: 'text-[#9F1E26]',
    sub: 'text-[#7D5B5E]',
    iconBg: 'bg-white/75',
    iconText: 'text-[#A8242C]',
    border: 'border-[#F5D6D8]',
  },
  sky: {
    bg: 'bg-[#E8F2F8]',
    label: 'text-[#0A6A8C]',
    value: 'text-[#085E7D]',
    sub: 'text-[#537282]',
    iconBg: 'bg-white/75',
    iconText: 'text-[#0A6A8C]',
    border: 'border-[#D5E7F2]',
  },
  amber: {
    bg: 'bg-[#FDF3E3]',
    label: 'text-[#9A5508]',
    value: 'text-[#8C4B05]',
    sub: 'text-[#7F6344]',
    iconBg: 'bg-white/75',
    iconText: 'text-[#9A5508]',
    border: 'border-[#F7E4C4]',
  },
  slate: {
    bg: 'bg-[#EDF1F7]',
    label: 'text-[#354E76]',
    value: 'text-[#2B4266]',
    sub: 'text-[#5D6E8A]',
    iconBg: 'bg-white/75',
    iconText: 'text-[#354E76]',
    border: 'border-[#DCE4F0]',
  },
};

// Curated 12-color report donut palette matching the reference report chart
export const REPORT_DONUT_PALETTE: string[] = [
  '#C6F1F1', // Soft Aqua
  '#EFC40F', // Warm Gold
  '#72B088', // Sage Green
  '#AD6839', // Warm Terracotta
  '#83A8B5', // Steel Slate
  '#44608B', // Deep Navy
  '#FA9B16', // Warm Tangerine
  '#D64E8A', // Berry Rose
  '#41BDD1', // Clear Cyan
  '#D7C1AE', // Warm Sand
  '#B07B82', // Dusty Mauve
  '#6E9C33', // Olive Leaf
];

export interface PastelKpiCardProps {
  label: string;
  value: React.ReactNode;
  tone: PastelTone;
  subtitle?: React.ReactNode;
  meta?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  dir?: 'ltr' | 'rtl';
  compact?: boolean;
  className?: string;
}

export function PastelKpiCard({
  label,
  value,
  tone,
  subtitle,
  meta,
  icon: Icon,
  dir = 'ltr',
  compact = false,
  className = '',
}: PastelKpiCardProps) {
  const cardStyle = useReportCardsStyle();
  const isClassic = cardStyle === 'classic';
  const t = PASTEL_TONE_TOKENS[tone];
  const c = CLASSIC_TONE_TOKENS[tone];

  return (
    <div
      className={`${isClassic ? 'bg-white border-slate-200/80 shadow-xs' : `pastel-kpi-card ${t.bg} ${t.border}`} rounded-2xl border ${
        compact ? 'px-4 py-3.5' : 'px-5 py-4.5'
      } transition-colors duration-150 ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 text-right">
          <div
            className={`text-xs font-bold leading-snug ${
              isClassic ? 'text-slate-500' : t.label
            }`}
          >
            {label}
          </div>
          <div
            dir={dir}
            className={`${
              compact ? 'text-lg sm:text-xl mt-1.5' : 'text-xl sm:text-2xl mt-2'
            } font-black font-mono tabular-nums tracking-tight text-right ${
              isClassic ? c.value : t.value
            }`}
          >
            {value}
          </div>
          {meta && (
            <div
              className={`text-[11px] font-bold font-mono tabular-nums mt-0.5 ${
                isClassic ? 'text-slate-500' : `${t.label} opacity-85`
              }`}
            >
              {meta}
            </div>
          )}
          {subtitle && (
            <div
              className={`text-[11px] font-medium mt-1.5 leading-snug ${
                isClassic ? 'text-slate-500' : t.sub
              }`}
            >
              {subtitle}
            </div>
          )}
        </div>

        {Icon && (
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              isClassic ? `${c.iconBg} ${c.iconText}` : `${t.iconBg} ${t.iconText}`
            }`}
          >
            <Icon className="w-4 h-4" />
          </div>
        )}
      </div>
    </div>
  );
}

export interface DonutSliceItem {
  name: string;
  value: number;
  count?: number;
}

export function PastelDonutChart({
  title,
  items,
  totalLabel,
  totalTone = 'rose',
  formatValue,
  emptyText = 'لا توجد بيانات كافية لعرض الرسم البياني',
}: {
  title: string;
  items: DonutSliceItem[];
  totalLabel?: string;
  totalTone?: 'rose' | 'mint' | 'sky';
  formatValue: (v: number) => string;
  emptyText?: string;
}) {
  const cardStyle = useReportCardsStyle();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (cardStyle === 'classic') return null;

  const positiveItems = items
    .filter((i) => Number(i.value) > 0)
    .sort((a, b) => b.value - a.value);

  const total = positiveItems.reduce((sum, i) => sum + i.value, 0);

  const centerColorClass =
    totalTone === 'mint'
      ? 'text-[#1B7039]'
      : totalTone === 'sky'
        ? 'text-[#0A6A8C]'
        : 'text-[#C81E2B]';

  if (positiveItems.length === 0 || total <= 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
        <h3 className="text-sm font-extrabold text-slate-900 mb-3">{title}</h3>
        <div className="py-8 text-center text-xs text-slate-400">
          {emptyText}
        </div>
      </div>
    );
  }

  // Group into top 11 slices + "أخرى" if more than 12
  const slices =
    positiveItems.length <= 12
      ? positiveItems
      : [
          ...positiveItems.slice(0, 11),
          {
            name: 'أخرى',
            value: positiveItems
              .slice(11)
              .reduce((sum, item) => sum + item.value, 0),
          },
        ];

  const size = 220;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 84;
  const strokeWidth = 28;
  const circumference = 2 * Math.PI * radius;

  let cumulativePct = 0;
  const segments = slices.map((slice, idx) => {
    const pct = slice.value / total;
    const dashLen = Math.max(0, pct * circumference - (slices.length > 1 ? 1.8 : 0));
    const dashOffset = -cumulativePct * circumference;
    cumulativePct += pct;
    return {
      ...slice,
      pct: Math.round(pct * 1000) / 10,
      color: REPORT_DONUT_PALETTE[idx % REPORT_DONUT_PALETTE.length],
      dashLen,
      dashOffset,
    };
  });

  const activeSegment = hoveredIdx !== null ? segments[hoveredIdx] : null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <h3 className="text-sm font-extrabold text-slate-900">{title}</h3>
        <span className="text-xs font-medium text-slate-500 tabular-nums">
          {slices.length} تصنيف
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        {/* Donut Visual */}
        <div className="md:col-span-5 flex flex-col items-center justify-center">
          <div className="relative w-[220px] h-[220px]">
            <svg
              viewBox={`0 0 ${size} ${size}`}
              className="w-full h-full -rotate-90"
              role="img"
              aria-label={title}
            >
              <circle
                cx={cx}
                cy={cy}
                r={radius}
                fill="none"
                stroke="#f1f5f9"
                strokeWidth={strokeWidth}
              />
              {segments.map((seg, idx) => {
                const isHovered = hoveredIdx === idx;
                return (
                  <circle
                    key={`${seg.name}-${idx}`}
                    cx={cx}
                    cy={cy}
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isHovered ? strokeWidth + 5 : strokeWidth}
                    strokeDasharray={`${seg.dashLen} ${circumference}`}
                    strokeDashoffset={seg.dashOffset}
                    className="transition-all duration-150 cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  />
                );
              })}
            </svg>

            {/* Center Total Readout */}
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 pointer-events-none">
              <div
                dir="ltr"
                className={`text-lg font-black font-mono tabular-nums leading-tight ${centerColorClass}`}
              >
                {formatValue(activeSegment ? activeSegment.value : total)}
              </div>
              <div className="text-[11px] font-bold text-slate-600 mt-1 truncate max-w-[130px]">
                {activeSegment
                  ? `${activeSegment.name} (${activeSegment.pct}%)`
                  : totalLabel || 'الإجمالي'}
              </div>
            </div>
          </div>
        </div>

        {/* Clean Typographic Legend with Soft Progress Track */}
        <div className="md:col-span-7 space-y-2 max-h-[260px] overflow-y-auto pl-1">
          {segments.map((seg, idx) => {
            const isHovered = hoveredIdx === idx;
            return (
              <div
                key={`${seg.name}-legend-${idx}`}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className={`flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-xl transition-colors cursor-default ${
                  isHovered ? 'bg-slate-50' : ''
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-3 h-3 rounded-sm shrink-0"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="text-xs font-bold text-slate-800 truncate">
                    {seg.name}
                  </span>
                </div>

                <div className="flex items-center gap-2.5 shrink-0 text-xs font-mono tabular-nums">
                  <span className="text-slate-500 font-semibold">
                    {seg.pct}%
                  </span>
                  <span className="font-bold text-slate-900" dir="ltr">
                    {formatValue(seg.value)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
