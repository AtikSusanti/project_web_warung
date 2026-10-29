import type {
  BalanceSheetReportDto,
  CashFlowReportDto,
  HppReportDto,
  IncomeStatementReportDto,
  SalesReportDto,
} from '@warung/shared';

export const SALES_GROUP_OPTIONS = [
  { value: 'day', label: 'Harian' },
  { value: 'week', label: 'Mingguan' },
  { value: 'month', label: 'Bulanan' },
  { value: 'category', label: 'Kategori' },
  { value: 'product', label: 'Produk' },
  { value: 'paymentMethod', label: 'Metode Pembayaran' },
] as const;

export type SalesGroupBy = (typeof SALES_GROUP_OPTIONS)[number]['value'];

export function toDateInputValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function defaultSalesRange(now: Date = new Date()): { from: string; to: string } {
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
  return {
    from: toDateInputValue(firstDay),
    to: toDateInputValue(now),
  };
}

export function salesGroupLabel(groupBy: string): string {
  return SALES_GROUP_OPTIONS.find((option) => option.value === groupBy)?.label ?? groupBy;
}

export function formatReportMoney(valueSen: number): string {
  return (valueSen / 100).toFixed(2);
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function buildSalesReportCsv(report: SalesReportDto): string {
  const lines: Array<Array<string | number>> = [
    ['Laporan Penjualan'],
    ['Dari', report.from],
    ['Sampai', report.to],
    ['Kelompok', salesGroupLabel(report.groupBy)],
    [],
    ['Ringkasan'],
    ['Total bruto (Rp)', formatReportMoney(report.summary.grossTotal)],
    ['Diskon (Rp)', formatReportMoney(report.summary.discountTotal)],
    ['Total neto (Rp)', formatReportMoney(report.summary.netTotal)],
    ['Pajak (Rp)', formatReportMoney(report.summary.taxTotal)],
    ['Jumlah transaksi', report.summary.transactionCount],
    ['Jumlah item', report.summary.itemCount],
    ['Rata-rata transaksi (Rp)', formatReportMoney(report.summary.averageBasket)],
    [],
    ['Rincian'],
    ['Kunci', 'Label', 'Total (Rp)', 'Transaksi', 'Item'],
    ...report.rows.map((row) => [
      row.key,
      row.label,
      formatReportMoney(row.total),
      row.transactionCount,
      row.itemCount,
    ]),
  ];

  return `\uFEFF${lines.map((line) => line.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export function salesReportFilename(report: SalesReportDto): string {
  const from = report.from.slice(0, 10);
  const to = report.to.slice(0, 10);
  return `laporan-penjualan-${from}-${to}-${report.groupBy}.csv`;
}

export const HPP_GROUP_OPTIONS = [
  { value: 'day', label: 'Harian' },
  { value: 'product', label: 'Produk' },
  { value: 'category', label: 'Kategori' },
] as const;

export type HppGroupBy = (typeof HPP_GROUP_OPTIONS)[number]['value'];

export function hppGroupLabel(groupBy: string): string {
  return HPP_GROUP_OPTIONS.find((option) => option.value === groupBy)?.label ?? groupBy;
}

export function formatMarginBps(marginBps: number | null): string {
  if (marginBps === null) return '-';
  return `${(marginBps / 100).toFixed(2)}%`;
}

export function buildHppReportCsv(report: HppReportDto): string {
  const lines: Array<Array<string | number>> = [
    ['Laporan HPP'],
    ['Dari', report.from],
    ['Sampai', report.to],
    ['Kelompok', hppGroupLabel(report.groupBy)],
    ['Cutover aktif', report.costingActive ? 'Ya' : 'Tidak'],
    [],
    ['Ringkasan'],
    ['Omzet (Rp)', formatReportMoney(report.summary.revenue)],
    ['HPP (Rp)', formatReportMoney(report.summary.hppTotal)],
    ['Laba kotor (Rp)', formatReportMoney(report.summary.grossProfit)],
    ['Margin', formatMarginBps(report.summary.marginBps)],
    ['Jumlah transaksi', report.summary.transactionCount],
    ['Jumlah item', report.summary.itemQty],
    ['Omzet tanpa HPP (Rp)', formatReportMoney(report.summary.missingCostRevenue)],
    ['Item tanpa HPP', report.summary.missingCostItemQty],
    [],
    ['Rincian'],
    [
      'Kunci',
      'Label',
      'Omzet (Rp)',
      'HPP (Rp)',
      'Laba kotor (Rp)',
      'Item',
      'Transaksi',
      'Omzet tanpa HPP (Rp)',
      'Item tanpa HPP',
    ],
    ...report.rows.map((row) => [
      row.key,
      row.label,
      formatReportMoney(row.revenue),
      formatReportMoney(row.hppTotal),
      formatReportMoney(row.grossProfit),
      row.itemQty,
      row.transactionCount,
      formatReportMoney(row.missingCostRevenue),
      row.missingCostItemQty,
    ]),
  ];

  return `\uFEFF${lines.map((line) => line.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export function hppReportFilename(report: HppReportDto): string {
  const from = report.from.slice(0, 10);
  const to = report.to.slice(0, 10);
  return `laporan-hpp-${from}-${to}-${report.groupBy}.csv`;
}

export function buildIncomeStatementCsv(report: IncomeStatementReportDto): string {
  const lines: Array<Array<string | number>> = [
    ['Laporan Laba Rugi (Tahap 1)'],
    ['Dari', report.from],
    ['Sampai', report.to],
    ['Cutover HPP aktif', report.costingActive ? 'Ya' : 'Tidak'],
    [],
    ['Ringkasan'],
    ['Pendapatan penjualan neto pajak (Rp)', formatReportMoney(report.summary.revenue)],
    ['Pendapatan ber-HPP (Rp)', formatReportMoney(report.summary.costedRevenue)],
    ['HPP (Rp)', formatReportMoney(report.summary.hppTotal)],
    ['Laba kotor (Rp)', formatReportMoney(report.summary.grossProfit)],
    ['Pendapatan tanpa HPP (Rp)', formatReportMoney(report.summary.uncostedRevenue)],
    ['Jumlah transaksi', report.summary.transactionCount],
    ['Jumlah item', report.summary.itemQty],
    ['Item tanpa HPP', report.summary.uncostedItemQty],
    [],
    [
      'Catatan',
      'Laba kotor hanya dari pendapatan ber-HPP dan belum memperhitungkan beban operasional.',
    ],
  ];

  return `\uFEFF${lines.map((line) => line.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export function incomeStatementFilename(report: IncomeStatementReportDto): string {
  const from = report.from.slice(0, 10);
  const to = report.to.slice(0, 10);
  return `laporan-laba-rugi-${from}-${to}.csv`;
}

export function cashFlowMethodLabel(method: string): string {
  if (method === 'CASH') return 'Tunai';
  if (method === 'TRANSFER') return 'Transfer';
  if (method === 'QRIS') return 'QRIS';
  return method;
}

export function buildCashFlowCsv(report: CashFlowReportDto): string {
  const lines: Array<Array<string | number>> = [
    ['Laporan Arus Kas (Parsial)'],
    ['Dari', report.from],
    ['Sampai', report.to],
    [],
    ['Ringkasan'],
    ['Penerimaan bruto pelanggan (Rp)', formatReportMoney(report.summary.grossReceipts)],
    ['Kembalian tunai (Rp)', formatReportMoney(report.summary.changeTotal)],
    ['Penerimaan kas bersih (Rp)', formatReportMoney(report.summary.netReceipts)],
    ['Jumlah pembayaran', report.summary.paymentCount],
    [],
    ['Rincian per metode'],
    ['Metode', 'Jumlah (Rp)', 'Pembayaran'],
    ...report.byMethod.map((row) => [
      cashFlowMethodLabel(row.method),
      formatReportMoney(row.amount),
      row.count,
    ]),
    [],
    ['Arus kas keluar', 'Belum tersedia'],
    ['Arus kas bersih', 'Belum dapat dihitung'],
    ['Saldo kas akhir', 'Belum dapat dihitung'],
    [],
    ['Catatan'],
    ...report.notes.map((note) => [note]),
  ];

  return `\uFEFF${lines.map((line) => line.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export function cashFlowFilename(report: CashFlowReportDto): string {
  const from = report.from.slice(0, 10);
  const to = report.to.slice(0, 10);
  return `laporan-arus-kas-${from}-${to}.csv`;
}

export function buildBalanceSheetCsv(report: BalanceSheetReportDto): string {
  const lines: Array<Array<string | number>> = [
    ['Neraca (Parsial)'],
    ['Posisi per', report.asOf],
    [],
    ['ASET'],
    ['Kas dan setara kas', 'Belum tersedia'],
    ['Piutang usaha (Rp)', formatReportMoney(report.assets.receivables.totalValue)],
    ['Persediaan (Rp)', formatReportMoney(report.assets.inventory.totalValue)],
    [
      'Persediaan berbasis average cost (Rp)',
      formatReportMoney(report.assets.inventory.costedValue),
    ],
    [
      'Persediaan estimasi harga beli (Rp)',
      formatReportMoney(report.assets.inventory.estimatedValue),
    ],
    ['Aset tetap', 'Belum tersedia'],
    ['Total aset terukur (Rp)', formatReportMoney(report.assets.measuredTotal)],
    [],
    ['LIABILITAS'],
    ['Utang usaha', 'Belum tersedia'],
    ['Utang bank', 'Belum tersedia'],
    [],
    ['EKUITAS'],
    ['Modal awal', 'Belum tersedia'],
    ['Laba ditahan', 'Belum tersedia'],
    [],
    ['CATATAN'],
    ...report.notes.map((note) => [note]),
  ];

  return `\uFEFF${lines.map((line) => line.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export function balanceSheetFilename(report: BalanceSheetReportDto): string {
  return `neraca-${report.asOf.slice(0, 10)}.csv`;
}
