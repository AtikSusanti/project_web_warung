'use client';

import {
  type PaginationMeta,
  STOCK_MOVEMENT_TYPES,
  type StockMovementDto,
  type StockMovementType,
  type StockOpnameResult,
} from '@warung/shared';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import AdminGate from '@/components/admin/AdminGate';
import {
  adminPageRequest,
  type AdminProduct,
  adminRequest,
  type AdminSession,
  isAdminAuthError,
} from '@/lib/admin';
import { formatDateTime } from '@/lib/pos';
import { formatPaginationLabel } from '@/lib/receivables';
import {
  buildStockMovementPath,
  createEmptyStockAdjustmentForm,
  createOpnameLine,
  formatOpnameSummary,
  formatStockMovementType,
  getStockStatus,
  STOCK_ADJUSTMENT_TYPE_LABELS,
  STOCK_IN_TYPES,
  STOCK_OUT_TYPES,
  type StockAdjustmentDirection,
  type StockAdjustmentFormState,
  stockAdjustmentFormToPayload,
  type StockOpnameFormState,
  stockOpnameFormToPayload,
  type StockStatus,
  validateStockAdjustmentForm,
  validateStockOpnameForm,
} from '@/lib/stock';

type StockContentProps = {
  session: AdminSession;
  expireSession: (message?: string) => void;
};

const inputClass =
  'w-full rounded-xl border border-[#e6ddc8] bg-[#faf6ee] px-3 py-2 text-sm text-[#26332a] placeholder:text-[#8a8f7d] focus:border-[#5c7a5f] focus:outline-none focus:ring-2 focus:ring-[#7fa083]/30';

const STOCK_STATUS_META: Readonly<
  Record<StockStatus, { label: string; className: string }>
> = {
  out: { label: 'Habis', className: 'bg-red-100 text-red-700' },
  low: { label: 'Menipis', className: 'bg-amber-100 text-amber-800' },
  normal: { label: 'Aman', className: 'bg-green-100 text-green-700' },
};

function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1 block text-sm font-medium text-[#5c6b58]">
        {label}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-[#8a8f7d]">{hint}</p>}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-[#e6ddc8] bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-[#8a8f7d]">{label}</p>
      <p className="mt-2 text-2xl font-bold tracking-tight text-[#26332a]">{value}</p>
    </div>
  );
}

function StockContent({ session, expireSession }: StockContentProps) {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [movements, setMovements] = useState<StockMovementDto[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [movementsLoading, setMovementsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState<StockMovementType | 'all'>('all');
  const [productFilter, setProductFilter] = useState('');

  const [adjustmentDirection, setAdjustmentDirection] =
    useState<StockAdjustmentDirection | null>(null);
  const [adjustmentForm, setAdjustmentForm] = useState<StockAdjustmentFormState>(() =>
    createEmptyStockAdjustmentForm('IN'),
  );
  const [adjustmentErrors, setAdjustmentErrors] = useState<Record<string, string>>({});
  const [adjustmentSaving, setAdjustmentSaving] = useState(false);

  const [opnameOpen, setOpnameOpen] = useState(false);
  const [opnameForm, setOpnameForm] = useState<StockOpnameFormState>(() => ({
    notes: '',
    lines: [createOpnameLine('opname-line-0')],
  }));
  const [opnameErrors, setOpnameErrors] = useState<Record<string, string>>({});
  const [opnameSaving, setOpnameSaving] = useState(false);
  const lineKeyRef = useRef(0);

  const nextOpnameLine = useCallback((productId = '', countedQty = '0') => {
    lineKeyRef.current += 1;
    return createOpnameLine(`opname-line-${lineKeyRef.current}`, productId, countedQty);
  }, []);

  const handleError = useCallback(
    (err: unknown) => {
      if (isAdminAuthError(err)) {
        expireSession();
        return;
      }
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat stok');
    },
    [expireSession],
  );

  const loadProducts = useCallback(async () => {
    setProductsLoading(true);
    setError(null);
    try {
      const nextProducts = await adminRequest<AdminProduct[]>(session, '/products/manage');
      setProducts(nextProducts);
    } catch (err) {
      handleError(err);
    } finally {
      setProductsLoading(false);
    }
  }, [handleError, session]);

  const loadMovements = useCallback(async () => {
    setMovementsLoading(true);
    setError(null);
    try {
      const result = await adminPageRequest<StockMovementDto[]>(
        session,
        buildStockMovementPath(page, typeFilter, productFilter),
      );
      setMovements(result.data);
      setMeta(result.meta);
    } catch (err) {
      handleError(err);
    } finally {
      setMovementsLoading(false);
    }
  }, [handleError, page, productFilter, session, typeFilter]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    void loadMovements();
  }, [loadMovements]);

  const unitByProductId = useMemo(
    () => new Map(products.map((product) => [product.id, product.unit])),
    [products],
  );

  const visibleProducts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return products;
    return products.filter(
      (product) =>
        product.name.toLowerCase().includes(needle) ||
        product.sku.toLowerCase().includes(needle) ||
        (product.barcode ?? '').toLowerCase().includes(needle),
    );
  }, [products, query]);

  const lowStockCount = products.filter(
    (product) => getStockStatus(product.stockQty, product.minStock) === 'low',
  ).length;
  const outOfStockCount = products.filter(
    (product) => getStockStatus(product.stockQty, product.minStock) === 'out',
  ).length;

  const selectedAdjustmentProduct = products.find(
    (product) => product.id === adjustmentForm.productId,
  );
  const allowedAdjustmentTypes =
    adjustmentDirection === 'IN' ? STOCK_IN_TYPES : STOCK_OUT_TYPES;

  const openAdjustment = (
    direction: StockAdjustmentDirection,
    productId = '',
  ) => {
    setAdjustmentDirection(direction);
    setAdjustmentForm(createEmptyStockAdjustmentForm(direction, productId));
    setAdjustmentErrors({});
    setNotice(null);
  };

  const closeAdjustment = () => {
    if (adjustmentSaving) return;
    setAdjustmentDirection(null);
    setAdjustmentErrors({});
  };

  const updateAdjustmentField = <K extends keyof StockAdjustmentFormState>(
    key: K,
    value: StockAdjustmentFormState[K],
  ) => {
    setAdjustmentForm((current) => ({ ...current, [key]: value }));
    setAdjustmentErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const handleAdjustmentSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!adjustmentDirection) return;

    setNotice(null);
    const errors = validateStockAdjustmentForm(adjustmentForm, adjustmentDirection);
    if (Object.keys(errors).length > 0) {
      setAdjustmentErrors(errors);
      return;
    }

    setAdjustmentSaving(true);
    setError(null);
    try {
      const movement = await adminRequest<StockMovementDto>(
        session,
        '/stock/adjustments',
        {
          method: 'POST',
          body: JSON.stringify(stockAdjustmentFormToPayload(adjustmentForm)),
        },
      );
      const unit = unitByProductId.get(movement.productId);
      setNotice(
        `Stok ${movement.direction === 'IN' ? 'masuk' : 'keluar'} ${movement.qty}${
          unit ? ` ${unit}` : ''
        } untuk ${movement.productName} berhasil dicatat.`,
      );
      setAdjustmentDirection(null);
      await Promise.all([loadProducts(), loadMovements()]);
    } catch (err) {
      if (isAdminAuthError(err)) {
        expireSession();
      } else {
        setAdjustmentErrors({
          form: err instanceof Error ? err.message : 'Gagal menyimpan pergerakan stok',
        });
      }
    } finally {
      setAdjustmentSaving(false);
    }
  };

  const openOpname = (productId = '') => {
    const product = products.find((item) => item.id === productId);
    setOpnameForm({
      notes: '',
      lines: [nextOpnameLine(productId, product ? String(product.stockQty) : '0')],
    });
    setOpnameErrors({});
    setNotice(null);
    setOpnameOpen(true);
  };

  const closeOpname = () => {
    if (opnameSaving) return;
    setOpnameOpen(false);
    setOpnameErrors({});
  };

  const addOpnameLine = () => {
    setOpnameForm((current) => ({
      ...current,
      lines: [...current.lines, nextOpnameLine()],
    }));
  };

  const removeOpnameLine = (index: number) => {
    if (opnameForm.lines.length <= 1) return;
    setOpnameForm((current) => ({
      ...current,
      lines: current.lines.filter((_, lineIndex) => lineIndex !== index),
    }));
    setOpnameErrors({});
  };

  const changeOpnameProduct = (index: number, productId: string) => {
    const product = products.find((item) => item.id === productId);
    setOpnameForm((current) => ({
      ...current,
      lines: current.lines.map((line, lineIndex) =>
        lineIndex === index
          ? {
              ...line,
              productId,
              countedQty: product ? String(product.stockQty) : '0',
            }
          : line,
      ),
    }));
    setOpnameErrors((current) => {
      const next = { ...current };
      delete next[`lines.${index}.productId`];
      delete next[`lines.${index}.countedQty`];
      return next;
    });
  };

  const changeOpnameCountedQty = (index: number, value: string) => {
    setOpnameForm((current) => ({
      ...current,
      lines: current.lines.map((line, lineIndex) =>
        lineIndex === index ? { ...line, countedQty: value } : line,
      ),
    }));
    setOpnameErrors((current) => {
      const key = `lines.${index}.countedQty`;
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const changeOpnameNotes = (notes: string) => {
    setOpnameForm((current) => ({ ...current, notes }));
    setOpnameErrors((current) => {
      if (!current.notes) return current;
      const next = { ...current };
      delete next.notes;
      return next;
    });
  };

  const handleOpnameSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setNotice(null);
    const errors = validateStockOpnameForm(opnameForm);
    if (Object.keys(errors).length > 0) {
      setOpnameErrors(errors);
      return;
    }

    setOpnameSaving(true);
    setError(null);
    try {
      const result = await adminRequest<StockOpnameResult>(session, '/stock/opname', {
        method: 'POST',
        body: JSON.stringify(stockOpnameFormToPayload(opnameForm)),
      });
      setNotice(formatOpnameSummary(result));
      setOpnameOpen(false);
      await Promise.all([loadProducts(), loadMovements()]);
    } catch (err) {
      if (isAdminAuthError(err)) {
        expireSession();
      } else {
        setOpnameErrors({
          form: err instanceof Error ? err.message : 'Gagal menyimpan stok opname',
        });
      }
    } finally {
      setOpnameSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-[#8a8f7d]">
            {products.length} produk terdaftar. Total masuk dan keluar adalah kuantitas barang,
            bukan Rupiah.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openAdjustment('IN')}
            disabled={products.length === 0}
            className="rounded-xl bg-[#5c7a5f] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4c6b4f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            + Stok Masuk
          </button>
          <button
            type="button"
            onClick={() => openAdjustment('OUT')}
            disabled={products.length === 0}
            className="rounded-xl border border-[#e6ddc8] bg-white px-4 py-2.5 text-sm font-semibold text-[#5c6b58] transition hover:bg-[#faf6ee] disabled:cursor-not-allowed disabled:opacity-50"
          >
            - Stok Keluar
          </button>
          <button
            type="button"
            onClick={() => openOpname()}
            disabled={products.length === 0}
            className="rounded-xl border border-[#e6ddc8] bg-white px-4 py-2.5 text-sm font-semibold text-[#5c6b58] transition hover:bg-[#faf6ee] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Stok Opname
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryCard label="Total produk" value={products.length} />
        <SummaryCard label="Stok menipis" value={lowStockCount} />
        <SummaryCard label="Stok habis" value={outOfStockCount} />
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

      <section className="rounded-2xl border border-[#e6ddc8] bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-[#e6ddc8] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#26332a]">Stok Produk</h2>
            <p className="text-xs text-[#8a8f7d]">
              Pantau stok saat ini dan batas minimum setiap produk.
            </p>
          </div>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari nama, SKU, atau barcode..."
            className={`${inputClass} sm:max-w-xs`}
          />
        </div>

        {productsLoading ? (
          <div className="p-8 text-center text-sm text-[#8a8f7d]">Memuat produk...</div>
        ) : visibleProducts.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#8a8f7d]">
            {products.length === 0
              ? 'Belum ada produk. Tambahkan produk terlebih dahulu.'
              : 'Tidak ada produk yang cocok dengan pencarian.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#e6ddc8] text-xs uppercase tracking-wide text-[#8a8f7d]">
                  <th className="px-4 py-3 font-medium">Produk</th>
                  <th className="px-4 py-3 font-medium">Stok Saat Ini</th>
                  <th className="px-4 py-3 font-medium">Stok Minimum</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee6d5]">
                {visibleProducts.map((product) => {
                  const status = getStockStatus(product.stockQty, product.minStock);
                  const statusMeta = STOCK_STATUS_META[status];
                  return (
                    <tr key={product.id} className="align-top">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#26332a]">{product.name}</p>
                        <p className="mt-0.5 text-xs text-[#8a8f7d]">SKU {product.sku}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-semibold ${
                            status === 'out'
                              ? 'text-red-600'
                              : status === 'low'
                                ? 'text-amber-700'
                                : 'text-[#26332a]'
                          }`}
                        >
                          {product.stockQty} {product.unit}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#26332a]">
                        {product.minStock} {product.unit}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openAdjustment('IN', product.id)}
                            className="rounded-lg border border-[#e6ddc8] px-3 py-1.5 text-xs font-medium text-[#5c7a5f] transition hover:bg-[#faf6ee]"
                          >
                            Masuk
                          </button>
                          <button
                            type="button"
                            onClick={() => openAdjustment('OUT', product.id)}
                            className="rounded-lg border border-[#e6ddc8] px-3 py-1.5 text-xs font-medium text-[#5c6b58] transition hover:bg-[#faf6ee]"
                          >
                            Keluar
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[#e6ddc8] bg-white shadow-sm">
        <div className="border-b border-[#e6ddc8] px-4 py-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-[#26332a]">Riwayat Pergerakan Stok</h2>
              <p className="text-xs text-[#8a8f7d]">
                {meta ? formatPaginationLabel(meta) : 'Memuat riwayat...'}
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={productFilter}
                onChange={(event) => {
                  setProductFilter(event.target.value);
                  setPage(1);
                }}
                className={`${inputClass} sm:w-48`}
                aria-label="Filter produk"
              >
                <option value="">Semua Produk</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </select>
              <select
                value={typeFilter}
                onChange={(event) => {
                  setTypeFilter(event.target.value as StockMovementType | 'all');
                  setPage(1);
                }}
                className={`${inputClass} sm:w-44`}
                aria-label="Filter jenis pergerakan"
              >
                <option value="all">Semua Jenis</option>
                {STOCK_MOVEMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {formatStockMovementType(type)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {movementsLoading ? (
          <div className="p-8 text-center text-sm text-[#8a8f7d]">Memuat riwayat stok...</div>
        ) : movements.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#8a8f7d]">
            Belum ada pergerakan stok untuk filter ini.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#e6ddc8] text-xs uppercase tracking-wide text-[#8a8f7d]">
                    <th className="px-4 py-3 font-medium">Waktu</th>
                    <th className="px-4 py-3 font-medium">Produk</th>
                    <th className="px-4 py-3 font-medium">Jenis</th>
                    <th className="px-4 py-3 font-medium">Perubahan</th>
                    <th className="px-4 py-3 font-medium">Stok</th>
                    <th className="px-4 py-3 font-medium">Catatan</th>
                    <th className="px-4 py-3 font-medium">Oleh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee6d5]">
                  {movements.map((movement) => {
                    const unit = unitByProductId.get(movement.productId) ?? '';
                    return (
                      <tr key={movement.id} className="align-top">
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-[#8a8f7d]">
                          {formatDateTime(movement.createdAt)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#26332a]">
                            {movement.productName || '-'}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              movement.type === 'OPNAME'
                                ? 'bg-blue-100 text-blue-700'
                                : movement.direction === 'IN'
                                  ? 'bg-green-100 text-green-700'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {formatStockMovementType(movement.type)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`font-semibold ${
                              movement.direction === 'IN' ? 'text-green-700' : 'text-red-600'
                            }`}
                          >
                            {movement.direction === 'IN' ? '+' : '-'}
                            {movement.qty}
                            {unit ? ` ${unit}` : ''}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-[#26332a]">
                          {movement.stockBefore} &rarr; {movement.stockAfter}
                        </td>
                        <td className="max-w-xs px-4 py-3 text-xs text-[#5c6b58]">
                          <p>{movement.notes || '-'}</p>
                          {movement.refType && (
                            <p className="mt-0.5 text-[11px] text-[#8a8f7d]">
                              Ref: {movement.refType}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#5c6b58]">
                          {movement.createdByName || '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {meta && meta.total > 0 && (
              <div className="flex flex-col gap-2 border-t border-[#e6ddc8] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-[#8a8f7d]">{formatPaginationLabel(meta)}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    disabled={!meta.hasPrev || movementsLoading}
                    className="rounded-lg border border-[#e6ddc8] px-3 py-1.5 text-xs font-medium text-[#5c6b58] transition hover:bg-[#faf6ee] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    onClick={() => setPage((current) => current + 1)}
                    disabled={!meta.hasNext || movementsLoading}
                    className="rounded-lg border border-[#e6ddc8] px-3 py-1.5 text-xs font-medium text-[#5c6b58] transition hover:bg-[#faf6ee] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {adjustmentDirection !== null && (
        <div
          className="fixed inset-0 z-30 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stock-adjustment-title"
        >
          <div className="my-4 w-full max-w-xl rounded-2xl border border-[#e6ddc8] bg-white shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#e6ddc8] px-5 py-4">
              <div>
                <h2 id="stock-adjustment-title" className="text-xl font-bold text-[#26332a]">
                  {adjustmentDirection === 'IN' ? 'Stok Masuk' : 'Stok Keluar'}
                </h2>
                <p className="mt-1 text-sm text-[#8a8f7d]">
                  Catat pergerakan stok dan simpan riwayatnya.
                </p>
              </div>
              <button
                type="button"
                onClick={closeAdjustment}
                className="rounded-lg px-3 py-1 text-2xl leading-none text-[#8a8f7d] hover:bg-[#faf6ee] hover:text-[#26332a]"
                aria-label="Tutup form"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleAdjustmentSubmit} className="space-y-4 px-5 py-5">
              {adjustmentErrors.form && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {adjustmentErrors.form}
                </div>
              )}

              <Field
                label="Produk"
                htmlFor="stock-adjustment-product"
                error={adjustmentErrors.productId}
              >
                <select
                  id="stock-adjustment-product"
                  value={adjustmentForm.productId}
                  onChange={(event) =>
                    updateAdjustmentField('productId', event.target.value)
                  }
                  className={inputClass}
                  required
                >
                  <option value="">Pilih produk</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name} ({product.stockQty} {product.unit})
                    </option>
                  ))}
                </select>
              </Field>

              {selectedAdjustmentProduct && (
                <div className="rounded-xl border border-[#e6ddc8] bg-[#faf6ee] px-3 py-2 text-xs text-[#5c6b58]">
                  Stok saat ini: <strong>{selectedAdjustmentProduct.stockQty}</strong>{' '}
                  {selectedAdjustmentProduct.unit} - minimum{' '}
                  <strong>{selectedAdjustmentProduct.minStock}</strong>{' '}
                  {selectedAdjustmentProduct.unit}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Jenis" htmlFor="stock-adjustment-type" error={adjustmentErrors.type}>
                  <select
                    id="stock-adjustment-type"
                    value={adjustmentForm.type}
                    onChange={(event) =>
                      updateAdjustmentField(
                        'type',
                        event.target.value as StockAdjustmentFormState['type'],
                      )
                    }
                    className={inputClass}
                  >
                    {allowedAdjustmentTypes.map((type) => (
                      <option key={type} value={type}>
                        {STOCK_ADJUSTMENT_TYPE_LABELS[type]}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field
                  label="Jumlah"
                  htmlFor="stock-adjustment-qty"
                  error={adjustmentErrors.qty}
                  hint={
                    selectedAdjustmentProduct
                      ? `Dalam ${selectedAdjustmentProduct.unit}`
                      : 'Bilangan bulat positif'
                  }
                >
                  <input
                    id="stock-adjustment-qty"
                    value={adjustmentForm.qty}
                    onChange={(event) => updateAdjustmentField('qty', event.target.value)}
                    className={inputClass}
                    inputMode="numeric"
                    required
                  />
                </Field>
              </div>

              {adjustmentForm.type === 'PURCHASE' && (
                <Field
                  label="Harga beli baru (Rp)"
                  htmlFor="stock-adjustment-cost"
                  error={adjustmentErrors.newCostPrice}
                  hint="Wajib untuk pembelian. Harga beli produk akan diperbarui."
                >
                  <input
                    id="stock-adjustment-cost"
                    value={adjustmentForm.newCostPrice}
                    onChange={(event) =>
                      updateAdjustmentField('newCostPrice', event.target.value)
                    }
                    className={inputClass}
                    inputMode="decimal"
                    placeholder="Contoh: 12.500"
                    required
                  />
                </Field>
              )}

              <Field
                label="Catatan"
                htmlFor="stock-adjustment-notes"
                error={adjustmentErrors.notes}
                hint="Opsional, maksimal 500 karakter."
              >
                <textarea
                  id="stock-adjustment-notes"
                  value={adjustmentForm.notes}
                  onChange={(event) => updateAdjustmentField('notes', event.target.value)}
                  className={inputClass}
                  maxLength={500}
                  rows={3}
                />
              </Field>

              <div className="flex flex-col-reverse gap-2 border-t border-[#e6ddc8] pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeAdjustment}
                  disabled={adjustmentSaving}
                  className="rounded-xl border border-[#e6ddc8] px-5 py-2.5 text-sm font-medium text-[#5c6b58] transition hover:bg-[#faf6ee] disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={adjustmentSaving}
                  className="rounded-xl bg-[#5c7a5f] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4c6b4f] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {adjustmentSaving ? 'Menyimpan...' : 'Simpan Pergerakan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {opnameOpen && (
        <div
          className="fixed inset-0 z-30 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stock-opname-title"
        >
          <div className="my-4 w-full max-w-3xl rounded-2xl border border-[#e6ddc8] bg-white shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#e6ddc8] px-5 py-4">
              <div>
                <h2 id="stock-opname-title" className="text-xl font-bold text-[#26332a]">
                  Stok Opname
                </h2>
                <p className="mt-1 text-sm text-[#8a8f7d]">
                  Masukkan hasil hitung fisik. Sistem menghitung selisih terhadap stok tercatat.
                </p>
              </div>
              <button
                type="button"
                onClick={closeOpname}
                className="rounded-lg px-3 py-1 text-2xl leading-none text-[#8a8f7d] hover:bg-[#faf6ee] hover:text-[#26332a]"
                aria-label="Tutup form"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleOpnameSubmit} className="space-y-4 px-5 py-5">
              {opnameErrors.form && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {opnameErrors.form}
                </div>
              )}
              {opnameErrors.lines && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {opnameErrors.lines}
                </div>
              )}

              <Field
                label="Catatan"
                htmlFor="stock-opname-notes"
                error={opnameErrors.notes}
                hint="Opsional, maksimal 500 karakter."
              >
                <textarea
                  id="stock-opname-notes"
                  value={opnameForm.notes}
                  onChange={(event) => changeOpnameNotes(event.target.value)}
                  className={inputClass}
                  maxLength={500}
                  rows={2}
                />
              </Field>

              <div className="space-y-3">
                {opnameForm.lines.map((line, index) => {
                  const product = products.find((item) => item.id === line.productId);
                  const counted = /^\d+$/.test(line.countedQty.trim())
                    ? Number(line.countedQty)
                    : null;
                  const delta =
                    product && counted !== null && Number.isSafeInteger(counted)
                      ? counted - product.stockQty
                      : null;

                  return (
                    <div
                      key={line.key}
                      className="rounded-xl border border-[#e6ddc8] bg-[#faf6ee] p-3"
                    >
                      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_6rem_7rem_auto]">
                        <Field
                          label={`Produk ${index + 1}`}
                          htmlFor={`stock-opname-product-${index}`}
                          error={opnameErrors[`lines.${index}.productId`]}
                        >
                          <select
                            id={`stock-opname-product-${index}`}
                            value={line.productId}
                            onChange={(event) =>
                              changeOpnameProduct(index, event.target.value)
                            }
                            className={inputClass}
                            required
                          >
                            <option value="">Pilih produk</option>
                            {products.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name} ({item.stockQty} {item.unit})
                              </option>
                            ))}
                          </select>
                        </Field>

                        <div>
                          <p className="mb-1 text-sm font-medium text-[#5c6b58]">Stok</p>
                          <p className="rounded-xl border border-[#e6ddc8] bg-white px-3 py-2 text-sm text-[#26332a]">
                            {product ? `${product.stockQty} ${product.unit}` : '-'}
                          </p>
                        </div>

                        <Field
                          label="Hitungan"
                          htmlFor={`stock-opname-counted-${index}`}
                          error={opnameErrors[`lines.${index}.countedQty`]}
                        >
                          <input
                            id={`stock-opname-counted-${index}`}
                            value={line.countedQty}
                            onChange={(event) =>
                              changeOpnameCountedQty(index, event.target.value)
                            }
                            className={inputClass}
                            inputMode="numeric"
                            required
                          />
                        </Field>

                        <button
                          type="button"
                          onClick={() => removeOpnameLine(index)}
                          disabled={opnameForm.lines.length === 1}
                          className="self-end rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Hapus
                        </button>
                      </div>

                      {product && delta !== null && (
                        <p
                          className={`mt-2 text-xs font-medium ${
                            delta === 0
                              ? 'text-[#8a8f7d]'
                              : delta > 0
                                ? 'text-green-700'
                                : 'text-red-600'
                          }`}
                        >
                          Selisih: {delta > 0 ? '+' : ''}
                          {delta} {product.unit}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={addOpnameLine}
                className="rounded-xl border border-[#e6ddc8] px-4 py-2 text-sm font-medium text-[#5c7a5f] transition hover:bg-[#faf6ee]"
              >
                + Tambah Baris
              </button>

              <p className="text-xs text-[#8a8f7d]">
                Total masuk dan total keluar pada hasil opname adalah kuantitas barang, bukan
                nilai Rupiah.
              </p>

              <div className="flex flex-col-reverse gap-2 border-t border-[#e6ddc8] pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeOpname}
                  disabled={opnameSaving}
                  className="rounded-xl border border-[#e6ddc8] px-5 py-2.5 text-sm font-medium text-[#5c6b58] transition hover:bg-[#faf6ee] disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={opnameSaving}
                  className="rounded-xl bg-[#5c7a5f] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4c6b4f] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {opnameSaving ? 'Menyimpan...' : 'Simpan Opname'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminStockPage() {
  return (
    <AdminGate
      title="Manajemen Stok"
      description="Catat stok masuk, stok keluar, opname, dan pantau riwayat pergerakan stok."
    >
      {({ session, expireSession }) => (
        <StockContent session={session} expireSession={expireSession} />
      )}
    </AdminGate>
  );
}
