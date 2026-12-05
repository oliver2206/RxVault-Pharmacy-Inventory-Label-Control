import 'dotenv/config';
import express, { type Response } from 'express';
import path from 'node:path';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  requireAuth,
  requireActiveAccount,
  requireInventoryPrivilege,
  requireAdmin,
  cacheSyncedUser,
  invalidateUserCache,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  adminCreateSellerAccount,
  adminUpdateUserControls,
  authenticateUserWithPassword,
  changeUserPasswordAuthenticated,
  changeUserPasswordPublic,
  getOrCreateUser,
  listAllUsersWithStats,
  registerUserWithPassword,
} from './src/db/users.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { signServerSessionToken } from './src/lib/auth-crypto.ts';
import {
  adjustMedicationStock,
  adminUpdateMedicationListing,
  createMedication,
  deleteMedication,
  ensureInitialFormularySeed,
  getMedicationById,
  getProductImageById,
  listMedications,
  listStockMovements,
  saveProductImage,
  updateMedication,
} from './src/db/inventory.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Real-time SSE subscriber registry for multi-client inventory consistency
const sseClients = new Set<Response>();

function broadcastInventoryEvent(type: string, payload: Record<string, unknown>) {
  const message = `event: ${type}\ndata: ${JSON.stringify({
    ...payload,
    timestamp: new Date().toISOString(),
  })}\n\n`;

  for (const client of sseClients) {
    try {
      client.write(message);
    } catch {
      sseClients.delete(client);
    }
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 4 * 1024 * 1024, // 4MB max per medication label/packaging photo
  },
});

function detectImageMimeFromMagicBytes(buffer: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function isValidImageReference(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/api/images/') || url.startsWith('/src/assets/images/')) {
    return !url.includes('..');
  }
  return false;
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Atomic Firebase -> PostgreSQL user profile synchronization
app.post('/api/auth/sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const firebaseUser = req.user!;
    const body = (req.body ?? {}) as Record<string, unknown>;

    const displayName =
      typeof body.displayName === 'string'
        ? body.displayName.slice(0, 120)
        : typeof firebaseUser.name === 'string'
          ? firebaseUser.name
          : undefined;

    const role =
      typeof body.role === 'string' && body.role.trim()
        ? body.role.trim().slice(0, 60)
        : undefined;

    const pharmacyName =
      typeof body.pharmacyName === 'string' && body.pharmacyName.trim()
        ? body.pharmacyName.trim().slice(0, 120)
        : undefined;

    const licenseNumber =
      typeof body.licenseNumber === 'string'
        ? body.licenseNumber.trim().slice(0, 60)
        : undefined;

    const syncedUser = await getOrCreateUser({
      uid: firebaseUser.uid,
      email: firebaseUser.email ?? `${firebaseUser.uid}@pharmacy.local`,
      displayName,
      role,
      pharmacyName,
      licenseNumber,
    });

    cacheSyncedUser(syncedUser);

    if (syncedUser.accountStatus === 'suspended' || syncedUser.sellerStatus === 'suspended') {
      return res.status(403).json({
        error: 'Your seller account has been suspended by an administrator.',
      });
    }

    res.json({ user: syncedUser });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to synchronize account.';
    res.status(500).json({ error: message });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.dbUser });
});

// Direct database-backed account registration (also links Firebase UID if Bearer token provided)
app.post('/api/auth/register', async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';

    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }
    if (!displayName) {
      return res.status(400).json({ error: 'Please enter your full name.' });
    }

    let verifiedFirebaseUid: string | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (token && !token.startsWith('rxv1.')) {
        try {
          const decoded = await adminAuth.verifyIdToken(token);
          if ((decoded.email ?? '').toLowerCase() === email.toLowerCase()) {
            verifiedFirebaseUid = decoded.uid;
          }
        } catch {
          // Proceed with database-local UID if Firebase token isn't present or expired
        }
      }
    }

    const registered = await registerUserWithPassword({
      uid: verifiedFirebaseUid,
      email: email.slice(0, 160),
      password,
      displayName: displayName.slice(0, 120),
      role: typeof body.role === 'string' ? body.role.slice(0, 60) : 'Seller',
      pharmacyName:
        typeof body.pharmacyName === 'string' ? body.pharmacyName.slice(0, 120) : 'Central Dispensary',
      licenseNumber:
        typeof body.licenseNumber === 'string' ? body.licenseNumber.slice(0, 60) : '',
    });

    cacheSyncedUser(registered);
    res.status(201).json({ registered: true, user: registered });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to register account.';
    const status = message.includes('already exists') ? 409 : 500;
    res.status(status).json({ error: message });
  }
});

// Direct database-backed email/password login
app.post('/api/auth/login', async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      return res.status(400).json({ error: 'Please provide both your email address and password.' });
    }

    const result = await authenticateUserWithPassword(email, password);
    if (result.status === 'NOT_FOUND') {
      return res.status(404).json({
        code: 'TRY_FIREBASE',
        error: 'Account not found in database. Please sign up first.',
      });
    }

    if (result.status === 'NO_LOCAL_PASSWORD') {
      return res.status(401).json({
        code: 'TRY_FIREBASE',
        error:
          'This account uses Google Sign-In and has no password set yet. Click "Continue with Google" or use "Forgot?" to set a password.',
      });
    }

    if (result.status === 'INVALID_PASSWORD') {
      return res.status(401).json({
        code: 'INVALID_PASSWORD',
        error: 'Incorrect email or password. Please verify your credentials and try again.',
      });
    }

    if (result.user.accountStatus === 'suspended' || result.user.sellerStatus === 'suspended') {
      return res.status(403).json({
        error: 'Your seller account has been suspended by an administrator.',
      });
    }

    cacheSyncedUser(result.user);
    const token = signServerSessionToken(result.user.uid);
    res.json({ user: result.user, token });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to authenticate.';
    res.status(500).json({ error: message });
  }
});

// Authenticated password change / set password (works for both Google and password sessions)
app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const currentPassword =
      typeof body.currentPassword === 'string' ? body.currentPassword : undefined;
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    }

    const updated = await changeUserPasswordAuthenticated({
      uid: req.dbUser!.uid,
      currentPassword,
      newPassword,
    });

    if (!updated) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    invalidateUserCache(updated.uid);
    cacheSyncedUser(updated);
    res.json({ updated: true, user: updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update password.';
    const status = message.toLowerCase().includes('current password') ? 401 : 500;
    res.status(status).json({ error: message });
  }
});

// Login-screen password change (verifies email + currentPassword against server hash)
app.post('/api/auth/change-password-public', async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const currentPassword =
      typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!currentPassword) {
      return res.status(400).json({ error: 'Please enter your current password.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    }

    const result = await changeUserPasswordPublic({
      email,
      currentPassword,
      newPassword,
    });

    if (result.status === 'NOT_FOUND') {
      return res.status(404).json({ error: 'No account found with that email address.' });
    }
    if (result.status === 'NO_LOCAL_PASSWORD') {
      return res.status(400).json({
        code: 'NO_LOCAL_PASSWORD',
        error:
          'This account currently uses Google Sign-In without a password. Sign in with Google and set a password in Account & Sync, or click Forgot? to reset via email.',
      });
    }
    if (result.status === 'INVALID_PASSWORD') {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    if (result.status !== 'OK') {
      return res.status(400).json({ error: 'Unable to update password.' });
    }

    invalidateUserCache(result.uid);
    res.json({ updated: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to change password.';
    res.status(500).json({ error: message });
  }
});

// Authenticated Server-Sent Events stream for real-time inventory synchronization
app.get('/api/events', requireAuth, (req: AuthRequest, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ uid: req.user?.uid })}\n\n`);
  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': keep-alive\n\n');
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
});

// Medication inventory list
app.get('/api/medications', requireAuth, requireActiveAccount, async (req: AuthRequest, res) => {
  try {
    if (req.dbUser) {
      await ensureInitialFormularySeed(req.dbUser);
    }
    const items = await listMedications();
    res.json({ medications: items });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load medications.';
    res.status(500).json({ error: message });
  }
});

// Create medication
app.post('/api/medications', requireAuth, requireInventoryPrivilege, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const requiredTextFields = [
      'sku',
      'ndcCode',
      'name',
      'genericName',
      'dosageForm',
      'strength',
      'category',
      'manufacturer',
      'batchNumber',
      'expiryDate',
      'storageCondition',
    ];

    for (const field of requiredTextFields) {
      if (typeof body[field] !== 'string' || !String(body[field]).trim()) {
        return res.status(400).json({ error: `Missing or invalid required field: ${field}` });
      }
    }

    const quantity = Number(body.quantity ?? 0);
    const reorderLevel = Number(body.reorderLevel ?? 25);
    const unitPriceCents = Number(body.unitPriceCents ?? 0);

    if (
      !Number.isInteger(quantity) ||
      quantity < 0 ||
      !Number.isInteger(reorderLevel) ||
      reorderLevel < 0 ||
      !Number.isInteger(unitPriceCents) ||
      unitPriceCents < 0
    ) {
      return res
        .status(400)
        .json({ error: 'Quantity, reorder level, and price must be non-negative integers.' });
    }

    const packagingImageUrl =
      typeof body.packagingImageUrl === 'string' ? body.packagingImageUrl.trim() : '';
    const labelImageUrl = typeof body.labelImageUrl === 'string' ? body.labelImageUrl.trim() : '';

    if (!isValidImageReference(packagingImageUrl) || !isValidImageReference(labelImageUrl)) {
      return res.status(400).json({ error: 'Invalid product image path reference.' });
    }

    const created = await createMedication(
      {
        sku: String(body.sku).slice(0, 40),
        ndcCode: String(body.ndcCode).slice(0, 40),
        name: String(body.name).slice(0, 140),
        genericName: String(body.genericName).slice(0, 140),
        dosageForm: String(body.dosageForm).slice(0, 80),
        strength: String(body.strength).slice(0, 60),
        category: String(body.category).slice(0, 80),
        manufacturer: String(body.manufacturer).slice(0, 120),
        batchNumber: String(body.batchNumber).slice(0, 60),
        expiryDate: String(body.expiryDate).slice(0, 20),
        storageCondition: String(body.storageCondition).slice(0, 80),
        quantity,
        reorderLevel,
        unitPriceCents,
        packagingImageUrl,
        labelImageUrl,
        notes: typeof body.notes === 'string' ? body.notes.slice(0, 500) : '',
      },
      req.dbUser!
    );

    broadcastInventoryEvent('inventory_changed', {
      action: 'created',
      medicationId: created.id,
      sku: created.sku,
    });

    res.status(201).json({ medication: created });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create medication.';
    const status = message.includes('already exists') ? 409 : 500;
    res.status(status).json({ error: message });
  }
});

// Update medication metadata or label/packaging photos
app.patch('/api/medications/:id', requireAuth, requireInventoryPrivilege, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid medication ID.' });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const packagingImageUrl =
      typeof body.packagingImageUrl === 'string' ? body.packagingImageUrl.trim() : undefined;
    const labelImageUrl =
      typeof body.labelImageUrl === 'string' ? body.labelImageUrl.trim() : undefined;

    if (
      (packagingImageUrl !== undefined && !isValidImageReference(packagingImageUrl)) ||
      (labelImageUrl !== undefined && !isValidImageReference(labelImageUrl))
    ) {
      return res.status(400).json({ error: 'Invalid product image reference.' });
    }

    const reorderLevel =
      body.reorderLevel !== undefined ? Number(body.reorderLevel) : undefined;
    const unitPriceCents =
      body.unitPriceCents !== undefined ? Number(body.unitPriceCents) : undefined;

    if (
      (reorderLevel !== undefined && (!Number.isInteger(reorderLevel) || reorderLevel < 0)) ||
      (unitPriceCents !== undefined && (!Number.isInteger(unitPriceCents) || unitPriceCents < 0))
    ) {
      return res.status(400).json({ error: 'Reorder level and price must be non-negative integers.' });
    }

    const updated = await updateMedication(
      id,
      {
        ndcCode: typeof body.ndcCode === 'string' ? body.ndcCode.slice(0, 40) : undefined,
        name: typeof body.name === 'string' ? body.name.slice(0, 140) : undefined,
        genericName:
          typeof body.genericName === 'string' ? body.genericName.slice(0, 140) : undefined,
        dosageForm: typeof body.dosageForm === 'string' ? body.dosageForm.slice(0, 80) : undefined,
        strength: typeof body.strength === 'string' ? body.strength.slice(0, 60) : undefined,
        category: typeof body.category === 'string' ? body.category.slice(0, 80) : undefined,
        manufacturer:
          typeof body.manufacturer === 'string' ? body.manufacturer.slice(0, 120) : undefined,
        batchNumber:
          typeof body.batchNumber === 'string' ? body.batchNumber.slice(0, 60) : undefined,
        expiryDate: typeof body.expiryDate === 'string' ? body.expiryDate.slice(0, 20) : undefined,
        storageCondition:
          typeof body.storageCondition === 'string'
            ? body.storageCondition.slice(0, 80)
            : undefined,
        reorderLevel,
        unitPriceCents,
        packagingImageUrl,
        labelImageUrl,
        notes: typeof body.notes === 'string' ? body.notes.slice(0, 500) : undefined,
      },
      req.dbUser!
    );

    if (!updated) {
      return res.status(404).json({ error: 'Medication not found.' });
    }

    broadcastInventoryEvent('inventory_changed', {
      action: 'updated',
      medicationId: updated.id,
      sku: updated.sku,
    });

    res.json({ medication: updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update medication.';
    res.status(500).json({ error: message });
  }
});

// Atomic stock dispense / restock / audit adjustment
app.post('/api/medications/:id/adjust', requireAuth, requireInventoryPrivilege, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid medication ID.' });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const delta = Number(body.delta);
    const movementType = body.movementType;
    const reason = typeof body.reason === 'string' ? body.reason.slice(0, 240) : '';

    if (!Number.isInteger(delta) || delta === 0) {
      return res.status(400).json({ error: 'Stock adjustment delta must be a non-zero integer.' });
    }

    if (
      movementType !== 'dispense' &&
      movementType !== 'restock' &&
      movementType !== 'audit_adjust'
    ) {
      return res.status(400).json({ error: 'Invalid stock movement type.' });
    }

    const updated = await adjustMedicationStock(id, delta, movementType, reason, req.dbUser!);
    if (!updated) {
      return res.status(404).json({ error: 'Medication not found.' });
    }

    broadcastInventoryEvent('inventory_changed', {
      action: 'stock_adjusted',
      medicationId: updated.id,
      quantity: updated.quantity,
    });

    res.json({ medication: updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to adjust stock.';
    const status = message.startsWith('Insufficient stock') ? 409 : 500;
    res.status(status).json({ error: message });
  }
});

app.delete('/api/medications/:id', requireAuth, requireInventoryPrivilege, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid medication ID.' });
    }

    const existing = await getMedicationById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Medication not found.' });
    }

    await deleteMedication(id);
    broadcastInventoryEvent('inventory_changed', {
      action: 'deleted',
      medicationId: id,
    });

    res.json({ deleted: true, id });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete medication.';
    res.status(500).json({ error: message });
  }
});

// Stock movement audit ledger
app.get('/api/movements', requireAuth, requireActiveAccount, async (_req: AuthRequest, res) => {
  try {
    const movements = await listStockMovements(50);
    res.json({ movements });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load stock movements.';
    res.status(500).json({ error: message });
  }
});

// Seller Admin Panel overview (Admin only)
app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const [sellers, catalog, movements] = await Promise.all([
      listAllUsersWithStats(),
      listMedications(),
      listStockMovements(25),
    ]);
    res.json({ sellers, medications: catalog, movements });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load admin overview.';
    res.status(500).json({ error: message });
  }
});

// Admin create / pre-provision a new seller or staff account
app.post('/api/admin/sellers', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';

    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (!displayName) {
      return res.status(400).json({ error: 'Please provide the account holder full name.' });
    }

    const sellerStatus =
      body.sellerStatus === 'approved' ||
      body.sellerStatus === 'pending' ||
      body.sellerStatus === 'suspended'
        ? body.sellerStatus
        : 'approved';

    const maxSkuQuota = body.maxSkuQuota !== undefined ? Number(body.maxSkuQuota) : 250;
    if (!Number.isInteger(maxSkuQuota) || maxSkuQuota < 0) {
      return res.status(400).json({ error: 'SKU quota must be a non-negative integer.' });
    }

    const role =
      typeof body.role === 'string' && body.role.trim()
        ? body.role.trim().slice(0, 60)
        : 'Seller';

    const password = typeof body.password === 'string' ? body.password : undefined;
    if (password && password.length < 6) {
      return res.status(400).json({ error: 'If setting a password, it must be at least 6 characters.' });
    }

    const created = await adminCreateSellerAccount({
      uid: typeof body.uid === 'string' ? body.uid.slice(0, 128) : null,
      email: email.slice(0, 160),
      password,
      displayName: displayName.slice(0, 120),
      role,
      pharmacyName:
        typeof body.pharmacyName === 'string' && body.pharmacyName.trim()
          ? body.pharmacyName.trim().slice(0, 120)
          : 'Central Dispensary',
      licenseNumber:
        typeof body.licenseNumber === 'string' ? body.licenseNumber.trim().slice(0, 60) : '',
      sellerStatus,
      canManageInventory:
        typeof body.canManageInventory === 'boolean' ? body.canManageInventory : true,
      maxSkuQuota,
      isAdmin: role === 'Admin' || body.isAdmin === true,
    });

    broadcastInventoryEvent('inventory_changed', {
      action: 'seller_created',
      targetUid: created.uid,
    });

    res.status(201).json({ seller: created });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create seller account.';
    const status = message.includes('already exists') ? 409 : 500;
    res.status(status).json({ error: message });
  }
});

// Admin control over seller account status, role, permissions & SKU quota
app.patch('/api/admin/sellers/:uid', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetUid = req.params.uid;
    if (!targetUid) {
      return res.status(400).json({ error: 'Invalid seller UID.' });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const isSelf = req.dbUser?.uid === targetUid;

    if (
      isSelf &&
      (body.accountStatus === 'suspended' ||
        body.sellerStatus === 'suspended' ||
        body.isAdmin === false)
    ) {
      return res
        .status(400)
        .json({ error: 'Cannot suspend or remove admin privileges from your own active account.' });
    }

    const accountStatus =
      body.accountStatus === 'active' || body.accountStatus === 'suspended'
        ? body.accountStatus
        : undefined;
    const sellerStatus =
      body.sellerStatus === 'approved' ||
      body.sellerStatus === 'pending' ||
      body.sellerStatus === 'suspended'
        ? body.sellerStatus
        : undefined;

    const maxSkuQuota = body.maxSkuQuota !== undefined ? Number(body.maxSkuQuota) : undefined;
    if (maxSkuQuota !== undefined && (!Number.isInteger(maxSkuQuota) || maxSkuQuota < 0)) {
      return res.status(400).json({ error: 'SKU quota must be a non-negative integer.' });
    }

    const updated = await adminUpdateUserControls(targetUid, {
      role: typeof body.role === 'string' ? body.role.slice(0, 60) : undefined,
      isAdmin: typeof body.isAdmin === 'boolean' ? body.isAdmin : undefined,
      accountStatus,
      sellerStatus,
      canManageInventory:
        typeof body.canManageInventory === 'boolean' ? body.canManageInventory : undefined,
      maxSkuQuota,
      pharmacyName:
        typeof body.pharmacyName === 'string' && body.pharmacyName.trim()
          ? body.pharmacyName.slice(0, 120)
          : undefined,
    });

    if (!updated) {
      return res.status(404).json({ error: 'Seller account not found.' });
    }

    invalidateUserCache(targetUid);
    broadcastInventoryEvent('inventory_changed', {
      action: 'seller_updated',
      targetUid,
    });

    res.json({ seller: updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update seller controls.';
    res.status(500).json({ error: message });
  }
});

// Admin control over seller medication listings (approve / pause / seller attribution)
app.patch('/api/admin/medications/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid medication ID.' });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const listingStatus =
      body.listingStatus === 'approved' ||
      body.listingStatus === 'pending' ||
      body.listingStatus === 'paused'
        ? body.listingStatus
        : undefined;

    const unitPriceCents =
      body.unitPriceCents !== undefined ? Number(body.unitPriceCents) : undefined;
    const reorderLevel =
      body.reorderLevel !== undefined ? Number(body.reorderLevel) : undefined;

    if (
      (unitPriceCents !== undefined && (!Number.isInteger(unitPriceCents) || unitPriceCents < 0)) ||
      (reorderLevel !== undefined && (!Number.isInteger(reorderLevel) || reorderLevel < 0))
    ) {
      return res.status(400).json({ error: 'Unit price and reorder level must be non-negative integers.' });
    }

    const updated = await adminUpdateMedicationListing(
      id,
      {
        listingStatus,
        sellerName:
          typeof body.sellerName === 'string' && body.sellerName.trim()
            ? body.sellerName.slice(0, 120)
            : undefined,
        unitPriceCents,
        reorderLevel,
      },
      req.user!.uid
    );

    if (!updated) {
      return res.status(404).json({ error: 'Medication not found.' });
    }

    broadcastInventoryEvent('inventory_changed', {
      action: 'listing_updated',
      medicationId: updated.id,
    });

    res.json({ medication: updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update listing.';
    res.status(500).json({ error: message });
  }
});

// Product image storage upload (PostgreSQL binary storage)
app.post('/api/images', requireAuth, requireInventoryPrivilege, upload.single('image'), async (req: AuthRequest, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided.' });
    }

    const detectedMime = detectImageMimeFromMagicBytes(req.file.buffer);
    if (!detectedMime) {
      return res.status(400).json({
        error: 'Unsupported image format. Upload a valid JPEG, PNG, or WebP medication label photo.',
      });
    }

    const rawKind = req.body?.imageKind;
    const imageKind = rawKind === 'label' ? 'label' : 'packaging';
    const safeFilename = path
      .basename(req.file.originalname || 'medication-label.jpg')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);

    const saved = await saveProductImage({
      filename: safeFilename,
      mimeType: detectedMime,
      buffer: req.file.buffer,
      imageKind,
      uploadedByUid: req.user!.uid,
    });

    res.status(201).json({ image: saved });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to upload medication image.';
    res.status(500).json({ error: message });
  }
});

// Serve stored medication packaging / label image
app.get('/api/images/:id', async (req, res) => {
  try {
    const id = req.params.id;
    if (!/^[a-zA-Z0-9-]+$/.test(id)) {
      return res.status(400).json({ error: 'Invalid image ID.' });
    }

    const image = await getProductImageById(id);
    if (!image) {
      return res.status(404).json({ error: 'Image not found.' });
    }

    const buffer = Buffer.from(image.dataBase64, 'base64');
    res.setHeader('Content-Type', image.mimeType);
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load image.';
    res.status(500).json({ error: message });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pharmacy inventory server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
