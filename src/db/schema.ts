import { relations } from 'drizzle-orm';
import { boolean, integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  passwordHash: text('password_hash'),
  displayName: text('display_name').notNull().default(''),
  role: text('role').notNull().default('Pharmacist'),
  pharmacyName: text('pharmacy_name').notNull().default('Central Dispensary'),
  licenseNumber: text('license_number').notNull().default(''),
  isAdmin: boolean('is_admin').notNull().default(false),
  accountStatus: text('account_status').notNull().default('active'),
  sellerStatus: text('seller_status').notNull().default('approved'),
  canManageInventory: boolean('can_manage_inventory').notNull().default(true),
  maxSkuQuota: integer('max_sku_quota').notNull().default(250),
  lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const productImages = pgTable('product_images', {
  id: text('id').primaryKey(),
  filename: text('filename').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  dataBase64: text('data_base64').notNull(),
  imageKind: text('image_kind').notNull().default('packaging'),
  uploadedByUid: text('uploaded_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const medications = pgTable('medications', {
  id: serial('id').primaryKey(),
  sku: text('sku').notNull().unique(),
  ndcCode: text('ndc_code').notNull(),
  name: text('name').notNull(),
  genericName: text('generic_name').notNull(),
  dosageForm: text('dosage_form').notNull(),
  strength: text('strength').notNull(),
  category: text('category').notNull(),
  manufacturer: text('manufacturer').notNull(),
  batchNumber: text('batch_number').notNull(),
  expiryDate: text('expiry_date').notNull(),
  storageCondition: text('storage_condition').notNull().default('Room Temp (15-25°C)'),
  quantity: integer('quantity').notNull().default(0),
  reorderLevel: integer('reorder_level').notNull().default(25),
  unitPriceCents: integer('unit_price_cents').notNull().default(0),
  packagingImageUrl: text('packaging_image_url').notNull().default(''),
  labelImageUrl: text('label_image_url').notNull().default(''),
  notes: text('notes').notNull().default(''),
  listingStatus: text('listing_status').notNull().default('approved'),
  sellerName: text('seller_name').notNull().default('Central Dispensary'),
  createdByUid: text('created_by_uid').notNull(),
  updatedByUid: text('updated_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const stockMovements = pgTable('stock_movements', {
  id: serial('id').primaryKey(),
  medicationId: integer('medication_id')
    .references(() => medications.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  userEmail: text('user_email').notNull(),
  movementType: text('movement_type').notNull(),
  quantityDelta: integer('quantity_delta').notNull(),
  previousQuantity: integer('previous_quantity').notNull(),
  newQuantity: integer('new_quantity').notNull(),
  reason: text('reason').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  stockMovements: many(stockMovements),
}));

export const medicationsRelations = relations(medications, ({ many }) => ({
  stockMovements: many(stockMovements),
}));

export const stockMovementsRelations = relations(stockMovements, ({ one }) => ({
  medication: one(medications, {
    fields: [stockMovements.medicationId],
    references: [medications.id],
  }),
  user: one(users, {
    fields: [stockMovements.userId],
    references: [users.id],
  }),
}));

export type UserRecord = typeof users.$inferSelect;
export type MedicationRecord = typeof medications.$inferSelect;
export type StockMovementRecord = typeof stockMovements.$inferSelect;
