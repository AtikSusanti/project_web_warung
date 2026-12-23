import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../prisma/prisma.service.js';
import type { StockService } from '../stock/services/stock.service.js';
import type { ProductImagesService } from './product-images.service.js';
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
    $transaction: vi.fn((arg: unknown) => {
      if (typeof arg === 'function') {
        return (arg as (client: unknown) => unknown)(tx);
      }
      return Promise.resolve(arg);
    }),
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
    const service = new ProductsService(makePrisma(tx), stock, {} as ProductImagesService);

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
    const service = new ProductsService(makePrisma(tx), stock, {} as ProductImagesService);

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
    const service = new ProductsService(makePrisma(tx), stock, {} as ProductImagesService);

    const result = await service.update(productId, { stock: 10 }, 'user-1');

    expect(applyStock).not.toHaveBeenCalled();
    expect(createAudit).not.toHaveBeenCalled();
    expect(result).toMatchObject({ stockQty: 10 });
  });
});

describe('ProductsService katalog publik dan jalur internal', () => {
  const category = {
    id: 'category-1',
    name: 'Minuman',
    slug: 'minuman',
    description: 'Kategori internal',
    parentId: null,
    color: '#123456',
    imageUrl: null,
    sortOrder: 1,
    isActive: true,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  const catalogRow = {
    ...productRow,
    barcode: '8991234567890',
    priceSell: '1500.00',
    priceWholesale: '1400.00',
    averageCost: '900.00',
    minStock: 5,
    wholesaleMinQty: 10,
    isFeatured: true,
    version: 3,
    category,
  };

  it('hanya mengambil produk publik aktif dan membuang seluruh field internal', async () => {
    const findMany = vi.fn().mockResolvedValue([catalogRow]);
    const prisma = { product: { findMany } } as unknown as PrismaService;
    const service = new ProductsService(prisma, {} as StockService, {} as ProductImagesService);

    const result = await service.findAll();

    expect(findMany).toHaveBeenCalledWith({
      where: { deletedAt: null, isActive: true, isPublic: true },
      select: {
        id: true,
        sku: true,
        name: true,
        description: true,
        priceSell: true,
        stockQty: true,
        unit: true,
        imageUrl: true,
        category: { select: { name: true } },
      },
      orderBy: { name: 'asc' },
    });
    expect(result).toEqual([
      {
        id: productId,
        sku: 'indomie',
        name: 'Indomie',
        description: null,
        priceSell: 150000,
        stockQty: 0,
        unit: 'PCS',
        imageUrl: null,
        category: { name: 'Minuman' },
      },
    ]);
    for (const field of [
      'priceBuy',
      'priceWholesale',
      'averageCost',
      'barcode',
      'minStock',
      'wholesaleMinQty',
      'isFeatured',
      'isActive',
      'isPublic',
      'version',
      'categoryId',
      'slug',
      'createdAt',
      'updatedAt',
      'deletedAt',
    ]) {
      expect(result[0]).not.toHaveProperty(field);
    }
    expect(result[0]?.category).not.toHaveProperty('id');
  });

  it('mengembalikan 404 untuk produk detail yang tidak aktif, nonpublik, atau terhapus', async () => {
    const findFirst = vi.fn().mockResolvedValueOnce(catalogRow);
    const prisma = { product: { findFirst } } as unknown as PrismaService;
    const service = new ProductsService(prisma, {} as StockService, {} as ProductImagesService);

    const result = await service.findOne(productId);
    expect(result).toEqual(
      expect.objectContaining({ id: productId, priceSell: 150000, category: { name: 'Minuman' } }),
    );
    expect(result).not.toHaveProperty('priceBuy');
    expect(findFirst).toHaveBeenNthCalledWith(1, {
      where: { id: productId, deletedAt: null, isActive: true, isPublic: true },
      select: expect.any(Object),
    });

    await expect(service.findOne(productId)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.findOne(productId)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.findOne(productId)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('menyediakan daftar lengkap hanya pada jalur admin', async () => {
    const findMany = vi.fn().mockResolvedValue([catalogRow]);
    const prisma = { product: { findMany } } as unknown as PrismaService;
    const service = new ProductsService(prisma, {} as StockService, {} as ProductImagesService);

    const result = await service.findAllForAdmin();

    expect(findMany).toHaveBeenCalledWith({
      where: { deletedAt: null },
      include: { category: true },
      orderBy: { name: 'asc' },
    });
    expect(result[0]).toEqual(
      expect.objectContaining({
        id: productId,
        priceBuy: 100000,
        priceSell: 150000,
        priceWholesale: 140000,
        averageCost: 90000,
        barcode: '8991234567890',
      }),
    );
  });

  it('POS mengambil produk aktif nonpublik tanpa field biaya internal', async () => {
    const findMany = vi.fn().mockResolvedValue([{ ...catalogRow, isPublic: false }]);
    const prisma = { product: { findMany } } as unknown as PrismaService;
    const service = new ProductsService(prisma, {} as StockService, {} as ProductImagesService);

    const result = await service.findForPos();

    expect(findMany).toHaveBeenCalledWith({
      where: { deletedAt: null, isActive: true },
      select: {
        id: true,
        sku: true,
        name: true,
        priceSell: true,
        stockQty: true,
        unit: true,
        isActive: true,
        imageUrl: true,
        category: { select: { name: true } },
      },
      orderBy: { name: 'asc' },
    });
    expect(result).toEqual([
      {
        id: productId,
        sku: 'indomie',
        name: 'Indomie',
        priceSell: 150000,
        stockQty: 0,
        unit: 'PCS',
        isActive: true,
        imageUrl: null,
        category: { name: 'Minuman' },
      },
    ]);
    for (const field of ['priceBuy', 'priceWholesale', 'averageCost', 'barcode', 'minStock']) {
      expect(result[0]).not.toHaveProperty(field);
    }
  });
});
