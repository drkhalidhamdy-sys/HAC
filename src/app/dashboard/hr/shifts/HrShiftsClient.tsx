'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { filterAndRankByName } from '@/lib/name-search';
import {
  AlertCircle,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Moon,
  Plus,
  Printer,
  Search,
  Stethoscope,
  Sun,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  DepartmentShiftEntry,
  formatStaffRoleLabel,
  getTodayWeekKey,
  isReceptionDepartmentName,
  ScheduleDepartmentItem,
  ScheduleStaffMember,
  SHIFT_PRESETS,
  ShiftTypeKey,
  WEEK_DAYS,
  WeekDayKey,
} from '@/lib/hr-schedules';
import ScheduleClient, {
  DoctorScheduleItem,
  RoomOption,
} from '@/app/dashboard/doctors/schedule/ScheduleClient';

const RECEPTION_DESK_SUGGESTIONS = [
  'الاستقبال الرئيسي',
  'استقبال العيادات',
  'الكول سنتر والحجوزات',
  'الخزينة والتحصيل',
  'استقبال الأسنان',
];

function departmentMatchesStaff(
  staffMember: ScheduleStaffMember,
  dept: ScheduleDepartmentItem
): boolean {
  const staffDept = (staffMember.department || '').trim().toLowerCase();
  const deptName = dept.name.trim().toLowerCase();
  if (staffDept && (staffDept === deptName || staffDept.includes(deptName) || deptName.includes(staffDept))) {
    return true;
  }
  const roleUpper = (staffMember.role || '').toUpperCase();
  const job = (staffMember.jobTitle || '').trim().toLowerCase();
  if (isReceptionDepartmentName(dept.name)) {
    return roleUpper === 'RECEPTIONIST' || job.includes('استقبال');
  }
  if (deptName.includes('تسويق') || deptName.includes('مبيعات')) {
    return job.includes('تسويق') || job.includes('مبيعات') || job.includes('سوشيال');
  }
  if (deptName.includes('حسابات') || deptName.includes('خزينة') || deptName.includes('مالية')) {
    return roleUpper === 'ACCOUNTANT' || job.includes('محاسب') || job.includes('خزينة');
  }
  if (deptName.includes('تمريض') || deptName.includes('عيادات')) {
    return roleUpper === 'NURSE' || job.includes('تمريض') || job.includes('ممرض');
  }
  if (deptName.includes('مخزن') || deptName.includes('مخازن') || deptName.includes('صيدلية')) {
    return roleUpper === 'STOREKEEPER' || job.includes('مخزن') || job.includes('صيدل');
  }
  if (deptName.includes('إدارة') || deptName.includes('موارد')) {
    return (
      roleUpper === 'MANAGER' ||
      roleUpper === 'SUPER_ADMIN' ||
      roleUpper === 'HR_OFFICER' ||
      job.includes('موارد') ||
      job.includes('مدير')
    );
  }
  return false;
}

export default function HrShiftsClient({
  initialDepartments = [],
  initialStaff = [],
  initialShifts = [],
  initialDoctors = [],
  initialRooms = [],
  initialTab,
  initialDeptId,
}: {
  initialDepartments: ScheduleDepartmentItem[];
  initialStaff: ScheduleStaffMember[];
  initialShifts: DepartmentShiftEntry[];
  initialDoctors: DoctorScheduleItem[];
  initialRooms: RoomOption[];
  initialTab?: 'doctors';
  initialDeptId?: string;
}) {
  const [departmentsList, setDepartmentsList] =
    useState<ScheduleDepartmentItem[]>(initialDepartments);
  const [staff, setStaff] = useState<ScheduleStaffMember[]>(initialStaff);
  const [shifts, setShifts] = useState<DepartmentShiftEntry[]>(initialShifts);

  const defaultSelectedTab = useMemo(() => {
    if (initialTab === 'doctors') return 'DOCTORS';
    if (initialDeptId && initialDepartments.some((d) => d.id === initialDeptId)) {
      return initialDeptId;
    }
    return initialDepartments[0]?.id || 'DOCTORS';
  }, [initialTab, initialDeptId, initialDepartments]);

  const [activeTab, setActiveTab] = useState<string>(defaultSelectedTab);
  const [search, setSearch] = useState('');
  const [staffScope, setStaffScope] = useState<'dept' | 'all'>('dept');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Shift Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [formStaffId, setFormStaffId] = useState('');
  const [formDay, setFormDay] = useState<WeekDayKey>('sat');
  const [formShiftType, setFormShiftType] = useState<ShiftTypeKey>('morning');
  const [formStartTime, setFormStartTime] = useState('09:00');
  const [formEndTime, setFormEndTime] = useState('16:00');
  const [formLocation, setFormLocation] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [applyWorkWeek, setApplyWorkWeek] = useState(false);

  const todayKey = useMemo(() => getTodayWeekKey(), []);
  const todayLabel =
    WEEK_DAYS.find((d) => d.key === todayKey)?.label || 'اليوم';

  const activeDepartment = useMemo(
    () =>
      activeTab === 'DOCTORS'
        ? null
        : departmentsList.find((d) => d.id === activeTab) ||
          departmentsList[0] ||
          null,
    [activeTab, departmentsList]
  );

  // Shifts for the currently active department
  const departmentShifts = useMemo(() => {
    if (!activeDepartment) return [];
    return shifts.filter(
      (s) =>
        (s.departmentId && s.departmentId === activeDepartment.id) ||
        s.departmentName.trim() === activeDepartment.name.trim()
    );
  }, [shifts, activeDepartment]);

  const departmentShiftMap = useMemo(() => {
    const map = new Map<string, DepartmentShiftEntry>();
    for (const entry of departmentShifts) {
      map.set(`${entry.staffId}__${entry.day}`, entry);
    }
    return map;
  }, [departmentShifts]);

  const scheduledStaffIdsInDept = useMemo(
    () => new Set(departmentShifts.map((s) => s.staffId)),
    [departmentShifts]
  );

  const departmentStaffCandidates = useMemo(() => {
    if (!activeDepartment) return [];
    return staff.filter(
      (m) =>
        departmentMatchesStaff(m, activeDepartment) ||
        scheduledStaffIdsInDept.has(m.id)
    );
  }, [staff, activeDepartment, scheduledStaffIdsInDept]);

  const visibleStaff = useMemo(() => {
    const base =
      staffScope === 'dept' && departmentStaffCandidates.length > 0
        ? departmentStaffCandidates
        : staff;
    return filterAndRankByName(
      base,
      search,
      (m) => [m.fullName],
      (m) => [m.phone, m.jobTitle, m.department]
    );
  }, [staffScope, departmentStaffCandidates, staff, search]);

  const todayStats = useMemo(() => {
    const todayEntries = departmentShifts.filter((s) => s.day === todayKey);
    const onDuty = todayEntries.filter((s) => s.shiftType !== 'off');
    const morningCount = onDuty.filter((s) => s.shiftType === 'morning').length;
    const eveningOrFullCount = onDuty.filter(
      (s) =>
        s.shiftType === 'evening' ||
        s.shiftType === 'full' ||
        s.shiftType === 'night'
    ).length;
    return {
      totalStaff: visibleStaff.length,
      onDutyCount: onDuty.length,
      morningCount,
      eveningOrFullCount,
    };
  }, [departmentShifts, todayKey, visibleStaff.length]);

  const deptShiftCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const dept of departmentsList) {
      const uniqueStaff = new Set(
        shifts
          .filter(
            (s) =>
              (s.departmentId && s.departmentId === dept.id) ||
              s.departmentName.trim() === dept.name.trim()
          )
          .map((s) => s.staffId)
      );
      counts.set(dept.id, uniqueStaff.size);
    }
    return counts;
  }, [departmentsList, shifts]);

  const doctorsScheduledCount = useMemo(
    () => initialDoctors.filter((d) => d.slots.length > 0).length,
    [initialDoctors]
  );

  const openShiftModal = (staffMember?: ScheduleStaffMember, day?: WeekDayKey) => {
    if (!activeDepartment) return;
    const targetStaff = staffMember || visibleStaff[0] || staff[0];
    const targetDay = day || todayKey;
    const existing = targetStaff
      ? departmentShiftMap.get(`${targetStaff.id}__${targetDay}`)
      : undefined;

    setFormStaffId(targetStaff?.id || '');
    setFormDay(targetDay);
    if (existing) {
      setFormShiftType(existing.shiftType);
      setFormStartTime(existing.startTime || SHIFT_PRESETS[existing.shiftType].defaultStart);
      setFormEndTime(existing.endTime || SHIFT_PRESETS[existing.shiftType].defaultEnd);
      setFormLocation(existing.location || '');
      setFormNotes(existing.notes || '');
    } else {
      setFormShiftType('morning');
      setFormStartTime('09:00');
      setFormEndTime('16:00');
      setFormLocation(
        isReceptionDepartmentName(activeDepartment.name)
          ? 'الاستقبال الرئيسي'
          : activeDepartment.name
      );
      setFormNotes('');
    }
    setApplyWorkWeek(false);
    setModalOpen(true);
  };

  const handleShiftTypeChange = (nextType: ShiftTypeKey) => {
    setFormShiftType(nextType);
    const preset = SHIFT_PRESETS[nextType];
    setFormStartTime(preset.defaultStart);
    setFormEndTime(preset.defaultEnd);
  };

  const handleSaveShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDepartment || !formStaffId) {
      setFeedback({ type: 'error', text: 'يرجى اختيار الموظف والقسم' });
      return;
    }

    const daysToSave: WeekDayKey[] = applyWorkWeek
      ? ['sat', 'sun', 'mon', 'tue', 'wed', 'thu']
      : [formDay];

    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/shifts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          departmentId: activeDepartment.id,
          departmentName: activeDepartment.name,
          staffId: formStaffId,
          days: daysToSave,
          shiftType: formShiftType,
          startTime: formShiftType === 'off' ? '' : formStartTime,
          endTime: formShiftType === 'off' ? '' : formEndTime,
          location: formLocation.trim() || activeDepartment.name,
          notes: formNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر حفظ الوردية',
        });
        return;
      }
      if (Array.isArray(data?.shifts)) setShifts(data.shifts);
      if (Array.isArray(data?.departments)) setDepartmentsList(data.departments);
      if (Array.isArray(data?.staff)) setStaff(data.staff);
      setModalOpen(false);
      setFeedback({
        type: 'success',
        text: applyWorkWeek
          ? `تم تحديث ورديات الأسبوع في جدول «${activeDepartment.name}» بنجاح`
          : `تم حفظ الوردية في جدول «${activeDepartment.name}» بنجاح`,
      });
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء حفظ الوردية' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteShift = async () => {
    if (!activeDepartment || !formStaffId) return;
    const existing = departmentShiftMap.get(`${formStaffId}__${formDay}`);
    if (!existing) return;

    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const params = new URLSearchParams({
        id: existing.id,
        staffId: formStaffId,
        day: formDay,
        departmentName: activeDepartment.name,
      });
      const res = await fetch(`/api/hr/shifts?${params.toString()}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر حذف الوردية',
        });
        return;
      }
      if (Array.isArray(data?.shifts)) setShifts(data.shifts);
      setModalOpen(false);
      setFeedback({ type: 'success', text: 'تمت إزالة الوردية من الجدول' });
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء حذف الوردية' });
    } finally {
      setSaving(false);
    }
  };

  const editingExisting = Boolean(
    formStaffId && departmentShiftMap.get(`${formStaffId}__${formDay}`)
  );

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Master Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-2">
            <span>الموارد البشرية</span>
            <span aria-hidden="true">/</span>
            <span>جداول العمل المركزية</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <CalendarClock className="w-6 h-6 text-[#0284c7]" />
            <span>إدارة جداول العمل والورديات لجميع الأقسام</span>
          </h1>
          <p className="text-sm text-slate-500">
            المركز الموحد لإعداد وتعديل جداول جميع الأقسام المسجلة وجدول الأطباء — وتظهر في بقية الأقسام للعرض فقط
          </p>
        </div>

        <Link
          href="/dashboard/hr/departments"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold transition whitespace-nowrap"
        >
          <Building2 className="w-4 h-4 text-[#0284c7]" />
          <span>إدارة الأقسام</span>
        </Link>
      </div>

      {/* Department + Doctors Selector Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3 shadow-xs print:hidden">
        <div className="text-[11px] font-bold text-slate-500 px-1 mb-2.5">
          اختر جدول القسم المطلوب إدارته:
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {departmentsList.map((dept) => {
            const isActive = activeTab === dept.id;
            const count = deptShiftCounts.get(dept.id) || 0;
            return (
              <button
                key={dept.id}
                type="button"
                onClick={() => {
                  setActiveTab(dept.id);
                  setSearch('');
                  setStaffScope('dept');
                  setFeedback(null);
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                  isActive
                    ? 'bg-[#0284c7] text-white border-[#0284c7] shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-sky-50 hover:border-sky-200 hover:text-sky-800'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span>جدول {dept.name}</span>
                {count > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-white text-slate-600 border border-slate-200'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setActiveTab('DOCTORS');
              setFeedback(null);
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
              activeTab === 'DOCTORS'
                ? 'bg-[#0284c7] text-white border-[#0284c7] shadow-xs'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-sky-50 hover:border-sky-200 hover:text-sky-800'
            }`}
          >
            <Stethoscope className="w-3.5 h-3.5 shrink-0" />
            <span>جدول الأطباء</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                activeTab === 'DOCTORS'
                  ? 'bg-white/20 text-white'
                  : 'bg-white text-slate-600 border border-slate-200'
              }`}
            >
              {doctorsScheduledCount}
            </span>
          </button>
        </div>
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-bold print:hidden ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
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
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Active Tab Content */}
      {activeTab === 'DOCTORS' ? (
        <div className="space-y-4">
          <div className="bg-sky-50/80 border border-sky-200/80 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="text-xs font-bold text-sky-900">
              أي تعديل يتم هنا على جدول الأطباء ينعكس فوراً في شاشة «جدول الأطباء» (للعرض فقط) وشاشة حجز المواعيد.
            </div>
            <Link
              href="/dashboard/doctors/schedule"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-sky-200 text-sky-800 text-xs font-bold hover:bg-sky-100/50 transition"
            >
              <span>معاينة شاشة جدول الأطباء</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>
          <ScheduleClient
            initialDoctors={initialDoctors}
            roomsList={initialRooms}
            readOnly={false}
            embedded
          />
        </div>
      ) : activeDepartment ? (
        <div className="space-y-6">
          {/* Department Banner & Actions */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-wrap items-center justify-between gap-4 print:hidden">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-black text-slate-900">
                  جدول {activeDepartment.name}
                </h2>
                {isReceptionDepartmentName(activeDepartment.name) && (
                  <Link
                    href="/dashboard/appointments/schedule"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 text-[11px] font-bold hover:bg-sky-100/70 transition"
                  >
                    <span>مرتبط بشاشة جدول الاستقبال (للعرض فقط)</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {activeDepartment.managerName
                  ? `المشرف: ${activeDepartment.managerName}`
                  : ''}
                {activeDepartment.managerName && activeDepartment.description
                  ? ' • '
                  : ''}
                {activeDepartment.description ||
                  'تنظيم ورديات وأيام عمل موظفي هذا القسم على مدار الأسبوع'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => window.print()}
                className="bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                طباعة الجدول
              </button>

              <button
                type="button"
                onClick={() => openShiftModal()}
                disabled={staff.length === 0}
                className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition shadow-xs disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                تعيين وردية
              </button>
            </div>
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-slate-500">
                  موظفو الجدول المعروضون
                </div>
                <div className="text-2xl font-black text-slate-900 mt-1 font-mono tabular-nums">
                  {todayStats.totalStaff}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-slate-500">
                  مناوبون اليوم ({todayLabel})
                </div>
                <div className="text-2xl font-black text-emerald-700 mt-1 font-mono tabular-nums">
                  {todayStats.onDutyCount}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-slate-500">
                  الوردية الصباحية اليوم
                </div>
                <div className="text-2xl font-black text-sky-700 mt-1 font-mono tabular-nums">
                  {todayStats.morningCount}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                <Sun className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-slate-500">
                  المسائية / الكاملة اليوم
                </div>
                <div className="text-2xl font-black text-indigo-700 mt-1 font-mono tabular-nums">
                  {todayStats.eveningOrFullCount}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <Moon className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Search & Scope Filter */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 print:hidden">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث باسم الموظف أو المسمى الوظيفي..."
                className="w-full pr-10 pl-4 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-semibold text-slate-800"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setStaffScope('dept')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                  staffScope === 'dept'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                موظفو القسم ({departmentStaffCandidates.length})
              </button>
              <button
                type="button"
                onClick={() => setStaffScope('all')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                  staffScope === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                جميع موظفي المركز ({staff.length})
              </button>
            </div>
          </div>

          {/* Weekly Roster Table */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  توزيع الورديات الأسبوعي — {activeDepartment.name} ({visibleStaff.length} موظف)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 print:hidden">
                  اضغط على أي خانة في الجدول لتعيين أو تعديل وردية الموظف في ذلك اليوم
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-500" /> صباحي
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> مسائي
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> دوام كامل
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> إجازة
                </span>
              </div>
            </div>

            {visibleStaff.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <Users className="w-10 h-10 text-slate-300 mx-auto" />
                <div className="text-sm font-bold text-slate-700">
                  لا يوجد موظفون مسجلون في هذا القسم حالياً
                </div>
                <p className="text-xs text-slate-500">
                  يمكنك التبديل إلى «جميع موظفي المركز» لإسناد ورديات لهذا القسم أو إضافة موظفين للقسم من شاشة الموظفين
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse min-w-[980px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-black text-slate-700">
                      <th className="py-3.5 px-4 w-56">الموظف / الوظيفة</th>
                      {WEEK_DAYS.map((day) => {
                        const isToday = day.key === todayKey;
                        return (
                          <th
                            key={day.key}
                            className={`py-3.5 px-3 text-center ${
                              isToday ? 'bg-[#dff0fc] text-[#0369a1]' : ''
                            }`}
                          >
                            <div>{day.label}</div>
                            {isToday && (
                              <div className="text-[10px] font-bold mt-0.5">
                                اليوم
                              </div>
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleStaff.map((member) => (
                      <tr
                        key={member.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-3.5 px-4 align-top">
                          <div className="font-black text-xs text-slate-900">
                            {member.fullName}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {formatStaffRoleLabel(member.role, member.jobTitle)}
                          </div>
                          {member.department && (
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {member.department}
                            </div>
                          )}
                        </td>

                        {WEEK_DAYS.map((day) => {
                          const entry = departmentShiftMap.get(
                            `${member.id}__${day.key}`
                          );
                          const isToday = day.key === todayKey;
                          const preset = entry
                            ? SHIFT_PRESETS[entry.shiftType]
                            : null;

                          return (
                            <td
                              key={day.key}
                              className={`p-2 align-top ${
                                isToday ? 'bg-[#dff0fc]/25' : ''
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => openShiftModal(member, day.key)}
                                className={`w-full min-h-[72px] p-2.5 rounded-xl border text-right transition flex flex-col justify-between gap-1 cursor-pointer ${
                                  entry && preset
                                    ? `${preset.bgClass} ${preset.borderClass} ${preset.textClass} hover:opacity-90`
                                    : 'border-dashed border-slate-200 bg-slate-50/50 text-slate-400 hover:border-[#0284c7] hover:text-[#0284c7] hover:bg-white'
                                }`}
                              >
                                {entry && preset ? (
                                  <>
                                    <div className="text-[11px] font-black leading-tight">
                                      {preset.label}
                                    </div>
                                    {entry.shiftType !== 'off' && (
                                      <div
                                        dir="ltr"
                                        className="text-[11px] font-bold font-mono tabular-nums text-right"
                                      >
                                        {entry.startTime} - {entry.endTime}
                                      </div>
                                    )}
                                    {entry.location && (
                                      <div className="text-[10px] opacity-80 truncate flex items-center gap-1">
                                        <MapPin className="w-2.5 h-2.5 shrink-0" />
                                        <span className="truncate">
                                          {entry.location}
                                        </span>
                                      </div>
                                    )}
                                  </>
                                ) : (
                                  <div className="m-auto text-[11px] font-bold print:hidden">
                                    + تعيين
                                  </div>
                                )}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* Shift Add / Edit Modal */}
      {modalOpen && activeDepartment && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 print:hidden"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  {editingExisting ? 'تعديل وردية عمل' : 'تعيين وردية عمل'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  القسم: {activeDepartment.name}
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveShift} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    الموظف *
                  </label>
                  <select
                    value={formStaffId}
                    onChange={(e) => setFormStaffId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-bold text-slate-800"
                    required
                  >
                    <option value="">اختر الموظف...</option>
                    {staff.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName} ({formatStaffRoleLabel(m.role, m.jobTitle)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    اليوم *
                  </label>
                  <select
                    value={formDay}
                    onChange={(e) => setFormDay(e.target.value as WeekDayKey)}
                    disabled={applyWorkWeek}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-bold text-slate-800 disabled:opacity-50"
                  >
                    {WEEK_DAYS.map((d) => (
                      <option key={d.key} value={d.key}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  نوع الوردية
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(Object.keys(SHIFT_PRESETS) as ShiftTypeKey[]).map((key) => {
                    const p = SHIFT_PRESETS[key];
                    const active = formShiftType === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleShiftTypeChange(key)}
                        className={`px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                          active
                            ? `${p.bgClass} ${p.borderClass} ${p.textClass} ring-1 ring-slate-900/10`
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {formShiftType !== 'off' && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      من الساعة
                    </label>
                    <input
                      type="time"
                      value={formStartTime}
                      onChange={(e) => setFormStartTime(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-mono font-bold text-slate-800"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      إلى الساعة
                    </label>
                    <input
                      type="time"
                      value={formEndTime}
                      onChange={(e) => setFormEndTime(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-mono font-bold text-slate-800"
                      required
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  نقطة العمل / المكتب
                </label>
                <input
                  type="text"
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  placeholder={`مثال: ${activeDepartment.name}`}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-semibold text-slate-800"
                />
                {isReceptionDepartmentName(activeDepartment.name) && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {RECEPTION_DESK_SUGGESTIONS.map((desk) => (
                      <button
                        key={desk}
                        type="button"
                        onClick={() => setFormLocation(desk)}
                        className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-sky-50 text-slate-600 hover:text-sky-700 text-[11px] font-semibold cursor-pointer"
                      >
                        {desk}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  ملاحظات إضافية (اختياري)
                </label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="مثال: مسؤول تسليم الشيفت أو متابعة الحملات"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-semibold text-slate-800"
                />
              </div>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyWorkWeek}
                  onChange={(e) => setApplyWorkWeek(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#0284c7]"
                />
                <span className="text-xs font-bold text-slate-700">
                  تطبيق نفس الوردية على كامل أيام العمل (من السبت إلى الخميس)
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                {editingExisting ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleDeleteShift}
                    className="px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    حذف الوردية
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-black transition disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? 'جاري الحفظ...' : 'حفظ الوردية'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
