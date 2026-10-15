import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service.js';
import type { CreateProductDto } from './dto/create-product.dto.js';
import type { UpdateProductDto } from './dto/update-product.dto.js';

function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160);
}

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateProductDto) {
    const baseSlug = slugify(dto.name);
    const slug = `${baseSlug}-${Date.now().toString(36)}`.slice(0, 180);
    return this.prisma.product.create({
      data: {
        sku: dto.sku ?? `SKU-${Date.now()}`,
        barcode: dto.barcode ?? null,
        name: dto.name,
        slug,
        description: dto.description ?? null,
        categoryId: dto.categoryId ?? null,
        priceBuy: dto.priceBuy,
        priceSell: dto.priceSell,
        priceWholesale: dto.priceWholesale ?? null,
        stockQty: dto.stock ?? 0,
        minStock: dto.minStock ?? 0,
        unit: (dto.unit as any) ?? 'PCS',
        imageUrl: dto.imageUrl ?? null,
        wholesaleMinQty: dto.wholesaleMinQty ?? null,
        isActive: dto.isActive ?? true,
        isFeatured: dto.isFeatured ?? false,
        isPublic: dto.isPublic ?? true,
      },
    });
  }

  async findAll() {
    return this.prisma.product.findMany({
      where: { deletedAt: null },
      include: { category: true },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: string) {
    const p = await this.prisma.product.findFirst({ where: { id, deletedAt: null }, include: { category: true } });
    if (!p) throw new NotFoundException('Produk tidak ditemukan');
    return p;
  }

  async update(id: string, dto: UpdateProductDto) {
    const data: any = { ...dto };
    if (dto.stock !== undefined) data.stockQty = dto.stock;
    if (dto.name) data.slug = `${slugify(dto.name)}-${Date.now().toString(36)}`.slice(0, 180);
    return this.prisma.product.update({ where: { id }, data });
  }

  async remove(id: string) {
    await this.prisma.product.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
  }
}