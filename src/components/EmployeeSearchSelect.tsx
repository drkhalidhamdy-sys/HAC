'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, User, X } from 'lucide-react';
import { filterAndRankByName } from '@/lib/name-search';

export interface EmployeeOption {
  id: string;
  fullName: string;
  department?: string | null;
  jobTitle?: string | null;
  phone?: string | null;
  email?: string | null;
  baseSalary?: number;
  currentMonthAdvances?: number;
  remainingSalary?: number;
  isActive?: boolean;
}

interface EmployeeSearchSelectProps {
  employees: EmployeeOption[];
  value: string;
  onChange: (employeeId: string, employee: EmployeeOption | null) => void;
  placeholder?: string;
  emptyText?: string;
  disabled?: boolean;
  showSalaryHint?: boolean;
  size?: 'sm' | 'md';
}

export default function EmployeeSearchSelect({
  employees,
  value,
  onChange,
  placeholder = 'اختر الموظف أو ابحث بالاسم...',
  emptyText = 'لا يوجد موظفون مطابقون للبحث',
  disabled = false,
  showSalaryHint = false,
  size = 'sm',
}: EmployeeSearchSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === value) || null,
    [employees, value]
  );

  const filteredEmployees = useMemo(() => {
    if (!query.trim()) return employees;
    return filterAndRankByName(
      employees,
      query,
      (emp) => [emp.fullName],
      (emp) => [emp.department, emp.jobTitle, emp.phone, emp.email]
    );
  }, [employees, query]);

  useEffect(() => {
    if (!open) return;
    setHighlightedIndex(0);
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const handleSelect = (emp: EmployeeOption) => {
    onChange(emp.id, emp);
    setOpen(false);
    setQuery('');
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('', null);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filteredEmployees.length === 0
          ? 0
          : (prev + 1) % filteredEmployees.length
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filteredEmployees.length === 0
          ? 0
          : (prev - 1 + filteredEmployees.length) % filteredEmployees.length
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredEmployees[highlightedIndex];
      if (target) {
        handleSelect(target);
      }
    }
  };

  const triggerPadding = size === 'md' ? 'px-3.5 py-2.5 text-sm' : 'px-3 py-2 text-xs';

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`w-full flex items-center justify-between gap-2 rounded-xl border bg-white text-right transition outline-none ${triggerPadding} ${
          open
            ? 'border-teal-500 ring-2 ring-teal-500/15'
            : 'border-slate-300 hover:border-slate-400'
        } ${disabled ? 'opacity-60 cursor-not-allowed bg-slate-50' : 'cursor-pointer'}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          {selectedEmployee ? (
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <span className="font-bold text-slate-800 truncate">
                {selectedEmployee.fullName}
              </span>
              {(selectedEmployee.jobTitle || selectedEmployee.department) && (
                <span className="text-[10px] text-slate-400 truncate hidden sm:inline">
                  — {selectedEmployee.jobTitle || selectedEmployee.department}
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-400 font-medium truncate">
              {employees.length === 0 ? 'لا يوجد موظفون مسجلون' : placeholder}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {selectedEmployee && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              onClick={handleClear}
              title="مسح الاختيار"
              className="p-0.5 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-150 ${
              open ? 'rotate-180 text-teal-600' : ''
            }`}
          />
        </div>
      </button>

      {open && (
        <div
          className="absolute z-50 mt-1.5 w-full min-w-[260px] rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden"
          onKeyDown={handleKeyDown}
        >
          <div className="p-2 border-b border-slate-100 bg-slate-50/70">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث بالاسم أو القسم أو الوظيفة أو الهاتف..."
                className="w-full rounded-lg border border-slate-200 bg-white pr-8 pl-7 py-1.5 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-teal-500 outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute left-2 text-slate-400 hover:text-slate-600"
                  aria-label="مسح البحث"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <ul
            role="listbox"
            className="max-h-60 overflow-y-auto divide-y divide-slate-100/80 py-1"
          >
            {filteredEmployees.length === 0 ? (
              <li className="px-3 py-6 text-center text-xs text-slate-400">
                {emptyText}
              </li>
            ) : (
              filteredEmployees.map((emp, index) => {
                const isSelected = emp.id === value;
                const isHighlighted = index === highlightedIndex;
                const subtitle = [emp.jobTitle, emp.department, emp.phone]
                  .filter(Boolean)
                  .join(' • ');

                return (
                  <li key={emp.id} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onMouseEnter={() => setHighlightedIndex(index)}
                      onClick={() => handleSelect(emp)}
                      className={`w-full px-3 py-2 text-right flex items-center justify-between gap-2 transition ${
                        isSelected
                          ? 'bg-teal-50/90 text-teal-900'
                          : isHighlighted
                            ? 'bg-slate-50 text-slate-900'
                            : 'bg-white text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold truncate">
                            {emp.fullName}
                          </span>
                          {emp.isActive === false && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0">
                              غير نشط
                            </span>
                          )}
                        </div>
                        {subtitle && (
                          <div className="text-[10px] text-slate-500 truncate mt-0.5">
                            {subtitle}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {showSalaryHint && typeof emp.baseSalary === 'number' && emp.baseSalary > 0 && (
                          <div className="text-left" dir="ltr">
                            <div className="text-[10px] font-bold text-slate-600 font-mono">
                              {emp.baseSalary.toLocaleString('en-US')} ج.م
                            </div>
                            {typeof emp.currentMonthAdvances === 'number' &&
                              emp.currentMonthAdvances > 0 && (
                                <div className="text-[9px] font-semibold text-amber-600 font-mono">
                                  سلف: {emp.currentMonthAdvances.toLocaleString('en-US')}
                                </div>
                              )}
                          </div>
                        )}
                        {isSelected && (
                          <Check className="w-4 h-4 text-teal-600 shrink-0" />
                        )}
                      </div>
                    </button>
                  </li>
                );
              })
            )}
          </ul>

          <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400">
            <span>
              {filteredEmployees.length} من {employees.length} موظف
            </span>
            <span>استخدم ↑↓ و Enter للاختيار</span>
          </div>
        </div>
      )}
    </div>
  );
}
