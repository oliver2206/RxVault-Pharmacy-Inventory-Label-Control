import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Minus, Plus, X } from 'lucide-react';
import type { Medication } from '../types/pharmacy.ts';

interface StockAdjustModalProps {
  medication: Medication | null;
  onClose: () => void;
  onAdjust: (
    medicationId: number,
    delta: number,
    movementType: 'dispense' | 'restock' | 'audit_adjust',
    reason: string
  ) => Promise<void>;
}

export function StockAdjustModal({
  medication,
  onClose,
  onAdjust,
}: StockAdjustModalProps) {
  const [movementType, setMovementType] = useState<'dispense' | 'restock' | 'audit_adjust'>(
    'dispense'
  );
  const [units, setUnits] = useState('1');
  const [reason, setReason] = useState('Prescription dispensed');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!medication) return;
    setMovementType('dispense');
    setUnits('1');
    setReason('Prescription dispensed');
    setError(null);
  }, [medication]);

  if (!medication) return null;

  const parsedUnits = Number.parseInt(units, 10);
  const effectiveDelta =
    Number.isNaN(parsedUnits) || parsedUnits <= 0
      ? 0
      : movementType === 'dispense'
        ? -parsedUnits
        : parsedUnits;
  const projectedQty = medication.quantity + effectiveDelta;

  const handleModeSwitch = (next: 'dispense' | 'restock' | 'audit_adjust') => {
    setMovementType(next);
    setError(null);
    if (next === 'dispense') {
      setUnits('1');
      setReason('Prescription dispensed');
    } else if (next === 'restock') {
      setUnits('25');
      setReason('Distributor shipment received');
    } else {
      setUnits('1');
      setReason('Cycle count reconciliation');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!Number.isInteger(parsedUnits) || parsedUnits <= 0) {
      setError('Enter a positive whole number of units.');
      return;
    }
    if (projectedQty < 0) {
      setError(`Cannot dispense ${parsedUnits} units; only ${medication.quantity} on hand.`);
      return;
    }

    setSubmitting(true);
    try {
      await onAdjust(medication.id, effectiveDelta, movementType, reason);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stock adjustment failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stock-adjust-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="min-w-0">
            <p className="text-xs font-mono text-slate-500">{medication.sku}</p>
            <h2
              id="stock-adjust-title"
              className="font-display text-base font-semibold text-slate-900 truncate"
            >
              Adjust Stock · {medication.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close stock adjustment modal"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => handleModeSwitch('dispense')}
              className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                movementType === 'dispense'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dispense
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('restock')}
              className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                movementType === 'restock'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Restock
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('audit_adjust')}
              className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                movementType === 'audit_adjust'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Audit Add
            </button>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Units to {movementType === 'dispense' ? 'Dispense' : 'Add'}
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setUnits((u) => String(Math.max(1, (Number.parseInt(u, 10) || 1) - 1)))
                }
                aria-label="Decrease units"
                className="p-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                type="number"
                min={1}
                required
                value={units}
                onChange={(e) => setUnits(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-center text-slate-900 focus:border-teal-700 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setUnits((u) => String((Number.parseInt(u, 10) || 0) + 1))}
                aria-label="Increase units"
                className="p-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-2 mt-2">
              {(movementType === 'dispense' ? [1, 5, 10, 30] : [10, 25, 50, 100]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setUnits(String(preset))}
                  className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-xs font-mono text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  {movementType === 'dispense' ? `-${preset}` : `+${preset}`}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Audit Reason / Reference
            </label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Rx # or distributor invoice"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-slate-600">Projected Balance</span>
            <span className="font-mono font-semibold text-slate-900">
              {medication.quantity} → {projectedQty} units
            </span>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Confirm Adjustment</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
