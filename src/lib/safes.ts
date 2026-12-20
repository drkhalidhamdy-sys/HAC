export type SafeTypeCode =
  | 'CASH'
  | 'INSTAPAY'
  | 'VISA'
  | 'WALLET'
  | 'BANK'
  | 'OWNER'
  | 'STORE';

export interface SafeTypeDefinition {
  value: SafeTypeCode;
  label: string;
  description: string;
}

export const SAFE_TYPES: SafeTypeDefinition[] = [
  { value: 'CASH', label: 'نقدية', description: 'خزنة نقدية فعلية بالدرج أو الفرع' },
  { value: 'INSTAPAY', label: 'إنستاباي', description: 'تحويلات إنستاباي الفورية' },
  { value: 'VISA', label: 'فيزا', description: 'ماكينة نقاط البيع POS والبطاقات البنكية' },
  { value: 'WALLET', label: 'محفظة إلكترونية', description: 'فودافون كاش أو المحافظ الإلكترونية' },
  { value: 'BANK', label: 'حساب بنكي', description: 'حساب بنكي جاري للمركز' },
  { value: 'OWNER', label: 'المالك', description: 'عهدة أو خزنة خاصة بالمالك' },
  { value: 'STORE', label: 'خزينة المخزن', description: 'خزنة مستقلة خاصة بحسابات ومشتريات وتوريدات المخزن' },
];

const SAFE_TYPE_SET = new Set<string>(SAFE_TYPES.map((t) => t.value));

export function normalizeSafeType(raw?: string | null): SafeTypeCode {
  if (raw && SAFE_TYPE_SET.has(raw)) {
    return raw as SafeTypeCode;
  }
  return 'CASH';
}

export function isStoreSafe(safe?: { type?: string | null } | null): boolean {
  return safe?.type === 'STORE';
}

export function getSafeTypeLabel(raw?: string | null): string {
  const code = normalizeSafeType(raw);
  return SAFE_TYPES.find((t) => t.value === code)?.label || 'نقدية';
}

export const SAFE_TX_TYPE_META: Record<
  string,
  { label: string; isInflow: boolean }
> = {
  INCOME: { label: 'تحصيل / إيداع', isInflow: true },
  EXTERNAL_DEPOSIT: { label: 'إيداع خارجي', isInflow: true },
  OPENING_BALANCE: { label: 'رصيد افتتاحي', isInflow: true },
  TRANSFER_IN: { label: 'تحويل وارد', isInflow: true },
  EXPENSE: { label: 'مصروف', isInflow: false },
  REFUND: { label: 'مرتجع', isInflow: false },
  TRANSFER_OUT: { label: 'تحويل صادر', isInflow: false },
};

export function getSafeTxMeta(type?: string | null): {
  label: string;
  isInflow: boolean;
} {
  if (!type) return { label: 'حركة مالية', isInflow: true };
  return (
    SAFE_TX_TYPE_META[type] || {
      label: type,
      isInflow: type.includes('IN') || type === 'INCOME',
    }
  );
}

export function formatEGP(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  const safeNum = Number.isFinite(num) ? num : 0;
  return `EGP ${safeNum.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export type TransferKind = 'DEBT' | 'EXPENSE' | 'INTERNAL';

export const TRANSFER_KINDS: {
  value: TransferKind;
  label: string;
  hint: string;
}[] = [
  {
    value: 'DEBT',
    label: 'مديونية',
    hint: 'يُسجَّل كتحويل مديونية بين الخزائن ولا يُحتسب ضمن المصروفات التشغيلية.',
  },
  {
    value: 'EXPENSE',
    label: 'مصروف',
    hint: 'يُحوَّل للخزنة المستلمة ويُسجَّل تلقائياً كسند مصروف في سجل المصروفات.',
  },
  {
    value: 'INTERNAL',
    label: 'تحويل عادي',
    hint: 'ترحيل رصيد مباشر بين الخزائن بدون تسجيل مديونية أو مصروف.',
  },
];

export function normalizeTransferKind(raw?: string | null): TransferKind {
  if (raw === 'DEBT' || raw === 'EXPENSE' || raw === 'INTERNAL') {
    return raw;
  }
  return 'DEBT';
}

export function getTransferKindLabel(kind?: string | null): string {
  return (
    TRANSFER_KINDS.find((k) => k.value === normalizeTransferKind(kind))?.label ||
    'مديونية'
  );
}

