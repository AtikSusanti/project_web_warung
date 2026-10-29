'use client';

import type { SalesReportDto } from '@warung/shared';
import { type FormEvent, useCallback, useEffect, useState } from 'react';

import AdminGate from '@/components/admin/AdminGate';
import { adminRequest, type AdminSession, isAdminAuthError } from '@/lib/admin';
import { formatRupiah } from '@/lib/pos';
import {
  buildSalesReportCsv,
  defaultSalesRange,
  SALES_GROUP_OPTIONS,
  type SalesGroupBy,
  salesReportFilename,
} from '@/lib/reports';

type ReportsContentProps = {
  session: AdminSession;
  expireSession: (message?: string) => void;
};

type ReportQuery = {
  from: string;
  to: string;
  groupBy: SalesGroupBy;
};

const initialRange = defaultSalesRange();

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-[#e6ddc8] bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-[#8a8f7d]">{label}</p>
      <p className="mt-2 text-2xl font-bold tracking-tight text-[#26332a]">{value}</p>
      {hint && <p className="mt-1 text-xs text-[#8a8f7d]">{hint}</p>}
    </div>
  );
}

function downloadCsv(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function ReportsContent({ session, expireSession }: ReportsContentProps) {
  const [fromInput, setFromInput] = useState(initialRange.from);
  const [toInput, setToInput] = useState(initialRange.to);
  const [groupBy, setGroupBy] = useState<SalesGroupBy>('day');
  const [query, setQuery] = useState<ReportQuery>({
    from: initialRange.from,
    to: initialRange.to,
    groupBy: 'day',
  });
  const [report, setReport] = useState<SalesReportDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleError = useCallback(
    (err: unknown) => {
      if (isAdminAuthError(err)) {
        expireSession();
        return;
      }
      setError(err instanceof Error ? err.message : 'Gagal memuat laporan penjualan');
    },
    [expireSession],
  );

  const load = useCallback(
    async (nextQuery: ReportQuery) => {
      const fromDate = new Date(`${nextQuery.from}T00:00:00`);
      const toDate = new Date(`${nextQuery.to}T23:59:59.999`);
      if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
        setError('Tanggal laporan tidak valid.');
        return;
      }
      if (fromDate.getTime() > toDate.getTime()) {
        setError('Tanggal awal tidak boleh setelah tanggal akhir.');
        return;
      }

      setLoading(true);
      setError(null);
      setNotice(null);
      try {
        const params = new URLSearchParams({
          from: fromDate.toISOString(),
          to: toDate.toISOString(),
          groupBy: nextQuery.groupBy,
        });
        const nextReport = await adminRequest<SalesReportDto>(
          session,
          `/reports/sales?${params.toString()}`,
        );
        setReport(nextReport);
      } catch (err) {
        handleError(err);
      } finally {
        setLoading(false);
      }
    },
    [handleError, session],
  );

  useEffect(() => {
    void load(query);
  }, [load, query]);

  const handleFilter = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setQuery({ from: fromInput, to: toInput, groupBy });
  };

  const handleExport = () => {
    if (!report) return;
    downloadCsv(salesReportFilename(report), buildSalesReportCsv(report));
    setNotice('Laporan berhasil diunduh sebagai CSV.');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm text-[#8a8f7d]">
            Rekap penjualan dari transaksi selesai. Bukan laporan keuangan resmi.
          </p>
        </div>
        <form onSubmit={handleFilter} className="flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="report-from" className="mb-1 block text-xs font-medium text-[#5c6b58]">
              Dari tanggal
            </label>
            <input
              id="report-from"
              type="date"
              value={fromInput}
              onChange={(event) => setFromInput(event.target.value)}
              className="rounded-xl border border-[#e6ddc8] bg-white px-3 py-2 text-sm text-[#26332a] focus:border-[#5c7a5f] focus:outline-none focus:ring-2 focus:ring-[#7fa083]/30"
              required
            />
          </div>
          <div>
            <label htmlFor="report-to" className="mb-1 block text-xs font-medium text-[#5c6b58]">
              Sampai tanggal
            </label>
            <input
              id="report-to"
              type="date"
              value={toInput}
              onChange={(event) => setToInput(event.target.value)}
              className="rounded-xl border border-[#e6ddc8] bg-white px-3 py-2 text-sm text-[#26332a] focus:border-[#5c7a5f] focus:outline-none focus:ring-2 focus:ring-[#7fa083]/30"
              required
            />
          </div>
          <div>
            <label htmlFor="report-group" className="mb-1 block text-xs font-medium text-[#5c6b58]">
              Kelompokkan
            </label>
            <select
              id="report-group"
              value={groupBy}
              onChange={(event) => setGroupBy(event.target.value as SalesGroupBy)}
              className="rounded-xl border border-[#e6ddc8] bg-white px-3 py-2 text-sm text-[#26332a] focus:border-[#5c7a5f] focus:outline-none focus:ring-2 focus:ring-[#7fa083]/30"
            >
              {SALES_GROUP_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="rounded-xl bg-[#5c7a5f] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#4c6b4f]"
          >
            Tampilkan
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={!report || loading}
            className="rounded-xl border border-[#5c7a5f] px-5 py-2 text-sm font-semibold text-[#3f5d43] transition hover:bg-[#eef4ea] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Unduh CSV
          </button>
        </form>
      </div>

      {notice && (
        <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[#e6ddc8] bg-white p-8 text-center text-sm text-[#8a8f7d]">
          Memuat laporan penjualan...
        </div>
      ) : report ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total Neto"
              value={formatRupiah(report.summary.netTotal)}
              hint={`${report.summary.transactionCount} transaksi`}
            />
            <StatCard
              label="Total Bruto"
              value={formatRupiah(report.summary.grossTotal)}
              hint={`Diskon ${formatRupiah(report.summary.discountTotal)}`}
            />
            <StatCard label="Pajak" value={formatRupiah(report.summary.taxTotal)} hint="sesuai transaksi" />
            <StatCard
              label="Rata-rata Transaksi"
              value={formatRupiah(report.summary.averageBasket)}
              hint={`${report.summary.itemCount} item`}
            />
          </div>

          <section className="rounded-2xl border border-[#e6ddc8] bg-white shadow-sm">
            <div className="border-b border-[#e6ddc8] px-4 py-3">
              <h2 className="text-lg font-bold text-[#26332a]">Rincian Penjualan</h2>
              <p className="text-sm text-[#8a8f7d]">
                {report.rows.length} baris laporan untuk periode terpilih.
              </p>
            </div>

            {report.rows.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#8a8f7d]">
                Tidak ada transaksi selesai pada periode ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#e6ddc8] text-xs uppercase tracking-wide text-[#8a8f7d]">
                      <th className="px-4 py-3 font-medium">Label</th>
                      <th className="px-4 py-3 text-right font-medium">Total</th>
                      <th className="px-4 py-3 text-right font-medium">Transaksi</th>
                      <th className="px-4 py-3 text-right font-medium">Item</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eee6d5]">
                    {report.rows.map((row) => (
                      <tr key={row.key}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#26332a]">{row.label}</p>
                          {row.key !== row.label && (
                            <p className="mt-0.5 text-xs text-[#8a8f7d]">{row.key}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-[#26332a]">
                          {formatRupiah(row.total)}
                        </td>
                        <td className="px-4 py-3 text-right text-[#26332a]">
                          {row.transactionCount.toLocaleString('id-ID')}
                        </td>
                        <td className="px-4 py-3 text-right text-[#26332a]">
                          {row.itemCount.toLocaleString('id-ID')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="rounded-xl border border-[#d8e3d2] bg-[#eef4ea] px-4 py-3 text-sm text-[#3f5d43]">
            Laporan ini adalah rekap penjualan, bukan neraca, laba rugi, atau laporan keuangan
            resmi. HPP dan pembukuan lengkap masuk Phase 3.
          </div>
        </>
      ) : null}
    </div>
  );
}

export default function AdminReportsPage() {
  return (
    <AdminGate title="Laporan Penjualan" description="Lihat dan ekspor rekap penjualan per periode.">
      {({ session, expireSession }) => (
        <ReportsContent session={session} expireSession={expireSession} />
      )}
    </AdminGate>
  );
}
