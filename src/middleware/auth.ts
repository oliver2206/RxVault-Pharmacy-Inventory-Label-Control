import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/users.ts';
import type { UserRecord } from '../db/schema.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: UserRecord;
}

const CACHE_TTL_MS = 30_000;
const syncedUidCache = new Map<string, { user: UserRecord; expiresAt: number }>();

export function invalidateUserCache(uid: string) {
  syncedUidCache.delete(uid);
}

export function cacheSyncedUser(user: UserRecord) {
  syncedUidCache.set(user.uid, {
    user,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Empty authentication token' });
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;

    const cached = syncedUidCache.get(decodedToken.uid);
    if (cached && cached.expiresAt > Date.now()) {
      req.dbUser = cached.user;
      return next();
    }

    const dbUser = await getOrCreateUser({
      uid: decodedToken.uid,
      email: decodedToken.email ?? `${decodedToken.uid}@pharmacy.local`,
      displayName: typeof decodedToken.name === 'string' ? decodedToken.name : undefined,
    });

    cacheSyncedUser(dbUser);
    req.dbUser = dbUser;
    return next();
  } catch (error) {
    console.error('Authentication verification failed:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token' });
  }
};

export const requireActiveAccount = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.dbUser) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (req.dbUser.accountStatus === 'suspended' || req.dbUser.sellerStatus === 'suspended') {
    return res.status(403).json({
      error: 'Your seller account has been suspended by an administrator.',
    });
  }
  return next();
};

export const requireInventoryPrivilege = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.dbUser) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (req.dbUser.accountStatus === 'suspended' || req.dbUser.sellerStatus === 'suspended') {
    return res.status(403).json({
      error: 'Your seller account has been suspended by an administrator.',
    });
  }
  if (!req.dbUser.isAdmin && !req.dbUser.canManageInventory) {
    return res.status(403).json({
      error: 'Inventory editing is disabled for your account by an administrator.',
    });
  }
  return next();
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.dbUser || !req.dbUser.isAdmin) {
    return res.status(403).json({ error: 'Forbidden: Administrator access required.' });
  }
  return next();
};
