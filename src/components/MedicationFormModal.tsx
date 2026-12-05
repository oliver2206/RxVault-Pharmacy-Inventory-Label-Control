import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Loader2, Upload, X } from 'lucide-react';
import type { Medication } from '../types/pharmacy.ts';
import { ProductImage } from './ProductImage.tsx';

export interface MedicationFormPayload {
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
}

interface MedicationFormModalProps {
  open: boolean;
  editingMedication: Medication | null;
  onClose: () => void;
  onSave: (payload: MedicationFormPayload, editingId?: number) => Promise<void>;
  onUploadRawFile: (kind: 'packaging' | 'label', file: File) => Promise<string>;
}

const DEFAULT_CATEGORIES = [
  'Antibiotics',
  'Cardiovascular',
  'Endocrinology',
  'Cold Chain Biologics',
  'Analgesics',
  'Respiratory',
  'Dermatology',
];

export function MedicationFormModal({
  open,
  editingMedication,
  onClose,
  onSave,
  onUploadRawFile,
}: MedicationFormModalProps) {
  const [sku, setSku] = useState('');
  const [ndcCode, setNdcCode] = useState('');
  const [name, setName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [dosageForm, setDosageForm] = useState('Tablet');
  const [strength, setStrength] = useState('');
  const [category, setCategory] = useState('Antibiotics');
  const [manufacturer, setManufacturer] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('2027-12-31');
  const [storageCondition, setStorageCondition] = useState('Room Temp (20-25°C)');
  const [quantity, setQuantity] = useState('50');
  const [reorderLevel, setReorderLevel] = useState('25');
  const [unitPriceDollars, setUnitPriceDollars] = useState('12.50');
  const [packagingImageUrl, setPackagingImageUrl] = useState('');
  const [labelImageUrl, setLabelImageUrl] = useState('');
  const [notes, setNotes] = useState('');

  const [uploadingSlot, setUploadingSlot] = useState<'packaging' | 'label' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pkgInputRef = useRef<HTMLInputElement | null>(null);
  const lblInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingMedication) {
      setSku(editingMedication.sku);
      setNdcCode(editingMedication.ndcCode);
      setName(editingMedication.name);
      setGenericName(editingMedication.genericName);
      setDosageForm(editingMedication.dosageForm);
      setStrength(editingMedication.strength);
      setCategory(editingMedication.category);
      setManufacturer(editingMedication.manufacturer);
      setBatchNumber(editingMedication.batchNumber);
      setExpiryDate(editingMedication.expiryDate);
      setStorageCondition(editingMedication.storageCondition);
      setQuantity(String(editingMedication.quantity));
      setReorderLevel(String(editingMedication.reorderLevel));
      setUnitPriceDollars((editingMedication.unitPriceCents / 100).toFixed(2));
      setPackagingImageUrl(editingMedication.packagingImageUrl);
      setLabelImageUrl(editingMedication.labelImageUrl);
      setNotes(editingMedication.notes);
    } else {
      setSku('');
      setNdcCode('');
      setName('');
      setGenericName('');
      setDosageForm('Tablet');
      setStrength('');
      setCategory('Antibiotics');
      setManufacturer('');
      setBatchNumber('');
      setExpiryDate('2027-12-31');
      setStorageCondition('Room Temp (20-25°C)');
      setQuantity('50');
      setReorderLevel('25');
      setUnitPriceDollars('12.50');
      setPackagingImageUrl('');
      setLabelImageUrl('');
      setNotes('');
    }
  }, [open, editingMedication]);

  if (!open) return null;

  const handleImageSelect = async (
    slot: 'packaging' | 'label',
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError(null);
    setUploadingSlot(slot);
    try {
      const url = await onUploadRawFile(slot, file);
      if (slot === 'packaging') {
        setPackagingImageUrl(url);
        if (!labelImageUrl) setLabelImageUrl(url);
      } else {
        setLabelImageUrl(url);
        if (!packagingImageUrl) setPackagingImageUrl(url);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedQty = Number.parseInt(quantity, 10);
    const parsedReorder = Number.parseInt(reorderLevel, 10);
    const parsedPriceCents = Math.round(Number.parseFloat(unitPriceDollars || '0') * 100);

    if (
      Number.isNaN(parsedQty) ||
      parsedQty < 0 ||
      Number.isNaN(parsedReorder) ||
      parsedReorder < 0 ||
      Number.isNaN(parsedPriceCents) ||
      parsedPriceCents < 0
    ) {
      setError('Quantity, reorder threshold, and unit price must be valid non-negative numbers.');
      return;
    }

    setSubmitting(true);
    try {
      await onSave(
        {
          sku: sku.trim().toUpperCase(),
          ndcCode: ndcCode.trim(),
          name: name.trim(),
          genericName: genericName.trim(),
          dosageForm: dosageForm.trim(),
          strength: strength.trim(),
          category: category.trim(),
          manufacturer: manufacturer.trim(),
          batchNumber: batchNumber.trim(),
          expiryDate: expiryDate.trim(),
          storageCondition: storageCondition.trim(),
          quantity: parsedQty,
          reorderLevel: parsedReorder,
          unitPriceCents: parsedPriceCents,
          packagingImageUrl,
          labelImageUrl,
          notes: notes.trim(),
        },
        editingMedication?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save medication.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="med-form-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="med-form-title" className="font-display text-lg font-semibold text-slate-900">
              {editingMedication ? `Edit ${editingMedication.name}` : 'Register New Medication'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload clear packaging and prescription label photos for clinical verification
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close medication form"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-lg p-3 bg-slate-50 flex items-center gap-3.5">
              <ProductImage
                src={packagingImageUrl}
                alt="Packaging preview"
                title="Packaging"
                className="w-20 h-16 rounded-md shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-slate-800">Outer Packaging Photo</p>
                <p className="text-[11px] text-slate-500 mt-0.5">JPEG, PNG or WebP (max 4MB)</p>
                <input
                  ref={pkgInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => handleImageSelect('packaging', e)}
                />
                <button
                  type="button"
                  onClick={() => pkgInputRef.current?.click()}
                  disabled={uploadingSlot !== null}
                  className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  {uploadingSlot === 'packaging' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-teal-700" />
                  )}
                  <span>{packagingImageUrl ? 'Replace Photo' : 'Upload Packaging'}</span>
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-3 bg-slate-50 flex items-center gap-3.5">
              <ProductImage
                src={labelImageUrl}
                alt="Label preview"
                title="Rx Label"
                className="w-20 h-16 rounded-md shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-slate-800">Medication Label Close-Up</p>
                <p className="text-[11px] text-slate-500 mt-0.5">Shows NDC, dosage &amp; warnings</p>
                <input
                  ref={lblInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => handleImageSelect('label', e)}
                />
                <button
                  type="button"
                  onClick={() => lblInputRef.current?.click()}
                  disabled={uploadingSlot !== null}
                  className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  {uploadingSlot === 'label' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700" />
                  ) : (
                    <Camera className="w-3.5 h-3.5 text-teal-700" />
                  )}
                  <span>{labelImageUrl ? 'Replace Label' : 'Upload Label'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">SKU Code</label>
              <input
                type="text"
                required
                disabled={Boolean(editingMedication)}
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="RX-OMP-020"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">NDC Code</label>
              <input
                type="text"
                required
                value={ndcCode}
                onChange={(e) => setNdcCode(e.target.value)}
                placeholder="00093-5210-01"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                {DEFAULT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Medication Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Omeprazole 20mg Delayed-Release"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Generic Name</label>
              <input
                type="text"
                required
                value={genericName}
                onChange={(e) => setGenericName(e.target.value)}
                placeholder="Omeprazole USP"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Strength</label>
              <input
                type="text"
                required
                value={strength}
                onChange={(e) => setStrength(e.target.value)}
                placeholder="20 mg"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Dosage Form</label>
              <input
                type="text"
                required
                value={dosageForm}
                onChange={(e) => setDosageForm(e.target.value)}
                placeholder="Delayed-Release Capsule"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Manufacturer</label>
              <input
                type="text"
                required
                value={manufacturer}
                onChange={(e) => setManufacturer(e.target.value)}
                placeholder="Teva Pharmaceuticals"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Batch / Lot #</label>
              <input
                type="text"
                required
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value)}
                placeholder="OMP-9281A"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Expiration Date
              </label>
              <input
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Storage Condition
              </label>
              <select
                value={storageCondition}
                onChange={(e) => setStorageCondition(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                <option value="Room Temp (20-25°C)">Room Temp (20-25°C)</option>
                <option value="Refrigerated (2-8°C)">Refrigerated (2-8°C)</option>
                <option value="Amber Light-Protected (20-25°C)">
                  Amber Light-Protected (20-25°C)
                </option>
                <option value="Dry Room Temp (20-25°C)">Dry Room Temp (20-25°C)</option>
                <option value="Controlled Vault (15-25°C)">Controlled Vault (15-25°C)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {!editingMedication && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Initial Stock Qty
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reorder Threshold
              </label>
              <input
                type="number"
                min={0}
                required
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Unit Price (PHP ₱)
              </label>
              <input
                type="number"
                step="0.01"
                min={0}
                required
                value={unitPriceDollars}
                onChange={(e) => setUnitPriceDollars(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Dispensing &amp; Labeling Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Auxiliary label guidance, dispensing unit precautions, or storage notes..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploadingSlot !== null}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{editingMedication ? 'Save Changes' : 'Add to Inventory'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
