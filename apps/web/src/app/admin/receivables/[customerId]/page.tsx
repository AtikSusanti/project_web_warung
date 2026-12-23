'use client';

import {
  parseIDR,
  type CustomerDebtDetail,
  type CustomerDebtInvoice,
  type CustomerDebtPaymentHistory,
  type PayDebtInput,
  type PayDebtResult,
} from '@warung/shared';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';

import AdminGate from '@/components/admin/AdminGate';
import {
  adminRequest,
  type AdminSession,
  isAdminAuthError,
  RECEIVABLE_ROLES,
} from '@/lib/admin';
import { createIdempotencyKey, formatRupiah } from '@/lib/pos';
import {
  AGING_BUCKET_ORDER,
  agingBucketLabel,
  formatOverdueDays,
  formatReceivableDate,
  formatReceivableDateTime,
} from '@/lib/receivables';

type ReceivableDetailContentProps = {
  session: AdminSession;
  expireSession: (message?: string) => void;
};

type PaymentMethod = CustomerDebtPaymentHistory['method'];
type PaymentFieldErrors = {
  amount?: string;
  reference?: string;
  note?: string;
};

const PAYMENT_METHOD_OPTIONS: ReadonlyArray<{ value: PaymentMethod; label: string }> = [
  { value: 'CASH', label: 'Tunai' },
  { value: 'TRANSFER', label: 'Transfer' },
  { value: 'QRIS', label: 'QRIS' },
];

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Tunai',
  TRANSFER: 'Transfer',
  QRIS: 'QRIS',
};

const INVOICE_STATUS_LABELS: Record<CustomerDebtInvoice['status'], string> = {
  UNPAID: 'Belum bayar',
  PARTIAL: 'Sebagian',
  PAID: 'Lunas',
  WRITTEN_OFF: 'Dihapuskan',
};

const INVOICE_STATUS_CLASSES: Record<CustomerDebtInvoice['status'], string> = {
  UNPAID: 'bg-amber-100 text-amber-800',
  PARTIAL: 'bg-blue-100 text-blue-700',
  PAID: 'bg-green-100 text-green-700',
  WRITTEN_OFF: 'bg-stone-100 text-stone-700',
};

const inputClass =
  'w-full rounded-xl border border-[#e6ddc8] bg-[#faf6ee] px-3 py-2 text-sm text-[#26332a] placeholder:text-[#8a8f7d] focus:border-[#5c7a5f] focus:outline-none focus:ring-2 focus:ring-[#7fa083]/30 disabled:cursor-not-allowed disabled:opacity-60';

function parsePaymentAmount(value: string): PayDebtInput['amount'] | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = parseIDR(trimmed);
    return parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function formatPaymentAmountInput(value: number): string {
  return (value / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

function SummaryCard({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string;
  value: string;
  hint: string;
  tone?: 'default' | 'danger';
}) {
  return (
    <div className="rounded-2xl border border-[#e6ddc8] bg-white p-4 shadow-sm">
      <p className="text-sm font-medium text-[#8a8f7d]">{label}</p>
      <p
        className={`mt-2 text-2xl font-bold tracking-tight ${
          tone === 'danger' ? 'text-red-600' : 'text-[#26332a]'
        }`}
      >
        {value}
      </p>
      <p className="mt-1 text-xs text-[#8a8f7d]">{hint}</p>
    </div>
  );
}

function InvoiceStatusBadge({ status }: { status: CustomerDebtInvoice['status'] }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${INVOICE_STATUS_CLASSES[status]}`}
    >
      {INVOICE_STATUS_LABELS[status]}
    </span>
  );
}

function InvoiceCard({ invoice }: { invoice: CustomerDebtInvoice }) {
  const payable = invoice.status === 'UNPAID' || invoice.status === 'PARTIAL';
  const overdue = payable && invoice.daysOverdue > 0;
  const progress =
    invoice.total > 0
      ? Math.min(100, Math.max(0, Math.round((invoice.paidAmount / invoice.total) * 100)))
      : 0;

  return (
    <article className="rounded-xl border border-[#eee6d5] bg-[#fffdf8] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-semibold text-[#26332a]">{invoice.invoiceNo}</h4>
            <InvoiceStatusBadge status={invoice.status} />
            {overdue && (
              <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-700">
                Terlambat {formatOverdueDays(invoice.daysOverdue)}
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#8a8f7d]">
            <span>Transaksi {formatReceivableDate(invoice.transactionDate)}</span>
            <span>
              Jatuh tempo{' '}
              {invoice.dueDate ? formatReceivableDate(invoice.dueDate) : 'tidak ditentukan'}
            </span>
          </div>
        </div>
        {payable && (
          <span className="rounded-full bg-[#faf6ee] px-2.5 py-1 text-[11px] font-medium text-[#5c6b58]">
            {agingBucketLabel(invoice.agingBucket)}
          </span>
        )}
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        <div className="rounded-lg border border-[#eee6d5] bg-white p-3">
          <p className="text-[11px] text-[#8a8f7d]">Total tagihan</p>
          <p className="mt-0.5 text-sm font-semibold text-[#26332a]">
            {formatRupiah(invoice.total)}
          </p>
        </div>
        <div className="rounded-lg border border-[#eee6d5] bg-white p-3">
          <p className="text-[11px] text-[#8a8f7d]">Sudah dibayar</p>
          <p className="mt-0.5 text-sm font-semibold text-[#26332a]">
            {formatRupiah(invoice.paidAmount)}
          </p>
        </div>
        <div className="rounded-lg border border-[#eee6d5] bg-white p-3">
          <p className="text-[11px] text-[#8a8f7d]">Sisa tagihan</p>
          <p
            className={`mt-0.5 text-sm font-bold ${
              invoice.outstandingAmount > 0 ? 'text-[#b45309]' : 'text-[#3f5d43]'
            }`}
          >
            {formatRupiah(invoice.outstandingAmount)}
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#eee7d7]">
          <div
            className={`h-full rounded-full ${
              invoice.status === 'PAID' ? 'bg-[#5c7a5f]' : 'bg-[#c89b4a]'
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <span className="text-[11px] font-medium text-[#8a8f7d]">{progress}%</span>
      </div>

      {invoice.items.length > 0 && (
        <details className="mt-3 border-t border-[#eee6d5] pt-3">
          <summary className="cursor-pointer select-none text-xs font-semibold text-[#5c7a5f]">
            Rincian barang ({invoice.items.length} item)
          </summary>
          <ul className="mt-2 space-y-2">
            {invoice.items.map((item, index) => (
              <li
                key={`${item.productName}-${index}`}
                className="flex items-start justify-between gap-3 text-xs"
              >
                <div>
                  <p className="font-medium text-[#26332a]">{item.productName}</p>
                  <p className="mt-0.5 text-[#8a8f7d]">
                    {item.qty} x {formatRupiah(item.unitPrice)}
                  </p>
                </div>
                <span className="shrink-0 font-medium text-[#26332a]">
                  {formatRupiah(item.totalAmount)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}

function ReceivableDetailContent({ session, expireSession }: ReceivableDetailContentProps) {
  const params = useParams<{ customerId?: string | string[] }>();
  const rawCustomerId = params?.customerId;
  const customerId = (
    Array.isArray(rawCustomerId) ? (rawCustomerId[0] ?? '') : (rawCustomerId ?? '')
  ).trim();

  const [detail, setDetail] = useState<CustomerDebtDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState<PaymentFieldErrors>({});
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [invoiceTab, setInvoiceTab] = useState<'outstanding' | 'all'>('outstanding');

  const idempotencyRef = useRef('');
  const requestRef = useRef(0);
  const expireSessionRef = useRef(expireSession);

  useEffect(() => {
    expireSessionRef.current = expireSession;
  }, [expireSession]);

  const loadDetail = useCallback(
    async (mode: 'initial' | 'refresh') => {
      const requestId = ++requestRef.current;
      if (!customerId) {
        setLoading(false);
        setRefreshing(false);
        setDetail(null);
        setLoadError('ID pelanggan tidak valid.');
        return;
      }

      if (mode === 'initial') {
        setLoading(true);
        setLoadError(null);
        setRefreshError(null);
      } else {
        setRefreshing(true);
        setRefreshError(null);
      }

      try {
        const next = await adminRequest<CustomerDebtDetail>(
          session,
          `/customers/${encodeURIComponent(customerId)}/debts`,
        );
        if (requestId !== requestRef.current) return;
        setDetail(next);
        setLoadError(null);
      } catch (err) {
        if (requestId !== requestRef.current) return;
        if (isAdminAuthError(err)) {
          expireSessionRef.current();
          return;
        }
        const message =
          err instanceof Error ? err.message : 'Gagal memuat detail piutang pelanggan.';
        if (mode === 'initial') {
          setLoadError(message);
        } else {
          setRefreshError(message);
        }
      } finally {
        if (requestId === requestRef.current) {
          if (mode === 'initial') {
            setLoading(false);
          } else {
            setRefreshing(false);
          }
        }
      }
    },
    [customerId, session],
  );

  useEffect(() => {
    setDetail(null);
    setLoadError(null);
    setRefreshError(null);
    setAmountInput('');
    setMethod('CASH');
    setReference('');
    setNote('');
    setFieldErrors({});
    setPaymentError(null);
    setPaymentNotice(null);
    setInvoiceTab('outstanding');
    idempotencyRef.current = '';
  }, [customerId]);

  useEffect(() => {
    void loadDetail('initial');
    return () => {
      requestRef.current += 1;
    };
  }, [loadDetail]);

  const activeDetail =
    detail && detail.customer.id === customerId ? detail : null;

  if (!activeDetail && (loading || !loadError)) {
    return (
      <div className="space-y-4">
        <Link
          href="/admin/receivables"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5c7a5f] hover:underline"
        >
          <span aria-hidden="true">&larr;</span>
          Kembali ke Piutang
        </Link>
        <div className="rounded-2xl border border-[#e6ddc8] bg-white p-8 text-center text-sm text-[#8a8f7d] shadow-sm">
          Memuat detail piutang...
        </div>
      </div>
    );
  }

  if (!activeDetail) {
    return (
      <div className="space-y-4">
        <Link
          href="/admin/receivables"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5c7a5f] hover:underline"
        >
          <span aria-hidden="true">&larr;</span>
          Kembali ke Piutang
        </Link>
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 shadow-sm"
        >
          <p className="font-semibold">Detail piutang tidak dapat dimuat</p>
          <p className="mt-1">{loadError ?? 'Data piutang pelanggan tidak ditemukan.'}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadDetail('initial')}
              className="rounded-xl bg-[#5c7a5f] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#4c6b4f]"
            >
              Coba lagi
            </button>
            <Link
              href="/admin/receivables"
              className="rounded-xl border border-[#e6ddc8] bg-white px-4 py-2 text-sm font-semibold text-[#5c6b58] transition hover:bg-[#faf6ee]"
            >
              Kembali ke daftar piutang
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const data = activeDetail;
  const { customer, outstanding, invoices, aging } = data;
  const formBusy = submitting || refreshing || Boolean(refreshError);

  const totalBilled = invoices.reduce((total, invoice) => total + invoice.total, 0);
  const totalPaid = invoices.reduce((total, invoice) => total + invoice.paidAmount, 0);
  const payments = [...data.payments].sort(
    (a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime(),
  );
  const shownInvoices = invoiceTab === 'outstanding' ? outstanding : invoices;
  const overdueHint =
    customer.overdueAmount > 0 && (customer.overdueDays ?? 0) > 0
      ? `Terlambat ${formatOverdueDays(customer.overdueDays)}`
      : customer.overdueAmount > 0
        ? 'Ada tagihan lewat jatuh tempo'
        : 'Tidak ada keterlambatan';
  const hasPayableDebt = outstanding.length > 0 && customer.balanceDue > 0;

  const handleRefresh = () => {
    if (loading || refreshing || submitting) return;
    void loadDetail('refresh');
  };

  const handleFillFullAmount = () => {
    setAmountInput(formatPaymentAmountInput(customer.balanceDue));
    setFieldErrors({});
    setPaymentError(null);
    idempotencyRef.current = '';
  };

  const handlePaymentSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || refreshing || refreshError) return;

    const errors: PaymentFieldErrors = {};
    const amount = parsePaymentAmount(amountInput);
    if (amount === null) {
      errors.amount = 'Masukkan nominal pembayaran yang valid dan lebih besar dari nol.';
    } else if (amount > customer.balanceDue) {
      errors.amount = `Nominal melebihi sisa utang ${formatRupiah(customer.balanceDue)}.`;
    }

    const trimmedReference = reference.trim();
    if (method !== 'CASH' && !trimmedReference) {
      errors.reference = `Referensi wajib diisi untuk pembayaran ${PAYMENT_METHOD_LABELS[
        method
      ].toLowerCase()}.`;
    } else if (trimmedReference.length > 120) {
      errors.reference = 'Referensi maksimal 120 karakter.';
    }

    const trimmedNote = note.trim();
    if (trimmedNote.length > 500) {
      errors.note = 'Catatan maksimal 500 karakter.';
    }

    if (amount === null || Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setPaymentError(null);
      return;
    }

    const idempotencyKey = idempotencyRef.current || createIdempotencyKey();
    idempotencyRef.current = idempotencyKey;
    setSubmitting(true);
    setPaymentError(null);
    setPaymentNotice(null);
    setFieldErrors({});

    try {
      const result = await adminRequest<PayDebtResult>(session, '/debts/pay', {
        method: 'POST',
        body: JSON.stringify({
          customerId: customer.id,
          amount,
          method,
          reference: trimmedReference || null,
          note: trimmedNote || null,
          idempotencyKey,
        }),
      });

      idempotencyRef.current = '';
      setAmountInput('');
      setMethod('CASH');
      setReference('');
      setNote('');

      if (result?.payment) {
        const settledInvoices = Array.isArray(result.settledInvoiceNos)
          ? result.settledInvoiceNos
          : [];
        setPaymentNotice(
          settledInvoices.length > 0
            ? `Pembayaran ${formatRupiah(result.payment.amount)} berhasil dicatat. Invoice ${settledInvoices.join(', ')} lunas.`
            : `Pembayaran ${formatRupiah(result.payment.amount)} berhasil dicatat. Sisa utang ${formatRupiah(result.payment.balanceAfter)}.`,
        );
      } else {
        setPaymentNotice('Pembayaran berhasil diproses. Data piutang sedang dimuat ulang.');
      }

      await loadDetail('refresh');
    } catch (err) {
      if (isAdminAuthError(err)) {
        expireSessionRef.current();
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Gagal mencatat pembayaran. Silakan coba lagi.';
      setPaymentError(
        `${message} Kunci pembayaran dipertahankan; tekan Catat Pembayaran lagi untuk mencoba ulang.`,
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/receivables"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5c7a5f] hover:underline"
        >
          <span aria-hidden="true">&larr;</span>
          Kembali ke Piutang
        </Link>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading || refreshing || submitting}
          className="rounded-xl border border-[#e6ddc8] bg-white px-3 py-2 text-xs font-semibold text-[#5c6b58] transition hover:bg-[#faf6ee] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {refreshing ? 'Memperbarui...' : 'Muat ulang'}
        </button>
      </div>

      {refreshError && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 sm:flex-row sm:items-center sm:justify-between"
        >
          <span>{refreshError}</span>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || submitting}
            className="shrink-0 text-left font-semibold underline disabled:opacity-50"
          >
            Coba lagi
          </button>
        </div>
      )}

      <section className="rounded-2xl border border-[#e6ddc8] bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-bold tracking-tight text-[#26332a]">
                {customer.name}
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  customer.status === 'BLOCKED'
                    ? 'bg-red-100 text-red-700'
                    : 'bg-green-100 text-green-700'
                }`}
              >
                {customer.status === 'BLOCKED' ? 'Diblokir' : 'Aktif'}
              </span>
            </div>
            <dl className="mt-4 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-[#8a8f7d]">Telepon</dt>
                <dd className="mt-0.5 font-medium text-[#26332a]">{customer.phone || '-'}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#8a8f7d]">Alamat</dt>
                <dd className="mt-0.5 font-medium text-[#26332a]">
                  {customer.address?.trim() || 'Belum diisi'}
                </dd>
              </div>
            </dl>
            {customer.note && (
              <p className="mt-3 text-xs text-[#8a8f7d]">Catatan: {customer.note}</p>
            )}
          </div>

          <div className="w-full rounded-2xl border border-[#e6ddc8] bg-[#faf6ee] p-4 lg:w-72 lg:shrink-0">
            <p className="text-xs font-medium text-[#8a8f7d]">Sisa Utang</p>
            <p className="mt-1 text-3xl font-bold tracking-tight text-[#26332a]">
              {formatRupiah(customer.balanceDue)}
            </p>
            <p className="mt-1 text-xs text-[#8a8f7d]">
              {outstanding.length} invoice belum lunas
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-4 border-t border-[#e6ddc8] pt-5 sm:grid-cols-3">
          <div>
            <p className="text-xs text-[#8a8f7d]">Limit kredit</p>
            <p className="mt-1 text-sm font-semibold text-[#26332a]">
              {customer.creditLimit > 0 ? formatRupiah(customer.creditLimit) : 'Tanpa limit'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8a8f7d]">Limit tersedia</p>
            <p className="mt-1 text-sm font-semibold text-[#26332a]">
              {customer.creditLimit > 0
                ? formatRupiah(customer.availableCredit)
                : 'Tidak terbatas'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8a8f7d]">Lewat jatuh tempo</p>
            <p
              className={`mt-1 text-sm font-semibold ${
                customer.overdueAmount > 0 ? 'text-red-600' : 'text-[#26332a]'
              }`}
            >
              {customer.overdueAmount > 0 ? formatRupiah(customer.overdueAmount) : 'Tidak ada'}
            </p>
            <p className="mt-0.5 text-[11px] text-[#8a8f7d]">{overdueHint}</p>
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          label="Sisa utang"
          value={formatRupiah(customer.balanceDue)}
          hint={`${outstanding.length} invoice masih memiliki sisa tagihan`}
        />
        <SummaryCard
          label="Total tagihan"
          value={formatRupiah(totalBilled)}
          hint={`${invoices.length} invoice berjalan`}
        />
        <SummaryCard
          label="Sudah dibayar"
          value={formatRupiah(totalPaid)}
          hint="Akumulasi pembayaran invoice"
        />
        <SummaryCard
          label="Lewat jatuh tempo"
          value={formatRupiah(customer.overdueAmount)}
          hint={overdueHint}
          tone={customer.overdueAmount > 0 ? 'danger' : 'default'}
        />
      </div>

      <section
        aria-label="Umur piutang"
        className="rounded-2xl border border-[#e6ddc8] bg-white p-4 shadow-sm"
      >
        <h3 className="text-sm font-semibold text-[#26332a]">Umur Piutang</h3>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {AGING_BUCKET_ORDER.map((bucket) => {
            const value = aging[bucket];
            return (
              <div
                key={bucket}
                className={`rounded-xl border p-3 ${
                  value > 0
                    ? 'border-[#d8cfb8] bg-[#faf6ee]'
                    : 'border-[#eee6d5] bg-white'
                }`}
              >
                <p className="text-[11px] text-[#8a8f7d]">{agingBucketLabel(bucket)}</p>
                <p
                  className={`mt-1 text-sm font-semibold ${
                    value > 0 ? 'text-[#26332a]' : 'text-[#8a8f7d]'
                  }`}
                >
                  {formatRupiah(value)}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-5">
          <section className="rounded-2xl border border-[#e6ddc8] bg-white shadow-sm">
            <div className="flex flex-col gap-3 border-b border-[#e6ddc8] p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#26332a]">Daftar Invoice</h3>
                <p className="mt-0.5 text-xs text-[#8a8f7d]">
                  Lihat tagihan yang belum lunas atau seluruh invoice pelanggan.
                </p>
              </div>
              <div
                role="group"
                aria-label="Filter daftar invoice"
                className="flex shrink-0 rounded-xl bg-[#faf6ee] p-1"
              >
                <button
                  type="button"
                  aria-pressed={invoiceTab === 'outstanding'}
                  onClick={() => setInvoiceTab('outstanding')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    invoiceTab === 'outstanding'
                      ? 'bg-white text-[#3f5d43] shadow-sm'
                      : 'text-[#8a8f7d] hover:text-[#3f5d43]'
                  }`}
                >
                  Belum Lunas ({outstanding.length})
                </button>
                <button
                  type="button"
                  aria-pressed={invoiceTab === 'all'}
                  onClick={() => setInvoiceTab('all')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    invoiceTab === 'all'
                      ? 'bg-white text-[#3f5d43] shadow-sm'
                      : 'text-[#8a8f7d] hover:text-[#3f5d43]'
                  }`}
                >
                  Semua ({invoices.length})
                </button>
              </div>
            </div>

            <div className="space-y-3 p-4">
              {shownInvoices.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#e6ddc8] p-6 text-center text-sm text-[#8a8f7d]">
                  {invoiceTab === 'outstanding' && invoices.length > 0 ? (
                    <>
                      <p>Semua invoice pelanggan sudah lunas.</p>
                      <button
                        type="button"
                        onClick={() => setInvoiceTab('all')}
                        className="mt-2 text-xs font-semibold text-[#5c7a5f] underline"
                      >
                        Lihat semua invoice
                      </button>
                    </>
                  ) : (
                    <p>Belum ada invoice untuk pelanggan ini.</p>
                  )}
                </div>
              ) : (
                shownInvoices.map((invoice) => (
                  <InvoiceCard key={invoice.transactionId} invoice={invoice} />
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[#e6ddc8] bg-white shadow-sm">
            <div className="border-b border-[#e6ddc8] p-4">
              <h3 className="text-base font-semibold text-[#26332a]">Riwayat Pembayaran</h3>
              <p className="mt-0.5 text-xs text-[#8a8f7d]">
                {payments.length > 0
                  ? `${payments.length} pembayaran tercatat`
                  : 'Belum ada pembayaran yang tercatat'}
              </p>
            </div>

            {payments.length === 0 ? (
              <p className="p-6 text-center text-sm text-[#8a8f7d]">
                Pelanggan ini belum memiliki riwayat pembayaran utang.
              </p>
            ) : (
              <ul className="divide-y divide-[#eee6d5]">
                {payments.map((payment) => (
                  <li
                    key={payment.id}
                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="flex min-w-0 gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#7fa083]"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                          <span className="font-semibold text-[#26332a]">
                            {PAYMENT_METHOD_LABELS[payment.method]}
                          </span>
                          {payment.reference && (
                            <span className="text-xs text-[#5c6b58]">
                              Referensi: {payment.reference}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[#8a8f7d]">
                          {formatReceivableDateTime(payment.paidAt)}
                        </p>
                        {payment.note && (
                          <p className="mt-1 break-words text-xs text-[#5c6b58]">
                            Catatan: {payment.note}
                          </p>
                        )}
                      </div>
                    </div>
                    <p className="shrink-0 text-sm font-semibold text-[#26332a] sm:text-right">
                      {formatRupiah(payment.amount)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="min-w-0 lg:sticky lg:top-4 lg:self-start">
          <section className="rounded-2xl border border-[#e6ddc8] bg-white p-5 shadow-sm">
            <h3 className="text-base font-semibold text-[#26332a]">Catat Pembayaran</h3>
            <p className="mt-1 text-xs leading-relaxed text-[#8a8f7d]">
              Pembayaran dialokasikan otomatis ke tagihan paling lama terlebih dahulu.
            </p>

            {paymentNotice && (
              <div
                role="status"
                className="mt-4 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800"
              >
                {paymentNotice}
              </div>
            )}

            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#e6ddc8] bg-[#faf6ee] p-3">
              <span className="text-sm text-[#5c6b58]">Sisa utang</span>
              <span className="text-base font-bold text-[#26332a]">
                {formatRupiah(customer.balanceDue)}
              </span>
            </div>

            {hasPayableDebt ? (
              <form onSubmit={handlePaymentSubmit} className="mt-4" noValidate>
                <fieldset
                  disabled={formBusy}
                  className="m-0 min-w-0 space-y-4 border-0 p-0"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="payment-amount"
                        className="text-sm font-medium text-[#5c6b58]"
                      >
                        Nominal pembayaran
                      </label>
                      <button
                        type="button"
                        onClick={handleFillFullAmount}
                        disabled={formBusy}
                        className="text-xs font-semibold text-[#5c7a5f] underline disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Lunasi
                      </button>
                    </div>
                    <div className="relative mt-1">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#8a8f7d]">
                        Rp
                      </span>
                      <input
                        id="payment-amount"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        maxLength={24}
                        value={amountInput}
                        onChange={(event) => {
                          setAmountInput(event.target.value);
                          setFieldErrors({});
                          setPaymentError(null);
                          idempotencyRef.current = '';
                        }}
                        placeholder="Contoh: 50.000"
                        aria-invalid={Boolean(fieldErrors.amount)}
                        aria-describedby={
                          fieldErrors.amount ? 'payment-amount-error' : 'payment-amount-hint'
                        }
                        className={`${inputClass} pl-9`}
                      />
                    </div>
                    {fieldErrors.amount ? (
                      <p id="payment-amount-error" className="mt-1 text-xs text-red-600">
                        {fieldErrors.amount}
                      </p>
                    ) : (
                      <p id="payment-amount-hint" className="mt-1 text-xs text-[#8a8f7d]">
                        Bisa sebagian atau penuh sesuai sisa utang.
                      </p>
                    )}
                  </div>

                  <fieldset className="m-0 min-w-0 border-0 p-0">
                    <legend className="text-sm font-medium text-[#5c6b58]">
                      Metode pembayaran
                    </legend>
                    <div
                      role="group"
                      aria-label="Pilihan metode pembayaran"
                      className="mt-1 grid grid-cols-3 gap-2"
                    >
                      {PAYMENT_METHOD_OPTIONS.map((option) => {
                        const selected = method === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            aria-pressed={selected}
                            disabled={formBusy}
                            onClick={() => {
                              setMethod(option.value);
                              setFieldErrors({});
                              setPaymentError(null);
                              idempotencyRef.current = '';
                            }}
                            className={`rounded-xl border px-2 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                              selected
                                ? 'border-[#5c7a5f] bg-[#eef4ea] text-[#3f5d43]'
                                : 'border-[#e6ddc8] bg-[#faf6ee] text-[#8a8f7d] hover:border-[#cfc4ad]'
                            }`}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>

                  <div>
                    <label
                      htmlFor="payment-reference"
                      className="mb-1 block text-sm font-medium text-[#5c6b58]"
                    >
                      Referensi {method === 'CASH' ? '(opsional)' : '(wajib)'}
                    </label>
                    <input
                      id="payment-reference"
                      type="text"
                      autoComplete="off"
                      maxLength={120}
                      value={reference}
                      onChange={(event) => {
                        setReference(event.target.value);
                        setFieldErrors({});
                        setPaymentError(null);
                        idempotencyRef.current = '';
                      }}
                      placeholder={
                        method === 'CASH'
                          ? 'Contoh: nota atau keterangan'
                          : method === 'TRANSFER'
                            ? 'Nomor transfer atau nama bank'
                            : 'Kode atau ID transaksi QRIS'
                      }
                      aria-invalid={Boolean(fieldErrors.reference)}
                      aria-describedby={
                        fieldErrors.reference ? 'payment-reference-error' : undefined
                      }
                      aria-required={method !== 'CASH'}
                      className={inputClass}
                    />
                    {fieldErrors.reference && (
                      <p id="payment-reference-error" className="mt-1 text-xs text-red-600">
                        {fieldErrors.reference}
                      </p>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="payment-note"
                        className="text-sm font-medium text-[#5c6b58]"
                      >
                        Catatan (opsional)
                      </label>
                      <span className="text-[11px] text-[#8a8f7d]">{note.length}/500</span>
                    </div>
                    <textarea
                      id="payment-note"
                      rows={3}
                      maxLength={500}
                      value={note}
                      onChange={(event) => {
                        setNote(event.target.value);
                        setFieldErrors({});
                        setPaymentError(null);
                        idempotencyRef.current = '';
                      }}
                      placeholder="Tambahkan keterangan pembayaran..."
                      aria-invalid={Boolean(fieldErrors.note)}
                      aria-describedby={fieldErrors.note ? 'payment-note-error' : undefined}
                      className={`${inputClass} mt-1 resize-none`}
                    />
                    {fieldErrors.note && (
                      <p id="payment-note-error" className="mt-1 text-xs text-red-600">
                        {fieldErrors.note}
                      </p>
                    )}
                  </div>

                  {paymentError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-relaxed text-red-700"
                    >
                      {paymentError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={formBusy}
                    className="w-full rounded-xl bg-[#5c7a5f] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4c6b4f] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {submitting ? 'Menyimpan pembayaran...' : 'Catat Pembayaran'}
                  </button>
                  <p className="text-center text-[11px] leading-relaxed text-[#8a8f7d]">
                    Pembayaran akan langsung mengurangi sisa utang pelanggan.
                  </p>
                </fieldset>
              </form>
            ) : (
              <div className="mt-4 rounded-xl border border-green-200 bg-green-50 p-4">
                <p className="text-sm font-semibold text-green-800">Piutang sudah lunas</p>
                <p className="mt-1 text-xs leading-relaxed text-green-700">
                  Tidak ada tagihan yang perlu dibayar untuk pelanggan ini.
                </p>
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

export default function ReceivableDetailPage() {
  return (
    <AdminGate
      title="Detail Piutang Pelanggan"
      description="Lihat rincian tagihan, riwayat pembayaran, dan catat pembayaran piutang."
      allowedRoles={RECEIVABLE_ROLES}
    >
      {({ session, expireSession }) => (
        <ReceivableDetailContent session={session} expireSession={expireSession} />
      )}
    </AdminGate>
  );
}
