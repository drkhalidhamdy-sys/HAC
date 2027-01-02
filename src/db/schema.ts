import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// ============================================================================
// 1. USERS, SETTINGS, AUDIT & DEPARTMENTS
// ============================================================================

export const users = pgTable('users', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  uid: text('uid').unique(),
  username: text('username').unique(),
  email: text('email'),
  passwordHash: text('password_hash').notNull().default(''),
  fullName: text('full_name').notNull(),
  systemSignature: text('system_signature'),
  phone: text('phone'),
  role: text('role').notNull().default('RECEPTIONIST'),
  jobTitle: text('job_title'),
  department: text('department'),
  biometricId: text('biometric_id'),
  baseSalary: doublePrecision('base_salary').default(0),
  permissions: jsonb('permissions'),
  dashboardWidgets: jsonb('dashboard_widgets'),
  quickActions: jsonb('quick_actions'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const centerSettings = pgTable('center_settings', {
  id: text('id').primaryKey().default('default'),
  centerName: text('center_name').notNull(),
  logoUrl: text('logo_url'),
  phone: text('phone'),
  address: text('address'),
  taxNumber: text('tax_number'),
  currency: text('currency').notNull().default('EGP'),
  defaultTaxRate: doublePrecision('default_tax_rate').notNull().default(0),
  invoicePrefix: text('invoice_prefix').notNull().default('INV-'),
  receiptPrefix: text('receipt_prefix').notNull().default('REC-'),
  printTemplates: jsonb('print_templates'),
  accountingLockDate: text('accounting_lock_date'),
  autoLockOnDailyClosing: boolean('auto_lock_on_daily_closing').notNull().default(true),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const auditLogs = pgTable('audit_logs', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: text('entity_id').notNull(),
  oldData: jsonb('old_data'),
  newData: jsonb('new_data'),
  ipAddress: text('ip_address'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const deletedLogs = pgTable('deleted_logs', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  entity: text('entity').notNull(),
  entityId: text('entity_id').notNull(),
  snapshot: jsonb('snapshot').notNull(),
  reason: text('reason'),
  deletedAt: timestamp('deleted_at').notNull().defaultNow(),
});

export const departments = pgTable('departments', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  managerName: text('manager_name'),
  description: text('description'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// ============================================================================
// 2. SPECIALTIES, ROOMS, SERVICES & DOCTORS
// ============================================================================

export const specialties = pgTable('specialties', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull().unique(),
  description: text('description'),
  isDental: boolean('is_dental').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
});

export const clinicRooms = pgTable('clinic_rooms', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  roomNumber: text('room_number'),
  floor: text('floor'),
  specialtyId: text('specialty_id').references(() => specialties.id),
  status: text('status').notNull().default('AVAILABLE'),
  notes: text('notes'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const services = pgTable('services', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  code: text('code').unique(),
  price: doublePrecision('price').notNull().default(0),
  type: text('type').default('CONSULTATION'),
  specialtyId: text('specialty_id')
    .notNull()
    .references(() => specialties.id),
  isPackage: boolean('is_package').notNull().default(false),
  sessionsCount: integer('sessions_count').notNull().default(1),
  isActive: boolean('is_active').notNull().default(true),
});

export const packagesOffers = pgTable('packages_offers', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  code: text('code').unique(),
  kind: text('kind').notNull().default('PACKAGE'), // PACKAGE | OFFER
  specialtyId: text('specialty_id')
    .notNull()
    .references(() => specialties.id),
  serviceId: text('service_id').references(() => services.id),
  originalPrice: doublePrecision('original_price').notNull().default(0),
  finalPrice: doublePrecision('final_price').notNull().default(0),
  discountPercent: doublePrecision('discount_percent').notNull().default(0),
  sessionsCount: integer('sessions_count').notNull().default(1),
  validityDays: integer('validity_days'),
  startDate: timestamp('start_date'),
  endDate: timestamp('end_date'),
  includedServices: jsonb('included_services').default([]),
  description: text('description'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const doctors = pgTable('doctors', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text('user_id')
    .unique()
    .references(() => users.id),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull().default(''),
  specialtyId: text('specialty_id')
    .notNull()
    .references(() => specialties.id),
  licenseNumber: text('license_number'),
  licenseExpiry: timestamp('license_expiry'),
  deductConsumables: boolean('deduct_consumables').notNull().default(false),
  workSchedule: jsonb('work_schedule'),
  isActive: boolean('is_active').notNull().default(true),
});

export const doctorServiceRates = pgTable('doctor_service_rates', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  doctorId: text('doctor_id')
    .notNull()
    .references(() => doctors.id),
  serviceId: text('service_id')
    .notNull()
    .references(() => services.id),
  commissionType: text('commission_type').notNull().default('PERCENTAGE'),
  commissionValue: doublePrecision('commission_value').notNull().default(0),
});

export const doctorLedgers = pgTable('doctor_ledgers', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  doctorId: text('doctor_id')
    .notNull()
    .references(() => doctors.id),
  invoiceId: text('invoice_id'),
  type: text('type').notNull(),
  amount: doublePrecision('amount').notNull().default(0),
  notes: text('notes'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// ============================================================================
// 3. PATIENTS, APPOINTMENTS & EMR CONSULTATIONS
// ============================================================================

export const patients = pgTable('patients', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  fileNumber: text('file_number').notNull().unique(),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  gender: text('gender'),
  birthDate: timestamp('birth_date'),
  nationalId: text('national_id'),
  address: text('address'),
  allergies: text('allergies'),
  chronicDiseases: text('chronic_diseases'),
  generalMedicalProfile: jsonb('general_medical_profile'),
  leadSource: text('lead_source'),
  loyaltyPoints: integer('loyalty_points').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const appointments = pgTable('appointments', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  patientId: text('patient_id')
    .notNull()
    .references(() => patients.id),
  doctorId: text('doctor_id')
    .notNull()
    .references(() => doctors.id),
  specialtyId: text('specialty_id')
    .notNull()
    .references(() => specialties.id),
  roomId: text('room_id').references(() => clinicRooms.id),
  appointmentDate: timestamp('appointment_date').notNull().defaultNow(),
  timeSlot: text('time_slot').notNull().default('09:00'),
  type: text('type').notNull().default('EXAMINATION'),
  status: text('status').notNull().default('SCHEDULED'),
  notes: text('notes'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const consultations = pgTable('consultations', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  appointmentId: text('appointment_id').unique(),
  patientId: text('patient_id').notNull(),
  doctorId: text('doctor_id'),
  specialtyId: text('specialty_id').references(() => specialties.id),
  vitals: text('vitals'),
  complaint: text('complaint'),
  diagnosis: text('diagnosis'),
  prescription: text('prescription'),
  specialtyData: jsonb('specialty_data'),
  notes: text('notes'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// ============================================================================
// 4. SAFES, INVOICES, PAYMENTS, REFUNDS & EXPENSES
// ============================================================================

export const safes = pgTable('safes', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull().unique(),
  type: text('type').notNull().default('CASH'),
  currentBalance: doublePrecision('current_balance').notNull().default(0),
  isLinkedToAccounts: boolean('is_linked_to_accounts').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  notes: text('notes'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const liquidityAccounts = pgTable('liquidity_accounts', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull().unique(),
  description: text('description'),
  isActive: boolean('is_active').notNull().default(true),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const liquidityAccountSafes = pgTable('liquidity_account_safes', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  accountId: text('account_id')
    .notNull()
    .references(() => liquidityAccounts.id, { onDelete: 'cascade' }),
  safeId: text('safe_id')
    .notNull()
    .references(() => safes.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const paymentMethods = pgTable('payment_methods', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull().unique(),
  isActive: boolean('is_active').notNull().default(true),
});

export const invoices = pgTable('invoices', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  invoiceNumber: text('invoice_number').notNull().unique(),
  patientId: text('patient_id')
    .notNull()
    .references(() => patients.id),
  doctorId: text('doctor_id').references(() => doctors.id),
  specialtyId: text('specialty_id').references(() => specialties.id),
  appointmentId: text('appointment_id')
    .unique()
    .references(() => appointments.id),
  createdById: text('created_by_id').references(() => users.id),
  subtotal: doublePrecision('subtotal').notNull().default(0),
  discount: doublePrecision('discount').notNull().default(0),
  tax: doublePrecision('tax').notNull().default(0),
  totalAmount: doublePrecision('total_amount').notNull().default(0),
  paidAmount: doublePrecision('paid_amount').notNull().default(0),
  status: text('status').notNull().default('NEW'),
  notes: text('notes'),
  isLocked: boolean('is_locked').notNull().default(true),
  invoiceDate: timestamp('invoice_date'),
  isRetroactive: boolean('is_retroactive').notNull().default(false),
  retroactiveRequestId: text('retroactive_request_id'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const invoiceItems = pgTable('invoice_items', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  invoiceId: text('invoice_id')
    .notNull()
    .references(() => invoices.id),
  serviceId: text('service_id')
    .notNull()
    .references(() => services.id),
  quantity: integer('quantity').notNull().default(1),
  unitPrice: doublePrecision('unit_price').notNull().default(0),
  totalPrice: doublePrecision('total_price').notNull().default(0),
});

export const payments = pgTable('payments', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  receiptNumber: text('receipt_number').notNull().unique(),
  invoiceId: text('invoice_id')
    .notNull()
    .references(() => invoices.id),
  safeId: text('safe_id')
    .notNull()
    .references(() => safes.id),
  paymentMethodId: text('payment_method_id')
    .notNull()
    .references(() => paymentMethods.id),
  amount: doublePrecision('amount').notNull().default(0),
  paidAt: timestamp('paid_at').notNull().defaultNow(),
});

export const refunds = pgTable('refunds', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  invoiceId: text('invoice_id')
    .notNull()
    .references(() => invoices.id),
  paymentId: text('payment_id').references(() => payments.id),
  safeId: text('safe_id')
    .notNull()
    .references(() => safes.id),
  approvedBy: text('approved_by')
    .notNull()
    .references(() => users.id),
  amount: doublePrecision('amount').notNull().default(0),
  reason: text('reason').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const expenseCategories = pgTable('expense_categories', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  parentId: text('parent_id'),
  isActive: boolean('is_active').notNull().default(true),
});

export const expenses = pgTable('expenses', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  voucherNo: text('voucher_no')
    .notNull()
    .unique()
    .$defaultFn(() => `EXP-${String(Date.now()).slice(-6)}`),
  categoryId: text('category_id')
    .notNull()
    .references(() => expenseCategories.id),
  safeId: text('safe_id').references(() => safes.id),
  amount: doublePrecision('amount').notNull().default(0),
  description: text('description'),
  expenseDate: timestamp('expense_date').notNull().defaultNow(),
  isRetroactive: boolean('is_retroactive').notNull().default(false),
  retroactiveRequestId: text('retroactive_request_id'),
  recordedById: text('recorded_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const specialExpenseTypes = pgTable('special_expense_types', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull().unique(),
  kind: text('kind').notNull().default('SHARED_SPLIT'), // SHARED_SPLIT | EMPLOYEE_ADVANCE | DOCTOR_PAYOUT
  centerSharePercent: doublePrecision('center_share_percent').notNull().default(50),
  doctorSharePercent: doublePrecision('doctor_share_percent').notNull().default(50),
  isSystem: boolean('is_system').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  notes: text('notes'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const safeTransactions = pgTable('safe_transactions', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  safeId: text('safe_id')
    .notNull()
    .references(() => safes.id),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  type: text('type').notNull(),
  amount: doublePrecision('amount').notNull().default(0),
  balanceBefore: doublePrecision('balance_before').notNull().default(0),
  balanceAfter: doublePrecision('balance_after').notNull().default(0),
  referenceId: text('reference_id'),
  notes: text('notes'),
  isRegistered: boolean('is_registered').notNull().default(false),
  registeredAt: timestamp('registered_at'),
  registeredById: text('registered_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const safeClosings = pgTable('safe_closings', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  safeId: text('safe_id')
    .notNull()
    .references(() => safes.id),
  closingDate: timestamp('closing_date').notNull(),
  expectedBalance: doublePrecision('expected_balance').notNull().default(0),
  actualBalance: doublePrecision('actual_balance').notNull().default(0),
  difference: doublePrecision('difference').notNull().default(0),
  isClosed: boolean('is_closed').notNull().default(true),
  closedById: text('closed_by_id')
    .notNull()
    .references(() => users.id),
  reopenedById: text('reopened_by_id').references(() => users.id),
  reopenedAt: timestamp('reopened_at'),
});

export const shiftClosings = pgTable('shift_closings', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  safeId: text('safe_id'),
  totalIncome: doublePrecision('total_income').notNull().default(0),
  totalExpenses: doublePrecision('total_expenses').notNull().default(0),
  totalRefunds: doublePrecision('total_refunds').notNull().default(0),
  netBalance: doublePrecision('net_balance').notNull().default(0),
  actualCash: doublePrecision('actual_cash').notNull().default(0),
  variance: doublePrecision('variance').notNull().default(0),
  notes: text('notes'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const retroactiveRequests = pgTable('retroactive_requests', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  requestNumber: text('request_number').notNull().unique(),
  entityType: text('entity_type').notNull(), // EXPENSE_ADD | EXPENSE_ADJUST | INVOICE_ADD | INVOICE_ADJUST
  targetEntityId: text('target_entity_id'),
  effectiveDate: text('effective_date').notNull(), // YYYY-MM-DD
  amount: doublePrecision('amount').notNull().default(0),
  safeId: text('safe_id').references(() => safes.id),
  reason: text('reason').notNull(),
  evidenceName: text('evidence_name'),
  evidenceDataUrl: text('evidence_data_url'),
  payload: jsonb('payload').notNull(),
  status: text('status').notNull().default('PENDING'), // PENDING | APPROVED | REJECTED
  requestedById: text('requested_by_id')
    .notNull()
    .references(() => users.id),
  reviewedById: text('reviewed_by_id').references(() => users.id),
  reviewNotes: text('review_notes'),
  reviewedAt: timestamp('reviewed_at'),
  executedEntityId: text('executed_entity_id'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// ============================================================================
// 5. INVENTORY & GOVERNMENT LICENSES
// ============================================================================

export const inventoryItems = pgTable('inventory_items', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  sku: text('sku').unique(),
  category: text('category').notNull().default('مستلزمات استهلاكية'),
  barcode: text('barcode'),
  unit: text('unit').notNull().default('قطعة'),
  minStockAlert: integer('min_stock_alert').notNull().default(5),
  mainStockQty: doublePrecision('main_stock_qty').notNull().default(0),
  unitCost: doublePrecision('unit_cost').notNull().default(0),
  expiryDate: timestamp('expiry_date'),
  notes: text('notes'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const inventorySuppliers = pgTable('inventory_suppliers', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  contactPerson: text('contact_person'),
  phone: text('phone'),
  email: text('email'),
  address: text('address'),
  taxNumber: text('tax_number'),
  category: text('category').notNull().default('مستلزمات طبية'),
  rating: integer('rating').notNull().default(5),
  paymentTerms: text('payment_terms').default('نقدي عند الاستلام'),
  notes: text('notes'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const inventoryInvoices = pgTable('inventory_invoices', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  invoiceNumber: text('invoice_number').notNull().unique(),
  type: text('type').notNull().default('PURCHASE'), // PURCHASE | RETURN
  supplierId: text('supplier_id').references(() => inventorySuppliers.id),
  supplierName: text('supplier_name').notNull(),
  invoiceDate: timestamp('invoice_date').notNull().defaultNow(),
  dueDate: timestamp('due_date'),
  status: text('status').notNull().default('POSTED'), // POSTED | CANCELLED
  paymentStatus: text('payment_status').notNull().default('PAID'), // PAID | PARTIAL | UNPAID
  totalAmount: doublePrecision('total_amount').notNull().default(0),
  paidAmount: doublePrecision('paid_amount').notNull().default(0),
  itemsJson: jsonb('items_json').notNull().default([]),
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const inventoryPurchaseOrders = pgTable('inventory_purchase_orders', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  orderNumber: text('order_number').notNull().unique(),
  supplierId: text('supplier_id').references(() => inventorySuppliers.id),
  supplierName: text('supplier_name'),
  status: text('status').notNull().default('PENDING'), // PENDING | APPROVED | ORDERED | RECEIVED | REJECTED
  priority: text('priority').notNull().default('NORMAL'), // NORMAL | URGENT
  expectedDate: timestamp('expected_date'),
  totalEstimated: doublePrecision('total_estimated').notNull().default(0),
  itemsJson: jsonb('items_json').notNull().default([]),
  notes: text('notes'),
  requestedById: text('requested_by_id').references(() => users.id),
  approvedById: text('approved_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const inventoryCustody = pgTable('inventory_custody', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  itemId: text('item_id')
    .notNull()
    .references(() => inventoryItems.id),
  itemName: text('item_name').notNull(),
  quantity: doublePrecision('quantity').notNull().default(1),
  unit: text('unit').notNull().default('قطعة'),
  recipientType: text('recipient_type').notNull().default('CLINIC'), // CLINIC | EMPLOYEE
  recipientName: text('recipient_name').notNull(),
  departmentName: text('department_name'),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | RETURNED | CONSUMED
  issuedById: text('issued_by_id').references(() => users.id),
  issuedAt: timestamp('issued_at').notNull().defaultNow(),
  returnedAt: timestamp('returned_at'),
  notes: text('notes'),
});

export const inventoryMovements = pgTable('inventory_movements', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  itemId: text('item_id')
    .notNull()
    .references(() => inventoryItems.id),
  itemName: text('item_name').notNull(),
  movementType: text('movement_type').notNull(), // OPENING | PURCHASE_IN | RETURN_OUT | CUSTODY_OUT | CUSTODY_RETURN | STOCKTAKE_ADJUST | MANUAL_IN | MANUAL_OUT
  quantityDelta: doublePrecision('quantity_delta').notNull().default(0),
  balanceBefore: doublePrecision('balance_before').notNull().default(0),
  balanceAfter: doublePrecision('balance_after').notNull().default(0),
  unitCost: doublePrecision('unit_cost').notNull().default(0),
  referenceType: text('reference_type'),
  referenceId: text('reference_id'),
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const inventoryDoctorDisbursements = pgTable('inventory_doctor_disbursements', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  voucherNumber: text('voucher_number').notNull(),
  doctorId: text('doctor_id')
    .notNull()
    .references(() => doctors.id),
  doctorName: text('doctor_name').notNull(),
  specialtyName: text('specialty_name'),
  disbursedDate: timestamp('disbursed_date').notNull().defaultNow(),
  itemsJson: jsonb('items_json').notNull(),
  totalCost: doublePrecision('total_cost').notNull().default(0),
  doctorSharePercent: doublePrecision('doctor_share_percent').notNull().default(0),
  storeSharePercent: doublePrecision('store_share_percent').notNull().default(100),
  doctorShareAmount: doublePrecision('doctor_share_amount').notNull().default(0),
  storeShareAmount: doublePrecision('store_share_amount').notNull().default(0),
  ledgerEntryId: text('ledger_entry_id'),
  centerSettlementStatus: text('center_settlement_status')
    .notNull()
    .default('PENDING'), // SETTLED | PENDING | NOT_APPLICABLE
  centerSourceSafeId: text('center_source_safe_id').references(() => safes.id),
  storeSafeId: text('store_safe_id').references(() => safes.id),
  storeTransferRef: text('store_transfer_ref'),
  centerExpenseId: text('center_expense_id').references(() => expenses.id),
  storeSettledAmount: doublePrecision('store_settled_amount'),
  storeSettledAt: timestamp('store_settled_at'),
  status: text('status').notNull().default('POSTED'), // POSTED | CANCELLED
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const inventoryExternalSales = pgTable('inventory_external_sales', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  invoiceNumber: text('invoice_number').notNull().unique(),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone'),
  customerAddress: text('customer_address'),
  saleDate: timestamp('sale_date').notNull().defaultNow(),
  itemsJson: jsonb('items_json').notNull().default([]),
  subtotal: doublePrecision('subtotal').notNull().default(0),
  discount: doublePrecision('discount').notNull().default(0),
  totalAmount: doublePrecision('total_amount').notNull().default(0),
  totalCost: doublePrecision('total_cost').notNull().default(0),
  paidAmount: doublePrecision('paid_amount').notNull().default(0),
  paymentStatus: text('payment_status').notNull().default('PAID'), // PAID | PARTIAL | UNPAID
  paymentMethod: text('payment_method').notNull().default('CASH'), // CASH | TRANSFER | CARD | DEFERRED
  targetSafeId: text('target_safe_id').references(() => safes.id),
  status: text('status').notNull().default('POSTED'), // POSTED | CANCELLED
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const governmentLicenses = pgTable('government_licenses', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  title: text('title').notNull(),
  category: text('category').notNull().default('LICENSE'),
  issuingAuthority: text('issuing_authority'),
  licenseNumber: text('license_number'),
  issueDate: timestamp('issue_date'),
  expiryDate: timestamp('expiry_date').notNull(),
  renewalCost: doublePrecision('renewal_cost'),
  responsiblePerson: text('responsible_person'),
  reminderDays: integer('reminder_days').notNull().default(30),
  notes: text('notes'),
  status: text('status').notNull().default('ACTIVE'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const governmentTaxInsurance = pgTable('government_tax_insurance', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  recordType: text('record_type').notNull().default('SOCIAL_INSURANCE'), // VAT | INCOME_TAX | WITHHOLDING_TAX | SOCIAL_INSURANCE | PAYROLL_TAX | STAMP_TAX
  title: text('title').notNull(),
  periodLabel: text('period_label').notNull(), // e.g., 2026-12 or Q4 2026
  authorityName: text('authority_name'),
  referenceNumber: text('reference_number'),
  dueDate: text('due_date').notNull(), // YYYY-MM-DD
  paidDate: text('paid_date'), // YYYY-MM-DD
  employeeCount: integer('employee_count').notNull().default(0),
  employeeShare: doublePrecision('employee_share').notNull().default(0),
  employerShare: doublePrecision('employer_share').notNull().default(0),
  amount: doublePrecision('amount').notNull().default(0),
  paidAmount: doublePrecision('paid_amount').notNull().default(0),
  status: text('status').notNull().default('PENDING'), // PENDING | PARTIAL | PAID | OVERDUE
  safeId: text('safe_id').references(() => safes.id),
  expenseId: text('expense_id').references(() => expenses.id),
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const governmentSignagePermits = pgTable('government_signage_permits', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  signTitle: text('sign_title').notNull(),
  location: text('location').notNull(),
  signType: text('sign_type').notNull().default('ILLUMINATED'), // ILLUMINATED | NON_ILLUMINATED | LED_SCREEN | DIRECTIONAL | BANNER
  dimensions: text('dimensions'),
  areaSqm: doublePrecision('area_sqm').notNull().default(0),
  permitNumber: text('permit_number'),
  municipalityName: text('municipality_name'),
  issueDate: text('issue_date'), // YYYY-MM-DD
  expiryDate: text('expiry_date').notNull(), // YYYY-MM-DD
  annualFee: doublePrecision('annual_fee').notNull().default(0),
  insuranceFee: doublePrecision('insurance_fee').notNull().default(0),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | EXPIRING | EXPIRED | PENDING_APPROVAL
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const governmentCivilDefense = pgTable('government_civil_defense', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  itemKind: text('item_kind').notNull().default('CERTIFICATE'), // CERTIFICATE | EXTINGUISHER | ALARM_SYSTEM | INSPECTION | DRILL
  title: text('title').notNull(),
  certificateNumber: text('certificate_number'),
  location: text('location'),
  authorityOrVendor: text('authority_or_vendor'),
  issueDate: text('issue_date'), // YYYY-MM-DD
  expiryDate: text('expiry_date').notNull(), // YYYY-MM-DD
  nextInspectionDate: text('next_inspection_date'), // YYYY-MM-DD
  cost: doublePrecision('cost').notNull().default(0),
  complianceStatus: text('compliance_status').notNull().default('COMPLIANT'), // COMPLIANT | NEEDS_REFILL | EXPIRING | EXPIRED | ACTION_REQUIRED
  inspectorNotes: text('inspector_notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const governmentMedicalWaste = pgTable('government_medical_waste', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  recordKind: text('record_kind').notNull().default('MANIFEST'), // MANIFEST | CONTRACT
  manifestNumber: text('manifest_number').notNull(),
  contractorName: text('contractor_name').notNull(),
  contractNumber: text('contract_number'),
  pickupDate: text('pickup_date').notNull(), // YYYY-MM-DD (or contract start date)
  expiryDate: text('expiry_date'), // YYYY-MM-DD (for contract expiry)
  wasteCategory: text('waste_category').notNull().default('INFECTIOUS'), // INFECTIOUS | SHARPS | PHARMACEUTICAL | CHEMICAL | PATHOLOGICAL
  weightKg: doublePrecision('weight_kg').notNull().default(0),
  bagsCount: integer('bags_count').notNull().default(0),
  cost: doublePrecision('cost').notNull().default(0),
  handedOverBy: text('handed_over_by'),
  receivedByDriver: text('received_by_driver'),
  vehiclePlate: text('vehicle_plate'),
  status: text('status').notNull().default('HANDED_OVER'), // HANDED_OVER | VERIFIED | ACTIVE_CONTRACT | EXPIRED_CONTRACT
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const governmentTaxFileProfile = pgTable('government_tax_file_profile', {
  id: text('id').primaryKey().default('default'),
  taxRegistrationNumber: text('tax_registration_number'),
  taxCardNumber: text('tax_card_number'),
  taxCardIssueDate: text('tax_card_issue_date'),
  taxCardExpiryDate: text('tax_card_expiry_date'),
  commercialRegisterNumber: text('commercial_register_number'),
  commercialRegisterExpiry: text('commercial_register_expiry'),
  taxOfficeName: text('tax_office_name'),
  activityCode: text('activity_code'),
  eInvoiceStatus: text('e_invoice_status').notNull().default('IN_PROGRESS'), // ACTIVE | IN_PROGRESS | NOT_REGISTERED
  eReceiptStatus: text('e_receipt_status').notNull().default('IN_PROGRESS'), // ACTIVE | IN_PROGRESS | NOT_REGISTERED
  etaRegistrationDate: text('eta_registration_date'),
  accountantName: text('accountant_name'),
  accountantPhone: text('accountant_phone'),
  notes: text('notes'),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const governmentTaxFilings = pgTable('government_tax_filings', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  filingType: text('filing_type').notNull().default('VAT_MONTHLY'), // VAT_MONTHLY | INCOME_ANNUAL | WITHHOLDING_QUARTERLY | PAYROLL_QUARTERLY | E_INVOICE_BATCH
  periodLabel: text('period_label').notNull(),
  filingDate: text('filing_date'), // YYYY-MM-DD
  dueDate: text('due_date').notNull(), // YYYY-MM-DD
  taxableAmount: doublePrecision('taxable_amount').notNull().default(0),
  taxDueAmount: doublePrecision('tax_due_amount').notNull().default(0),
  submissionRef: text('submission_ref'),
  status: text('status').notNull().default('DRAFT'), // DRAFT | SUBMITTED | PAID | LATE
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// ============================================================================
// 6. HR: INCENTIVES, TRAINING & PERFORMANCE KPIs
// ============================================================================

export const hrIncentives = pgTable('hr_incentives', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  employeeId: text('employee_id')
    .notNull()
    .references(() => users.id),
  type: text('type').notNull().default('BONUS'), // BONUS | ALLOWANCE | PENALTY | DEDUCTION
  title: text('title').notNull(),
  amount: doublePrecision('amount').notNull().default(0),
  month: text('month').notNull(), // YYYY-MM
  status: text('status').notNull().default('APPROVED'), // PENDING | APPROVED | APPLIED
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const hrTrainings = pgTable('hr_trainings', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  employeeId: text('employee_id')
    .notNull()
    .references(() => users.id),
  title: text('title').notNull(),
  provider: text('provider'),
  category: text('category').notNull().default('CLINICAL'), // CLINICAL | QUALITY | ADMIN | SAFETY | TECH
  startDate: timestamp('start_date'),
  endDate: timestamp('end_date'),
  hours: integer('hours').notNull().default(0),
  cost: doublePrecision('cost').notNull().default(0),
  status: text('status').notNull().default('PLANNED'), // PLANNED | IN_PROGRESS | COMPLETED | CANCELLED
  certificateNo: text('certificate_no'),
  notes: text('notes'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const hrPerformanceMetrics = pgTable('hr_performance_metrics', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  employeeId: text('employee_id')
    .notNull()
    .references(() => users.id),
  period: text('period').notNull(), // YYYY-MM
  attendanceScore: doublePrecision('attendance_score').notNull().default(0),
  qualityScore: doublePrecision('quality_score').notNull().default(0),
  productivityScore: doublePrecision('productivity_score').notNull().default(0),
  teamworkScore: doublePrecision('teamwork_score').notNull().default(0),
  overallScore: doublePrecision('overall_score').notNull().default(0),
  grade: text('grade').notNull().default('GOOD'), // EXCELLENT | VERY_GOOD | GOOD | NEEDS_IMPROVEMENT
  goals: text('goals'),
  reviewerNotes: text('reviewer_notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// ============================================================================
// 7. PATIENTS: MEDICAL FILE ENTRIES, LOYALTY LEDGER & CONSENTS
// ============================================================================

export const patientMedicalEntries = pgTable('patient_medical_entries', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  patientId: text('patient_id')
    .notNull()
    .references(() => patients.id),
  doctorId: text('doctor_id').references(() => doctors.id),
  specialtyId: text('specialty_id').references(() => specialties.id),
  category: text('category').notNull().default('SPECIALTY_NOTE'), // SPECIALTY_NOTE | RADIOLOGY | LAB | PRESCRIPTION
  title: text('title').notNull(),
  summary: text('summary'),
  resultValue: text('result_value'),
  attachmentUrl: text('attachment_url'),
  status: text('status').notNull().default('COMPLETED'), // PENDING | COMPLETED | REVIEWED
  recordDate: timestamp('record_date').notNull().defaultNow(),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const patientLoyaltyTransactions = pgTable('patient_loyalty_transactions', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  patientId: text('patient_id')
    .notNull()
    .references(() => patients.id),
  type: text('type').notNull().default('EARN'), // EARN | REDEEM | BONUS | DEDUCT
  points: integer('points').notNull().default(0),
  amountValue: doublePrecision('amount_value').notNull().default(0),
  reason: text('reason').notNull(),
  referenceNo: text('reference_no'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const patientConsents = pgTable('patient_consents', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  patientId: text('patient_id')
    .notNull()
    .references(() => patients.id),
  doctorId: text('doctor_id').references(() => doctors.id),
  consentType: text('consent_type').notNull().default('PROCEDURE'), // PROCEDURE | ANESTHESIA | PRIVACY | FINANCIAL | DISCHARGE
  title: text('title').notNull(),
  procedureName: text('procedure_name'),
  status: text('status').notNull().default('SIGNED'), // PENDING | SIGNED | DECLINED | EXPIRED
  signedByName: text('signed_by_name'),
  signerRelation: text('signer_relation'),
  witnessName: text('witness_name'),
  signedAt: timestamp('signed_at'),
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// ============================================================================
// 8. FINANCE: FIXED ASSETS & BUDGETS
// ============================================================================

export const fixedAssets = pgTable('fixed_assets', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  assetCode: text('asset_code').unique(),
  name: text('name').notNull(),
  category: text('category').notNull().default('MEDICAL_EQUIPMENT'), // MEDICAL_EQUIPMENT | CLINIC_FURNITURE | IT_HARDWARE | BUILDING_FITOUT | VEHICLES | OTHER
  location: text('location'),
  purchaseDate: timestamp('purchase_date').notNull().defaultNow(),
  purchaseCost: doublePrecision('purchase_cost').notNull().default(0),
  salvageValue: doublePrecision('salvage_value').notNull().default(0),
  usefulLifeYears: integer('useful_life_years').notNull().default(5),
  depreciationMethod: text('depreciation_method').notNull().default('STRAIGHT_LINE'),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | MAINTENANCE | DISPOSED | FULLY_DEPRECIATED
  serialNumber: text('serial_number'),
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const financialBudgets = pgTable('financial_budgets', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  title: text('title').notNull(),
  period: text('period').notNull(), // YYYY-MM or YYYY
  type: text('type').notNull().default('EXPENSE'), // EXPENSE | REVENUE
  categoryId: text('category_id').references(() => expenseCategories.id),
  specialtyId: text('specialty_id').references(() => specialties.id),
  plannedAmount: doublePrecision('planned_amount').notNull().default(0),
  manualActualAmount: doublePrecision('manual_actual_amount'),
  status: text('status').notNull().default('ACTIVE'), // DRAFT | ACTIVE | CLOSED
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// ============================================================================
// 9. RECEPTION DAILY TASKS
// ============================================================================

export const receptionTasks = pgTable('reception_tasks', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  title: text('title').notNull(),
  description: text('description'),
  category: text('category').notNull().default('GENERAL'), // CONFIRMATION | FOLLOW_UP | COLLECTION | FILES | SHIFT_HANDOVER | GENERAL
  priority: text('priority').notNull().default('MEDIUM'), // URGENT | HIGH | MEDIUM | LOW
  status: text('status').notNull().default('PENDING'), // PENDING | IN_PROGRESS | COMPLETED | CANCELLED
  shift: text('shift').notNull().default('ALL'), // MORNING | EVENING | ALL
  dueDate: text('due_date').notNull(), // YYYY-MM-DD
  dueTime: text('due_time'), // HH:mm
  assignedToId: text('assigned_to_id').references(() => users.id),
  patientId: text('patient_id').references(() => patients.id),
  completionProof: text('completion_proof'),
  completedAt: timestamp('completed_at'),
  completedById: text('completed_by_id').references(() => users.id),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// ============================================================================
// 10. HR MASTER DEPARTMENT SCHEDULES
// ============================================================================

export const hrDepartmentSchedules = pgTable('hr_department_schedules', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  departmentId: text('department_id').references(() => departments.id),
  departmentName: text('department_name').notNull(),
  staffId: text('staff_id')
    .notNull()
    .references(() => users.id),
  day: text('day').notNull(), // sat | sun | mon | tue | wed | thu | fri
  shiftType: text('shift_type').notNull().default('morning'), // morning | evening | full | night | off
  startTime: text('start_time').notNull().default('09:00'),
  endTime: text('end_time').notNull().default('16:00'),
  location: text('location').notNull().default(''),
  notes: text('notes'),
  updatedById: text('updated_by_id').references(() => users.id),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// ============================================================================
// 11. HR DAILY SPECIAL TASKS (AD-HOC EMPLOYEE OR DEPARTMENT ASSIGNMENTS)
// ============================================================================

export const hrDailyTasks = pgTable('hr_daily_tasks', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  title: text('title').notNull(),
  description: text('description'),
  targetType: text('target_type').notNull().default('EMPLOYEE'), // EMPLOYEE | DEPARTMENT
  assignedToId: text('assigned_to_id').references(() => users.id),
  directManagerId: text('direct_manager_id').references(() => users.id),
  departmentId: text('department_id').references(() => departments.id),
  departmentName: text('department_name'),
  priority: text('priority').notNull().default('MEDIUM'), // URGENT | HIGH | MEDIUM | LOW
  status: text('status').notNull().default('PENDING'), // PENDING | IN_PROGRESS | PENDING_MANAGER_CONFIRMATION | COMPLETED | CANCELLED
  taskKind: text('task_kind').notNull().default('STANDARD'), // STANDARD | MANAGER_CONFIRMATION
  confirmationRefType: text('confirmation_ref_type'), // DAILY_TASK | JOB_DUTY
  confirmationRefId: text('confirmation_ref_id'),
  confirmationEmployeeId: text('confirmation_employee_id').references(() => users.id),
  points: doublePrecision('points').notNull().default(0),
  taskDate: text('task_date').notNull(), // YYYY-MM-DD
  dueTime: text('due_time'), // HH:mm
  completionProof: text('completion_proof'),
  completedAt: timestamp('completed_at'),
  completedById: text('completed_by_id').references(() => users.id),
  confirmedAt: timestamp('confirmed_at'),
  confirmedById: text('confirmed_by_id').references(() => users.id),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// ============================================================================
// 12. HR EMPLOYEE POINTS LEDGER (TASKS & INVOICES INCENTIVE SYSTEM)
// ============================================================================

export const hrPointTransactions = pgTable('hr_point_transactions', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  employeeId: text('employee_id')
    .notNull()
    .references(() => users.id),
  sourceType: text('source_type').notNull(), // JOB_DUTY | DAILY_TASK | INVOICE | INVOICE_REFUND | MANUAL
  sourceKey: text('source_key').notNull().unique(),
  title: text('title').notNull(),
  points: doublePrecision('points').notNull().default(0),
  pointValueSnapshot: doublePrecision('point_value_snapshot').notNull().default(1),
  month: text('month').notNull(), // YYYY-MM
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// ============================================================================
// 13. MEDICAL EQUIPMENT & MAINTENANCE MANAGEMENT
// ============================================================================

export const equipmentVendors = pgTable('equipment_vendors', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  specialty: text('specialty').notNull().default('صيانة أجهزة طبية عامة'),
  contactPerson: text('contact_person'),
  phone: text('phone'),
  email: text('email'),
  address: text('address'),
  rating: integer('rating').notNull().default(5),
  notes: text('notes'),
  isActive: boolean('is_active').notNull().default(true),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const equipmentDevices = pgTable('equipment_devices', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  brand: text('brand'),
  model: text('model'),
  serialNumber: text('serial_number'),
  category: text('category').notNull().default('أجهزة طبية عامة'),
  roomLocation: text('room_location').notNull().default('العيادة الرئيسية'),
  vendorId: text('vendor_id').references(() => equipmentVendors.id),
  purchaseDate: text('purchase_date'),
  purchaseCost: doublePrecision('purchase_cost').notNull().default(0),
  warrantyExpiry: text('warranty_expiry'),
  nextMaintenanceDate: text('next_maintenance_date'),
  maintenanceCycleDays: integer('maintenance_cycle_days').notNull().default(90),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | MAINTENANCE | OUT_OF_SERVICE | RETIRED
  notes: text('notes'),
  isActive: boolean('is_active').notNull().default(true),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const equipmentContracts = pgTable('equipment_contracts', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  contractNumber: text('contract_number').notNull(),
  deviceId: text('device_id').references(() => equipmentDevices.id),
  deviceName: text('device_name').notNull(),
  vendorId: text('vendor_id').references(() => equipmentVendors.id),
  vendorName: text('vendor_name').notNull(),
  contractType: text('contract_type').notNull().default('PREVENTIVE'), // PREVENTIVE | COMPREHENSIVE | ON_CALL | CALIBRATION
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  annualCost: doublePrecision('annual_cost').notNull().default(0),
  visitsPerYear: integer('visits_per_year').notNull().default(4),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | EXPIRING | EXPIRED | CANCELLED
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const equipmentWarranties = pgTable('equipment_warranties', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  invoiceNumber: text('invoice_number').notNull(),
  deviceId: text('device_id').references(() => equipmentDevices.id),
  deviceName: text('device_name').notNull(),
  vendorId: text('vendor_id').references(() => equipmentVendors.id),
  vendorName: text('vendor_name').notNull(),
  purchaseDate: text('purchase_date').notNull(),
  amount: doublePrecision('amount').notNull().default(0),
  warrantyMonths: integer('warranty_months').notNull().default(12),
  warrantyEndDate: text('warranty_end_date').notNull(),
  certificateNumber: text('certificate_number'),
  coverageType: text('coverage_type').notNull().default('FULL'), // FULL | PARTS_ONLY | LABOR_ONLY
  status: text('status').notNull().default('VALID'), // VALID | EXPIRING_SOON | EXPIRED
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const equipmentMaintenanceSchedules = pgTable('equipment_maintenance_schedules', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  deviceId: text('device_id').references(() => equipmentDevices.id),
  deviceName: text('device_name').notNull(),
  vendorId: text('vendor_id').references(() => equipmentVendors.id),
  vendorName: text('vendor_name'),
  taskType: text('task_type').notNull().default('PREVENTIVE'), // PREVENTIVE | CALIBRATION | CLEANING | INSPECTION
  scheduledDate: text('scheduled_date').notNull(),
  completedDate: text('completed_date'),
  technicianName: text('technician_name'),
  cost: doublePrecision('cost').notNull().default(0),
  status: text('status').notNull().default('SCHEDULED'), // SCHEDULED | IN_PROGRESS | COMPLETED | OVERDUE | CANCELLED
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const equipmentTickets = pgTable('equipment_tickets', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  ticketNumber: text('ticket_number').notNull(),
  deviceId: text('device_id').references(() => equipmentDevices.id),
  deviceName: text('device_name').notNull(),
  vendorId: text('vendor_id').references(() => equipmentVendors.id),
  vendorName: text('vendor_name'),
  title: text('title').notNull(),
  description: text('description'),
  priority: text('priority').notNull().default('MEDIUM'), // URGENT | HIGH | MEDIUM | LOW
  status: text('status').notNull().default('OPEN'), // OPEN | IN_PROGRESS | WAITING_PARTS | RESOLVED | CLOSED
  reportedByName: text('reported_by_name'),
  assignedTechnician: text('assigned_technician'),
  repairCost: doublePrecision('repair_cost').notNull().default(0),
  downtimeHours: doublePrecision('downtime_hours').notNull().default(0),
  resolvedAt: timestamp('resolved_at'),
  resolutionNotes: text('resolution_notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const equipmentRentals = pgTable('equipment_rentals', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  rentalNumber: text('rental_number').notNull(),
  deviceId: text('device_id').references(() => equipmentDevices.id),
  deviceName: text('device_name').notNull(),
  direction: text('direction').notNull().default('OUTBOUND'), // OUTBOUND | INBOUND
  partyName: text('party_name').notNull(),
  partyPhone: text('party_phone'),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  rateType: text('rate_type').notNull().default('MONTHLY'), // DAILY | WEEKLY | MONTHLY
  rateAmount: doublePrecision('rate_amount').notNull().default(0),
  totalAmount: doublePrecision('total_amount').notNull().default(0),
  depositAmount: doublePrecision('deposit_amount').notNull().default(0),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | RETURNED | OVERDUE | CANCELLED
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// ============================================================================
// BIOMETRIC FINGERPRINT DEVICES & HR ATTENDANCE
// ============================================================================

export const biometricDevices = pgTable('biometric_devices', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  brand: text('brand').notNull().default('ZKTECO'), // ZKTECO | HIKVISION | ANVIZ | GENERIC
  model: text('model'),
  serialNumber: text('serial_number').notNull().unique(),
  location: text('location'),
  ipAddress: text('ip_address'),
  port: integer('port').notNull().default(4370),
  connectionMode: text('connection_mode').notNull().default('CLOUD_PUSH'), // CLOUD_PUSH | USB_IMPORT | LOCAL_AGENT
  apiToken: text('api_token').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  lastSyncAt: timestamp('last_sync_at'),
  lastPunchCount: integer('last_punch_count').notNull().default(0),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const biometricPunchLogs = pgTable('biometric_punch_logs', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  deviceId: text('device_id').references(() => biometricDevices.id),
  deviceName: text('device_name'),
  employeeId: text('employee_id').references(() => users.id),
  biometricUserId: text('biometric_user_id').notNull(),
  punchedAt: timestamp('punched_at').notNull(),
  punchDate: text('punch_date').notNull(), // YYYY-MM-DD
  punchType: text('punch_type').notNull().default('AUTO'), // CHECK_IN | CHECK_OUT | AUTO
  verifyMode: text('verify_mode').notNull().default('FINGERPRINT'), // FINGERPRINT | FACE | CARD | PASSWORD | MANUAL
  source: text('source').notNull().default('DEVICE_PUSH'), // DEVICE_PUSH | USB_IMPORT | LOCAL_AGENT | WEBCAM_KIOSK | MANUAL
  dedupeKey: text('dedupe_key').notNull().unique(),
  rawPayload: text('raw_payload'),
  snapshotDataUrl: text('snapshot_data_url'),
  confidenceScore: doublePrecision('confidence_score'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const hrFaceTemplates = pgTable('hr_face_templates', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  employeeId: text('employee_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  descriptors: jsonb('descriptors').notNull(), // Array of 128-float face embeddings
  sampleCount: integer('sample_count').notNull().default(1),
  thumbnailDataUrl: text('thumbnail_data_url'),
  enrolledById: text('enrolled_by_id').references(() => users.id),
  enrolledAt: timestamp('enrolled_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const hrAttendanceRecords = pgTable('hr_attendance_records', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  employeeId: text('employee_id')
    .notNull()
    .references(() => users.id),
  workDate: text('work_date').notNull(), // YYYY-MM-DD
  checkInAt: timestamp('check_in_at'),
  checkOutAt: timestamp('check_out_at'),
  workedMinutes: integer('worked_minutes').notNull().default(0),
  lateMinutes: integer('late_minutes').notNull().default(0),
  overtimeMinutes: integer('overtime_minutes').notNull().default(0),
  status: text('status').notNull().default('PRESENT'), // PRESENT | LATE | INCOMPLETE | ABSENT | LEAVE
  source: text('source').notNull().default('MANUAL'), // BIOMETRIC | MANUAL
  deviceName: text('device_name'),
  notes: text('notes'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// ============================================================================
// 14. HR RECRUITMENT (JOB APPLICATIONS & INTERVIEWS)
// ============================================================================

export const hrJobApplications = pgTable('hr_job_applications', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  applicationNumber: text('application_number').notNull(),
  applicantName: text('applicant_name').notNull(),
  phone: text('phone').notNull(),
  email: text('email'),
  city: text('city'),
  departmentName: text('department_name').notNull(),
  jobTitle: text('job_title').notNull(),
  experienceYears: integer('experience_years').notNull().default(0),
  qualification: text('qualification'),
  expectedSalary: doublePrecision('expected_salary'),
  source: text('source').notNull().default('DIRECT'), // DIRECT | REFERRAL | SOCIAL_MEDIA | JOB_PORTAL | WALK_IN
  cvUrl: text('cv_url'),
  status: text('status').notNull().default('NEW'), // NEW | SCREENING | INTERVIEW_SCHEDULED | INTERVIEWED | OFFER_SENT | HIRED | REJECTED | WITHDRAWN
  interviewDate: timestamp('interview_date'),
  interviewType: text('interview_type').notNull().default('IN_PERSON'), // IN_PERSON | ONLINE | PHONE
  interviewerId: text('interviewer_id').references(() => users.id),
  interviewerName: text('interviewer_name'),
  interviewLocation: text('interview_location'),
  interviewScore: integer('interview_score'), // 0..100
  interviewRecommendation: text('interview_recommendation'), // STRONG_HIRE | HIRE | MAYBE | NO_HIRE
  interviewNotes: text('interview_notes'),
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// ============================================================================
// 15. MARKETING & CRM (CAMPAIGNS, LEADS, REVIEWS, SUPPORT, COMPLAINTS)
// ============================================================================

export const crmCampaigns = pgTable('crm_campaigns', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  channel: text('channel').notNull().default('FACEBOOK'), // FACEBOOK | INSTAGRAM | GOOGLE_ADS | WHATSAPP | SMS | TIKTOK | INFLUENCER | OFFLINE
  status: text('status').notNull().default('ACTIVE'), // DRAFT | ACTIVE | PAUSED | COMPLETED
  budget: doublePrecision('budget').notNull().default(0),
  spent: doublePrecision('spent').notNull().default(0),
  targetLeads: integer('target_leads').notNull().default(0),
  startDate: text('start_date'), // YYYY-MM-DD
  endDate: text('end_date'), // YYYY-MM-DD
  specialtyId: text('specialty_id').references(() => specialties.id),
  targetAudience: text('target_audience'),
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const crmLeads = pgTable('crm_leads', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  email: text('email'),
  source: text('source').notNull().default('FACEBOOK'), // FACEBOOK | INSTAGRAM | GOOGLE | WHATSAPP | TIKTOK | WEBSITE | REFERRAL | WALK_IN | OTHER
  campaignId: text('campaign_id').references(() => crmCampaigns.id),
  interestedSpecialtyId: text('interested_specialty_id').references(() => specialties.id),
  status: text('status').notNull().default('NEW'), // NEW | CONTACTED | INTERESTED | BOOKED | CONVERTED | LOST
  priority: text('priority').notNull().default('MEDIUM'), // HIGH | MEDIUM | LOW
  assignedToId: text('assigned_to_id').references(() => users.id),
  followUpDate: text('follow_up_date'), // YYYY-MM-DD
  estimatedValue: doublePrecision('estimated_value').notNull().default(0),
  convertedPatientId: text('converted_patient_id').references(() => patients.id),
  notes: text('notes'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const crmReviews = pgTable('crm_reviews', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  patientId: text('patient_id').references(() => patients.id),
  patientName: text('patient_name').notNull(),
  patientPhone: text('patient_phone'),
  doctorId: text('doctor_id').references(() => doctors.id),
  specialtyId: text('specialty_id').references(() => specialties.id),
  rating: integer('rating').notNull().default(5), // 1..5
  channel: text('channel').notNull().default('IN_CLINIC'), // GOOGLE_MAPS | FACEBOOK | WHATSAPP | IN_CLINIC | PHONE
  comment: text('comment').notNull(),
  reply: text('reply'),
  repliedAt: timestamp('replied_at'),
  repliedById: text('replied_by_id').references(() => users.id),
  isFeatured: boolean('is_featured').notNull().default(false),
  status: text('status').notNull().default('PUBLISHED'), // NEW | PUBLISHED | HIDDEN
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const crmSupportTickets = pgTable('crm_support_tickets', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  ticketNumber: text('ticket_number').notNull(),
  patientId: text('patient_id').references(() => patients.id),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull(),
  channel: text('channel').notNull().default('WHATSAPP'), // PHONE | WHATSAPP | SOCIAL | RECEPTION | WEBSITE
  category: text('category').notNull().default('INQUIRY'), // BOOKING | INQUIRY | FOLLOW_UP | PRICING | MEDICAL_REPORT | OTHER
  subject: text('subject').notNull(),
  details: text('details'),
  priority: text('priority').notNull().default('MEDIUM'), // URGENT | HIGH | MEDIUM | LOW
  status: text('status').notNull().default('OPEN'), // OPEN | IN_PROGRESS | WAITING_CUSTOMER | RESOLVED | CLOSED
  assignedToId: text('assigned_to_id').references(() => users.id),
  lastResponse: text('last_response'),
  resolvedAt: timestamp('resolved_at'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const crmComplaints = pgTable('crm_complaints', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  referenceNumber: text('reference_number').notNull(),
  type: text('type').notNull().default('COMPLAINT'), // COMPLAINT | SUGGESTION
  patientId: text('patient_id').references(() => patients.id),
  submitterName: text('submitter_name').notNull(),
  submitterPhone: text('submitter_phone'),
  departmentName: text('department_name'),
  specialtyId: text('specialty_id').references(() => specialties.id),
  doctorId: text('doctor_id').references(() => doctors.id),
  subject: text('subject').notNull(),
  details: text('details').notNull(),
  severity: text('severity').notNull().default('MEDIUM'), // CRITICAL | HIGH | MEDIUM | LOW
  status: text('status').notNull().default('NEW'), // NEW | UNDER_REVIEW | ACTION_TAKEN | RESOLVED | CLOSED
  assignedToId: text('assigned_to_id').references(() => users.id),
  resolutionNotes: text('resolution_notes'),
  resolvedAt: timestamp('resolved_at'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// ============================================================================
// RELATIONS
// ============================================================================

export const specialtiesRelations = relations(specialties, ({ many }) => ({
  services: many(services),
  doctors: many(doctors),
  appointments: many(appointments),
  invoices: many(invoices),
  rooms: many(clinicRooms),
}));

export const clinicRoomsRelations = relations(clinicRooms, ({ one }) => ({
  specialty: one(specialties, {
    fields: [clinicRooms.specialtyId],
    references: [specialties.id],
  }),
}));

export const servicesRelations = relations(services, ({ one }) => ({
  specialty: one(specialties, {
    fields: [services.specialtyId],
    references: [specialties.id],
  }),
}));

export const packagesOffersRelations = relations(packagesOffers, ({ one }) => ({
  specialty: one(specialties, {
    fields: [packagesOffers.specialtyId],
    references: [specialties.id],
  }),
  service: one(services, {
    fields: [packagesOffers.serviceId],
    references: [services.id],
  }),
}));

export const doctorsRelations = relations(doctors, ({ one, many }) => ({
  user: one(users, {
    fields: [doctors.userId],
    references: [users.id],
  }),
  specialty: one(specialties, {
    fields: [doctors.specialtyId],
    references: [specialties.id],
  }),
  serviceRates: many(doctorServiceRates),
  appointments: many(appointments),
  invoices: many(invoices),
}));

export const doctorServiceRatesRelations = relations(doctorServiceRates, ({ one }) => ({
  doctor: one(doctors, {
    fields: [doctorServiceRates.doctorId],
    references: [doctors.id],
  }),
  service: one(services, {
    fields: [doctorServiceRates.serviceId],
    references: [services.id],
  }),
}));

export const patientsRelations = relations(patients, ({ many }) => ({
  appointments: many(appointments),
  invoices: many(invoices),
}));

export const appointmentsRelations = relations(appointments, ({ one }) => ({
  patient: one(patients, {
    fields: [appointments.patientId],
    references: [patients.id],
  }),
  doctor: one(doctors, {
    fields: [appointments.doctorId],
    references: [doctors.id],
  }),
  specialty: one(specialties, {
    fields: [appointments.specialtyId],
    references: [specialties.id],
  }),
  invoice: one(invoices, {
    fields: [appointments.id],
    references: [invoices.appointmentId],
  }),
}));

export const safesRelations = relations(safes, ({ many }) => ({
  transactions: many(safeTransactions),
  payments: many(payments),
  expenses: many(expenses),
  closings: many(safeClosings),
  liquidityLinks: many(liquidityAccountSafes),
}));

export const liquidityAccountsRelations = relations(liquidityAccounts, ({ one, many }) => ({
  createdBy: one(users, {
    fields: [liquidityAccounts.createdById],
    references: [users.id],
  }),
  safeLinks: many(liquidityAccountSafes),
}));

export const liquidityAccountSafesRelations = relations(liquidityAccountSafes, ({ one }) => ({
  account: one(liquidityAccounts, {
    fields: [liquidityAccountSafes.accountId],
    references: [liquidityAccounts.id],
  }),
  safe: one(safes, {
    fields: [liquidityAccountSafes.safeId],
    references: [safes.id],
  }),
}));

export const safeTransactionsRelations = relations(safeTransactions, ({ one }) => ({
  safe: one(safes, {
    fields: [safeTransactions.safeId],
    references: [safes.id],
  }),
  user: one(users, {
    fields: [safeTransactions.userId],
    references: [users.id],
  }),
}));

export const safeClosingsRelations = relations(safeClosings, ({ one }) => ({
  safe: one(safes, {
    fields: [safeClosings.safeId],
    references: [safes.id],
  }),
  closedBy: one(users, {
    fields: [safeClosings.closedById],
    references: [users.id],
  }),
}));

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  patient: one(patients, {
    fields: [invoices.patientId],
    references: [patients.id],
  }),
  doctor: one(doctors, {
    fields: [invoices.doctorId],
    references: [doctors.id],
  }),
  specialty: one(specialties, {
    fields: [invoices.specialtyId],
    references: [specialties.id],
  }),
  createdBy: one(users, {
    fields: [invoices.createdById],
    references: [users.id],
  }),
  items: many(invoiceItems),
  payments: many(payments),
}));

export const invoiceItemsRelations = relations(invoiceItems, ({ one }) => ({
  invoice: one(invoices, {
    fields: [invoiceItems.invoiceId],
    references: [invoices.id],
  }),
  service: one(services, {
    fields: [invoiceItems.serviceId],
    references: [services.id],
  }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  invoice: one(invoices, {
    fields: [payments.invoiceId],
    references: [invoices.id],
  }),
  safe: one(safes, {
    fields: [payments.safeId],
    references: [safes.id],
  }),
  paymentMethod: one(paymentMethods, {
    fields: [payments.paymentMethodId],
    references: [paymentMethods.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  user: one(users, {
    fields: [auditLogs.userId],
    references: [users.id],
  }),
}));
