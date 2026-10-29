import { z } from 'zod';

import { senSchema } from './common.js';

export const incomeStatementQuerySchema = z.object({
  from: z.coerce.date(),
  to: z.coerce.date(),
});
export type IncomeStatementQuery = z.infer<typeof incomeStatementQuerySchema>;

export const incomeStatementReportSchema = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
  costingActive: z.boolean(),
  summary: z.object({
    /** Pendapatan penjualan neto pajak dari seluruh item. */
    revenue: senSchema,
    /** Pendapatan dari item yang memiliki HPP tersimpan. */
    costedRevenue: senSchema,
    hppTotal: senSchema,
    /** costedRevenue - hppTotal. Bukan laba bersih. */
    grossProfit: senSchema,
    /** Pendapatan dari item tanpa HPP dan tidak dihitung laba kotornya. */
    uncostedRevenue: senSchema,
    itemQty: z.number().int(),
    uncostedItemQty: z.number().int(),
    transactionCount: z.number().int(),
  }),
});
export type IncomeStatementReportDto = z.infer<typeof incomeStatementReportSchema>;

export const balanceSheetReportSchema = z.object({
  asOf: z.string().datetime(),
  assets: z.object({
    inventory: z.object({
      /** Nilai persediaan yang dapat dihitung saat ini. */
      totalValue: senSchema,
      /** Bagian yang memakai average cost tersimpan. */
      costedValue: senSchema,
      /** Bagian yang memakai harga beli sebagai estimasi biaya. */
      estimatedValue: senSchema,
      productCount: z.number().int(),
      estimatedProductCount: z.number().int(),
    }),
    receivables: z.object({
      totalValue: senSchema,
      invoiceCount: z.number().int(),
      customerCount: z.number().int(),
    }),
    /** Hanya jumlah aset yang datanya tersedia, bukan total aset. */
    measuredTotal: senSchema,
  }),
  notes: z.array(z.string()),
});
export type BalanceSheetReportDto = z.infer<typeof balanceSheetReportSchema>;

export const cashFlowQuerySchema = z.object({
  from: z.coerce.date(),
  to: z.coerce.date(),
});
export type CashFlowQuery = z.infer<typeof cashFlowQuerySchema>;

export const cashFlowMethodSchema = z.enum(['CASH', 'TRANSFER', 'QRIS']);
export type CashFlowMethod = z.infer<typeof cashFlowMethodSchema>;

export const cashFlowReportSchema = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
  summary: z.object({
    /** Penerimaan bruto sebelum kembalian tunai. */
    grossReceipts: senSchema,
    /** Kembalian tunai dari transaksi pada periode. */
    changeTotal: senSchema,
    /** Penerimaan bersih dari pelanggan, bukan arus kas bersih. */
    netReceipts: senSchema,
    paymentCount: z.number().int(),
  }),
  byMethod: z.array(
    z.object({
      method: cashFlowMethodSchema,
      /** Untuk CASH sudah dikurangi kembalian tunai. */
      amount: senSchema,
      count: z.number().int(),
    }),
  ),
  notes: z.array(z.string()),
});
export type CashFlowReportDto = z.infer<typeof cashFlowReportSchema>;
