import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Eye,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Store,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { Medication, SellerAccountOverview } from '../types/pharmacy.ts';
import { ProductImage } from './ProductImage.tsx';

interface SellerAdminPanelProps {
  onInspectMedication: (medicationId: number) => void;
  onRefreshGlobalInventory: () => Promise<void>;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function formatPrice(cents: number): string {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
  }).format(cents / 100);
}

export function SellerAdminPanel({
  onInspectMedication,
  onRefreshGlobalInventory,
}: SellerAdminPanelProps) {
  const { getToken, profile, provisionSellerFirebaseAccount } = useAuth();

  const [subTab, setSubTab] = useState<'sellers' | 'listings'>('sellers');
  const [sellers, setSellers] = useState<SellerAccountOverview[]>([]);
  const [listings, setListings] = useState<Medication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Add Seller / Staff Account Modal State
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState('Seller');
  const [newPharmacy, setNewPharmacy] = useState('Central Dispensary');
  const [newLicense, setNewLicense] = useState('');
  const [newSellerStatus, setNewSellerStatus] = useState<'approved' | 'pending' | 'suspended'>(
    'approved'
  );
  const [newQuota, setNewQuota] = useState('250');
  const [newCanWrite, setNewCanWrite] = useState(true);
  const [creatingSeller, setCreatingSeller] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const fetchOverview = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const token = await getToken();
        const res = await fetch('/api/admin/overview', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Unable to load Seller Admin data.');
        }
        setSellers(data.sellers ?? []);
        setListings(data.medications ?? []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load admin panel.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [getToken]
  );

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const handleCreateSeller = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setToastMsg(null);

    const parsedQuota = Number.parseInt(newQuota, 10);
    if (Number.isNaN(parsedQuota) || parsedQuota < 0) {
      setCreateError('SKU quota must be a valid non-negative whole number.');
      return;
    }
    if (newPassword && newPassword.length < 6) {
      setCreateError('If providing a password, it must be at least 6 characters.');
      return;
    }

    setCreatingSeller(true);
    try {
      const firebaseResult = await provisionSellerFirebaseAccount({
        email: newEmail,
        password: newPassword || undefined,
        displayName: newName,
      });

      const token = await getToken();
      const res = await fetch('/api/admin/sellers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          uid: firebaseResult.uid,
          email: newEmail.trim(),
          password: newPassword || undefined,
          displayName: newName.trim(),
          role: newRole,
          pharmacyName: newPharmacy.trim(),
          licenseNumber: newLicense.trim(),
          sellerStatus: newSellerStatus,
          canManageInventory: newCanWrite,
          maxSkuQuota: parsedQuota,
          isAdmin: newRole === 'Admin',
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create seller account.');
      }

      setSellers((prev) => [{ ...data.seller, skuCount: 0, totalUnits: 0 }, ...prev]);
      setToastMsg(
        firebaseResult.note
          ? `Account created for ${newEmail.trim()}. ${firebaseResult.note}`
          : `Seller account created for ${newEmail.trim()} and ready for login.`
      );
      setAddModalOpen(false);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole('Seller');
      setNewPharmacy('Central Dispensary');
      setNewLicense('');
      setNewSellerStatus('approved');
      setNewQuota('250');
      setNewCanWrite(true);
      await onRefreshGlobalInventory();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create seller account.');
    } finally {
      setCreatingSeller(false);
    }
  };

  const updateSeller = async (
    targetUid: string,
    payload: {
      role?: string;
      isAdmin?: boolean;
      accountStatus?: 'active' | 'suspended';
      sellerStatus?: 'approved' | 'pending' | 'suspended';
      canManageInventory?: boolean;
      maxSkuQuota?: number;
      pharmacyName?: string;
    }
  ) => {
    setError(null);
    setToastMsg(null);
    setSavingKey(targetUid);
    try {
      const token = await getToken();
      const res = await fetch(`/api/admin/sellers/${encodeURIComponent(targetUid)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update seller permissions.');
      }
      setSellers((prev) =>
        prev.map((s) => (s.uid === targetUid ? { ...s, ...data.seller } : s))
      );
      setToastMsg('Seller account permissions updated.');
      await onRefreshGlobalInventory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update seller.');
    } finally {
      setSavingKey(null);
    }
  };

  const updateListing = async (
    medicationId: number,
    payload: {
      listingStatus?: 'approved' | 'pending' | 'paused';
      sellerName?: string;
      unitPriceCents?: number;
    }
  ) => {
    setError(null);
    setToastMsg(null);
    setSavingKey(`med-${medicationId}`);
    try {
      const token = await getToken();
      const res = await fetch(`/api/admin/medications/${medicationId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update product listing.');
      }
      setListings((prev) =>
        prev.map((m) => (m.id === medicationId ? data.medication : m))
      );
      setToastMsg('Medication listing status updated.');
      await onRefreshGlobalInventory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update listing.');
    } finally {
      setSavingKey(null);
    }
  };

  const stats = useMemo(() => {
    const totalAccounts = sellers.length;
    const approvedSellers = sellers.filter(
      (s) => s.accountStatus === 'active' && s.sellerStatus === 'approved'
    ).length;
    const suspendedAccounts = sellers.filter(
      (s) => s.accountStatus === 'suspended' || s.sellerStatus === 'suspended'
    ).length;
    const pausedListings = listings.filter((m) => m.listingStatus !== 'approved').length;
    return { totalAccounts, approvedSellers, suspendedAccounts, pausedListings };
  }, [sellers, listings]);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Store className="w-5 h-5 text-teal-700 shrink-0" />
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Seller Admin Control Center
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Create seller accounts, manage permissions &amp; SKU quotas, and moderate medication
              listings
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setSubTab('sellers')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'sellers'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Seller Accounts ({sellers.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('listings')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'listings'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Seller Listings ({listings.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setAddModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add Account</span>
          </button>

          <button
            type="button"
            onClick={() => fetchOverview(false)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Admin Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Registered Accounts</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 mt-1">
            {stats.totalAccounts}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Approved Active Sellers</p>
          <p className="font-mono text-2xl font-semibold text-emerald-700 mt-1">
            {stats.approvedSellers}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Suspended Accounts</p>
          <p
            className={`font-mono text-2xl font-semibold mt-1 ${
              stats.suspendedAccounts > 0 ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {stats.suspendedAccounts}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Paused / Pending Listings</p>
          <p
            className={`font-mono text-2xl font-semibold mt-1 ${
              stats.pausedListings > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {stats.pausedListings}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {toastMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
          <span>Loading Seller Admin records...</span>
        </div>
      ) : subTab === 'sellers' ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                  <th className="py-3 px-5">Seller / Staff Account</th>
                  <th className="py-3 px-4">Storefront / Branch</th>
                  <th className="py-3 px-4">Role &amp; Admin</th>
                  <th className="py-3 px-4">Seller Status</th>
                  <th className="py-3 px-4">Inventory Access</th>
                  <th className="py-3 px-4 text-right">SKUs / Quota</th>
                  <th className="py-3 px-5 text-right">Account Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {sellers.map((seller) => {
                  const isSelf = seller.uid === profile?.uid;
                  const isBusy = savingKey === seller.uid;
                  const isPendingAuth = seller.uid.startsWith('pending:');
                  return (
                    <tr key={seller.uid} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-slate-900">
                          {seller.displayName || 'Unnamed Account'}
                          {isSelf && (
                            <span className="text-[11px] font-normal text-teal-700 ml-1.5">
                              (You)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{seller.email}</div>
                        <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                          {isPendingAuth
                            ? 'Awaiting first sign-in'
                            : `Last active ${formatDateTime(seller.lastActiveAt)}`}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-slate-700">
                        <div>{seller.pharmacyName}</div>
                        {seller.licenseNumber && (
                          <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                            {seller.licenseNumber}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <select
                          value={seller.isAdmin ? 'Admin' : seller.role}
                          disabled={isBusy || isSelf}
                          onChange={(e) => {
                            const nextRole = e.target.value;
                            updateSeller(seller.uid, {
                              role: nextRole,
                              isAdmin: nextRole === 'Admin',
                            });
                          }}
                          aria-label={`Role for ${seller.email}`}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 disabled:bg-slate-100 disabled:text-slate-500"
                        >
                          <option value="Seller">Seller</option>
                          <option value="Pharmacist">Pharmacist</option>
                          <option value="Lead Pharmacist">Lead Pharmacist</option>
                          <option value="Pharmacy Technician">Pharmacy Technician</option>
                          <option value="Inventory Auditor">Inventory Auditor</option>
                          <option value="Admin">Admin</option>
                        </select>
                      </td>

                      <td className="py-3.5 px-4">
                        <select
                          value={seller.sellerStatus}
                          disabled={isBusy || isSelf}
                          onChange={(e) =>
                            updateSeller(seller.uid, {
                              sellerStatus: e.target.value as 'approved' | 'pending' | 'suspended',
                            })
                          }
                          aria-label={`Seller status for ${seller.email}`}
                          className={`rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium disabled:bg-slate-100 ${
                            seller.sellerStatus === 'approved'
                              ? 'text-emerald-700'
                              : seller.sellerStatus === 'pending'
                                ? 'text-amber-700'
                                : 'text-rose-700'
                          }`}
                        >
                          <option value="approved">Approved</option>
                          <option value="pending">Pending Review</option>
                          <option value="suspended">Suspended</option>
                        </select>
                      </td>

                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          disabled={isBusy || isSelf}
                          onClick={() =>
                            updateSeller(seller.uid, {
                              canManageInventory: !seller.canManageInventory,
                            })
                          }
                          className={`px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer ${
                            seller.canManageInventory
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {seller.canManageInventory ? 'Write Enabled' : 'Read-Only'}
                        </button>
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono">
                        <div className="text-slate-900 font-semibold">
                          {seller.skuCount} / {seller.maxSkuQuota}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {seller.totalUnits} units
                        </div>
                      </td>

                      <td className="py-3.5 px-5 text-right">
                        {isSelf ? (
                          <span className="text-[11px] font-medium text-slate-500">
                            Active Admin
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              updateSeller(seller.uid, {
                                accountStatus:
                                  seller.accountStatus === 'active' ? 'suspended' : 'active',
                              })
                            }
                            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                              seller.accountStatus === 'active'
                                ? 'border border-rose-200 text-rose-700 hover:bg-rose-50'
                                : 'bg-teal-700 text-white hover:bg-teal-800'
                            }`}
                          >
                            {isBusy
                              ? 'Saving...'
                              : seller.accountStatus === 'active'
                                ? 'Suspend'
                                : 'Reactivate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                  <th className="py-3 px-5">Medication &amp; Packaging</th>
                  <th className="py-3 px-4">Seller Storefront</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-4 text-right">Unit Price</th>
                  <th className="py-3 px-4">Listing Control</th>
                  <th className="py-3 px-5 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {listings.map((med) => {
                  const isBusy = savingKey === `med-${med.id}`;
                  return (
                    <tr key={med.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5">
                        <div className="flex items-center gap-3">
                          <ProductImage
                            src={med.packagingImageUrl || med.labelImageUrl}
                            alt={med.name}
                            title={med.sku}
                            className="w-12 h-9 rounded border border-slate-200 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{med.name}</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {med.sku} · NDC {med.ndcCode}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{med.sellerName}</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                        {med.quantity}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-700">
                        {formatPrice(med.unitPriceCents)}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={med.listingStatus}
                          disabled={isBusy}
                          onChange={(e) =>
                            updateListing(med.id, {
                              listingStatus: e.target.value as 'approved' | 'pending' | 'paused',
                            })
                          }
                          aria-label={`Listing control for ${med.name}`}
                          className={`rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium ${
                            med.listingStatus === 'approved'
                              ? 'text-emerald-700'
                              : med.listingStatus === 'pending'
                                ? 'text-amber-700'
                                : 'text-rose-700'
                          }`}
                        >
                          <option value="approved">Approved</option>
                          <option value="pending">Pending Review</option>
                          <option value="paused">Paused by Admin</option>
                        </select>
                      </td>
                      <td className="py-3 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => onInspectMedication(med.id)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-teal-700" />
                          <span>Inspect</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Add Seller / Staff Account Modal */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-seller-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3
                  id="add-seller-title"
                  className="font-display text-base font-semibold text-slate-900"
                >
                  Add Seller or Staff Account
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Create and assign permissions for a new pharmacy seller or staff member
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSeller} className="p-6 space-y-4">
              {createError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                  {createError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Marco Santos"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email / Gmail
                  </label>
                  <input
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="seller@rxvault.ph"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Initial Password (Optional for Google Sign-In accounts)
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 6 characters if using email/password login"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  >
                    <option value="Seller">Seller</option>
                    <option value="Pharmacist">Pharmacist</option>
                    <option value="Lead Pharmacist">Lead Pharmacist</option>
                    <option value="Pharmacy Technician">Pharmacy Technician</option>
                    <option value="Inventory Auditor">Inventory Auditor</option>
                    <option value="Admin">Admin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Storefront / Branch
                  </label>
                  <input
                    type="text"
                    required
                    value={newPharmacy}
                    onChange={(e) => setNewPharmacy(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Seller Status
                  </label>
                  <select
                    value={newSellerStatus}
                    onChange={(e) =>
                      setNewSellerStatus(
                        e.target.value as 'approved' | 'pending' | 'suspended'
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  >
                    <option value="approved">Approved</option>
                    <option value="pending">Pending Review</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">SKU Quota</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={newQuota}
                    onChange={(e) => setNewQuota(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    License #
                  </label>
                  <input
                    type="text"
                    value={newLicense}
                    onChange={(e) => setNewLicense(e.target.value)}
                    placeholder="RPH-44902"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-700 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newCanWrite}
                  onChange={(e) => setNewCanWrite(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
                <span>Allow seller to add, edit, and adjust medication stock</span>
              </label>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingSeller}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                >
                  {creatingSeller && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Create Seller Account</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
