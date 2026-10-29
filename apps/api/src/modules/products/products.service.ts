import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { rupiahToSen, sen } from '@warung/shared';

import { PrismaService } from '../../prisma/prisma.service.js';
import { StockService } from '../stock/services/stock.service.js';
import type { CreateProductDto } from './dto/create-product.dto.js';
import type { UpdateProductDto } from './dto/update-product.dto.js';

type ProductMoney = {
  priceBuy: { toString(): string } | string | number;
  priceSell: { toString(): string } | string | number;
  priceWholesale: { toString(): string } | string | number | null;
  averageCost: { toString(): string } | string | number | null;
};

function toProductDto<T extends ProductMoney>(product: T) {
  return {
    ...product,
    priceBuy: rupiahToSen(Number(product.priceBuy)),
    priceSell: rupiahToSen(Number(product.priceSell)),
    priceWholesale: product.priceWholesale === null ? null : rupiahToSen(Number(product.priceWholesale)),
    averageCost: product.averageCost == null ? null : rupiahToSen(Number(product.averageCost)),
  };
}

function senToRupiahDecimal(value: number): string {
  return (sen(value) / 100).toFixed(2);
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160);
}

function assertStock(value: number | undefined): number {
  if (value === undefined) return 0;
  if (!Number.isInteger(value) || value < 0) {
    throw new BadRequestException('Stok harus bilangan bulat dan tidak boleh negatif');
  }
  return value;
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
  ) {}

  async create(dto: CreateProductDto, userId: string) {
    const initialStock = assertStock(dto.stock);
    const baseSlug = slugify(dto.name);
    const slug = `${baseSlug}-${Date.now().toString(36)}`.slice(0, 180);

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          sku: dto.sku ?? `SKU-${Date.now()}`,
          barcode: dto.barcode ?? null,
          name: dto.name,
          slug,
          description: dto.description ?? null,
          categoryId: dto.categoryId ?? null,
          priceBuy: senToRupiahDecimal(dto.priceBuy),
          priceSell: senToRupiahDecimal(dto.priceSell),
          priceWholesale: dto.priceWholesale === undefined ? null : senToRupiahDecimal(dto.priceWholesale),
          stockQty: 0,
          minStock: dto.minStock ?? 0,
          unit: (dto.unit as any) ?? 'PCS',
          imageUrl: dto.imageUrl ?? null,
          wholesaleMinQty: dto.wholesaleMinQty ?? null,
          isActive: dto.isActive ?? true,
          isFeatured: dto.isFeatured ?? false,
          isPublic: dto.isPublic ?? true,
        },
      });

      if (initialStock === 0) {
        return toProductDto(created);
      }

      const applied = await this.stock.applyDeltaDetailedInTransaction(tx, {
        productId: created.id,
        qtyDelta: initialStock,
        type: 'ADJUSTMENT_IN',
        refType: 'MANUAL',
        notes: 'Stok awal produk',
        createdById: userId,
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'STOCK_ADJUST',
          entity: 'STOCK_MOVEMENT',
          entityId: applied.movementId,
          newValue: {
            productId: created.id,
            productName: created.name,
            type: 'ADJUSTMENT_IN',
            qty: initialStock,
            direction: 'IN',
            stockBefore: applied.stockBefore,
            stockAfter: applied.stockAfter,
            refType: 'MANUAL',
            notes: 'Stok awal produk',
          },
        },
      });

      const refreshed = await tx.product.findUniqueOrThrow({ where: { id: created.id } });
      return toProductDto(refreshed);
    });
  }

  async findAll() {
    const products = await this.prisma.product.findMany({
      where: { deletedAt: null },
      include: { category: true },
      orderBy: { name: 'asc' },
    });
    return products.map(toProductDto);
  }

  async findOne(id: string) {
    const p = await this.prisma.product.findFirst({ where: { id, deletedAt: null }, include: { category: true } });
    if (!p) throw new NotFoundException('Produk tidak ditemukan');
    return toProductDto(p);
  }

  async update(id: string, dto: UpdateProductDto, userId: string) {
    const data = this.toUpdateData(dto);

    if (dto.stock === undefined) {
      const updated = await this.prisma.product.update({ where: { id }, data });
      return toProductDto(updated);
    }

    const nextStock = assertStock(dto.stock);

    return this.prisma.$transaction(async (tx) => {
      const current = await tx.product.findUnique({
        where: { id },
        select: { id: true, stockQty: true },
      });
      if (!current) {
        throw new NotFoundException('Produk tidak ditemukan');
      }

      const updated = await tx.product.update({ where: { id }, data });
      const qtyDelta = nextStock - current.stockQty;
      if (qtyDelta === 0) {
        return toProductDto(updated);
      }

      const applied = await this.stock.applyDeltaDetailedInTransaction(tx, {
        productId: id,
        qtyDelta,
        type: qtyDelta > 0 ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
        refType: 'MANUAL',
        notes: 'Penyesuaian stok dari edit produk',
        createdById: userId,
      });

      if (applied.stockAfter !== nextStock) {
        throw new ConflictException('Stok berubah saat produk disimpan. Muat ulang data produk.');
      }

      await tx.auditLog.create({
        data: {
          userId,
          action: 'STOCK_ADJUST',
          entity: 'STOCK_MOVEMENT',
          entityId: applied.movementId,
          newValue: {
            productId: id,
            productName: updated.name,
            type: qtyDelta > 0 ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
            qty: Math.abs(qtyDelta),
            direction: qtyDelta > 0 ? 'IN' : 'OUT',
            stockBefore: applied.stockBefore,
            stockAfter: applied.stockAfter,
            refType: 'MANUAL',
            notes: 'Penyesuaian stok dari edit produk',
          },
        },
      });

      const refreshed = await tx.product.findUniqueOrThrow({ where: { id } });
      return toProductDto(refreshed);
    });
  }

  async remove(id: string) {
    await this.prisma.product.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
  }

  private toUpdateData(dto: UpdateProductDto) {
    const data: any = { ...dto };
    delete data.stock;
    delete data.priceBuy;
    delete data.priceSell;
    delete data.priceWholesale;
    if (dto.priceBuy !== undefined) data.priceBuy = senToRupiahDecimal(dto.priceBuy);
    if (dto.priceSell !== undefined) data.priceSell = senToRupiahDecimal(dto.priceSell);
    if (dto.priceWholesale !== undefined) data.priceWholesale = senToRupiahDecimal(dto.priceWholesale);
    if (dto.name) data.slug = `${slugify(dto.name)}-${Date.now().toString(36)}`.slice(0, 180);
    return data;
  }
}
