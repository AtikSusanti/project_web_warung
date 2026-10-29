import type { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { inventoryCutoverActivateInputSchema } from '@warung/shared';

import type { PrismaService } from '../../../prisma/prisma.service.js';
import { StockService } from './stock.service.js';

const now = new Date('2026-10-27T10:00:00.000Z');
const productId = '11111111-1111-4111-8111-111111111111';

function makeTx(stockQty: number) {
  const findUnique = vi.fn().mockResolvedValue({ id: 'product-1', stockQty });
  const updateMany = vi.fn().mockResolvedValue({ count: 1 });
  const create = vi.fn().mockResolvedValue({ id: 'movement-1' });
  const findUniqueOrThrow = vi.fn().mockResolvedValue({ stockQty: stockQty - 2 });
  const tx = {
    product: { findUnique, updateMany, findUniqueOrThrow },
    stockMovement: { create },
  } as unknown as Prisma.TransactionClient;
  return { tx, findUnique, updateMany, create, findUniqueOrThrow };
}

function makePrisma(tx: unknown, extra: Record<string, unknown> = {}) {
  return {
    $transaction: vi.fn((arg: unknown) => {
      if (typeof arg === 'function') return arg(tx);
      if (Array.isArray(arg)) return Promise.all(arg);
      return Promise.resolve(arg);
    }),
    ...extra,
  } as unknown as PrismaService;
}

function movementRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'movement-1',
    productId,
    type: 'PURCHASE',
    qty: 5,
    stockBefore: 10,
    stockAfter: 15,
    refType: 'PURCHASE',
    refId: null,
    notes: 'Restok',
    unitCost: '15.00',
    createdById: 'user-1',
    createdAt: now,
    product: { name: 'Indomie' },
    createdBy: { fullName: 'Admin Satu' },
    ...overrides,
  };
}

function makeCutoverSetup() {
  const productRows = [
    {
      id: productId,
      sku: 'SKU-1',
      name: 'Produk satu',
      stockQty: 5,
    },
  ];
  const product = {
    findMany: vi.fn().mockResolvedValueOnce(productRows).mockResolvedValueOnce(productRows),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
  };
  const appState = {
    findUnique: vi.fn().mockResolvedValue(null),
    upsert: vi.fn().mockResolvedValue({}),
  };
  const tx = {
    $executeRaw: vi.fn().mockResolvedValue(1),
    product,
    appState,
    user: { findUnique: vi.fn().mockResolvedValue({ fullName: 'Admin Satu' }) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  };
  return { service: new StockService(makePrisma(tx)), tx, product, appState };
}

describe('StockService.activateCutover', () => {
  const validInput = {
    lines: [
      {
        productId,
        countedQty: 5,
        unitCost: 125_000,
        costVerified: true as const,
      },
    ],
    note: 'Stok fisik dan modal sudah diverifikasi',
  };

  it('menerima cutover hanya dengan stok hitung yang cocok dan modal terverifikasi', async () => {
    const { service, product, appState } = makeCutoverSetup();

    const result = await service.activateCutover(validInput, 'user-1');

    expect(product.updateMany).toHaveBeenCalledWith({
      where: { id: productId, stockQty: 5 },
      data: { averageCost: '1250.00', version: { increment: 1 } },
    });
    expect(appState.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: 'inventory_cost_cutover_v1' },
        create: expect.objectContaining({
          value: expect.objectContaining({
            lines: [
              expect.objectContaining({
                stockQty: 5,
                countedQty: 5,
                unitCost: 125_000,
                costVerified: true,
              }),
            ],
          }),
        }),
      }),
    );
    expect(result.active).toBe(true);
  });

  it('menolak perbedaan stok fisik sebelum mengubah biaya', async () => {
    const { service, product } = makeCutoverSetup();

    await expect(
      service.activateCutover({
        ...validInput,
        lines: [{
          productId,
          countedQty: 4,
          unitCost: 125_000,
          costVerified: true,
        }],
      }, 'user-1'),
    ).rejects.toThrow('Stok fisik berbeda dari stok sistem');

    expect(product.updateMany).not.toHaveBeenCalled();
  });

  it('memerlukan konfirmasi verifikasi modal di kontrak API', () => {
    const parsed = inventoryCutoverActivateInputSchema.safeParse({
      ...validInput,
      lines: [{ productId, countedQty: 5, unitCost: 125_000 }],
    });

    expect(parsed.success).toBe(false);
  });
});

describe('StockService.applyDeltaInTransaction', () => {
  const service = new StockService({} as PrismaService);

  it('mengurangi stok dan mencatat movement di transaction client yang sama', async () => {
    const { tx, create } = makeTx(10);

    const nextStock = await service.applyDeltaInTransaction(tx, {
      productId: 'product-1',
      qtyDelta: -2,
      type: 'SALE',
      refType: 'TRANSACTION',
      refId: 'transaction-1',
      createdById: 'user-1',
    });

    expect(nextStock).toBe(8);
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        productId: 'product-1',
        type: 'SALE',
        qty: -2,
        stockBefore: 10,
        stockAfter: 8,
        refType: 'TRANSACTION',
        refId: 'transaction-1',
        createdById: 'user-1',
      }),
    });
  });

  it('menolak stok tidak cukup tanpa menulis movement', async () => {
    const { tx, create, updateMany } = makeTx(1);

    await expect(
      service.applyDeltaInTransaction(tx, {
        productId: 'product-1',
        qtyDelta: -2,
        type: 'SALE',
      }),
    ).rejects.toThrow('Stok tidak cukup');

    expect(updateMany).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('menolak konflik stok saat update bersyarat gagal', async () => {
    const { tx, updateMany, create } = makeTx(10);
    updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.applyDeltaInTransaction(tx, {
        productId: 'product-1',
        qtyDelta: -2,
        type: 'SALE',
      }),
    ).rejects.toThrow('Konflik stok, coba ulangi');

    expect(create).not.toHaveBeenCalled();
  });

  it('menghitung HPP rata-rata tertimbang saat cutover aktif', async () => {
    const { tx: base, findUnique, updateMany, create } = makeTx(10);
    findUnique.mockResolvedValue({
      id: 'product-1',
      stockQty: 10,
      priceBuy: '2000.00',
      averageCost: '1000.00',
    });
    const tx = {
      ...(base as unknown as Record<string, unknown>),
      appState: {
        findUnique: vi.fn().mockResolvedValue({ value: { active: true } }),
      },
    } as unknown as Prisma.TransactionClient;

    await service.applyDeltaInTransaction(tx, {
      productId: 'product-1',
      qtyDelta: 10,
      type: 'PURCHASE',
      unitCost: 200_000,
    });

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'product-1', stockQty: 10 },
      data: {
        stockQty: { increment: 10 },
        version: { increment: 1 },
        averageCost: '1500.00',
      },
    });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ unitCost: '2000.00' }),
    });
  });

  it('memakai averageCost untuk stok keluar tanpa mengubah rata-rata', async () => {
    const { tx: base, findUnique, updateMany, create } = makeTx(10);
    findUnique.mockResolvedValue({
      id: 'product-1',
      stockQty: 10,
      priceBuy: '2000.00',
      averageCost: '1250.00',
    });
    const tx = {
      ...(base as unknown as Record<string, unknown>),
      appState: {
        findUnique: vi.fn().mockResolvedValue({ value: { active: true } }),
      },
    } as unknown as Prisma.TransactionClient;

    await service.applyDeltaInTransaction(tx, {
      productId: 'product-1',
      qtyDelta: -2,
      type: 'SALE',
    });

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'product-1', stockQty: 10 },
      data: { stockQty: { increment: -2 }, version: { increment: 1 } },
    });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ unitCost: '1250.00' }),
    });
  });
});

describe('StockService.adjust', () => {
  it('mencatat stok masuk, memperbarui harga modal, dan audit log', async () => {
    const findUnique = vi.fn().mockResolvedValue({
      id: productId,
      name: 'Indomie',
      stockQty: 10,
      priceBuy: '1000.00',
    });
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const createMovement = vi.fn().mockResolvedValue({ id: 'movement-1' });
    const findProductAfter = vi.fn().mockResolvedValue({ stockQty: 15 });
    const updateProduct = vi.fn().mockResolvedValue({});
    const createAudit = vi.fn().mockResolvedValue({});
    const findMovement = vi.fn().mockResolvedValue(movementRow());
    const tx = {
      product: { findUnique, updateMany, update: updateProduct, findUniqueOrThrow: findProductAfter },
      stockMovement: { create: createMovement, findUniqueOrThrow: findMovement },
      auditLog: { create: createAudit },
    } as unknown as Prisma.TransactionClient;
    const service = new StockService(makePrisma(tx));

    const result = await service.adjust(
      {
        productId,
        qty: 5,
        type: 'PURCHASE',
        notes: 'Restok',
        newCostPrice: 1500,
      },
      'user-1',
    );

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: productId, stockQty: 10 },
      data: { stockQty: { increment: 5 }, version: { increment: 1 } },
    });
    expect(createMovement).toHaveBeenCalledWith({
      data: expect.objectContaining({
        productId,
        type: 'PURCHASE',
        qty: 5,
        stockBefore: 10,
        stockAfter: 15,
        refType: 'PURCHASE',
        notes: 'Restok',
        unitCost: '15.00',
        createdById: 'user-1',
      }),
    });
    expect(updateProduct).toHaveBeenCalledWith({
      where: { id: productId },
      data: { priceBuy: '15.00', version: { increment: 1 } },
    });
    expect(createAudit).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        action: 'STOCK_ADJUST',
        entity: 'STOCK_MOVEMENT',
        entityId: 'movement-1',
      }),
    });
    expect(result).toMatchObject({
      qty: 5,
      direction: 'IN',
      unitCost: 1500,
      createdByName: 'Admin Satu',
    });
  });

  it('mencatat stok keluar sebagai qty negatif', async () => {
    const findUnique = vi.fn().mockResolvedValue({
      id: productId,
      name: 'Indomie',
      stockQty: 10,
      priceBuy: '1000.00',
    });
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const createMovement = vi.fn().mockResolvedValue({ id: 'movement-1' });
    const findProductAfter = vi.fn().mockResolvedValue({ stockQty: 7 });
    const updateProduct = vi.fn().mockResolvedValue({});
    const createAudit = vi.fn().mockResolvedValue({});
    const findMovement = vi.fn().mockResolvedValue(
      movementRow({ type: 'DAMAGE', qty: -3, stockBefore: 10, stockAfter: 7, refType: 'MANUAL', unitCost: null }),
    );
    const tx = {
      product: { findUnique, updateMany, update: updateProduct, findUniqueOrThrow: findProductAfter },
      stockMovement: { create: createMovement, findUniqueOrThrow: findMovement },
      auditLog: { create: createAudit },
    } as unknown as Prisma.TransactionClient;
    const service = new StockService(makePrisma(tx));

    const result = await service.adjust(
      { productId, qty: 3, type: 'DAMAGE', notes: null, newCostPrice: null },
      'user-1',
    );

    expect(createMovement).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'DAMAGE',
        qty: -3,
        refType: 'MANUAL',
        unitCost: null,
      }),
    });
    expect(updateProduct).not.toHaveBeenCalled();
    expect(result).toMatchObject({ qty: 3, direction: 'OUT', unitCost: null });
  });
});

describe('StockService.opname', () => {
  it('menerapkan selisih opname dan melewati baris tanpa selisih', async () => {
    const findMany = vi.fn().mockResolvedValue([
      { id: 'product-1', stockQty: 10 },
      { id: 'product-2', stockQty: 5 },
      { id: 'product-3', stockQty: 7 },
    ]);
    const createAudit = vi.fn().mockResolvedValue({});
    const tx = {
      product: { findMany },
      auditLog: { create: createAudit },
    } as unknown as Prisma.TransactionClient;
    const service = new StockService(makePrisma(tx));
    const apply = vi
      .spyOn(service, 'applyDeltaDetailedInTransaction')
      .mockImplementation(async (_tx, delta) => {
        const stockBefore = delta.productId === 'product-1' ? 10 : 5;
        const stockAfter = stockBefore + delta.qtyDelta;
        return {
          stockQty: stockAfter,
          stockBefore,
          stockAfter,
          movementId: `movement-${delta.productId}`,
          unitCostSen: null,
        };
      });

    const result = await service.opname(
      {
        notes: 'Opname akhir bulan',
        lines: [
          { productId: 'product-1', countedQty: 12 },
          { productId: 'product-2', countedQty: 4 },
          { productId: 'product-3', countedQty: 7 },
        ],
      },
      'user-1',
    );

    expect(apply).toHaveBeenCalledTimes(2);
    expect(apply.mock.calls[0]?.[1]).toMatchObject({
      productId: 'product-1',
      qtyDelta: 2,
      type: 'OPNAME',
      refType: 'OPNAME',
      notes: 'Opname akhir bulan',
      createdById: 'user-1',
    });
    expect(apply.mock.calls[1]?.[1]).toMatchObject({ productId: 'product-2', qtyDelta: -1 });
    expect(result).toMatchObject({
      countedLines: 3,
      adjustedLines: 2,
      unchangedLines: 1,
      totalIn: 2,
      totalOut: 1,
    });
    expect(result.sessionId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(createAudit).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        action: 'STOCK_OPNAME',
        entity: 'STOCK_OPNAME',
        entityId: result.sessionId,
      }),
    });
  });

  it('menolak produk duplikat sebelum memulai transaksi', async () => {
    const prisma = makePrisma({});
    const service = new StockService(prisma);

    await expect(
      service.opname(
        {
          notes: null,
          lines: [
            { productId, countedQty: 1 },
            { productId, countedQty: 2 },
          ],
        },
        'user-1',
      ),
    ).rejects.toThrow('tidak boleh muncul lebih dari satu kali');

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('StockService.findMovements', () => {
  it('mengembalikan qty absolut, arah, dan pagination', async () => {
    const row = movementRow({
      type: 'SALE',
      qty: -2,
      stockBefore: 10,
      stockAfter: 8,
      refType: 'TRANSACTION',
      refId: 'transaction-1',
      notes: 'Transaksi INV/2026/10/00001',
      unitCost: null,
    });
    const count = vi.fn().mockResolvedValue(1);
    const findMany = vi.fn().mockResolvedValue([row]);
    const prisma = {
      $transaction: vi.fn().mockResolvedValue([1, [row]]),
      stockMovement: { count, findMany },
    } as unknown as PrismaService;
    const service = new StockService(prisma);
    const from = new Date('2026-10-01T00:00:00.000Z');
    const to = new Date('2026-10-31T23:59:59.999Z');

    const result = await service.findMovements({
      page: 2,
      pageSize: 10,
      productId,
      type: 'SALE',
      from,
      to,
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          productId,
          type: 'SALE',
          createdAt: { gte: from, lte: to },
        }),
        skip: 10,
        take: 10,
      }),
    );
    expect(result.data[0]).toMatchObject({
      productId,
      productName: 'Indomie',
      type: 'SALE',
      qty: 2,
      direction: 'OUT',
      stockBefore: 10,
      stockAfter: 8,
      unitCost: null,
      createdByName: 'Admin Satu',
      createdAt: now.toISOString(),
    });
    expect(result.meta).toEqual({
      page: 2,
      pageSize: 10,
      total: 1,
      totalPages: 1,
      hasNext: false,
      hasPrev: true,
    });
  });
});
