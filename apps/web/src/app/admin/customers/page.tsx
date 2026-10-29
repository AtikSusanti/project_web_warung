'use client';

import Link from 'next/link';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';

import AdminGate from '@/components/admin/AdminGate';
import {
  type AdminCustomer,
  adminRequest,
  type AdminSession,
  createEmptyCustomerForm,
  type CustomerFormState,
  customerFormToPayload,
  customerToForm,
  isAdminAuthError,
  validateCustomerForm,
} from '@/lib/admin';
import { formatRupiah } from '@/lib/pos';

type CustomersContentProps = {
  session: AdminSession;
  expireSession: (message?: string) => void;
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

const inputClass =
  'w-full rounded-xl border border-[#e6ddc8] bg-[#faf6ee] px-3 py-2 text-sm text-[#26332a] placeholder:text-[#8a8f7d] focus:border-[#5c7a5f] focus:outline-none focus:ring-2 focus:ring-[#7fa083]/30';

function CustomersContent({ session, expireSession }: CustomersContentProps) {
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<AdminCustomer | null>(null);
  const [form, setForm] = useState<CustomerFormState>(createEmptyCustomerForm);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleError = useCallback(
    (err: unknown) => {
      if (isAdminAuthError(err)) {
        expireSession();
        return;
      }
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan');
    },
    [expireSession],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const nextCustomers = await adminRequest<AdminCustomer[]>(session, '/customers');
      setCustomers(nextCustomers);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }, [handleError, session]);

  useEffect(() => {
    void load();
  }, [load]);

  const visibleCustomers = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return customers;
    return customers.filter((customer) => {
      return (
        customer.name.toLowerCase().includes(needle) ||
        customer.phone.toLowerCase().includes(needle) ||
        (customer.address ?? '').toLowerCase().includes(needle)
      );
    });
  }, [customers, query]);

  const openCreate = () => {
    setEditing(null);
    setForm(createEmptyCustomerForm());
    setFormErrors({});
    setEditorOpen(true);
  };

  const openEdit = (customer: AdminCustomer) => {
    setEditing(customer);
    setForm(customerToForm(customer));
    setFormErrors({});
    setEditorOpen(true);
  };

  const closeEditor = () => {
    if (saving) return;
    setEditorOpen(false);
    setEditing(null);
    setFormErrors({});
  };

  const updateField = <K extends keyof CustomerFormState>(key: K, value: CustomerFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setFormErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setNotice(null);
    const errors = validateCustomerForm(form);
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    const wasEditing = Boolean(editing);
    setSaving(true);
    setError(null);
    try {
      const payload = customerFormToPayload(form);
      await adminRequest<AdminCustomer>(session, editing ? `/customers/${editing.id}` : '/customers', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      setEditorOpen(false);
      setEditing(null);
      setNotice(wasEditing ? 'Pelanggan berhasil diperbarui.' : 'Pelanggan berhasil ditambahkan.');
      await load();
    } catch (err) {
      if (isAdminAuthError(err)) {
        expireSession();
      } else {
        setFormErrors({ form: err instanceof Error ? err.message : 'Gagal menyimpan pelanggan' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (customer: AdminCustomer) => {
    if (
      !window.confirm(
        `Hapus pelanggan "${customer.name}"? Data transaksi dan riwayat piutang tetap disimpan.`,
      )
    ) {
      return;
    }
    setDeletingId(customer.id);
    setNotice(null);
    setError(null);
    try {
      await adminRequest<null>(session, `/customers/${customer.id}`, { method: 'DELETE' });
      setNotice('Pelanggan berhasil dihapus.');
      await load();
    } catch (err) {
      handleError(err);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-[#8a8f7d]">
            {customers.length.toLocaleString('id-ID')} pelanggan terdaftar.
          </p>
          <p className="mt-1 text-xs text-[#8a8f7d]">
            Pelanggan dipakai untuk transaksi, piutang, dan limit kredit.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="rounded-xl bg-[#5c7a5f] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4c6b4f]"
        >
          + Tambah Pelanggan
        </button>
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

      <div className="rounded-2xl border border-[#e6ddc8] bg-white p-4 shadow-sm">
        <label htmlFor="customer-search" className="sr-only">
          Cari pelanggan
        </label>
        <input
          id="customer-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Cari nama, telepon, atau alamat..."
          className={inputClass}
        />
      </div>

      <div className="rounded-2xl border border-[#e6ddc8] bg-white shadow-sm">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#8a8f7d]">Memuat pelanggan...</div>
        ) : visibleCustomers.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#8a8f7d]">
            {customers.length === 0
              ? 'Belum ada pelanggan. Tambahkan pelanggan pertama.'
              : 'Tidak ada pelanggan yang cocok dengan pencarian.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#e6ddc8] text-xs uppercase tracking-wide text-[#8a8f7d]">
                  <th className="px-4 py-3 font-medium">Pelanggan</th>
                  <th className="px-4 py-3 font-medium">Telepon</th>
                  <th className="px-4 py-3 font-medium">Limit Kredit</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee6d5]">
                {visibleCustomers.map((customer) => (
                  <tr key={customer.id} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#26332a]">{customer.name}</p>
                      <p className="mt-0.5 max-w-xl text-xs text-[#8a8f7d]">
                        {customer.address || 'Alamat belum diisi'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-[#26332a]">{customer.phone}</td>
                    <td className="px-4 py-3 text-[#26332a]">
                      {formatRupiah(customer.creditLimit)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          customer.status === 'ACTIVE'
                            ? 'bg-green-100 text-green-700'
                            : 'bg-stone-100 text-stone-600'
                        }`}
                      >
                        {customer.status === 'ACTIVE' ? 'Aktif' : 'Diblokir'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <Link
                          href={`/admin/receivables/${customer.id}`}
                          className="rounded-lg border border-[#e6ddc8] px-3 py-1.5 text-xs font-medium text-[#5c7a5f] transition hover:bg-[#faf6ee]"
                        >
                          Piutang
                        </Link>
                        <button
                          onClick={() => openEdit(customer)}
                          className="rounded-lg border border-[#e6ddc8] px-3 py-1.5 text-xs font-medium text-[#5c7a5f] transition hover:bg-[#faf6ee]"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => void handleDelete(customer)}
                          disabled={deletingId === customer.id}
                          className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                        >
                          {deletingId === customer.id ? 'Menghapus...' : 'Hapus'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editorOpen && (
        <div
          className="fixed inset-0 z-30 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-editor-title"
        >
          <div className="my-4 w-full max-w-xl rounded-2xl border border-[#e6ddc8] bg-white shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#e6ddc8] px-5 py-4">
              <div>
                <h2 id="customer-editor-title" className="text-xl font-bold text-[#26332a]">
                  {editing ? 'Edit Pelanggan' : 'Tambah Pelanggan'}
                </h2>
                <p className="mt-1 text-sm text-[#8a8f7d]">
                  Data pelanggan dipakai untuk transaksi dan pencatatan piutang.
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditor}
                className="rounded-lg px-3 py-1 text-2xl leading-none text-[#8a8f7d] hover:bg-[#faf6ee] hover:text-[#26332a]"
                aria-label="Tutup form"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-5 px-5 py-5">
              {formErrors.form && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {formErrors.form}
                </div>
              )}

              <Field label="Nama pelanggan" htmlFor="customer-name" error={formErrors.name}>
                <input
                  id="customer-name"
                  value={form.name}
                  onChange={(event) => updateField('name', event.target.value)}
                  className={inputClass}
                  maxLength={120}
                  required
                />
              </Field>

              <Field
                label="Nomor telepon"
                htmlFor="customer-phone"
                error={formErrors.phone}
                hint="Gunakan format yang bisa dihubungi, misalnya 0812..."
              >
                <input
                  id="customer-phone"
                  value={form.phone}
                  onChange={(event) => updateField('phone', event.target.value)}
                  className={inputClass}
                  maxLength={20}
                  inputMode="tel"
                  required
                />
              </Field>

              <Field label="Alamat" htmlFor="customer-address" error={formErrors.address}>
                <textarea
                  id="customer-address"
                  value={form.address}
                  onChange={(event) => updateField('address', event.target.value)}
                  className={inputClass}
                  maxLength={500}
                  rows={3}
                />
              </Field>

              <Field
                label="Limit kredit"
                htmlFor="customer-credit-limit"
                error={formErrors.creditLimit}
                hint="Isi 0 jika pelanggan tidak diberi limit kredit."
              >
                <input
                  id="customer-credit-limit"
                  value={form.creditLimit}
                  onChange={(event) => updateField('creditLimit', event.target.value)}
                  className={inputClass}
                  inputMode="decimal"
                />
              </Field>

              <div className="flex flex-col-reverse gap-2 border-t border-[#e6ddc8] pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeEditor}
                  disabled={saving}
                  className="rounded-xl border border-[#e6ddc8] px-5 py-2.5 text-sm font-medium text-[#5c6b58] transition hover:bg-[#faf6ee] disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#5c7a5f] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4c6b4f] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Tambah Pelanggan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminCustomersPage() {
  return (
    <AdminGate title="Kelola Pelanggan" description="Kelola data pelanggan, kontak, dan limit kredit.">
      {({ session, expireSession }) => (
        <CustomersContent session={session} expireSession={expireSession} />
      )}
    </AdminGate>
  );
}
