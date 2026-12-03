# Hoki Mart

Hoki Mart adalah aplikasi web untuk membantu operasional warung dan toko kelontong. Aplikasi ini menggabungkan katalog belanja, pemesanan melalui WhatsApp, kasir (POS), pengelolaan produk dan stok, pengelolaan pelanggan, serta pencatatan piutang dalam satu sistem.

Nama tampilan toko adalah **Hoki Mart**, sedangkan nama internal package dan sebagian metadata teknis tetap menggunakan `warung` demi menjaga kompatibilitas struktur proyek yang sudah ada.

## Fitur

### Katalog dan pemesanan
- Katalog produk dengan pencarian, filter kategori, dan pengurutan berdasarkan nama atau harga.
- Halaman detail produk dengan informasi harga, stok, dan kategori.
- Keranjang belanja yang tersimpan di browser melalui `localStorage`.
- Checkout yang membuat pesanan dan menghasilkan pesan serta tautan WhatsApp untuk dikirim ke toko.

### POS dan kasir
- Login untuk admin dan kasir.
- Pencarian dan filter produk, pengaturan jumlah barang, serta penghapusan item dari keranjang.
- Perhitungan pajak dan pembulatan sesuai pengaturan toko.
- Pembayaran tunai dan opsi DP dengan sisa tagihan dicatat sebagai utang pelanggan.
- Struk transaksi, perlindungan transaksi ganda dengan idempotency key, dan pembaruan stok setelah transaksi.

### Pengelolaan admin
- Dashboard berisi ringkasan penjualan, metode pembayaran, piutang, kondisi stok, produk terlaris, dan transaksi terbaru.
- Pengelolaan produk, kategori, dan pelanggan.
- Pengelolaan stok: stok saat ini, batas minimum, riwayat pergerakan, penyesuaian stok, dan stok opname.
- Daftar piutang pelanggan dengan status jatuh tempo, limit kredit, dan pagination.

### Laporan
- Laporan penjualan per periode dengan pengelompokan dan ekspor CSV.
- Laporan HPP dan proses cutover HPP.
- Laporan laba rugi tahap awal, neraca parsial, dan ringkasan arus kas dengan ekspor CSV.

## Teknologi

| Bagian | Teknologi |
| --- | --- |
| Frontend | Next.js 15, React 19, Tailwind CSS, TanStack Query, Vitest |
| Backend | NestJS 11, Prisma 6, PostgreSQL, JWT, Swagger, Vitest |
| Shared package | TypeScript, Zod |
| Monorepo | pnpm workspace, Turborepo |
| Autentikasi | JWT access token dan refresh token dengan rotasi |
| Infrastruktur | nginx, Prometheus, dan skrip operasional di folder `infra` |
| Cache/queue | Redis opsional |

## Struktur Folder

```text
.
├─ apps/
│  ├─ api/                  Backend NestJS, Prisma schema, migrasi, dan seed
│  └─ web/                  Frontend Next.js untuk toko, POS, dan admin
├─ packages/
│  └─ shared/               Kontrak, enum, util uang, dan generator pesan WhatsApp
├─ infra/                   Konfigurasi nginx, Prometheus, dan skrip infrastruktur
├─ docs/                    ADR, runbook, dan dokumen revisi blueprint
├─ scripts/
│  └─ offline/              Skrip pendukung pengujian/operasional offline
├─ .env.example             Template konfigurasi operasional/infrastruktur
├─ Jalankan Web Warung.bat  Launcher Windows untuk backend dan frontend
├─ package.json             Script root dan dependency pengembangan
├─ pnpm-workspace.yaml      Definisi workspace pnpm
└─ turbo.json               Konfigurasi task Turborepo
```

## Persyaratan

- Node.js `>=20.11.0`
- pnpm `9.x` (proyek menggunakan `pnpm@9.15.0`)
- PostgreSQL yang sudah berjalan
- Redis hanya diperlukan jika ingin mengaktifkan fitur cache/rate limit berbasis Redis

## Instalasi

Jalankan dari folder utama proyek:

```bash
pnpm install
pnpm --filter @warung/shared build
```

Package `@warung/shared` perlu dibangun terlebih dahulu agar dapat dipakai oleh API dan frontend.

## Konfigurasi Environment

### Environment backend

Gunakan `apps/api/.env.example` sebagai acuan untuk membuat `apps/api/.env`.

Windows PowerShell:

```powershell
Copy-Item apps/api/.env.example apps/api/.env
```

Linux/macOS:

```bash
cp apps/api/.env.example apps/api/.env
```

Sesuaikan nilai berikut di `apps/api/.env`:

- `DATABASE_URL`: koneksi PostgreSQL yang digunakan Prisma.
- `JWT_SECRET`: nilai acak yang kuat, minimal 32 karakter sesuai petunjuk template.
- `SEED_ADMIN_PASSWORD` dan `SEED_CASHIER_PASSWORD`: password awal untuk proses seed.
- `PORT`: port API, default `3000`.
- `NODE_ENV`: mode aplikasi; Swagger hanya aktif di luar mode production.

Jangan menuliskan password, token, atau nilai rahasia lain ke dalam README atau file yang di-commit.

### Environment root

File `.env.example` di root berisi template konfigurasi operasional yang lebih luas, seperti PostgreSQL, Redis, storage, WhatsApp, observability, dan backup. File ini bukan pengganti `apps/api/.env` untuk menjalankan backend. Backend membaca `apps/api/.env` dan `apps/api/.env.local`.

## Persiapan Database

Pastikan PostgreSQL berjalan dan database serta user sesuai `DATABASE_URL` sudah tersedia. Template menggunakan nama user dan database `warung`; sesuaikan dengan konfigurasi lokal Anda.

Jalankan dari folder utama proyek:

```bash
pnpm db:generate
pnpm db:migrate
pnpm db:seed
```

Keterangan:

- `pnpm db:generate` membuat Prisma Client.
- `pnpm db:migrate` menjalankan migrasi database pada lingkungan pengembangan.
- `pnpm db:seed` mengisi data awal.
- Untuk deployment, gunakan `pnpm db:deploy`.

## Menjalankan Aplikasi

### Menggunakan launcher Windows

Jalankan `Jalankan Web Warung.bat`. Launcher akan:

- Menjalankan backend dari `apps/api`.
- Menjalankan frontend Next.js pada port `3002`.
- Membuka `http://localhost:3002` setelah server siap.

### Melalui terminal

Jalankan backend dan frontend di dua terminal terpisah dari folder utama proyek.

Terminal 1, backend:

```bash
pnpm --filter @warung/api start:dev
```

Terminal 2, frontend:

```bash
pnpm --filter @warung/web dev -- --port 3002
```

Catatan: `pnpm dev` menjalankan seluruh workspace. Next.js secara default memakai port `3000`, sehingga dapat bentrok dengan API yang juga memakai port `3000`. Gunakan launcher atau dua perintah terminal di atas untuk menghindari konflik.

## Alamat Akses

| Layanan | Alamat |
| --- | --- |
| Frontend | `http://localhost:3002` |
| API | `http://localhost:3000/api/v1` |
| Health check API | `http://localhost:3000/api/v1/health` |
| Swagger | `http://localhost:3000/api/docs` |

Swagger hanya tersedia saat `NODE_ENV` bukan `production`.

Base URL API pada frontend saat ini diatur di `apps/web/src/lib/pos.ts` melalui konstanta `API_BASE`. Jika port API diubah, sesuaikan konstanta tersebut.

## Akun Awal dan Data Seed

Setelah `pnpm db:seed` berhasil, tersedia dua akun awal:

| Username | Role | Akses |
| --- | --- | --- |
| `admin` | `ADMIN` | Login admin di `/admin` |
| `kasir` | `CASHIER` | Login kasir di `/pos` |

Password akun diambil dari `SEED_ADMIN_PASSWORD` dan `SEED_CASHIER_PASSWORD` di `apps/api/.env`. Password tidak disimpan atau ditampilkan di README.

Seed juga membuat data contoh berupa 5 kategori dan 15 produk. Proses seed bersifat idempotent sehingga aman dijalankan berulang.

## Perintah Pengembangan

Jalankan perintah berikut dari folder utama proyek:

| Perintah | Fungsi |
| --- | --- |
| `pnpm build` | Build seluruh package |
| `pnpm lint` | Menjalankan lint seluruh workspace |
| `pnpm typecheck` | Memeriksa tipe TypeScript |
| `pnpm test` | Menjalankan unit test |
| `pnpm verify` | Format check, lint, typecheck, dan test |
| `pnpm format` | Memformat file dengan Prettier |
| `pnpm db:generate` | Generate Prisma Client |
| `pnpm db:migrate` | Menjalankan migrasi pengembangan |
| `pnpm db:deploy` | Menjalankan migrasi untuk deployment |
| `pnpm db:seed` | Mengisi data awal |
| `pnpm db:studio` | Membuka Prisma Studio |
| `pnpm db:reset` | Mereset database dan menjalankan ulang migrasi |
| `pnpm test:offline` | Menjalankan skrip pengujian offline |

## Keterbatasan

- Laporan laba rugi, neraca, dan arus kas masih dalam tahap pengembangan dan belum menjadi laporan akuntansi lengkap.
- Halaman pengelolaan order di admin belum tersedia; pembuatan order dilakukan melalui checkout dan pengelolaan lanjutan tersedia melalui API.
- Upload gambar produk langsung belum tersedia; form produk menggunakan URL gambar.
- Dukungan offline PWA belum sepenuhnya tersedia.
- Halaman detail piutang dan laporan umur piutang belum tersedia di UI; ringkasan piutang dan endpoint API terkait sudah tersedia.
