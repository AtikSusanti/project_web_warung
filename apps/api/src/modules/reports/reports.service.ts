import { Injectable } from '@nestjs/common';
import { decimalToSen, sen } from '@warung/shared';

import { PrismaService } from '../../prisma/prisma.service.js';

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
  constructor(private readonly prisma: PrismaService) {}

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
}
