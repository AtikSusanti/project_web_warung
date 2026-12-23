import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  type ConvertOrderInput,
  decimalToSen,
  normalizeIndonesianPhone,
  rupiahToSen,
  sen,
  senToDecimalString,
  WA_PHONE_PATTERN,
  type WhatsAppOrderLine,
  type WhatsAppOrderPayload,
} from '@warung/shared';

import { PrismaService } from '../../prisma/prisma.service.js';
import { StockService } from '../stock/services/stock.service.js';
import { TransactionsService } from '../transactions/transactions.service.js';
import { DocumentSequenceService } from './document-sequence.service.js';
import type { CreateOrderDto } from './dto/create-order.dto.js';
import type { UpdateOrderStatusDto } from './dto/update-order-status.dto.js';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly docSeq: DocumentSequenceService,
    private readonly stock: StockService,
    private readonly transactions: TransactionsService,
  ) {}

  async create(dto: CreateOrderDto) {
    const seen = new Set<string>();
    for (const line of dto.lines) {
      if (seen.has(line.productId)) {
        throw new BadRequestException('Produk yang sama tidak boleh muncul di lebih dari satu baris');
      }
      seen.add(line.productId);
    }

    const products = await this.prisma.product.findMany({
      where: {
        id: { in: dto.lines.map((l) => l.productId) },
        deletedAt: null,
        isActive: true,
        isPublic: true,
      },
      select: {
        id: true,
        sku: true,
        name: true,
        unit: true,
        priceBuy: true,
        priceSell: true,
        averageCost: true,
        stockQty: true,
      },
    });

    const productMap = new Map(products.map((p) => [p.id, p]));

    for (const line of dto.lines) {
      const p = productMap.get(line.productId);
      if (!p) throw new BadRequestException(`Produk ${line.productId} tidak ditemukan atau tidak aktif`);
      if (line.qty <= 0) throw new BadRequestException(`Jumlah ${p.name} harus lebih dari nol`);
      if (line.qty > p.stockQty) {
        throw new BadRequestException(
          `Stok ${p.name} tidak cukup (tersedia ${p.stockQty}, diminta ${line.qty})`,
        );
      }
    }

    const costingActive = await this.stock.isCostingActive();
    const lines = dto.lines.map((line, index) => {
      const p = productMap.get(line.productId)!;
      const unitPrice = rupiahToSen(Number(p.priceSell));
      const total = sen(unitPrice * line.qty);
      const hppUnitCost = costingActive
        ? p.averageCost === null
          ? null
          : decimalToSen(p.averageCost)
        : null;
      return {
        productId: p.id,
        sku: p.sku,
        productName: p.name,
        unit: p.unit,
        qty: line.qty,
        unitPrice,
        total,
        stockAtOrder: p.stockQty,
        hppUnitCost,
        index: index + 1,
      };
    });

    const subtotal = lines.reduce((acc, l) => sen(acc + l.total), sen(0));
    const total = subtotal;

    const settings = await this.prisma.setting.findUnique({ where: { id: 1 } });
    const storeName = settings?.storeName ?? 'Warung';
    const sellerPhoneRaw = settings?.waPhoneNumber?.trim() ?? '';
    const sellerPhone = normalizeIndonesianPhone(sellerPhoneRaw);
    if (!sellerPhone || !WA_PHONE_PATTERN.test(sellerPhone)) {
      throw new BadRequestException(
        sellerPhoneRaw
          ? 'Nomor WhatsApp penjual tidak valid. Periksa pengaturan toko.'
          : 'Nomor WhatsApp penjual belum diatur. Hubungi admin toko.',
      );
    }

    const orderNo = await this.docSeq.nextNumber('ORDER');

    const waLines: WhatsAppOrderLine[] = lines.map((l) => ({
      index: l.index,
      name: l.productName,
      qty: l.qty,
      unitPrice: l.unitPrice,
      total: l.total,
    }));

    const payload: WhatsAppOrderPayload = {
      customerName: dto.customerName,
      storeName,
      lines: waLines,
      subtotal,
      discountTotal: sen(0),
      total,
      note: dto.note,
      orderReference: orderNo,
      dateLabel: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }),
    };

    const waMessage = buildWhatsAppMessage(payload);
    const waUrl = buildWhatsAppUrl(sellerPhone, waMessage);
    if (!waUrl) {
      throw new BadRequestException('Nomor WhatsApp penjual tidak valid. Periksa pengaturan toko.');
    }

    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          orderNo,
          customerName: dto.customerName,
          customerPhone: dto.customerPhone,
          subtotal: subtotal.toString(),
          discountTotal: '0',
          total: total.toString(),
          status: 'PENDING_WA',
          note: dto.note ?? null,
          adminNote: dto.adminNote ?? null,
          waMessage,
          waUrl,
          waChannel: 'deep_link',
          items: {
            create: lines.map((l) => ({
              productId: l.productId,
              sku: l.sku,
              productName: l.productName,
              unit: l.unit,
              qty: l.qty,
              unitPrice: l.unitPrice.toString(),
              total: l.total.toString(),
              stockAtOrder: l.stockAtOrder,
              hppUnitCost:
                l.hppUnitCost === null
                  ? null
                  : senToDecimalString(sen(l.hppUnitCost)),
            })),
          },
        },
        include: { items: true },
      });

      await this.stock.applyBatchInTransaction(
        tx,
        lines.map((line) => ({
          productId: line.productId,
          qtyDelta: -line.qty,
          type: 'SALE',
          refType: 'ORDER',
          refId: order.id,
          notes: `Order ${orderNo}`,
          costingActive,
        })),
      );

      return {
        id: order.id,
        orderNo: order.orderNo,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        status: order.status,
        subtotal: order.subtotal.toString(),
        total: order.total.toString(),
        waMessage: order.waMessage,
        waUrl: order.waUrl,
        createdAt: order.createdAt,
        items: order.items.map((item) => ({
          id: item.id,
          productName: item.productName,
          sku: item.sku,
          qty: item.qty,
          unitPrice: item.unitPrice.toString(),
          total: item.total.toString(),
        })),
      };
    });
  }

  async findAll(query: {
    page?: number;
    pageSize?: number;
    status?: string;
    search?: string;
    from?: Date;
    to?: Date;
  }) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Prisma.OrderWhereInput = {};
    if (query.status && query.status !== 'all') {
      where.status = query.status as Prisma.OrderWhereInput['status'];
    }
    if (query.search) {
      where.OR = [
        { customerName: { contains: query.search, mode: 'insensitive' } },
        { orderNo: { contains: query.search, mode: 'insensitive' } },
        { customerPhone: { contains: query.search } },
      ];
    }
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: query.from } : {}),
        ...(query.to ? { lte: query.to } : {}),
      };
    }

    const [total, orders] = await this.prisma.$transaction([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        include: { items: true },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      data: orders.map((o) => ({
        id: o.id,
        orderNo: o.orderNo,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        status: o.status,
        subtotal: o.subtotal.toString(),
        total: o.total.toString(),
        itemCount: o.items.length,
        waUrl: o.waUrl,
        createdAt: o.createdAt,
        items: o.items.map((i) => ({
          id: i.id,
          productName: i.productName,
          qty: i.qty,
          total: i.total.toString(),
        })),
      })),
      meta: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async findOne(id: string) {
    const order = await this.prisma.order.findFirst({
      where: { id },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order tidak ditemukan');

    return {
      id: order.id,
      orderNo: order.orderNo,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      status: order.status,
      subtotal: order.subtotal.toString(),
      total: order.total.toString(),
      note: order.note,
      adminNote: order.adminNote,
      waMessage: order.waMessage,
      waUrl: order.waUrl,
      waSentAt: order.waSentAt,
      confirmedAt: order.confirmedAt,
      cancelledAt: order.cancelledAt,
      cancelReason: order.cancelReason,
      createdAt: order.createdAt,
      items: order.items.map((i) => ({
        id: i.id,
        productId: i.productId,
        productName: i.productName,
        sku: i.sku,
        qty: i.qty,
        unit: i.unit,
        unitPrice: i.unitPrice.toString(),
        total: i.total.toString(),
        stockAtOrder: i.stockAtOrder,
      })),
    };
  }

  async updateStatus(id: string, dto: UpdateOrderStatusDto, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id },
        include: { items: true },
      });
      if (!order) throw new NotFoundException('Order tidak ditemukan');

      const validTransitions: Record<string, string[]> = {
        PENDING_WA: ['WA_SENT', 'CANCELLED'],
        WA_SENT: ['CONFIRMED', 'CANCELLED'],
        CONFIRMED: ['CANCELLED'],
        CONVERTED: [],
        CANCELLED: [],
      };

      const allowed = validTransitions[order.status] ?? [];
      if (!allowed.includes(dto.status)) {
        throw new BadRequestException(
          `Tidak bisa mengubah status dari ${order.status} ke ${dto.status}`,
        );
      }

      const now = new Date();
      const updateData: Prisma.OrderUpdateManyMutationInput = { status: dto.status };

      if (dto.status === 'WA_SENT') updateData.waSentAt = now;
      if (dto.status === 'CONFIRMED') updateData.confirmedAt = now;
      if (dto.status === 'CANCELLED') {
        updateData.cancelledAt = now;
        updateData.cancelReason = dto.note ?? null;

        for (const item of order.items) {
          await this.stock.applyDeltaDetailedInTransaction(tx, {
            productId: item.productId,
            qtyDelta: item.qty,
            type: 'RETURN',
            refType: 'ORDER',
            refId: order.id,
            notes: `Order ${order.orderNo} dibatalkan`,
            unitCost:
              item.hppUnitCost === null
                ? undefined
                : senToDecimalString(decimalToSen(item.hppUnitCost)),
            createdById: userId,
          });
        }
      }

      const changed = await tx.order.updateMany({
        where: { id, status: order.status },
        data: updateData,
      });
      if (changed.count === 0) {
        throw new ConflictException('Status order berubah. Muat ulang data order.');
      }

      await tx.auditLog.create({
        data: {
          userId,
          action: 'ORDER_STATUS',
          entity: 'ORDER',
          entityId: id,
          oldValue: { status: order.status },
          newValue: { status: dto.status, note: dto.note ?? null },
        },
      });

      const updated = await tx.order.findUniqueOrThrow({ where: { id } });
      return {
        id: updated.id,
        orderNo: updated.orderNo,
        status: updated.status,
        waSentAt: updated.waSentAt,
        confirmedAt: updated.confirmedAt,
        cancelledAt: updated.cancelledAt,
        cancelReason: updated.cancelReason,
      };
    });
  }

  async convert(id: string, input: ConvertOrderInput, userId: string) {
    return this.transactions.createFromOrder(id, input, userId);
  }
}
