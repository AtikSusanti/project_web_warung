import { describe, expect, it } from 'vitest';

import {
  buildStockMovementPath,
  createEmptyStockAdjustmentForm,
  createEmptyStockOpnameForm,
  createOpnameLine,
  formatOpnameSummary,
  getStockStatus,
  stockAdjustmentFormToPayload,
  stockOpnameFormToPayload,
  validateStockAdjustmentForm,
  validateStockOpnameForm,
} from './stock';

describe('validateStockAdjustmentForm', () => {
  it('requires a product', () => {
    const errors = validateStockAdjustmentForm(
      createEmptyStockAdjustmentForm('IN'),
      'IN',
    );

    expect(errors.productId).toBeTruthy();
  });

  it('rejects invalid quantity and notes that exceed the API limit', () => {
    const errors = validateStockAdjustmentForm(
      {
        ...createEmptyStockAdjustmentForm('OUT', 'product-1'),
        qty: '0',
        notes: 'x'.repeat(501),
      },
      'OUT',
    );

    expect(errors.qty).toBeTruthy();
    expect(errors.notes).toBeTruthy();
  });

  it('requires a new cost price for purchases', () => {
    const errors = validateStockAdjustmentForm(
      {
        ...createEmptyStockAdjustmentForm('IN', 'product-1'),
        type: 'PURCHASE',
      },
      'IN',
    );

    expect(errors.newCostPrice).toBeTruthy();
  });

  it('accepts a valid stock out form', () => {
    const errors = validateStockAdjustmentForm(
      {
        ...createEmptyStockAdjustmentForm('OUT', 'product-1'),
        type: 'DAMAGE',
        qty: '2',
        notes: 'Kemasan rusak',
      },
      'OUT',
    );

    expect(errors).toEqual({});
  });
});

describe('stockAdjustmentFormToPayload', () => {
  it('converts purchase price from rupiah to sen', () => {
    const payload = stockAdjustmentFormToPayload({
      ...createEmptyStockAdjustmentForm('IN', 'product-1'),
      type: 'PURCHASE',
      qty: '3',
      newCostPrice: '12.500',
      notes: '  Pembelian pagi  ',
    });

    expect(payload).toEqual({
      productId: 'product-1',
      type: 'PURCHASE',
      qty: 3,
      notes: 'Pembelian pagi',
      newCostPrice: 1_250_000,
    });
  });

  it('omits newCostPrice for non-purchase movements', () => {
    const payload = stockAdjustmentFormToPayload({
      ...createEmptyStockAdjustmentForm('OUT', 'product-1'),
      type: 'EXPIRED',
      qty: '1',
    });

    expect(payload.newCostPrice).toBeUndefined();
    expect(payload.notes).toBeNull();
  });
});

describe('validateStockOpnameForm', () => {
  it('rejects duplicate products and negative counts', () => {
    const form = createEmptyStockOpnameForm('line-1', 'product-1', '5');
    form.lines.push(createOpnameLine('line-2', 'product-1', '-1'));

    const errors = validateStockOpnameForm(form);

    expect(errors['lines.1.productId']).toBeTruthy();
    expect(errors['lines.1.countedQty']).toBeTruthy();
  });

  it('accepts a valid opname form', () => {
    const form = createEmptyStockOpnameForm('line-1', 'product-1', '12');
    form.notes = 'Opname akhir bulan';

    expect(validateStockOpnameForm(form)).toEqual({});
  });
});

describe('stockOpnameFormToPayload', () => {
  it('converts counted quantities and trims notes', () => {
    const form = createEmptyStockOpnameForm('line-1', 'product-1', '12');
    form.notes = '  Opname akhir bulan  ';
    form.lines.push(createOpnameLine('line-2', 'product-2', '0'));

    expect(stockOpnameFormToPayload(form)).toEqual({
      notes: 'Opname akhir bulan',
      lines: [
        { productId: 'product-1', countedQty: 12 },
        { productId: 'product-2', countedQty: 0 },
      ],
    });
  });
});

describe('formatOpnameSummary', () => {
  it('reports totalIn and totalOut as quantities, not money', () => {
    const summary = formatOpnameSummary({
      sessionId: '11111111-1111-4111-8111-111111111111',
      countedLines: 3,
      adjustedLines: 2,
      unchangedLines: 1,
      totalIn: 2,
      totalOut: 1,
      messages: [],
    });

    expect(summary).toContain('Kuantitas masuk 2');
    expect(summary).toContain('kuantitas keluar 1');
    expect(summary).not.toContain('Rp');
  });
});

describe('stock status', () => {
  it('classifies out, low, and normal stock', () => {
    expect(getStockStatus(0, 5)).toBe('out');
    expect(getStockStatus(5, 5)).toBe('low');
    expect(getStockStatus(6, 5)).toBe('normal');
  });
});

describe('buildStockMovementPath', () => {
  it('builds pagination and filter query parameters', () => {
    expect(buildStockMovementPath(2, 'SALE', 'product-1')).toBe(
      '/stock/movements?page=2&pageSize=20&type=SALE&productId=product-1',
    );
  });

  it('omits empty filters', () => {
    expect(buildStockMovementPath(1, 'all', '')).toBe(
      '/stock/movements?page=1&pageSize=20',
    );
  });
});
