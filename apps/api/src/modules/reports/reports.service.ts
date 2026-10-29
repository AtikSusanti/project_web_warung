import { Injectable } from '@nestjs/common';
import {
  type BalanceSheetReportDto,
  type CashFlowMethod,
  type CashFlowReportDto,
  decimalToSen,
  type HppGroupBy,
  type HppReportDto,
  type IncomeStatementReportDto,
  sen,
  sum,
} from '@warung/shared';

import { PrismaService } from '../../prisma/prisma.service.js';
import { StockService } from '../stock/services/stock.service.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const AGING_BUCKETS = [
  { key: 'current', label: 'Belum jatuh tempo' },
  { key: 'd1_30', label: '1-30 hari' },
  { key: 'd31_60', label: '31-60 hari' },
  { key: 'd61_90', label: '61-90 hari' },
  { key: 'd90_plus', label: 'Lebih dari 90 hari' },
] as const;

type AgingBucketKey = (typeof AGING_BUCKETS)[number]['key'];

function daysOverdue(dueDate: Date | null, asOf: Date): number {
  if (!dueDate) return 0;
  const dueDay = Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate());
  const asOfDay = Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), asOf.getUTCDate());
  return Math.max(0, Math.floor((asOfDay - dueDay) / MS_PER_DAY));
}

function agingBucket(dueDate: Date | null, asOf: Date): AgingBucketKey {
  const days = daysOverdue(dueDate, asOf);
  if (days <= 0) return 'current';
  if (days <= 30) return 'd1_30';
  if (days <= 60) return 'd31_60';
  if (days <= 90) return 'd61_90';
  return 'd90_plus';
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
  ) {}

  async dashboard() {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const yesterdayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const previousPeriodEnd = new Date(
      yesterdayStart.getTime() + (now.getTime() - todayStart.getTime()),
    );
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      todayAgg,
      previousDayAgg,
      monthAgg,
      outstandingTransactions,
      productsAgg,
      topSelling,
      recentTransactions,
    ] = await this.prisma.$transaction([
      this.prisma.transaction.aggregate({
        _sum: { roundedTotal: true },
        _count: { _all: true },
        _avg: { roundedTotal: true },
        where: {
          status: 'COMPLETED',
          createdAt: { gte: todayStart, lt: tomorrowStart },
        },
      }),
      this.prisma.transaction.aggregate({
        _sum: { roundedTotal: true },
        _count: { _all: true },
        where: {
          status: 'COMPLETED',
          createdAt: { gte: yesterdayStart, lt: previousPeriodEnd },
        },
      }),
      this.prisma.transaction.aggregate({
        _sum: { roundedTotal: true },
        _count: { _all: true },
        where: {
          status: 'COMPLETED',
          createdAt: { gte: monthStart },
        },
      }),
      this.prisma.transaction.findMany({
        where: {
          status: 'COMPLETED',
          paymentStatus: { in: ['UNPAID', 'PARTIAL'] },
        },
        select: {
          customerId: true,
          dueDate: true,
          outstandingAmount: true,
        },
      }),
      this.prisma.product.aggregate({
        _count: { _all: true },
        _sum: { stockQty: true },
        where: { deletedAt: null, isActive: true },
      }),
      this.prisma.transactionItem.groupBy({
        by: ['productId'],
        _sum: { qty: true, totalAmount: true },
        orderBy: { _sum: { qty: 'desc' } },
        take: 5,
        where: {
          transaction: { status: 'COMPLETED' },
        },
      }),
      this.prisma.transaction.findMany({
        where: { status: 'COMPLETED' },
        include: {
          items: true,
          cashier: { select: { fullName: true } },
          payments: true,
          customer: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    const todayTotal = todayAgg._sum.roundedTotal ?? 0;
    const todayCount = todayAgg._count._all ?? 0;
    const previousDayTotal = previousDayAgg._sum.roundedTotal ?? 0;
    const monthTotal = monthAgg._sum.roundedTotal ?? 0;
    const monthCount = monthAgg._count._all ?? 0;
    const averageBasket =
      todayCount > 0 ? sen(Math.round(Number(todayTotal) / todayCount)) : sen(0);
    const previousDayTotalNumber = Number(previousDayTotal);
    const vsPreviousBps =
      previousDayTotalNumber > 0
        ? Math.round(
            ((Number(todayTotal) - previousDayTotalNumber) / previousDayTotalNumber) * 10_000,
          )
        : null;

    const byMethod = await this.prisma.transactionPayment.groupBy({
      by: ['method'],
      _sum: { amount: true },
      _count: { _all: true },
      where: {
        transaction: {
          status: 'COMPLETED',
          createdAt: { gte: monthStart },
        },
      },
    });

    const topSellingProducts = await Promise.all(
      topSelling.map(async (t) => {
        const product = await this.prisma.product.findUnique({
          where: { id: t.productId },
          select: { name: true },
        });
        return {
          productId: t.productId,
          name: product?.name ?? 'Produk Dihapus',
          qtySold: t._sum?.qty ?? 0,
          total: sen(Math.round(Number(t._sum?.totalAmount ?? 0))),
        };
      }),
    );

    const activeProducts = await this.prisma.product.findMany({
      where: { deletedAt: null, isActive: true },
      select: { stockQty: true, minStock: true, priceBuy: true, averageCost: true },
    });
    const lowStockCount = activeProducts.filter(
      (p) => p.stockQty > 0 && p.stockQty <= p.minStock,
    ).length;
    const totalStockValue = activeProducts.reduce(
      (total, product) =>
        total + decimalToSen(product.averageCost ?? product.priceBuy) * product.stockQty,
      0,
    );

    const outOfStockCount = await this.prisma.product.count({
      where: {
        deletedAt: null,
        isActive: true,
        stockQty: 0,
      },
    });

    const bucketAmounts = new Map<AgingBucketKey, number>(
      AGING_BUCKETS.map((bucket) => [bucket.key, 0]),
    );
    const debtorIds = new Set<string>();
    const overdueCustomerIds = new Set<string>();
    let receivablesTotal = 0;
    let overdueTotal = 0;

    for (const transaction of outstandingTransactions) {
      const amount = Math.round(Number(transaction.outstandingAmount));
      const bucket = agingBucket(transaction.dueDate, now);
      const days = daysOverdue(transaction.dueDate, now);

      receivablesTotal += amount;
      bucketAmounts.set(bucket, (bucketAmounts.get(bucket) ?? 0) + amount);
      if (transaction.customerId) debtorIds.add(transaction.customerId);
      if (days > 0) {
        overdueTotal += amount;
        if (transaction.customerId) overdueCustomerIds.add(transaction.customerId);
      }
    }

    const recentWithItems = recentTransactions.map((t) => ({
      id: t.id,
      invoiceNo: t.invoiceNo,
      status: t.status,
      paymentStatus: t.paymentStatus,
      grandTotal: t.grandTotal.toString(),
      roundedTotal: t.roundedTotal.toString(),
      paidTotal: t.paidTotal.toString(),
      outstandingAmount: t.outstandingAmount.toString(),
      paymentMethod: t.payments[0]?.method ?? 'CASH',
      cashierName: t.cashier.fullName,
      customerName: t.customer?.name ?? 'Walk-in',
      createdAt: t.createdAt.toISOString(),
      itemCount: t.items.length,
      productNames: t.items.map((i) => i.productName).join(', '),
    }));

    return {
      period: {
        from: todayStart.toISOString(),
        to: now.toISOString(),
      },
      sales: {
        todayTotal: sen(Math.round(Number(todayTotal))),
        todayCount,
        monthTotal: sen(Math.round(Number(monthTotal))),
        monthCount,
        averageBasket,
        vsPreviousBps,
        byMethod: byMethod.map((m) => ({
          method: m.method,
          total: sen(Math.round(Number(m._sum.amount ?? 0))),
          count: m._count._all ?? 0,
        })),
      },
      receivables: {
        total: sen(receivablesTotal),
        customerCount: debtorIds.size,
        overdue: sen(overdueTotal),
        overdueCustomerCount: overdueCustomerIds.size,
        byAgingBucket: AGING_BUCKETS.map(({ key, label }) => ({
          key,
          label,
          amount: sen(bucketAmounts.get(key) ?? 0),
        })),
      },
      inventory: {
        productCount: productsAgg._count._all ?? 0,
        totalStockValue: sen(totalStockValue),
        lowStockCount,
        outOfStockCount,
        topSelling: topSellingProducts,
      },
      recentTransactions: recentWithItems,
    };
  }

  async hpp(from: Date, to: Date, groupBy: HppGroupBy): Promise<HppReportDto> {
    const [transactions, costingActive] = await Promise.all([
      this.prisma.transaction.findMany({
        where: {
          status: 'COMPLETED',
          transactionDate: { gte: from, lte: to },
        },
        include: {
          items: {
            include: {
              product: {
                select: {
                  category: { select: { id: true, name: true } },
                },
              },
            },
          },
        },
        orderBy: { transactionDate: 'asc' },
      }),
      this.stock.isCostingActive(),
    ]);

    type Row = {
      key: string;
      label: string;
      revenue: number;
      hppTotal: number;
      itemQty: number;
      transactionIds: Set<string>;
      missingCostRevenue: number;
      missingCostItemQty: number;
    };
    const rowsByKey = new Map<string, Row>();
    const addRow = (key: string, label: string) => {
      let row = rowsByKey.get(key);
      if (!row) {
        row = {
          key,
          label,
          revenue: 0,
          hppTotal: 0,
          itemQty: 0,
          transactionIds: new Set<string>(),
          missingCostRevenue: 0,
          missingCostItemQty: 0,
        };
        rowsByKey.set(key, row);
      }
      return row;
    };

    for (const transaction of transactions) {
      for (const item of transaction.items) {
        let key: string;
        let label: string;
        if (groupBy === 'day') {
          key = localDateKey(transaction.transactionDate);
          label = key;
        } else if (groupBy === 'category') {
          key = item.product?.category?.id ?? 'uncategorized';
          label = item.product?.category?.name ?? 'Tanpa kategori';
        } else {
          key = item.productId;
          label = item.productName;
        }

        const row = addRow(key, label);
        // For tax inclusive prices, netAmount still contains the tax portion.
        // Gross profit revenue is net of tax in both pricing modes.
        const revenue = Math.round(
          Number(item.netAmount) - (transaction.taxInclusive ? Number(item.taxAmount) : 0),
        );
        const itemHpp =
          item.hppUnitCost === null ? null : decimalToSen(item.hppUnitCost) * item.qty;

        row.revenue += revenue;
        row.itemQty += item.qty;
        row.transactionIds.add(transaction.id);
        if (itemHpp === null) {
          row.missingCostRevenue += revenue;
          row.missingCostItemQty += item.qty;
        } else {
          row.hppTotal += itemHpp;
        }
      }
    }

    const chronological = groupBy === 'day';
    const rows = [...rowsByKey.values()]
      .sort((a, b) => {
        if (chronological) return a.key.localeCompare(b.key);
        return b.revenue - a.revenue || a.label.localeCompare(b.label);
      })
      .map((row) => ({
        key: row.key,
        label: row.label,
        revenue: sen(row.revenue),
        hppTotal: sen(row.hppTotal),
        // Missing-cost revenue is excluded from gross profit; treating its HPP
        // as zero would overstate profit for historical or uncosted items.
        grossProfit: sen(row.revenue - row.missingCostRevenue - row.hppTotal),
        itemQty: row.itemQty,
        transactionCount: row.transactionIds.size,
        missingCostRevenue: sen(row.missingCostRevenue),
        missingCostItemQty: row.missingCostItemQty,
      }));

    const summary = rows.reduce(
      (total, row) => ({
        revenue: total.revenue + row.revenue,
        hppTotal: total.hppTotal + row.hppTotal,
        grossProfit: total.grossProfit + row.grossProfit,
        itemQty: total.itemQty + row.itemQty,
        transactionCount: total.transactionCount,
        missingCostRevenue: total.missingCostRevenue + row.missingCostRevenue,
        missingCostItemQty: total.missingCostItemQty + row.missingCostItemQty,
        transactionIds: total.transactionIds,
      }),
      {
        revenue: 0,
        hppTotal: 0,
        grossProfit: 0,
        itemQty: 0,
        transactionCount: 0,
        missingCostRevenue: 0,
        missingCostItemQty: 0,
        transactionIds: new Set<string>(),
      },
    );
    for (const transaction of transactions) summary.transactionIds.add(transaction.id);

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      groupBy,
      costingActive,
      summary: {
        revenue: sen(summary.revenue),
        hppTotal: sen(summary.hppTotal),
        grossProfit: sen(summary.grossProfit),
        marginBps:
          summary.revenue > 0 && summary.missingCostRevenue === 0
            ? Math.round((summary.grossProfit / summary.revenue) * 10_000)
            : null,
        itemQty: summary.itemQty,
        transactionCount: summary.transactionIds.size,
        missingCostRevenue: sen(summary.missingCostRevenue),
        missingCostItemQty: summary.missingCostItemQty,
      },
      rows,
    };
  }

  async incomeStatement(from: Date, to: Date): Promise<IncomeStatementReportDto> {
    const [transactions, costingActive] = await Promise.all([
      this.prisma.transaction.findMany({
        where: {
          status: 'COMPLETED',
          transactionDate: { gte: from, lte: to },
        },
        select: {
          taxInclusive: true,
          items: {
            select: {
              qty: true,
              netAmount: true,
              taxAmount: true,
              hppUnitCost: true,
            },
          },
        },
        orderBy: { transactionDate: 'asc' },
      }),
      this.stock.isCostingActive(),
    ]);

    let revenue = 0;
    let costedRevenue = 0;
    let hppTotal = 0;
    let uncostedRevenue = 0;
    let itemQty = 0;
    let uncostedItemQty = 0;

    for (const transaction of transactions) {
      for (const item of transaction.items) {
        const itemRevenue = Math.round(
          Number(item.netAmount) - (transaction.taxInclusive ? Number(item.taxAmount) : 0),
        );
        revenue += itemRevenue;
        itemQty += item.qty;

        if (item.hppUnitCost === null) {
          uncostedRevenue += itemRevenue;
          uncostedItemQty += item.qty;
          continue;
        }

        costedRevenue += itemRevenue;
        hppTotal += decimalToSen(item.hppUnitCost) * item.qty;
      }
    }

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      costingActive,
      summary: {
        revenue: sen(revenue),
        costedRevenue: sen(costedRevenue),
        hppTotal: sen(hppTotal),
        grossProfit: sen(costedRevenue - hppTotal),
        uncostedRevenue: sen(uncostedRevenue),
        itemQty,
        uncostedItemQty,
        transactionCount: transactions.length,
      },
    };
  }

  async cashFlow(from: Date, to: Date): Promise<CashFlowReportDto> {
    const [payments, changeAggregate] = await Promise.all([
      this.prisma.transactionPayment.findMany({
        where: {
          paidAt: { gte: from, lte: to },
          method: { in: ['CASH', 'TRANSFER', 'QRIS'] },
          transaction: { status: 'COMPLETED' },
        },
        select: { method: true, amount: true },
      }),
      this.prisma.transaction.aggregate({
        where: {
          status: 'COMPLETED',
          createdAt: { gte: from, lte: to },
          changeAmount: { gt: 0 },
        },
        _sum: { changeAmount: true },
      }),
    ]);

    const totals = new Map<CashFlowMethod, { amount: number; count: number }>([
      ['CASH', { amount: 0, count: 0 }],
      ['TRANSFER', { amount: 0, count: 0 }],
      ['QRIS', { amount: 0, count: 0 }],
    ]);

    for (const payment of payments) {
      const method = payment.method as CashFlowMethod;
      const total = totals.get(method);
      if (!total) continue;
      total.amount += Math.round(Number(payment.amount));
      total.count += 1;
    }

    const changeTotal = Math.round(Number(changeAggregate._sum.changeAmount ?? 0));
    const cash = totals.get('CASH')!;
    cash.amount -= changeTotal;

    const netReceipts = [...totals.values()].reduce((total, item) => total + item.amount, 0);
    const notes = [
      'Laporan arus kas ini parsial: hanya penerimaan dari pelanggan yang dapat dihitung.',
      'Penerimaan mencakup pembayaran tunai, transfer, QRIS, dan pelunasan piutang. Pembayaran metode DEBT bukan penerimaan kas.',
      'Pengeluaran operasional, pembelian stok, modal, penarikan pemilik, dan saldo kas awal belum tersedia.',
      'Karena pengeluaran dan saldo awal belum tersedia, arus kas bersih dan saldo kas akhir belum dapat dihitung.',
      'Pelunasan piutang dihitung dari pembayaran transaksi dan tidak ditambahkan lagi dari tabel pembayaran utang.',
    ];
    if (changeTotal > 0) {
      notes.push('Kembalian tunai dikurangkan dari penerimaan tunai pada periode yang sama.');
    }

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      summary: {
        grossReceipts: sen(netReceipts + changeTotal),
        changeTotal: sen(changeTotal),
        netReceipts: sen(netReceipts),
        paymentCount: payments.length,
      },
      byMethod: (['CASH', 'TRANSFER', 'QRIS'] as const).map((method) => {
        const total = totals.get(method)!;
        return {
          method,
          amount: sen(total.amount),
          count: total.count,
        };
      }),
      notes,
    };
  }

  async balanceSheet(): Promise<BalanceSheetReportDto> {
    const asOf = new Date();
    const [products, outstandingTransactions] = await Promise.all([
      this.prisma.product.findMany({
        where: { deletedAt: null, stockQty: { gt: 0 } },
        select: { stockQty: true, averageCost: true, priceBuy: true },
      }),
      this.prisma.transaction.findMany({
        where: {
          status: 'COMPLETED',
          paymentStatus: { in: ['UNPAID', 'PARTIAL'] },
          outstandingAmount: { gt: 0 },
        },
        select: { customerId: true, outstandingAmount: true },
      }),
    ]);

    let costedInventoryValue = 0;
    let estimatedInventoryValue = 0;
    let estimatedProductCount = 0;

    for (const product of products) {
      if (product.averageCost === null) {
        estimatedInventoryValue += decimalToSen(product.priceBuy) * product.stockQty;
        estimatedProductCount += 1;
        continue;
      }

      costedInventoryValue += decimalToSen(product.averageCost) * product.stockQty;
    }

    let receivablesTotal = 0;
    const customerIds = new Set<string>();
    for (const transaction of outstandingTransactions) {
      receivablesTotal += Math.round(Number(transaction.outstandingAmount));
      if (transaction.customerId) customerIds.add(transaction.customerId);
    }

    const inventoryTotal = costedInventoryValue + estimatedInventoryValue;
    const notes = [
      'Neraca ini parsial: hanya piutang usaha dan persediaan yang dapat dihitung dari data aplikasi.',
      'Kas dan setara kas belum tersedia karena belum ada ledger kas atau bank.',
      'Aset tetap, utang usaha, utang bank, modal awal, dan laba ditahan belum tersedia.',
      'Total aset terukur bukan total aset dan tidak dapat disamakan dengan liabilitas ditambah ekuitas.',
    ];
    if (estimatedProductCount > 0) {
      notes.push(
        `${estimatedProductCount} produk memakai harga beli sebagai estimasi biaya persediaan karena average cost belum tersedia.`,
      );
    }

    return {
      asOf: asOf.toISOString(),
      assets: {
        inventory: {
          totalValue: sen(inventoryTotal),
          costedValue: sen(costedInventoryValue),
          estimatedValue: sen(estimatedInventoryValue),
          productCount: products.length,
          estimatedProductCount,
        },
        receivables: {
          totalValue: sen(receivablesTotal),
          invoiceCount: outstandingTransactions.length,
          customerCount: customerIds.size,
        },
        measuredTotal: sen(inventoryTotal + receivablesTotal),
      },
      notes,
    };
  }

  async sales(from: Date, to: Date, groupBy: string = 'day') {
    const transactions = await this.prisma.transaction.findMany({
      where: {
        status: 'COMPLETED',
        transactionDate: { gte: from, lte: to },
      },
      include: {
        items: {
          include: {
            product: {
              select: {
                category: { select: { id: true, name: true } },
              },
            },
          },
        },
        payments: true,
      },
      orderBy: { transactionDate: 'asc' },
    });

    const allItems = transactions.flatMap((t) => t.items);
    const grossTotal = sum(...allItems.map((i) => sen(Number(i.grossAmount))));
    const discountTotal = sum(...allItems.map((i) => sen(Number(i.discountAmount))));
    const netTotal = sum(...allItems.map((i) => sen(Number(i.netAmount))));
    const taxTotal = sum(...allItems.map((i) => sen(Number(i.taxAmount))));
    const averageBasket =
      transactions.length > 0 ? sen(Math.round(Number(netTotal) / transactions.length)) : sen(0);

    type RowAccumulator = {
      key: string;
      label: string;
      total: number;
      transactionIds: Set<string>;
      itemCount: number;
      itemCountedTransactionIds: Set<string>;
    };
    const rowsByKey = new Map<string, RowAccumulator>();

    const addRow = (
      key: string,
      label: string,
      amount: number,
      transactionId: string,
      itemCount: number,
      countItemsOnce = false,
    ) => {
      let row = rowsByKey.get(key);
      if (!row) {
        row = {
          key,
          label,
          total: 0,
          transactionIds: new Set<string>(),
          itemCount: 0,
          itemCountedTransactionIds: new Set<string>(),
        };
        rowsByKey.set(key, row);
      }
      row.total += amount;
      row.transactionIds.add(transactionId);
      if (countItemsOnce) {
        if (!row.itemCountedTransactionIds.has(transactionId)) {
          row.itemCount += itemCount;
          row.itemCountedTransactionIds.add(transactionId);
        }
      } else {
        row.itemCount += itemCount;
      }
    };

    for (const transaction of transactions) {
      const net = transaction.items.reduce(
        (total, item) => total + Math.round(Number(item.netAmount)),
        0,
      );
      const itemCount = transaction.items.length;
      const transactionDate = transaction.transactionDate;

      switch (groupBy) {
        case 'week': {
          const weekStart = startOfWeek(transactionDate);
          const key = localDateKey(weekStart);
          addRow(key, `Minggu ${key}`, net, transaction.id, itemCount);
          break;
        }
        case 'month': {
          const key = `${transactionDate.getFullYear()}-${String(transactionDate.getMonth() + 1).padStart(2, '0')}`;
          addRow(key, key, net, transaction.id, itemCount);
          break;
        }
        case 'category': {
          for (const item of transaction.items) {
            const category = item.product?.category;
            const key = category?.id ?? 'uncategorized';
            const label = category?.name ?? 'Tanpa kategori';
            addRow(key, label, Math.round(Number(item.netAmount)), transaction.id, 1);
          }
          break;
        }
        case 'product': {
          for (const item of transaction.items) {
            addRow(
              item.productId,
              item.productName,
              Math.round(Number(item.netAmount)),
              transaction.id,
              1,
            );
          }
          break;
        }
        case 'paymentMethod': {
          for (const payment of transaction.payments) {
            addRow(
              payment.method,
              PAYMENT_METHOD_LABELS[payment.method] ?? payment.method,
              Math.round(Number(payment.amount)),
              transaction.id,
              itemCount,
              true,
            );
          }
          break;
        }
        default: {
          const key = localDateKey(transactionDate);
          addRow(key, key, net, transaction.id, itemCount);
          break;
        }
      }
    }

    const chronological = groupBy === 'day' || groupBy === 'week' || groupBy === 'month';
    const rows = [...rowsByKey.values()]
      .sort((a, b) => {
        if (chronological) return a.key.localeCompare(b.key);
        return b.total - a.total || a.label.localeCompare(b.label);
      })
      .map((row) => ({
        key: row.key,
        label: row.label,
        total: sen(Math.round(row.total)),
        transactionCount: row.transactionIds.size,
        itemCount: row.itemCount,
      }));

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      groupBy,
      summary: {
        grossTotal,
        discountTotal,
        netTotal,
        taxTotal,
        transactionCount: transactions.length,
        itemCount: allItems.length,
        averageBasket,
      },
      rows,
    };
  }
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: 'Tunai',
  TRANSFER: 'Transfer',
  QRIS: 'QRIS',
  DEBT: 'Utang',
};

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function startOfWeek(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - offset);
  return start;
}
