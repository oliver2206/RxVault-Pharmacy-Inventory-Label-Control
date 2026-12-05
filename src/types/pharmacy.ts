export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: string;
  pharmacyName: string;
  licenseNumber: string;
  isAdmin: boolean;
  accountStatus: 'active' | 'suspended' | string;
  sellerStatus: 'approved' | 'pending' | 'suspended' | string;
  canManageInventory: boolean;
  maxSkuQuota: number;
  hasPassword?: boolean;
  lastActiveAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface SellerAccountOverview extends UserProfile {
  skuCount: number;
  totalUnits: number;
}

export interface Medication {
  id: number;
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
  packagingImageUrl: string;
  labelImageUrl: string;
  notes: string;
  listingStatus: 'approved' | 'pending' | 'paused' | string;
  sellerName: string;
  createdByUid: string;
  updatedByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface StockMovement {
  id: number;
  medicationId: number;
  medicationName: string;
  sku: string;
  userEmail: string;
  movementType: 'initial_stock' | 'dispense' | 'restock' | 'audit_adjust' | string;
  quantityDelta: number;
  previousQuantity: number;
  newQuantity: number;
  reason: string;
  createdAt: string;
}
