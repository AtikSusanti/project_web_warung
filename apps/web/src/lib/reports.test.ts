import type {
  BalanceSheetReportDto,
  CashFlowReportDto,
  IncomeStatementReportDto,
  SalesReportDto,
} from '@warung/shared';
import { describe, expect, it } from 'vitest';

import {
  balanceSheetFilename,
  buildBalanceSheetCsv,
  buildCashFlowCsv,
  buildIncomeStatementCsv,
  buildSalesReportCsv,
  cashFlowFilename,
  cashFlowMethodLabel,
  defaultSalesRange,
  formatReportMoney,
  incomeStatementFilename,
  salesGroupLabel,
  salesReportFilename,
} from './reports';

const report: SalesReportDto = {
  from: '2026-10-01T00:00:00.000Z',
  to: '2026-10-31T23:59:59.999Z',
  groupBy: 'product',
  summary: {
    grossTotal: 100_000,
    discountTotal: 5_000,
    netTotal: 95_000,
    taxTotal: 0,
    transactionCount: 2,
    itemCount: 3,
    averageBasket: 47_500,
  },
  rows: [
    {
      key: 'p1',
      label: 'Kopi, "Arabika"',
      total: 95_000,
      transactionCount: 2,
      itemCount: 3,
    },
  ],
};

const incomeStatement: IncomeStatementReportDto = {
  from: '2026-10-01T00:00:00.000Z',
  to: '2026-10-31T23:59:59.999Z',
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
};

const balanceSheet: BalanceSheetReportDto = {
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
  notes: ['Neraca ini parsial.', 'Kas belum tersedia.'],
};

const cashFlow: CashFlowReportDto = {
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
  notes: ['Laporan arus kas ini parsial.', 'Saldo kas awal belum tersedia.'],
};

describe('defaultSalesRange', () => {
  it('uses the first day of the current month through today', () => {
    expect(defaultSalesRange(new Date(2026, 9, 27, 12))).toEqual({
      from: '2026-10-01',
      to: '2026-10-27',
    });
  });
});

describe('sales report helpers', () => {
  it('maps group keys to Indonesian labels', () => {
    expect(salesGroupLabel('day')).toBe('Harian');
    expect(salesGroupLabel('paymentMethod')).toBe('Metode Pembayaran');
    expect(salesGroupLabel('unknown')).toBe('unknown');
  });

  it('formats sen as a decimal rupiah value', () => {
    expect(formatReportMoney(95_000)).toBe('950.00');
  });

  it('builds a CSV with summary, rows, and escaped labels', () => {
    const csv = buildSalesReportCsv(report);

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Laporan Penjualan');
    expect(csv).toContain('Total neto (Rp),950.00');
    expect(csv).toContain('Kunci,Label,Total (Rp),Transaksi,Item');
    expect(csv).toContain('p1,"Kopi, ""Arabika""",950.00,2,3');
  });

  it('builds a filename from the report period and grouping', () => {
    expect(salesReportFilename(report)).toBe('laporan-penjualan-2026-10-01-2026-10-31-product.csv');
  });
});

describe('income statement helpers', () => {
  it('builds a CSV with gross profit and uncosted revenue', () => {
    const csv = buildIncomeStatementCsv(incomeStatement);

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Laporan Laba Rugi (Tahap 1)');
    expect(csv).toContain('Pendapatan penjualan neto pajak (Rp),135.00');
    expect(csv).toContain('Laba kotor (Rp),30.00');
    expect(csv).toContain('Pendapatan tanpa HPP (Rp),45.00');
  });

  it('builds a filename from the report period', () => {
    expect(incomeStatementFilename(incomeStatement)).toBe(
      'laporan-laba-rugi-2026-10-01-2026-10-31.csv',
    );
  });
});

describe('balance sheet helpers', () => {
  it('builds a CSV with measured assets and unavailable sections', () => {
    const csv = buildBalanceSheetCsv(balanceSheet);

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Neraca (Parsial)');
    expect(csv).toContain('Piutang usaha (Rp),900.00');
    expect(csv).toContain('Persediaan (Rp),26000.00');
    expect(csv).toContain('Total aset terukur (Rp),26900.00');
    expect(csv).toContain('Kas dan setara kas,Belum tersedia');
    expect(csv).toContain('Utang usaha,Belum tersedia');
    expect(csv).toContain('Neraca ini parsial.');
  });

  it('builds a filename from the snapshot date', () => {
    expect(balanceSheetFilename(balanceSheet)).toBe('neraca-2026-10-27.csv');
  });
});

describe('cash flow helpers', () => {
  it('builds a CSV with customer receipts and unavailable components', () => {
    const csv = buildCashFlowCsv(cashFlow);

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Laporan Arus Kas (Parsial)');
    expect(csv).toContain('Penerimaan bruto pelanggan (Rp),1100.00');
    expect(csv).toContain('Kembalian tunai (Rp),50.00');
    expect(csv).toContain('Penerimaan kas bersih (Rp),1050.00');
    expect(csv).toContain('Tunai,650.00,2');
    expect(csv).toContain('Transfer,300.00,1');
    expect(csv).toContain('Arus kas bersih,Belum dapat dihitung');
    expect(csv).toContain('Laporan arus kas ini parsial.');
  });

  it('builds a filename from the report period and maps method labels', () => {
    expect(cashFlowFilename(cashFlow)).toBe('laporan-arus-kas-2026-10-01-2026-10-31.csv');
    expect(cashFlowMethodLabel('CASH')).toBe('Tunai');
    expect(cashFlowMethodLabel('TRANSFER')).toBe('Transfer');
    expect(cashFlowMethodLabel('QRIS')).toBe('QRIS');
  });
});
