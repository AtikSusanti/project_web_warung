'use client';

import type { IncomeStatementReportDto } from '@warung/shared';
import { type FormEvent, useCallback, useEffect, useState } from 'react';

import AdminGate from '@/components/admin/AdminGate';
import { adminRequest, type AdminSession, isAdminAuthError } from '@/lib/admin';
import { formatRupiah } from '@/lib/pos';
import { buildIncomeStatementCsv, defaultSalesRange, incomeStatementFilename } from '@/lib/reports';

type IncomeStatementContentProps = {
  session: AdminSession;
  expireSession: (message?: string) => void;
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

function IncomeStatementContent({ session, expireSession }: IncomeStatementContentProps) {
  const [fromInput, setFromInput] = useState(initialRange.from);
  const [toInput, setToInput] = useState(initialRange.to);
  const [query, setQuery] = useState(initialRange);
  const [report, setReport] = useState<IncomeStatementReportDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const handleError = useCallback(
    (err: unknown, fallback: string) => {
      if (isAdminAuthError(err)) {
        expireSession();
        return;
      }
      setError(err instanceof Error ? err.message : fallback);
    },
    [expireSession],
  );

  const loadReport = useCallback(
    async (next: { from: string; to: string }) => {
      const fromDate = new Date(`${next.from}T00:00:00`);
      const toDate = new Date(`${next.to}T23:59:59.999`);
      if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
        setError('Tanggal laporan tidak valid.');
        setLoading(false);
        return;
      }
      if (fromDate.getTime() > toDate.getTime()) {
        setError('Tanggal awal tidak boleh setelah tanggal akhir.');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          from: fromDate.toISOString(),
          to: toDate.toISOString(),
        });
        const nextReport = await adminRequest<IncomeStatementReportDto>(
          session,
          `/reports/income-statement?${params.toString()}`,
        );
        setReport(nextReport);
      } catch (err) {
        handleError(err, 'Gagal memuat laporan laba rugi');
      } finally {
        setLoading(false);
      }
    },
    [handleError, session],
  );

  useEffect(() => {
    void loadReport(query);
  }, [loadReport, query]);

  const handleFilter = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setQuery({ from: fromInput, to: toInput });
  };

  const handleExport = () => {
    if (!report) return;
    downloadCsv(incomeStatementFilename(report), buildIncomeStatementCsv(report));
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[#e6ddc8] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#26332a]">Ringkasan Laba Rugi</h2>
            <p className="mt-1 text-sm text-[#8a8f7d]">
              Pendapatan neto pajak, HPP tersimpan, dan laba kotor penjualan pada periode terpilih.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExport}
            disabled={!report}
            className="rounded-xl border border-[#d8cfba] px-4 py-2 text-sm font-semibold text-[#3f5d43] hover:bg-[#faf6ee] disabled:opacity-50"
          >
            Unduh CSV
          </button>
        </div>

        <p className="mt-3 rounded-xl bg-[#faf6ee] px-3 py-2 text-sm text-[#5c6b58]">
          Tahap 1 hanya menghitung laba kotor. Beban operasional belum tersedia, sehingga angka ini
          bukan laba bersih.
        </p>

        <form onSubmit={handleFilter} className="mt-4 grid gap-3 sm:grid-cols-3">
          <input
            type="date"
            value={fromInput}
            onChange={(event) => setFromInput(event.target.value)}
            className="rounded-xl border border-[#e6ddc8] bg-[#faf6ee] px-3 py-2 text-sm"
          />
          <input
            type="date"
            value={toInput}
            onChange={(event) => setToInput(event.target.value)}
            className="rounded-xl border border-[#e6ddc8] bg-[#faf6ee] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#3f5d43] px-4 py-2 text-sm font-semibold text-white hover:bg-[#355039]"
          >
            Terapkan
          </button>
        </form>

        {error && <p className="mt-4 text-sm text-red-600">{error}</p>}

        {loading ? (
          <p className="mt-4 text-sm text-[#8a8f7d]">Memuat laporan laba rugi...</p>
        ) : report ? (
          <>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Pendapatan penjualan"
                value={formatRupiah(report.summary.revenue)}
                hint={`${report.summary.transactionCount} transaksi, neto pajak`}
              />
              <StatCard
                label="HPP"
                value={formatRupiah(report.summary.hppTotal)}
                hint="Dari item yang memiliki HPP"
              />
              <StatCard
                label="Laba kotor"
                value={formatRupiah(report.summary.grossProfit)}
                hint={`Pendapatan ber-HPP ${formatRupiah(report.summary.costedRevenue)}`}
              />
              <StatCard
                label="Pendapatan tanpa HPP"
                value={formatRupiah(report.summary.uncostedRevenue)}
                hint={`${report.summary.uncostedItemQty} item belum punya HPP`}
              />
            </div>

            {!report.costingActive && (
              <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Cutover HPP belum aktif. Transaksi lama belum memiliki HPP; aktifkan cutover untuk
                mulai mencatat biaya penjualan.
              </p>
            )}
            {report.summary.uncostedItemQty > 0 && (
              <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Laba kotor hanya mencakup item yang memiliki HPP. Pendapatan tanpa HPP ditampilkan
                terpisah agar laba kotor tidak terlalu tinggi.
              </p>
            )}

            <div className="mt-5 overflow-x-auto rounded-xl border border-[#eee6d5]">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-[#faf6ee] text-xs uppercase tracking-wide text-[#8a8f7d]">
                  <tr>
                    <th className="px-3 py-2 font-medium">Komponen</th>
                    <th className="px-3 py-2 text-right font-medium">Jumlah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee6d5]">
                  <tr>
                    <td className="px-3 py-2 text-[#26332a]">Pendapatan penjualan (neto pajak)</td>
                    <td className="px-3 py-2 text-right text-[#26332a]">
                      {formatRupiah(report.summary.revenue)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-[#8a8f7d]">
                      Pendapatan tanpa HPP (tidak dihitung laba kotor)
                    </td>
                    <td className="px-3 py-2 text-right text-[#8a8f7d]">
                      {formatRupiah(report.summary.uncostedRevenue)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-[#26332a]">Pendapatan ber-HPP</td>
                    <td className="px-3 py-2 text-right text-[#26332a]">
                      {formatRupiah(report.summary.costedRevenue)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-[#26332a]">HPP</td>
                    <td className="px-3 py-2 text-right text-[#26332a]">
                      {formatRupiah(report.summary.hppTotal)}
                    </td>
                  </tr>
                  <tr className="bg-[#faf6ee] font-semibold">
                    <td className="px-3 py-2 text-[#26332a]">Laba kotor</td>
                    <td className="px-3 py-2 text-right text-[#26332a]">
                      {formatRupiah(report.summary.grossProfit)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <p className="mt-3 text-xs text-[#8a8f7d]">
              Laba kotor = pendapatan ber-HPP - HPP. Beban operasional dan pajak penghasilan belum
              diperhitungkan.
            </p>
          </>
        ) : null}
      </section>
    </div>
  );
}

export default function IncomeStatementPage() {
  return (
    <AdminGate
      title="Laporan Laba Rugi"
      description="Pantau pendapatan neto pajak, HPP, dan laba kotor penjualan."
    >
      {({ session, expireSession }) => (
        <IncomeStatementContent session={session} expireSession={expireSession} />
      )}
    </AdminGate>
  );
}
