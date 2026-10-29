'use client';

import type { CashFlowReportDto } from '@warung/shared';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';

import AdminGate from '@/components/admin/AdminGate';
import { adminRequest, type AdminSession, isAdminAuthError } from '@/lib/admin';
import { formatRupiah } from '@/lib/pos';
import {
  buildCashFlowCsv,
  cashFlowFilename,
  cashFlowMethodLabel,
  defaultSalesRange,
} from '@/lib/reports';

type CashFlowContentProps = {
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

function CashFlowContent({ session, expireSession }: CashFlowContentProps) {
  const [fromInput, setFromInput] = useState(initialRange.from);
  const [toInput, setToInput] = useState(initialRange.to);
  const [query, setQuery] = useState(initialRange);
  const [report, setReport] = useState<CashFlowReportDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const handleError = useCallback(
    (err: unknown) => {
      if (isAdminAuthError(err)) {
        expireSession();
        return;
      }
      setError(err instanceof Error ? err.message : 'Gagal memuat laporan arus kas');
    },
    [expireSession],
  );

  const loadReport = useCallback(
    async (next: { from: string; to: string }) => {
      const fromDate = new Date(`${next.from}T00:00:00`);
      const toDate = new Date(`${next.to}T23:59:59.999`);
      const currentRequest = requestId.current + 1;
      requestId.current = currentRequest;

      if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
        setReport(null);
        setError('Tanggal laporan tidak valid.');
        setLoading(false);
        return;
      }
      if (fromDate.getTime() > toDate.getTime()) {
        setReport(null);
        setError('Tanggal awal tidak boleh setelah tanggal akhir.');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      setReport(null);
      try {
        const params = new URLSearchParams({
          from: fromDate.toISOString(),
          to: toDate.toISOString(),
        });
        const nextReport = await adminRequest<CashFlowReportDto>(
          session,
          `/reports/cash-flow?${params.toString()}`,
        );
        if (currentRequest === requestId.current) setReport(nextReport);
      } catch (err) {
        if (currentRequest === requestId.current) handleError(err);
      } finally {
        if (currentRequest === requestId.current) setLoading(false);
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
    downloadCsv(cashFlowFilename(report), buildCashFlowCsv(report));
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[#e6ddc8] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#26332a]">Ringkasan Arus Kas</h2>
            <p className="mt-1 text-sm text-[#8a8f7d]">
              Penerimaan dari pelanggan pada periode terpilih, berdasarkan tanggal pembayaran.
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
          Laporan ini parsial. Pengeluaran operasional, pembelian stok, modal, penarikan pemilik,
          dan saldo kas awal belum tersedia, sehingga arus kas bersih dan saldo kas akhir belum
          dapat dihitung.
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
          <p className="mt-4 text-sm text-[#8a8f7d]">Memuat laporan arus kas...</p>
        ) : report ? (
          <>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <StatCard
                label="Penerimaan bruto"
                value={formatRupiah(report.summary.grossReceipts)}
                hint={`${report.summary.paymentCount} pembayaran pelanggan`}
              />
              <StatCard
                label="Kembalian tunai"
                value={formatRupiah(report.summary.changeTotal)}
                hint="Dikurangkan dari penerimaan tunai"
              />
              <StatCard
                label="Penerimaan kas bersih"
                value={formatRupiah(report.summary.netReceipts)}
                hint="Bukan arus kas bersih karena pengeluaran belum tersedia"
              />
            </div>

            <div className="mt-5 overflow-x-auto rounded-xl border border-[#eee6d5]">
              <table className="w-full min-w-[480px] text-left text-sm">
                <thead className="bg-[#faf6ee] text-xs uppercase tracking-wide text-[#8a8f7d]">
                  <tr>
                    <th className="px-3 py-2 font-medium">Metode</th>
                    <th className="px-3 py-2 text-right font-medium">Penerimaan</th>
                    <th className="px-3 py-2 text-right font-medium">Pembayaran</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee6d5]">
                  {report.byMethod.map((row) => (
                    <tr key={row.method}>
                      <td className="px-3 py-2 text-[#26332a]">
                        {cashFlowMethodLabel(row.method)}
                        {row.method === 'CASH' && (
                          <span className="ml-1 text-xs text-[#8a8f7d]">(setelah kembalian)</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right text-[#26332a]">
                        {formatRupiah(row.amount)}
                      </td>
                      <td className="px-3 py-2 text-right text-[#8a8f7d]">{row.count}</td>
                    </tr>
                  ))}
                  <tr className="bg-[#faf6ee] font-semibold">
                    <td className="px-3 py-2 text-[#26332a]">Penerimaan kas bersih</td>
                    <td className="px-3 py-2 text-right text-[#26332a]">
                      {formatRupiah(report.summary.netReceipts)}
                    </td>
                    <td className="px-3 py-2 text-right text-[#26332a]">
                      {report.summary.paymentCount}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="mt-5 overflow-x-auto rounded-xl border border-[#eee6d5]">
              <table className="w-full min-w-[480px] text-left text-sm">
                <thead className="bg-[#faf6ee] text-xs uppercase tracking-wide text-[#8a8f7d]">
                  <tr>
                    <th className="px-3 py-2 font-medium">Komponen arus kas</th>
                    <th className="px-3 py-2 text-right font-medium">Jumlah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee6d5]">
                  <tr>
                    <td className="px-3 py-2 text-[#26332a]">Penerimaan dari pelanggan</td>
                    <td className="px-3 py-2 text-right text-[#26332a]">
                      {formatRupiah(report.summary.netReceipts)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-[#8a8f7d]">Pengeluaran operasional</td>
                    <td className="px-3 py-2 text-right text-[#8a8f7d]">Belum tersedia</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-[#8a8f7d]">Pembelian stok</td>
                    <td className="px-3 py-2 text-right text-[#8a8f7d]">Belum tersedia</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-[#8a8f7d]">Modal dan penarikan pemilik</td>
                    <td className="px-3 py-2 text-right text-[#8a8f7d]">Belum tersedia</td>
                  </tr>
                  <tr className="bg-[#faf6ee] font-semibold">
                    <td className="px-3 py-2 text-[#26332a]">Arus kas bersih</td>
                    <td className="px-3 py-2 text-right text-[#8a8f7d]">Belum dapat dihitung</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-[#8a8f7d]">Saldo kas awal</td>
                    <td className="px-3 py-2 text-right text-[#8a8f7d]">Belum tersedia</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-[#8a8f7d]">Saldo kas akhir</td>
                    <td className="px-3 py-2 text-right text-[#8a8f7d]">Belum dapat dihitung</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="mt-5 rounded-xl bg-[#faf6ee] px-3 py-3 text-sm text-[#5c6b58]">
              <p className="font-semibold text-[#26332a]">Catatan</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {report.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          </>
        ) : null}
      </section>
    </div>
  );
}

export default function CashFlowPage() {
  return (
    <AdminGate
      title="Laporan Arus Kas"
      description="Pantau penerimaan kas dari pelanggan yang datanya tersedia."
    >
      {({ session, expireSession }) => (
        <CashFlowContent session={session} expireSession={expireSession} />
      )}
    </AdminGate>
  );
}
