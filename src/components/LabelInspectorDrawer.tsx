import { useRef, useState, type ChangeEvent } from 'react';
import {
  Camera,
  Loader2,
  Package,
  RotateCcw,
  Thermometer,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { Medication } from '../types/pharmacy.ts';
import { ProductImage } from './ProductImage.tsx';

interface LabelInspectorDrawerProps {
  medication: Medication | null;
  onClose: () => void;
  onUploadImage: (medicationId: number, kind: 'packaging' | 'label', file: File) => Promise<void>;
}

export function LabelInspectorDrawer({
  medication,
  onClose,
  onUploadImage,
}: LabelInspectorDrawerProps) {
  const [activeSlot, setActiveSlot] = useState<'packaging' | 'label'>('label');
  const [zoom, setZoom] = useState(1);
  const [uploadingKind, setUploadingKind] = useState<'packaging' | 'label' | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const packagingInputRef = useRef<HTMLInputElement | null>(null);
  const labelInputRef = useRef<HTMLInputElement | null>(null);

  if (!medication) return null;

  const activeImageSrc =
    activeSlot === 'label'
      ? medication.labelImageUrl || medication.packagingImageUrl
      : medication.packagingImageUrl || medication.labelImageUrl;

  const handleFileChange = async (
    kind: 'packaging' | 'label',
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setUploadError(null);
    setUploadingKind(kind);
    try {
      await onUploadImage(medication.id, kind, file);
      setActiveSlot(kind);
      setZoom(1);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setUploadingKind(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inspector-title"
    >
      <div className="relative w-full max-w-2xl bg-white h-full border-l border-slate-200 flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-mono text-slate-500 truncate">
              {medication.sku} · NDC {medication.ndcCode}
            </p>
            <h2
              id="inspector-title"
              className="font-display text-lg font-semibold text-slate-900 truncate"
            >
              {medication.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close label inspector"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setActiveSlot('label');
                  setZoom(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  activeSlot === 'label'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Medication Label
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveSlot('packaging');
                  setZoom(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  activeSlot === 'packaging'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Outer Packaging
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(1, Number((z - 0.4).toFixed(1))))}
                disabled={zoom <= 1}
                aria-label="Zoom out"
                className="p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono text-slate-700 w-12 text-center">
                {zoom.toFixed(1)}x
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.6, Number((z + 0.4).toFixed(1))))}
                disabled={zoom >= 2.6}
                aria-label="Zoom in"
                className="p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              {zoom > 1 && (
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  aria-label="Reset zoom"
                  className="p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl bg-slate-100 overflow-auto max-h-[380px] flex items-center justify-center">
            <div
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: 'center center',
              }}
              className="transition-transform duration-150 w-full"
            >
              <ProductImage
                src={activeImageSrc}
                alt={`${medication.name} ${activeSlot} inspection`}
                title={medication.name}
                subtitle={`NDC ${medication.ndcCode}`}
                className="w-full aspect-[4/3]"
                imgClassName="w-full h-full object-contain bg-slate-100"
              />
            </div>
          </div>

          {uploadError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              {uploadError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              ref={labelInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => handleFileChange('label', e)}
            />
            <button
              type="button"
              onClick={() => labelInputRef.current?.click()}
              disabled={uploadingKind !== null}
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {uploadingKind === 'label' ? (
                <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
              ) : (
                <Camera className="w-4 h-4 text-teal-700" />
              )}
              <span>
                {uploadingKind === 'label' ? 'Uploading Label...' : 'Upload Close-Up Label'}
              </span>
            </button>

            <input
              ref={packagingInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => handleFileChange('packaging', e)}
            />
            <button
              type="button"
              onClick={() => packagingInputRef.current?.click()}
              disabled={uploadingKind !== null}
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {uploadingKind === 'packaging' ? (
                <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
              ) : (
                <Upload className="w-4 h-4 text-teal-700" />
              )}
              <span>
                {uploadingKind === 'packaging'
                  ? 'Uploading Packaging...'
                  : 'Upload Packaging Photo'}
              </span>
            </button>
          </div>

          <div className="border border-slate-200 rounded-xl divide-y divide-slate-200">
            <div className="px-4 py-3 bg-slate-50 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                Clinical Verification Details
              </span>
              <span className="text-xs font-mono text-slate-500">
                {medication.quantity} units on hand
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 text-xs">
              <div>
                <dt className="text-slate-500">Generic Name</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{medication.genericName}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Dosage Form &amp; Strength</dt>
                <dd className="font-medium text-slate-900 mt-0.5">
                  {medication.strength} · {medication.dosageForm}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Manufacturer</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{medication.manufacturer}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Category</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{medication.category}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Batch / Lot Number</dt>
                <dd className="font-mono font-medium text-slate-900 mt-0.5">
                  {medication.batchNumber}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Expiration Date</dt>
                <dd className="font-mono font-medium text-slate-900 mt-0.5">
                  {medication.expiryDate}
                </dd>
              </div>
              <div className="col-span-2 flex items-center gap-2 pt-1">
                <Thermometer className="w-4 h-4 text-teal-700 shrink-0" />
                <span className="text-slate-700">
                  Storage Requirement: <strong>{medication.storageCondition}</strong>
                </span>
              </div>
              {medication.notes && (
                <div className="col-span-2 pt-2 border-t border-slate-100">
                  <dt className="text-slate-500 flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5" />
                    <span>Dispensing Notes</span>
                  </dt>
                  <dd className="text-slate-700 mt-1 leading-relaxed">{medication.notes}</dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}
