'use client';

import type { BalanceSheetReportDto } from '@warung/shared';
import { useCallback, useEffect, useState } from 'react';

import AdminGate from '@/components/admin/AdminGate';
import { adminRequest, type AdminSession, isAdminAuthError } from '@/lib/admin';
import { formatDateTime, formatRupiah } from '@/lib/pos';
import { balanceSheetFilename, buildBalanceSheetCsv } from '@/lib/reports';

type BalanceSheetContentProps = {
  session: AdminSession;
  expireSession: (message?: string) => void;
};

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-[#e6ddc8] bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-[#8a8f7d]">{label}</p>
      <p className="mt-2 text-2xl font-bold tracking-tight text-[#26332a]">{value}</p>
      {hint && <p className="mt-1 text-xs text-[#8a8f7d]">{hint}</p>}
    </div>
  );
}

function BalanceRow({
  label,
  value,
  hint,
  unavailable = false,
}: {
  label: string;
  value: string;
  hint?: string;
  unavailable?: boolean;
}) {
  return (
    <tr>
      <td className="px-3 py-2">
        <p className={unavailable ? 'text-[#8a8f7d]' : 'text-[#26332a]'}>{label}</p>
        {hint && <p className="mt-0.5 text-xs text-[#8a8f7d]">{hint}</p>}
      </td>
      <td className={`px-3 py-2 text-right ${unavailable ? 'text-[#8a8f7d]' : 'text-[#26332a]'}`}>
        {value}
      </td>
    </tr>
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

function BalanceSheetContent({ session, expireSession }: BalanceSheetContentProps) {
  const [report, setReport] = useState<BalanceSheetReportDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const handleError = useCallback(
    (err: unknown) => {
      if (isAdminAuthError(err)) {
        expireSession();
        return;
      }
      setError(err instanceof Error ? err.message : 'Gagal memuat neraca');
    },
    [expireSession],
  );

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    setReport(null);
    try {
      const nextReport = await adminRequest<BalanceSheetReportDto>(
        session,
        '/reports/balance-sheet',
      );
      setReport(nextReport);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }, [handleError, session]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleExport = () => {
    if (!report) return;
    downloadCsv(balanceSheetFilename(report), buildBalanceSheetCsv(report));
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[#e6ddc8] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#26332a]">Neraca (Parsial)</h2>
            <p className="mt-1 text-sm text-[#8a8f7d]">
              {report ? `Posisi per ${formatDateTime(report.asOf)}` : 'Posisi keuangan saat ini'}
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
          Neraca ini belum lengkap. Hanya piutang usaha dan persediaan yang dapat dihitung dari data
          aplikasi; kas, aset tetap, liabilitas, dan ekuitas belum tersedia.
        </p>

        {error && <p className="mt-4 text-sm text-red-600">{error}</p>}

        {loading ? (
          <p className="mt-4 text-sm text-[#8a8f7d]">Memuat neraca...</p>
        ) : report ? (
          <>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <StatCard
                label="Piutang usaha"
                value={formatRupiah(report.assets.receivables.totalValue)}
                hint={`${report.assets.receivables.invoiceCount} invoice, ${report.assets.receivables.customerCount} pelanggan`}
              />
              <StatCard
                label="Persediaan"
                value={formatRupiah(report.assets.inventory.totalValue)}
                hint={`${report.assets.inventory.productCount} produk berstok`}
              />
              <StatCard
                label="Total aset terukur"
                value={formatRupiah(report.assets.measuredTotal)}
                hint="Bukan total aset karena komponen lain belum tersedia"
              />
            </div>

            {report.assets.inventory.estimatedProductCount > 0 && (
              <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {report.assets.inventory.estimatedProductCount} produk memakai harga beli sebagai
                estimasi biaya persediaan karena average cost belum tersedia.
              </p>
            )}

            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              <div className="overflow-x-auto rounded-xl border border-[#eee6d5]">
                <table className="w-full min-w-[360px] text-left text-sm">
                  <thead className="bg-[#faf6ee] text-xs uppercase tracking-wide text-[#8a8f7d]">
                    <tr>
                      <th className="px-3 py-2 font-medium">Aset</th>
                      <th className="px-3 py-2 text-right font-medium">Jumlah</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eee6d5]">
                    <BalanceRow
                      label="Kas dan setara kas"
                      value="Belum tersedia"
                      hint="Belum ada ledger kas atau bank"
                      unavailable
                    />
                    <BalanceRow
                      label="Piutang usaha"
                      value={formatRupiah(report.assets.receivables.totalValue)}
                      hint={`${report.assets.receivables.invoiceCount} invoice belum lunas`}
                    />
                    <BalanceRow
                      label="Persediaan"
                      value={formatRupiah(report.assets.inventory.totalValue)}
                      hint={`Biaya tersimpan ${formatRupiah(report.assets.inventory.costedValue)}, estimasi ${formatRupiah(report.assets.inventory.estimatedValue)}`}
                    />
                    <BalanceRow
                      label="Aset tetap"
                      value="Belum tersedia"
                      hint="Belum ada pencatatan aset tetap"
                      unavailable
                    />
                    <tr className="bg-[#faf6ee] font-semibold">
                      <td className="px-3 py-2 text-[#26332a]">Total aset terukur</td>
                      <td className="px-3 py-2 text-right text-[#26332a]">
                        {formatRupiah(report.assets.measuredTotal)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="space-y-4">
                <div className="overflow-x-auto rounded-xl border border-[#eee6d5]">
                  <table className="w-full min-w-[360px] text-left text-sm">
                    <thead className="bg-[#faf6ee] text-xs uppercase tracking-wide text-[#8a8f7d]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Liabilitas</th>
                        <th className="px-3 py-2 text-right font-medium">Jumlah</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eee6d5]">
                      <BalanceRow
                        label="Utang usaha"
                        value="Belum tersedia"
                        hint="Belum ada data utang pemasok"
                        unavailable
                      />
                      <BalanceRow
                        label="Utang bank"
                        value="Belum tersedia"
                        hint="Belum ada data pinjaman bank"
                        unavailable
                      />
                      <tr className="bg-[#faf6ee] font-semibold">
                        <td className="px-3 py-2 text-[#26332a]">Total liabilitas</td>
                        <td className="px-3 py-2 text-right text-[#8a8f7d]">
                          Belum dapat dihitung
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#eee6d5]">
                  <table className="w-full min-w-[360px] text-left text-sm">
                    <thead className="bg-[#faf6ee] text-xs uppercase tracking-wide text-[#8a8f7d]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Ekuitas</th>
                        <th className="px-3 py-2 text-right font-medium">Jumlah</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eee6d5]">
                      <BalanceRow
                        label="Modal awal"
                        value="Belum tersedia"
                        hint="Belum ada data modal pemilik"
                        unavailable
                      />
                      <BalanceRow
                        label="Laba ditahan"
                        value="Belum tersedia"
                        hint="Belum ada jurnal laba ditahan"
                        unavailable
                      />
                      <tr className="bg-[#faf6ee] font-semibold">
                        <td className="px-3 py-2 text-[#26332a]">Total ekuitas</td>
                        <td className="px-3 py-2 text-right text-[#8a8f7d]">
                          Belum dapat dihitung
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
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

export default function BalanceSheetPage() {
  return (
    <AdminGate
      title="Neraca"
      description="Lihat posisi aset, liabilitas, dan ekuitas yang dapat dihitung dari data aplikasi."
    >
      {({ session, expireSession }) => (
        <BalanceSheetContent session={session} expireSession={expireSession} />
      )}
    </AdminGate>
  );
}
