'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  Search,
  Stethoscope,
  X,
} from 'lucide-react';
import {
  DEFAULT_WEBSITE_CONFIG,
  isSafeExternalUrl,
  isSafeLogoUrl,
  isSafeWebsiteImageUrl,
  isValidHexColor,
  SUPPORTED_CURRENCIES,
  type CenterProfileConfig,
  type WebsiteConfig,
} from '@/lib/center-settings';

export interface PublicSpecialty {
  id: string;
  name: string;
  description: string;
  isDental: boolean;
}

export interface PublicDoctor {
  id: string;
  fullName: string;
  specialtyId: string;
  specialtyName: string;
  scheduleSummary: string;
}

export interface PublicService {
  id: string;
  name: string;
  price: number;
  specialtyId: string;
  specialtyName: string;
}

interface BookingConfirmation {
  reference: string;
  patientName: string;
  specialtyName: string;
  doctorName: string;
  appointmentDate: string;
  timeSlot: string;
  type: string;
}

const TIME_SLOTS = [
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '12:00',
  '12:30',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '17:30',
  '18:00',
  '18:30',
  '19:00',
  '19:30',
  '20:00',
  '20:30',
  '21:00',
];

function formatDoctorDisplay(raw: string): string {
  const clean = raw.trim();
  if (!clean) return 'طبيب متخصص';
  return /^د\.?\s/.test(clean) ? clean : `د. ${clean}`;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatPriceNumber(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  const parts = String(num).split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(15, 118, 110, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return `rgba(15, 118, 110, ${alpha})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getMaxDateIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 90);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function ResilientClinicImage({
  src,
  alt,
  className = '',
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const safeSrc = src && isSafeWebsiteImageUrl(src) ? src : '';

  if (failed || !safeSrc) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-teal-50/50 to-slate-100 text-slate-500 p-8 text-center ${className}`}
      >
        <Stethoscope className="w-8 h-8 text-teal-700/60 mb-2" />
        <span className="text-xs font-semibold text-slate-600">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export default function ClinicWebsiteClient({
  profile,
  website = DEFAULT_WEBSITE_CONFIG,
  currencyCode,
  specialties,
  doctors,
  services,
}: {
  profile: CenterProfileConfig;
  website?: WebsiteConfig;
  currencyCode: string;
  specialties: PublicSpecialty[];
  doctors: PublicDoctor[];
  services: PublicService[];
}) {
  const [mounted, setMounted] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedServiceSpec, setSelectedServiceSpec] = useState<string>('ALL');
  const [serviceSearch, setServiceSearch] = useState('');

  // Booking form state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [specialtyId, setSpecialtyId] = useState(specialties[0]?.id || '');
  const [doctorId, setDoctorId] = useState('');
  const [appointmentDate, setAppointmentDate] = useState('');
  const [todayIso, setTodayIso] = useState('');
  const [maxDateIso, setMaxDateIso] = useState('');
  const [copyrightYear, setCopyrightYear] = useState(2026);
  const [timeSlot, setTimeSlot] = useState('10:00');
  const [visitType, setVisitType] = useState<
    'EXAMINATION' | 'FOLLOW_UP' | 'CONSULTATION'
  >('EXAMINATION');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [confirmation, setConfirmation] = useState<BookingConfirmation | null>(
    null
  );

  const cfg = website || DEFAULT_WEBSITE_CONFIG;
  const accent = isValidHexColor(cfg.accentColor)
    ? cfg.accentColor.trim()
    : DEFAULT_WEBSITE_CONFIG.accentColor;

  const whatsappDigits = cfg.whatsappNumber.replace(/\D/g, '').slice(0, 18);
  const whatsappHref =
    whatsappDigits.length >= 8
      ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
          `مرحباً ${profile.centerName}، أرغب في الاستفسار عن حجز موعد.`
        )}`
      : '';

  const safeMapUrl =
    cfg.mapUrl && isSafeExternalUrl(cfg.mapUrl) ? cfg.mapUrl.trim() : '';

  const socialLinks = useMemo(
    () =>
      [
        { label: 'فيسبوك', url: cfg.facebookUrl },
        { label: 'إنستغرام', url: cfg.instagramUrl },
        { label: 'منصة إكس', url: cfg.xUrl },
        { label: 'يوتيوب', url: cfg.youtubeUrl },
        { label: 'تيك توك', url: cfg.tiktokUrl },
      ].filter((item) => item.url && isSafeExternalUrl(item.url)),
    [cfg.facebookUrl, cfg.instagramUrl, cfg.xUrl, cfg.youtubeUrl, cfg.tiktokUrl]
  );

  const currencySymbol =
    SUPPORTED_CURRENCIES.find((c) => c.code === currencyCode)?.symbol ||
    currencyCode;

  const filteredDoctorsForBooking = useMemo(() => {
    if (!specialtyId) return doctors;
    return doctors.filter((d) => d.specialtyId === specialtyId);
  }, [doctors, specialtyId]);

  const serviceCountBySpec = useMemo(() => {
    const counts = new Map<string, number>();
    for (const svc of services) {
      counts.set(svc.specialtyId, (counts.get(svc.specialtyId) || 0) + 1);
    }
    return counts;
  }, [services]);

  const displayedServices = useMemo(() => {
    const bySpec =
      selectedServiceSpec === 'ALL'
        ? services
        : services.filter((s) => s.specialtyId === selectedServiceSpec);
    const q = serviceSearch.trim().toLowerCase();
    if (!q) return bySpec;
    return bySpec.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.specialtyName.toLowerCase().includes(q)
    );
  }, [services, selectedServiceSpec, serviceSearch]);

  const jumpToBooking = (opts?: {
    specId?: string;
    docId?: string;
    serviceNote?: string;
  }) => {
    if (opts?.specId) {
      setSpecialtyId(opts.specId);
      setDoctorId(opts.docId || '');
    }
    if (opts?.serviceNote) {
      setNotes(`الخدمة المطلوبة: ${opts.serviceNote}`);
    }
    setConfirmation(null);
    setBookingError('');
    setMobileNavOpen(false);
    const targetId = cfg.showBookingSection ? 'booking' : 'contact';
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError('');

    if (fullName.trim().length < 2) {
      setBookingError('يرجى إدخال الاسم الكامل للمريض');
      return;
    }
    if (phone.replace(/\D/g, '').length < 8) {
      setBookingError('يرجى إدخال رقم هاتف صحيح للتواصل وتأكيد الموعد');
      return;
    }
    if (!specialtyId) {
      setBookingError('يرجى اختيار التخصص الطبي المطلوب');
      return;
    }

    const effectiveDate = appointmentDate || getTodayIso();

    setSubmitting(true);
    try {
      const res = await fetch('/api/public/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          specialtyId,
          doctorId: doctorId || filteredDoctorsForBooking[0]?.id || '',
          appointmentDate: effectiveDate,
          timeSlot,
          type: visitType,
          notes: notes.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBookingError(
          json?.error || 'تعذر تسجيل الموعد، يرجى المحاولة مرة أخرى'
        );
        return;
      }
      if (json?.booking) {
        setConfirmation(json.booking as BookingConfirmation);
        setFullName('');
        setPhone('');
        setNotes('');
      }
    } catch {
      setBookingError('تعذر الاتصال بالخادم، يرجى المحاولة لاحقاً');
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    const today = getTodayIso();
    setTodayIso(today);
    setMaxDateIso(getMaxDateIso());
    setCopyrightYear(new Date().getFullYear());
    setAppointmentDate((prev) => prev || today);
    setMounted(true);
  }, []);

  const safeLogo =
    profile.logoUrl && isSafeLogoUrl(profile.logoUrl) ? profile.logoUrl : '';

  const visibleTestimonials = cfg.showTestimonialsSection
    ? cfg.testimonials.filter((t) => t.name && t.quote)
    : [];

  if (!mounted) {
    return (
      <div
        dir="rtl"
        suppressHydrationWarning
        className="min-h-screen bg-[#fafcfb] text-slate-900 font-[family-name:var(--font-cairo)]"
      />
    );
  }

  return (
    <div
      dir="rtl"
      suppressHydrationWarning
      className="min-h-screen bg-[#fafcfb] text-slate-900 font-[family-name:var(--font-cairo)]"
    >
      {/* ==================== TOP BAR (STRICT 3-ZONE CONTRACT) ==================== */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200/90">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single clean wordmark */}
          <a
            href="#top"
            className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 flex items-center gap-2.5 focus-visible:outline-2 rounded"
          >
            {safeLogo && (
              <img
                src={safeLogo}
                alt=""
                referrerPolicy="no-referrer"
                className="w-7 h-7 object-contain shrink-0"
              />
            )}
            <span>{profile.centerName}</span>
          </a>

          {/* Zone 2: Concise single-line nav links (<= 5) */}
          <nav
            aria-label="التنقل الرئيسي"
            className="hidden md:flex items-center gap-7 text-sm font-semibold text-slate-600"
          >
            {cfg.showSpecialtiesSection && (
              <a
                href="#specialties"
                className="hover:text-slate-950 hover:underline underline-offset-8 transition-colors whitespace-nowrap shrink-0"
              >
                التخصصات
              </a>
            )}
            {cfg.showDoctorsSection && (
              <a
                href="#doctors"
                className="hover:text-slate-950 hover:underline underline-offset-8 transition-colors whitespace-nowrap shrink-0"
              >
                الأطباء
              </a>
            )}
            {cfg.showServicesSection && services.length > 0 && (
              <a
                href="#services"
                className="hover:text-slate-950 hover:underline underline-offset-8 transition-colors whitespace-nowrap shrink-0"
              >
                الخدمات
              </a>
            )}
            <a
              href="#contact"
              className="hover:text-slate-950 hover:underline underline-offset-8 transition-colors whitespace-nowrap shrink-0"
            >
              تواصل معنا
            </a>
            <Link
              href="/dashboard"
              className="hover:text-slate-950 hover:underline underline-offset-8 transition-colors whitespace-nowrap shrink-0"
            >
              بوابة النظام
            </Link>
          </nav>

          {/* Zone 3: 1 primary action (+ mobile menu trigger on small screens) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              suppressHydrationWarning
              onClick={() => jumpToBooking()}
              style={{ backgroundColor: accent }}
              className="px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:opacity-95 rounded-lg transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              {cfg.showBookingSection ? 'احجز موعدك' : 'تواصل معنا'}
            </button>

            <button
              type="button"
              suppressHydrationWarning
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={mobileNavOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
              className="md:hidden w-10 h-10 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {mobileNavOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileNavOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-5 py-4 space-y-2 text-sm font-semibold text-slate-700">
            {cfg.showSpecialtiesSection && (
              <a
                href="#specialties"
                onClick={() => setMobileNavOpen(false)}
                className="block py-2.5 border-b border-slate-100"
              >
                التخصصات الطبية
              </a>
            )}
            {cfg.showDoctorsSection && (
              <a
                href="#doctors"
                onClick={() => setMobileNavOpen(false)}
                className="block py-2.5 border-b border-slate-100"
              >
                فريق الأطباء
              </a>
            )}
            {cfg.showServicesSection && services.length > 0 && (
              <a
                href="#services"
                onClick={() => setMobileNavOpen(false)}
                className="block py-2.5 border-b border-slate-100"
              >
                {cfg.showServicePrices ? 'الخدمات والأسعار' : 'دليل الخدمات'}
              </a>
            )}
            <a
              href="#contact"
              onClick={() => setMobileNavOpen(false)}
              className="block py-2.5 border-b border-slate-100"
            >
              تواصل معنا
            </a>
            <Link
              href="/dashboard"
              onClick={() => setMobileNavOpen(false)}
              className="block py-2.5 font-bold"
              style={{ color: accent }}
            >
              دخول بوابة الموظفين والأطباء
            </Link>
          </div>
        )}
      </header>

      {/* ==================== SECTION 1: HERO SPLIT + FULL-WIDTH METRICS STRIP ==================== */}
      <section id="top" className="bg-white border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-10 pb-12 lg:pt-16 lg:pb-16 space-y-10">
          {/* 2-Column Balanced Hero Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            {/* Editorial Copy Column */}
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p
                className="text-xs sm:text-sm font-bold tracking-normal"
                style={{ color: accent }}
              >
                {cfg.heroKicker ||
                  (profile.englishName
                    ? `${profile.centerName} · ${profile.englishName}`
                    : DEFAULT_WEBSITE_CONFIG.heroKicker)}
              </p>

              <h1
                className="font-extrabold text-slate-950 leading-[1.2] tracking-tight [text-wrap:balance]"
                style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.4rem)' }}
              >
                {cfg.heroTitle || DEFAULT_WEBSITE_CONFIG.heroTitle}
              </h1>

              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                {cfg.heroSubtitle || DEFAULT_WEBSITE_CONFIG.heroSubtitle}
              </p>

              <div className="flex flex-wrap items-center gap-5 pt-2">
                <button
                  type="button"
                  suppressHydrationWarning
                  onClick={() => jumpToBooking()}
                  style={{ backgroundColor: accent }}
                  className="px-6 py-3.5 rounded-lg hover:opacity-95 text-white text-sm font-bold transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {cfg.showBookingSection
                    ? cfg.heroCtaText || DEFAULT_WEBSITE_CONFIG.heroCtaText
                    : 'تواصل معنا الآن'}
                </button>

                {cfg.showSpecialtiesSection && (
                  <a
                    href="#specialties"
                    className="inline-flex items-center gap-2 text-sm font-bold text-slate-800 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 py-2"
                  >
                    <span>استعرض التخصصات والخدمات</span>
                    <ArrowLeft className="w-4 h-4" />
                  </a>
                )}
              </div>

              {(profile.workingHours || profile.phone) && (
                <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
                  {profile.workingHours && (
                    <span>مواعيد العمل: {profile.workingHours}</span>
                  )}
                  {profile.phone && (
                    <>
                      <span aria-hidden="true">·</span>
                      <a
                        href={`tel:${profile.phone}`}
                        className="font-mono font-semibold text-slate-700 hover:text-slate-950 tabular-nums"
                        dir="ltr"
                      >
                        {profile.phone}
                      </a>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Dominant 16:9 Architectural Hero Media */}
            <div className="lg:col-span-6">
              <div className="h-full min-h-[280px] sm:min-h-[360px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                <ResilientClinicImage
                  src={cfg.heroImageUrl || DEFAULT_WEBSITE_CONFIG.heroImageUrl}
                  alt={`الاستقبال الرئيسي في ${profile.centerName}`}
                  fallbackTitle={profile.centerName}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* Full-Width 4-Column Live Metrics Proof Strip */}
          {cfg.showStatsStrip && (
            <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-[#fafcfb] divide-y sm:divide-y-0 divide-x divide-x-reverse divide-slate-200">
              <div className="p-5 sm:p-6 space-y-1">
                <div className="text-2xl sm:text-3xl font-extrabold text-slate-950 font-mono tabular-nums">
                  {specialties.length > 0 ? specialties.length : '10+'}
                </div>
                <div className="text-xs sm:text-sm font-semibold text-slate-600">
                  تخصص وعيادة طبية متاحة
                </div>
              </div>

              <div className="p-5 sm:p-6 space-y-1">
                <div className="text-2xl sm:text-3xl font-extrabold text-slate-950 font-mono tabular-nums">
                  {doctors.length > 0 ? doctors.length : '15+'}
                </div>
                <div className="text-xs sm:text-sm font-semibold text-slate-600">
                  طبيب واستشاري معتمد
                </div>
              </div>

              <div className="p-5 sm:p-6 space-y-1">
                <div className="text-2xl sm:text-3xl font-extrabold text-slate-950 font-mono tabular-nums">
                  {services.length > 0 ? services.length : '40+'}
                </div>
                <div className="text-xs sm:text-sm font-semibold text-slate-600">
                  خدمة وإجراء تشخيصي وعلاجي
                </div>
              </div>

              <div className="p-5 sm:p-6 space-y-1">
                <div
                  className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums"
                  style={{ color: accent }}
                >
                  100%
                </div>
                <div className="text-xs sm:text-sm font-semibold text-slate-600">
                  ملف طبي إلكتروني وحجز فوري
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ==================== SECTION 2: SPECIALTIES & FACILITIES (ASYMMETRIC BENTO) ==================== */}
      {cfg.showSpecialtiesSection && (
        <section
          id="specialties"
          className="max-w-7xl mx-auto px-5 sm:px-8 py-16 lg:py-20 space-y-10"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-bold" style={{ color: accent }}>
                العيادات والأقسام التخصصية
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-950 tracking-tight [text-wrap:balance]">
                تخصصات طبية متكاملة بإشراف نخبة الاستشاريين
              </h2>
            </div>
            <p className="text-sm text-slate-600 max-w-md">
              اختر التخصص المناسب لاستعراض الخدمات المرتبطة به أو لحجز موعد مباشر مع الطبيب المختص.
            </p>
          </div>

          {/* Asymmetric Bento Grid: Numbered Specialties List + 2 Facility Editorial Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Specialties Directory (7 cols) */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
              {specialties.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  جاري تحديث قائمة العيادات التخصصية — يمكنك التواصل معنا مباشرة لحجز موعدك.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {specialties.map((spec, idx) => {
                    const docCount = doctors.filter(
                      (d) => d.specialtyId === spec.id
                    ).length;
                    const svcCount = services.filter(
                      (s) => s.specialtyId === spec.id
                    ).length;
                    const numStr = String(idx + 1).padStart(2, '0');

                    return (
                      <div
                        key={spec.id}
                        className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-baseline gap-2.5">
                            <span
                              className="font-mono text-xs font-bold tabular-nums shrink-0"
                              style={{ color: accent }}
                            >
                              {numStr}.
                            </span>
                            <h3 className="text-base font-bold text-slate-900">
                              {spec.name}
                            </h3>
                          </div>
                          {spec.description && (
                            <p className="text-xs text-slate-600 leading-relaxed pr-7">
                              {spec.description}
                            </p>
                          )}
                          <div className="text-xs text-slate-500 pr-7 flex items-center gap-2 tabular-nums">
                            <span>{docCount} أطباء</span>
                            <span aria-hidden="true">·</span>
                            <span>{svcCount} خدمات</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 pr-7 sm:pr-0 shrink-0">
                          {cfg.showServicesSection && services.length > 0 && (
                            <button
                              type="button"
                              suppressHydrationWarning
                              onClick={() => {
                                setSelectedServiceSpec(spec.id);
                                document
                                  .getElementById('services')
                                  ?.scrollIntoView({ behavior: 'smooth' });
                              }}
                              className="text-xs font-semibold text-slate-600 hover:text-slate-950 whitespace-nowrap cursor-pointer"
                            >
                              الخدمات
                            </button>
                          )}
                          <button
                            type="button"
                            suppressHydrationWarning
                            onClick={() => jumpToBooking({ specId: spec.id })}
                            className="px-3.5 py-2 rounded-lg border border-slate-200 hover:border-slate-900 text-xs font-bold text-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            حجز موعد
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2 Editorial Facility Highlights (5 cols stacked) */}
            <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-6">
              <article className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
                <div className="aspect-[16/10] bg-slate-100 overflow-hidden">
                  <ResilientClinicImage
                    src={
                      cfg.facility1ImageUrl ||
                      DEFAULT_WEBSITE_CONFIG.facility1ImageUrl
                    }
                    alt={cfg.facility1Title || 'وحدة التشخيص والأشعة الرقمية'}
                    fallbackTitle={cfg.facility1Title || 'وحدة التشخيص والأشعة'}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 space-y-1.5">
                  <h3 className="text-base font-bold text-slate-900">
                    {cfg.facility1Title || DEFAULT_WEBSITE_CONFIG.facility1Title}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {cfg.facility1Desc || DEFAULT_WEBSITE_CONFIG.facility1Desc}
                  </p>
                </div>
              </article>

              <article className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
                <div className="aspect-[16/10] bg-slate-100 overflow-hidden">
                  <ResilientClinicImage
                    src={
                      cfg.facility2ImageUrl ||
                      DEFAULT_WEBSITE_CONFIG.facility2ImageUrl
                    }
                    alt={
                      cfg.facility2Title ||
                      'عيادات تخصصية مجهزة وفق معايير التعقيم'
                    }
                    fallbackTitle={cfg.facility2Title || 'عيادات تخصصية حديثة'}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 space-y-1.5">
                  <h3 className="text-base font-bold text-slate-900">
                    {cfg.facility2Title || DEFAULT_WEBSITE_CONFIG.facility2Title}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {cfg.facility2Desc || DEFAULT_WEBSITE_CONFIG.facility2Desc}
                  </p>
                </div>
              </article>
            </div>
          </div>
        </section>
      )}

      {/* ==================== SECTION 3: TRANSPARENT SERVICES & PRICING EXPLORER ==================== */}
      {cfg.showServicesSection && services.length > 0 && (
        <section
          id="services"
          className="bg-white border-y border-slate-200/80 py-16 lg:py-20"
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-8">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="space-y-2">
                <p className="text-xs font-bold" style={{ color: accent }}>
                  دليل الخدمات والإجراءات
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-950 tracking-tight [text-wrap:balance]">
                  {cfg.showServicePrices
                    ? 'شفافية كاملة في الخدمات الطبية والأسعار'
                    : 'الخدمات والإجراءات الطبية المتوفرة بالمركز'}
                </h2>
              </div>

              {/* Search & Count */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full lg:w-auto">
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    suppressHydrationWarning
                    value={serviceSearch}
                    onChange={(e) => setServiceSearch(e.target.value)}
                    placeholder="ابحث عن خدمة طبية..."
                    className="w-full pr-9 pl-8 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-slate-400 outline-none text-slate-800 placeholder:text-slate-400 transition-colors"
                  />
                  {serviceSearch && (
                    <button
                      type="button"
                      suppressHydrationWarning
                      onClick={() => setServiceSearch('')}
                      aria-label="مسح البحث"
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <span className="text-xs font-semibold text-slate-500 whitespace-nowrap tabular-nums">
                  {displayedServices.length} من أصل {services.length} خدمة
                </span>
              </div>
            </div>

            {/* Interactive Filter Tabs (All Specialties) */}
            <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100 rounded-xl w-full">
              <button
                type="button"
                suppressHydrationWarning
                onClick={() => setSelectedServiceSpec('ALL')}
                className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  selectedServiceSpec === 'ALL'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                جميع التخصصات ({services.length})
              </button>
              {specialties.map((spec) => {
                const count = serviceCountBySpec.get(spec.id) || 0;
                return (
                  <button
                    key={spec.id}
                    type="button"
                    suppressHydrationWarning
                    onClick={() => setSelectedServiceSpec(spec.id)}
                    className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      selectedServiceSpec === spec.id
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {spec.name} ({count})
                  </button>
                );
              })}
            </div>

            {displayedServices.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500 border border-slate-200 rounded-xl">
                {serviceSearch.trim()
                  ? 'لا توجد خدمات مطابقة لعبارة البحث.'
                  : 'لا توجد خدمات مسجلة لهذا التخصص حالياً.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {displayedServices.map((svc) => (
                  <div
                    key={svc.id}
                    className="p-5 rounded-xl border border-slate-200 bg-[#fafcfb] hover:border-slate-300 transition-colors flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="text-xs text-slate-500">
                        {svc.specialtyName}
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 leading-snug">
                        {svc.name}
                      </h3>
                    </div>

                    <div className="pt-3 border-t border-slate-200/80 flex items-center justify-between gap-3">
                      {cfg.showServicePrices ? (
                        <div
                          className="text-base font-extrabold font-mono tabular-nums"
                          style={{ color: accent }}
                          dir="ltr"
                        >
                          {svc.price > 0
                            ? `${formatPriceNumber(svc.price)} ${currencySymbol}`
                            : 'حسب التقييم'}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-500">
                          متاحة للحجز المباشر
                        </span>
                      )}
                      <button
                        type="button"
                        suppressHydrationWarning
                        onClick={() =>
                          jumpToBooking({
                            specId: svc.specialtyId,
                            serviceNote: svc.name,
                          })
                        }
                        className="text-xs font-bold text-slate-800 hover:text-slate-950 whitespace-nowrap cursor-pointer"
                      >
                        احجز الآن ←
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ==================== SECTION 4: MEDICAL TEAM ROSTER ==================== */}
      {cfg.showDoctorsSection && (
        <section
          id="doctors"
          className="max-w-7xl mx-auto px-5 sm:px-8 py-16 lg:py-20 space-y-10"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-bold" style={{ color: accent }}>
                فريق الأطباء والاستشاريين
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-950 tracking-tight [text-wrap:balance]">
                نخبة من الأطباء المتخصصين لمتابعة صحتك
              </h2>
            </div>
            <p className="text-sm text-slate-600 max-w-md">
              يمكنك اختيار طبيبك المفضّل مباشرة وسيتم تحديده تلقائياً في نموذج الحجز.
            </p>
          </div>

          {doctors.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              يتوفر فريقنا الطبي يومياً خلال ساعات العمل الرسمية — احجز موعدك الآن لتنسيق الزيارة مع الطبيب المختص.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {doctors.map((doc) => {
                const initials = doc.fullName
                  .replace(/^د\.?\s*/, '')
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join(' ');

                return (
                  <article
                    key={doc.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-5 hover:border-slate-300 transition-colors"
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className="w-12 h-12 rounded-xl font-extrabold text-sm flex items-center justify-center shrink-0 border"
                        style={{
                          backgroundColor: hexToRgba(accent, 0.08),
                          borderColor: hexToRgba(accent, 0.2),
                          color: accent,
                        }}
                      >
                        {initials || 'د'}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <h3 className="text-base font-bold text-slate-950 truncate">
                          {formatDoctorDisplay(doc.fullName)}
                        </h3>
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                          <span
                            className="font-semibold"
                            style={{ color: accent }}
                          >
                            {doc.specialtyName}
                          </span>
                          {doc.scheduleSummary && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{doc.scheduleSummary}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="pt-3.5 border-t border-slate-100 flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-500">
                        حجز مباشر عبر الاستقبال
                      </span>
                      <button
                        type="button"
                        suppressHydrationWarning
                        onClick={() =>
                          jumpToBooking({
                            specId: doc.specialtyId,
                            docId: doc.id,
                          })
                        }
                        className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        احجز مع الطبيب
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================== OPTIONAL SECTION: PATIENT TESTIMONIALS ==================== */}
      {visibleTestimonials.length > 0 && (
        <section className="bg-white border-t border-slate-200/80 py-16 lg:py-20">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-10">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-bold" style={{ color: accent }}>
                تجارب وشهادات المرضى
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-950 tracking-tight [text-wrap:balance]">
                ثقة مرضانا هي مقياس جودة الرعاية لدينا
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {visibleTestimonials.map((item) => (
                <figure
                  key={item.id}
                  className="pt-5 border-t border-slate-200 flex flex-col justify-between gap-5"
                >
                  <blockquote className="text-sm sm:text-base text-slate-700 leading-relaxed">
                    “{item.quote}”
                  </blockquote>
                  <figcaption className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-950">{item.name}</span>
                    {item.specialty && (
                      <span className="font-semibold" style={{ color: accent }}>
                        {item.specialty}
                      </span>
                    )}
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ==================== SECTION 5: ONLINE BOOKING & CONTACT ==================== */}
      <section
        id="booking"
        className="bg-white border-t border-slate-200/80 py-16 lg:py-20"
      >
        <div className="max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Contact & Care Context Column */}
          <div
            id="contact"
            className={`${
              cfg.showBookingSection ? 'lg:col-span-5' : 'lg:col-span-6'
            } flex flex-col justify-between gap-6`}
          >
            <div className="space-y-4">
              <p className="text-xs font-bold" style={{ color: accent }}>
                {cfg.showBookingSection
                  ? 'الحجز الإلكتروني والتواصل'
                  : 'التواصل وموقع المركز'}
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-950 tracking-tight [text-wrap:balance]">
                {cfg.bookingTitle || DEFAULT_WEBSITE_CONFIG.bookingTitle}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {cfg.bookingSubtitle || DEFAULT_WEBSITE_CONFIG.bookingSubtitle}
              </p>
            </div>

            {cfg.showBookingSection && (
              <div className="rounded-2xl overflow-hidden border border-slate-200 aspect-[16/10] bg-slate-100">
                <ResilientClinicImage
                  src={
                    cfg.bookingImageUrl ||
                    DEFAULT_WEBSITE_CONFIG.bookingImageUrl
                  }
                  alt="استشارة طبية داخل المركز"
                  fallbackTitle="استشارة طبية متخصصة"
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            {/* Structured Clinic Contact Details */}
            <div className="border-t border-slate-200 pt-5 space-y-3 text-sm text-slate-700">
              {(profile.address || profile.city) && (
                <div className="flex items-start gap-2.5">
                  <MapPin
                    className="w-4 h-4 shrink-0 mt-1"
                    style={{ color: accent }}
                  />
                  <div className="space-y-1">
                    <div>
                      {[profile.city, profile.address].filter(Boolean).join(' — ')}
                    </div>
                    {safeMapUrl && (
                      <a
                        href={safeMapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-bold underline underline-offset-4"
                        style={{ color: accent }}
                      >
                        <span>عرض الموقع على خرائط جوجل</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {!profile.address && !profile.city && safeMapUrl && (
                <div className="flex items-start gap-2.5">
                  <MapPin
                    className="w-4 h-4 shrink-0 mt-1"
                    style={{ color: accent }}
                  />
                  <a
                    href={safeMapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-bold underline underline-offset-4"
                    style={{ color: accent }}
                  >
                    <span>عرض موقع المركز على خرائط جوجل</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}

              {profile.workingHours && (
                <div className="flex items-start gap-2.5">
                  <Clock
                    className="w-4 h-4 shrink-0 mt-1"
                    style={{ color: accent }}
                  />
                  <span>{profile.workingHours}</span>
                </div>
              )}

              {(profile.phone || profile.secondaryPhone) && (
                <div className="flex items-start gap-2.5">
                  <Phone
                    className="w-4 h-4 shrink-0 mt-1"
                    style={{ color: accent }}
                  />
                  <div
                    className="flex flex-wrap items-center gap-3 font-mono tabular-nums"
                    dir="ltr"
                  >
                    {profile.phone && (
                      <a
                        href={`tel:${profile.phone}`}
                        className="font-bold text-slate-900 hover:underline"
                      >
                        {profile.phone}
                      </a>
                    )}
                    {profile.secondaryPhone && (
                      <a
                        href={`tel:${profile.secondaryPhone}`}
                        className="text-slate-600 hover:underline"
                      >
                        {profile.secondaryPhone}
                      </a>
                    )}
                  </div>
                </div>
              )}

              {profile.email && (
                <div className="flex items-start gap-2.5">
                  <Mail
                    className="w-4 h-4 shrink-0 mt-1"
                    style={{ color: accent }}
                  />
                  <a
                    href={`mailto:${profile.email}`}
                    className="font-mono text-slate-700 hover:underline"
                    dir="ltr"
                  >
                    {profile.email}
                  </a>
                </div>
              )}

              {whatsappHref && (
                <div className="pt-2">
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>تواصل مباشر عبر واتساب</span>
                  </a>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Live Booking Form OR Large Care Photo when booking is disabled */}
          {cfg.showBookingSection ? (
            <div className="lg:col-span-7 bg-[#fafcfb] border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-center">
              {confirmation ? (
                <div className="py-6 space-y-6">
                  <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="text-xl font-extrabold text-slate-950">
                      تم تسجيل موعدك بنجاح في جدول المركز
                    </h3>
                    <p className="text-sm text-slate-600">
                      تم إرسال بيانات الحجز مباشرة إلى الاستقبال، يرجى الاحتفاظ برقم الحجز المرجعي عند الحضور.
                    </p>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div>
                      <div className="text-xs text-slate-500">
                        رقم الحجز المرجعي
                      </div>
                      <div
                        className="font-mono font-extrabold mt-0.5 tabular-nums"
                        style={{ color: accent }}
                        dir="ltr"
                      >
                        {confirmation.reference}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">اسم المريض</div>
                      <div className="font-bold text-slate-900 mt-0.5">
                        {confirmation.patientName}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">
                        التخصص والطبيب
                      </div>
                      <div className="font-bold text-slate-900 mt-0.5">
                        {confirmation.specialtyName} —{' '}
                        {formatDoctorDisplay(confirmation.doctorName)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">
                        التاريخ والوقت
                      </div>
                      <div
                        className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums"
                        dir="ltr"
                      >
                        {confirmation.appointmentDate} · {confirmation.timeSlot}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setConfirmation(null)}
                    className="px-5 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-bold cursor-pointer"
                  >
                    حجز موعد آخر
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleBookingSubmit}
                  className="space-y-5"
                  noValidate
                >
                  <div className="space-y-1 border-b border-slate-200 pb-4">
                    <h3 className="text-lg font-extrabold text-slate-950 flex items-center gap-2">
                      <Calendar className="w-5 h-5" style={{ color: accent }} />
                      نموذج حجز موعد جديد
                    </h3>
                    <p className="text-xs text-slate-500">
                      جميع الحقول المطلوبة تصل مباشرة إلى قسم الاستقبال والمواعيد
                    </p>
                  </div>

                  {bookingError && (
                    <div
                      role="alert"
                      className="px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs font-bold"
                    >
                      {bookingError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="booking-fullname"
                        className="block text-xs font-bold text-slate-700 mb-1.5"
                      >
                        الاسم الكامل للمريض *
                      </label>
                      <input
                        id="booking-fullname"
                        type="text"
                        required
                        autoComplete="name"
                        suppressHydrationWarning
                        maxLength={120}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="مثال: أحمد محمد محمود"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="booking-phone"
                        className="block text-xs font-bold text-slate-700 mb-1.5"
                      >
                        رقم الجوال / الهاتف *
                      </label>
                      <input
                        id="booking-phone"
                        type="tel"
                        required
                        autoComplete="tel"
                        suppressHydrationWarning
                        dir="ltr"
                        maxLength={20}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="01XXXXXXXXX"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 text-right font-mono focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="booking-specialty"
                        className="block text-xs font-bold text-slate-700 mb-1.5"
                      >
                        التخصص الطبي *
                      </label>
                      <select
                        id="booking-specialty"
                        required
                        suppressHydrationWarning
                        value={specialtyId}
                        onChange={(e) => {
                          setSpecialtyId(e.target.value);
                          setDoctorId('');
                        }}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                      >
                        <option value="">-- اختر التخصص --</option>
                        {specialties.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="booking-doctor"
                        className="block text-xs font-bold text-slate-700 mb-1.5"
                      >
                        الطبيب المعالج
                      </label>
                      <select
                        id="booking-doctor"
                        suppressHydrationWarning
                        value={doctorId}
                        onChange={(e) => setDoctorId(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                      >
                        <option value="">أقرب طبيب متاح في التخصص</option>
                        {filteredDoctorsForBooking.map((d) => (
                          <option key={d.id} value={d.id}>
                            {formatDoctorDisplay(d.fullName)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label
                        htmlFor="booking-date"
                        className="block text-xs font-bold text-slate-700 mb-1.5"
                      >
                        التاريخ المفضّل *
                      </label>
                      <input
                        id="booking-date"
                        type="date"
                        required
                        suppressHydrationWarning
                        min={todayIso || undefined}
                        max={maxDateIso || undefined}
                        value={appointmentDate}
                        onChange={(e) => setAppointmentDate(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 font-mono focus:border-slate-900 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="booking-slot"
                        className="block text-xs font-bold text-slate-700 mb-1.5"
                      >
                        التوقيت المناسب *
                      </label>
                      <select
                        id="booking-slot"
                        suppressHydrationWarning
                        value={timeSlot}
                        onChange={(e) => setTimeSlot(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 font-mono focus:border-slate-900 focus:outline-none"
                      >
                        {TIME_SLOTS.map((slot) => (
                          <option key={slot} value={slot}>
                            {slot}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="booking-type"
                        className="block text-xs font-bold text-slate-700 mb-1.5"
                      >
                        نوع الزيارة
                      </label>
                      <select
                        id="booking-type"
                        suppressHydrationWarning
                        value={visitType}
                        onChange={(e) =>
                          setVisitType(
                            e.target.value as
                              | 'EXAMINATION'
                              | 'FOLLOW_UP'
                              | 'CONSULTATION'
                          )
                        }
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                      >
                        <option value="EXAMINATION">كشف جديد</option>
                        <option value="FOLLOW_UP">متابعة</option>
                        <option value="CONSULTATION">استشارة طبية</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="booking-notes"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      ملاحظات أو أعراض مختصرة (اختياري)
                    </label>
                    <textarea
                      id="booking-notes"
                      rows={2}
                      suppressHydrationWarning
                      maxLength={400}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="اكتب أي ملاحظات ترغب في إبلاغ الاستقبال أو الطبيب بها..."
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:border-slate-900 focus:outline-none resize-none"
                    />
                  </div>

                  <div className="pt-1 flex flex-wrap items-center justify-between gap-4">
                    <span className="text-xs text-slate-500">
                      لا توجد رسوم إلكترونية مطلوبة عند الحجز المبدئي
                    </span>
                    <button
                      type="submit"
                      suppressHydrationWarning
                      disabled={submitting || specialties.length === 0}
                      style={{ backgroundColor: accent }}
                      className="w-full sm:w-auto px-7 py-3 rounded-lg hover:opacity-95 disabled:opacity-50 text-white text-sm font-bold transition-opacity whitespace-nowrap cursor-pointer"
                    >
                      {submitting ? 'جاري تسجيل الموعد...' : 'تأكيد حجز الموعد'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <div className="lg:col-span-6 rounded-2xl overflow-hidden border border-slate-200 min-h-[280px] bg-slate-100">
              <ResilientClinicImage
                src={
                  cfg.bookingImageUrl || DEFAULT_WEBSITE_CONFIG.bookingImageUrl
                }
                alt="استشارة طبية داخل المركز"
                fallbackTitle={profile.centerName}
                className="w-full h-full object-cover"
              />
            </div>
          )}
        </div>
      </section>

      {/* ==================== QUIET FOOTER ==================== */}
      <footer className="bg-slate-950 text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-12 grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          <div className="md:col-span-5 space-y-2.5">
            <div className="text-lg font-extrabold text-white">
              {profile.centerName}
            </div>
            {profile.englishName && (
              <div className="text-xs text-slate-400" dir="ltr">
                {profile.englishName}
              </div>
            )}
            {profile.address && (
              <p className="text-xs text-slate-400 leading-relaxed pt-1">
                {[profile.city, profile.address].filter(Boolean).join(' — ')}
              </p>
            )}
            {cfg.footerNote && (
              <p className="text-xs text-slate-300 leading-relaxed pt-1">
                {cfg.footerNote}
              </p>
            )}
          </div>

          <div className="md:col-span-4 space-y-3">
            <div className="text-xs font-bold text-white">روابط سريعة</div>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-400">
              {cfg.showSpecialtiesSection && (
                <a
                  href="#specialties"
                  className="hover:text-white transition-colors"
                >
                  التخصصات
                </a>
              )}
              {cfg.showDoctorsSection && (
                <a
                  href="#doctors"
                  className="hover:text-white transition-colors"
                >
                  الأطباء
                </a>
              )}
              {cfg.showServicesSection && services.length > 0 && (
                <a
                  href="#services"
                  className="hover:text-white transition-colors"
                >
                  الخدمات
                </a>
              )}
              <a
                href={cfg.showBookingSection ? '#booking' : '#contact'}
                className="hover:text-white transition-colors"
              >
                {cfg.showBookingSection ? 'حجز موعد' : 'تواصل معنا'}
              </a>
            </div>

            {socialLinks.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <div className="text-xs font-bold text-white">تابعنا</div>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-400">
                  {socialLinks.map((social) => (
                    <a
                      key={social.label}
                      href={social.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-white transition-colors"
                    >
                      {social.label}
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="md:col-span-3 space-y-2.5">
            <div className="text-xs font-bold text-white">
              بوابة الإدارة والطاقم الطبي
            </div>
            <div className="flex flex-col gap-2 text-xs">
              <Link
                href="/dashboard"
                className="text-teal-300 hover:text-white transition-colors font-semibold"
              >
                دخول لوحة التحكم وبوابة الأطباء ←
              </Link>
              <Link
                href="/privacy-policy"
                className="text-slate-400 hover:text-white transition-colors"
              >
                سياسة الخصوصية
              </Link>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-800/80">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <span>
              © {copyrightYear} {profile.centerName}. جميع الحقوق محفوظة.
            </span>
            {profile.workingHours && <span>{profile.workingHours}</span>}
          </div>
        </div>
      </footer>

      {/* ==================== OPTIONAL FLOATING WHATSAPP ACTION ==================== */}
      {cfg.showWhatsappFloat && whatsappHref && (
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="تواصل معنا عبر واتساب"
          className="fixed bottom-5 left-5 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-lg transition-colors"
        >
          <MessageCircle className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">واتساب المركز</span>
        </a>
      )}
    </div>
  );
}
