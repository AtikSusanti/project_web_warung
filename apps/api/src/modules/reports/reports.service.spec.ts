import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../prisma/prisma.service.js';
import { ReportsService } from './reports.service.js';

function setup() {
  const transaction = {
    aggregate: vi.fn(),
    findMany: vi.fn(),
  };
  const product = {
    aggregate: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    count: vi.fn(),
  };
  const transactionItem = {
    groupBy: vi.fn(),
  };
  const transactionPayment = {
    findMany: vi.fn(),
    groupBy: vi.fn(),
  };
  const prisma = {
    $transaction: vi.fn((operations: Array<Promise<unknown>>) => Promise.all(operations)),
    transaction,
    product,
    transactionItem,
    transactionPayment,
  };
  const service = new ReportsService(prisma as unknown as PrismaService);
  return { service, transaction, product, transactionItem, transactionPayment };
}

describe('ReportsService.dashboard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-27T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('menghitung nilai stok, aging piutang, dan perubahan penjualan', async () => {
    const { service, transaction, product, transactionItem, transactionPayment } = setup();

    transaction.aggregate
      .mockResolvedValueOnce({
        _sum: { roundedTotal: '2000000' },
        _count: { _all: 2 },
        _avg: { roundedTotal: '1000000' },
      })
      .mockResolvedValueOnce({
        _sum: { roundedTotal: '1000000' },
        _count: { _all: 1 },
        _avg: { roundedTotal: '1000000' },
      })
      .mockResolvedValueOnce({
        _sum: { roundedTotal: '5000000' },
        _count: { _all: 5 },
        _avg: { roundedTotal: '1000000' },
      });
    transaction.findMany
      .mockResolvedValueOnce([
        {
          customerId: 'c1',
          dueDate: new Date('2026-10-01T00:00:00.000Z'),
          outstandingAmount: '300000',
        },
        {
          customerId: 'c1',
          dueDate: new Date('2026-11-01T00:00:00.000Z'),
          outstandingAmount: '200000',
        },
        { customerId: 'c2', dueDate: null, outstandingAmount: '100000' },
        {
          customerId: 'c2',
          dueDate: new Date('2026-07-01T00:00:00.000Z'),
          outstandingAmount: '400000',
        },
        {
          customerId: null,
          dueDate: new Date('2026-09-01T00:00:00.000Z'),
          outstandingAmount: '50000',
        },
      ])
      .mockResolvedValueOnce([]);
    product.aggregate.mockResolvedValue({ _count: { _all: 3 }, _sum: { stockQty: 12 } });
    transactionItem.groupBy.mockResolvedValue([]);
    product.findMany.mockResolvedValue([
      { stockQty: 2, minStock: 3, priceBuy: '100000' },
      { stockQty: 10, minStock: 2, priceBuy: '50000' },
    ]);
    product.count.mockResolvedValue(0);
    transactionPayment.groupBy.mockResolvedValue([
      { method: 'CASH', _sum: { amount: '1500000' }, _count: { _all: 3 } },
    ]);

    const result = await service.dashboard();

    expect(result.sales).toMatchObject({
      todayTotal: 2_000_000,
      todayCount: 2,
      monthTotal: 5_000_000,
      monthCount: 5,
      averageBasket: 1_000_000,
      vsPreviousBps: 10_000,
    });
    expect(result.receivables).toEqual({
      total: 1_050_000,
      customerCount: 2,
      overdue: 750_000,
      overdueCustomerCount: 2,
      byAgingBucket: [
        { key: 'current', label: 'Belum jatuh tempo', amount: 300_000 },
        { key: 'd1_30', label: '1-30 hari', amount: 300_000 },
        { key: 'd31_60', label: '31-60 hari', amount: 50_000 },
        { key: 'd61_90', label: '61-90 hari', amount: 0 },
        { key: 'd90_plus', label: 'Lebih dari 90 hari', amount: 400_000 },
      ],
    });
    expect(result.inventory).toMatchObject({
      productCount: 3,
      totalStockValue: 70_000_000,
      lowStockCount: 1,
      outOfStockCount: 0,
    });
  });

  it('mengembalikan vsPreviousBps null bila tidak ada penjualan hari sebelumnya', async () => {
    const { service, transaction, product, transactionItem, transactionPayment } = setup();

    transaction.aggregate
      .mockResolvedValueOnce({
        _sum: { roundedTotal: '2000000' },
        _count: { _all: 1 },
        _avg: { roundedTotal: '2000000' },
      })
      .mockResolvedValueOnce({
        _sum: { roundedTotal: null },
        _count: { _all: 0 },
        _avg: { roundedTotal: null },
      })
      .mockResolvedValueOnce({
        _sum: { roundedTotal: '2000000' },
        _count: { _all: 1 },
        _avg: { roundedTotal: '2000000' },
      });
    transaction.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    product.aggregate.mockResolvedValue({ _count: { _all: 0 }, _sum: { stockQty: 0 } });
    transactionItem.groupBy.mockResolvedValue([]);
    product.findMany.mockResolvedValue([]);
    product.count.mockResolvedValue(0);
    transactionPayment.groupBy.mockResolvedValue([]);

    const result = await service.dashboard();

    expect(result.sales.vsPreviousBps).toBeNull();
    expect(result.receivables.byAgingBucket).toHaveLength(5);
    expect(result.receivables.total).toBe(0);
  });
});
