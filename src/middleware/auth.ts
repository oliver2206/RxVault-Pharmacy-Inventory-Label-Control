import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifyServerSessionToken, type SafeUserRecord } from '../lib/auth-crypto.ts';
import { getOrCreateUser, getUserByUid } from '../db/users.ts';

export interface AuthenticatedPrincipal {
  uid: string;
  email?: string;
  name?: string;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken | AuthenticatedPrincipal;
  dbUser?: SafeUserRecord;
  authMode?: 'firebase' | 'server';
}

const CACHE_TTL_MS = 30_000;
const syncedUidCache = new Map<string, { user: SafeUserRecord; expiresAt: number }>();

export function invalidateUserCache(uid: string) {
  syncedUidCache.delete(uid);
}

export function cacheSyncedUser(user: SafeUserRecord) {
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

  // 1. Check signed server session token (`rxv1.*`)
  if (token.startsWith('rxv1.')) {
    const verified = verifyServerSessionToken(token);
    if (!verified) {
      return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token' });
    }

    try {
      const cached = syncedUidCache.get(verified.uid);
      let dbUser: SafeUserRecord | null = null;
      if (cached && cached.expiresAt > Date.now()) {
        dbUser = cached.user;
      } else {
        dbUser = await getUserByUid(verified.uid);
        if (dbUser) {
          cacheSyncedUser(dbUser);
        }
      }

      if (!dbUser) {
        return res.status(401).json({ error: 'Unauthorized: Account no longer exists' });
      }

      req.authMode = 'server';
      req.dbUser = dbUser;
      req.user = {
        uid: dbUser.uid,
        email: dbUser.email,
        name: dbUser.displayName,
      };

      return next();
    } catch (error) {
      console.error('Server session verification failed:', error);
      return res.status(500).json({ error: 'Failed to verify session' });
    }
  }

  // 2. Otherwise verify Firebase ID token
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.authMode = 'firebase';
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
