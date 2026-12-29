import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { centerSettings } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { logAudit } from '@/lib/security';
import { hasPermission } from '@/lib/permissions';
import {
  asRecord,
  bool,
  clampNumberDigits,
  DEFAULT_CENTER_PROFILE,
  DEFAULT_NUMBERING_TAX,
  DEFAULT_PRINT_TEMPLATES,
  DEFAULT_WEBSITE_CONFIG,
  extractUnifiedSettings,
  isSafeExternalUrl,
  isSafeLogoUrl,
  isSafeWebsiteImageUrl,
  isValidHexColor,
  num,
  sanitizeTestimonials,
  str,
} from '@/lib/center-settings';

export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if (auth.errorResponse) return auth.errorResponse;

    const [row] = await db
      .select()
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    const settings = extractUnifiedSettings(row);
    return NextResponse.json({ settings });
  } catch (error) {
    console.error('GET /api/settings/center error:', error);
    return NextResponse.json(
      { error: 'تعذر جلب إعدادات المركز' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json();
    const section = str(body?.section, 'all');

    const sectionSubId =
      section === 'profile'
        ? 'center-profile'
        : section === 'numbering'
          ? 'numbering-tax'
          : section === 'printTemplates'
            ? 'print-templates'
            : section === 'website'
              ? 'website'
              : null;

    const allowed = sectionSubId
      ? hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'settings', sectionSubId, 'edit') ||
        (sectionSubId === 'website' &&
          hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'settings', 'center-profile', 'edit'))
      : hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'settings', 'center-profile', 'edit') ||
        hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'settings', 'numbering-tax', 'edit') ||
        hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'settings', 'print-templates', 'edit') ||
        hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'settings', 'website', 'edit');

    if (!allowed) {
      return NextResponse.json(
        { error: 'غير مصرح لك بتعديل إعدادات المركز' },
        { status: 403 }
      );
    }

    const [existing] = await db
      .select()
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    const current = extractUnifiedSettings(existing);
    const existingBag = asRecord(existing?.printTemplates);

    let nextCenterName = current.profile.centerName;
    let nextLogoUrl: string | null = current.profile.logoUrl || null;
    let nextPhone: string | null = current.profile.phone || null;
    let nextAddress: string | null = current.profile.address || null;
    let nextTaxNumber: string | null = current.profile.taxNumber || null;
    let nextCurrency = current.numbering.currency;
    let nextTaxRate = current.numbering.defaultTaxRate;
    let nextInvoicePrefix = current.numbering.invoicePrefix;
    let nextReceiptPrefix = current.numbering.receiptPrefix;
    const nextBag: Record<string, unknown> = { ...existingBag };

    if (section === 'profile' || section === 'all') {
      const p = asRecord(body?.profile ?? body);
      const candidateName = str(p.centerName, current.profile.centerName).trim();
      if (!candidateName) {
        return NextResponse.json(
          { error: 'يرجى إدخال اسم المركز الطبي' },
          { status: 400 }
        );
      }
      const candidateLogo = str(p.logoUrl, current.profile.logoUrl).trim();
      if (!isSafeLogoUrl(candidateLogo)) {
        return NextResponse.json(
          { error: 'رابط الشعار غير صالح (استخدم https:// أو مساراً محلياً)' },
          { status: 400 }
        );
      }

      const candidateAppLogo =
        p.appLogoUrl !== undefined
          ? str(p.appLogoUrl, '').trim()
          : current.profile.appLogoUrl;
      if (!isSafeLogoUrl(candidateAppLogo)) {
        return NextResponse.json(
          { error: 'رابط لوجو البرنامج غير صالح (استخدم https:// أو صورة مرفوعة)' },
          { status: 400 }
        );
      }

      const candidateIcon192 =
        p.appIcon192 !== undefined
          ? str(p.appIcon192, '').trim()
          : current.profile.appIcon192;
      const candidateIcon512 =
        p.appIcon512 !== undefined
          ? str(p.appIcon512, '').trim()
          : current.profile.appIcon512;

      if (
        (candidateIcon192 && !isSafeLogoUrl(candidateIcon192)) ||
        (candidateIcon512 && !isSafeLogoUrl(candidateIcon512))
      ) {
        return NextResponse.json(
          { error: 'بيانات أيقونة التطبيق غير صالحة' },
          { status: 400 }
        );
      }

      nextCenterName = candidateName;
      nextLogoUrl = candidateLogo || null;
      nextPhone = str(p.phone, current.profile.phone).trim() || null;
      nextAddress = str(p.address, current.profile.address).trim() || null;
      nextTaxNumber = str(p.taxNumber, current.profile.taxNumber).trim() || null;

      nextBag.centerProfileExt = {
        englishName: str(p.englishName, current.profile.englishName).trim(),
        appLogoUrl: candidateAppLogo,
        appIcon192: candidateIcon192,
        appIcon512: candidateIcon512,
        secondaryPhone: str(p.secondaryPhone, current.profile.secondaryPhone).trim(),
        email: str(p.email, current.profile.email).trim(),
        website: str(p.website, current.profile.website).trim(),
        city: str(p.city, current.profile.city).trim(),
        commercialRegister: str(
          p.commercialRegister,
          current.profile.commercialRegister
        ).trim(),
        licenseNumber: str(p.licenseNumber, current.profile.licenseNumber).trim(),
        workingHours: str(p.workingHours, current.profile.workingHours).trim(),
      };
    }

    if (section === 'numbering' || section === 'all') {
      const n = asRecord(body?.numbering ?? body);
      const rate = num(n.defaultTaxRate, current.numbering.defaultTaxRate);
      if (rate < 0 || rate > 100) {
        return NextResponse.json(
          { error: 'نسبة الضريبة يجب أن تكون بين 0 و 100%' },
          { status: 400 }
        );
      }

      const taxEnabled = bool(n.taxEnabled, current.numbering.taxEnabled);
      nextCurrency = str(n.currency, current.numbering.currency).trim() || 'EGP';
      nextTaxRate = taxEnabled ? rate : 0;
      nextInvoicePrefix =
        str(n.invoicePrefix, current.numbering.invoicePrefix).trim() ||
        DEFAULT_NUMBERING_TAX.invoicePrefix;
      nextReceiptPrefix =
        str(n.receiptPrefix, current.numbering.receiptPrefix).trim() ||
        DEFAULT_NUMBERING_TAX.receiptPrefix;

      nextBag.numberingExt = {
        taxEnabled,
        taxInclusive: bool(n.taxInclusive, current.numbering.taxInclusive),
        patientPrefix:
          str(n.patientPrefix, current.numbering.patientPrefix).trim() ||
          DEFAULT_NUMBERING_TAX.patientPrefix,
        appointmentPrefix:
          str(n.appointmentPrefix, current.numbering.appointmentPrefix).trim() ||
          DEFAULT_NUMBERING_TAX.appointmentPrefix,
        expensePrefix:
          str(n.expensePrefix, current.numbering.expensePrefix).trim() ||
          DEFAULT_NUMBERING_TAX.expensePrefix,
        numberDigits: clampNumberDigits(
          n.numberDigits,
          current.numbering.numberDigits
        ),
        nextInvoiceNumber: Math.max(
          1,
          Math.floor(num(n.nextInvoiceNumber, current.numbering.nextInvoiceNumber))
        ),
        nextReceiptNumber: Math.max(
          1,
          Math.floor(num(n.nextReceiptNumber, current.numbering.nextReceiptNumber))
        ),
        nextPatientNumber: Math.max(
          1,
          Math.floor(num(n.nextPatientNumber, current.numbering.nextPatientNumber))
        ),
        nextExpenseNumber: Math.max(
          1,
          Math.floor(num(n.nextExpenseNumber, current.numbering.nextExpenseNumber))
        ),
      };
    }

    if (section === 'printTemplates' || section === 'all') {
      const pt = asRecord(body?.printTemplates ?? body);
      const fmt = str(
        pt.defaultInvoiceFormat,
        current.printTemplates.defaultInvoiceFormat
      );
      const validFormat =
        fmt === 'THERMAL_80' ||
        fmt === 'THERMAL_58' ||
        fmt === 'A4' ||
        fmt === 'A5'
          ? fmt
          : DEFAULT_PRINT_TEMPLATES.defaultInvoiceFormat;

      const font = str(pt.printFontSize, current.printTemplates.printFontSize);
      const validFont =
        font === 'sm' || font === 'md' || font === 'lg' ? font : 'md';

      const rawPaper = str(
        pt.prescriptionPaperSize,
        current.printTemplates.prescriptionPaperSize
      );
      const validPaper = rawPaper === 'A4' ? 'A4' : 'A5';

      const rawPreset = str(
        pt.prescriptionThemePreset,
        current.printTemplates.prescriptionThemePreset
      );
      const validPreset =
        rawPreset === 'teal' ||
        rawPreset === 'navy' ||
        rawPreset === 'emerald' ||
        rawPreset === 'indigo' ||
        rawPreset === 'burgundy' ||
        rawPreset === 'slate' ||
        rawPreset === 'custom'
          ? rawPreset
          : current.printTemplates.prescriptionThemePreset;

      const rawHeaderStyle = str(
        pt.prescriptionHeaderStyle,
        current.printTemplates.prescriptionHeaderStyle
      );
      const validHeaderStyle =
        rawHeaderStyle === 'classic' ||
        rawHeaderStyle === 'minimal' ||
        rawHeaderStyle === 'modern-band'
          ? rawHeaderStyle
          : current.printTemplates.prescriptionHeaderStyle;

      const validPrimaryColor = isValidHexColor(pt.prescriptionPrimaryColor)
        ? pt.prescriptionPrimaryColor.trim()
        : current.printTemplates.prescriptionPrimaryColor;

      const validAccentColor = isValidHexColor(pt.prescriptionAccentColor)
        ? pt.prescriptionAccentColor.trim()
        : current.printTemplates.prescriptionAccentColor;

      nextBag.printConfig = {
        defaultInvoiceFormat: validFormat,
        showLogo: bool(pt.showLogo, current.printTemplates.showLogo),
        showQrCode: bool(pt.showQrCode, current.printTemplates.showQrCode),
        showTaxNumber: bool(pt.showTaxNumber, current.printTemplates.showTaxNumber),
        showAddressPhone: bool(
          pt.showAddressPhone,
          current.printTemplates.showAddressPhone
        ),
        showDoctorName: bool(pt.showDoctorName, current.printTemplates.showDoctorName),
        showPatientFileNumber: bool(
          pt.showPatientFileNumber,
          current.printTemplates.showPatientFileNumber
        ),
        invoiceHeaderNote: str(
          pt.invoiceHeaderNote,
          current.printTemplates.invoiceHeaderNote
        ).trim(),
        invoiceFooterNote: str(
          pt.invoiceFooterNote,
          current.printTemplates.invoiceFooterNote
        ).trim(),
        receiptFooterNote: str(
          pt.receiptFooterNote,
          current.printTemplates.receiptFooterNote
        ).trim(),
        prescriptionHeader: str(
          pt.prescriptionHeader,
          current.printTemplates.prescriptionHeader
        ).trim(),
        prescriptionFooter: str(
          pt.prescriptionFooter,
          current.printTemplates.prescriptionFooter
        ).trim(),
        prescriptionPaperSize: validPaper,
        prescriptionThemePreset: validPreset,
        prescriptionPrimaryColor: validPrimaryColor,
        prescriptionAccentColor: validAccentColor,
        prescriptionHeaderStyle: validHeaderStyle,
        prescriptionShowLogo: bool(
          pt.prescriptionShowLogo,
          current.printTemplates.prescriptionShowLogo
        ),
        prescriptionShowEnglishName: bool(
          pt.prescriptionShowEnglishName,
          current.printTemplates.prescriptionShowEnglishName
        ),
        prescriptionShowAddressPhone: bool(
          pt.prescriptionShowAddressPhone,
          current.printTemplates.prescriptionShowAddressPhone
        ),
        prescriptionShowWorkingHours: bool(
          pt.prescriptionShowWorkingHours,
          current.printTemplates.prescriptionShowWorkingHours
        ),
        prescriptionShowLicense: bool(
          pt.prescriptionShowLicense,
          current.printTemplates.prescriptionShowLicense
        ),
        prescriptionShowDoctorInfo: bool(
          pt.prescriptionShowDoctorInfo,
          current.printTemplates.prescriptionShowDoctorInfo
        ),
        prescriptionShowPatientFile: bool(
          pt.prescriptionShowPatientFile,
          current.printTemplates.prescriptionShowPatientFile
        ),
        prescriptionShowPatientAgeGender: bool(
          pt.prescriptionShowPatientAgeGender,
          current.printTemplates.prescriptionShowPatientAgeGender
        ),
        prescriptionShowPatientPhone: bool(
          pt.prescriptionShowPatientPhone,
          current.printTemplates.prescriptionShowPatientPhone
        ),
        prescriptionShowDate: bool(
          pt.prescriptionShowDate,
          current.printTemplates.prescriptionShowDate
        ),
        prescriptionShowQr: bool(
          pt.prescriptionShowQr,
          current.printTemplates.prescriptionShowQr
        ),
        prescriptionShowComplaint: bool(
          pt.prescriptionShowComplaint,
          current.printTemplates.prescriptionShowComplaint
        ),
        prescriptionShowVitals: bool(
          pt.prescriptionShowVitals,
          current.printTemplates.prescriptionShowVitals
        ),
        prescriptionShowDiagnosis: bool(
          pt.prescriptionShowDiagnosis,
          current.printTemplates.prescriptionShowDiagnosis
        ),
        prescriptionShowLabs: bool(
          pt.prescriptionShowLabs,
          current.printTemplates.prescriptionShowLabs
        ),
        prescriptionShowNotes: bool(
          pt.prescriptionShowNotes,
          current.printTemplates.prescriptionShowNotes
        ),
        prescriptionShowNextVisit: bool(
          pt.prescriptionShowNextVisit,
          current.printTemplates.prescriptionShowNextVisit
        ),
        prescriptionShowSignature: bool(
          pt.prescriptionShowSignature,
          current.printTemplates.prescriptionShowSignature
        ),
        prescriptionIncludeInvoice: bool(
          pt.prescriptionIncludeInvoice,
          current.printTemplates.prescriptionIncludeInvoice
        ),
        prescriptionInvoiceShowItems: bool(
          pt.prescriptionInvoiceShowItems,
          current.printTemplates.prescriptionInvoiceShowItems
        ),
        prescriptionInvoiceShowPaidBalance: bool(
          pt.prescriptionInvoiceShowPaidBalance,
          current.printTemplates.prescriptionInvoiceShowPaidBalance
        ),
        printFontSize: validFont,
      };
    }

    if (section === 'website' || section === 'all') {
      const w = asRecord(body?.website ?? body);
      const imagePairs: [string, string][] = [
        ['heroImageUrl', str(w.heroImageUrl, current.website.heroImageUrl).trim()],
        ['facility1ImageUrl', str(w.facility1ImageUrl, current.website.facility1ImageUrl).trim()],
        ['facility2ImageUrl', str(w.facility2ImageUrl, current.website.facility2ImageUrl).trim()],
        ['bookingImageUrl', str(w.bookingImageUrl, current.website.bookingImageUrl).trim()],
      ];
      for (const [, imgUrl] of imagePairs) {
        if (imgUrl && !isSafeWebsiteImageUrl(imgUrl)) {
          return NextResponse.json(
            { error: 'أحد روابط أو ملفات الصور غير صالح أو يتجاوز الحجم المسموح (1MB)' },
            { status: 400 }
          );
        }
      }

      const extPairs: [string, string][] = [
        ['facebookUrl', str(w.facebookUrl, current.website.facebookUrl).trim()],
        ['instagramUrl', str(w.instagramUrl, current.website.instagramUrl).trim()],
        ['xUrl', str(w.xUrl, current.website.xUrl).trim()],
        ['youtubeUrl', str(w.youtubeUrl, current.website.youtubeUrl).trim()],
        ['tiktokUrl', str(w.tiktokUrl, current.website.tiktokUrl).trim()],
        ['mapUrl', str(w.mapUrl, current.website.mapUrl).trim()],
      ];
      for (const [, extUrl] of extPairs) {
        if (extUrl && !isSafeExternalUrl(extUrl)) {
          return NextResponse.json(
            { error: 'يرجى التأكد أن جميع روابط التواصل الاجتماعي والخريطة تبدأ بـ https:// أو http://' },
            { status: 400 }
          );
        }
      }

      const cleanWhatsapp = str(w.whatsappNumber, current.website.whatsappNumber)
        .replace(/[^\d+]/g, '')
        .slice(0, 20);

      nextBag.websiteConfig = {
        accentColor: isValidHexColor(w.accentColor)
          ? w.accentColor.trim()
          : current.website.accentColor,
        heroKicker: str(w.heroKicker, current.website.heroKicker).trim().slice(0, 140),
        heroTitle:
          str(w.heroTitle, current.website.heroTitle).trim().slice(0, 180) ||
          DEFAULT_WEBSITE_CONFIG.heroTitle,
        heroSubtitle: str(w.heroSubtitle, current.website.heroSubtitle)
          .trim()
          .slice(0, 420),
        heroCtaText:
          str(w.heroCtaText, current.website.heroCtaText).trim().slice(0, 60) ||
          DEFAULT_WEBSITE_CONFIG.heroCtaText,
        heroImageUrl:
          imagePairs[0][1] || DEFAULT_WEBSITE_CONFIG.heroImageUrl,
        facility1Title: str(w.facility1Title, current.website.facility1Title)
          .trim()
          .slice(0, 120),
        facility1Desc: str(w.facility1Desc, current.website.facility1Desc)
          .trim()
          .slice(0, 300),
        facility1ImageUrl:
          imagePairs[1][1] || DEFAULT_WEBSITE_CONFIG.facility1ImageUrl,
        facility2Title: str(w.facility2Title, current.website.facility2Title)
          .trim()
          .slice(0, 120),
        facility2Desc: str(w.facility2Desc, current.website.facility2Desc)
          .trim()
          .slice(0, 300),
        facility2ImageUrl:
          imagePairs[2][1] || DEFAULT_WEBSITE_CONFIG.facility2ImageUrl,
        bookingTitle: str(w.bookingTitle, current.website.bookingTitle)
          .trim()
          .slice(0, 140),
        bookingSubtitle: str(w.bookingSubtitle, current.website.bookingSubtitle)
          .trim()
          .slice(0, 360),
        bookingImageUrl:
          imagePairs[3][1] || DEFAULT_WEBSITE_CONFIG.bookingImageUrl,
        footerNote: str(w.footerNote, current.website.footerNote)
          .trim()
          .slice(0, 280),
        whatsappNumber: cleanWhatsapp,
        showWhatsappFloat: bool(
          w.showWhatsappFloat,
          current.website.showWhatsappFloat
        ),
        facebookUrl: extPairs[0][1],
        instagramUrl: extPairs[1][1],
        xUrl: extPairs[2][1],
        youtubeUrl: extPairs[3][1],
        tiktokUrl: extPairs[4][1],
        mapUrl: extPairs[5][1],
        showStatsStrip: bool(w.showStatsStrip, current.website.showStatsStrip),
        showSpecialtiesSection: bool(
          w.showSpecialtiesSection,
          current.website.showSpecialtiesSection
        ),
        showServicesSection: bool(
          w.showServicesSection,
          current.website.showServicesSection
        ),
        showServicePrices: bool(
          w.showServicePrices,
          current.website.showServicePrices
        ),
        showDoctorsSection: bool(
          w.showDoctorsSection,
          current.website.showDoctorsSection
        ),
        showTestimonialsSection: bool(
          w.showTestimonialsSection,
          current.website.showTestimonialsSection
        ),
        showBookingSection: bool(
          w.showBookingSection,
          current.website.showBookingSection
        ),
        testimonials:
          w.testimonials !== undefined
            ? sanitizeTestimonials(w.testimonials)
            : current.website.testimonials,
      };
    }

    const now = new Date();
    let savedRow;
    if (existing) {
      const [updated] = await db
        .update(centerSettings)
        .set({
          centerName: nextCenterName,
          logoUrl: nextLogoUrl,
          phone: nextPhone,
          address: nextAddress,
          taxNumber: nextTaxNumber,
          currency: nextCurrency,
          defaultTaxRate: nextTaxRate,
          invoicePrefix: nextInvoicePrefix,
          receiptPrefix: nextReceiptPrefix,
          printTemplates: nextBag,
          updatedAt: now,
        })
        .where(eq(centerSettings.id, 'default'))
        .returning();
      savedRow = updated;
    } else {
      const [inserted] = await db
        .insert(centerSettings)
        .values({
          id: 'default',
          centerName: nextCenterName || DEFAULT_CENTER_PROFILE.centerName,
          logoUrl: nextLogoUrl,
          phone: nextPhone,
          address: nextAddress,
          taxNumber: nextTaxNumber,
          currency: nextCurrency,
          defaultTaxRate: nextTaxRate,
          invoicePrefix: nextInvoicePrefix,
          receiptPrefix: nextReceiptPrefix,
          printTemplates: nextBag,
          updatedAt: now,
        })
        .returning();
      savedRow = inserted;
    }

    await logAudit({
      userId: auth.dbUser.id,
      action: `UPDATE_CENTER_SETTINGS_${section.toUpperCase()}`,
      entity: 'center_settings',
      entityId: 'default',
      oldData: {
        centerName: existing?.centerName ?? null,
        currency: existing?.currency ?? null,
        defaultTaxRate: existing?.defaultTaxRate ?? null,
        invoicePrefix: existing?.invoicePrefix ?? null,
      },
      newData: {
        section,
        centerName: savedRow.centerName,
        currency: savedRow.currency,
        defaultTaxRate: savedRow.defaultTaxRate,
        invoicePrefix: savedRow.invoicePrefix,
      },
    });

    revalidatePath('/', 'layout');
    revalidatePath('/manifest.webmanifest');
    revalidatePath('/dashboard', 'layout');
    revalidatePath('/dashboard/settings/website');
    revalidatePath('/dashboard/settings/center-profile');
    revalidatePath('/dashboard/settings/numbering-tax');
    revalidatePath('/dashboard/settings/print-templates');
    revalidatePath('/dashboard/settings/audit-log');
    revalidatePath('/dashboard/settings/monitoring-log');

    return NextResponse.json({
      success: true,
      settings: extractUnifiedSettings(savedRow),
    });
  } catch (error) {
    console.error('PUT /api/settings/center error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ إعدادات المركز' },
      { status: 500 }
    );
  }
}
