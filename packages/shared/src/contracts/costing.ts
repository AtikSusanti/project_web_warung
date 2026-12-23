import { z } from 'zod';
import { optionalTextSchema, senSchema, uuidSchema } from './common.js';

/**
 * Kontrak cutover HPP.
 *
 * Semua nilai uang di kontrak ini dalam SEN. Konversi ke rupiah dilakukan di
 * service layer saat menulis kolom Decimal(14,2).
 */

export const inventoryCutoverLineInputSchema = z.object({
  productId: uuidSchema,
  /** Jumlah yang sudah dihitung fisik; harus sama dengan stok sistem saat cutover. */
  countedQty: z
    .number()
    .int()
    .safe('Stok fisik melebihi batas presisi aman')
    .nonnegative('Stok fisik tidak boleh negatif'),
  /** Nilai persediaan per unit dalam sen, hasil hitung/approval pemilik. */
  unitCost: senSchema.nonnegative('Nilai persediaan tidak boleh negatif'),
  /** Pernyataan admin bahwa stok fisik dan modal aktual sudah diverifikasi. */
  costVerified: z.literal(true),
});
export type InventoryCutoverLineInput = z.infer<typeof inventoryCutoverLineInputSchema>;

export const inventoryCutoverActivateInputSchema = z.object({
  lines: z
    .array(inventoryCutoverLineInputSchema)
    .min(1, 'Minimal satu baris persediaan')
    .max(2000, 'Maksimal 2000 baris per cutover'),
  note: optionalTextSchema,
});
export type InventoryCutoverActivateInput = z.infer<
  typeof inventoryCutoverActivateInputSchema
>;

export const inventoryCutoverProductSchema = z.object({
  productId: uuidSchema,
  sku: z.string(),
  name: z.string(),
  stockQty: z.number().int(),
  priceBuy: senSchema,
  averageCost: senSchema.nullable(),
  /** Usulan awal: averageCost bila ada, selain itu priceBuy. Wajib disetujui manual. */
  suggestedUnitCost: senSchema.nullable(),
  /** totalValue = stockQty x suggestedUnitCost. */
  suggestedTotalValue: senSchema.nullable(),
});
export type InventoryCutoverProduct = z.infer<typeof inventoryCutoverProductSchema>;

export const inventoryCutoverStatusSchema = z.object({
  active: z.boolean(),
  activatedAt: z.string().datetime().nullable(),
  activatedByName: z.string().nullable(),
  productCount: z.number().int(),
  totalOpeningValue: senSchema,
  /** Produk berstok yang belum punya dasar biaya. */
  missingCostCount: z.number().int(),
  canActivate: z.boolean(),
});
export type InventoryCutoverStatus = z.infer<typeof inventoryCutoverStatusSchema>;

export const inventoryCutoverPreviewSchema = inventoryCutoverStatusSchema.extend({
  products: z.array(inventoryCutoverProductSchema),
});
export type InventoryCutoverPreview = z.infer<typeof inventoryCutoverPreviewSchema>;
