export type ModalActionType =
  | "patient"
  | "employee"
  | "invoice"
  | "appointment"
  | "expense"
  | null;

export const MODAL_QUICK_ACTION_OPTIONS: {
  actionType: Exclude<ModalActionType, null>;
  label: string;
  href: string;
}[] = [
  {
    actionType: "patient",
    label: "نافذة منبثقة: مريض جديد",
    href: "/dashboard/patients?modal=patient",
  },
  {
    actionType: "appointment",
    label: "نافذة منبثقة: كشف جديد / حجز موعد",
    href: "/dashboard/appointments?modal=appointment",
  },
  {
    actionType: "invoice",
    label: "نافذة منبثقة: فاتورة جديدة",
    href: "/dashboard/invoices?modal=invoice",
  },
  {
    actionType: "expense",
    label: "نافذة منبثقة: تسجيل مصروف",
    href: "/dashboard/invoices/expenses?modal=expense",
  },
  {
    actionType: "employee",
    label: "نافذة منبثقة: إضافة موظف جديد",
    href: "/dashboard/hr/employees?modal=employee",
  },
];

export function resolveQuickActionModal(
  href?: string,
  label?: string
): ModalActionType {
  const h = (href || "").trim().toLowerCase();
  const l = (label || "").trim();

  // 1. Explicit modal directives in href
  if (h.includes("modal=invoice") || h === "#modal:invoice") return "invoice";
  if (h.includes("modal=patient") || h === "#modal:patient") return "patient";
  if (h.includes("modal=appointment") || h === "#modal:appointment")
    return "appointment";
  if (h.includes("modal=expense") || h === "#modal:expense") return "expense";
  if (h.includes("modal=employee") || h === "#modal:employee")
    return "employee";

  // 2. Skip dedicated pages that are NOT simple modal forms (e.g. doctor-expenses split calculator)
  if (h.includes("/doctor-expenses")) return null;

  // 3. Match by Arabic action button label so existing & custom buttons open the modal directly
  if (
    l.includes("فاتورة جديدة") ||
    l.includes("إنشاء فاتورة") ||
    l.includes("إصدار فاتورة")
  ) {
    return "invoice";
  }
  if (
    l.includes("مريض جديد") ||
    l.includes("إضافة مريض") ||
    l.includes("تسجيل مريض")
  ) {
    return "patient";
  }
  if (
    l.includes("كشف جديد") ||
    l.includes("حجز موعد") ||
    l.includes("موعد جديد") ||
    l.includes("حجز كشف")
  ) {
    return "appointment";
  }
  if (
    (l.includes("تسجيل مصروف") ||
      l.includes("مصروف جديد") ||
      l.includes("إضافة مصروف")) &&
    !l.includes("طبيب")
  ) {
    return "expense";
  }
  if (l.includes("إضافة موظف") || l.includes("موظف جديد")) {
    return "employee";
  }

  return null;
}
