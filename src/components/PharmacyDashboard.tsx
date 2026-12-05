import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Camera,
  ClipboardList,
  Edit3,
  Eye,
  History,
  Image as ImageIcon,
  LayoutGrid,
  LogOut,
  Menu,
  Package,
  Plus,
  Search,
  ShieldCheck,
  Store,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { Medication, StockMovement } from '../types/pharmacy.ts';
import { AccountSecurityPanel } from './AccountSecurityPanel.tsx';
import { LabelInspectorDrawer } from './LabelInspectorDrawer.tsx';
import { MedicationFormModal, type MedicationFormPayload } from './MedicationFormModal.tsx';
import { ProductImage } from './ProductImage.tsx';
import { SellerAdminPanel } from './SellerAdminPanel.tsx';
import { StockAdjustModal } from './StockAdjustModal.tsx';

type NavTab = 'inventory' | 'gallery' | 'ledger' | 'account' | 'admin';
type StockFilter = 'all' | 'in_stock' | 'low_stock' | 'cold_chain';
type InventoryViewMode = 'table' | 'grid';

function formatCurrency(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(cents / 100);
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function getStockState(med: Medication): {
  label: string;
  textClass: string;
  isLow: boolean;
} {
  if (med.quantity === 0) {
    return { label: 'Out of Stock', textClass: 'text-rose-700', isLow: true };
  }
  if (med.quantity <= med.reorderLevel) {
    return { label: 'Low Stock', textClass: 'text-amber-700', isLow: true };
  }
  return { label: 'In Stock', textClass: 'text-emerald-700', isLow: false };
}

export function PharmacyDashboard() {
  const { profile, firebaseUser, getToken, refreshProfile, signOut } = useAuth();

  const [activeTab, setActiveTab] = useState<NavTab>('inventory');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [medications, setMedications] = useState<Medication[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [viewMode, setViewMode] = useState<InventoryViewMode>('table');

  const [inspectingMedId, setInspectingMedId] = useState<number | null>(null);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingMed, setEditingMed] = useState<Medication | null>(null);
  const [adjustingMed, setAdjustingMed] = useState<Medication | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const authFetch = useCallback(
    async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const token = await getToken();
      const headers = new Headers(init.headers);
      headers.set('Authorization', `Bearer ${token}`);
      const res = await fetch(input, { ...init, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data;
    },
    [getToken]
  );

  const loadWorkspaceData = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingData(true);
      setDataError(null);
      try {
        const [medRes, movRes] = await Promise.all([
          authFetch('/api/medications'),
          authFetch('/api/movements'),
        ]);
        setMedications(medRes.medications ?? []);
        setMovements(movRes.movements ?? []);
      } catch (err) {
        setDataError(err instanceof Error ? err.message : 'Unable to load pharmacy records.');
      } finally {
        if (!silent) setLoadingData(false);
      }
    },
    [authFetch]
  );

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  // Authenticated SSE stream for instant cross-session inventory consistency
  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function subscribeToEvents() {
      try {
        const token = await getToken();
        const res = await fetch('/api/events', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) return;

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (active) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            if (frame.includes('event: inventory_changed')) {
              loadWorkspaceData(true);
              refreshProfile();
            }
          }
        }
      } catch {
        // Ignore abort on unmount
      }
    }

    subscribeToEvents();
    return () => {
      active = false;
      controller.abort();
    };
  }, [getToken, loadWorkspaceData, refreshProfile]);

  const uploadProductImageFile = useCallback(
    async (kind: 'packaging' | 'label', file: File): Promise<string> => {
      const token = await getToken();
      const formData = new FormData();
      formData.append('imageKind', kind);
      formData.append('image', file);

      const res = await fetch('/api/images', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to upload medication image.');
      }
      return data.image.url as string;
    },
    [getToken]
  );

  const handleAttachUploadedImage = useCallback(
    async (medicationId: number, kind: 'packaging' | 'label', file: File) => {
      const url = await uploadProductImageFile(kind, file);
      const patchPayload =
        kind === 'label' ? { labelImageUrl: url } : { packagingImageUrl: url };
      const res = await authFetch(`/api/medications/${medicationId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patchPayload),
      });
      const updated = res.medication as Medication;
      setMedications((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    },
    [authFetch, uploadProductImageFile]
  );

  const handleSaveMedication = useCallback(
    async (payload: MedicationFormPayload, editingId?: number) => {
      if (editingId) {
        const res = await authFetch(`/api/medications/${editingId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const updated = res.medication as Medication;
        setMedications((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      } else {
        const res = await authFetch('/api/medications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const created = res.medication as Medication;
        setMedications((prev) => [created, ...prev]);
        loadWorkspaceData(true);
      }
    },
    [authFetch, loadWorkspaceData]
  );

  const handleAdjustStock = useCallback(
    async (
      medicationId: number,
      delta: number,
      movementType: 'dispense' | 'restock' | 'audit_adjust',
      reason: string
    ) => {
      const res = await authFetch(`/api/medications/${medicationId}/adjust`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ delta, movementType, reason }),
      });
      const updated = res.medication as Medication;
      setMedications((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      loadWorkspaceData(true);
    },
    [authFetch, loadWorkspaceData]
  );

  const handleDeleteMedication = useCallback(
    async (id: number) => {
      setDeletingId(id);
      try {
        await authFetch(`/api/medications/${id}`, { method: 'DELETE' });
        setMedications((prev) => prev.filter((m) => m.id !== id));
        setConfirmDeleteId(null);
        if (inspectingMedId === id) setInspectingMedId(null);
        loadWorkspaceData(true);
      } catch (err) {
        setDataError(err instanceof Error ? err.message : 'Unable to delete medication.');
      } finally {
        setDeletingId(null);
      }
    },
    [authFetch, inspectingMedId, loadWorkspaceData]
  );

  const categories = useMemo(() => {
    const unique = Array.from(new Set(medications.map((m) => m.category))).sort();
    return ['All', ...unique];
  }, [medications]);

  const filteredMedications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return medications.filter((med) => {
      if (categoryFilter !== 'All' && med.category !== categoryFilter) {
        return false;
      }
      if (stockFilter === 'in_stock' && med.quantity <= med.reorderLevel) {
        return false;
      }
      if (stockFilter === 'low_stock' && med.quantity > med.reorderLevel) {
        return false;
      }
      if (
        stockFilter === 'cold_chain' &&
        !med.storageCondition.toLowerCase().includes('refrigerated') &&
        !med.category.toLowerCase().includes('cold')
      ) {
        return false;
      }
      if (!q) return true;
      return (
        med.name.toLowerCase().includes(q) ||
        med.genericName.toLowerCase().includes(q) ||
        med.sku.toLowerCase().includes(q) ||
        med.ndcCode.toLowerCase().includes(q) ||
        med.batchNumber.toLowerCase().includes(q)
      );
    });
  }, [medications, categoryFilter, stockFilter, searchQuery]);

  const metrics = useMemo(() => {
    const totalSkus = medications.length;
    const totalUnits = medications.reduce((sum, m) => sum + m.quantity, 0);
    const lowStockCount = medications.filter((m) => m.quantity <= m.reorderLevel).length;
    const totalValueCents = medications.reduce(
      (sum, m) => sum + m.quantity * m.unitPriceCents,
      0
    );
    return { totalSkus, totalUnits, lowStockCount, totalValueCents };
  }, [medications]);

  const inspectingMedication = useMemo(
    () => medications.find((m) => m.id === inspectingMedId) ?? null,
    [medications, inspectingMedId]
  );

  const tabTitles: Record<NavTab, string> = {
    inventory: 'Formulary Inventory',
    gallery: 'Packaging & Label Storage',
    ledger: 'Stock Movement Ledger',
    account: 'Account & Session Security',
    admin: 'Seller Admin Panel',
  };

  const navItems: { id: NavTab; label: string; icon: typeof Package }[] = [
    { id: 'inventory', label: 'Formulary Inventory', icon: ClipboardList },
    { id: 'gallery', label: 'Label & Packaging', icon: ImageIcon },
    { id: 'ledger', label: 'Stock Ledger', icon: History },
    { id: 'account', label: 'Account & Sync', icon: UserCheck },
    ...(profile?.isAdmin
      ? [{ id: 'admin' as const, label: 'Seller Admin', icon: Store }]
      : []),
  ];

  if (profile?.accountStatus === 'suspended' || profile?.sellerStatus === 'suspended') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
          <ShieldCheck className="w-8 h-8 text-rose-600 mx-auto" />
          <h1 className="font-display text-lg font-semibold text-slate-900">
            Seller Account Suspended
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Access for <strong>{profile.email}</strong> has been suspended by an administrator.
            Contact your pharmacy administrator to reactivate your seller permissions.
          </p>
          <button
            type="button"
            onClick={() => signOut()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-[248px] shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              RxVault
            </span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1" aria-label="Workspace navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-teal-50 text-teal-800'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-teal-700' : 'text-slate-400'
                    }`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate">
              {profile?.displayName || firebaseUser?.displayName || 'Pharmacist'}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {profile?.role || 'Pharmacist'} · {profile?.pharmacyName || 'Central Dispensary'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => signOut()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 text-slate-500" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-5 lg:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 hidden sm:inline truncate">
                {profile?.pharmacyName || 'Central Dispensary'}
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {tabTitles[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {(activeTab === 'inventory' || activeTab === 'gallery') && (
              <div className="relative hidden md:block w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, SKU, NDC, lot..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-teal-700 focus:outline-none"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setEditingMed(null);
                setFormModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Medication</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-8 max-w-[1440px] w-full mx-auto space-y-6">
          {/* KPI Summary Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Inventory summary">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Active Formulary SKUs</p>
              <p className="font-mono text-2xl font-semibold text-slate-900 mt-1">
                {metrics.totalSkus}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Total Units on Hand</p>
              <p className="font-mono text-2xl font-semibold text-slate-900 mt-1">
                {metrics.totalUnits.toLocaleString()}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Low-Stock Reorder Alerts</p>
              <p
                className={`font-mono text-2xl font-semibold mt-1 ${
                  metrics.lowStockCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {metrics.lowStockCount}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Inventory Valuation</p>
              <p className="font-mono text-2xl font-semibold text-slate-900 mt-1">
                {formatCurrency(metrics.totalValueCents)}
              </p>
            </div>
          </section>

          {dataError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-center justify-between gap-4 text-xs text-rose-800">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{dataError}</span>
              </div>
              <button
                type="button"
                onClick={() => loadWorkspaceData()}
                className="px-3 py-1.5 rounded-md bg-white border border-rose-200 font-medium text-rose-800 hover:bg-rose-100 cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {/* Inventory Tab */}
          {activeTab === 'inventory' && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {(
                      [
                        { id: 'all', label: 'All Medications' },
                        { id: 'in_stock', label: 'Optimal' },
                        { id: 'low_stock', label: 'Low Stock' },
                        { id: 'cold_chain', label: 'Cold Chain' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setStockFilter(tab.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          stockFilter === tab.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    aria-label="Filter by therapeutic category"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-teal-700 focus:outline-none"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat === 'All' ? 'All Categories' : cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <div className="md:hidden relative w-44">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search SKU/NDC"
                      className="w-full rounded-lg border border-slate-200 pl-8 pr-2 py-1.5 text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setViewMode('table')}
                      aria-label="Dense table view"
                      className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                        viewMode === 'table'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Table
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      aria-label="Packaging card grid view"
                      className={`px-2.5 py-1 text-xs font-medium rounded-md flex items-center gap-1 cursor-pointer ${
                        viewMode === 'grid'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>Cards</span>
                    </button>
                  </div>
                </div>
              </div>

              {loadingData ? (
                <div className="divide-y divide-slate-200">
                  {[1, 2, 3, 4, 5].map((row) => (
                    <div
                      key={row}
                      className="px-5 py-3.5 flex items-center justify-between gap-4 animate-pulse"
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="w-14 h-11 rounded-md bg-slate-200" />
                        <div className="space-y-2">
                          <div className="w-44 h-3.5 bg-slate-200 rounded" />
                          <div className="w-32 h-3 bg-slate-100 rounded" />
                        </div>
                      </div>
                      <div className="w-24 h-3.5 bg-slate-200 rounded" />
                    </div>
                  ))}
                </div>
              ) : filteredMedications.length === 0 ? (
                <div className="py-14 px-6 text-center max-w-md mx-auto">
                  <Package className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    No matching medications found
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 mb-5">
                    Adjust your search filter or register a new medication with its label and
                    packaging photo.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMed(null);
                      setFormModalOpen(true);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Medication</span>
                  </button>
                </div>
              ) : viewMode === 'table' ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                        <th className="py-3 px-5">Medication &amp; Packaging</th>
                        <th className="py-3 px-4">NDC &amp; Batch</th>
                        <th className="py-3 px-4">Storage</th>
                        <th className="py-3 px-4 text-right">On Hand</th>
                        <th className="py-3 px-4">Availability</th>
                        <th className="py-3 px-4 text-right">Unit Price</th>
                        <th className="py-3 px-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {filteredMedications.map((med) => {
                        const status = getStockState(med);
                        const isConfirmingDelete = confirmDeleteId === med.id;
                        return (
                          <tr key={med.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="py-3 px-5">
                              <div className="flex items-center gap-3.5">
                                <button
                                  type="button"
                                  onClick={() => setInspectingMedId(med.id)}
                                  title="Inspect packaging and label"
                                  className="shrink-0 rounded-md overflow-hidden border border-slate-200 hover:border-teal-600 transition-colors cursor-pointer"
                                >
                                  <ProductImage
                                    src={med.packagingImageUrl || med.labelImageUrl}
                                    alt={`${med.name} packaging`}
                                    title={med.sku}
                                    className="w-14 h-11"
                                  />
                                </button>
                                <div className="min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => setInspectingMedId(med.id)}
                                    className="font-semibold text-slate-900 hover:text-teal-800 text-left truncate block cursor-pointer"
                                  >
                                    {med.name}
                                  </button>
                                  <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                    {med.genericName} · {med.strength} · {med.dosageForm}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-mono text-slate-800">{med.ndcCode}</div>
                              <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                                Lot {med.batchNumber} · Exp {med.expiryDate}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-slate-600">{med.storageCondition}</td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                              {med.quantity}
                              <span className="text-slate-400 font-normal">
                                {' '}
                                / {med.reorderLevel}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              <span className={`font-medium ${status.textClass}`}>
                                {status.label}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-slate-700">
                              {formatCurrency(med.unitPriceCents)}
                            </td>
                            <td className="py-3 px-5 text-right">
                              {isConfirmingDelete ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={deletingId === med.id}
                                    onClick={() => handleDeleteMedication(med.id)}
                                    className="px-2.5 py-1 rounded bg-rose-600 text-white text-[11px] font-medium hover:bg-rose-700 cursor-pointer"
                                  >
                                    {deletingId === med.id ? 'Removing...' : 'Confirm'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 rounded border border-slate-300 text-slate-700 text-[11px] hover:bg-slate-100 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setInspectingMedId(med.id)}
                                    title="Inspect Label & Packaging"
                                    className="p-2 rounded-md text-slate-600 hover:text-teal-800 hover:bg-teal-50 transition-colors cursor-pointer"
                                  >
                                    <Eye className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setAdjustingMed(med)}
                                    title="Dispense or Restock"
                                    className="p-2 rounded-md text-slate-600 hover:text-teal-800 hover:bg-teal-50 transition-colors cursor-pointer"
                                  >
                                    <ArrowDownUp className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingMed(med);
                                      setFormModalOpen(true);
                                    }}
                                    title="Edit Medication"
                                    className="p-2 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(med.id)}
                                    title="Delete Medication"
                                    className="p-2 rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                  {filteredMedications.map((med) => {
                    const status = getStockState(med);
                    return (
                      <article
                        key={med.id}
                        className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col"
                      >
                        <button
                          type="button"
                          onClick={() => setInspectingMedId(med.id)}
                          className="block text-left cursor-pointer"
                        >
                          <ProductImage
                            src={med.packagingImageUrl || med.labelImageUrl}
                            alt={`${med.name} packaging`}
                            title={med.name}
                            subtitle={`NDC ${med.ndcCode}`}
                            className="aspect-[4/3] w-full border-b border-slate-200"
                          />
                        </button>
                        <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                          <div>
                            <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
                              <span>{med.sku}</span>
                              <span>NDC {med.ndcCode}</span>
                            </div>
                            <h3 className="font-display text-sm font-semibold text-slate-900 mt-1">
                              {med.name}
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {med.genericName} · {med.storageCondition}
                            </p>
                          </div>

                          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                            <div>
                              <span className="font-mono font-semibold text-slate-900">
                                {med.quantity} units
                              </span>
                              <span className="text-slate-400 mx-1.5">·</span>
                              <span className={`font-medium ${status.textClass}`}>
                                {status.label}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setInspectingMedId(med.id)}
                                className="px-2.5 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                Inspect Label
                              </button>
                              <button
                                type="button"
                                onClick={() => setAdjustingMed(med)}
                                className="px-2.5 py-1.5 rounded-md bg-teal-700 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
                              >
                                Adjust
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Packaging & Label Gallery Tab */}
          {activeTab === 'gallery' && (
            <section className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Medication Packaging &amp; Label Verification Gallery
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Click any medication to open the zoomable label inspector or upload updated
                    packaging photography.
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500">
                  {filteredMedications.length} verified records
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {filteredMedications.map((med) => (
                  <article
                    key={med.id}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
                  >
                    <div className="grid grid-cols-2 gap-px bg-slate-200 border-b border-slate-200">
                      <div className="bg-white">
                        <ProductImage
                          src={med.packagingImageUrl}
                          alt={`${med.name} outer packaging`}
                          title="Packaging"
                          className="aspect-[4/3] w-full"
                        />
                        <p className="px-2.5 py-1.5 text-[11px] text-slate-500 border-t border-slate-100">
                          Outer Packaging
                        </p>
                      </div>
                      <div className="bg-white">
                        <ProductImage
                          src={med.labelImageUrl || med.packagingImageUrl}
                          alt={`${med.name} prescription label`}
                          title="Rx Label"
                          className="aspect-[4/3] w-full"
                        />
                        <p className="px-2.5 py-1.5 text-[11px] text-slate-500 border-t border-slate-100">
                          Medication Label
                        </p>
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                      <div>
                        <h3 className="font-display text-sm font-semibold text-slate-900">
                          {med.name}
                        </h3>
                        <p className="text-xs font-mono text-slate-500 mt-1">
                          NDC {med.ndcCode} · Lot {med.batchNumber} · Exp {med.expiryDate}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setInspectingMedId(med.id)}
                        className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5 text-teal-700" />
                        <span>Zoom &amp; Upload Label Photos</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* Stock Movement Audit Ledger Tab */}
          {activeTab === 'ledger' && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Stock Movement Audit Ledger
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Chronological log of every intake, dispensation, and cycle count adjustment
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500">
                  {movements.length} recent entries
                </span>
              </div>

              {movements.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  No stock movement records logged yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                        <th className="py-3 px-5">Timestamp</th>
                        <th className="py-3 px-4">Medication</th>
                        <th className="py-3 px-4">Action</th>
                        <th className="py-3 px-4 text-right">Delta</th>
                        <th className="py-3 px-4 text-right">Balance</th>
                        <th className="py-3 px-4">Pharmacist</th>
                        <th className="py-3 px-5">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {movements.map((mov) => (
                        <tr key={mov.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-5 font-mono text-slate-500 whitespace-nowrap">
                            {formatTimestamp(mov.createdAt)}
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-medium text-slate-900">{mov.medicationName}</span>
                            <span className="text-slate-400 mx-1.5">·</span>
                            <span className="font-mono text-slate-500">{mov.sku}</span>
                          </td>
                          <td className="py-3 px-4 capitalize text-slate-700">
                            {mov.movementType.replace('_', ' ')}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono font-semibold ${
                              mov.quantityDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {mov.quantityDelta >= 0
                              ? `+${mov.quantityDelta}`
                              : mov.quantityDelta}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-slate-700">
                            {mov.previousQuantity} → {mov.newQuantity}
                          </td>
                          <td className="py-3 px-4 text-slate-600">{mov.userEmail}</td>
                          <td className="py-3 px-5 text-slate-600">{mov.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Account & Session Security Tab */}
          {activeTab === 'account' && <AccountSecurityPanel />}

          {/* Seller Admin Control Panel Tab */}
          {activeTab === 'admin' && profile?.isAdmin && (
            <SellerAdminPanel
              onInspectMedication={(medId) => setInspectingMedId(medId)}
              onRefreshGlobalInventory={() => loadWorkspaceData(true)}
            />
          )}
        </main>
      </div>

      {/* Drawers & Modals */}
      <LabelInspectorDrawer
        medication={inspectingMedication}
        onClose={() => setInspectingMedId(null)}
        onUploadImage={handleAttachUploadedImage}
      />

      <MedicationFormModal
        open={formModalOpen}
        editingMedication={editingMed}
        onClose={() => {
          setFormModalOpen(false);
          setEditingMed(null);
        }}
        onSave={handleSaveMedication}
        onUploadRawFile={uploadProductImageFile}
      />

      <StockAdjustModal
        medication={adjustingMed}
        onClose={() => setAdjustingMed(null)}
        onAdjust={handleAdjustStock}
      />
    </div>
  );
}
