import {
  parseIDR,
  type StockAdjustmentInput,
  type StockMovementType,
  type StockOpnameInput,
  type StockOpnameResult,
} from '@warung/shared';

export const STOCK_MOVEMENT_PAGE_SIZE = 20;
export const STOCK_NOTES_MAX_LENGTH = 500;
const STOCK_QTY_MAX = 1_000_000;

export const STOCK_IN_TYPES = ['PURCHASE', 'RETURN', 'ADJUSTMENT_IN'] as const;
export const STOCK_OUT_TYPES = ['ADJUSTMENT_OUT', 'DAMAGE', 'EXPIRED'] as const;

export type StockAdjustmentDirection = 'IN' | 'OUT';
export type StockAdjustmentFormType =
  | (typeof STOCK_IN_TYPES)[number]
  | (typeof STOCK_OUT_TYPES)[number];

export const STOCK_ADJUSTMENT_TYPE_LABELS: Readonly<
  Record<StockAdjustmentFormType, string>
> = {
  PURCHASE: 'Pembelian',
  RETURN: 'Retur pelanggan',
  ADJUSTMENT_IN: 'Penyesuaian masuk',
  ADJUSTMENT_OUT: 'Penyesuaian keluar',
  DAMAGE: 'Barang rusak',
  EXPIRED: 'Kedaluwarsa',
};

export const STOCK_MOVEMENT_TYPE_LABELS: Readonly<Record<StockMovementType, string>> = {
  PURCHASE: 'Pembelian',
  SALE: 'Penjualan',
  RETURN: 'Retur',
  ADJUSTMENT_IN: 'Masuk manual',
  ADJUSTMENT_OUT: 'Keluar manual',
  OPNAME: 'Opname',
  DAMAGE: 'Barang rusak',
  EXPIRED: 'Kedaluwarsa',
};

export type StockAdjustmentFormState = {
  productId: string;
  qty: string;
  type: StockAdjustmentFormType;
  notes: string;
  newCostPrice: string;
};

export type StockOpnameLineForm = {
  key: string;
  productId: string;
  countedQty: string;
};

export type StockOpnameFormState = {
  notes: string;
  lines: StockOpnameLineForm[];
};

export type StockStatus = 'out' | 'low' | 'normal';

export function createEmptyStockAdjustmentForm(
  direction: StockAdjustmentDirection,
  productId = '',
): StockAdjustmentFormState {
  return {
    productId,
    qty: '1',
    type: direction === 'IN' ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
    notes: '',
    newCostPrice: '',
  };
}

export function createOpnameLine(
  key: string,
  productId = '',
  countedQty = '0',
): StockOpnameLineForm {
  return { key, productId, countedQty };
}

export function createEmptyStockOpnameForm(
  lineKey = 'line-1',
  productId = '',
  countedQty = '0',
): StockOpnameFormState {
  return {
    notes: '',
    lines: [createOpnameLine(lineKey, productId, countedQty)],
  };
}

function parseIntegerInRange(value: string, min: number, max: number): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

function parsePositiveMoney(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  try {
    const parsed = parseIDR(trimmed);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function validateStockAdjustmentForm(
  form: StockAdjustmentFormState,
  direction: StockAdjustmentDirection,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!form.productId.trim()) errors.productId = 'Produk wajib dipilih';

  const qty = parseIntegerInRange(form.qty, 1, STOCK_QTY_MAX);
  if (qty === null) errors.qty = 'Jumlah harus bilangan bulat 1 atau lebih';

  const allowedTypes =
    direction === 'IN'
      ? (STOCK_IN_TYPES as readonly string[])
      : (STOCK_OUT_TYPES as readonly string[]);
  if (!allowedTypes.includes(form.type)) {
    errors.type = 'Jenis pergerakan stok tidak valid';
  }

  if (form.notes.trim().length > STOCK_NOTES_MAX_LENGTH) {
    errors.notes = `Catatan maksimal ${STOCK_NOTES_MAX_LENGTH} karakter`;
  }

  if (form.type === 'PURCHASE' && parsePositiveMoney(form.newCostPrice) === null) {
    errors.newCostPrice = 'Harga beli baru wajib diisi untuk pembelian';
  }

  return errors;
}

export function stockAdjustmentFormToPayload(
  form: StockAdjustmentFormState,
): StockAdjustmentInput {
  const payload: StockAdjustmentInput = {
    productId: form.productId.trim(),
    qty: parseIntegerInRange(form.qty, 1, STOCK_QTY_MAX) ?? 0,
    type: form.type,
    notes: form.notes.trim() || null,
  };

  if (form.type === 'PURCHASE') {
    payload.newCostPrice = parsePositiveMoney(form.newCostPrice) ?? 0;
  }

  return payload;
}

export function validateStockOpnameForm(
  form: StockOpnameFormState,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (form.lines.length === 0) {
    errors.lines = 'Minimal satu baris hasil hitung';
    return errors;
  }

  if (form.notes.trim().length > STOCK_NOTES_MAX_LENGTH) {
    errors.notes = `Catatan maksimal ${STOCK_NOTES_MAX_LENGTH} karakter`;
  }

  const seen = new Set<string>();
  form.lines.forEach((line, index) => {
    if (!line.productId.trim()) {
      errors[`lines.${index}.productId`] = 'Produk wajib dipilih';
    } else if (seen.has(line.productId)) {
      errors[`lines.${index}.productId`] = 'Produk tidak boleh dipilih lebih dari sekali';
    } else {
      seen.add(line.productId);
    }

    if (parseIntegerInRange(line.countedQty, 0, STOCK_QTY_MAX) === null) {
      errors[`lines.${index}.countedQty`] =
        'Hasil hitung harus bilangan bulat 0 atau lebih';
    }
  });

  return errors;
}

export function stockOpnameFormToPayload(form: StockOpnameFormState): StockOpnameInput {
  return {
    notes: form.notes.trim() || null,
    lines: form.lines.map((line) => ({
      productId: line.productId.trim(),
      countedQty: parseIntegerInRange(line.countedQty, 0, STOCK_QTY_MAX) ?? 0,
    })),
  };
}

export function formatOpnameSummary(result: StockOpnameResult): string {
  return `${result.countedLines} baris diperiksa, ${result.adjustedLines} disesuaikan, ${result.unchangedLines} tanpa selisih. Kuantitas masuk ${result.totalIn}, kuantitas keluar ${result.totalOut}.`;
}

export function formatStockMovementType(type: string): string {
  return STOCK_MOVEMENT_TYPE_LABELS[type as StockMovementType] ?? type;
}

export function getStockStatus(stockQty: number, minStock: number): StockStatus {
  if (stockQty <= 0) return 'out';
  if (stockQty <= minStock) return 'low';
  return 'normal';
}

export function buildStockMovementPath(
  page: number,
  type: StockMovementType | 'all',
  productId: string,
): string {
  const params = new URLSearchParams({
    page: String(Math.max(1, Math.trunc(page))),
    pageSize: String(STOCK_MOVEMENT_PAGE_SIZE),
  });
  if (type !== 'all') params.set('type', type);
  if (productId) params.set('productId', productId);
  return `/stock/movements?${params.toString()}`;
}
