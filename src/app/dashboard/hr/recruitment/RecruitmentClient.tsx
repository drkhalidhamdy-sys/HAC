'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Award,
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  ExternalLink,
  Lock,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { getAuthHeaders } from '@/lib/firebase';
import { hasPermission } from '@/lib/permissions';
import type { DepartmentJobPosition } from '@/lib/job-duties';
import {
  APPLICATION_SOURCE_LABELS,
  APPLICATION_STATUS_META,
  INTERVIEW_TYPE_LABELS,
  RECOMMENDATION_META,
  type ApplicationSource,
  type InterviewRecommendation,
  type InterviewType,
  type JobApplicationRecord,
  type JobApplicationStatus,
} from '@/lib/recruitment';

interface DeptOption {
  id: string;
  name: string;
  managerName: string;
}

interface InterviewerOption {
  id: string;
  fullName: string;
  department: string;
  jobTitle: string;
}

interface ApplicationFormState {
  id?: string;
  applicantName: string;
  phone: string;
  email: string;
  city: string;
  departmentName: string;
  jobTitle: string;
  experienceYears: string;
  qualification: string;
  expectedSalary: string;
  source: ApplicationSource;
  cvUrl: string;
  status: JobApplicationStatus;
  notes: string;
  scheduleNow: boolean;
  interviewDate: string;
  interviewType: InterviewType;
  interviewerId: string;
  interviewLocation: string;
}

interface InterviewFormState {
  id: string;
  applicantName: string;
  applicationNumber: string;
  departmentName: string;
  jobTitle: string;
  interviewDate: string;
  interviewType: InterviewType;
  interviewerId: string;
  interviewerName: string;
  interviewLocation: string;
  interviewScore: string;
  interviewRecommendation: '' | InterviewRecommendation;
  interviewNotes: string;
  status: JobApplicationStatus;
}

interface NewInterviewFormState {
  mode: 'EXISTING' | 'NEW';
  existingApplicationId: string;
  applicantName: string;
  phone: string;
  departmentName: string;
  jobTitle: string;
  interviewDate: string;
  interviewType: InterviewType;
  interviewerId: string;
  interviewLocation: string;
  interviewNotes: string;
}

const ALL_STATUSES: JobApplicationStatus[] = [
  'NEW',
  'SCREENING',
  'INTERVIEW_SCHEDULED',
  'INTERVIEWED',
  'OFFER_SENT',
  'HIRED',
  'REJECTED',
  'WITHDRAWN',
];

function toDateTimeLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDateTimeAr(iso: string | null): string {
  if (!iso) return 'غير محدد';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'غير محدد';
  return d.toLocaleString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isSameDay(iso: string | null, ref: Date): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate()
  );
}

function createEmptyAppForm(defaultDept = ''): ApplicationFormState {
  return {
    applicantName: '',
    phone: '',
    email: '',
    city: '',
    departmentName: defaultDept,
    jobTitle: '',
    experienceYears: '0',
    qualification: '',
    expectedSalary: '',
    source: 'DIRECT',
    cvUrl: '',
    status: 'NEW',
    notes: '',
    scheduleNow: false,
    interviewDate: '',
    interviewType: 'IN_PERSON',
    interviewerId: '',
    interviewLocation: 'مقر المركز الرئيسي',
  };
}

export default function RecruitmentClient() {
  const { dbUser, loading: authLoading } = useAuth();

  const [applications, setApplications] = useState<JobApplicationRecord[]>([]);
  const [departments, setDepartments] = useState<DeptOption[]>([]);
  const [jobPositions, setJobPositions] = useState<DepartmentJobPosition[]>([]);
  const [interviewers, setInterviewers] = useState<InterviewerOption[]>([]);

  const [loading, setLoading] = useState<boolean>(false);
  const [initialLoaded, setInitialLoaded] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Active card view
  const [activeTab, setActiveTab] = useState<'APPLICATIONS' | 'INTERVIEWS'>(
    'APPLICATIONS'
  );

  // Modals
  const [appModalOpen, setAppModalOpen] = useState<boolean>(false);
  const [appForm, setAppForm] = useState<ApplicationFormState>(
    createEmptyAppForm()
  );
  const [savingApp, setSavingApp] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string>('');

  const [newInterviewModalOpen, setNewInterviewModalOpen] =
    useState<boolean>(false);
  const [newInterviewForm, setNewInterviewForm] =
    useState<NewInterviewFormState>({
      mode: 'NEW',
      existingApplicationId: '',
      applicantName: '',
      phone: '',
      departmentName: '',
      jobTitle: '',
      interviewDate: '',
      interviewType: 'IN_PERSON',
      interviewerId: '',
      interviewLocation: 'مقر المركز الرئيسي',
      interviewNotes: '',
    });
  const [savingNewInterview, setSavingNewInterview] = useState<boolean>(false);

  const [interviewModalOpen, setInterviewModalOpen] = useState<boolean>(false);
  const [interviewForm, setInterviewForm] = useState<InterviewFormState | null>(
    null
  );
  const [savingInterview, setSavingInterview] = useState<boolean>(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);

  const canView = dbUser
    ? hasPermission(dbUser.role, dbUser.permissions, 'hr', 'recruitment', 'view')
    : false;
  const canCreate = dbUser
    ? hasPermission(
        dbUser.role,
        dbUser.permissions,
        'hr',
        'recruitment',
        'create'
      )
    : false;
  const canEdit = dbUser
    ? hasPermission(dbUser.role, dbUser.permissions, 'hr', 'recruitment', 'edit')
    : false;
  const canDelete = dbUser
    ? hasPermission(
        dbUser.role,
        dbUser.permissions,
        'hr',
        'recruitment',
        'delete'
      )
    : false;

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/recruitment', { headers });
      const payload = await res.json();
      if (!res.ok) {
        setErrorMsg(payload?.error || 'تعذر تحميل طلبات العمل والمقابلات');
        return;
      }
      setApplications(
        Array.isArray(payload.applications) ? payload.applications : []
      );
      setDepartments(
        Array.isArray(payload.departments) ? payload.departments : []
      );
      setJobPositions(
        Array.isArray(payload.jobPositions) ? payload.jobPositions : []
      );
      setInterviewers(
        Array.isArray(payload.interviewers) ? payload.interviewers : []
      );
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم لتحميل بيانات التوظيف');
    } finally {
      setLoading(false);
      setInitialLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && canView && !initialLoaded) {
      void loadData();
    }
  }, [authLoading, canView, initialLoaded, loadData]);

  // Unique department names from both DB departments and existing applications
  const departmentOptions = useMemo(() => {
    const names = new Set<string>();
    for (const d of departments) {
      if (d.name) names.add(d.name);
    }
    for (const p of jobPositions) {
      if (p.departmentName) names.add(p.departmentName);
    }
    for (const a of applications) {
      if (a.departmentName) names.add(a.departmentName);
    }
    return Array.from(names);
  }, [departments, jobPositions, applications]);

  const positionsForSelectedDept = useMemo(() => {
    const target = appForm.departmentName.trim();
    if (!target) return jobPositions;
    return jobPositions.filter((p) => p.departmentName === target);
  }, [jobPositions, appForm.departmentName]);

  const positionsForNewInterviewDept = useMemo(() => {
    const target = newInterviewForm.departmentName.trim();
    if (!target) return jobPositions;
    return jobPositions.filter((p) => p.departmentName === target);
  }, [jobPositions, newInterviewForm.departmentName]);

  const filteredApplications = applications;

  const interviewsList = useMemo(() => {
    return applications
      .filter(
        (app) =>
          Boolean(app.interviewDate) ||
          app.status === 'INTERVIEW_SCHEDULED' ||
          app.status === 'INTERVIEWED'
      )
      .sort((a, b) => {
        const aTime = a.interviewDate
          ? new Date(a.interviewDate).getTime()
          : Number.MAX_SAFE_INTEGER;
        const bTime = b.interviewDate
          ? new Date(b.interviewDate).getTime()
          : Number.MAX_SAFE_INTEGER;
        return aTime - bTime;
      });
  }, [applications]);

  const todayInterviewsCount = useMemo(() => {
    const now = new Date();
    return interviewsList.filter(
      (app) =>
        app.interviewDate &&
        isSameDay(app.interviewDate, now) &&
        app.status !== 'REJECTED' &&
        app.status !== 'WITHDRAWN'
    ).length;
  }, [interviewsList]);

  function openNewApplicationModal() {
    setModalError('');
    setAppForm(createEmptyAppForm(departmentOptions[0] || ''));
    setAppModalOpen(true);
  }

  function openNewInterviewModal() {
    setModalError('');
    const defaultExisting = applications.find(
      (a) => a.status !== 'HIRED' && a.status !== 'REJECTED' && a.status !== 'WITHDRAWN'
    );
    setNewInterviewForm({
      mode: defaultExisting ? 'EXISTING' : 'NEW',
      existingApplicationId: defaultExisting?.id || '',
      applicantName: '',
      phone: '',
      departmentName: departmentOptions[0] || '',
      jobTitle: '',
      interviewDate: '',
      interviewType: 'IN_PERSON',
      interviewerId: '',
      interviewLocation: 'مقر المركز الرئيسي',
      interviewNotes: '',
    });
    setNewInterviewModalOpen(true);
  }

  function openEditApplicationModal(app: JobApplicationRecord) {
    setModalError('');
    setAppForm({
      id: app.id,
      applicantName: app.applicantName,
      phone: app.phone,
      email: app.email || '',
      city: app.city || '',
      departmentName: app.departmentName,
      jobTitle: app.jobTitle,
      experienceYears: String(app.experienceYears ?? 0),
      qualification: app.qualification || '',
      expectedSalary:
        app.expectedSalary !== null ? String(app.expectedSalary) : '',
      source: app.source,
      cvUrl: app.cvUrl || '',
      status: app.status,
      notes: app.notes || '',
      scheduleNow: false,
      interviewDate: toDateTimeLocalInput(app.interviewDate),
      interviewType: app.interviewType,
      interviewerId: app.interviewerId || '',
      interviewLocation: app.interviewLocation || '',
    });
    setAppModalOpen(true);
  }

  function openInterviewModal(app: JobApplicationRecord) {
    setModalError('');
    setInterviewForm({
      id: app.id,
      applicantName: app.applicantName,
      applicationNumber: app.applicationNumber,
      departmentName: app.departmentName,
      jobTitle: app.jobTitle,
      interviewDate: toDateTimeLocalInput(app.interviewDate),
      interviewType: app.interviewType || 'IN_PERSON',
      interviewerId: app.interviewerId || '',
      interviewerName: app.interviewerName || '',
      interviewLocation: app.interviewLocation || 'مقر المركز الرئيسي',
      interviewScore:
        app.interviewScore !== null ? String(app.interviewScore) : '',
      interviewRecommendation: app.interviewRecommendation || '',
      interviewNotes: app.interviewNotes || '',
      status: app.status,
    });
    setInterviewModalOpen(true);
  }

  async function handleSaveApplication(e: React.FormEvent) {
    e.preventDefault();
    setSavingApp(true);
    setModalError('');

    try {
      const headers = await getAuthHeaders();
      const isEdit = Boolean(appForm.id);
      const bodyPayload: Record<string, unknown> = {
        ...(isEdit ? { id: appForm.id } : {}),
        applicantName: appForm.applicantName.trim(),
        phone: appForm.phone.trim(),
        email: appForm.email.trim() || null,
        city: appForm.city.trim() || null,
        departmentName: appForm.departmentName.trim(),
        jobTitle: appForm.jobTitle.trim(),
        experienceYears: Number(appForm.experienceYears || 0),
        qualification: appForm.qualification.trim() || null,
        expectedSalary: appForm.expectedSalary.trim()
          ? Number(appForm.expectedSalary)
          : null,
        source: appForm.source,
        cvUrl: appForm.cvUrl.trim() || null,
        status: appForm.status,
        notes: appForm.notes.trim() || null,
      };

      if (!isEdit && appForm.scheduleNow && appForm.interviewDate) {
        bodyPayload.interviewDate = new Date(
          appForm.interviewDate
        ).toISOString();
        bodyPayload.interviewType = appForm.interviewType;
        bodyPayload.interviewerId = appForm.interviewerId || null;
        bodyPayload.interviewLocation =
          appForm.interviewLocation.trim() || null;
      }

      const res = await fetch('/api/hr/recruitment', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bodyPayload),
      });

      const payload = await res.json();
      if (!res.ok) {
        setModalError(payload?.error || 'تعذر حفظ بيانات طلب التوظيف');
        return;
      }

      const saved = payload.application as JobApplicationRecord;
      setApplications((prev) =>
        isEdit
          ? prev.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...prev]
      );
      setAppModalOpen(false);
      showToast(
        'success',
        isEdit
          ? `تم تحديث بيانات طلب المتقدم ${saved.applicantName}`
          : `تم تسجيل طلب العمل رقم ${saved.applicationNumber} بنجاح`
      );
    } catch {
      setModalError('حدث خطأ في الاتصال أثناء حفظ الطلب');
    } finally {
      setSavingApp(false);
    }
  }

  async function handleSaveInterview(e: React.FormEvent) {
    e.preventDefault();
    if (!interviewForm) return;
    setSavingInterview(true);
    setModalError('');

    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/recruitment', {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: interviewForm.id,
          interviewDate: interviewForm.interviewDate
            ? new Date(interviewForm.interviewDate).toISOString()
            : null,
          interviewType: interviewForm.interviewType,
          interviewerId: interviewForm.interviewerId || null,
          interviewerName: !interviewForm.interviewerId
            ? interviewForm.interviewerName.trim() || null
            : undefined,
          interviewLocation: interviewForm.interviewLocation.trim() || null,
          interviewScore: interviewForm.interviewScore.trim()
            ? Number(interviewForm.interviewScore)
            : null,
          interviewRecommendation:
            interviewForm.interviewRecommendation || null,
          interviewNotes: interviewForm.interviewNotes.trim() || null,
          status: interviewForm.status,
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        setModalError(payload?.error || 'تعذر حفظ بيانات المقابلة والتقييم');
        return;
      }

      const updated = payload.application as JobApplicationRecord;
      setApplications((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setInterviewModalOpen(false);
      setInterviewForm(null);
      showToast(
        'success',
        `تم تحديث بيانات المقابلة للمتقدم ${updated.applicantName}`
      );
    } catch {
      setModalError('حدث خطأ في الاتصال أثناء حفظ المقابلة');
    } finally {
      setSavingInterview(false);
    }
  }

  async function handleCreateNewInterview(e: React.FormEvent) {
    e.preventDefault();
    setModalError('');

    if (!newInterviewForm.interviewDate) {
      setModalError('يرجى تحديد تاريخ ووقت المقابلة');
      return;
    }

    setSavingNewInterview(true);
    try {
      const headers = await getAuthHeaders();
      const isoDate = new Date(newInterviewForm.interviewDate).toISOString();

      if (newInterviewForm.mode === 'EXISTING') {
        if (!newInterviewForm.existingApplicationId) {
          setModalError('يرجى اختيار متقدم من قائمة طلبات العمل');
          setSavingNewInterview(false);
          return;
        }
        const res = await fetch('/api/hr/recruitment', {
          method: 'PATCH',
          headers: {
            ...headers,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            id: newInterviewForm.existingApplicationId,
            interviewDate: isoDate,
            interviewType: newInterviewForm.interviewType,
            interviewerId: newInterviewForm.interviewerId || null,
            interviewLocation: newInterviewForm.interviewLocation.trim() || null,
            interviewNotes: newInterviewForm.interviewNotes.trim() || null,
            status: 'INTERVIEW_SCHEDULED',
          }),
        });
        const payload = await res.json();
        if (!res.ok) {
          setModalError(payload?.error || 'تعذر جدولة المقابلة');
          return;
        }
        const updated = payload.application as JobApplicationRecord;
        setApplications((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
        setNewInterviewModalOpen(false);
        setActiveTab('INTERVIEWS');
        showToast(
          'success',
          `تمت جدولة مقابلة للمتقدم ${updated.applicantName} بنجاح`
        );
      } else {
        const res = await fetch('/api/hr/recruitment', {
          method: 'POST',
          headers: {
            ...headers,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            applicantName: newInterviewForm.applicantName.trim(),
            phone: newInterviewForm.phone.trim(),
            departmentName: newInterviewForm.departmentName.trim(),
            jobTitle: newInterviewForm.jobTitle.trim(),
            status: 'INTERVIEW_SCHEDULED',
            interviewDate: isoDate,
            interviewType: newInterviewForm.interviewType,
            interviewerId: newInterviewForm.interviewerId || null,
            interviewLocation: newInterviewForm.interviewLocation.trim() || null,
            notes: newInterviewForm.interviewNotes.trim() || null,
          }),
        });
        const payload = await res.json();
        if (!res.ok) {
          setModalError(payload?.error || 'تعذر إنشاء المقابلة الجديدة');
          return;
        }
        const created = payload.application as JobApplicationRecord;
        setApplications((prev) => [created, ...prev]);
        setNewInterviewModalOpen(false);
        setActiveTab('INTERVIEWS');
        showToast(
          'success',
          `تمت جدولة مقابلة جديدة للمتقدم ${created.applicantName}`
        );
      }
    } catch {
      setModalError('حدث خطأ في الاتصال أثناء حفظ المقابلة');
    } finally {
      setSavingNewInterview(false);
    }
  }

  async function handleQuickStatusChange(
    id: string,
    nextStatus: JobApplicationStatus
  ) {
    if (!canEdit) return;
    setUpdatingStatusId(id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/recruitment', {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id, status: nextStatus }),
      });
      const payload = await res.json();
      if (!res.ok) {
        showToast('error', payload?.error || 'تعذر تحديث حالة الطلب');
        return;
      }
      const updated = payload.application as JobApplicationRecord;
      setApplications((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      showToast(
        'success',
        `تم تغيير الحالة إلى «${APPLICATION_STATUS_META[nextStatus].label}»`
      );
    } catch {
      showToast('error', 'تعذر الاتصال بالخادم لتحديث الحالة');
    } finally {
      setUpdatingStatusId(null);
    }
  }

  async function handleDeleteApplication(id: string) {
    if (!canDelete) return;
    setDeletingId(id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/hr/recruitment?id=${encodeURIComponent(id)}`,
        {
          method: 'DELETE',
          headers,
        }
      );
      const payload = await res.json();
      if (!res.ok) {
        showToast('error', payload?.error || 'تعذر حذف طلب التوظيف');
        return;
      }
      setApplications((prev) => prev.filter((item) => item.id !== id));
      setConfirmDeleteId(null);
      showToast('success', 'تم حذف طلب التوظيف وتوثيق العملية في سجل الحذف');
    } catch {
      showToast('error', 'حدث خطأ أثناء حذف طلب التوظيف');
    } finally {
      setDeletingId(null);
    }
  }

  if (authLoading) {
    return (
      <div className="p-6 w-full flex items-center justify-center min-h-[320px]">
        <div className="flex items-center gap-3 text-slate-600 text-sm">
          <RefreshCw className="w-5 h-5 animate-spin text-sky-600" />
          <span>جاري التحقق من الصلاحيات...</span>
        </div>
      </div>
    );
  }

  if (!canView) {
    return (
      <div className="p-6 w-full max-w-2xl mx-auto">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <Lock className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            صلاحية مقيدة — طلبات العمل والمقابلات
          </h1>
          <p className="text-sm text-slate-600">
            ليس لديك صلاحية الوصول إلى قسم طلبات العمل والمقابلات في الموارد
            البشرية.
          </p>
          <Link
            href="/dashboard/hr"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
          >
            العودة إلى الموارد البشرية
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 w-full space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
              <UserCheck className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h1 className="text-2xl font-bold text-slate-900">
                طلبات العمل والمقابلات
              </h1>
              <p className="text-sm text-slate-600">
                إدارة طلبات التوظيف، جدولة المقابلات الشخصية، تقييم المرشحين،
                ومتابعة قرارات القبول والتعيين لكل قسم ووظيفة.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard/hr/departments"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-50 text-slate-700 border border-slate-200 text-sm font-medium hover:bg-slate-100 transition-colors"
            >
              <Building2 className="w-4 h-4" />
              <span>الأقسام والوظائف</span>
            </Link>
            <Link
              href="/dashboard/hr/employees"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-50 text-slate-700 border border-slate-200 text-sm font-medium hover:bg-slate-100 transition-colors"
            >
              <Users className="w-4 h-4" />
              <span>الموظفون</span>
            </Link>
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white text-slate-700 border border-slate-200 text-sm font-medium hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`}
              />
              <span>تحديث</span>
            </button>
            {(canCreate || canEdit) && (
              <button
                type="button"
                onClick={openNewInterviewModal}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-black shadow-xs transition-colors cursor-pointer"
              >
                <CalendarClock className="w-4 h-4" />
                <span>مقابلة جديدة</span>
              </button>
            )}
            {canCreate && (
              <button
                type="button"
                onClick={openNewApplicationModal}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-bold hover:bg-sky-700 shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>تسجيل طلب عمل</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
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

      {errorMsg && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="text-xs font-bold underline cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      )}

      {/* Two Main Interactive Cards: طلبات العمل & المقابلات */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('APPLICATIONS')}
          className={`text-right rounded-2xl border p-5 transition-all cursor-pointer flex items-center justify-between gap-4 ${
            activeTab === 'APPLICATIONS'
              ? 'bg-white border-sky-500 ring-2 ring-sky-100 shadow-sm'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center gap-4">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
                activeTab === 'APPLICATIONS'
                  ? 'bg-sky-600 text-white'
                  : 'bg-sky-50 text-sky-700'
              }`}
            >
              <Briefcase className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">
                طلبات العمل
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                جميع طلبات التوظيف والمرشحين المسجلين
              </p>
            </div>
          </div>
          <span className="text-3xl font-black text-slate-900 tabular-nums">
            {applications.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('INTERVIEWS')}
          className={`text-right rounded-2xl border p-5 transition-all cursor-pointer flex items-center justify-between gap-4 ${
            activeTab === 'INTERVIEWS'
              ? 'bg-white border-sky-500 ring-2 ring-sky-100 shadow-sm'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center gap-4">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
                activeTab === 'INTERVIEWS'
                  ? 'bg-sky-600 text-white'
                  : 'bg-amber-50 text-amber-700'
              }`}
            >
              <CalendarClock className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-slate-900">
                  المقابلات
                </h2>
                {todayInterviewsCount > 0 && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-900">
                    اليوم: {todayInterviewsCount}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                جدول المقابلات المجدولة وتقييم المرشحين
              </p>
            </div>
          </div>
          <span className="text-3xl font-black text-slate-900 tabular-nums">
            {interviewsList.length}
          </span>
        </button>
      </div>

      {/* Main Content */}
      {!initialLoaded && loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500 flex flex-col items-center gap-3">
          <RefreshCw className="w-6 h-6 animate-spin text-sky-600" />
          <span>جاري تحميل طلبات التوظيف والمقابلات...</span>
        </div>
      ) : activeTab === 'APPLICATIONS' ? (
        filteredApplications.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center">
              <Briefcase className="w-7 h-7" />
            </div>
            <h3 className="text-base font-bold text-slate-900">
              لا توجد طلبات عمل مطابقة للعرض حالياً
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              ابدأ بتسجيل طلبات المتقدمين للوظائف الشاغرة، وجدولة المقابلات
              الشخصية وتقييم المرشحين من مكان واحد.
            </p>
            {canCreate && (
              <button
                type="button"
                onClick={openNewApplicationModal}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-bold hover:bg-sky-700 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>تسجيل أول طلب عمل</span>
              </button>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                  <tr>
                    <th className="py-3.5 px-4 font-bold">رقم الطلب والمتقدم</th>
                    <th className="py-3.5 px-4 font-bold">القسم والوظيفة</th>
                    <th className="py-3.5 px-4 font-bold">الخبرة والراتب</th>
                    <th className="py-3.5 px-4 font-bold">المقابلة والتقييم</th>
                    <th className="py-3.5 px-4 font-bold">الحالة</th>
                    <th className="py-3.5 px-4 font-bold text-center">
                      الإجراءات
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredApplications.map((app) => {
                    const statusMeta = APPLICATION_STATUS_META[app.status];
                    const recMeta = app.interviewRecommendation
                      ? RECOMMENDATION_META[app.interviewRecommendation]
                      : null;

                    return (
                      <tr
                        key={app.id}
                        className="hover:bg-slate-50/70 transition-colors align-top"
                      >
                        <td className="py-4 px-4 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                              {app.applicationNumber}
                            </span>
                            <span className="font-bold text-slate-900">
                              {app.applicantName}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                            <span className="inline-flex items-center gap-1">
                              <Phone className="w-3.5 h-3.5 text-slate-400" />
                              <span dir="ltr">{app.phone}</span>
                            </span>
                            {app.city && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                                <span>{app.city}</span>
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-600">
                              {APPLICATION_SOURCE_LABELS[app.source]}
                            </span>
                            {app.cvUrl && (
                              <a
                                href={app.cvUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline"
                              >
                                <span>السيرة الذاتية</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </td>

                        <td className="py-4 px-4 space-y-1">
                          <p className="font-bold text-slate-900">
                            {app.jobTitle}
                          </p>
                          <p className="text-xs text-slate-600">
                            {app.departmentName}
                          </p>
                          {app.qualification && (
                            <p className="text-[11px] text-slate-500">
                              المؤهل: {app.qualification}
                            </p>
                          )}
                        </td>

                        <td className="py-4 px-4 space-y-1 text-xs">
                          <p className="font-semibold text-slate-800">
                            {app.experienceYears > 0
                              ? `${app.experienceYears} سنوات خبرة`
                              : 'حديث التخرج / بدون خبرة'}
                          </p>
                          {app.expectedSalary !== null && (
                            <p className="text-slate-600">
                              المتوقع:{' '}
                              <strong className="text-slate-900 tabular-nums">
                                {app.expectedSalary.toLocaleString('en-US')} ج.م
                              </strong>
                            </p>
                          )}
                        </td>

                        <td className="py-4 px-4 space-y-1.5 text-xs">
                          {app.interviewDate ? (
                            <div className="space-y-0.5">
                              <p className="font-semibold text-slate-900 inline-flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5 text-sky-600" />
                                <span>
                                  {formatDateTimeAr(app.interviewDate)}
                                </span>
                              </p>
                              <p className="text-slate-600">
                                {INTERVIEW_TYPE_LABELS[app.interviewType]}
                                {app.interviewerName
                                  ? ` • ${app.interviewerName}`
                                  : ''}
                              </p>
                            </div>
                          ) : (
                            <span className="text-slate-400">
                              لم تُجدول مقابلة بعد
                            </span>
                          )}

                          {(app.interviewScore !== null || recMeta) && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {app.interviewScore !== null && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 text-white text-[11px] font-bold tabular-nums">
                                  <Award className="w-3 h-3 text-amber-300" />
                                  {app.interviewScore}/100
                                </span>
                              )}
                              {recMeta && (
                                <span
                                  className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${recMeta.badgeClass}`}
                                >
                                  {recMeta.label}
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="py-4 px-4">
                          {canEdit ? (
                            <select
                              value={app.status}
                              disabled={updatingStatusId === app.id}
                              onChange={(e) =>
                                void handleQuickStatusChange(
                                  app.id,
                                  e.target.value as JobApplicationStatus
                                )
                              }
                              className={`text-xs font-bold px-2.5 py-1.5 rounded-xl border cursor-pointer focus:outline-none ${statusMeta.badgeClass}`}
                            >
                              {ALL_STATUSES.map((st) => (
                                <option
                                  key={st}
                                  value={st}
                                  className="bg-white text-slate-900"
                                >
                                  {APPLICATION_STATUS_META[st].label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span
                              className={`inline-block text-xs font-bold px-2.5 py-1 rounded-xl border ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.label}
                            </span>
                          )}
                        </td>

                        <td className="py-4 px-4">
                          <div className="flex items-center justify-center gap-1.5">
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openInterviewModal(app)}
                                  title="جدولة أو تقييم المقابلة"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 text-xs font-semibold hover:bg-sky-100 cursor-pointer"
                                >
                                  <ClipboardCheck className="w-3.5 h-3.5" />
                                  <span>المقابلة</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditApplicationModal(app)}
                                  title="تعديل بيانات الطلب"
                                  className="p-1.5 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            {canDelete &&
                              (confirmDeleteId === app.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={deletingId === app.id}
                                    onClick={() =>
                                      void handleDeleteApplication(app.id)
                                    }
                                    className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold hover:bg-rose-700 cursor-pointer"
                                  >
                                    تأكيد
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-semibold hover:bg-slate-200 cursor-pointer"
                                  >
                                    إلغاء
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(app.id)}
                                  title="حذف الطلب"
                                  className="p-1.5 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : interviewsList.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2">
          <CalendarClock className="w-10 h-10 text-slate-400 mx-auto" />
          <h3 className="text-base font-bold text-slate-900">
            لا توجد مقابلات مجدولة حالياً
          </h3>
          <p className="text-xs text-slate-500">
            اختر أي طلب عمل من تبويب «طلبات العمل» واضغط على «المقابلة» لتحديد
            الموعد والقائم بالمقابلة وتسجيل التقييم.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {interviewsList.map((app) => {
            const statusMeta = APPLICATION_STATUS_META[app.status];
            const recMeta = app.interviewRecommendation
              ? RECOMMENDATION_META[app.interviewRecommendation]
              : null;
            const isToday = isSameDay(app.interviewDate, new Date());

            return (
              <div
                key={app.id}
                className={`bg-white rounded-2xl border p-5 flex flex-col justify-between gap-4 ${
                  isToday
                    ? 'border-amber-300 ring-2 ring-amber-100'
                    : 'border-slate-200'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                          {app.applicationNumber}
                        </span>
                        {isToday && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-900">
                            مقابلة اليوم
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-bold text-slate-900 mt-1">
                        {app.applicantName}
                      </h3>
                      <p className="text-xs text-slate-600">
                        {app.jobTitle} • {app.departmentName}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-xl border shrink-0 ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">الموعد:</span>
                      <span className="font-bold text-slate-900">
                        {formatDateTimeAr(app.interviewDate)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">النوع:</span>
                      <span className="font-semibold text-slate-800">
                        {INTERVIEW_TYPE_LABELS[app.interviewType]}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">القائم بالمقابلة:</span>
                      <span className="font-semibold text-slate-800">
                        {app.interviewerName || 'لم يُحدد بعد'}
                      </span>
                    </div>
                    {app.interviewLocation && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">المكان / الرابط:</span>
                        <span className="font-medium text-slate-700 truncate max-w-[180px]">
                          {app.interviewLocation}
                        </span>
                      </div>
                    )}
                  </div>

                  {(app.interviewScore !== null ||
                    recMeta ||
                    app.interviewNotes) && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {app.interviewScore !== null && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-bold tabular-nums">
                            <Award className="w-3.5 h-3.5 text-amber-300" />
                            التقييم: {app.interviewScore}/100
                          </span>
                        )}
                        {recMeta && (
                          <span
                            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${recMeta.badgeClass}`}
                          >
                            {recMeta.label}
                          </span>
                        )}
                      </div>
                      {app.interviewNotes && (
                        <p className="text-xs text-slate-600 bg-slate-50 rounded-xl p-2.5 leading-relaxed">
                          {app.interviewNotes}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {canEdit && (
                  <button
                    type="button"
                    onClick={() => openInterviewModal(app)}
                    className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 transition-colors cursor-pointer"
                  >
                    <ClipboardCheck className="w-4 h-4" />
                    <span>تحديث الموعد أو تسجيل التقييم</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Application Modal */}
      {appModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!savingApp) setAppModalOpen(false);
          }}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">
                {appForm.id ? 'تعديل بيانات طلب العمل' : 'تسجيل طلب عمل جديد'}
              </h2>
              <button
                type="button"
                disabled={savingApp}
                onClick={() => setAppModalOpen(false)}
                className="text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveApplication} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    اسم المتقدم الكامل <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={appForm.applicantName}
                    onChange={(e) =>
                      setAppForm((prev) => ({
                        ...prev,
                        applicantName: e.target.value,
                      }))
                    }
                    placeholder="مثال: سارة أحمد محمود"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    رقم الهاتف <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={appForm.phone}
                    onChange={(e) =>
                      setAppForm((prev) => ({ ...prev, phone: e.target.value }))
                    }
                    placeholder="01xxxxxxxxx"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    البريد الإلكتروني
                  </label>
                  <input
                    type="email"
                    value={appForm.email}
                    onChange={(e) =>
                      setAppForm((prev) => ({ ...prev, email: e.target.value }))
                    }
                    placeholder="candidate@example.com"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    المدينة / السكن
                  </label>
                  <input
                    type="text"
                    value={appForm.city}
                    onChange={(e) =>
                      setAppForm((prev) => ({ ...prev, city: e.target.value }))
                    }
                    placeholder="القاهرة / الإسكندرية..."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    القسم المستهدف <span className="text-rose-600">*</span>
                  </label>
                  <select
                    required
                    value={appForm.departmentName}
                    onChange={(e) =>
                      setAppForm((prev) => ({
                        ...prev,
                        departmentName: e.target.value,
                      }))
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                  >
                    <option value="">اختر القسم...</option>
                    {departmentOptions.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    الوظيفة المتقدم لها <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    list="recruitment-job-positions-list"
                    value={appForm.jobTitle}
                    onChange={(e) =>
                      setAppForm((prev) => ({
                        ...prev,
                        jobTitle: e.target.value,
                      }))
                    }
                    placeholder="مثال: موظف استقبال / ممرض عيادة"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                  />
                  <datalist id="recruitment-job-positions-list">
                    {positionsForSelectedDept.map((pos) => (
                      <option key={pos.id} value={pos.title} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    المؤهل العلمي
                  </label>
                  <input
                    type="text"
                    value={appForm.qualification}
                    onChange={(e) =>
                      setAppForm((prev) => ({
                        ...prev,
                        qualification: e.target.value,
                      }))
                    }
                    placeholder="بكالوريوس تمريض / تجارة..."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      سنوات الخبرة
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={appForm.experienceYears}
                      onChange={(e) =>
                        setAppForm((prev) => ({
                          ...prev,
                          experienceYears: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      الراتب المتوقع
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={appForm.expectedSalary}
                      onChange={(e) =>
                        setAppForm((prev) => ({
                          ...prev,
                          expectedSalary: e.target.value,
                        }))
                      }
                      placeholder="ج.م"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    مصدر التقديم
                  </label>
                  <select
                    value={appForm.source}
                    onChange={(e) =>
                      setAppForm((prev) => ({
                        ...prev,
                        source: e.target.value as ApplicationSource,
                      }))
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                  >
                    {(
                      Object.keys(
                        APPLICATION_SOURCE_LABELS
                      ) as ApplicationSource[]
                    ).map((src) => (
                      <option key={src} value={src}>
                        {APPLICATION_SOURCE_LABELS[src]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    رابط السيرة الذاتية (اختياري)
                  </label>
                  <input
                    type="url"
                    value={appForm.cvUrl}
                    onChange={(e) =>
                      setAppForm((prev) => ({ ...prev, cvUrl: e.target.value }))
                    }
                    placeholder="https://drive.google.com/..."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ملاحظات إضافية
                </label>
                <textarea
                  rows={2}
                  value={appForm.notes}
                  onChange={(e) =>
                    setAppForm((prev) => ({ ...prev, notes: e.target.value }))
                  }
                  placeholder="أي تفاصيل مهمة عن المرشح أو مواعيد التفرغ..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                />
              </div>

              {/* Optional immediate interview scheduling when creating */}
              {!appForm.id && (
                <div className="rounded-xl bg-sky-50/70 border border-sky-200 p-4 space-y-3">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={appForm.scheduleNow}
                      onChange={(e) =>
                        setAppForm((prev) => ({
                          ...prev,
                          scheduleNow: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded border-sky-300 text-sky-600"
                    />
                    <span className="text-xs font-bold text-sky-950">
                      جدولة موعد مقابلة شخصية مباشرة مع تسجيل الطلب
                    </span>
                  </label>

                  {appForm.scheduleNow && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          تاريخ ووقت المقابلة
                        </label>
                        <input
                          type="datetime-local"
                          value={appForm.interviewDate}
                          onChange={(e) =>
                            setAppForm((prev) => ({
                              ...prev,
                              interviewDate: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          نوع المقابلة
                        </label>
                        <select
                          value={appForm.interviewType}
                          onChange={(e) =>
                            setAppForm((prev) => ({
                              ...prev,
                              interviewType: e.target.value as InterviewType,
                            }))
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                        >
                          {(
                            Object.keys(
                              INTERVIEW_TYPE_LABELS
                            ) as InterviewType[]
                          ).map((t) => (
                            <option key={t} value={t}>
                              {INTERVIEW_TYPE_LABELS[t]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          القائم بالمقابلة
                        </label>
                        <select
                          value={appForm.interviewerId}
                          onChange={(e) =>
                            setAppForm((prev) => ({
                              ...prev,
                              interviewerId: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                        >
                          <option value="">اختر مسؤول المقابلة...</option>
                          {interviewers.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.fullName}
                              {u.department ? ` (${u.department})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          المكان أو رابط الاجتماع
                        </label>
                        <input
                          type="text"
                          value={appForm.interviewLocation}
                          onChange={(e) =>
                            setAppForm((prev) => ({
                              ...prev,
                              interviewLocation: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {modalError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                  {modalError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingApp}
                  onClick={() => setAppModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold hover:bg-slate-200 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingApp}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-sky-600 text-white text-sm font-bold hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
                >
                  {savingApp ? 'جاري الحفظ...' : 'حفظ الطلب'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Interview Scheduling & Evaluation Modal */}
      {interviewModalOpen && interviewForm && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!savingInterview) setInterviewModalOpen(false);
          }}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  إدارة المقابلة وتقييم المرشح
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {interviewForm.applicationNumber} •{' '}
                  {interviewForm.applicantName} ({interviewForm.jobTitle} -{' '}
                  {interviewForm.departmentName})
                </p>
              </div>
              <button
                type="button"
                disabled={savingInterview}
                onClick={() => setInterviewModalOpen(false)}
                className="text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveInterview} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    تاريخ ووقت المقابلة
                  </label>
                  <input
                    type="datetime-local"
                    value={interviewForm.interviewDate}
                    onChange={(e) =>
                      setInterviewForm((prev) =>
                        prev ? { ...prev, interviewDate: e.target.value } : prev
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    نوع المقابلة
                  </label>
                  <select
                    value={interviewForm.interviewType}
                    onChange={(e) =>
                      setInterviewForm((prev) =>
                        prev
                          ? {
                              ...prev,
                              interviewType: e.target.value as InterviewType,
                            }
                          : prev
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {(
                      Object.keys(INTERVIEW_TYPE_LABELS) as InterviewType[]
                    ).map((t) => (
                      <option key={t} value={t}>
                        {INTERVIEW_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    القائم بالمقابلة (من الموظفين)
                  </label>
                  <select
                    value={interviewForm.interviewerId}
                    onChange={(e) =>
                      setInterviewForm((prev) =>
                        prev ? { ...prev, interviewerId: e.target.value } : prev
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="">اختيار يدوي أو غير محدد</option>
                    {interviewers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName}
                        {u.department ? ` (${u.department})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    المكان أو رابط الاجتماع
                  </label>
                  <input
                    type="text"
                    value={interviewForm.interviewLocation}
                    onChange={(e) =>
                      setInterviewForm((prev) =>
                        prev
                          ? { ...prev, interviewLocation: e.target.value }
                          : prev
                      )
                    }
                    placeholder="قاعة الاجتماعات / رابط Google Meet"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="border-t border-slate-100 pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    درجة التقييم (0 - 100)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={interviewForm.interviewScore}
                    onChange={(e) =>
                      setInterviewForm((prev) =>
                        prev
                          ? { ...prev, interviewScore: e.target.value }
                          : prev
                      )
                    }
                    placeholder="مثال: 85"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    التوصية
                  </label>
                  <select
                    value={interviewForm.interviewRecommendation}
                    onChange={(e) =>
                      setInterviewForm((prev) =>
                        prev
                          ? {
                              ...prev,
                              interviewRecommendation: e.target.value as
                                | ''
                                | InterviewRecommendation,
                            }
                          : prev
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="">لم تُحدد بعد</option>
                    {(
                      Object.keys(
                        RECOMMENDATION_META
                      ) as InterviewRecommendation[]
                    ).map((rec) => (
                      <option key={rec} value={rec}>
                        {RECOMMENDATION_META[rec].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    حالة الطلب
                  </label>
                  <select
                    value={interviewForm.status}
                    onChange={(e) =>
                      setInterviewForm((prev) =>
                        prev
                          ? {
                              ...prev,
                              status: e.target.value as JobApplicationStatus,
                            }
                          : prev
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {ALL_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {APPLICATION_STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ملاحظات وتقرير المقابلة
                </label>
                <textarea
                  rows={3}
                  value={interviewForm.interviewNotes}
                  onChange={(e) =>
                    setInterviewForm((prev) =>
                      prev ? { ...prev, interviewNotes: e.target.value } : prev
                    )
                  }
                  placeholder="نقاط القوة، الجوانب الفنية، الانطباع العام، والراتب المتفق عليه..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              {modalError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                  {modalError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingInterview}
                  onClick={() => setInterviewModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold hover:bg-slate-200 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingInterview}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-sky-600 text-white text-sm font-bold hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
                >
                  {savingInterview ? 'جاري الحفظ...' : 'حفظ المقابلة والتقييم'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Interview Modal */}
      {newInterviewModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!savingNewInterview) setNewInterviewModalOpen(false);
          }}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <CalendarClock className="w-5 h-5 text-sky-600" />
                <h2 className="text-base font-bold text-slate-900">
                  جدولة مقابلة جديدة
                </h2>
              </div>
              <button
                type="button"
                disabled={savingNewInterview}
                onClick={() => setNewInterviewModalOpen(false)}
                className="text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateNewInterview} className="p-6 space-y-4">
              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
                <button
                  type="button"
                  onClick={() =>
                    setNewInterviewForm((prev) => ({
                      ...prev,
                      mode: 'EXISTING',
                    }))
                  }
                  disabled={applications.length === 0}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                    newInterviewForm.mode === 'EXISTING'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  متقدم مسجل مسبقاً
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setNewInterviewForm((prev) => ({ ...prev, mode: 'NEW' }))
                  }
                  disabled={!canCreate}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                    newInterviewForm.mode === 'NEW'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  متقدم جديد مباشرة
                </button>
              </div>

              {newInterviewForm.mode === 'EXISTING' ? (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    اختر المتقدم <span className="text-rose-600">*</span>
                  </label>
                  <select
                    required
                    value={newInterviewForm.existingApplicationId}
                    onChange={(e) =>
                      setNewInterviewForm((prev) => ({
                        ...prev,
                        existingApplicationId: e.target.value,
                      }))
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="">اختر طلب العمل...</option>
                    {applications.map((app) => (
                      <option key={app.id} value={app.id}>
                        {app.applicationNumber} — {app.applicantName} (
                        {app.jobTitle} - {app.departmentName})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      اسم المتقدم <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={newInterviewForm.applicantName}
                      onChange={(e) =>
                        setNewInterviewForm((prev) => ({
                          ...prev,
                          applicantName: e.target.value,
                        }))
                      }
                      placeholder="الاسم الكامل للمتقدم"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      رقم الهاتف <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="tel"
                      required
                      value={newInterviewForm.phone}
                      onChange={(e) =>
                        setNewInterviewForm((prev) => ({
                          ...prev,
                          phone: e.target.value,
                        }))
                      }
                      placeholder="01xxxxxxxxx"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      القسم <span className="text-rose-600">*</span>
                    </label>
                    <select
                      required
                      value={newInterviewForm.departmentName}
                      onChange={(e) =>
                        setNewInterviewForm((prev) => ({
                          ...prev,
                          departmentName: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="">اختر القسم...</option>
                      {departmentOptions.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      الوظيفة <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      list="new-interview-job-positions"
                      value={newInterviewForm.jobTitle}
                      onChange={(e) =>
                        setNewInterviewForm((prev) => ({
                          ...prev,
                          jobTitle: e.target.value,
                        }))
                      }
                      placeholder="المسمى الوظيفي"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <datalist id="new-interview-job-positions">
                      {positionsForNewInterviewDept.map((pos) => (
                        <option key={pos.id} value={pos.title} />
                      ))}
                    </datalist>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    تاريخ ووقت المقابلة <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={newInterviewForm.interviewDate}
                    onChange={(e) =>
                      setNewInterviewForm((prev) => ({
                        ...prev,
                        interviewDate: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    نوع المقابلة
                  </label>
                  <select
                    value={newInterviewForm.interviewType}
                    onChange={(e) =>
                      setNewInterviewForm((prev) => ({
                        ...prev,
                        interviewType: e.target.value as InterviewType,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {(
                      Object.keys(INTERVIEW_TYPE_LABELS) as InterviewType[]
                    ).map((t) => (
                      <option key={t} value={t}>
                        {INTERVIEW_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    القائم بالمقابلة
                  </label>
                  <select
                    value={newInterviewForm.interviewerId}
                    onChange={(e) =>
                      setNewInterviewForm((prev) => ({
                        ...prev,
                        interviewerId: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="">اختر مسؤول المقابلة...</option>
                    {interviewers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName}
                        {u.department ? ` (${u.department})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    المكان أو رابط الاجتماع
                  </label>
                  <input
                    type="text"
                    value={newInterviewForm.interviewLocation}
                    onChange={(e) =>
                      setNewInterviewForm((prev) => ({
                        ...prev,
                        interviewLocation: e.target.value,
                      }))
                    }
                    placeholder="قاعة الاجتماعات / رابط أونلاين"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ملاحظات المقابلة (اختياري)
                </label>
                <textarea
                  rows={2}
                  value={newInterviewForm.interviewNotes}
                  onChange={(e) =>
                    setNewInterviewForm((prev) => ({
                      ...prev,
                      interviewNotes: e.target.value,
                    }))
                  }
                  placeholder="أي تفاصيل أو متطلبات قبل المقابلة..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              {modalError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                  {modalError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingNewInterview}
                  onClick={() => setNewInterviewModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold hover:bg-slate-200 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingNewInterview}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-black disabled:opacity-60 cursor-pointer"
                >
                  {savingNewInterview ? 'جاري الحفظ...' : 'حفظ المقابلة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
