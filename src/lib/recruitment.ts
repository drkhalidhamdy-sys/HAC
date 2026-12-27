export type JobApplicationStatus =
  | 'NEW'
  | 'SCREENING'
  | 'INTERVIEW_SCHEDULED'
  | 'INTERVIEWED'
  | 'OFFER_SENT'
  | 'HIRED'
  | 'REJECTED'
  | 'WITHDRAWN';

export type ApplicationSource =
  | 'DIRECT'
  | 'REFERRAL'
  | 'SOCIAL_MEDIA'
  | 'JOB_PORTAL'
  | 'WALK_IN';

export type InterviewType = 'IN_PERSON' | 'ONLINE' | 'PHONE';

export type InterviewRecommendation =
  | 'STRONG_HIRE'
  | 'HIRE'
  | 'MAYBE'
  | 'NO_HIRE';

export interface JobApplicationRecord {
  id: string;
  applicationNumber: string;
  applicantName: string;
  phone: string;
  email: string | null;
  city: string | null;
  departmentName: string;
  jobTitle: string;
  experienceYears: number;
  qualification: string | null;
  expectedSalary: number | null;
  source: ApplicationSource;
  cvUrl: string | null;
  status: JobApplicationStatus;
  interviewDate: string | null;
  interviewType: InterviewType;
  interviewerId: string | null;
  interviewerName: string | null;
  interviewLocation: string | null;
  interviewScore: number | null;
  interviewRecommendation: InterviewRecommendation | null;
  interviewNotes: string | null;
  notes: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

export const APPLICATION_STATUS_META: Record<
  JobApplicationStatus,
  { label: string; badgeClass: string; order: number }
> = {
  NEW: {
    label: 'طلب جديد',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    order: 1,
  },
  SCREENING: {
    label: 'قيد الفرز والمراجعة',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    order: 2,
  },
  INTERVIEW_SCHEDULED: {
    label: 'مقابلة مجدولة',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    order: 3,
  },
  INTERVIEWED: {
    label: 'تمت المقابلة',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    order: 4,
  },
  OFFER_SENT: {
    label: 'عرض عمل مرسل',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
    order: 5,
  },
  HIRED: {
    label: 'تم القبول والتعيين',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    order: 6,
  },
  REJECTED: {
    label: 'مرفوض',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    order: 7,
  },
  WITHDRAWN: {
    label: 'منسحب',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    order: 8,
  },
};

export const APPLICATION_SOURCE_LABELS: Record<ApplicationSource, string> = {
  DIRECT: 'تقديم مباشر',
  REFERRAL: 'ترشيح / توصية',
  SOCIAL_MEDIA: 'وسائل التواصل الاجتماعي',
  JOB_PORTAL: 'موقع توظيف',
  WALK_IN: 'حضور شخصي للمركز',
};

export const INTERVIEW_TYPE_LABELS: Record<InterviewType, string> = {
  IN_PERSON: 'مقابلة حضورية بالمركز',
  ONLINE: 'مقابلة أونلاين',
  PHONE: 'مقابلة هاتفية',
};

export const RECOMMENDATION_META: Record<
  InterviewRecommendation,
  { label: string; badgeClass: string }
> = {
  STRONG_HIRE: {
    label: 'ترشيح قوي للتعيين',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  HIRE: {
    label: 'مناسب للتعيين',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  MAYBE: {
    label: 'احتياطي / يحتاج مراجعة',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  NO_HIRE: {
    label: 'غير مناسب حالياً',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export const VALID_APPLICATION_STATUSES = new Set<JobApplicationStatus>(
  Object.keys(APPLICATION_STATUS_META) as JobApplicationStatus[]
);

export const VALID_APPLICATION_SOURCES = new Set<ApplicationSource>(
  Object.keys(APPLICATION_SOURCE_LABELS) as ApplicationSource[]
);

export const VALID_INTERVIEW_TYPES = new Set<InterviewType>(
  Object.keys(INTERVIEW_TYPE_LABELS) as InterviewType[]
);

export const VALID_RECOMMENDATIONS = new Set<InterviewRecommendation>(
  Object.keys(RECOMMENDATION_META) as InterviewRecommendation[]
);

export function sanitizeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
