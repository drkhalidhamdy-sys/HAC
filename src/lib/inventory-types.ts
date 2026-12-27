export const INVENTORY_CATEGORIES = [
  'مستلزمات استهلاكية',
  'مستلزمات حقن',
  'أدوية وعلاجات',
  'غيار وجراحة',
  'أشعة وسونار',
  'مستلزمات أسنان',
  'مستلزمات تحاليل ومعمل',
  'تطهير وتعقيم',
  'أدوات مكتبية وتشغيلية',
  'أخرى',
] as const;

export const INVENTORY_UNITS = [
  'علبة',
  'قطعة',
  'عبوة',
  'شريط',
  'زجاجة',
  'أمبول',
  'لتر',
  'كرتونة',
  'رول',
  'كيس',
] as const;

export const SUPPLIER_CATEGORIES = [
  'مستلزمات طبية',
  'أدوية ومستحضرات',
  'مستلزمات أسنان',
  'أشعة وتحاليل',
  'تطهير وتعقيم',
  'أجهزة وصيانة',
  'توريدات عامة',
] as const;

export interface InventoryItemRecord {
  id: string;
  name: string;
  sku: string | null;
  category: string;
  barcode: string | null;
  unit: string;
  minStockAlert: number;
  mainStockQty: number;
  unitCost: number;
  expiryDate: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InventorySupplierRecord {
  id: string;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  taxNumber: string | null;
  category: string;
  rating: number;
  paymentTerms: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  invoiceCount?: number;
  totalPurchased?: number;
}

export interface InventoryInvoiceLine {
  itemId: string;
  itemName: string;
  sku?: string | null;
  unit: string;
  qty: number;
  unitCost: number;
  totalCost: number;
}

export interface InventoryInvoiceRecord {
  id: string;
  invoiceNumber: string;
  type: 'PURCHASE' | 'RETURN';
  supplierId: string | null;
  supplierName: string;
  invoiceDate: string;
  dueDate: string | null;
  status: 'POSTED' | 'CANCELLED';
  paymentStatus: 'PAID' | 'PARTIAL' | 'UNPAID';
  totalAmount: number;
  paidAmount: number;
  itemsJson: InventoryInvoiceLine[];
  notes: string | null;
  createdById: string | null;
  createdAt: string;
}

export interface PurchaseOrderLine {
  itemId: string;
  itemName: string;
  unit: string;
  requestedQty: number;
  estimatedUnitCost: number;
  estimatedTotal: number;
}

export interface PurchaseOrderRecord {
  id: string;
  orderNumber: string;
  supplierId: string | null;
  supplierName: string | null;
  status: 'PENDING' | 'APPROVED' | 'ORDERED' | 'RECEIVED' | 'REJECTED';
  priority: 'NORMAL' | 'URGENT';
  expectedDate: string | null;
  totalEstimated: number;
  itemsJson: PurchaseOrderLine[];
  notes: string | null;
  requestedById: string | null;
  approvedById: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryCustodyRecord {
  id: string;
  itemId: string;
  itemName: string;
  quantity: number;
  unit: string;
  recipientType: 'CLINIC' | 'EMPLOYEE';
  recipientName: string;
  departmentName: string | null;
  status: 'ACTIVE' | 'RETURNED' | 'CONSUMED';
  issuedById: string | null;
  issuedAt: string;
  returnedAt: string | null;
  notes: string | null;
}

export interface InventoryMovementRecord {
  id: string;
  itemId: string;
  itemName: string;
  movementType: string;
  quantityDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  unitCost: number;
  referenceType: string | null;
  referenceId: string | null;
  notes: string | null;
  createdById: string | null;
  createdAt: string;
}

export interface DoctorDisbursementLine {
  itemId: string;
  itemName: string;
  sku?: string | null;
  unit: string;
  qty: number;
  baseUnitCost?: number;
  baseTotalCost?: number;
  unitCost: number;
  totalCost: number;
}

export interface DoctorDisbursementRecord {
  id: string;
  voucherNumber: string;
  doctorId: string;
  doctorName: string;
  specialtyName: string | null;
  disbursedDate: string;
  itemsJson: DoctorDisbursementLine[];
  totalCost: number;
  doctorSharePercent: number;
  storeSharePercent: number;
  doctorShareAmount: number;
  storeShareAmount: number;
  ledgerEntryId: string | null;
  centerSettlementStatus?: 'PENDING' | 'SETTLED' | 'NOT_APPLICABLE' | 'CANCELLED' | string;
  centerSourceSafeId?: string | null;
  centerSourceSafeName?: string | null;
  storeSafeId?: string | null;
  storeTransferRef?: string | null;
  centerExpenseId?: string | null;
  storeSettledAmount?: number | null;
  storeSettledAt?: string | null;
  status: 'POSTED' | 'CANCELLED';
  notes: string | null;
  createdById: string | null;
  createdAt: string;
}

export interface ExternalSaleLine {
  itemId: string;
  itemName: string;
  sku?: string | null;
  unit: string;
  qty: number;
  baseUnitCost: number;
  baseTotalCost: number;
  unitPrice: number;
  totalPrice: number;
}

export interface ExternalSaleRecord {
  id: string;
  invoiceNumber: string;
  customerName: string;
  customerPhone: string | null;
  customerAddress: string | null;
  saleDate: string;
  itemsJson: ExternalSaleLine[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  totalCost: number;
  paidAmount: number;
  paymentStatus: 'PAID' | 'PARTIAL' | 'UNPAID';
  paymentMethod: 'CASH' | 'TRANSFER' | 'CARD' | 'DEFERRED' | string;
  targetSafeId: string | null;
  targetSafeName?: string | null;
  status: 'POSTED' | 'CANCELLED';
  notes: string | null;
  createdById: string | null;
  createdAt: string;
}

export const EXTERNAL_SALE_PAYMENT_METHODS: {
  id: 'CASH' | 'TRANSFER' | 'CARD' | 'DEFERRED';
  label: string;
}[] = [
  { id: 'CASH', label: 'نقدي (كاش)' },
  { id: 'TRANSFER', label: 'تحويل بنكي / إنستا باي' },
  { id: 'CARD', label: 'بطاقة بنكية' },
  { id: 'DEFERRED', label: 'آجل (غير مدفوع حالياً)' },
];

export const EXTERNAL_SALE_PAYMENT_STATUS_META: Record<
  ExternalSaleRecord['paymentStatus'],
  { label: string; className: string }
> = {
  PAID: { label: 'مدفوعة بالكامل', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  PARTIAL: { label: 'مدفوعة جزئياً', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  UNPAID: { label: 'آجل (غير مسددة)', className: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export interface DoctorOptionRecord {
  id: string;
  fullName: string;
  specialtyName: string | null;
}

export interface SafeOptionRecord {
  id: string;
  name: string;
  type: string;
  currentBalance: number;
}

export const STORE_SUPPLY_EXPENSE_CATEGORY = 'توريد مستلزمات للمخزن';
export const LEGACY_STORE_SUPPLY_EXPENSE_CATEGORY = 'توريد مستلزمات للمخزن (حصة المركز)';
export const STORE_SUPPLY_TAG_PREFIX = '[STORE_SUPPLY_TRANSFER:';

export function formatDoctorPrefix(name: string | null | undefined): string {
  const clean = String(name || '')
    .trim()
    .replace(/^(?:د\.?\s*)+/, '')
    .trim();
  return clean ? `د. ${clean}` : 'الطبيب';
}

export function formatCompactTreasuryNote(raw: string | null | undefined): string {
  const text = String(raw || '')
    .trim()
    .replace(/د\.\s*د\.\s*/g, 'د. ');
  if (!text) return '—';

  // Condense legacy verbose store-supply transfer notes for clean display
  if (text.startsWith('توريد كامل فاتورة مستلزمات')) {
    const isOut = text.includes('لخزينة المخزن');
    const safeMatch = text.match(/من\s+(.+?)\s*\(/);
    const docMatch = text.match(/—\s*د\.?\s*([^\[\—(]+)/);
    const centerPctMatch = text.match(/حصة المركز\s*(\d+(?:\.\d+)?)%/);
    const docPctMatch = text.match(/حصة الطبيب\s*(\d+(?:\.\d+)?)%/);

    const docLabel = docMatch ? formatDoctorPrefix(docMatch[1]) : '';
    const direction = isOut
      ? 'للمخزن'
      : safeMatch?.[1]
        ? `من ${safeMatch[1].trim()}`
        : 'للمخزن';

    const pctParts: string[] = [];
    if (centerPctMatch?.[1] && Number(centerPctMatch[1]) > 0) {
      pctParts.push(`مركز ${centerPctMatch[1]}%`);
    }
    if (docPctMatch?.[1] && Number(docPctMatch[1]) > 0) {
      pctParts.push(`طبيب ${docPctMatch[1]}%`);
    }
    const pctText = pctParts.length > 0 ? ` (${pctParts.join(' / ')})` : '';

    return `مستلزمات ${docLabel ? `${docLabel} ` : ''}— ${direction}${pctText}`
      .replace(/\s+/g, ' ')
      .trim();
  }

  return text;
}

export function isStoreSupplyTransferExpense(
  description: string | null | undefined,
  categoryName?: string | null | undefined
): boolean {
  const desc = String(description || '');
  const cat = String(categoryName || '').trim();
  return (
    desc.includes(STORE_SUPPLY_TAG_PREFIX) ||
    cat === STORE_SUPPLY_EXPENSE_CATEGORY ||
    cat === LEGACY_STORE_SUPPLY_EXPENSE_CATEGORY
  );
}

export function parseStoreSupplyTransferMeta(
  description: string | null | undefined
): {
  isStoreSupply: boolean;
  voucherNumber: string | null;
  sourceSafeName: string | null;
  doctorName: string | null;
  storePct: string | null;
  centerAmount: number | null;
  doctorAmount: number | null;
  cleanText: string;
} {
  const raw = String(description || '').trim();
  const match = raw.match(/^\[STORE_SUPPLY_TRANSFER:([^\]]+)\]\s*(.*)$/);
  if (!match) {
    return {
      isStoreSupply: false,
      voucherNumber: null,
      sourceSafeName: null,
      doctorName: null,
      storePct: null,
      centerAmount: null,
      doctorAmount: null,
      cleanText: raw,
    };
  }
  const parts = match[1].split('|');
  const voucherNumber = parts[0]?.trim() || null;
  let sourceSafeName: string | null = null;
  let doctorName: string | null = null;
  let storePct: string | null = null;
  let centerAmount: number | null = null;
  let doctorAmount: number | null = null;
  for (const part of parts.slice(1)) {
    if (part.startsWith('SAFE:')) sourceSafeName = part.slice(5).trim() || null;
    else if (part.startsWith('DOC:')) doctorName = part.slice(4).trim() || null;
    else if (part.startsWith('PCT:')) storePct = part.slice(4).trim() || null;
    else if (part.startsWith('CENTER:')) {
      const n = Number(part.slice(7).trim());
      if (Number.isFinite(n)) centerAmount = n;
    } else if (part.startsWith('DOCAMT:')) {
      const n = Number(part.slice(7).trim());
      if (Number.isFinite(n)) doctorAmount = n;
    }
  }
  return {
    isStoreSupply: true,
    voucherNumber,
    sourceSafeName,
    doctorName,
    storePct,
    centerAmount,
    doctorAmount,
    cleanText: match[2]?.trim() || raw,
  };
}

export const MOVEMENT_TYPE_META: Record<
  string,
  { label: string; tone: 'emerald' | 'rose' | 'sky' | 'amber' | 'slate' }
> = {
  OPENING: { label: 'رصيد افتتاحي', tone: 'sky' },
  PURCHASE_IN: { label: 'وارد مشتريات', tone: 'emerald' },
  RETURN_OUT: { label: 'مرتجع لمورد', tone: 'rose' },
  CUSTODY_OUT: { label: 'صرف عهدة', tone: 'amber' },
  CUSTODY_RETURN: { label: 'مرتجع عهدة', tone: 'emerald' },
  DOCTOR_OUT: { label: 'صرف مستلزمات لطبيب', tone: 'amber' },
  DOCTOR_RETURN: { label: 'إلغاء/مرتجع صرف طبيب', tone: 'emerald' },
  EXTERNAL_SALE_OUT: { label: 'فاتورة بيع خارجي', tone: 'sky' },
  EXTERNAL_SALE_RETURN: { label: 'إلغاء فاتورة بيع خارجي', tone: 'emerald' },
  STOCKTAKE_ADJUST: { label: 'تسوية جرد', tone: 'sky' },
  MANUAL_IN: { label: 'إضافة يدوية', tone: 'emerald' },
  MANUAL_OUT: { label: 'صرف يدوي', tone: 'rose' },
};

export const PO_STATUS_META: Record<
  PurchaseOrderRecord['status'],
  { label: string; className: string }
> = {
  PENDING: { label: 'بانتظار الاعتماد', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  APPROVED: { label: 'معتمد', className: 'bg-sky-50 text-sky-700 border-sky-200' },
  ORDERED: { label: 'تم الطلب من المورد', className: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  RECEIVED: { label: 'تم الاستلام بالمخزن', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  REJECTED: { label: 'مرفوض', className: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export const CUSTODY_STATUS_META: Record<
  InventoryCustodyRecord['status'],
  { label: string; className: string }
> = {
  ACTIVE: { label: 'عهدة قائمة', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  RETURNED: { label: 'تم الاسترداد', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  CONSUMED: { label: 'تم الاستهلاك', className: 'bg-slate-100 text-slate-600 border-slate-200' },
};

export function formatUtcDate(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '—';
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatUtcDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '—';
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

export function formatCurrency(amount: number): string {
  return Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function csvSafeCell(value: unknown): string {
  const raw = String(value ?? '');
  const guarded = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${guarded.replace(/"/g, '""')}"`;
}
