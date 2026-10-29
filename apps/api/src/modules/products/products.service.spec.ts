import type { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../prisma/prisma.service.js';
import type { StockService } from '../stock/services/stock.service.js';
import { ProductsService } from './products.service.js';

const productId = '11111111-1111-4111-8111-111111111111';
const now = new Date('2026-10-27T10:00:00.000Z');

const productRow = {
  id: productId,
  sku: 'indomie',
  barcode: null,
  name: 'Indomie',
  slug: 'indomie-abc',
  description: null,
  categoryId: null,
  priceBuy: '1000.00',
  priceSell: '1500.00',
  priceWholesale: null,
  stockQty: 0,
  minStock: 5,
  unit: 'PCS',
  imageUrl: null,
  wholesaleMinQty: null,
  isActive: true,
  isFeatured: false,
  isPublic: true,
  version: 1,
  createdAt: now,
  updatedAt: now,
  deletedAt: null,
};

function makePrisma(tx: unknown) {
  return {
    $transaction: vi.fn((arg: unknown) =>
      typeof arg === 'function' ? arg(tx) : Promise.resolve(arg),
    ),
  } as unknown as PrismaService;
}

describe('ProductsService stock integration', () => {
  it('membuat produk dengan stok awal 0 lalu mencatat movement stok awal', async () => {
    const create = vi.fn().mockResolvedValue({ ...productRow, stockQty: 0 });
    const findUniqueOrThrow = vi.fn().mockResolvedValue({ ...productRow, stockQty: 5, version: 2 });
    const createAudit = vi.fn().mockResolvedValue({});
    const tx = {
      product: { create, findUniqueOrThrow },
      auditLog: { create: createAudit },
    } as unknown as Prisma.TransactionClient;
    const applyStock = vi.fn().mockResolvedValue({
      stockQty: 5,
      stockBefore: 0,
      stockAfter: 5,
      movementId: 'movement-1',
    });
    const stock = { applyDeltaDetailedInTransaction: applyStock } as unknown as StockService;
    const service = new ProductsService(makePrisma(tx), stock);

    const result = await service.create(
      {
        name: 'Indomie',
        priceBuy: 100000,
        priceSell: 150000,
        stock: 5,
        minStock: 5,
      },
      'user-1',
    );

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ stockQty: 0 }),
    });
    expect(applyStock).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        productId,
        qtyDelta: 5,
        type: 'ADJUSTMENT_IN',
        refType: 'MANUAL',
        notes: 'Stok awal produk',
        createdById: 'user-1',
      }),
    );
    expect(createAudit).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        action: 'STOCK_ADJUST',
        entity: 'STOCK_MOVEMENT',
        entityId: 'movement-1',
      }),
    });
    expect(result).toMatchObject({ stockQty: 5, priceBuy: 100000, priceSell: 150000 });
  });

  it('mengubah stok lewat StockMovement, bukan menimpa stockQty langsung', async () => {
    const findUnique = vi.fn().mockResolvedValue({ id: productId, stockQty: 10 });
    const update = vi.fn().mockResolvedValue({ ...productRow, stockQty: 10 });
    const findUniqueOrThrow = vi.fn().mockResolvedValue({ ...productRow, stockQty: 8, version: 3 });
    const createAudit = vi.fn().mockResolvedValue({});
    const tx = {
      product: { findUnique, update, findUniqueOrThrow },
      auditLog: { create: createAudit },
    } as unknown as Prisma.TransactionClient;
    const applyStock = vi.fn().mockResolvedValue({
      stockQty: 8,
      stockBefore: 10,
      stockAfter: 8,
      movementId: 'movement-2',
    });
    const stock = { applyDeltaDetailedInTransaction: applyStock } as unknown as StockService;
    const service = new ProductsService(makePrisma(tx), stock);

    const result = await service.update(productId, { stock: 8 }, 'user-1');

    const updateData = update.mock.calls[0]?.[0]?.data;
    expect(updateData).not.toHaveProperty('stockQty');
    expect(applyStock).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        productId,
        qtyDelta: -2,
        type: 'ADJUSTMENT_OUT',
        notes: 'Penyesuaian stok dari edit produk',
        createdById: 'user-1',
      }),
    );
    expect(createAudit).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'STOCK_ADJUST',
        entityId: 'movement-2',
        newValue: expect.objectContaining({ qty: 2, direction: 'OUT' }),
      }),
    });
    expect(result).toMatchObject({ stockQty: 8 });
  });

  it('tidak mencatat movement jika stok produk tidak berubah', async () => {
    const findUnique = vi.fn().mockResolvedValue({ id: productId, stockQty: 10 });
    const update = vi.fn().mockResolvedValue({ ...productRow, stockQty: 10 });
    const findUniqueOrThrow = vi.fn();
    const createAudit = vi.fn();
    const tx = {
      product: { findUnique, update, findUniqueOrThrow },
      auditLog: { create: createAudit },
    } as unknown as Prisma.TransactionClient;
    const applyStock = vi.fn();
    const stock = { applyDeltaDetailedInTransaction: applyStock } as unknown as StockService;
    const service = new ProductsService(makePrisma(tx), stock);

    const result = await service.update(productId, { stock: 10 }, 'user-1');

    expect(applyStock).not.toHaveBeenCalled();
    expect(createAudit).not.toHaveBeenCalled();
    expect(result).toMatchObject({ stockQty: 10 });
  });
});
