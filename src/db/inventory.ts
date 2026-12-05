import { desc, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { db } from './index.ts';
import {
  medications,
  productImages,
  stockMovements,
  type MedicationRecord,
} from './schema.ts';
import type { SafeUserRecord } from '../lib/auth-crypto.ts';

export interface CreateMedicationInput {
  sku: string;
  ndcCode: string;
  name: string;
  genericName: string;
  dosageForm: string;
  strength: string;
  category: string;
  manufacturer: string;
  batchNumber: string;
  expiryDate: string;
  storageCondition: string;
  quantity: number;
  reorderLevel: number;
  unitPriceCents: number;
  packagingImageUrl?: string;
  labelImageUrl?: string;
  notes?: string;
}

export interface UpdateMedicationInput {
  ndcCode?: string;
  name?: string;
  genericName?: string;
  dosageForm?: string;
  strength?: string;
  category?: string;
  manufacturer?: string;
  batchNumber?: string;
  expiryDate?: string;
  storageCondition?: string;
  reorderLevel?: number;
  unitPriceCents?: number;
  packagingImageUrl?: string;
  labelImageUrl?: string;
  notes?: string;
}

const INITIAL_FORMULARY: Omit<CreateMedicationInput, 'sku'>[] & { sku: string }[] = [
  {
    sku: 'RX-AMX-500',
    ndcCode: '0093-3109-05',
    name: 'Amoxicillin 500mg Capsules',
    genericName: 'Amoxicillin Trihydrate',
    dosageForm: 'Capsule',
    strength: '500 mg',
    category: 'Antibiotics',
    manufacturer: 'MediPharm Therapeutics',
    batchNumber: 'AMX-L23049',
    expiryDate: '2027-05-30',
    storageCondition: 'Room Temp (20-25°C)',
    quantity: 184,
    reorderLevel: 50,
    unitPriceCents: 1450,
    packagingImageUrl: '/src/assets/images/med_amoxicillin_pack_1796442076251.jpg',
    labelImageUrl: '/src/assets/images/med_amoxicillin_pack_1796442076251.jpg',
    notes: 'Dispense in original blister carton or tight container. Complete full prescribed course.',
  },
  {
    sku: 'RX-LIS-010',
    ndcCode: '0078-0852-01',
    name: 'Lisinopril 10mg Tablets',
    genericName: 'Lisinopril USP',
    dosageForm: 'Tablet',
    strength: '10 mg',
    category: 'Cardiovascular',
    manufacturer: 'HealthFirst Pharma',
    batchNumber: 'LIS-98765A',
    expiryDate: '2027-09-15',
    storageCondition: 'Room Temp (20-25°C)',
    quantity: 320,
    reorderLevel: 75,
    unitPriceCents: 890,
    packagingImageUrl: '/src/assets/images/med_lisinopril_bottle_1796442076235.jpg',
    labelImageUrl: '/src/assets/images/med_lisinopril_bottle_1796442076235.jpg',
    notes: 'ACE inhibitor. Apply auxiliary warning label regarding dizziness and pregnancy precautions.',
  },
  {
    sku: 'RX-MET-850',
    ndcCode: '12345-678-90',
    name: 'Metformin HCl 850mg ER',
    genericName: 'Metformin Hydrochloride',
    dosageForm: 'Extended-Release Tablet',
    strength: '850 mg',
    category: 'Endocrinology',
    manufacturer: 'Apex Clinical Labs',
    batchNumber: 'MET-A81234',
    expiryDate: '2027-02-18',
    storageCondition: 'Dry Room Temp (20-25°C)',
    quantity: 28,
    reorderLevel: 45,
    unitPriceCents: 1120,
    packagingImageUrl: '/src/assets/images/med_metformin_pack_1796442076346.jpg',
    labelImageUrl: '/src/assets/images/med_metformin_pack_1796442076346.jpg',
    notes: 'Swallow whole; do not crush or chew. Protect from moisture.',
  },
  {
    sku: 'RX-ATV-020',
    ndcCode: '68180-247-01',
    name: 'Atorvastatin Calcium 20mg',
    genericName: 'Atorvastatin Calcium',
    dosageForm: 'Film-Coated Tablet',
    strength: '20 mg',
    category: 'Cardiovascular',
    manufacturer: 'Lupin Pharmaceuticals',
    batchNumber: 'AC2145B',
    expiryDate: '2027-04-30',
    storageCondition: 'Amber Light-Protected (20-25°C)',
    quantity: 215,
    reorderLevel: 60,
    unitPriceCents: 1680,
    packagingImageUrl: '/src/assets/images/med_atorvastatin_bottle_1796442077247.jpg',
    labelImageUrl: '/src/assets/images/med_atorvastatin_bottle_1796442077247.jpg',
    notes: 'Keep in light-resistant amber bottle. Verify lipid panel monitoring schedule.',
  },
  {
    sku: 'RX-INS-100',
    ndcCode: '0024-5861-05',
    name: 'Insulin Glargine 100U/mL Pen',
    genericName: 'Insulin Glargine rDNA',
    dosageForm: 'Pre-filled Pen (5x3mL)',
    strength: '100 units/mL',
    category: 'Cold Chain Biologics',
    manufacturer: 'Sanofi Aventis',
    batchNumber: 'INS-4490C',
    expiryDate: '2027-01-20',
    storageCondition: 'Refrigerated (2-8°C)',
    quantity: 14,
    reorderLevel: 20,
    unitPriceCents: 14200,
    packagingImageUrl: '/src/assets/images/med_insulin_glargine_1796442077195.jpg',
    labelImageUrl: '/src/assets/images/med_insulin_glargine_1796442077195.jpg',
    notes: 'STRICT COLD CHAIN. Do not freeze. Unopened pens stay refrigerated until expiration.',
  },
  {
    sku: 'RX-AZM-250',
    ndcCode: '0069-4510-30',
    name: 'Azithromycin 250mg Dose Pack',
    genericName: 'Azithromycin Dihydrate',
    dosageForm: '6-Tablet Blister Pack',
    strength: '250 mg',
    category: 'Antibiotics',
    manufacturer: 'Pfizer Labs',
    batchNumber: '24C15A',
    expiryDate: '2027-08-12',
    storageCondition: 'Room Temp (20-25°C)',
    quantity: 96,
    reorderLevel: 30,
    unitPriceCents: 2240,
    packagingImageUrl: '/src/assets/images/med_azithromycin_pack_1796442078933.jpg',
    labelImageUrl: '/src/assets/images/med_azithromycin_pack_1796442078933.jpg',
    notes: '6-tablet blister dose pack. Check macrolide drug interactions prior to dispensing.',
  },
];

export async function ensureInitialFormularySeed(user: SafeUserRecord): Promise<void> {
  try {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(medications);

    if (count > 0) {
      return;
    }

    await db.transaction(async (tx) => {
      const [{ count: innerCount }] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(medications);

      if (innerCount > 0) {
        return;
      }

      for (const item of INITIAL_FORMULARY) {
        const [inserted] = await tx
          .insert(medications)
          .values({
            ...item,
            packagingImageUrl: item.packagingImageUrl ?? '',
            labelImageUrl: item.labelImageUrl ?? '',
            notes: item.notes ?? '',
            createdByUid: user.uid,
            updatedByUid: user.uid,
          })
          .onConflictDoNothing({ target: medications.sku })
          .returning();

        if (inserted) {
          await tx.insert(stockMovements).values({
            medicationId: inserted.id,
            userId: user.id,
            userEmail: user.email,
            movementType: 'initial_stock',
            quantityDelta: inserted.quantity,
            previousQuantity: 0,
            newQuantity: inserted.quantity,
            reason: 'Initial formulary catalog intake',
          });
        }
      }
    });
  } catch (error) {
    console.error('Database query failed during formulary seed:', error);
    throw new Error('Failed to initialize medication catalog.', { cause: error });
  }
}

export async function listMedications(): Promise<MedicationRecord[]> {
  try {
    return await db
      .select()
      .from(medications)
      .orderBy(desc(medications.updatedAt), desc(medications.id));
  } catch (error) {
    console.error('Database query failed listing medications:', error);
    throw new Error('Failed to load medication inventory.', { cause: error });
  }
}

export async function getMedicationById(id: number): Promise<MedicationRecord | null> {
  try {
    const rows = await db.select().from(medications).where(eq(medications.id, id)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed fetching medication:', error);
    throw new Error('Failed to fetch medication details.', { cause: error });
  }
}

export async function createMedication(
  input: CreateMedicationInput,
  user: UserRecord
): Promise<MedicationRecord> {
  try {
    return await db.transaction(async (tx) => {
      if (!user.isAdmin) {
        const [{ sellerSkuCount }] = await tx
          .select({ sellerSkuCount: sql<number>`count(*)::int` })
          .from(medications)
          .where(eq(medications.createdByUid, user.uid));

        if (sellerSkuCount >= user.maxSkuQuota) {
          throw new Error(
            `SKU quota reached (${user.maxSkuQuota} max). Contact an administrator to raise your seller limit.`
          );
        }
      }

      const [inserted] = await tx
        .insert(medications)
        .values({
          sku: input.sku.trim().toUpperCase(),
          ndcCode: input.ndcCode.trim(),
          name: input.name.trim(),
          genericName: input.genericName.trim(),
          dosageForm: input.dosageForm.trim(),
          strength: input.strength.trim(),
          category: input.category.trim(),
          manufacturer: input.manufacturer.trim(),
          batchNumber: input.batchNumber.trim(),
          expiryDate: input.expiryDate.trim(),
          storageCondition: input.storageCondition.trim(),
          quantity: input.quantity,
          reorderLevel: input.reorderLevel,
          unitPriceCents: input.unitPriceCents,
          packagingImageUrl: (input.packagingImageUrl ?? '').trim(),
          labelImageUrl: (input.labelImageUrl ?? '').trim(),
          notes: (input.notes ?? '').trim(),
          listingStatus: user.sellerStatus === 'approved' ? 'approved' : 'pending',
          sellerName: user.pharmacyName || user.displayName || 'Central Dispensary',
          createdByUid: user.uid,
          updatedByUid: user.uid,
        })
        .returning();

      await tx.insert(stockMovements).values({
        medicationId: inserted.id,
        userId: user.id,
        userEmail: user.email,
        movementType: 'initial_stock',
        quantityDelta: inserted.quantity,
        previousQuantity: 0,
        newQuantity: inserted.quantity,
        reason: 'New medication registered in inventory',
      });

      return inserted;
    });
  } catch (error: unknown) {
    console.error('Database query failed creating medication:', error);
    const pgCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    if (pgCode === '23505') {
      throw new Error('A medication with that SKU already exists in the catalog.', {
        cause: error,
      });
    }
    throw new Error('Failed to create medication record.', { cause: error });
  }
}

export async function updateMedication(
  id: number,
  input: UpdateMedicationInput,
  user: UserRecord
): Promise<MedicationRecord | null> {
  try {
    const existing = await getMedicationById(id);
    if (!existing) {
      return null;
    }

    const [updated] = await db
      .update(medications)
      .set({
        ndcCode: input.ndcCode !== undefined ? input.ndcCode.trim() : existing.ndcCode,
        name: input.name !== undefined ? input.name.trim() : existing.name,
        genericName: input.genericName !== undefined ? input.genericName.trim() : existing.genericName,
        dosageForm: input.dosageForm !== undefined ? input.dosageForm.trim() : existing.dosageForm,
        strength: input.strength !== undefined ? input.strength.trim() : existing.strength,
        category: input.category !== undefined ? input.category.trim() : existing.category,
        manufacturer:
          input.manufacturer !== undefined ? input.manufacturer.trim() : existing.manufacturer,
        batchNumber: input.batchNumber !== undefined ? input.batchNumber.trim() : existing.batchNumber,
        expiryDate: input.expiryDate !== undefined ? input.expiryDate.trim() : existing.expiryDate,
        storageCondition:
          input.storageCondition !== undefined
            ? input.storageCondition.trim()
            : existing.storageCondition,
        reorderLevel: input.reorderLevel !== undefined ? input.reorderLevel : existing.reorderLevel,
        unitPriceCents:
          input.unitPriceCents !== undefined ? input.unitPriceCents : existing.unitPriceCents,
        packagingImageUrl:
          input.packagingImageUrl !== undefined
            ? input.packagingImageUrl.trim()
            : existing.packagingImageUrl,
        labelImageUrl:
          input.labelImageUrl !== undefined ? input.labelImageUrl.trim() : existing.labelImageUrl,
        notes: input.notes !== undefined ? input.notes.trim() : existing.notes,
        updatedByUid: user.uid,
        updatedAt: new Date(),
      })
      .where(eq(medications.id, id))
      .returning();

    return updated ?? null;
  } catch (error) {
    console.error('Database query failed updating medication:', error);
    throw new Error('Failed to update medication record.', { cause: error });
  }
}

export async function adjustMedicationStock(
  id: number,
  delta: number,
  movementType: 'dispense' | 'restock' | 'audit_adjust',
  reason: string,
  user: UserRecord
): Promise<MedicationRecord | null> {
  try {
    return await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(medications)
        .where(eq(medications.id, id))
        .for('update');

      if (!current) {
        return null;
      }

      const nextQuantity = current.quantity + delta;
      if (nextQuantity < 0) {
        throw new Error(
          `Insufficient stock for ${current.name}. Available: ${current.quantity} units.`
        );
      }

      const [updated] = await tx
        .update(medications)
        .set({
          quantity: nextQuantity,
          updatedByUid: user.uid,
          updatedAt: new Date(),
        })
        .where(eq(medications.id, id))
        .returning();

      await tx.insert(stockMovements).values({
        medicationId: current.id,
        userId: user.id,
        userEmail: user.email,
        movementType,
        quantityDelta: delta,
        previousQuantity: current.quantity,
        newQuantity: nextQuantity,
        reason: reason.trim() || `${movementType} adjustment`,
      });

      return updated;
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Insufficient stock')) {
      throw error;
    }
    console.error('Database query failed adjusting stock:', error);
    throw new Error('Failed to adjust medication stock.', { cause: error });
  }
}

export async function deleteMedication(id: number): Promise<boolean> {
  try {
    const deleted = await db
      .delete(medications)
      .where(eq(medications.id, id))
      .returning({ id: medications.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed deleting medication:', error);
    throw new Error('Failed to delete medication record.', { cause: error });
  }
}

export async function listStockMovements(limitCount = 40) {
  try {
    return await db
      .select({
        id: stockMovements.id,
        medicationId: stockMovements.medicationId,
        medicationName: medications.name,
        sku: medications.sku,
        userEmail: stockMovements.userEmail,
        movementType: stockMovements.movementType,
        quantityDelta: stockMovements.quantityDelta,
        previousQuantity: stockMovements.previousQuantity,
        newQuantity: stockMovements.newQuantity,
        reason: stockMovements.reason,
        createdAt: stockMovements.createdAt,
      })
      .from(stockMovements)
      .innerJoin(medications, eq(stockMovements.medicationId, medications.id))
      .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
      .limit(limitCount);
  } catch (error) {
    console.error('Database query failed fetching stock movements:', error);
    throw new Error('Failed to load stock movement ledger.', { cause: error });
  }
}

export async function saveProductImage(params: {
  filename: string;
  mimeType: string;
  buffer: Buffer;
  imageKind: 'packaging' | 'label';
  uploadedByUid: string;
}) {
  try {
    const id = randomUUID();
    const dataBase64 = params.buffer.toString('base64');

    const [saved] = await db
      .insert(productImages)
      .values({
        id,
        filename: params.filename,
        mimeType: params.mimeType,
        sizeBytes: params.buffer.length,
        dataBase64,
        imageKind: params.imageKind,
        uploadedByUid: params.uploadedByUid,
      })
      .returning({
        id: productImages.id,
        filename: productImages.filename,
        mimeType: productImages.mimeType,
        sizeBytes: productImages.sizeBytes,
        imageKind: productImages.imageKind,
        createdAt: productImages.createdAt,
      });

    return {
      ...saved,
      url: `/api/images/${saved.id}`,
    };
  } catch (error) {
    console.error('Database query failed saving product image:', error);
    throw new Error('Failed to store medication image.', { cause: error });
  }
}

export async function getProductImageById(id: string) {
  try {
    const rows = await db
      .select()
      .from(productImages)
      .where(eq(productImages.id, id))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed loading product image:', error);
    throw new Error('Failed to load medication image.', { cause: error });
  }
}

export async function adminUpdateMedicationListing(
  id: number,
  updates: {
    listingStatus?: 'approved' | 'pending' | 'paused';
    sellerName?: string;
    unitPriceCents?: number;
    reorderLevel?: number;
  },
  adminUid: string
): Promise<MedicationRecord | null> {
  try {
    const existing = await getMedicationById(id);
    if (!existing) {
      return null;
    }

    const [updated] = await db
      .update(medications)
      .set({
        listingStatus: updates.listingStatus ?? existing.listingStatus,
        sellerName:
          updates.sellerName !== undefined ? updates.sellerName.trim() : existing.sellerName,
        unitPriceCents:
          updates.unitPriceCents !== undefined ? updates.unitPriceCents : existing.unitPriceCents,
        reorderLevel:
          updates.reorderLevel !== undefined ? updates.reorderLevel : existing.reorderLevel,
        updatedByUid: adminUid,
        updatedAt: new Date(),
      })
      .where(eq(medications.id, id))
      .returning();

    return updated ?? null;
  } catch (error) {
    console.error('Database query failed updating listing controls:', error);
    throw new Error('Failed to update medication listing status.', { cause: error });
  }
}

