import { describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../prisma/prisma.service.js';
import type { StockService } from '../stock/services/stock.service.js';
import type { TransactionsService } from '../transactions/transactions.service.js';
import type { DocumentSequenceService } from './document-sequence.service.js';
import { OrdersService } from './orders.service.js';

const now = new Date('2026-10-21T08:00:00.000Z');
const from = new Date('2026-10-01T00:00:00.000Z');
const to = new Date('2026-10-31T23:59:59.000Z');

const orderRow = {
  id: 'order-1',
  orderNo: 'ORD/2026/10/00001',
  customerName: 'Budi',
  customerPhone: '6281234567890',
  status: 'CONFIRMED',
  subtotal: '1200.00',
  total: '1500.00',
  waUrl: 'https://wa.me/6281234567890',
  createdAt: now,
  items: [
    {
      id: 'item-1',
      productName: 'Indomie',
      qty: 2,
      total: '1500.00',
    },
  ],
};

function setup(orders: unknown[] = [orderRow]) {
  const count = vi.fn().mockResolvedValue(orders.length);
  const findMany = vi.fn().mockResolvedValue(orders);
  const prisma = {
    order: { count, findMany },
    $transaction: vi.fn(async (operations: unknown) => Promise.all(operations as Promise<unknown>[])),
  } as unknown as PrismaService;
  const service = new OrdersService(
    prisma,
    {} as DocumentSequenceService,
    {} as StockService,
    {} as TransactionsService,
  );
  return { service, count, findMany };
}

describe('OrdersService.findAll', () => {
  it('memfilter daftar order tanpa memakai kolom deletedAt yang tidak ada', async () => {
    const { service, count, findMany } = setup();

    const result = await service.findAll({
      page: 1,
      pageSize: 10,
      status: 'CONFIRMED',
      search: 'budi',
      from,
      to,
    });

    const expectedWhere = {
      status: 'CONFIRMED',
      OR: [
        { customerName: { contains: 'budi', mode: 'insensitive' } },
        { orderNo: { contains: 'budi', mode: 'insensitive' } },
        { customerPhone: { contains: 'budi' } },
      ],
      createdAt: { gte: from, lte: to },
    };
    const where = count.mock.calls[0]?.[0]?.where;
    expect(where).toEqual(expectedWhere);
    expect(where).not.toHaveProperty('deletedAt');
    expect(findMany).toHaveBeenCalledWith({
      where: expectedWhere,
      include: { items: true },
      orderBy: { createdAt: 'desc' },
      skip: 0,
      take: 10,
    });
    expect(result).toEqual({
      data: [
        {
          id: 'order-1',
          orderNo: 'ORD/2026/10/00001',
          customerName: 'Budi',
          customerPhone: '6281234567890',
          status: 'CONFIRMED',
          subtotal: '1200.00',
          total: '1500.00',
          itemCount: 1,
          waUrl: 'https://wa.me/6281234567890',
          createdAt: now,
          items: [
            {
              id: 'item-1',
              productName: 'Indomie',
              qty: 2,
              total: '1500.00',
            },
          ],
        },
      ],
      meta: {
        page: 1,
        pageSize: 10,
        total: 1,
        totalPages: 1,
      },
    });
  });

  it('mengirim filter kosong saat tidak ada parameter daftar order', async () => {
    const { service, count, findMany } = setup([]);

    await service.findAll({});

    expect(count).toHaveBeenCalledWith({ where: {} });
    expect(findMany.mock.calls[0]?.[0]?.where).toEqual({});
    expect(findMany.mock.calls[0]?.[0]?.where).not.toHaveProperty('deletedAt');
  });
});
