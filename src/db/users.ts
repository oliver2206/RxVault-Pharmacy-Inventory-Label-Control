import crypto from 'node:crypto';
import { desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { medications, users, type UserRecord } from './schema.ts';
import {
  hashPassword,
  sanitizeUserRecord,
  verifyPassword,
  type SafeUserRecord,
} from '../lib/auth-crypto.ts';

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

export interface RegisterPasswordUserInput {
  uid?: string | null;
  email: string;
  password: string;
  displayName: string;
  role?: string;
  pharmacyName?: string;
  licenseNumber?: string;
}

export interface UserWithSellerStats extends SafeUserRecord {
  skuCount: number;
  totalUnits: number;
}

export async function getOrCreateUser(input: SyncUserInput): Promise<SafeUserRecord> {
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

      return sanitizeUserRecord(updated);
    }

    // Claim any pre-provisioned seller or local password account matching this email
    const existingByEmail = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${cleanEmail.toLowerCase()}`)
      .limit(1);

    if (existingByEmail.length > 0) {
      const pre = existingByEmail[0];
      if (pre.uid.startsWith('pending:') || pre.uid.startsWith('local:')) {
        const claimed = await db.transaction(async (tx) => {
          const [updatedUser] = await tx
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

          if (pre.uid !== input.uid) {
            await tx
              .update(medications)
              .set({ createdByUid: input.uid })
              .where(eq(medications.createdByUid, pre.uid));
            await tx
              .update(medications)
              .set({ updatedByUid: input.uid })
              .where(eq(medications.updatedByUid, pre.uid));
          }

          return updatedUser;
        });

        return sanitizeUserRecord(claimed);
      }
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

    return sanitizeUserRecord(inserted);
  } catch (error) {
    console.error('Database query failed during user sync:', error);
    throw new Error('Failed to synchronize user profile.', { cause: error });
  }
}

export async function registerUserWithPassword(
  input: RegisterPasswordUserInput
): Promise<SafeUserRecord> {
  try {
    const cleanEmail = input.email.trim();
    const lowerEmail = cleanEmail.toLowerCase();
    const cleanName = input.displayName.trim();
    const requestedRole = (input.role ?? '').trim();
    const safeRole = SELF_ASSIGNABLE_ROLES.has(requestedRole) ? requestedRole : 'Seller';
    const cleanPharmacy = (input.pharmacyName ?? '').trim() || 'Central Dispensary';
    const cleanLicense = (input.licenseNumber ?? '').trim();
    const isPrimaryAdmin = lowerEmail === PRIMARY_ADMIN_EMAIL;
    const passwordHash = hashPassword(input.password);

    const existing = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${lowerEmail}`)
      .limit(1);

    if (existing.length > 0) {
      const current = existing[0];
      if (current.uid.startsWith('pending:')) {
        const nextUid = input.uid?.trim() || `local:${crypto.randomUUID()}`;
        const [claimed] = await db
          .update(users)
          .set({
            uid: nextUid,
            email: cleanEmail,
            passwordHash,
            displayName: current.displayName || cleanName,
            pharmacyName: current.pharmacyName || cleanPharmacy,
            licenseNumber: current.licenseNumber || cleanLicense,
            isAdmin: current.isAdmin || isPrimaryAdmin,
            lastActiveAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(users.id, current.id))
          .returning();

        return sanitizeUserRecord(claimed);
      }

      throw new Error('An account with this email already exists. Please log in or change your password.');
    }

    const [{ totalUsers }] = await db
      .select({ totalUsers: sql<number>`count(*)::int` })
      .from(users);

    const shouldBeAdmin = isPrimaryAdmin || totalUsers === 0;
    const assignedUid = input.uid?.trim() || `local:${crypto.randomUUID()}`;

    const [inserted] = await db
      .insert(users)
      .values({
        uid: assignedUid,
        email: cleanEmail,
        passwordHash,
        displayName: cleanName || cleanEmail.split('@')[0] || 'Seller',
        role: shouldBeAdmin ? 'Admin' : safeRole,
        pharmacyName: cleanPharmacy,
        licenseNumber: cleanLicense,
        isAdmin: shouldBeAdmin,
        accountStatus: 'active',
        sellerStatus: 'approved',
        canManageInventory: true,
        maxSkuQuota: shouldBeAdmin ? 1000 : 250,
      })
      .returning();

    return sanitizeUserRecord(inserted);
  } catch (error) {
    if (error instanceof Error && error.message.includes('already exists')) {
      throw error;
    }
    console.error('Database query failed during password registration:', error);
    throw new Error('Failed to record user registration in database.', { cause: error });
  }
}

export async function authenticateUserWithPassword(
  email: string,
  password: string
): Promise<
  | { status: 'OK'; user: SafeUserRecord }
  | { status: 'NOT_FOUND' }
  | { status: 'NO_LOCAL_PASSWORD'; user: SafeUserRecord }
  | { status: 'INVALID_PASSWORD' }
> {
  try {
    const cleanEmail = email.trim().toLowerCase();
    const rows = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${cleanEmail}`)
      .limit(1);

    if (rows.length === 0) {
      return { status: 'NOT_FOUND' };
    }

    const record = rows[0];
    if (!record.passwordHash) {
      return { status: 'NO_LOCAL_PASSWORD', user: sanitizeUserRecord(record) };
    }

    if (!verifyPassword(password, record.passwordHash)) {
      return { status: 'INVALID_PASSWORD' };
    }

    const [updated] = await db
      .update(users)
      .set({
        lastActiveAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, record.id))
      .returning();

    return { status: 'OK', user: sanitizeUserRecord(updated) };
  } catch (error) {
    console.error('Database query failed authenticating password login:', error);
    throw new Error('Failed to verify login credentials.', { cause: error });
  }
}

export async function changeUserPasswordAuthenticated(params: {
  uid: string;
  currentPassword?: string;
  newPassword: string;
}): Promise<SafeUserRecord | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, params.uid)).limit(1);
    if (rows.length === 0) {
      return null;
    }
    const current = rows[0];

    if (current.passwordHash) {
      if (!params.currentPassword) {
        throw new Error('Please enter your current password to verify this change.');
      }
      if (!verifyPassword(params.currentPassword, current.passwordHash)) {
        throw new Error('Current password is incorrect.');
      }
    }

    const nextHash = hashPassword(params.newPassword);
    const [updated] = await db
      .update(users)
      .set({
        passwordHash: nextHash,
        updatedAt: new Date(),
      })
      .where(eq(users.id, current.id))
      .returning();

    return updated ? sanitizeUserRecord(updated) : null;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('current password') || error.message.includes('Current password'))
    ) {
      throw error;
    }
    console.error('Database query failed updating password:', error);
    throw new Error('Failed to update account password.', { cause: error });
  }
}

export async function changeUserPasswordPublic(params: {
  email: string;
  currentPassword: string;
  newPassword: string;
}): Promise<{ status: 'OK'; uid: string } | { status: 'NOT_FOUND' | 'NO_LOCAL_PASSWORD' | 'INVALID_PASSWORD' }> {
  try {
    const lowerEmail = params.email.trim().toLowerCase();
    const rows = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${lowerEmail}`)
      .limit(1);

    if (rows.length === 0) {
      return { status: 'NOT_FOUND' };
    }

    const current = rows[0];
    if (!current.passwordHash) {
      return { status: 'NO_LOCAL_PASSWORD' };
    }

    if (!verifyPassword(params.currentPassword, current.passwordHash)) {
      return { status: 'INVALID_PASSWORD' };
    }

    const nextHash = hashPassword(params.newPassword);
    await db
      .update(users)
      .set({
        passwordHash: nextHash,
        updatedAt: new Date(),
      })
      .where(eq(users.id, current.id));

    return { status: 'OK', uid: current.uid };
  } catch (error) {
    console.error('Database query failed updating password:', error);
    throw new Error('Failed to update password.', { cause: error });
  }
}

export async function getRawUserByUid(uid: string): Promise<UserRecord | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed fetching user:', error);
    throw new Error('Failed to load user profile.', { cause: error });
  }
}

export async function getUserByUid(uid: string): Promise<SafeUserRecord | null> {
  const row = await getRawUserByUid(uid);
  return row ? sanitizeUserRecord(row) : null;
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
        ...sanitizeUserRecord(user),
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
): Promise<SafeUserRecord | null> {
  try {
    const existing = await getRawUserByUid(targetUid);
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

    return updated ? sanitizeUserRecord(updated) : null;
  } catch (error) {
    console.error('Database query failed updating seller controls:', error);
    throw new Error('Failed to update seller permissions.', { cause: error });
  }
}

export async function adminCreateSellerAccount(input: {
  uid?: string | null;
  email: string;
  password?: string;
  displayName: string;
  role: string;
  pharmacyName: string;
  licenseNumber: string;
  sellerStatus: 'approved' | 'pending' | 'suspended';
  canManageInventory: boolean;
  maxSkuQuota: number;
  isAdmin: boolean;
}): Promise<SafeUserRecord> {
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

    const hasValidPassword = typeof input.password === 'string' && input.password.length >= 6;
    const assignedUid =
      input.uid && input.uid.trim()
        ? input.uid.trim()
        : hasValidPassword
          ? `local:${crypto.randomUUID()}`
          : `pending:${cleanEmail}`;

    const [created] = await db
      .insert(users)
      .values({
        uid: assignedUid,
        email: input.email.trim(),
        passwordHash: hasValidPassword ? hashPassword(input.password!) : null,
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

    return sanitizeUserRecord(created);
  } catch (error) {
    if (error instanceof Error && error.message.includes('already exists')) {
      throw error;
    }
    console.error('Database query failed creating seller account:', error);
    throw new Error('Failed to create seller account.', { cause: error });
  }
}
