import { randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  buildPaginationMeta,
  decimalToSen,
  DIRECTIONS,
  type InventoryCutoverActivateInput,
  type InventoryCutoverPreview,
  type InventoryCutoverProduct,
  type InventoryCutoverStatus,
  sen,
  senToDecimalString,
  type StockAdjustmentInput,
  type StockMovementDto,
  type StockMovementQuery,
  type StockMovementType,
  type StockOpnameInput,
  type StockOpnameResult,
} from '@warung/shared';

import { PrismaService } from '../../../prisma/prisma.service.js';

const CUTOVER_APP_STATE_KEY = 'inventory_cost_cutover_v1';

interface CutoverLine {
  productId: string;
  sku: string;
  name: string;
  stockQty: number;
  countedQty: number;
  unitCost: number;
  totalValue: number;
  costVerified: true;
}

interface CutoverMeta {
  active: true;
  activatedAt: string;
  activatedById: string;
  activatedByName: string | null;
  productCount: number;
  totalOpeningValue: number;
  note: string | null;
  lines: CutoverLine[];
}

export interface StockDelta {
  productId: string;
  qtyDelta: number;
  type: StockMovementType;
  refType?: 'TRANSACTION' | 'ORDER' | 'OPNAME' | 'MANUAL' | 'PURCHASE';
  refId?: string;
  notes?: string | null;
  /** Nilai biaya per unit. `number` = sen, `string` = rupiah desimal. */
  unitCost?: number | string;
  createdById?: string;
  /** Diisi batch agar status cutover tidak dibaca berulang kali. */
  costingActive?: boolean;
}

export interface AppliedStockDelta {
  stockQty: number;
  stockBefore: number;
  stockAfter: number;
  movementId: string;
  unitCostSen: number | null;
}

const STOCK_MOVEMENT_INCLUDE = {
  product: { select: { name: true } },
  createdBy: { select: { fullName: true } },
} satisfies Prisma.StockMovementInclude;

type StockMovementWithRelations = Prisma.StockMovementGetPayload<{
  include: typeof STOCK_MOVEMENT_INCLUDE;
}>;

function toStockMovementDto(movement: StockMovementWithRelations): StockMovementDto {
  return {
    id: movement.id,
    productId: movement.productId,
    productName: movement.product?.name ?? '',
    type: movement.type,
    qty: Math.abs(movement.qty),
    direction: movement.qty < 0 ? 'OUT' : 'IN',
    stockBefore: movement.stockBefore,
    stockAfter: movement.stockAfter,
    refType: movement.refType,
    refId: movement.refId,
    notes: movement.notes,
    unitCost: movement.unitCost === null ? null : decimalToSen(movement.unitCost),
    createdById: movement.createdById,
    createdByName: movement.createdBy?.fullName ?? null,
    createdAt: movement.createdAt.toISOString(),
  };
}

@Injectable()
export class StockService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Apply stock delta atomically: UPDATE products.stockQty by delta with guard (>=0),
   * insert StockMovement with stockBefore/stockAfter in same transaction.
   * Returns new stockQty.
   */
  async applyDelta(delta: StockDelta): Promise<number> {
    return this.prisma.$transaction((tx) => this.applyDeltaInTransaction(tx, delta));
  }

  async applyDeltaInTransaction(tx: Prisma.TransactionClient, delta: StockDelta): Promise<number> {
    const applied = await this.applyDeltaDetailedInTransaction(tx, delta);
    return applied.stockQty;
  }

  async applyDeltaDetailedInTransaction(
    tx: Prisma.TransactionClient,
    delta: StockDelta,
  ): Promise<AppliedStockDelta> {
    if (delta.qtyDelta === 0) {
      throw new BadRequestException('qtyDelta tidak boleh 0');
    }

    const product = await tx.product.findUnique({
      where: { id: delta.productId },
      select: { id: true, stockQty: true, priceBuy: true, averageCost: true },
    });
    if (!product) {
      throw new BadRequestException('Produk tidak ditemukan');
    }

    const stockBefore = product.stockQty;
    const stockAfter = stockBefore + delta.qtyDelta;

    if (stockAfter < 0) {
      throw new BadRequestException('Stok tidak cukup');
    }

    const costingActive = delta.costingActive ?? (await this.isCostingActive(tx));
    const explicitCostSen = this.normalizeUnitCost(delta.unitCost);
    const currentAverageSen =
      product.averageCost == null ? null : decimalToSen(product.averageCost);
    const priceBuySen =
      product.priceBuy == null ? null : decimalToSen(product.priceBuy);
    const fallbackCostSen = currentAverageSen ?? priceBuySen;
    const isInbound = delta.qtyDelta > 0;
    const inboundCostSen = explicitCostSen ?? fallbackCostSen;

    const movementCostSen =
      explicitCostSen ?? (costingActive ? fallbackCostSen : null);

    const data: Prisma.ProductUpdateManyMutationInput = {
      stockQty: { increment: delta.qtyDelta },
      version: { increment: 1 },
    };

    if (costingActive && isInbound) {
      if (inboundCostSen === null) {
        throw new BadRequestException(
          'Nilai biaya barang masuk belum tersedia; isi harga modal terlebih dahulu',
        );
      }
      const nextAverageSen = this.calculateWeightedAverage(
        stockBefore,
        currentAverageSen,
        delta.qtyDelta,
        inboundCostSen,
      );
      data.averageCost = senToDecimalString(sen(nextAverageSen));
    }

    const updated = await tx.product.updateMany({
      where: { id: delta.productId, stockQty: stockBefore },
      data,
    });
    if (updated.count === 0) {
      throw new BadRequestException('Konflik stok, coba ulangi');
    }

    const movement = await tx.stockMovement.create({
      data: {
        productId: delta.productId,
        type: delta.type,
        qty: delta.qtyDelta,
        stockBefore,
        stockAfter,
        refType: delta.refType,
        refId: delta.refId,
        notes: delta.notes ?? null,
        unitCost:
          movementCostSen === null ? null : senToDecimalString(sen(movementCostSen)),
        createdById: delta.createdById,
      },
    });

    const current = await tx.product.findUniqueOrThrow({
      where: { id: delta.productId },
      select: { stockQty: true },
    });
    return {
      stockQty: current.stockQty,
      stockBefore,
      stockAfter,
      movementId: movement.id,
      unitCostSen: movementCostSen,
    };
  }

  async applyBatch(deltas: StockDelta[]): Promise<Record<string, number>> {
    if (deltas.length === 0) return {};
    const result = new Map<string, number>();
    for (const d of deltas) {
      const s = await this.applyDelta(d);
      result.set(d.productId, s);
    }
    const out: Record<string, number> = {};
    for (const [k, v] of result) out[k] = v;
    return out;
  }

  async applyBatchInTransaction(
    tx: Prisma.TransactionClient,
    deltas: StockDelta[],
  ): Promise<Record<string, number>> {
    if (deltas.length === 0) return {};
    const sorted = [...deltas].sort((a, b) =>
      a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0,
    );
    const costingActive =
      deltas.find((delta) => delta.costingActive !== undefined)?.costingActive ??
      (await this.isCostingActive(tx));
    const result: Record<string, number> = {};
    for (const delta of sorted) {
      result[delta.productId] = await this.applyDeltaInTransaction(tx, {
        ...delta,
        costingActive,
      });
    }
    return result;
  }

  async adjust(input: StockAdjustmentInput, userId: string): Promise<StockMovementDto> {
    const notes = this.normalizeNotes(input.notes);
    const direction = DIRECTIONS[input.type];
    const qtyDelta = direction === 'IN' ? input.qty : -input.qty;
    const newCostPrice = input.type === 'PURCHASE' ? input.newCostPrice ?? null : null;
    const unitCost =
      newCostPrice === null ? undefined : senToDecimalString(sen(newCostPrice));

    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: input.productId },
        select: { id: true, name: true, stockQty: true, priceBuy: true },
      });
      if (!product) {
        throw new BadRequestException('Produk tidak ditemukan');
      }

      const costingActive = await this.isCostingActive(tx);
      const applied = await this.applyDeltaDetailedInTransaction(tx, {
        productId: input.productId,
        qtyDelta,
        type: input.type,
        refType: input.type === 'PURCHASE' ? 'PURCHASE' : 'MANUAL',
        notes,
        unitCost,
        createdById: userId,
        costingActive,
      });

      let oldPriceBuy: number | null = null;
      if (unitCost !== undefined) {
        oldPriceBuy = decimalToSen(product.priceBuy);
        await tx.product.update({
          where: { id: input.productId },
          data: { priceBuy: unitCost, version: { increment: 1 } },
        });
      }

      await tx.auditLog.create({
        data: {
          userId,
          action: 'STOCK_ADJUST',
          entity: 'STOCK_MOVEMENT',
          entityId: applied.movementId,
          newValue: {
            productId: product.id,
            productName: product.name,
            type: input.type,
            qty: input.qty,
            direction,
            stockBefore: applied.stockBefore,
            stockAfter: applied.stockAfter,
            refType: input.type === 'PURCHASE' ? 'PURCHASE' : 'MANUAL',
            unitCost: newCostPrice,
            oldPriceBuy,
            newPriceBuy: newCostPrice,
            notes,
          },
        },
      });

      const movement = await tx.stockMovement.findUniqueOrThrow({
        where: { id: applied.movementId },
        include: STOCK_MOVEMENT_INCLUDE,
      });
      return toStockMovementDto(movement);
    });
  }

  async opname(input: StockOpnameInput, userId: string): Promise<StockOpnameResult> {
    const notes = this.normalizeNotes(input.notes);
    const productIds = input.lines.map((line) => line.productId);
    const seen = new Set<string>();
    for (const productId of productIds) {
      if (seen.has(productId)) {
        throw new BadRequestException({
          code: 'VALIDATION_FAILED',
          message: 'Produk tidak boleh muncul lebih dari satu kali dalam satu sesi opname',
          details: { lines: [productId] },
        });
      }
      seen.add(productId);
    }

    const sessionId = randomUUID();

    return this.prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, stockQty: true },
      });
      const stockById = new Map(products.map((product) => [product.id, product.stockQty]));
      const missing = productIds.filter((productId) => !stockById.has(productId));
      if (missing.length > 0) {
        throw new BadRequestException({
          code: 'VALIDATION_FAILED',
          message: `Produk tidak ditemukan: ${missing.join(', ')}`,
          details: { productIds: missing },
        });
      }

      let adjustedLines = 0;
      let unchangedLines = 0;
      let totalIn = 0;
      let totalOut = 0;
      const costingActive = await this.isCostingActive(tx);
      const auditLines: Array<{
        productId: string;
        countedQty: number;
        stockBefore: number;
        stockAfter: number;
        qtyDelta: number;
      }> = [];

      for (const line of input.lines) {
        const stockBefore = stockById.get(line.productId)!;
        const qtyDelta = line.countedQty - stockBefore;
        if (qtyDelta === 0) {
          unchangedLines += 1;
          auditLines.push({
            productId: line.productId,
            countedQty: line.countedQty,
            stockBefore,
            stockAfter: stockBefore,
            qtyDelta: 0,
          });
          continue;
        }

        const applied = await this.applyDeltaDetailedInTransaction(tx, {
          productId: line.productId,
          qtyDelta,
          type: 'OPNAME',
          refType: 'OPNAME',
          refId: sessionId,
          notes,
          createdById: userId,
          costingActive,
        });

        if (applied.stockAfter !== line.countedQty) {
          throw new ConflictException('Stok berubah saat opname diproses. Ulangi opname.');
        }

        adjustedLines += 1;
        if (qtyDelta > 0) totalIn += qtyDelta;
        else totalOut += Math.abs(qtyDelta);

        auditLines.push({
          productId: line.productId,
          countedQty: line.countedQty,
          stockBefore: applied.stockBefore,
          stockAfter: applied.stockAfter,
          qtyDelta,
        });
      }

      await tx.auditLog.create({
        data: {
          userId,
          action: 'STOCK_OPNAME',
          entity: 'STOCK_OPNAME',
          entityId: sessionId,
          newValue: {
            sessionId,
            countedLines: input.lines.length,
            adjustedLines,
            unchangedLines,
            totalIn,
            totalOut,
            notes,
            lines: auditLines,
          },
        },
      });

      const messages =
        adjustedLines > 0
          ? [`${adjustedLines} baris disesuaikan.`]
          : ['Tidak ada selisih stok.'];
      if (unchangedLines > 0) {
        messages.push(`${unchangedLines} baris tidak berubah.`);
      }

      return {
        sessionId,
        countedLines: input.lines.length,
        adjustedLines,
        unchangedLines,
        totalIn,
        totalOut,
        messages,
      };
    });
  }

  async getCutoverPreview(): Promise<InventoryCutoverPreview> {
    const [meta, products] = await Promise.all([
      this.readCutoverMeta(),
      this.prisma.product.findMany({
        orderBy: { name: 'asc' },
        select: {
          id: true,
          sku: true,
          name: true,
          stockQty: true,
          priceBuy: true,
          averageCost: true,
        },
      }),
    ]);

    const mapped: InventoryCutoverProduct[] = products.map((product) => {
      const priceBuySen = decimalToSen(product.priceBuy);
      const averageCostSen =
        product.averageCost === null ? null : decimalToSen(product.averageCost);
      const suggestedUnitCost = averageCostSen ?? priceBuySen;
      return {
        productId: product.id,
        sku: product.sku,
        name: product.name,
        stockQty: product.stockQty,
        priceBuy: priceBuySen,
        averageCost: averageCostSen,
        suggestedUnitCost,
        suggestedTotalValue: suggestedUnitCost * product.stockQty,
      };
    });

    const stocked = mapped.filter((product) => product.stockQty > 0);
    const missingCostCount = stocked.filter(
      (product) => product.suggestedUnitCost === null,
    ).length;
    const totalOpeningValue = stocked.reduce(
      (sum, product) => sum + (product.suggestedTotalValue ?? 0),
      0,
    );

    return {
      active: meta !== null,
      activatedAt: meta?.activatedAt ?? null,
      activatedByName: meta?.activatedByName ?? null,
      productCount: meta?.productCount ?? stocked.length,
      totalOpeningValue: meta?.totalOpeningValue ?? totalOpeningValue,
      missingCostCount: meta === null ? missingCostCount : 0,
      canActivate: meta === null && missingCostCount === 0 && stocked.length > 0,
      products: mapped,
    };
  }

  async getCutoverStatus(): Promise<InventoryCutoverStatus> {
    const { products: _products, ...status } = await this.getCutoverPreview();
    return status;
  }

  async isCostingActive(
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<boolean> {
    return (await this.readCutoverMeta(client)) !== null;
  }

  async activateCutover(
    input: InventoryCutoverActivateInput,
    userId: string,
  ): Promise<InventoryCutoverStatus> {
    const note = this.normalizeNotes(input.note);

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${CUTOVER_APP_STATE_KEY}))`;

      if (await this.readCutoverMeta(tx)) {
        throw new ConflictException('Cutover HPP sudah aktif');
      }

      const ids = input.lines.map((line) => line.productId);
      if (new Set(ids).size !== ids.length) {
        throw new BadRequestException({
          code: 'VALIDATION_FAILED',
          message: 'Produk tidak boleh muncul lebih dari satu kali',
          details: { productIds: ids },
        });
      }

      const products = await tx.product.findMany({
        where: { id: { in: ids } },
        select: { id: true, sku: true, name: true, stockQty: true },
      });
      const byId = new Map(products.map((product) => [product.id, product]));
      const missing = ids.filter((id) => !byId.has(id));
      if (missing.length > 0) {
        throw new BadRequestException({
          code: 'VALIDATION_FAILED',
          message: `Produk tidak ditemukan: ${missing.join(', ')}`,
          details: { productIds: missing },
        });
      }

      const stockedProducts = await tx.product.findMany({
        where: { stockQty: { gt: 0 } },
        select: { id: true, sku: true, name: true },
      });
      const provided = new Set(ids);
      const missingStocked = stockedProducts.filter((product) => !provided.has(product.id));
      if (missingStocked.length > 0) {
        throw new BadRequestException({
          code: 'VALIDATION_FAILED',
          message: 'Semua produk berstok wajib memiliki nilai persediaan awal',
          details: {
            productIds: missingStocked.map((product) => product.id),
            products: missingStocked.map((product) => ({
              id: product.id,
              sku: product.sku,
              name: product.name,
            })),
          },
        });
      }

      const unstockedLines = input.lines.filter((line) => (byId.get(line.productId)?.stockQty ?? 0) <= 0);
      if (unstockedLines.length > 0) {
        throw new BadRequestException({
          code: 'VALIDATION_FAILED',
          message: 'Hanya produk dengan stok positif yang dapat dimasukkan ke cutover',
          details: { productIds: unstockedLines.map((line) => line.productId) },
        });
      }

      const stockMismatches = input.lines.flatMap((line) => {
        const product = byId.get(line.productId);
        return product && product.stockQty !== line.countedQty
          ? [{
              productId: product.id,
              sku: product.sku,
              name: product.name,
              countedQty: line.countedQty,
              systemQty: product.stockQty,
            }]
          : [];
      });
      if (stockMismatches.length > 0) {
        throw new BadRequestException({
          code: 'VALIDATION_FAILED',
          message: 'Stok fisik berbeda dari stok sistem. Selesaikan stock opname sebelum cutover.',
          details: { stockMismatches },
        });
      }

      const unverifiedCosts = input.lines.filter((line) => line.costVerified !== true);
      if (unverifiedCosts.length > 0) {
        throw new BadRequestException({
          code: 'VALIDATION_FAILED',
          message: 'Modal aktual semua produk harus diverifikasi sebelum cutover',
          details: { productIds: unverifiedCosts.map((line) => line.productId) },
        });
      }

      const lines: CutoverLine[] = [];
      let totalOpeningValue = 0n;
      for (const inputLine of input.lines) {
        const product = byId.get(inputLine.productId)!;
        const totalValue = BigInt(inputLine.unitCost) * BigInt(product.stockQty);
        totalOpeningValue += totalValue;
        lines.push({
          productId: product.id,
          sku: product.sku,
          name: product.name,
          stockQty: product.stockQty,
          countedQty: inputLine.countedQty,
          unitCost: inputLine.unitCost,
          totalValue: sen(Number(totalValue)),
          costVerified: inputLine.costVerified,
        });

        const updated = await tx.product.updateMany({
          where: { id: product.id, stockQty: product.stockQty },
          data: {
            averageCost: senToDecimalString(sen(inputLine.unitCost)),
            version: { increment: 1 },
          },
        });
        if (updated.count === 0) {
          throw new ConflictException(
            `Stok ${product.name} berubah saat cutover. Ulangi cutover.`,
          );
        }
      }

      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { fullName: true },
      });
      const meta: CutoverMeta = {
        active: true,
        activatedAt: new Date().toISOString(),
        activatedById: userId,
        activatedByName: user?.fullName ?? null,
        productCount: lines.length,
        totalOpeningValue: sen(Number(totalOpeningValue)),
        note,
        lines,
      };
      const metaJson = meta as unknown as Prisma.InputJsonValue;

      await tx.appState.upsert({
        where: { key: CUTOVER_APP_STATE_KEY },
        create: { key: CUTOVER_APP_STATE_KEY, value: metaJson },
        update: { value: metaJson },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'UPDATE',
          entity: 'INVENTORY_COST_CUTOVER',
          entityId: CUTOVER_APP_STATE_KEY,
          newValue: metaJson,
        },
      });

      return {
        active: true,
        activatedAt: meta.activatedAt,
        activatedByName: meta.activatedByName,
        productCount: meta.productCount,
        totalOpeningValue: meta.totalOpeningValue,
        missingCostCount: 0,
        canActivate: false,
      };
    });
  }

  private async readCutoverMeta(
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<CutoverMeta | null> {
    const appState = client.appState;
    if (!appState) return null;
    const state = await appState.findUnique({
      where: { key: CUTOVER_APP_STATE_KEY },
      select: { value: true },
    });
    if (!state) return null;
    const meta = state.value as unknown as CutoverMeta | null;
    return meta?.active === true ? meta : null;
  }

  private calculateWeightedAverage(
    stockBefore: number,
    currentAverageSen: number | null,
    qtyIn: number,
    inboundCostSen: number,
  ): number {
    const totalQty = BigInt(stockBefore) + BigInt(qtyIn);
    const totalValue =
      BigInt(currentAverageSen ?? 0) * BigInt(stockBefore) +
      BigInt(inboundCostSen) * BigInt(qtyIn);
    const average = (totalValue * 2n + totalQty) / (totalQty * 2n);
    return sen(Number(average));
  }

  private normalizeUnitCost(input: number | string | undefined): number | null {
    if (input === undefined) return null;
    if (typeof input === 'number') {
      if (!Number.isSafeInteger(input) || input < 0) {
        throw new BadRequestException('unitCost angka harus integer sen non-negatif');
      }
      return sen(input);
    }

    const trimmed = input.trim();
    if (trimmed === '') return null;
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
      throw new BadRequestException('unitCost rupiah tidak valid');
    }
    const [whole = '0', fraction = ''] = trimmed.split('.');
    const value = BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new BadRequestException('unitCost melebihi batas aman');
    }
    return sen(Number(value));
  }

  async findMovements(query: StockMovementQuery) {
    const where: Prisma.StockMovementWhereInput = {};
    if (query.productId) where.productId = query.productId;
    if (query.type) where.type = query.type;
    if (query.from || query.to) {
      const createdAt: Prisma.DateTimeFilter = {};
      if (query.from) createdAt.gte = query.from;
      if (query.to) createdAt.lte = query.to;
      where.createdAt = createdAt;
    }

    const [total, movements] = await this.prisma.$transaction([
      this.prisma.stockMovement.count({ where }),
      this.prisma.stockMovement.findMany({
        where,
        include: STOCK_MOVEMENT_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);

    return {
      success: true as const,
      data: movements.map(toStockMovementDto),
      meta: buildPaginationMeta(total, query.page, query.pageSize),
    };
  }

  private normalizeNotes(notes: string | null | undefined): string | null {
    if (!notes) return null;
    if (notes.length > 500) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Catatan stok maksimal 500 karakter',
        details: { notes: ['Maksimal 500 karakter'] },
      });
    }
    return notes;
  }
}
