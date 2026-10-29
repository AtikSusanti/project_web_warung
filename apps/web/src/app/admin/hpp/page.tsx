'use client';

import type {
  HppReportDto,
  InventoryCutoverPreview,
  InventoryCutoverProduct,
} from '@warung/shared';
import { parseIDR } from '@warung/shared';
import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';

import AdminGate from '@/components/admin/AdminGate';
import { adminRequest, type AdminSession, isAdminAuthError } from '@/lib/admin';
import { formatRupiah } from '@/lib/pos';
import {
  buildHppReportCsv,
  defaultSalesRange,
  formatMarginBps,
  HPP_GROUP_OPTIONS,
  type HppGroupBy,
  hppReportFilename,
} from '@/lib/reports';

type HppContentProps = {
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

function inputValue(product: InventoryCutoverProduct): string {
  if (product.suggestedUnitCost === null) return '';
  return (product.suggestedUnitCost / 100).toFixed(2);
}

function parseCount(raw: string, productName: string): number {
  if (!/^\d+$/.test(raw)) throw new Error(`Jumlah stok fisik ${productName} tidak valid.`);
  const countedQty = Number(raw);
  if (!Number.isSafeInteger(countedQty)) {
    throw new Error(`Jumlah stok fisik ${productName} melebihi batas.`);
  }
  return countedQty;
}

function HppContent({ session, expireSession }: HppContentProps) {
  const [preview, setPreview] = useState<InventoryCutoverPreview | null>(null);
  const [costInputs, setCostInputs] = useState<Record<string, string>>({});
  const [countInputs, setCountInputs] = useState<Record<string, string>>({});
  const [costReviewByProduct, setCostReviewByProduct] = useState<Record<string, boolean>>({});
  const [note, setNote] = useState('');
  const [cutoverLoading, setCutoverLoading] = useState(true);
  const [activating, setActivating] = useState(false);
  const [cutoverError, setCutoverError] = useState<string | null>(null);
  const [cutoverNotice, setCutoverNotice] = useState<string | null>(null);

  const [fromInput, setFromInput] = useState(initialRange.from);
  const [toInput, setToInput] = useState(initialRange.to);
  const [groupBy, setGroupBy] = useState<HppGroupBy>('product');
  const [query, setQuery] = useState({
    from: initialRange.from,
    to: initialRange.to,
    groupBy: 'product' as HppGroupBy,
  });
  const [report, setReport] = useState<HppReportDto | null>(null);
  const [reportLoading, setReportLoading] = useState(true);
  const [reportError, setReportError] = useState<string | null>(null);

  const handleError = useCallback(
    (err: unknown, fallback: string, setError: (message: string) => void) => {
      if (isAdminAuthError(err)) {
        expireSession();
        return;
      }
      setError(err instanceof Error ? err.message : fallback);
    },
    [expireSession],
  );

  const loadCutover = useCallback(async () => {
    setCutoverLoading(true);
    setCutoverError(null);
    try {
      const next = await adminRequest<InventoryCutoverPreview>(session, '/stock/cutover');
      setPreview(next);
      const nextInputs: Record<string, string> = {};
      const nextCounts: Record<string, string> = {};
      const nextReviews: Record<string, boolean> = {};
      for (const product of next.products) {
        if (product.stockQty > 0) {
          nextInputs[product.productId] = inputValue(product);
          nextCounts[product.productId] = String(product.stockQty);
          nextReviews[product.productId] = false;
        }
      }
      setCostInputs(nextInputs);
      setCountInputs(nextCounts);
      setCostReviewByProduct(nextReviews);
    } catch (err) {
      setPreview(null);
      handleError(err, 'Gagal memuat cutover HPP', setCutoverError);
    } finally {
      setCutoverLoading(false);
    }
  }, [handleError, session]);

  const loadReport = useCallback(
    async (next: { from: string; to: string; groupBy: HppGroupBy }) => {
      const fromDate = new Date(`${next.from}T00:00:00`);
      const toDate = new Date(`${next.to}T23:59:59.999`);
      if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
        setReportError('Tanggal laporan tidak valid.');
        return;
      }
      if (fromDate.getTime() > toDate.getTime()) {
        setReportError('Tanggal awal tidak boleh setelah tanggal akhir.');
        return;
      }

      setReportLoading(true);
      setReportError(null);
      try {
        const params = new URLSearchParams({
          from: fromDate.toISOString(),
          to: toDate.toISOString(),
          groupBy: next.groupBy,
        });
        const nextReport = await adminRequest<HppReportDto>(
          session,
          `/reports/hpp?${params.toString()}`,
        );
        setReport(nextReport);
      } catch (err) {
        handleError(err, 'Gagal memuat laporan HPP', setReportError);
      } finally {
        setReportLoading(false);
      }
    },
    [handleError, session],
  );

  useEffect(() => {
    void loadCutover();
  }, [loadCutover]);

  useEffect(() => {
    void loadReport(query);
  }, [loadReport, query]);

  const stockedProducts = useMemo(
    () => (preview?.products ?? []).filter((product) => product.stockQty > 0),
    [preview],
  );
  const countsMatchSystem = stockedProducts.every(
    (product) => countInputs[product.productId] === String(product.stockQty),
  );
  const costsVerified = stockedProducts.every(
    (product) => costReviewByProduct[product.productId] === true,
  );

  const handleActivate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCutoverError(null);
    setCutoverNotice(null);

    if (!preview?.canActivate || !countsMatchSystem || !costsVerified) {
      setCutoverError(
        !preview?.canActivate
          ? 'Preview cutover belum siap. Muat ulang preview sebelum melanjutkan.'
          : !countsMatchSystem
            ? 'Stok fisik berbeda dari sistem. Selesaikan stock opname sebelum cutover.'
            : 'Verifikasi modal aktual setiap produk sebelum cutover.',
      );
      return;
    }

    let lines: Array<{
      productId: string;
      countedQty: number;
      unitCost: number;
      costVerified: true;
    }>;
    try {
      lines = stockedProducts.map((product) => ({
        productId: product.productId,
        countedQty: parseCount(countInputs[product.productId] ?? '', product.name),
        unitCost: parseIDR(costInputs[product.productId] ?? ''),
        costVerified: true,
      }));
    } catch (err) {
      setCutoverError(
        err instanceof Error ? err.message : 'Nilai persediaan tidak valid.',
      );
      return;
    }

    setActivating(true);
    try {
      await adminRequest(session, '/stock/cutover/activate', {
        method: 'POST',
        body: JSON.stringify({ lines, note: note.trim() || null }),
      });
      setCutoverNotice('Cutover HPP berhasil diaktifkan.');
      await Promise.all([loadCutover(), loadReport(query)]);
    } catch (err) {
      handleError(err, 'Gagal mengaktifkan cutover HPP', setCutoverError);
    } finally {
      setActivating(false);
    }
  };

  const handleFilter = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setQuery({ from: fromInput, to: toInput, groupBy });
  };

  const handleExport = () => {
    if (!report) return;
    downloadCsv(hppReportFilename(report), buildHppReportCsv(report));
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[#e6ddc8] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#26332a]">Cutover HPP</h2>
            <p className="mt-1 text-sm text-[#8a8f7d]">
              Tetapkan nilai persediaan awal per produk. Setelah aktif, HPP penjualan
              dihitung dari rata-rata tertimbang.
            </p>
          </div>
          {preview?.active && (
            <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
              Aktif
            </span>
          )}
        </div>

        {cutoverError && <p className="mt-4 text-sm text-red-600">{cutoverError}</p>}
        {cutoverNotice && <p className="mt-4 text-sm text-green-700">{cutoverNotice}</p>}

        {cutoverLoading ? (
          <p className="mt-4 text-sm text-[#8a8f7d]">Memuat data cutover...</p>
        ) : preview?.active ? (
          <div className="mt-4 grid gap-3 text-sm text-[#5c6b58] sm:grid-cols-3">
            <p>
              Diaktifkan: <strong>{preview.activatedByName ?? 'Admin'}</strong>
            </p>
            <p>
              Waktu:{' '}
              <strong>
                {preview.activatedAt
                  ? new Date(preview.activatedAt).toLocaleString('id-ID')
                  : '-'}
              </strong>
            </p>
            <p>
              Nilai awal: <strong>{formatRupiah(preview.totalOpeningValue)}</strong>
            </p>
          </div>
        ) : preview ? (
          <form onSubmit={handleActivate} className="mt-5 space-y-4">
            <p className="text-sm text-[#8a8f7d]">
              Nilai awal dapat terisi dari harga beli sebagai usulan. Cocokkan jumlah stok
              fisik dan masukkan modal aktual setiap produk sebelum mengaktifkan cutover.
            </p>
            <div className="overflow-x-auto rounded-xl border border-[#eee6d5]">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead className="bg-[#faf6ee] text-xs uppercase tracking-wide text-[#8a8f7d]">
                  <tr>
                    <th className="px-3 py-2 font-medium">Produk</th>
                    <th className="px-3 py-2 font-medium">Stok sistem</th>
                    <th className="px-3 py-2 font-medium">Hitung fisik</th>
                    <th className="px-3 py-2 font-medium">Harga beli</th>
                    <th className="px-3 py-2 font-medium">Nilai/unit (Rp)</th>
                    <th className="px-3 py-2 font-medium">Total</th>
                    <th className="px-3 py-2 font-medium">Verifikasi modal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee6d5]">
                  {stockedProducts.map((product) => {
                    const raw = costInputs[product.productId] ?? '';
                    let total = 0;
                    try {
                      total = parseIDR(raw) * product.stockQty;
                    } catch {
                      total = 0;
                    }
                    return (
                      <tr key={product.productId}>
                        <td className="px-3 py-2">
                          <p className="font-medium text-[#26332a]">{product.name}</p>
                          <p className="text-xs text-[#8a8f7d]">{product.sku}</p>
                        </td>
                        <td className="px-3 py-2 text-[#26332a]">{product.stockQty}</td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={countInputs[product.productId] ?? ''}
                            onChange={(event) => {
                              setCountInputs((current) => ({
                                ...current,
                                [product.productId]: event.target.value,
                              }));
                            }}
                            className="w-24 rounded-lg border border-[#e6ddc8] bg-[#faf6ee] px-2 py-1.5 text-sm text-[#26332a] focus:border-[#5c7a5f] focus:outline-none"
                            required
                          />
                          {countInputs[product.productId] !== String(product.stockQty) && (
                            <p className="mt-1 text-xs text-amber-700">
                              Samakan melalui stock opname sebelum cutover.
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2 text-[#26332a]">
                          {formatRupiah(product.priceBuy)}
                        </td>
                        <td className="px-3 py-2">
                          <input
                            value={raw}
                            onChange={(event) => {
                              setCostReviewByProduct((current) => ({
                                ...current,
                                [product.productId]: false,
                              }));
                              setCostInputs((current) => ({
                                ...current,
                                [product.productId]: event.target.value,
                              }));
                            }}
                            className="w-32 rounded-lg border border-[#e6ddc8] bg-[#faf6ee] px-2 py-1.5 text-sm text-[#26332a] focus:border-[#5c7a5f] focus:outline-none"
                            inputMode="decimal"
                            required
                          />
                        </td>
                        <td className="px-3 py-2 font-medium text-[#26332a]">
                          {formatRupiah(total)}
                        </td>
                        <td className="px-3 py-2">
                          <label className="flex items-center gap-2 text-xs text-[#5c6b58]">
                            <input
                              type="checkbox"
                              checked={costReviewByProduct[product.productId] === true}
                              disabled={countInputs[product.productId] !== String(product.stockQty)}
                              onChange={(event) =>
                                setCostReviewByProduct((current) => ({
                                  ...current,
                                  [product.productId]: event.target.checked,
                                }))
                              }
                            />
                            Modal aktual sudah dicek
                          </label>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-[#5c6b58]" htmlFor="cutover-note">
                Catatan (opsional)
              </label>
              <input
                id="cutover-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={500}
                className="w-full rounded-xl border border-[#e6ddc8] bg-[#faf6ee] px-3 py-2 text-sm text-[#26332a] focus:border-[#5c7a5f] focus:outline-none"
                placeholder="Contoh: hasil hitung fisik dan valuasi pemilik"
              />
            </div>
            <button
              type="submit"
              disabled={
                activating ||
                !preview.canActivate ||
                !countsMatchSystem ||
                !costsVerified
              }
              className="rounded-xl bg-[#3f5d43] px-4 py-2 text-sm font-semibold text-white hover:bg-[#355039] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {activating ? 'Mengaktifkan...' : 'Aktifkan cutover HPP'}
            </button>
            {!preview.canActivate && (
              <p className="text-xs text-[#8a8f7d]">
                {stockedProducts.length === 0
                  ? 'Tidak ada produk berstok. Cutover bisa diaktifkan setelah ada persediaan.'
                  : 'Preview belum memiliki semua nilai biaya yang diperlukan untuk cutover.'}
              </p>
            )}
          </form>
        ) : (
          <div className="mt-5">
            <p className="text-sm text-[#8a8f7d]">
              Preview cutover belum tersedia. Muat ulang sebelum mengisi atau mengaktifkan cutover.
            </p>
            <button
              type="button"
              onClick={() => void loadCutover()}
              disabled={cutoverLoading}
              className="mt-3 rounded-xl border border-[#d8cfba] px-4 py-2 text-sm font-semibold text-[#3f5d43] hover:bg-[#faf6ee] disabled:opacity-50"
            >
              Muat ulang preview
            </button>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[#e6ddc8] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#26332a]">Laporan HPP</h2>
            <p className="mt-1 text-sm text-[#8a8f7d]">
              Omzet, HPP, dan laba kotor berdasarkan HPP yang tersimpan per transaksi.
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

        <form onSubmit={handleFilter} className="mt-4 grid gap-3 sm:grid-cols-4">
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
          <select
            value={groupBy}
            onChange={(event) => setGroupBy(event.target.value as HppGroupBy)}
            className="rounded-xl border border-[#e6ddc8] bg-[#faf6ee] px-3 py-2 text-sm"
          >
            {HPP_GROUP_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="rounded-xl bg-[#3f5d43] px-4 py-2 text-sm font-semibold text-white hover:bg-[#355039]"
          >
            Terapkan
          </button>
        </form>

        {reportError && <p className="mt-4 text-sm text-red-600">{reportError}</p>}

        {reportLoading ? (
          <p className="mt-4 text-sm text-[#8a8f7d]">Memuat laporan HPP...</p>
        ) : report ? (
          <>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Omzet" value={formatRupiah(report.summary.revenue)} />
              <StatCard
                label="Modal barang terjual (HPP)"
                value={formatRupiah(report.summary.hppTotal)}
              />
              <StatCard
                label="Laba kotor"
                value={formatRupiah(report.summary.grossProfit)}
                hint={`Margin ${formatMarginBps(report.summary.marginBps)}`}
              />
              <StatCard
                label="Tanpa HPP"
                value={formatRupiah(report.summary.missingCostRevenue)}
                hint={`${report.summary.missingCostItemQty} item belum punya HPP`}
              />
            </div>

            {!report.costingActive && (
              <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Cutover belum aktif. HPP transaksi lama kosong; aktifkan cutover untuk
                mulai mencatat HPP.
              </p>
            )}
            {report.summary.missingCostItemQty > 0 && (
              <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Laba kotor hanya mencakup item yang memiliki HPP. Margin disembunyikan
                sampai semua item memiliki HPP.
              </p>
            )}

            <div className="mt-5 overflow-x-auto rounded-xl border border-[#eee6d5]">
              <table className="w-full min-w-[880px] text-left text-sm">
                <thead className="bg-[#faf6ee] text-xs uppercase tracking-wide text-[#8a8f7d]">
                  <tr>
                    <th className="px-3 py-2 font-medium">Kelompok</th>
                    <th className="px-3 py-2 font-medium">Omzet</th>
                    <th className="px-3 py-2 font-medium">HPP</th>
                    <th className="px-3 py-2 font-medium">Laba kotor</th>
                    <th className="px-3 py-2 font-medium">Item</th>
                    <th className="px-3 py-2 font-medium">Transaksi</th>
                    <th className="px-3 py-2 font-medium">Tanpa HPP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee6d5]">
                  {report.rows.map((row) => (
                    <tr key={row.key}>
                      <td className="px-3 py-2 font-medium text-[#26332a]">{row.label}</td>
                      <td className="px-3 py-2 text-[#26332a]">{formatRupiah(row.revenue)}</td>
                      <td className="px-3 py-2 text-[#26332a]">{formatRupiah(row.hppTotal)}</td>
                      <td className="px-3 py-2 text-[#26332a]">
                        {formatRupiah(row.grossProfit)}
                      </td>
                      <td className="px-3 py-2 text-[#26332a]">{row.itemQty}</td>
                      <td className="px-3 py-2 text-[#26332a]">{row.transactionCount}</td>
                      <td className="px-3 py-2 text-[#8a8f7d]">
                        {formatRupiah(row.missingCostRevenue)}
                      </td>
                    </tr>
                  ))}
                  {report.rows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-[#8a8f7d]">
                        Belum ada transaksi pada periode ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </section>
    </div>
  );
}

export default function HppPage() {
  return (
    <AdminGate
      title="HPP & Cutover"
      description="Tetapkan nilai persediaan awal dan pantau laba kotor berdasarkan HPP."
    >
      {({ session, expireSession }) => (
        <HppContent session={session} expireSession={expireSession} />
      )}
    </AdminGate>
  );
}
