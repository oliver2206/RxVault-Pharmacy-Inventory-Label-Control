import { desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { medications, users, type UserRecord } from './schema.ts';

const PRIMARY_ADMIN_EMAIL = 'oliveriinathanieltolentino@gmail.com';
const SELF_ASSIGNABLE_ROLES = new Set([
  'Pharmacist',
  'Lead Pharmacist',
  'Pharmacy Technician',
  'Inventory Auditor',
  'Seller',
]);

export interface SyncUserInput {
  uid: string;
  email: string;
  displayName?: string;
  role?: string;
  pharmacyName?: string;
  licenseNumber?: string;
}

export interface UserWithSellerStats extends UserRecord {
  skuCount: number;
  totalUnits: number;
}

export async function getOrCreateUser(input: SyncUserInput): Promise<UserRecord> {
  try {
    const cleanEmail = input.email.trim();
    const cleanName = (input.displayName ?? '').trim();
    const requestedRole = (input.role ?? '').trim();
    const safeRole = SELF_ASSIGNABLE_ROLES.has(requestedRole) ? requestedRole : 'Pharmacist';
    const cleanPharmacy = (input.pharmacyName ?? '').trim() || 'Central Dispensary';
    const cleanLicense = (input.licenseNumber ?? '').trim();
    const isPrimaryAdmin = cleanEmail.toLowerCase() === PRIMARY_ADMIN_EMAIL;

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, input.uid))
      .limit(1);

    if (existing.length > 0) {
      const current = existing[0];
      const nextIsAdmin = current.isAdmin || isPrimaryAdmin;
      const nextRole =
        input.role !== undefined && SELF_ASSIGNABLE_ROLES.has(requestedRole)
          ? requestedRole
          : current.role;

      const [updated] = await db
        .update(users)
        .set({
          email: cleanEmail,
          displayName: cleanName || current.displayName,
          role: nextRole,
          isAdmin: nextIsAdmin,
          pharmacyName: input.pharmacyName !== undefined ? cleanPharmacy : current.pharmacyName,
          licenseNumber: input.licenseNumber !== undefined ? cleanLicense : current.licenseNumber,
          lastActiveAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.uid, input.uid))
        .returning();

      return updated;
    }

    // Claim any pre-provisioned seller account created from Seller Admin Panel
    const pendingByEmail = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${cleanEmail.toLowerCase()} AND ${users.uid} LIKE 'pending:%'`)
      .limit(1);

    if (pendingByEmail.length > 0) {
      const pre = pendingByEmail[0];
      const [claimed] = await db
        .update(users)
        .set({
          uid: input.uid,
          email: cleanEmail,
          displayName: pre.displayName || cleanName || cleanEmail.split('@')[0] || 'Seller',
          isAdmin: pre.isAdmin || isPrimaryAdmin,
          lastActiveAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, pre.id))
        .returning();

      return claimed;
    }

    const [{ totalUsers }] = await db
      .select({ totalUsers: sql<number>`count(*)::int` })
      .from(users);

    const shouldBeAdmin = isPrimaryAdmin || totalUsers === 0;

    const [inserted] = await db
      .insert(users)
      .values({
        uid: input.uid,
        email: cleanEmail,
        displayName: cleanName || cleanEmail.split('@')[0] || 'Pharmacist',
        role: shouldBeAdmin ? 'Admin' : safeRole,
        pharmacyName: cleanPharmacy,
        licenseNumber: cleanLicense,
        isAdmin: shouldBeAdmin,
        accountStatus: 'active',
        sellerStatus: 'approved',
        canManageInventory: true,
        maxSkuQuota: shouldBeAdmin ? 1000 : 250,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail,
          displayName: cleanName || cleanEmail.split('@')[0] || 'Pharmacist',
          lastActiveAt: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning();

    return inserted;
  } catch (error) {
    console.error('Database query failed during user sync:', error);
    throw new Error('Failed to synchronize user profile.', { cause: error });
  }
}

export async function getUserByUid(uid: string): Promise<UserRecord | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed fetching user:', error);
    throw new Error('Failed to load user profile.', { cause: error });
  }
}

export async function listAllUsersWithStats(): Promise<UserWithSellerStats[]> {
  try {
    const allUsers = await db.select().from(users).orderBy(desc(users.createdAt));
    const medStats = await db
      .select({
        createdByUid: medications.createdByUid,
        skuCount: sql<number>`count(*)::int`,
        totalUnits: sql<number>`coalesce(sum(${medications.quantity}), 0)::int`,
      })
      .from(medications)
      .groupBy(medications.createdByUid);

    const statsMap = new Map(
      medStats.map((row) => [
        row.createdByUid,
        { skuCount: row.skuCount, totalUnits: row.totalUnits },
      ])
    );

    return allUsers.map((user) => {
      const stats = statsMap.get(user.uid) ?? { skuCount: 0, totalUnits: 0 };
      return {
        ...user,
        skuCount: stats.skuCount,
        totalUnits: stats.totalUnits,
      };
    });
  } catch (error) {
    console.error('Database query failed listing seller accounts:', error);
    throw new Error('Failed to load seller accounts.', { cause: error });
  }
}

export async function adminUpdateUserControls(
  targetUid: string,
  updates: {
    role?: string;
    isAdmin?: boolean;
    accountStatus?: 'active' | 'suspended';
    sellerStatus?: 'approved' | 'pending' | 'suspended';
    canManageInventory?: boolean;
    maxSkuQuota?: number;
    pharmacyName?: string;
  }
): Promise<UserRecord | null> {
  try {
    const existing = await getUserByUid(targetUid);
    if (!existing) {
      return null;
    }

    const [updated] = await db
      .update(users)
      .set({
        role: updates.role !== undefined ? updates.role.trim() : existing.role,
        isAdmin: updates.isAdmin !== undefined ? updates.isAdmin : existing.isAdmin,
        accountStatus: updates.accountStatus ?? existing.accountStatus,
        sellerStatus: updates.sellerStatus ?? existing.sellerStatus,
        canManageInventory:
          updates.canManageInventory !== undefined
            ? updates.canManageInventory
            : existing.canManageInventory,
        maxSkuQuota: updates.maxSkuQuota !== undefined ? updates.maxSkuQuota : existing.maxSkuQuota,
        pharmacyName:
          updates.pharmacyName !== undefined ? updates.pharmacyName.trim() : existing.pharmacyName,
        updatedAt: new Date(),
      })
      .where(eq(users.uid, targetUid))
      .returning();

    return updated ?? null;
  } catch (error) {
    console.error('Database query failed updating seller controls:', error);
    throw new Error('Failed to update seller permissions.', { cause: error });
  }
}

export async function adminCreateSellerAccount(input: {
  uid?: string | null;
  email: string;
  displayName: string;
  role: string;
  pharmacyName: string;
  licenseNumber: string;
  sellerStatus: 'approved' | 'pending' | 'suspended';
  canManageInventory: boolean;
  maxSkuQuota: number;
  isAdmin: boolean;
}): Promise<UserRecord> {
  try {
    const cleanEmail = input.email.trim().toLowerCase();
    const existingByEmail = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${cleanEmail}`)
      .limit(1);

    if (existingByEmail.length > 0) {
      throw new Error('An account with this email already exists in the system.');
    }

    const assignedUid =
      input.uid && input.uid.trim() ? input.uid.trim() : `pending:${cleanEmail}`;

    const [created] = await db
      .insert(users)
      .values({
        uid: assignedUid,
        email: input.email.trim(),
        displayName: input.displayName.trim(),
        role: input.isAdmin ? 'Admin' : input.role.trim(),
        pharmacyName: input.pharmacyName.trim() || 'Central Dispensary',
        licenseNumber: input.licenseNumber.trim(),
        isAdmin: input.isAdmin,
        accountStatus: input.sellerStatus === 'suspended' ? 'suspended' : 'active',
        sellerStatus: input.sellerStatus,
        canManageInventory: input.canManageInventory,
        maxSkuQuota: input.maxSkuQuota,
      })
      .returning();

    return created;
  } catch (error) {
    if (error instanceof Error && error.message.includes('already exists')) {
      throw error;
    }
    console.error('Database query failed creating seller account:', error);
    throw new Error('Failed to create seller account.', { cause: error });
  }
}

