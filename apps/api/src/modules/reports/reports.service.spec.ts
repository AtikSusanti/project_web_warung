import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../prisma/prisma.service.js';
import type { StockService } from '../stock/services/stock.service.js';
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
  const stock = {
    isCostingActive: vi.fn().mockResolvedValue(false),
  };
  const service = new ReportsService(
    prisma as unknown as PrismaService,
    stock as unknown as StockService,
  );
  return { service, transaction, product, transactionItem, transactionPayment, stock };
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

function saleItem(
  productId: string,
  productName: string,
  netAmount: string,
  categoryName: string | null = null,
) {
  return {
    productId,
    productName,
    grossAmount: netAmount,
    discountAmount: '0',
    netAmount,
    taxAmount: '0',
    product: categoryName
      ? { category: { id: categoryName.toLowerCase(), name: categoryName } }
      : { category: null },
  };
}

const salesTransactions = [
  {
    id: 't1',
    transactionDate: new Date('2026-10-01T10:00:00.000Z'),
    items: [saleItem('p1', 'Kopi', '10000', 'Minuman'), saleItem('p2', 'Gula', '5000', 'Sembako')],
    payments: [{ method: 'CASH', amount: '15000' }],
  },
  {
    id: 't2',
    transactionDate: new Date('2026-10-01T11:00:00.000Z'),
    items: [saleItem('p3', 'Beras', '20000', 'Sembako')],
    payments: [{ method: 'CASH', amount: '20000' }],
  },
  {
    id: 't3',
    transactionDate: new Date('2026-10-02T09:00:00.000Z'),
    items: [saleItem('p4', 'Teh', '30000', 'Minuman')],
    payments: [{ method: 'TRANSFER', amount: '30000' }],
  },
];

describe('ReportsService.hpp', () => {
  it('menghitung HPP tersimpan dan menandai omzet tanpa HPP', async () => {
    const { service, transaction, stock } = setup();
    stock.isCostingActive.mockResolvedValue(true);
    transaction.findMany.mockResolvedValue([
      {
        id: 't1',
        transactionDate: new Date('2026-10-01T10:00:00.000Z'),
        taxInclusive: true,
        items: [
          {
            productId: 'p1',
            productName: 'Kopi',
            qty: 2,
            netAmount: '10000',
            taxAmount: '1000',
            hppUnitCost: '30.00',
            product: { category: { id: 'c1', name: 'Minuman' } },
          },
          {
            productId: 'p2',
            productName: 'Gula',
            qty: 1,
            netAmount: '5000',
            taxAmount: '500',
            hppUnitCost: null,
            product: { category: { id: 'c2', name: 'Sembako' } },
          },
        ],
      },
    ]);

    const result = await service.hpp(
      new Date('2026-10-01T00:00:00.000Z'),
      new Date('2026-10-01T23:59:59.999Z'),
      'product',
    );

    expect(result.costingActive).toBe(true);
    expect(result.summary).toEqual({
      revenue: 13_500,
      hppTotal: 6_000,
      grossProfit: 3_000,
      marginBps: null,
      itemQty: 3,
      transactionCount: 1,
      missingCostRevenue: 4_500,
      missingCostItemQty: 1,
    });
    expect(result.rows).toEqual([
      {
        key: 'p1',
        label: 'Kopi',
        revenue: 9_000,
        hppTotal: 6_000,
        grossProfit: 3_000,
        itemQty: 2,
        transactionCount: 1,
        missingCostRevenue: 0,
        missingCostItemQty: 0,
      },
      {
        key: 'p2',
        label: 'Gula',
        revenue: 4_500,
        hppTotal: 0,
        grossProfit: 0,
        itemQty: 1,
        transactionCount: 1,
        missingCostRevenue: 4_500,
        missingCostItemQty: 1,
      },
    ]);
  });

  it('tidak mengurangi pajak terpisah dari omzet pada harga eksklusif', async () => {
    const { service, transaction, stock } = setup();
    stock.isCostingActive.mockResolvedValue(true);
    transaction.findMany.mockResolvedValue([
      {
        id: 't2',
        transactionDate: new Date('2026-10-01T10:00:00.000Z'),
        taxInclusive: false,
        items: [
          {
            productId: 'p1',
            productName: 'Kopi',
            qty: 1,
            netAmount: '10000',
            taxAmount: '0',
            hppUnitCost: '30.00',
            product: { category: null },
          },
        ],
      },
    ]);

    const result = await service.hpp(
      new Date('2026-10-01T00:00:00.000Z'),
      new Date('2026-10-01T23:59:59.999Z'),
      'product',
    );

    expect(result.summary).toMatchObject({
      revenue: 10_000,
      hppTotal: 3_000,
      grossProfit: 7_000,
    });
  });
});

describe('ReportsService.incomeStatement', () => {
  it('memisahkan pendapatan tanpa HPP dari laba kotor', async () => {
    const { service, transaction, stock } = setup();
    stock.isCostingActive.mockResolvedValue(true);
    transaction.findMany.mockResolvedValue([
      {
        taxInclusive: true,
        items: [
          {
            qty: 2,
            netAmount: '10000',
            taxAmount: '1000',
            hppUnitCost: '30.00',
          },
          {
            qty: 1,
            netAmount: '5000',
            taxAmount: '500',
            hppUnitCost: null,
          },
        ],
      },
    ]);

    const result = await service.incomeStatement(
      new Date('2026-10-01T00:00:00.000Z'),
      new Date('2026-10-01T23:59:59.999Z'),
    );

    expect(result).toEqual({
      from: '2026-10-01T00:00:00.000Z',
      to: '2026-10-01T23:59:59.999Z',
      costingActive: true,
      summary: {
        revenue: 13_500,
        costedRevenue: 9_000,
        hppTotal: 6_000,
        grossProfit: 3_000,
        uncostedRevenue: 4_500,
        itemQty: 3,
        uncostedItemQty: 1,
        transactionCount: 1,
      },
    });
    expect(transaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'COMPLETED',
          transactionDate: {
            gte: new Date('2026-10-01T00:00:00.000Z'),
            lte: new Date('2026-10-01T23:59:59.999Z'),
          },
        },
      }),
    );
  });

  it('tidak mengurangi pajak terpisah pada harga eksklusif', async () => {
    const { service, transaction, stock } = setup();
    stock.isCostingActive.mockResolvedValue(false);
    transaction.findMany.mockResolvedValue([
      {
        taxInclusive: false,
        items: [
          {
            qty: 1,
            netAmount: '10000',
            taxAmount: '1000',
            hppUnitCost: '30.00',
          },
        ],
      },
    ]);

    const result = await service.incomeStatement(
      new Date('2026-10-01T00:00:00.000Z'),
      new Date('2026-10-01T23:59:59.999Z'),
    );

    expect(result.summary).toMatchObject({
      revenue: 10_000,
      costedRevenue: 10_000,
      hppTotal: 3_000,
      grossProfit: 7_000,
      uncostedRevenue: 0,
    });
    expect(result.costingActive).toBe(false);
  });
});

describe('ReportsService.cashFlow', () => {
  it('menghitung penerimaan pelanggan dan mengurangi kembalian tunai', async () => {
    const { service, transaction, transactionPayment } = setup();
    transactionPayment.findMany.mockResolvedValue([
      { method: 'CASH', amount: '50000' },
      { method: 'CASH', amount: '20000' },
      { method: 'TRANSFER', amount: '30000' },
      { method: 'QRIS', amount: '10000' },
    ]);
    transaction.aggregate.mockResolvedValue({
      _sum: { changeAmount: '5000' },
    });

    const result = await service.cashFlow(
      new Date('2026-10-01T00:00:00.000Z'),
      new Date('2026-10-31T23:59:59.999Z'),
    );

    expect(result).toEqual({
      from: '2026-10-01T00:00:00.000Z',
      to: '2026-10-31T23:59:59.999Z',
      summary: {
        grossReceipts: 110_000,
        changeTotal: 5_000,
        netReceipts: 105_000,
        paymentCount: 4,
      },
      byMethod: [
        { method: 'CASH', amount: 65_000, count: 2 },
        { method: 'TRANSFER', amount: 30_000, count: 1 },
        { method: 'QRIS', amount: 10_000, count: 1 },
      ],
      notes: expect.arrayContaining([
        expect.stringContaining('parsial'),
        expect.stringContaining('tidak ditambahkan lagi'),
      ]),
    });
    expect(transactionPayment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          paidAt: {
            gte: new Date('2026-10-01T00:00:00.000Z'),
            lte: new Date('2026-10-31T23:59:59.999Z'),
          },
          method: { in: ['CASH', 'TRANSFER', 'QRIS'] },
          transaction: { status: 'COMPLETED' },
        },
      }),
    );
    expect(transaction.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'COMPLETED',
          createdAt: {
            gte: new Date('2026-10-01T00:00:00.000Z'),
            lte: new Date('2026-10-31T23:59:59.999Z'),
          },
          changeAmount: { gt: 0 },
        },
      }),
    );
  });
});

describe('ReportsService.balanceSheet', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-27T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('menghitung persediaan dan piutang yang datanya tersedia', async () => {
    const { service, product, transaction } = setup();
    product.findMany.mockResolvedValue([
      { stockQty: 2, averageCost: '10000.00', priceBuy: '12000.00' },
      { stockQty: 3, averageCost: null, priceBuy: '2000.00' },
    ]);
    transaction.findMany.mockResolvedValue([
      { customerId: 'c1', outstandingAmount: '50000' },
      { customerId: 'c2', outstandingAmount: '25000' },
      { customerId: 'c1', outstandingAmount: '15000' },
    ]);

    const result = await service.balanceSheet();

    expect(result).toEqual({
      asOf: '2026-10-27T12:00:00.000Z',
      assets: {
        inventory: {
          totalValue: 2_600_000,
          costedValue: 2_000_000,
          estimatedValue: 600_000,
          productCount: 2,
          estimatedProductCount: 1,
        },
        receivables: {
          totalValue: 90_000,
          invoiceCount: 3,
          customerCount: 2,
        },
        measuredTotal: 2_690_000,
      },
      notes: expect.arrayContaining([
        expect.stringContaining('Neraca ini parsial'),
        expect.stringContaining('1 produk memakai harga beli'),
      ]),
    });
    expect(product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { deletedAt: null, stockQty: { gt: 0 } },
      }),
    );
    expect(transaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'COMPLETED',
          paymentStatus: { in: ['UNPAID', 'PARTIAL'] },
          outstandingAmount: { gt: 0 },
        },
      }),
    );
  });
});

describe('ReportsService.sales', () => {
  it('mengelompokkan laporan harian secara kronologis', async () => {
    const { service, transaction } = setup();
    transaction.findMany.mockResolvedValue(salesTransactions);

    const result = await service.sales(
      new Date('2026-10-01T00:00:00.000Z'),
      new Date('2026-10-02T23:59:59.999Z'),
      'day',
    );

    expect(result.summary).toMatchObject({
      netTotal: 65_000,
      transactionCount: 3,
      itemCount: 4,
    });
    expect(result.rows).toEqual([
      {
        key: '2026-10-01',
        label: '2026-10-01',
        total: 35_000,
        transactionCount: 2,
        itemCount: 3,
      },
      {
        key: '2026-10-02',
        label: '2026-10-02',
        total: 30_000,
        transactionCount: 1,
        itemCount: 1,
      },
    ]);
  });

  it('mengelompokkan laporan per produk dan per kategori', async () => {
    const { service, transaction } = setup();
    transaction.findMany.mockResolvedValue(salesTransactions);

    const products = await service.sales(
      new Date('2026-10-01T00:00:00.000Z'),
      new Date('2026-10-02T23:59:59.999Z'),
      'product',
    );
    const categories = await service.sales(
      new Date('2026-10-01T00:00:00.000Z'),
      new Date('2026-10-02T23:59:59.999Z'),
      'category',
    );

    expect(products.rows.map((row) => [row.label, row.total])).toEqual([
      ['Teh', 30_000],
      ['Beras', 20_000],
      ['Kopi', 10_000],
      ['Gula', 5_000],
    ]);
    expect(categories.rows.map((row) => [row.label, row.total, row.transactionCount])).toEqual([
      ['Minuman', 40_000, 2],
      ['Sembako', 25_000, 2],
    ]);
  });

  it('mengelompokkan pembayaran tanpa menghitung item transaksi dua kali', async () => {
    const { service, transaction } = setup();
    transaction.findMany.mockResolvedValue([
      {
        id: 't1',
        transactionDate: new Date('2026-10-01T10:00:00.000Z'),
        items: [saleItem('p1', 'Kopi', '10000')],
        payments: [
          { method: 'CASH', amount: '6000' },
          { method: 'CASH', amount: '4000' },
        ],
      },
    ]);

    const result = await service.sales(
      new Date('2026-10-01T00:00:00.000Z'),
      new Date('2026-10-01T23:59:59.999Z'),
      'paymentMethod',
    );

    expect(result.rows).toEqual([
      {
        key: 'CASH',
        label: 'Tunai',
        total: 10_000,
        transactionCount: 1,
        itemCount: 1,
      },
    ]);
  });
});
