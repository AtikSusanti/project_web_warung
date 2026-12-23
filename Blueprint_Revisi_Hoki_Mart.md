# BLUEPRINT REVISI APLIKASI WEB WARUNG HOKI MART

## Dokumen Arsitektur dan Rancangan Implementasi Versi 2.1

| Atribut | Keterangan |
|---|---|
| Judul | Blueprint Revisi Aplikasi Web Warung Hoki Mart |
| Versi | 2.1 |
| Tanggal | 23 Desember 2026 |
| Jenis aplikasi | Aplikasi web terintegrasi: katalog publik, pemesanan melalui tautan WhatsApp, POS, dan pengelolaan piutang |
| Domain | Retail / warung / toko kebutuhan harian |
| Basis dokumen | Implementasi lokal pada repositori `Project Web Warung` dan peninjauan arsitektur terhadap `Blueprint_Aplikasi_Web_Warung.md` versi 1.0 |
| Identitas penyusun | Mengikuti dokumen sumber; disamarkan untuk publikasi |
| Sifat dokumen | Revisi berbasis implementasi aktual (*as-built*), bukan sekadar rencana konseptual |

> Catatan ruang lingkup: dokumen ini menggambarkan kondisi aplikasi yang benar-benar ada di repositori per tanggal revisi. Fitur yang telah dihapus atau belum diterapkan tidak boleh ditulis sebagai fitur aktif. Dokumen ini tidak menambahkan rencana fitur baru di luar perbaikan yang disepakati.

## Daftar Isi

1. Pendahuluan
2. Konteks Bisnis dan Kebutuhan
3. Technology Stack dan Struktur Repositori
4. Arsitektur Tingkat Tinggi
5. Dekomposisi Modul dan Fitur
6. Arsitektur Data
7. Diagram UML dan Alur Sistem
8. Rancangan API
9. Strategi PWA
10. Keamanan dan Kepatuhan
11. Deployment dan DevOps
12. Roadmap dan Rekomendasi
13. Matriks Perubahan dan Ketertelusuran
14. Lampiran Verifikasi

## Ringkasan Perubahan terhadap Blueprint Versi 1.0

| Aspek | Blueprint 1.0 | Blueprint Revisi 2.1 |
|---|---|---|
| Pendekatan | Sebagian besar rencana (*to-be*) | Revisi berbasis pemeriksaan implementasi lokal (*as-built*) |
| Frontend | Next.js 14, shadcn/ui, Zustand, TanStack Query, React Hook Form, Recharts, jsPDF | Next.js 15.1, React 19, TypeScript, Tailwind CSS, komponen lokal, React Context/reducer, pemanggilan `fetch`, kontrak Zod bersama |
| Backend | NestJS 10, Redis 7, BullMQ | NestJS 11, Prisma 6, PostgreSQL; Redis dan BullMQ tidak digunakan oleh aplikasi |
| Katalog dan produk | Satu endpoint katalog publik | `GET /products` dan `/products/:id` publik terfilter dengan proyeksi aman; `GET /products/manage` khusus admin; `GET /products/pos` untuk admin/kasir |
| Order | Item JSONB | `POST /orders` publik; endpoint daftar/detail/status/konversi untuk admin/kasir; query `deletedAt` yang tidak ada di skema sudah diperbaiki tanpa migrasi |
| PWA | Service worker, Workbox, offline mode | Manifest dan metadata tersedia, tetapi belum ada service worker dan mode offline tidak termasuk ruang lingkup |
| WhatsApp | Deep link dan rencana WhatsApp Business API | Deep link `wa.me` aktif; pengiriman pesan otomatis dan pengingat tidak termasuk ruang lingkup |
| Pembayaran | Rencana Midtrans/Xendit dan QRIS | Tidak ada integrasi gateway; POS hanya UI tunai dan utang; pencatatan manual metode QRIS hanya ada pada pembayaran piutang |
| Akuntansi | Laporan SAK EMKM, laba rugi, arus kas, neraca | Fitur laporan tersebut dihapus dari implementasi aktif; HPP tetap ada hanya sebagai proses internal untuk snapshot biaya dan nilai persediaan |
| Laporan aktif | Dashboard dan beberapa laporan | Hanya `GET /reports/dashboard` sebagai ringkasan operasional |
| Storage gambar | MinIO/Cloudflare R2 | Penyimpanan lokal `uploads/products`; pemeriksaan MIME, ukuran, dan signature file |
| Deployment | Docker, reverse proxy, CI/CD, backup | Belum tersedia sebagai artefak layanan; blueprint memisahkan kondisi lokal dan target produksi |

---

## 1. Pendahuluan

### 1.1 Latar Belakang

Hoki Mart adalah warung/toko kebutuhan harian yang melayani pembelian langsung di toko sekaligus pembelian melalui katalog digital. Skala usaha warung sering menghadapi persoalan sederhana yang berdampak langsung pada kas dan persediaan: stok pada catatan berbeda dengan stok fisik, harga berubah tanpa diketahui kasir, utang pelanggan dicatat tidak konsisten, serta pesan pesanan melalui WhatsApp tidak tercatat sebagai transaksi yang dapat ditelusuri.

Aplikasi Web Warung Hoki Mart menjawab persoalan tersebut melalui satu sistem terintegrasi yang mencakup tiga jalur utama:

1. **Katalog publik** untuk melihat produk, mencari dan menyaring katalog, memasukkan barang ke keranjang, lalu membuat pesanan melalui tautan WhatsApp.
2. **POS (Point of Sale)** untuk mencatat transaksi kasir dengan perhitungan harga, pajak, pembulatan, tunai, kembalian, DP, dan utang di sisi server.
3. **Pengelolaan toko dan piutang** untuk mengelola produk, kategori, gambar, pelanggan, stok, mutasi stok, piutang, dan dashboard operasional.

Implementasi menggunakan monorepo yang memisahkan backend REST, frontend web, dan paket kontrak bersama. Pemisahan tersebut dipilih agar aturan uang, perhitungan keranjang, enum, dan pesan WhatsApp tidak diduplikasi antara server dan klien.

### 1.2 Permasalahan yang Diselesaikan

| Masalah | Solusi Implementasi |
|---|---|
| Stok fisik tidak sinkron dengan catatan | Buku besar mutasi stok *append-only* dan kolom `stockQty` sebagai cache yang diperbarui secara atomik |
| Perhitungan total tidak konsisten | Perhitungan pajak, diskon, dan pembulatan dipusatkan di paket `@warung/shared` dan diverifikasi ulang di server |
| Transaksi ganda akibat klik ulang/koneksi putus | Kunci idempotensi 24 jam untuk transaksi, pembayaran utang, dan konversi order |
| Harga berubah saat kasir sedang melayani | Pemeriksaan ulang harga sebelum bayar dan penanganan konflik `TOTAL_MISMATCH` |
| Utang tidak memiliki rincian pembayaran | Entitas `DebtPayment`, `PaymentAllocation`, dan alokasi FIFO ke invoice |
| Pesanan pelanggan tidak tercatat | Order tersimpan beserta item, snapshot harga, snapshot HPP, dan pesan WhatsApp yang dibuat |
| Akses kasir terlalu luas | Pemisahan peran `ADMIN` dan `CASHIER` pada API, gerbang UI admin, dan navigasi berbasis peran |
| Perubahan stok tidak dapat diaudit | Setiap perubahan tercatat di `stock_movements` dan log audit |

### 1.3 Tujuan Revisi Dokumen

1. Menyusun deskripsi arsitektur dan fitur yang sesuai dengan kode, basis data, dan antarmuka aktual.
2. Menghapus klaim usang blueprint versi 1.0 yang tidak lagi berlaku, khususnya laporan akuntansi formal, Redis/BullMQ, dan PWA offline.
3. Menetapkan batas tegas antara fitur **aktif**, fitur **dihapus**, fitur **tidak tersedia**, dan fitur **hanya tersedia di API**.
4. Mendokumentasikan aturan bisnis penting, model data, kontrak API, keamanan, dan batasan implementasi.
5. Menjadi dasar pengujian, pemeliharaan, dan pengembangan lanjutan tanpa mengurangi prinsip rekayasa yang sudah diterapkan.

### 1.4 Ruang Lingkup Implementasi Aktif

**Termasuk dalam ruang lingkup:**

- Katalog publik: daftar produk, pencarian, filter kategori dan urutan di sisi klien, detail produk, keranjang.
- Checkout publik: pengisian nama, nomor telepon, catatan, pembuatan order, tampilan tautan WhatsApp.
- POS: login petugas, pemilihan produk, keranjang, pelanggan, diskon bawaan mesin perhitungan (tidak diekspos pada layar POS), pajak, pembulatan, tunai, DP/utang, validasi ulang harga, struk, idempotensi.
- Administrasi: dashboard, produk dan gambar produk, kategori, pelanggan, stok, opname, riwayat mutasi, piutang dan pembayarannya.
- Autentikasi JWT dengan refresh token berotasi dan RBAC.
- Proses internal HPP rata-rata tertimbang dan cutover biaya persediaan melalui API.
- Backend pendukung: pengguna, pengaturan, audit, pembuatan dan pengelolaan order, laporan umur piutang, health check.

**Tidak termasuk dalam ruang lingkup implementasi:**

- Laporan keuangan formal: laba rugi, arus kas, neraca, buku besar, jurnal umum, dan HPP sebagai laporan tersendiri.
- Integrasi payment gateway dan verifikasi pembayaran otomatis; pencatatan manual metode transfer/QRIS pada piutang tetap tersedia.
- Pengiriman pesan otomatis dan pengingat jatuh tempo melalui WhatsApp Business Cloud API; aplikasi hanya menghasilkan tautan `wa.me`.
- Shift kasir dan rekonsiliasi kas laci.
- PWA offline, service worker, sinkronisasi latar belakang, dan antrean transaksi luring.
- Multi-cabang, multi-gudang, serta manajemen pemasok/pembelian berbasis purchase order.
- Notifikasi push, email transaksional, dan analitik web.

### 1.5 Prinsip Perancangan

1. **Server sebagai sumber kebenaran**: harga, stok, pajak, pembulatan, status pembayaran, dan alokasi utang ditentukan atau diverifikasi ulang oleh backend.
2. **Uang tidak memakai floating point di lapisan domain**: perhitungan memakai integer sen pada paket bersama; database memakai tipe `DECIMAL`.
3. **Persediaan berbasis mutasi**: `stock_movements` adalah catatan peristiwa; `products.stockQty` adalah cache yang dijaga dengan pembaruan bersyarat.
4. **Transaksi ACID**: pembuatan transaksi, order, pembayaran utang, opname, dan cutover dibungkus transaksi database.
5. **Idempotensi eksplisit**: operasi keuangan menerima kunci idempotensi dan menyimpan respons pertama.
6. **Kontrak bersama**: enum, skema validasi, fungsi uang, perhitungan keranjang, dan generator pesan WhatsApp berada di `@warung/shared`.
7. **Least privilege**: endpoint sensitif dibatasi peran; endpoint publik dibatasi pada katalog dan pembuatan order.
8. **Auditabilitas**: perubahan data penting, stok, transaksi, status order, dan pembayaran utang menulis jejak audit.

### 1.6 Metodologi dan Legenda Status

Dokumen disusun melalui peninjauan statis terhadap artefak berikut: struktur folder, `package.json`, skema Prisma, migrasi SQL, controller dan service NestJS, halaman dan pustaka frontend, konfigurasi Next.js, manifest PWA, serta hasil verifikasi typecheck dan pengujian yang telah tersedia.

Legenda status yang digunakan pada seluruh dokumen:

| Status | Makna |
|---|---|
| **Aktif (UI + API)** | Fitur dapat digunakan melalui antarmuka web dan didukung endpoint backend |
| **Aktif (API saja)** | Endpoint tersedia dan dirutekan, tetapi belum ada halaman web khusus |
| **Internal** | Berjalan di belakang layar untuk mendukung fitur lain dan tidak memiliki layar laporan tersendiri |
| **Dihapus** | Pernah direncanakan atau tersedia, tetapi telah dikeluarkan dari kode aktif |
| **Tidak tersedia** | Tidak diimplementasikan dan tidak termasuk ruang lingkup revisi ini |
| **Belum terverifikasi** | Kode tersedia secara statis, tetapi integrasi ujung-ke-ujung belum diuji |

---

## 2. Konteks Bisnis dan Kebutuhan

### 2.1 Profil dan Tujuan Bisnis

Hoki Mart beroperasi sebagai toko kebutuhan harian dengan karakteristik transaksi bernilai kecil hingga sedang, frekuensi tinggi, dan sebagian pelanggan melakukan pembelian kredit. Tujuan bisnis yang didukung aplikasi adalah:

| Tujuan Bisnis | Dukungan Sistem | Indikator Operasional |
|---|---|---|
| Memperluas jangkauan penjualan | Katalog publik dan tautan pesanan WhatsApp | Jumlah produk tampil, jumlah order dibuat |
| Mempercepat layanan kasir | POS dengan pencarian produk, validasi stok, dan hitung total otomatis | Waktu penyelesaian transaksi, jumlah transaksi harian |
| Menjaga akurasi persediaan | Mutasi stok, penyesuaian, opname, dan pengurangan saat penjualan | Selisih opname, jumlah stok menipis/habis |
| Mengendalikan piutang | Batas kredit, status pelanggan, umur piutang, pembayaran sebagian | Total piutang, piutang jatuh tempo, umur piutang |
| Menyediakan informasi operasional | Dashboard penjualan, piutang, persediaan, transaksi terbaru | Penjualan hari ini/bulan ini, rata-rata transaksi, produk terlaris |
| Menjaga ketertelusuran | Audit log, riwayat mutasi, idempotensi, snapshot transaksi | Kelengkapan jejak perubahan dan transaksi |

### 2.2 Aktor dan Tanggung Jawab

| Aktor | Autentikasi | Tanggung Jawab Utama | Akses Sistem |
|---|---|---|---|
| Pelanggan | Tidak login | Melihat katalog, memasukkan keranjang, checkout, membuka WhatsApp | Endpoint publik katalog dan pembuatan order; halaman publik |
| Kasir | Login `CASHIER` | Melayani POS, memilih pelanggan, mencatat tunai/utang, melihat dan menerima pembayaran piutang, menambah pelanggan melalui API/UI yang diizinkan | POS, piutang; API pelanggan dan transaksi; API order |
| Admin/Owner | Login `ADMIN` | Mengelola produk, kategori, pelanggan, stok, pengguna, pengaturan, memantau dashboard, piutang, dan audit | Seluruh halaman admin; seluruh endpoint kecuali yang publik |
| Sistem | Tidak berlaku | Menghitung total, memvalidasi stok, menulis mutasi, menghasilkan nomor dokumen, membuat pesan WhatsApp, mencatat audit | Komponen internal API |

Catatan: halaman web khusus untuk manajemen pengguna, pengaturan, daftar order, dan audit belum disediakan; kemampuan tersebut hanya ada pada API. Aging piutang tersedia di halaman detail piutang, meskipun halaman laporan aging khusus telah dihapus.

### 2.3 Proses Bisnis Utama

#### 2.3.1 Pembelian melalui Katalog dan WhatsApp

1. Pelanggan membuka halaman beranda/katalog dan melihat produk yang dikembalikan API.
2. Pelanggan mencari berdasarkan nama, menyaring kategori, dan mengurutkan berdasarkan nama atau harga.
3. Pelanggan menambahkan produk ke keranjang; jumlah dibatasi oleh stok yang diketahui klien.
4. Keranjang disimpan di `localStorage` dan dapat diubah atau dikosongkan.
5. Pada halaman checkout, pelanggan mengisi nama, nomor telepon, dan catatan opsional.
6. Frontend mengirim `POST /orders`. Server memvalidasi produk aktif/publik, jumlah, dan stok; menghitung subtotal berdasarkan harga jual; mengambil pengaturan nomor WhatsApp penjual; kemudian menyimpan order, item, dan mutasi stok `SALE` dalam satu transaksi.
7. Server mengembalikan order beserta pesan dan URL `wa.me`. Pelanggan membuka WhatsApp untuk mengirim pesan yang telah terisi, lalu keranjang dikosongkan.
8. Status order secara konseptual dapat dilanjutkan melalui API (`PENDING_WA`, `WA_SENT`, `CONFIRMED`, `CANCELLED`, `CONVERTED`), tetapi belum ada antarmuka admin untuk alur tersebut.

#### 2.3.2 Transaksi POS

1. Petugas login melalui halaman `/pos` menggunakan akun admin atau kasir.
2. POS memuat produk, pengaturan toko, dan pelanggan.
3. Petugas mencari produk, memasukkan ke keranjang, dan menentukan jumlah.
4. Bila transaksi memakai utang, petugas memilih pelanggan aktif dan dapat melihat sisa piutang serta status blokir.
5. Petugas memasukkan nominal tunai dan/atau mengaktifkan opsi utang/DP.
6. Sebelum mengirim transaksi, frontend memuat ulang produk dan pengaturan untuk mendeteksi perubahan harga atau total.
7. Server memvalidasi ulang seluruh input, menghitung pajak dan pembulatan, memeriksa stok, batas kredit, status pelanggan, kewajiban diskon, serta kesesuaian pembayaran.
8. Server menyimpan transaksi, item, pembayaran, mutasi stok, audit, dan respons idempotensi. Frontend menampilkan struk dan mengosongkan keranjang.

#### 2.3.3 Pembayaran Piutang

1. Petugas membuka daftar piutang, mencari pelanggan, lalu membuka halaman detail pelanggan.
2. Detail menampilkan ringkasan saldo, status piutang, aging per invoice, rincian transaksi, dan riwayat pembayaran.
3. Petugas memasukkan nominal pembayaran, metode (tunai, transfer, atau QRIS manual), referensi untuk non-tunai, dan catatan.
4. Frontend membuat kunci idempotensi. Server mengunci data pelanggan dan transaksi terbuka, memvalidasi nominal agar tidak melebihi saldo, lalu mengalokasikan pembayaran.
5. Tanpa alokasi eksplisit, pembayaran dialokasikan dari invoice tertua. Alokasi eksplisit dapat dikirim melalui API asalkan jumlahnya sama dengan nominal pembayaran.
6. Server membuat `debt_payments`, `payment_allocations`, memperbarui `transactions.outstanding_amount`, `payment_status`, `paid_total`, menambah `transaction_payments`, dan menulis audit.

#### 2.3.4 Pengelolaan Persediaan

1. Admin menambah produk dengan stok awal. Stok awal tidak ditulis langsung, melainkan melalui mutasi `ADJUSTMENT_IN`.
2. Perubahan stok melalui form produk juga menghasilkan mutasi `ADJUSTMENT_IN` atau `ADJUSTMENT_OUT`.
3. Penjualan mengurangi stok melalui mutasi `SALE`; pembatalan order yang memenuhi syarat mengembalikan stok melalui `RETURN`.
4. Stok opname membandingkan jumlah fisik dengan sistem dan menulis mutasi `OPNAME` hanya untuk selisih.
5. Pembelian melalui penyesuaian stok mencatat `PURCHASE`, memperbarui harga beli, dan apabila costing aktif memperbarui HPP rata-rata.

### 2.4 Kebutuhan Fungsional

| Kode | Kebutuhan Fungsional | Implementasi | Status |
|---|---|---|---|
| FR-01 | Pengguna publik melihat daftar produk | Halaman `/` dan `/products`; `GET /products` terfilter aktif/publik dan proyeksi aman | Aktif (UI + API) |
| FR-02 | Pengguna mencari, menyaring, dan mengurutkan katalog | Filter dan sort dilakukan di klien atas data katalog | Aktif (UI + API) |
| FR-03 | Pengguna melihat detail produk | Halaman `/products/[id]`; `GET /products/:id` terfilter aktif/publik dan proyeksi aman | Aktif (UI + API) |
| FR-04 | Pengguna mengelola keranjang | Context/reducer React, persistensi `localStorage`, halaman `/cart`, drawer keranjang | Aktif (UI) |
| FR-05 | Pengguna membuat order dan menghubungi penjual via WhatsApp | Halaman `/checkout`; `POST /orders`; pesan dan URL WhatsApp | Aktif (UI + API) |
| FR-06 | Petugas mengelola status dan konversi order | `GET/PATCH/POST` pada `/orders` | Aktif (API saja); query `deletedAt` sudah diperbaiki dan unit test lulus; belum ada UI dan uji E2E live |
| FR-07 | Pengguna terautentikasi login dan memperoleh token | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/logout-all` | Aktif (API); halaman login terintegrasi di `/admin` dan `/pos`; refresh/logout server belum dipanggil UI |
| FR-08 | Sistem membatasi akses berdasarkan peran | JWT global guard, `@Roles`, gerbang admin, navigasi peran | Aktif |
| FR-09 | Admin melihat dashboard operasional | Halaman `/admin`; `GET /reports/dashboard` | Aktif (UI + API) |
| FR-10 | Admin mengelola produk dan gambar | Halaman `/admin/products`; `GET /products/manage`; CRUD `/products`; unggah/hapus gambar | Aktif (UI + API) |
| FR-11 | Admin mengelola kategori | Halaman `/admin/categories`; CRUD `/categories` | Aktif (UI + API) |
| FR-12 | Admin mengelola pelanggan dan limit kredit | Halaman `/admin/customers`; `/customers` | Aktif (UI + API); pembuatan dan pencarian pelanggan oleh kasir juga diizinkan backend |
| FR-13 | Petugas memproses POS | Halaman `/pos`; `POST /transactions`; `GET /products/pos`, `/customers`, `/settings` | Aktif (UI + API); POS memakai Bearer token dan menangani sesi kedaluwarsa |
| FR-14 | Sistem menangani tunai, kembalian, DP, dan utang | Mesin perhitungan bersama, validasi pembayaran, batas kredit, 30 hari jatuh tempo bawaan | Aktif |
| FR-15 | Petugas melihat daftar dan detail piutang | Halaman `/admin/receivables` dan `/admin/receivables/[customerId]` | Aktif (UI + API) |
| FR-16 | Petugas menerima pembayaran piutang sebagian atau penuh | `POST /debts/pay` dengan idempotensi dan alokasi | Aktif (UI + API) |
| FR-17 | Admin melihat umur piutang | `GET /debts/aging`; panel umur piutang di `/admin/receivables/[customerId]` | Aktif (UI detail piutang + API aging ADMIN); halaman aging khusus dihapus |
| FR-18 | Admin mengelola stok | Halaman `/admin/stock`; `GET /products/manage`; `GET /stock/movements`, `POST /stock/adjustments`, `POST /stock/opname` | Aktif (UI + API) |
| FR-19 | Sistem menghitung HPP rata-rata dan cutover biaya | `StockService`; endpoint `/stock/cutover`, `/stock/cutover/status`, `/stock/cutover/activate`; snapshot `hpp_unit_cost` | Internal; endpoint cutover aktif di API, tanpa halaman khusus |
| FR-20 | Admin mengelola pengguna | CRUD `/users` | Aktif (API saja, ADMIN); tanpa halaman web |
| FR-21 | Admin mengubah pengaturan toko | `GET /settings`, `PATCH /settings` | Aktif (API saja untuk ubah); POS membaca pengaturan |
| FR-22 | Admin meninjau log audit | `GET /audit` | Aktif (API saja, ADMIN) |
| FR-23 | Sistem menyediakan health check | `GET /health` | Aktif (API) |
| FR-24 | Aplikasi dapat dipasang sebagai PWA | Manifest dan metadata tersedia | Sebagian; nama/ikon manifest belum sesuai dan service worker tidak ada |
| FR-25 | Shift kasir dan rekonsiliasi kas | Tabel `shifts` ada di skema, tidak ada modul/controller/UI | Tidak tersedia; di luar ruang lingkup |
| FR-26 | Laporan laba rugi, arus kas, neraca, dan HPP | Endpoint dan halaman telah dihapus | Dihapus dari ruang lingkup aktif |

### 2.5 Kebutuhan Non-Fungsional

| Kode | Aspek | Target/Keharusan | Kondisi Implementasi | Status |
|---|---|---|---|---|
| NFR-01 | Integritas transaksi | Operasi keuangan atomik dan konsisten | Transaksi Prisma, `SELECT FOR UPDATE`, advisory lock idempotensi, update stok bersyarat | Terpenuhi pada jalur utama |
| NFR-02 | Pencegahan duplikasi | Klik ulang atau retry tidak menggandakan transaksi | Tabel `idempotency_keys`, hash payload, penolakan konflik | Terpenuhi |
| NFR-03 | Konsistensi perhitungan | Server menghitung ulang total dan menolak selisih | `calculateCart`, `settlePayments`, `expectedTotal` | Terpenuhi |
| NFR-04 | Keamanan autentikasi | Token akses singkat, refresh dapat dicabut dan berotasi | JWT 15 menit (bawaan), refresh 30 hari (bawaan), hash token SHA-256, keluarga token | Terpenuhi di backend; UI belum memakai refresh otomatis |
| NFR-05 | Otorisasi | Pemisahan hak admin, kasir, dan publik | Global JWT/Roles guard, pengecekan peran UI | Terpenuhi dengan catatan pengujian endpoint |
| NFR-06 | Validasi masukan | Masukan tidak valid ditolak | `ValidationPipe` global dan Zod pada kontrak tertentu | Sebagian; beberapa endpoint menerima `any`/objek longgar |
| NFR-07 | Kinerja | Respons interaktif pada jaringan lokal | Indeks dan paginasi tersedia | Belum ada pengukuran beban/p95 |
| NFR-08 | Ketersediaan | Operasional pada jam buka toko | Satu proses API dan satu database; belum ada HA | Target produksi, belum diimplementasikan |
| NFR-09 | Auditabilitas | Perubahan data dan uang dapat ditelusuri | `audit_logs`, mutasi stok, snapshot transaksi | Terpenuhi pada jalur yang dirancang; audit API belum berpaginasi |
| NFR-10 | Usabilitas | Antarmuka berbahasa Indonesia dan responsif | Tailwind CSS, label, fokus, pesan kesalahan | Baik secara implementasi; belum ada uji pengguna formal |
| NFR-11 | Aksesibilitas | Navigasi dan form dapat digunakan pembaca layar | Label, `aria-label`, `aria-current`, tombol semantik | Belum diaudit menyeluruh |
| NFR-12 | Kompatibilitas | Berjalan pada browser modern | Next.js 15/React 19; JavaScript klien diaktifkan | Diasumsikan; belum ada matriks browser |
| NFR-13 | Kemampuan luring | Aplikasi tetap berfungsi tanpa internet | Belum ada service worker atau cache aplikasi | Tidak tersedia; di luar ruang lingkup |
| NFR-14 | Observabilitas | Kesalahan dan kesehatan sistem terpantau | Logger NestJS, `/health` statis; Sentry/metrik belum terintegrasi | Sebagian |
| NFR-15 | Pemeliharaan | Tipe ketat dan kontrak bersama | TypeScript `strict`, Turborepo, Vitest, paket shared | Terpenuhi |
| NFR-16 | Portabilitas data | Backup dan pemulihan dapat diuji | Belum ada skrip backup operasional di repositori | Target produksi |

### 2.6 Keputusan Ruang Lingkup dan Penundaan

| Fitur | Keputusan Revisi | Alasan dan Dampak |
|---|---|---|
| Laporan SAK EMKM, laba rugi, arus kas, neraca, laporan HPP | Dihapus dari fitur aktif | Implementasi telah dibersihkan; dashboard tetap tersedia untuk ringkasan operasional |
| HPP rata-rata dan cutover | Dipertahankan sebagai proses internal | Diperlukan snapshots biaya, nilai persediaan, dan migrasi biaya; bukan laporan formal |
| WhatsApp deep link | Aktif | Pesan dibuat server, dibuka pelanggan melalui tautan; bukan pengiriman otomatis |
| Pencatatan transfer/QRIS manual | Aktif pada pembayaran piutang | Hanya nilai metode dan referensi yang dicatat; tidak ada integrasi bank/gateway |
| Diskon transaksi | Sebagian di backend | API dan mesin hitung mendukung diskon per baris/transaksi, tetapi layar POS tidak menyediakan input diskon |
| Laporan aging piutang | API + panel detail piutang | Halaman aging khusus dihapus; endpoint aging admin tetap ada; panel umur piutang tersedia di detail piutang dan dashboard memuat agregat |
| Gateways pembayaran, pengiriman pesan otomatis/pengingat, shift kasir, PWA offline/outbox, multi-cabang | Tidak termasuk ruang lingkup | Tidak diimplementasikan dan tidak dijadwalkan dalam revisi ini |

---

## 3. Technology Stack dan Struktur Repositori

### 3.1 Stack Teknologi Aktual

| Lapisan | Teknologi | Versi/Keterangan | Peran dalam Implementasi |
|---|---|---|---|
| Runtime | Node.js | `>=20.11` | Menjalankan API, frontend, skrip Prisma, dan pengujian |
| Manajer paket | pnpm | `9.15` | Workspace monorepo dan resolusi dependensi |
| Orkestrasi tugas | Turborepo | Konfigurasi `turbo.json` | Cache dan urutan tugas build, typecheck, test |
| Bahasa | TypeScript | Mode ketat pada paket aplikasi | Bahasa tunggal frontend, backend, dan kontrak bersama |
| Frontend | Next.js App Router | `15.1` | Routing, rendering halaman, rewrite unggahan, konfigurasi build standalone |
| UI runtime | React | `19` | Komponen interaktif, context, reducer, form terkontrol |
| Styling | Tailwind CSS | Utility-first | Tata letak responsif dan gaya komponen lokal |
| Klien HTTP | `fetch` API | Bawaan browser | Komunikasi langsung ke REST API |
| State klien | React Context/reducer + `localStorage` | Implementasi lokal | Keranjang belanja dan sesi admin/POS |
| Backend | NestJS | `11` | Controller REST, modul domain, guard, pipe, filter, interceptor |
| ORM | Prisma | `6.1` | Skema, migrasi SQL, query terketik, transaksi interaktif |
| Database | PostgreSQL | Melalui `DATABASE_URL` | Penyimpanan data transaksional |
| Validasi | `class-validator` global dan Zod | Paket `@warung/shared` | Validasi DTO dan kontrak bersama |
| Autentikasi | JWT access token, refresh token opaque, Passport | Guard global | Login, otorisasi peran, rotasi refresh |
| Hashing | Argon2id; scrypt kompatibilitas; SHA-256 | Layanan password/token | Hash password baru, verifikasi hash lama, simpan digest refresh token |
| Dokumentasi API | Swagger/OpenAPI | `/api/docs`, hanya non-production | Eksplorasi dan pengujian kontrak API |
| Keamanan HTTP | Helmet | Middleware | Header keamanan dasar |
| Unggah berkas | Multer memory storage + penyimpanan lokal | Maksimum 5 MB | Validasi dan penulisan gambar produk ke `uploads/products` |
| Pengujian | Vitest | Unit/konfigurasi tersedia | Test API, web, dan shared |
| Kualitas tipe | `tsc --noEmit` | Skrip typecheck | Pemeriksaan tipe tiap workspace |

Catatan versi: angka versi di atas menunjukkan major/minor yang terverifikasi dari manifes proyek. Versi patch dapat berubah seiring pembaruan kunci dependensi.

### 3.2 Teknologi yang Tidak Menjadi Bagian Arsitektur Aktif

| Teknologi/pola | Status | Penjelasan |
|---|---|---|
| Redis, BullMQ, queue worker | Tidak digunakan | Tidak ada integrasi pada bootstrapping modul; tidak diperlukan karena tidak ada pengiriman WhatsApp otomatis |
| Payment gateway Midtrans/Xendit | Tidak digunakan | Pembayaran eksternal hanya dicatat manual pada pembayaran piutang |
| WhatsApp Business Cloud API | Tidak digunakan | WhatsApp direpresentasikan sebagai tautan `wa.me` yang dibuat server |
| React Query/TanStack Query | Dideklarasikan, tidak diimpor pada sumber web | Pengambilan data dilakukan dengan `fetch` dan state lokal |
| `sonner`, `next-themes` | Dideklarasikan, tidak diimpor pada sumber web | Bukan bagian perilaku antarmuka yang berjalan |
| Komponen shadcn/ui | Tidak ditemukan sebagai lapisan dasar | Komponen UI ditulis lokal dengan Tailwind |
| MinIO, Cloudflare R2, S3 | Tidak digunakan oleh kode aktif | Env opsional pada templat tidak berarti integrasi tersedia; storage aktif adalah disk lokal API |
| Service worker/Workbox/next-pwa | Tidak digunakan | Tidak ada registrasi service worker atau konfigurasi caching luring |
| Sentry, OpenTelemetry, Prometheus, Grafana | Tidak digunakan | Observabilitas terbatas pada log aplikasi dan endpoint health |
| Docker Compose, reverse proxy, workflow CI | Belum tersedia sebagai artefak operasional | Folder `infra/` dan `.github/workflows` tidak berisi implementasi yang terverifikasi |

### 3.3 Struktur Monorepo

```text
Project Web Warung/
├─ apps/
│  ├─ api/                         # Backend NestJS
│  │  ├─ prisma/
│  │  │  ├─ schema.prisma          # Model, enum, indeks, relasi
│  │  │  ├─ migrations/            # 0001_init, 0002_domain_rules, 0003_inventory_average_cost
│  │  │  └─ seed.ts                # Data awal dan akun seed
│  │  └─ src/
│  │     ├─ main.ts                # Prefix, CORS, Helmet, Swagger, static uploads
│  │     ├─ app.module.ts          # Komposisi modul dan guard global
│  │     ├─ common/                # Filter, interceptor, decorator, guard, utilitas
│  │     ├─ modules/
│  │     │  ├─ auth/               # Login, refresh, logout, password, JWT
│  │     │  ├─ users/              # CRUD pengguna internal
│  │     │  ├─ categories/         # CRUD kategori
│  │     │  ├─ products/           # Produk, katalog, gambar
│  │     │  ├─ customers/          # CRUD pelanggan dan limit kredit
│  │     │  ├─ orders/             # Order publik dan pengelolaan order
│  │     │  ├─ transactions/       # POS dan transaksi
│  │     │  ├─ debts/              # Pembayaran piutang dan aging
│  │     │  ├─ stock/              # Mutasi, penyesuaian, opname, HPP/cutover
│  │     │  ├─ reports/            # Dashboard (hanya laporan aktif)
│  │     │  ├─ settings/           # Pengaturan toko
│  │     │  ├─ audit/              # Daftar log audit
│  │     │  ├─ idempotency/        # Layanan idempotensi
│  │     │  └─ health/             # Pemeriksaan kesehatan
│  │     └─ generated/prisma/      # Klien Prisma hasil generate (bila ada)
│  └─ web/                         # Frontend Next.js
│     ├─ public/manifest.json      # Manifest PWA
│     ├─ next.config.mjs           # output standalone, rewrite /uploads
│     └─ src/
│        ├─ app/                   # Route halaman App Router
│        ├─ components/            # Admin, POS, keranjang, navigasi, UI lokal
│        └─ lib/                   # API client, sesi, cart, format, helper UI
├─ packages/
│  └─ shared/                      # Kontrak Zod, enum, uang, mesin keranjang, pesan WhatsApp
├─ scripts/                        # Skrip bantu pengembangan
├─ turbo.json                      # Pipeline tugas monorepo
├─ pnpm-workspace.yaml             # Definisi workspace
└─ .env.example                    # Templat env opsional; bukan konfigurasi lengkap
```

### 3.4 Tanggung Jawab Paket `@warung/shared`

Paket bersama tidak memiliki basis data atau efek samping. Tujuannya mencegah perbedaan perilaku antara POS (klien), frontend web, dan API. Tanggung jawab utamanya:

1. **Enum dan konstanta domain**: peran, metode pembayaran, status pembayaran, jenis pergerakan stok, status order, dan konstanta bisnis lain.
2. **Skema kontrak**: validasi input/output menggunakan Zod untuk produk, transaksi, order, pelanggan, dan operasi terkait.
3. **Fungsi uang**: representasi integer sen, aritmetika, pembulatan, dan pemformatan tampilan.
4. **Mesin keranjang**: penjumlahan baris, diskon baris/transaksi, pajak, pembulatan, dan total akhir.
5. **Penyelesaian pembayaran**: perhitungan tunai, kembalian, DP, dan porsi utang.
6. **Pesan WhatsApp**: generator pesan order yang deterministik dari data order dan pengaturan toko.
7. **Peta pesan kesalahan**: normalisasi kode kesalahan agar dapat ditangani frontend.

Aturan penting: aturan komersial yang memengaruhi uang tidak boleh hidup hanya di frontend. Frontend memakai paket bersama untuk pratinjau, sedangkan API menghitung ulang atau memverifikasi hasil sebelum menyimpan.

### 3.5 Konfigurasi Lingkungan dan Lokasi Data

| Konfigurasi | Lokasi | Perilaku Aktual |
|---|---|---|
| `DATABASE_URL` | Env backend (`.env`/`.env.local`) | Wajib untuk koneksi Prisma ke PostgreSQL |
| `JWT_SECRET` | Env backend | Wajib; ketiadaannya harus menggagalkan startup, bukan memakai rahasia bawaan |
| Masa akses/refresh | Env atau nilai bawaan layanan auth | Akses default 15 menit; refresh default 30 hari |
| Port API | Env `PORT` atau bawaan | Umumnya `3000`; Swagger tersedia di `/api/docs` di luar production |
| Origin frontend | CORS di `main.ts` | Saat ini diizinkan origin lokal `http://localhost:3001` dan `http://localhost:3002` |
| Rewrite unggahan | `API_ORIGIN` di `next.config.mjs` | Default `http://localhost:3000`; `/uploads/*` diteruskan ke API |
| Basis URL API web | Kode klien | Saat ini menggunakan `http://localhost:3000/api/v1`; belum menjadi konfigurasi publik terpusat |
| Penyimpanan gambar | Disk API | Direktori unggahan lokal, dilayani statis di `/uploads/` |
| Basis data | PostgreSQL | Seluruh tabel domain, log audit, idempotensi, dan nomor dokumen |
| Keranjang | `localStorage` kunci `warung-cart-v2` | Hanya di peramban; tidak tersinkron antarperangkat |
| Sesi web | `localStorage` kunci `warung_admin_session` | Menyimpan access/refresh token dan profil petugas untuk admin/POS |
| Pengaturan toko | Tabel `settings` | Nama toko, kontak, nomor WhatsApp, dan parameter tampilan/transaksi yang dibaca API |

Nama merek pada antarmuka adalah Hoki Mart, sedangkan beberapa nama teknis paket, kunci penyimpanan, atau folder masih memakai istilah netral `warung`. Perbedaan penamaan ini kosmetik dan tidak mengubah domain.

---

## 4. Arsitektur Tingkat Tinggi

### 4.1 Gaya Arsitektur

Aplikasi menerapkan **modular monolith REST** pada backend yang dipisahkan dari frontend melalui kontrak HTTP JSON, dengan satu paket shared untuk aturan domain yang perlu dipakai kedua sisi.

- **Frontend** adalah aplikasi Next.js App Router yang sebagian besar halaman interaktifnya berjalan di klien (`"use client"`), memanggil API lintas origin menggunakan `fetch`, dan menyimpan state sesi/keranjang di `localStorage`.
- **Backend** adalah aplikasi NestJS tunggal dengan prefix global `/api/v1`. Setiap domain dikelompokkan ke modul, tetapi semuanya berbagi satu proses, satu koneksi Prisma, dan satu transaksi database bila diperlukan.
- **Basis data** adalah PostgreSQL yang menjadi sumber kebenaran tunggal untuk produk, stok, pelanggan, transaksi, piutang, order, pengaturan, dan audit.
- **Penyimpanan berkas** berupa disk lokal API untuk gambar produk, dilayani sebagai berkas statis dengan rewrite dari origin web.
- **Integrasi eksternal** terbatas pada tautan WhatsApp yang dibuka pengguna. Tidak ada panggilan keluar ke API pembayaran atau API pesan.

Pilihan modular monolith sesuai dengan skala warung: operasi lintas modul (transaksi + item + stok + piutang + audit) dapat dijalankan dalam satu transaksi ACID tanpa kompleksitas sistem terdistribusi.

### 4.2 Diagram Konteks Sistem

```mermaid
flowchart LR
    Pelanggan["Pelanggan"]
    Kasir["Kasir"]
    Admin["Admin / Owner"]
    Operator["Operator WhatsApp"]

    subgraph HokiMart["Sistem Hoki Mart"]
        Web["Aplikasi Web Next.js"]
        API["REST API NestJS /api/v1"]
        DB[("PostgreSQL")]
        Files[("Berkas unggahan lokal")]
    end

    Pelanggan -->|"Melihat katalog, keranjang, checkout"| Web
    Kasir -->|"Login, POS, pembayaran piutang"| Web
    Admin -->|"Mengelola toko dan memantau dashboard"| Web
    Web -->|"JSON melalui fetch"| API
    API -->|"Query dan transaksi Prisma"| DB
    API -->|"Baca/tulis gambar produk"| Files
    Web -.->|"Membuka tautan wa.me"| Operator
    API -.->|"Mengembalikan pesan dan URL WhatsApp"| Web
```

Keterangan: garis putus-putus menunjukkan interaksi yang tidak dikerjakan API secara otomatis. API menghasilkan teks pesan dan URL `wa.me`; pengiriman pesan tetap memerlukan persetujuan pelanggan di aplikasi WhatsApp.

### 4.3 Diagram Komponen Aplikasi

```mermaid
flowchart TB
    subgraph Browser["Peramban"]
        PublicPages["Halaman publik: katalog, detail, keranjang, checkout"]
        AdminPages["Halaman admin: dashboard, produk, kategori, pelanggan, stok, piutang"]
        PosPage["Halaman POS"]
        Storage[("localStorage: cart dan session")]
        PublicPages --> Storage
        AdminPages --> Storage
        PosPage --> Storage
    end

    subgraph WebApp["apps/web - Next.js 15"]
        AppRouter["Router App Router"]
        Components["Komponen UI lokal"]
        WebLib["lib: API, cart, session, format"]
        SharedWeb["@warung/shared"]
        AppRouter --> Components
        Components --> WebLib
        WebLib --> SharedWeb
    end

    subgraph ApiApp["apps/api - NestJS 11"]
        Bootstrap["main.ts: prefix, CORS, Helmet, Swagger, static uploads"]
        Guards["Global JWT dan Roles guard"]
        HttpLayer["Controller + ValidationPipe + response envelope"]
        Modules["Modul domain: auth, products, orders, transactions, debts, stock, reports, settings, users, audit, health"]
        DomainServices["Service domain + idempotensi + perhitungan shared"]
        Prisma["PrismaService"]
        Upload["Penyimpanan uploads lokal"]
        SharedApi["@warung/shared"]

        Bootstrap --> Guards
        Guards --> HttpLayer
        HttpLayer --> Modules
        Modules --> DomainServices
        DomainServices --> SharedApi
        DomainServices --> Prisma
        Modules --> Upload
    end

    DB[("PostgreSQL")]
    WA["WhatsApp pengguna"]

    PublicPages -->|"fetch HTTP JSON"| WebLib
    AdminPages -->|"fetch HTTP JSON + Bearer"| WebLib
    PosPage -->|"fetch HTTP JSON + Bearer"| WebLib
    WebLib -->|"CORS /api/v1"| Guards
    Prisma --> DB
    WebLib -.->|"tautan wa.me"| WA
```

### 4.4 Alur Penanganan Request

1. Peramban mengirim request ke `http://localhost:3000/api/v1/<resource>` (nilai lokal saat ini).
2. Middleware Helmet menambahkan header keamanan; CORS memeriksa origin web yang diizinkan.
3. Untuk endpoint non-publik, JWT guard memvalidasi Bearer access token, memuat identitas pengguna, lalu Roles guard memeriksa `@Roles(...)`. Endpoint publik ditandai `@Public()` dan melewati pemeriksaan JWT.
4. `ValidationPipe` global mengubah dan memvalidasi DTO dengan ketentuan `whitelist` dan penolakan properti tak dikenal; kontrak Zod tertentu juga dipakai pada batas domain.
5. Controller mendelegasikan operasi ke service. Service memanggil Prisma, paket shared, layanan idempotensi, penyimpanan berkas, atau layanan audit sesuai kebutuhan.
6. Operasi keuangan dan persediaan dijalankan dalam transaksi Prisma interaktif; bila satu langkah gagal, seluruh perubahan dibatalkan.
7. Interceptor respons membungkus hasil ke dalam envelope seragam. Filter exception global menormalkan kesalahan menjadi status HTTP dan payload kesalahan yang dapat dibaca klien.
8. Untuk berkas, API menyajikan direktori `/uploads`; Next.js me-rewrite `/uploads/:path*` ke API agar URL gambar relatif dapat dipakai dari origin web.

### 4.5 Keputusan Arsitektur Penting

| Keputusan | Alasan | Konsekuensi |
|---|---|---|
| Monolit modular, bukan mikroservis | Transaksi keuangan dan stok membutuhkan konsistensi kuat; skala tim dan trafik warung terbatas | Sederhana dioperasikan, tetapi seluruh modul berbagi proses dan database |
| Aturan uang di paket shared | Mencegah selisih hitung antara layar POS dan server | Frontend dan backend harus selalu memakai versi paket yang sama saat build |
| Server menghitung ulang total | Input klien tidak dapat dipercaya; harga bisa berubah | Dibutuhkan round-trip dan penanganan konflik harga |
| ID teks CUID/UUID pada banyak entitas | Menghindari ketergantungan urutan ID dan memudahkan referensi | Kunci relasi lebih besar; debugging lebih sulit dibaca |
| Nomor dokumen melalui `DocumentSequence` | Nomor transaksi/order terpisah dari ID acak | Penomoran perlu dikunci dalam transaksi untuk menghindari duplikasi |
| Snapshot harga, HPP, dan nama item | Riwayat transaksi tidak berubah saat master produk berubah | Menambah kolom dan logika penyalinan saat pembuatan transaksi |
| Mutasi stok append-only + cache stok | Riwayat dapat diaudit dan dicek ulang | Setiap perubahan harus konsisten memperbarui cache dalam transaksi yang sama |
| Idempotensi berbasis database | Tidak memerlukan Redis dan tetap benar saat retry | Tabel idempotensi perlu pembersihan berkala agar tidak membengkak |
| File lokal, bukan object storage | Menghindari dependensi layanan eksternal pada tahap lokal | Tidak siap multi-instance atau CDN; memerlukan backup volume |
| WhatsApp deep link | Cepat, murah, dan sesuai alur pelanggan | Status pengiriman tidak diketahui server; tidak ada pengiriman otomatis |
| `localStorage` untuk sesi dan keranjang | Implementasi klien sederhana | Token rentan XSS; sesi tidak tersinkron antarperamban |

### 4.6 Batasan Arsitektur Saat Ini

1. **Alamat API dan CORS masih lokal.** Kode web memanggil `http://localhost:3000/api/v1`, dan backend hanya mengizinkan origin `http://localhost:3001` serta `http://localhost:3002`. Pada deployment, alamat ini harus dikonfigurasi untuk domain nyata; jika tidak, browser akan mencoba menghubungi mesin pengguna sendiri.
2. **Tidak ada lapisan BFF/SSR data.** Halaman publik dan admin mengambil data langsung dari browser. Konsekuensinya, teknis filter publik sepenuhnya bergantung pada kebijakan endpoint dan tampilan klien.
3. **Tidak ada pekerja latar belakang.** Semua proses berjalan sinkron dalam request; pembersihan idempotensi kedaluwarsa belum berjalan sebagai job terjadwal.
4. **Satu basis data dan satu proses.** Tidak ada replikasi, read replica, atau kunci terdistribusi; perhitungan konkuren memakai row lock/advisory lock PostgreSQL.
5. **Tidak ada pemisahan jaringan yang terdokumentasi.** Database dan API diasumsikan berjalan pada host yang tepercaya untuk pengembangan; topologi produksi harus ditetapkan terpisah.

---

## 5. Dekomposisi Modul dan Fitur

### 5.1 Matriks Ringkas Modul

| Modul | UI Web | Endpoint Utama | Aktor | Status |
|---|---|---|---|---|
| Katalog publik | `/`, `/products`, `/products/[id]` | `GET /products`, `GET /products/:id` | Publik | Aktif; server memfilter aktif/publik/non-deleted dan memakai proyeksi field aman |
| Keranjang | `/cart`, drawer keranjang | Tidak ada endpoint khusus | Publik | Aktif di klien |
| Checkout dan order publik | `/checkout` | `POST /orders` | Publik | Aktif |
| Pengelolaan order lanjutan | Tidak ada halaman | Daftar, detail, ubah status, konversi order | Admin, kasir | API saja; perbaikan query `deletedAt` selesai dan diuji unit, E2E live belum |
| Autentikasi dan sesi | Form login di `/admin` dan `/pos` | `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/logout-all` | Publik (login/refresh), terautentikasi (logout) | Login aktif di UI; refresh/logout API belum diintegrasikan web |
| Manajemen pengguna | Tidak ada halaman | CRUD `/users` | Admin | API saja |
| Dashboard | `/admin` | `GET /reports/dashboard` | Admin | Aktif |
| Produk dan gambar | `/admin/products`, `/admin/stock`, `/pos` | `GET /products/manage` (ADMIN), `GET /products/pos` (ADMIN/CASHIER); CRUD `/products`; unggah/hapus gambar | Admin; kasir membaca produk via POS | Aktif; katalog publik terpisah dari data admin/POS |
| Kategori | `/admin/categories` | CRUD `/categories` | Admin menulis; baca terautentikasi | Aktif |
| Pelanggan | `/admin/customers`, pilihan di POS | `/customers` | Admin; kasir terbatas pada buat/lihat | Aktif |
| Persediaan | `/admin/stock` | `/stock/movements`, `/stock/adjustments`, `/stock/opname` | Admin | Aktif |
| HPP rata-rata dan cutover | Tidak ada halaman khusus | Endpoint cutover pada `/stock` | Admin | Internal/API |
| POS | `/pos` | `POST /transactions`, `GET /products/pos`, `/customers`, `/settings` | Admin, kasir | Aktif; endpoint produk POS memerlukan Bearer token |
| Daftar dan detail piutang | `/admin/receivables`, `/admin/receivables/[customerId]` | GET pelanggan berpiutang, detail piutang, `POST /debts/pay` | Admin, kasir | Aktif |
| Aging piutang | Panel umur piutang di detail piutang (halaman khusus dihapus) | `GET /debts/aging` | Admin; detail piutang ADMIN/CASHIER | API aging khusus ADMIN; detail piutang menampilkan aging |
| Pengaturan | Tidak ada halaman | `GET /settings`, `PATCH /settings` | Baca: terautentikasi; ubah: admin | API saja untuk ubah |
| Audit | Tidak ada halaman | `GET /audit` | Admin | API saja |
| Shift kasir | Tidak ada | Tidak ada | — | Tidak tersedia; di luar ruang lingkup (hanya tabel) |
| Laporan formal | Dihapus | Dihapus | — | Tidak aktif |

Endpoint di atas ditulis secara ringkas; rincian metode, path, dan kewenangan diberikan di Bab 8.

### 5.2 Katalog Publik, Keranjang, dan Checkout

#### Katalog publik

- Halaman beranda `apps/web/src/app/page.tsx` merender alur katalog yang sama dengan `/products`.
- Halaman `/products/[id]` menampilkan detail satu produk.
- Data diambil dari `GET /products` dan `GET /products/:id`, lalu pencarian nama, filter kategori, dan pengurutan (nama/harga) dilakukan di klien.
- Penambahan produk ke keranjang dibatasi oleh ketersediaan yang ditampilkan dan jumlah positif.
- **Kontrol yang sudah diterapkan di server:** kedua endpoint publik hanya mengembalikan produk dengan `isActive = true`, `isPublic = true`, dan `deletedAt = null`. Respons diproyeksikan ke field aman: `id`, `sku`, `name`, `description`, `priceSell`, `stockQty`, `unit`, `imageUrl`, dan `category.name`.
- **Data internal tidak dikirim ke katalog publik:** `priceBuy`, `averageCost`, HPP, `priceWholesale`, `wholesaleMinQty`, `barcode`, `minStock`, `version`, timestamp internal, `deletedAt`, serta metadata internal kategori.
- **Pemisahan endpoint:** halaman admin produk dan admin stok memakai `GET /products/manage` (khusus `ADMIN`) untuk seluruh produk belum dihapus, termasuk nonaktif/nonpublik. POS memakai `GET /products/pos` (`ADMIN`/`CASHIER`) untuk produk aktif belum dihapus, termasuk `isPublic = false`, tanpa field biaya internal. UI katalog/detail publik hanya menampilkan field aman dan tidak lagi menampilkan harga beli, harga grosir, minimal stok, barcode, status nonaktif, atau metadata internal.

#### Keranjang

- Implementasi berada di lapisan komponen/context dengan reducer: tambah, ubah jumlah, hapus baris, kosongkan.
- Persistensi memakai `localStorage` kunci `warung-cart-v2` agar keranjang bertahan setelah muat ulang halaman.
- Keranjang menyimpan identitas produk, nama, harga, dan jumlah. Harga tetap diverifikasi ulang oleh server saat checkout.
- Tidak ada sinkronisasi keranjang lintas peramban atau lintas perangkat karena tidak ada akun pelanggan.

#### Checkout

- Form meminta nama pelanggan, nomor telepon, dan catatan opsional.
- Frontend mengirim `POST /orders` berisi item dan data kontak. Endpoint bersifat publik.
- Server memeriksa produk ada, `isActive`, `isPublic`, belum dihapus, jumlah valid, dan stok mencukupi; menghitung subtotal dari harga jual; membuat nomor order; menyimpan snapshot; serta mengurangi stok melalui mutasi `SALE` dengan referensi `ORDER` dalam satu transaksi.
- Nomor WhatsApp toko diambil dari pengaturan, lalu pesan order dan URL `wa.me` dibuat; server tidak memanggil API WhatsApp.
- Setelah respons berhasil, frontend membuka tautan WhatsApp dan mengosongkan keranjang.
- **Catatan perilaku:** stok sudah dikurangi ketika order dibuat, sebelum pelanggan benar-benar mengirim atau penjual mengonfirmasi pesanan. Tidak ada UI admin untuk memantau/membatalkan order yang ditinggalkan, sehingga stok dapat tertahan. Perhitungan order publik memakai subtotal harga; mesin pajak/pembulatan POS tidak diterapkan pada jalur order ini.
- Order publik bersifat tamu dan tidak ditautkan ke tabel `customers`.

### 5.3 Autentikasi, Sesi, dan Otorisasi

#### Mekanisme backend

- `POST /auth/login` memvalidasi username dan password. Password baru di-hash dengan Argon2id; hash scrypt dari data lama/seed tetap dapat diverifikasi.
- Login yang berhasil membuat access token JWT berumur pendek serta refresh token acak berumur panjang yang disimpan sebagai hash SHA-256 di `refresh_tokens`.
- Refresh token memiliki keluarga; saat refresh, token lama dirotasi. Penggunaan kembali token yang sudah tidak berlaku dapat memicu pencabutan keluarga token.
- Refresh token tidak dikirim sebagai cookie oleh API; token dikembalikan di body respons. Karena itu autentikasi bersifat Bearer murni, bukan cookie sesi.
- `POST /auth/logout` mencabut refresh token aktif; `POST /auth/logout-all` mencabut seluruh sesi milik pengguna.
- Guard JWT global melindungi semua endpoint kecuali yang ditandai `@Public()`. Peran yang didukung adalah `ADMIN` dan `CASHIER`.
- Penghitung login gagal dan `lockedUntil` tersedia di model pengguna, tetapi penegakan penguncian akun belum terlihat pada alur login; jangan mengklaim akun otomatis terkunci setelah sejumlah percobaan.

#### Perilaku frontend

- Halaman admin dan POS memiliki form login yang memanggil endpoint login dan menyimpan token serta profil ke `localStorage` kunci `warung_admin_session`.
- `AdminGate` secara bawaan mensyaratkan peran `ADMIN`. Halaman piutang memakai himpunan peran `ADMIN` dan `CASHIER`; POS menerima kedua peran.
- Navigasi admin menyesuaikan peran; kasir diarahkan ke fungsi operasional yang diizinkan.
- Halaman produk admin dan stok meminta `/products/manage`, sedangkan POS meminta `/products/pos` dengan header Bearer. Penolakan `401`/`403` pada POS dipetakan ke `SESSION_EXPIRED` dan mengakhiri sesi lokal agar petugas login ulang.
- **Keterbatasan penting:** web belum melakukan refresh token otomatis ketika access token kedaluwarsa, dan aksi keluar di UI hanya membersihkan `localStorage` tanpa memanggil endpoint logout server. Akibatnya, refresh token dapat tetap valid di server sampai kedaluwarsa. Ini perlu diperbaiki sebelum deployment produksi.

### 5.4 Dashboard dan Modul Administrasi Dasar

#### Dashboard

- Halaman `/admin` memanggil `GET /reports/dashboard` (khusus admin).
- Dashboard merangkum indikator operasional seperti penjualan periode berjalan, transaksi terbaru, kondisi persediaan menipis, dan ringkasan piutang. Modul laporan telah dikurangi menjadi dashboard ini saja.
- Tidak ada laporan laba rugi, arus kas, neraca, buku besar, atau laporan HPP formal.

#### Produk dan kategori

- Admin dapat membuat, mengubah, menonaktifkan/menghapus, dan mencari produk melalui `/admin/products`.
- Daftar produk untuk halaman admin produk dan admin stok diambil dari `GET /products/manage` (ADMIN), yang mengembalikan seluruh produk belum dihapus termasuk yang nonaktif/nonpublik; katalog publik memakai endpoint terpisah yang sudah difilter dan diproyeksikan aman.
- Produk memiliki harga jual, harga beli, stok, satuan, status aktif, status tampil publik, serta data HPP/average cost internal.
- Gambar produk diunggah melalui API, divalidasi sebagai JPG/PNG/WebP hingga 5 MB, disimpan di disk, dan dapat dihapus. Sistem mempertahankan perilaku aman terhadap berkas lama saat penggantian gambar.
- Stok awal atau koreksi stok melalui form produk dicatat sebagai mutasi penyesuaian, bukan sekadar penimpaan kolom.
- Kategori dikelola melalui `/admin/categories`. Pembacaan kategori memerlukan autentikasi, penulisan khusus admin. Kategori memiliki penanda warna dan keterkaitan dengan produk.
- Penghapusan produk perlu mempertimbangkan riwayat transaksi; data historis tetap memakai snapshot item.

#### Pelanggan

- Admin mengelola pelanggan melalui `/admin/customers`: identitas, kontak, alamat bila ada, status, dan limit kredit.
- Kasir dapat membuat pelanggan serta melihat daftar/detail pelanggan (diperlukan untuk memilih pelanggan utang di POS), tetapi perubahan dan penghapusan pelanggan dibatasi untuk admin.
- Pelanggan dengan status diblokir tidak boleh menerima utang baru.
- Batas kredit diperiksa terhadap akumulasi utang berjalan ditambah utang transaksi baru.
- Penghapusan pelanggan yang memiliki riwayat transaksi harus memperhatikan integritas referensial; implementasi mengandalkan relasi basis data dan aturan layanan.

### 5.5 Persediaan, HPP Rata-Rata, dan Cutover

#### Mutasi dan stok

- Setiap perubahan stok menghasilkan baris di `stock_movements`: jenis, jumlah sebelum, perubahan, jumlah sesudah, referensi dokumen, pengguna, waktu, dan catatan bila ada.
- Jenis mutasi yang dikenal meliputi `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`, `PURCHASE`, `SALE`, `RETURN`, `OPNAME`, `DAMAGE`, dan `EXPIRED`.
- `products.stockQty` adalah cache. Pengurangan untuk penjualan memakai pembaruan bersyarat agar stok tidak menjadi negatif saat dua transaksi bersaing.
- Penyesuaian stok keluar-masuk dilakukan admin melalui `/admin/stock` atau endpoint `/stock/adjustments`.
- Opname menerima beberapa baris produk sekaligus. Untuk setiap produk, selisih antara stok fisik dan stok sistem dihitung, lalu dibuat mutasi `OPNAME` hanya bila selisih bukan nol. Opname tidak sekadar menimpa angka tanpa jejak.

#### HPP rata-rata tertimbang

- Fitur ini adalah proses internal untuk menjaga penilaian persediaan, bukan laporan laba rugi.
- Pembelian/penyesuaian masuk yang memengaruhi biaya memperbarui harga beli dan, saat kaidah costing berlaku, menghitung biaya rata-rata tertimbang:

  `HPP baru = (kuantitas lama × HPP lama + kuantitas masuk × harga beli) / (kuantitas lama + kuantitas masuk)`

- Setiap baris transaksi menyimpan snapshot `hpp_unit_cost`, sehingga perubahan HPP setelah transaksi tidak mengubah nilai historis.
- Transaksi/order publik menyimpan snapshot HPP saat penjualan/order dibuat, sesuai kaidah yang berlaku pada layanan.
- Penentuan HPP dan kaidah cutover adalah logika internal; tidak ada halaman khusus yang menampilkan laporan HPP.

#### Cutover sistem biaya

- Tersedia rangkaian endpoint status, persiapan/nilai cutover, dan aktivasi pada modul stok. Tujuannya memigrasikan produk dari kondisi belum memiliki HPP rata-rata ke kaidah biaya baru dan mengisi data awal yang konsisten.
- Operasi cutover dibatasi admin, dijalankan melalui layanan stok, dan bersifat sensitif karena memengaruhi snapshot biaya berikutnya.
- Karena antarmuka khusus tidak disediakan, penggunaan fitur ini memerlukan alat seperti Swagger atau klien API. Prosedur operasional rinci cutover belum terdokumentasi sebagai runbook terpisah dan termasuk area yang perlu diuji sebelum dipakai di data produksi.

### 5.6 POS dan Transaksi

#### Alur frontend POS

1. Petugas membuka `/pos` dan login dengan peran yang diizinkan.
2. POS mengambil produk melalui `GET /products/pos` dengan Bearer token, pengaturan toko, dan pelanggan. Endpoint mengembalikan produk aktif belum dihapus termasuk `isPublic = false`, tanpa field biaya internal; UI menyaring `isActive` dan menangani `SESSION_EXPIRED` saat respons `401`/`403`.
3. Petugas mencari produk, menambah ke keranjang POS, mengatur jumlah dan baris.
4. Petugas dapat memilih pelanggan untuk transaksi kredit, melihat konteks limit/utang yang tersedia, memasukkan nominal tunai, dan memilih opsi utang/DP.
5. Sebelum submit, POS mengambil ulang data harga/pengaturan untuk memeriksa apakah total berubah. Jika berbeda, pengguna diminta menyelesaikan konflik sebelum melanjutkan.
6. Transaksi dikirim dengan kunci idempotensi. Respons berhasil menampilkan struk dengan rincian barang, total, pembayaran, kembalian, dan sisa utang; keranjang dikosongkan.

#### Aturan backend transaksi

- Endpoint pembuatan transaksi hanya untuk `ADMIN` dan `CASHIER`.
- Input klien mencakup item, pelanggan opsional, diskon baris/transaksi, nominal tunai, DP/utang, dan `expectedTotal`. Meskipun mesin bersama mendukung diskon, layar POS saat ini tidak menyediakan input diskon; karena itu pembuatan diskon melalui UI belum dapat dilakukan.
- Server mengambil harga terkini dari database, bukan mempercayai harga dari klien, lalu menghitung ulang menggunakan mesin keranjang bersama: subtotal, diskon, pajak, pembulatan, total.
- Bila `expectedTotal` dikirim dan tidak sama dengan hasil server, transaksi ditolak dengan sinyal konflik total; klien harus memuat ulang harga.
- Stok diperiksa dan dikurangi dalam transaksi yang sama. Kekurangan stok menggagalkan seluruh transaksi.
- Metode pembayaran di domain mencakup `CASH`, `TRANSFER`, `QRIS`, dan `DEBT`, tetapi POS hanya menyediakan **tunai** dan **utang/DP**. Transfer/QRIS tidak dipilih di layar POS.
- Aturan pembayaran: nominal tunai tidak boleh melebihi kewajiban yang wajar tanpa penanganan kembalian; kelebihan tunai menjadi kembalian. Bagian yang tidak dibayar tunai dan tidak boleh negatif menjadi utang bila pelanggan valid. Validasi dijalankan memakai fungsi penyelesaian pembayaran bersama.
- Utang baru memerlukan pelanggan aktif, tidak diblokir, serta total utang setelah transaksi tidak melampaui limit kredit. Jatuh tempo bawaan adalah 30 hari.
- Transaksi yang memiliki sisa utang dicatat dengan status pembayaran parsial/tidak lunas dan nominal `outstanding_amount`.
- Nomor transaksi dibuat dari `DocumentSequence` dalam transaksi database.
- Kunci idempotensi mencegah transaksi ganda untuk payload yang sama. Hash payload berbeda dengan kunci yang sama ditolak sebagai konflik; permintaan identik mengembalikan respons tersimpan.
- Status transaksi yang berjalan adalah `COMPLETED`. Enum `VOIDED` tersedia, tetapi alur pembatalan/void transaksi belum memiliki endpoint atau UI; jangan mengklaim fitur void aktif.
- Setiap transaksi menulis audit dan mutasi stok terkait.

#### Struk dan dokumen

- Struk ditampilkan di klien berdasarkan data respons server.
- Tidak ada integrasi printer termal, unduhan PDF, atau pengiriman struk elektronik.
- Pengembalian stok hanya terdapat pada alur pembatalan order yang memenuhi syarat, bukan melalui void transaksi POS.

### 5.7 Piutang dan Pembayaran

#### Daftar dan detail

- Halaman `/admin/receivables` menampilkan pelanggan yang memiliki piutang. Halaman `/admin/receivables/[customerId]` menampilkan ringkasan pelanggan, saldo, aging, invoice/transaksi terbuka, dan riwayat pembayaran.
- Halaman ini dapat diakses `ADMIN` dan `CASHIER`.
- Endpoint aging khusus admin mengelompokkan umur piutang ke dalam bucket `current`, `d1_30`, `d31_60`, `d61_90`, dan `d90_plus`.

#### Pembayaran

- Petugas memasukkan nominal, metode pembayaran, referensi (untuk transfer/QRIS manual), dan catatan.
- Nominal harus positif dan tidak melebihi total saldo piutang terbuka pelanggan. Pembayaran sebagian diperbolehkan.
- Tanpa instruksi alokasi, pelunasan mengikuti urutan invoice tertua terlebih dahulu (FIFO). API juga menerima alokasi eksplisit per transaksi, dengan syarat jumlah alokasi sama dengan nominal pembayaran dan setiap alokasi valid.
- Layanan mengunci data pelanggan/transaksi terkait dengan `SELECT FOR UPDATE` agar dua pembayaran bersamaan tidak mengalokasikan saldo yang sama.
- Setiap pembayaran membuat `debt_payments` dan `payment_allocations`. Untuk setiap transaksi yang dialokasikan, `paid_total` dan `outstanding_amount` diperbarui, status pembayaran disesuaikan (parsial/lunas), dan catatan pembayaran transaksi ditambahkan.
- Pembayaran utang memakai kunci idempotensi; pengiriman ulang dengan kunci dan payload sama tidak menggandakan pembayaran.
- Metode `CASH`, `TRANSFER`, dan `QRIS` pada pembayaran piutang adalah **pencatatan manual**. Tidak ada verifikasi mutasi bank atau status pembayaran gateway.

#### Integritas piutang

- Piutang bertambah saat transaksi POS menghasilkan `outstanding_amount > 0`.
- Pelunasan penuh membuat sisa nol dan mengubah status menjadi lunas; invoice lunas tidak lagi ditawarkan untuk alokasi.
- Tidak ada halaman/endpoint penulisan penghapusan piutang (`DebtWriteOff`) yang terdokumentasi sebagai alur aktif. Model yang ada tidak boleh dianggap fitur siap pengguna tanpa pengujian dan UI.
- Batas kredit bersifat pengecekan aplikasi; konkurensi penjualan kredit bergantung pada penguncian transaksi yang diimplementasikan pada layanan.

### 5.8 Pengelolaan Order melalui API

- `POST /orders` bersifat publik untuk membuat pesanan dari katalog.
- Endpoint terautentikasi `ADMIN`/`CASHIER` menyediakan daftar, detail, perubahan status, dan konversi order.
- Status domain order mencakup `PENDING_WA`, `WA_SENT`, `CONFIRMED`, `CANCELLED`, dan `CONVERTED`. Transisi status yang diizinkan service: `PENDING_WA -> WA_SENT/CANCELLED`, `WA_SENT -> CONFIRMED/CANCELLED`, `CONFIRMED -> CANCELLED`, sedangkan `CONVERTED`/`CANCELLED` final. Pembatalan mengembalikan stok item melalui mutasi `RETURN`, mengisi `cancelledAt`/`cancelReason`, dan menulis audit.
- Konversi order (`POST /orders/:id/convert`) hanya untuk order berstatus `CONFIRMED`, memakai idempotensi scope `ORDER_CONVERSION`, mengunci baris order, menolak produk duplikat/order yang sudah dikonversi, membuat transaksi tanpa pengurangan stok kedua, lalu mengubah order menjadi `CONVERTED` dengan `transactionId`.
- **Perbaikan terbaru:** `OrdersService.findAll()`, `findOne()`, dan `updateStatus()` tidak lagi memakai `deletedAt` karena model `Order` tidak memilikinya. Raw SQL `TransactionsService.createFromOrder()` juga tidak lagi menyaring `deletedAt` pada tabel `orders`. Tidak ada perubahan skema atau migrasi. Unit test API untuk endpoint dan konversi order lulus; uji integrasi live dengan PostgreSQL dan UI order tetap belum dilakukan.

### 5.9 Pengguna, Pengaturan, Audit, Idempotensi, dan Kesehatan

| Komponen | Perilaku | Status/Akses |
|---|---|---|
| Pengguna | CRUD akun internal, peran, status aktif; password tidak dikembalikan dalam respons | API admin; tidak ada UI |
| Pengaturan | Membaca pengaturan toko untuk POS/WhatsApp; mengubah identitas dan parameter toko | GET terautentikasi, PATCH admin; ubah hanya API |
| Audit | Mencatat perubahan penting dan menyediakan daftar log | Penulisan internal; daftar API admin |
| Idempotensi | Menyimpan kunci, cakupan operasi, hash payload, status, dan respons pemilik kunci | Internal; dipakai transaksi, pembayaran utang, konversi order |
| Nomor dokumen | Menghasilkan nomor berurutan per jenis dokumen | Internal dalam transaksi database |
| AppState | Menyimpan penanda keadaan tertentu untuk cutover/biaya | Internal |
| Health | Mengembalikan status kesehatan aplikasi | Publik `/health` |

Audit log tidak menggantikan backup dan tidak boleh dianggap sebagai log akses keamanan lengkap. Isinya berfokus pada perubahan domain yang ditulis kode aplikasi.

### 5.10 Fitur yang Dihapus dari Ruang Lingkup

| Artefak/fitur lama | Kondisi Revisi |
|---|---|
| Controller/service rute laporan selain dashboard | Dihapus; modul laporan hanya melayani dashboard |
| Halaman laporan laba rugi, arus kas, neraca | Tidak ada di UI aktif |
| Laporan HPP sebagai layar/endpoint laporan | Dihapus sebagai laporan; perhitungan HPP internal tetap ada |
| Kontrak shared laporan penjualan/HPP/keuangan | Kontrak laporan lama dihapus; kontrak costing/cutover dipertahankan |
| Halaman shift kasir | Folder/route kosong dihapus |
| Halaman umur piutang khusus | Link dan halaman khusus dihapus; endpoint aging admin tetap tersedia dan panel umur piutang tampil di detail piutang |
| Kode/helper laporan frontend | Pustaka dan test terkait dihapus |

### 5.11 Matriks Fitur UI, API, dan Internal

| Kemampuan | Dapat dilakukan pengguna di UI? | Tersedia lewat API? | Catatan |
|---|---|---|---|
| Melihat dan mencari katalog | Ya | Ya, publik | Server memfilter aktif/publik/non-deleted dan field aman |
| Checkout WhatsApp | Ya | Ya, publik | Stok berkurang saat order dibuat |
| Login admin/kasir | Ya | Ya | Refresh otomatis belum ada di klien |
| Logout semua sesi | Tidak | Ya | UI hanya menghapus sesi lokal |
| Dashboard | Ya | Ya | Admin saja |
| CRUD produk/kategori/pelanggan | Ya | Ya | Batasan peran pada API |
| Unggah gambar produk | Ya | Ya | Disk lokal, 5 MB |
| Penyesuaian stok/opname | Ya | Ya | Mutasi dan audit |
| Melihat umur piutang | Ya, di detail piutang | Ya | Halaman aging khusus dihapus; endpoint aging hanya admin |
| Melihat daftar order/ubah status/konversi | Tidak | Ya | Perbaikan query `deletedAt` selesai; unit test lulus, E2E live belum |
| Mengelola pengguna | Tidak | Ya | Admin |
| Mengubah pengaturan toko | Tidak | Ya | Admin; POS membaca pengaturan |
| Melihat audit log | Tidak | Ya | Admin |
| HPP/cutover | Tidak | Ya | Sensitif, admin; tanpa panduan UI |
| Mencatat diskon di POS | Tidak | Ya | Backend menerima, layar belum |
| Menerima transfer/QRIS di POS | Tidak | Ya untuk nilai enum bila dipakai | Gateway tidak ada; POS hanya tunai/utang; pencatatan manual ada di piutang |
| PWA offline | Tidak | Tidak berlaku | Tidak tersedia; di luar ruang lingkup |

### 5.12 Ringkasan Temuan Implementasi dan Risiko Prioritas

**Perbaikan yang sudah diterapkan pada revisi ini:**

- `GET /products` dan `GET /products/:id` kini memfilter `isActive`, `isPublic`, dan `deletedAt`, serta hanya memproyeksikan field katalog aman.
- Ditambahkan `GET /products/manage` (ADMIN, semua produk belum dihapus termasuk nonaktif/nonpublik) dan `GET /products/pos` (ADMIN/CASHIER, produk aktif belum dihapus termasuk nonpublik, tanpa biaya internal).
- Halaman admin produk dan stok memakai endpoint `GET /products/manage`; halaman POS memakai endpoint `GET /products/pos` dengan Bearer token dan penanganan `SESSION_EXPIRED`.
- Query order tidak lagi memakai `deletedAt`; raw SQL konversi order tidak lagi menyaring `deletedAt`. Tidak ada perubahan skema/migrasi.
- Unit test API dan web terkait lulus, termasuk regresi produk, peran endpoint, order, transaksi, dan halaman detail.

| Prioritas | Temuan Tersisa | Dampak | Rekomendasi |
|---|---|---|---|
| P1 | Alamat API dan CORS di-hard-code untuk localhost | Aplikasi tidak dapat dipakai di domain produksi tanpa ubah kode | Pusatkan konfigurasi URL publik/API dan origin yang diizinkan |
| P1 | Token di `localStorage`; refresh/logout server belum dipakai UI | Sesi mudah hilang saat token kedaluwarsa; sesi server tidak langsung dicabut | Tambahkan refresh terkelola dan panggil logout server; pertimbangkan cookie httpOnly |
| P1 | Order publik mengurangi stok segera, tanpa UI pembatalan/order | Stok tertahan oleh pesanan yang tidak ditindaklanjuti | Putuskan kebijakan operasional order; belum ada rencana UI tambahan pada revisi ini |
| P1 | Manifest PWA memakai nama `Warung` dan ikon yang dirujuk tidak tersedia | Instalabilitas tidak dapat diverifikasi | Perbaiki identitas/ikon manifest atau koreksi klaim PWA; service worker tidak termasuk ruang lingkup |
| P2 | Satuan nominal tidak seragam antara kolom katalog/HPP dan transaksi | Risiko kesalahan konversi dan pembulatan | Tetapkan satu satuan internal (sen) atau mapper yang tegas dan teruji |
| P2 | Beberapa DTO menerima objek longgar | Validasi tidak konsisten dan permukaan input lebih luas | Perketat DTO/Zod pada seluruh endpoint tulis |
| P2 | Fitur backend tertentu hanya tersedia lewat API (users, settings, audit, aging, diskon POS) | Tidak semua kemampuan terjangkau operator | Catat sebagai batasan; tidak dijadikan penambahan fitur UI pada revisi ini |
| P2 | Penegakan lockout login belum terlihat | Kontrol perlindungan brute force belum lengkap | Terapkan penghitung dan penguncian atau rate limit di lapisan API |
| P3 | Tidak ada observabilitas terpusat dan backup teruji | Gangguan sulit didiagnosis; pemulihan berisiko | Tambahkan logging terstruktur, metrik, backup, dan uji restore pada produksi |

---

## 6. Arsitektur Data

### 6.1 Prinsip Model Data

1. **Satu toko, satu basis data.** Tidak ada `tenant_id`; keputusan ini sesuai skala satu warung. Dukungan multi-toko tidak termasuk revisi ini.
2. **Uang memakai `DECIMAL(14,2)` atau integer sen di batas aplikasi.** Tidak ada tipe `FLOAT` untuk nominal. Integritas dan pembulatan harus dijaga oleh mapper yang konsisten.
3. **Ledger untuk hal yang tidak boleh hilang.** Stok dan nilai keuangan didukung baris peristiwa (`stock_movements`, pembayaran, alokasi, audit) yang tidak boleh dihapus begitu saja.
4. **Snapshot pada dokumen transaksi.** Nama produk, SKU, harga jual, harga beli historis, dan HPP disalin saat transaksi/order agar dokumen lama tidak berubah ketika master berubah.
5. **Normalisasi relasi banyak-ke-banyak.** Item order/transaksi berupa tabel anak, bukan JSONB; pembayaran utang dan alokasi invoice dipisah agar satu pembayaran dapat menutup banyak invoice.
6. **Konsistensi konkurensi di database.** Nomor dokumen, cache stok, alokasi piutang, dan idempotensi mengandalkan constraint, row lock, atau operasi atomik PostgreSQL.
7. **Penghapusan lunak terbatas.** Pengguna, kategori, produk, dan pelanggan memiliki `deletedAt`; transaksi, mutasi, dan audit tidak dihapus. Order saat ini tidak memiliki `deletedAt`.

### 6.2 ERD Lengkap

```mermaid
erDiagram
    USER ||--o{ REFRESH_TOKEN : "memiliki sesi"
    USER ||--o{ TRANSACTION : "melayani sebagai kasir"
    USER |o--o{ STOCK_MOVEMENT : "mencatat mutasi"
    USER |o--o{ SHIFT : "membuka atau menutup"
    USER |o--o{ DEBT_PAYMENT : "menerima pembayaran"
    USER |o--o{ DEBT_WRITEOFF : "melakukan write-off"
    USER |o--o{ AUDIT_LOG : "menghasilkan audit"

    CATEGORY |o--o{ CATEGORY : "memiliki induk"
    CATEGORY |o--o{ PRODUCT : "mengelompokkan"

    PRODUCT ||--o{ STOCK_MOVEMENT : "dicatat pergerakannya"
    PRODUCT ||--o{ TRANSACTION_ITEM : "dijual sebagai item"
    PRODUCT ||--o{ ORDER_ITEM : "dipesan sebagai item"

    CUSTOMER |o--o{ TRANSACTION : "melakukan pembelian"
    CUSTOMER ||--o{ DEBT_PAYMENT : "melakukan pembayaran utang"
    CUSTOMER |o--o{ DEBT_WRITEOFF : "memiliki write-off"
    CUSTOMER |o--o{ ORDER : "opsional terhubung ke order"

    SHIFT |o--o{ TRANSACTION : "menaungi transaksi"

    TRANSACTION ||--|{ TRANSACTION_ITEM : "memuat item"
    TRANSACTION ||--o{ TRANSACTION_PAYMENT : "memiliki pembayaran"
    TRANSACTION ||--o{ PAYMENT_ALLOCATION : "menerima alokasi"
    TRANSACTION |o--o| DEBT_PAYMENT : "terkait pembayaran pertama"
    ORDER |o--o| TRANSACTION : "dikonversi menjadi"

    DEBT_PAYMENT ||--o{ PAYMENT_ALLOCATION : "dialokasikan"

    ORDER ||--|{ ORDER_ITEM : "memuat item"

    USER {
        uuid id PK
        string username UK
        string fullName
        string passwordHash
        string role
        boolean isActive
        int failedLoginCount
        datetime lockedUntil
        datetime deletedAt
    }

    REFRESH_TOKEN {
        uuid id PK
        uuid userId FK
        string tokenHash UK
        uuid familyId
        datetime expiresAt
        datetime revokedAt
        datetime usedAt
    }

    SETTING {
        int id PK
        string storeName
        string waPhoneNumber
        int taxBps
        boolean taxInclusive
        boolean enableCashRounding
        int cashRoundingStepSen
        int maxTransactionDiscountBps
        string invoicePrefix
    }

    CATEGORY {
        uuid id PK
        uuid parentId FK
        string name
        string slug UK
        string color
        int sortOrder
        boolean isActive
        datetime deletedAt
    }

    PRODUCT {
        uuid id PK
        uuid categoryId FK
        string sku UK
        string barcode UK
        string name
        string slug UK
        decimal priceBuy
        decimal priceSell
        decimal priceWholesale
        decimal averageCost
        int stockQty
        int minStock
        string unit
        boolean isActive
        boolean isPublic
        int version
        datetime deletedAt
    }

    STOCK_MOVEMENT {
        uuid id PK
        uuid productId FK
        uuid createdById FK
        string type
        int qty
        int stockBefore
        int stockAfter
        string refType
        uuid refId
        decimal unitCost
        datetime createdAt
    }

    CUSTOMER {
        uuid id PK
        string name
        string phone UK
        decimal creditLimit
        string status
        datetime deletedAt
    }

    TRANSACTION {
        uuid id PK
        string invoiceNo UK
        string status
        string paymentStatus
        uuid cashierId FK
        uuid customerId FK
        uuid shiftId FK
        decimal subtotal
        decimal discountTotal
        decimal taxTotal
        decimal roundedTotal
        decimal paidTotal
        decimal changeAmount
        decimal outstandingAmount
        datetime dueDate
        datetime transactionDate
        datetime voidedAt
    }

    TRANSACTION_ITEM {
        uuid id PK
        uuid transactionId FK
        uuid productId FK
        string productName
        string sku
        int qty
        decimal unitPrice
        decimal totalAmount
        decimal costPriceSnapshot
        decimal hppUnitCost
    }

    TRANSACTION_PAYMENT {
        uuid id PK
        uuid transactionId FK
        string method
        decimal amount
        string reference
        datetime paidAt
    }

    DEBT_PAYMENT {
        uuid id PK
        uuid customerId FK
        uuid receivedById FK
        uuid transactionId FK
        decimal amount
        string method
        string reference
        datetime paidAt
    }

    PAYMENT_ALLOCATION {
        uuid id PK
        uuid paymentId FK
        uuid transactionId FK
        decimal amount
    }

    DEBT_WRITEOFF {
        uuid id PK
        uuid customerId FK
        uuid writtenOffById FK
        decimal amount
        string reason
        uuid_array transactionIds
        datetime createdAt
    }

    ORDER {
        uuid id PK
        string orderNo UK
        uuid customerId FK
        string customerName
        string customerPhone
        decimal subtotal
        decimal total
        string status
        text waMessage
        string waUrl
        uuid transactionId FK
        datetime confirmedAt
        datetime cancelledAt
    }

    ORDER_ITEM {
        uuid id PK
        uuid orderId FK
        uuid productId FK
        string productName
        string sku
        int qty
        decimal unitPrice
        decimal total
        int stockAtOrder
        decimal hppUnitCost
    }

    SHIFT {
        uuid id PK
        uuid openedById FK
        uuid closedById FK
        string status
        decimal openingFloat
        decimal countedCash
        decimal expectedCash
        decimal difference
        datetime openedAt
        datetime closedAt
    }

    IDEMPOTENCY_KEY {
        uuid id PK
        string scope
        string key
        string requestHash
        int responseStatus
        json responseBody
        uuid userId
        datetime expiresAt
    }

    DOCUMENT_SEQUENCE {
        string prefix PK
        string period PK
        int lastValue
    }

    AUDIT_LOG {
        uuid id PK
        uuid userId FK
        string action
        string entity
        string entityId
        json oldValue
        json newValue
        string requestId
        datetime createdAt
    }

    APP_STATE {
        string key PK
        json value
        datetime updatedAt
    }
```

Catatan ERD:

- `IdempotencyKey.userId` disimpan sebagai UUID tanpa relasi FK di skema; begitu pula `DebtWriteOff.transactionIds` berupa array UUID tanpa FK. Keduanya tidak dapat dibaca sebagai relasi Prisma biasa.
- `DebtPayment.transactionId` bersifat opsional dan unik. Ini menautkan pembayaran dengan transaksi pertama yang dilunasi; relasi lengkap banyak-ke-banyak tetap berada di `PaymentAllocation`.
- `Order.transactionId` unik sehingga satu order paling banyak menghasilkan satu transaksi dan satu transaksi paling banyak berasal dari satu order.
- `Setting` dan `AppState` tidak memiliki relasi ke tabel lain. `Setting` dirancang sebagai baris tunggal (`id = 1`).

### 6.3 Kamus Data Ringkas

| Tabel/Model | Fungsi | Kunci dan Kolom Penting | Aturan Integritas |
|---|---|---|---|
| `users` / `User` | Akun operator | `username` unik, `passwordHash`, `role`, `isActive`, lockout fields, `deletedAt` | Peran `ADMIN`/`CASHIER`; password tidak pernah disimpan mentah |
| `refresh_tokens` / `RefreshToken` | Sesi refresh yang dapat dicabut | `tokenHash` unik, `familyId`, `expiresAt`, `revokedAt`, `usedAt` | Hanya hash token; rotasi dan deteksi reuse |
| `settings` / `Setting` | Konfigurasi toko dan POS | `id` tunggal, pajak basis poin, inklusif/eksklusif, pembulatan kas, prefix invoice | CHECK `id = 1`; nilai default domain |
| `categories` / `Category` | Kategori produk hierarkis | `slug` unik, `parentId`, `color`, `sortOrder`, `isActive` | Self-reference `SetNull`; kedalaman maksimum 3 di service |
| `products` / `Product` | Master produk dan cache stok | `sku`, `slug`, `barcode` unik; harga; `averageCost`; `stockQty`; `minStock`; flag; `version`; `deletedAt` | Harga `DECIMAL`; stok tidak boleh negatif; versi untuk optimistic locking |
| `stock_movements` / `StockMovement` | Buku besar mutasi stok | `productId`, `type`, `qty` positif, stok sebelum/sesudah, referensi, `unitCost`, pelaku | Append-only; qty arah ditentukan tipe; produk `Restrict` |
| `customers` / `Customer` | Master pelanggan dan batas kredit | `phone` unik, `creditLimit`, `status`, `deletedAt` | Saldo piutang tidak disimpan di tabel ini; status `ACTIVE`/`BLOCKED` |
| `transactions` / `Transaction` | Header transaksi POS | `invoiceNo` unik, kasir, pelanggan, shift, total, pajak, `paidTotal`, `outstandingAmount`, `transactionDate`, `voidedAt` | Total uang nonnegatif secara domain; append-only; void belum aktif |
| `transaction_items` / `TransactionItem` | Baris barang terjual | Produk, snapshot nama/SKU/satuan, qty, harga, diskon, pajak, total, HPP | Produk `Restrict`; cascade dari transaksi; snapshot historis |
| `transaction_payments` / `TransactionPayment` | Rincian pembayaran transaksi | `method` (`CASH`/`TRANSFER`/`QRIS`/`DEBT`), `amount`, referensi, waktu | Mendukung pembayaran gabungan per transaksi |
| `debt_payments` / `DebtPayment` | Pembayaran piutang pelanggan | Pelanggan, nominal, metode, referensi, penerima, opsional transaksi pertama | Pelanggan `Restrict`; diterima user `SetNull` |
| `payment_allocations` / `PaymentAllocation` | Pemetaan pembayaran ke invoice | `paymentId`, `transactionId`, `amount` | Unik per pasangan pembayaran-transaksi; transaksi `Restrict` |
| `debt_write_offs` / `DebtWriteOff` | Catatan penghapusan piutang tidak tertagih | Pelanggan, nominal, alasan, daftar ID transaksi, pelaku | Model tersedia; alur pengguna belum menjadi fitur UI/API aktif yang terverifikasi |
| `orders` / `Order` | Pesanan katalog/WhatsApp | `orderNo` unik, kontak, subtotal/total, status, pesan/URL WA, transaksi konversi | Tanpa `deletedAt`; kontak disalin sebagai snapshot |
| `order_items` / `OrderItem` | Baris pesanan | Produk, snapshot nama/SKU, qty, harga, total, stok saat order, HPP | Cascade dari order; produk `Restrict` |
| `shifts` / `Shift` | Rencana sesi kas dan laci | Pelaku buka/tutup, uang awal, kas terhitung, kas diharapkan, selisih | Tabel dan enum disiapkan; modul/controller/UI belum ada |
| `idempotency_keys` / `IdempotencyKey` | Penyimpanan respons idempoten | `(scope, key)` unik, hash payload, status/body respons, kedaluwarsa | Mencegah efek ganda; payload berbeda pada kunci sama ditolak |
| `document_sequences` / `DocumentSequence` | Penomoran bulanan | PK gabungan `(prefix, period)`, `lastValue` | Kenaikan atomik dalam transaksi; `prefix` huruf dan `period` `YYYY-MM` |
| `audit_logs` / `AuditLog` | Jejak audit domain | Pelaku, aksi, entitas, ID, nilai lama/baru, IP, UA, `requestId` | Append-only; data sensitif disanitasi sebelum disimpan |
| `app_state` / `AppState` | Status teknis/fitur | `key` unik, `value` JSON | Tidak tercampur pengaturan bisnis; dipakai untuk penanda internal seperti cutover |

### 6.4 Enumerasi Domain

| Enum | Nilai | Catatan Penggunaan |
|---|---|---|
| `UserRole` | `ADMIN`, `CASHIER` | Hak akses API dan UI |
| `PaymentMethod` | `CASH`, `TRANSFER`, `QRIS`, `DEBT` | POS UI hanya memakai tunai dan utang; transfer/QRIS tersedia di kontrak dan pencatatan manual pembayaran piutang, bukan gateway |
| `PaymentStatus` | `PAID`, `UNPAID`, `PARTIAL`, `WRITTEN_OFF` | Ringkasan status bayar transaksi; `WRITTEN_OFF` terkait konsep write-off yang belum menjadi alur pengguna aktif |
| `TransactionStatus` | `COMPLETED`, `VOIDED` | Hanya `COMPLETED` yang dibuat alur saat ini; void belum memiliki endpoint |
| `OrderStatus` | `PENDING_WA`, `WA_SENT`, `CONFIRMED`, `CONVERTED`, `CANCELLED` | Siklus order; perubahan status/konversi tersedia via API, UI belum ada |
| `StockMovementType` | `PURCHASE`, `SALE`, `RETURN`, `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`, `OPNAME`, `DAMAGE`, `EXPIRED` | Arah masuk/keluar diturunkan dari tipe |
| `UnitOfMeasure` | `PCS`, `PACK`, `KG`, `GRAM`, `LITER`, `ML`, `BOX`, `DOSE`, `RID` | Satuan kuantitas |
| `CustomerStatus` | `ACTIVE`, `BLOCKED` | Pelanggan blokir tidak boleh berutang baru |
| `ShiftStatus` | `OPEN`, `CLOSED` | Disiapkan di skema; modul/controller/UI tidak tersedia dan di luar ruang lingkup |
| `CategoryColor` | `DEFAULT`, `RED`, `ORANGE`, `AMBER`, `GREEN`, `TEAL`, `BLUE`, `INDIGO`, `PURPLE`, `PINK` | Penanda visual kategori |
| `AuditAction` | `CREATE`, `UPDATE`, `DELETE`, `LOGIN`, `LOGIN_FAILED`, `LOGOUT`, `REFRESH`, `VOID`, `STOCK_ADJUST`, `STOCK_OPNAME`, `DEBT_PAYMENT`, `DEBT_WRITEOFF`, `ORDER_STATUS`, `EXPORT`, `BULK_IMPORT` | Nilai aksi audit; tidak semua aksi memiliki alur aktif |
| `StockReferenceType` | `TRANSACTION`, `ORDER`, `OPNAME`, `MANUAL`, `PURCHASE` | Jenis dokumen sumber mutasi stok |

Kontrak enum di `packages/shared` dan enum Prisma harus sinkron. Perubahan salah satu sisi tanpa sisi lain berpotensi merusak validasi dan penyimpanan.

### 6.5 Aturan Integritas dan Konkurensi

1. **Stok tidak boleh negatif.** Pengurangan dilakukan dengan pembaruan bersyarat pada `products.stockQty`; bila baris yang cocok nol, transaksi database digulung. Baris `stock_movements` mencatat stok sebelum dan sesudah sebagai bukti.
2. **Ledger append-only.** Mutasi stok, item transaksi, pembayaran, alokasi, dan audit tidak dihapus dalam operasi normal. Koreksi dilakukan dengan baris baru atau status pembatalan yang dirancang, bukan `DELETE`.
3. **Nomor dokumen tanpa tabrakan.** `DocumentSequence` dinaikkan atomik berdasarkan `(prefix, period)` di dalam transaksi; constraint unik pada `invoiceNo` dan `orderNo` menjadi pengaman terakhir.
4. **Pencegahan transaksi ganda.** `(scope, key)` unik pada `idempotency_keys`; hash payload memastikan kunci yang sama tidak dipakai untuk isi berbeda. Respons pertama disimpan beserta status HTTP.
5. **Alokasi piutang.** Pembayaran mengunci pelanggan/transaksi yang relevan, memvalidasi total alokasi sama dengan nominal, lalu memperbarui sisa invoice. Constraint unik `(paymentId, transactionId)` mencegah alokasi ganda pada pasangan yang sama.
6. **Konversi order.** `Order.transactionId` unik mencegah satu order dikonversi dua kali. Idempotensi tambahan pada scope konversi mencegah efek ganda saat retry.
7. **Kuota kredit diperiksa server.** Batas kredit tidak disimpan sebagai saldo, melainkan dihitung dari transaksi terbuka dan diperiksa dalam alur kredit. Kondisi balapan perlu terus diuji dengan penguncian yang memadai.
8. **Single-row setting.** Migrasi menambahkan CHECK agar `settings.id` hanya bernilai 1.
9. **Soft delete tidak universal.** `Product`/`Customer`/`Category`/`User` memiliki `deletedAt`, tetapi `Order` tidak. Layanan order dan transaksi telah disesuaikan agar tidak memakai `deletedAt` pada `Order`; perbaikan ini tidak memerlukan perubahan skema atau migrasi.

### 6.6 Satuan Uang dan Konsistensi Numerik

Implementasi memiliki dua representasi yang perlu dicermati:

- **API dan mesin bersama** menggunakan integer **sen** untuk nominal transaksi agar penjumlahan, diskon basis poin, pajak, dan pembulatan tidak mengalami galat floating point. Field DTO seperti `amount`, `expectedTotal`, dan nominal pembayaran bertipe integer dengan batas maksimum.
- **Kolom Prisma** menggunakan `DECIMAL(14,2)`. Menurut komentar skema, kolom disimpan dalam satuan rupiah untuk kemudahan query/agregasi, sementara aplikasi mengenal integer sen. Namun, implementasi tidak mengonversi semua kelompok data dengan pola yang sama: nilai transaksi/piutang diisi dari representasi sen, sedangkan harga katalog dan HPP diperlakukan sebagai rupiah desimal.

Konsekuensi: mapper harus eksplisit dan teruji untuk setiap field. Risiko yang perlu dihilangkan adalah pembacaan ganda terhadap nilai yang sama (mis. menganggap `priceSell` sen padahal disimpan dalam rupiah) atau pembulatan yang terjadi dua kali. Rekomendasi jangka menengah adalah menetapkan satu konvensi penyimpanan (mis. semua integer sen atau semua `DECIMAL` rupiah dengan mapper tunggal) dan menambahkan uji properti/konversi pada batas API dan database.

Aturan basis poin juga perlu konsisten: `taxBps`, `discountBps`, `maxTransactionDiscountBps`, dan `cashRoundingStepSen` menggunakan basis poin/sen. Pajak toko dapat inklusif atau eksklusif sesuai `Setting`, dan nilai yang berlaku disalin ke transaksi agar perhitungan historis tidak berubah saat pengaturan diubah.

### 6.7 Indeks dan Kinerja Query

Indeks utama yang mendukung jalur operasional:

| Tabel | Indeks/pendekatan | Manfaat |
|---|---|---|
| `products` | `(categoryId, isActive)`, `(isPublic, isActive, isFeatured)`, `name`, `stockQty`, indeks GIN `searchVector` | Katalog, filter, pencarian, stok menipis |
| `stock_movements` | `(productId, createdAt)`, `(createdAt)`, `(refType, refId)` | Kartu stok dan penelusuran dokumen |
| `transactions` | `createdAt`, `transactionDate`, `(customerId, transactionDate)`, `(paymentStatus, dueDate)`, `invoiceNo` | Laporan harian, riwayat pelanggan, piutang jatuh tempo |
| `transaction_items` | `transactionId`, `productId`, `(productId, createdAt)` | Detail struk dan produk terlaris |
| `payment_allocations` | unik `(paymentId, transactionId)`, indeks `transactionId` | Integritas dan riwayat pembayaran invoice |
| `orders` | `(status, createdAt)`, `customerPhone`, `createdAt` | Daftar order berdasarkan status dan kontak |
| `audit_logs` | `(entity, entityId, createdAt)`, `(userId, createdAt)`, `createdAt`, `(action, createdAt)` | Penelusuran audit |
| `idempotency_keys` | unik `(scope, key)`, `expiresAt` | Lookup kunci dan pembersihan kedaluwarsa |

Pencarian produk memanfaatkan kolom `searchVector` (`tsvector`) yang diisi trigger SQL, dengan dukungan full-text search PostgreSQL berbahasa Indonesia sesuai konfigurasi migrasi. Prisma mendeklarasikannya sebagai `Unsupported` agar tidak dianggap drift; aplikasi tidak boleh menulis langsung ke kolom ini. Detail bahwa endpoint katalog saat ini mengambil data dan memfilter di klien harus diingat saat mengoptimalkan paginasi/skala data.

### 6.8 Riwayat Migrasi dan Pengelolaan Skema

| Migrasi | Fokus Perubahan | Dampak Implementasi |
|---|---|---|
| `0001_init` | Tabel inti, enum, relasi, indeks awal | Fondasi skema domain |
| `0002_domain_rules` | Aturan domain tambahan: constraint, indeks khusus, pencarian, aturan shift/idempotensi/setting | Menegakkan integritas yang tidak cukup di aplikasi |
| `0003_inventory_average_cost` | Dukungan HPP rata-rata, cutover biaya, snapshot HPP | Menambah dasar costing tanpa mengubah dokumen historis |

Prinsip operasional:

- Pengembangan menggunakan migrasi berversi; `prisma db push` tidak boleh dijadikan cara memperbarui skema produksi.
- Perubahan skema harus disertai perubahan enum/kontrak shared bila relevan dan pengujian integrasi.
- Kolom uang tidak boleh diubah menjadi `Float`.
- Sebelum deployment, migrasi dijalankan terkontrol dan backup dibuat. Perubahan destruktif harus melalui rencana rollback data.
- Perbaikan query `deletedAt` order dan konversi transaksi dilakukan di kode layanan tanpa menambah migrasi baru.

---

## 7. Diagram UML dan Alur Sistem

### 7.1 Diagram Use Case

```mermaid
flowchart LR
    Pelanggan(["Pelanggan"])
    Kasir(["Kasir"])
    Admin(["Admin / Owner"])

    subgraph Sistem["Aplikasi Web Warung Hoki Mart"]
        UC1(["Melihat dan mencari katalog"])
        UC2(["Melihat detail produk"])
        UC3(["Mengelola keranjang"])
        UC4(["Checkout dan membuka WhatsApp"])
        UC5(["Login petugas"])
        UC6(["Memproses transaksi POS"])
        UC7(["Melihat dan menerima pembayaran piutang"])
        UC8(["Mengelola pelanggan"])
        UC9(["Mengelola produk dan gambar"])
        UC10(["Mengelola kategori"])
        UC11(["Mengelola stok dan opname"])
        UC12(["Melihat dashboard"])
        UC13(["Melihat umur piutang"])
        UC14(["Mengelola pengguna dan pengaturan"])
        UC15(["Meninjau audit dan mengelola order"])
    end

    Pelanggan --> UC1
    Pelanggan --> UC2
    Pelanggan --> UC3
    Pelanggan --> UC4

    Kasir --> UC5
    Kasir --> UC6
    Kasir --> UC7
    Kasir --> UC8

    Admin --> UC5
    Admin --> UC9
    Admin --> UC10
    Admin --> UC8
    Admin --> UC11
    Admin --> UC12
    Admin --> UC13
    Admin --> UC14
    Admin --> UC15
    Admin --> UC7
```

Batasan diagram: kasir hanya dapat membuat/melihat pelanggan sesuai aturan API, tidak mengubah/menghapus data pelanggan. Sebagian use case admin (pengguna, pengaturan, audit, order) hanya tersedia melalui API karena belum memiliki halaman web; aging tampil di detail piutang, sedangkan endpoint aging hanya API.

### 7.2 Activity Diagram Checkout Publik

```mermaid
flowchart TD
    A["Pelanggan memilih produk di katalog"] --> B["Keranjang disimpan di localStorage"]
    B --> C["Pelanggan membuka /checkout"]
    C --> D{"Nama, telepon, dan item valid?"}
    D -- "Tidak" --> E["Tampilkan pesan validasi"]
    D -- "Ya" --> F["Kirim POST /orders"]
    F --> G{"Validasi server dan stok lolos?"}
    G -- "Tidak" --> H["Tampilkan kesalahan; keranjang dipertahankan"]
    G -- "Ya" --> I["Simpan order dan item; buat mutasi stok SALE"]
    I --> J["Kembalikan order, pesan, dan URL wa.me"]
    J --> K["Pelanggan membuka WhatsApp dan mengirim pesan"]
    K --> L["Keranjang dikosongkan"]
```

Catatan: tidak ada jaminan pelanggan benar-benar mengirim pesan WhatsApp setelah URL dibuat. Stok sudah berkurang pada langkah pembuatan order. Pembatalan order dapat dilakukan melalui `PATCH /orders/:id/status` oleh admin/kasir dan mengembalikan stok item melalui mutasi `RETURN`; belum ada halaman web khusus untuk alur ini.

### 7.3 Sequence Diagram Transaksi POS

```mermaid
sequenceDiagram
    actor Kasir
    participant POS as Halaman POS
    participant API as NestJS API
    participant DB as PostgreSQL

    Kasir->>POS: Pilih produk, jumlah, pelanggan, tunai/utang
    POS->>POS: Hitung pratinjau dengan calculateCart()
    Kasir->>POS: Tekan Bayar
    POS->>API: POST /transactions + Bearer + idempotencyKey + expectedTotal
    API->>DB: BEGIN dan periksa idempotency_keys
    alt Kunci sudah ada dengan payload sama
        DB-->>API: Respons pertama tersimpan
        API-->>POS: Kembalikan respons tersimpan tanpa efek baru
    else Kunci baru
        API->>DB: Kunci/periksa produk, stok, pelanggan, dan batas kredit
        API->>API: Hitung ulang total dan penyelesaian pembayaran
        alt Total berbeda dari expectedTotal
            API-->>POS: 409 TOTAL_MISMATCH dan rollback
            POS->>POS: Muat ulang harga lalu minta konfirmasi
        else Stok atau kredit tidak valid
            API-->>POS: Kesalahan domain dan rollback
        else Valid
            API->>DB: Simpan transaksi, item, pembayaran, mutasi stok, audit, idempotensi
            DB-->>API: COMMIT
            API-->>POS: Data transaksi dan struk
            POS-->>Kasir: Tampilkan struk dan kosongkan keranjang
        end
    end
```

### 7.4 Sequence Diagram Pembayaran Piutang

```mermaid
sequenceDiagram
    actor Petugas as Admin atau Kasir
    participant UI as Halaman Piutang
    participant API as Debts API
    participant DB as PostgreSQL

    Petugas->>UI: Buka detail pelanggan dan isi nominal/metode
    UI->>API: POST /debts/pay + Bearer + idempotencyKey
    API->>DB: BEGIN, periksa idempotensi scope DEBT_PAYMENT
    alt Kunci sama, payload sama
        API-->>UI: Respons pembayaran tersimpan
    else Kunci baru, payload valid
        API->>DB: Kunci pelanggan dan invoice terbuka
        API->>API: Validasi saldo, alokasi eksplisit atau FIFO
        API->>DB: Simpan debt_payment dan payment_allocations
        API->>DB: Perbarui outstanding, paid_total, payment_status, transaction_payments, audit
        API->>DB: Simpan respons idempotensi lalu COMMIT
        API-->>UI: Pembayaran berhasil dan saldo terbaru
        UI-->>Petugas: Tampilkan konfirmasi dan riwayat
    end
```

Jika nominal melebihi saldo, alokasi tidak sesuai, atau pelanggan tidak valid, transaksi database dibatalkan dan UI menampilkan kesalahan. Metode QRIS/transfer di sini hanya nilai yang dicatat manual.

### 7.5 State Machine Order

```mermaid
stateDiagram-v2
    [*] --> PENDING_WA : Order publik dibuat
    PENDING_WA --> WA_SENT : Pelanggan dianggap mengirim WhatsApp
    PENDING_WA --> CANCELLED : Pembatalan
    WA_SENT --> CONFIRMED : Konfirmasi penjual
    WA_SENT --> CANCELLED : Pembatalan
    CONFIRMED --> CONVERTED : Dikonversi menjadi transaksi POS
    CONFIRMED --> CANCELLED : Pembatalan
    CONVERTED --> [*]
    CANCELLED --> [*]
```

Diagram menggambarkan transisi yang divalidasi oleh service. Perbaikan query `deletedAt` pada daftar/detail/status/konversi order sudah diterapkan dan diuji di unit test API; alur end-to-end dengan PostgreSQL nyata dan halaman admin belum diverifikasi.

### 7.6 State Machine Transaksi dan Pembayaran

```mermaid
stateDiagram-v2
    [*] --> COMPLETED : POS berhasil menyimpan transaksi
    COMPLETED --> VOIDED : Pembatalan transaksi
    VOIDED --> [*]

    note right of VOIDED
        Enum VOIDED tersedia,
        tetapi endpoint dan UI void
        belum diimplementasikan.
    end note
```

Status pembayaran transaksi berkonsep:

- `PAID` untuk transaksi lunas pada saat dibuat atau setelah pelunasan.
- `UNPAID` untuk transaksi dengan kewajiban belum dibayar.
- `PARTIAL` untuk transaksi dengan pembayaran sebagian atau sisa utang.
- `WRITTEN_OFF` tersedia di enum untuk skenario penghapusan piutang, tetapi belum menjadi alur pengguna yang terverifikasi.

Transaksi yang lahir dari POS memiliki status `COMPLETED`; perubahan uang setelahnya berupa pembayaran piutang yang mengurangi `outstandingAmount`, bukan transaksi baru.

### 7.7 Activity Diagram Penerimaan Barang dan Perubahan Stok

```mermaid
flowchart TD
    A["Admin memilih produk dan jenis mutasi"] --> B{"Jenis mutasi?"}
    B -- "Masuk/pembelian" --> C["Validasi qty dan harga beli"]
    B -- "Keluar/rusak/kedaluwarsa" --> D["Validasi qty dan alasan"]
    B -- "Opname" --> E["Bandingkan stok fisik dan sistem"]
    C --> F{"Stok dan data valid?"}
    D --> F
    E --> G{"Ada selisih?"}
    G -- "Tidak" --> H["Tidak perlu mutasi"]
    G -- "Ya" --> I["Tentukan arah mutasi OPNAME"]
    F -- "Tidak" --> J["Tolak dan rollback"]
    F -- "Ya" --> K["Update cache stok bersyarat"]
    I --> K
    K --> L["Tulis stock_movements dan audit"]
    L --> M["Perbarui averageCost bila kaidah pembelian berlaku"]
    M --> N["Selesai"]
```

---

## 8. Rancangan API

### 8.1 Prinsip dan Konvensi

- **Base URL pengembangan:** `http://localhost:3000/api/v1`; Swagger UI di `/api/docs` pada lingkungan non-production.
- **Format:** JSON untuk request/response; multipart untuk unggah gambar produk.
- **Autentikasi:** `Authorization: Bearer <access_token>` untuk endpoint terproteksi. Login dan refresh bersifat publik.
- **Otorisasi:** role guard memeriksa `ADMIN`/`CASHIER`; endpoint publik memakai dekorator `@Public()`.
- **Envelope respons:** API membungkus respons sukses dan kesalahan secara konsisten. Klien harus membaca payload sesuai envelope dan tidak mengandalkan bentuk mentah Prisma.
- **Validasi:** DTO memvalidasi tipe, panjang, rentang, format UUID/telepon/tanggal, serta properti tak dikenal. Nilai nominal transaksi menggunakan integer sen dalam batas yang ditetapkan.
- **Idempotensi:** kunci dikirim di body sebagai `idempotencyKey` untuk operasi yang ditentukan. Namespace yang terverifikasi: `POS_TRANSACTION`, `DEBT_PAYMENT`, dan `ORDER_CONVERSION`. Payload sama dengan kunci sama menghasilkan replay; payload berbeda pada kunci sama ditolak.
- **Nomor dokumen:** dibuat server, tidak diterima dari klien.
- **Paginasi/filter:** endpoint daftar tertentu menerima pencarian/filter/paginasi. Parameter spesifik mengikuti DTO masing-masing; perubahan kontrak harus dicatat dan disinkronkan dengan frontend.
- **Kesalahan:** status HTTP mengikuti sifat kesalahan (400 validasi, 401 autentikasi, 403 otorisasi, 404 tidak ditemukan, 409 konflik/bisnis, 422 aturan domain tertentu, 500 internal). Kode mesin tertentu seperti `TOTAL_MISMATCH` dipakai untuk penanganan khusus di klien.

### 8.2 Daftar Endpoint

#### Autentikasi dan pengguna

| Metode | Path | Akses | Deskripsi |
|---|---|---|---|
| `POST` | `/auth/login` | Publik | Verifikasi kredensial dan menerbitkan access/refresh token |
| `POST` | `/auth/refresh` | Publik dengan refresh token | Rotasi token; mendeteksi penggunaan ulang |
| `POST` | `/auth/logout` | Terautentikasi | Mencabut refresh token sesi yang ditentukan |
| `POST` | `/auth/logout-all` | Terautentikasi | Mencabut seluruh refresh token pengguna |
| `GET` | `/users` | `ADMIN` | Daftar pengguna internal |
| `GET` | `/users/:id` | `ADMIN` | Detail pengguna |
| `POST` | `/users` | `ADMIN` | Membuat pengguna |
| `PATCH` | `/users/:id` | `ADMIN` | Mengubah profil/peran/status/password |
| `DELETE` | `/users/:id` | `ADMIN` | Menonaktifkan atau menghapus sesuai aturan layanan |

#### Katalog, kategori, dan produk

| Metode | Path | Akses | Deskripsi |
|---|---|---|---|
| `GET` | `/categories` | Terautentikasi | Daftar kategori |
| `GET` | `/categories/:id` | Terautentikasi | Detail kategori |
| `POST` | `/categories` | `ADMIN` | Membuat kategori |
| `PATCH` | `/categories/:id` | `ADMIN` | Mengubah kategori |
| `DELETE` | `/categories/:id` | `ADMIN` | Menghapus/menonaktifkan kategori |
| `GET` | `/products` | Publik | Daftar katalog; hanya `isActive=true`, `isPublic=true`, `deletedAt=null`; proyeksi field aman (id, sku, name, description, priceSell, stockQty, unit, imageUrl, category.name) |
| `GET` | `/products/:id` | Publik | Detail katalog dengan filter dan proyeksi aman yang sama; 404 untuk produk tidak aktif/privat/terhapus |
| `GET` | `/products/manage` | `ADMIN` | Daftar seluruh produk belum dihapus termasuk nonaktif/nonpublik, dengan field internal lengkap untuk halaman admin produk/stok |
| `GET` | `/products/pos` | `ADMIN`, `CASHIER` | Daftar produk aktif belum dihapus termasuk `isPublic=false`; field id, sku, name, priceSell, stockQty, unit, isActive, imageUrl, category.name; tanpa field biaya internal |
| `POST` | `/products` | `ADMIN` | Membuat produk dan stok awal melalui mutasi |
| `PATCH` | `/products/:id` | `ADMIN` | Mengubah produk, harga, flag, stok tercatat |
| `DELETE` | `/products/:id` | `ADMIN` | Menghapus lunak produk sesuai aturan |
| `POST` | `/products/upload-image` | `ADMIN` | Mengunggah gambar produk (multipart, validasi tipe/ukuran/signature) |
| `DELETE` | `/products/upload-image/:filename` | `ADMIN` | Menghapus berkas gambar yang tidak dipakai |

Catatan routing: route statis `manage` dan `pos` dideklarasikan sebelum `GET /products/:id` agar tidak tertangkap sebagai parameter `id`.

#### Pelanggan dan piutang

| Metode | Path | Akses | Deskripsi |
|---|---|---|---|
| `GET` | `/customers` | `ADMIN`, `CASHIER` | Pencarian/daftar pelanggan |
| `GET` | `/customers/:id` | `ADMIN`, `CASHIER` | Detail pelanggan |
| `POST` | `/customers` | `ADMIN`, `CASHIER` | Membuat pelanggan |
| `PATCH` | `/customers/:id` | `ADMIN` | Mengubah pelanggan, limit, status |
| `DELETE` | `/customers/:id` | `ADMIN` | Menghapus lunak pelanggan sesuai aturan |
| `GET` | `/customers/:id/debts` | `ADMIN`, `CASHIER` | Detail piutang dan riwayat pelanggan |
| `GET` | `/debts/customers` | `ADMIN`, `CASHIER` | Daftar pelanggan yang memiliki piutang |
| `POST` | `/debts/pay` | `ADMIN`, `CASHIER` | Menerima pembayaran utang dengan alokasi dan idempotensi |
| `GET` | `/debts/aging` | `ADMIN` | Rekap aging piutang per bucket |

#### Order dan transaksi

| Metode | Path | Akses | Deskripsi |
|---|---|---|---|
| `POST` | `/orders` | Publik | Membuat order katalog, item, mutasi stok, pesan WhatsApp |
| `GET` | `/orders` | `ADMIN`, `CASHIER` | Daftar order dengan filter/paginasi; query `deletedAt` sudah diperbaiki |
| `GET` | `/orders/:id` | `ADMIN`, `CASHIER` | Detail order beserta item dan metadata status |
| `PATCH` | `/orders/:id/status` | `ADMIN`, `CASHIER` | Mengubah status order sesuai transisi; pembatalan mengembalikan stok (`RETURN`) |
| `POST` | `/orders/:id/convert` | `ADMIN`, `CASHIER` | Mengonversi order `CONFIRMED` menjadi transaksi dengan idempotensi `ORDER_CONVERSION`; raw SQL tidak lagi memakai `deletedAt` |
| `POST` | `/transactions` | `ADMIN`, `CASHIER` | Membuat transaksi POS (wajib idempotensi) |
| `GET` | `/transactions` | `ADMIN`, `CASHIER` | Daftar transaksi dengan filter yang tersedia |
| `GET` | `/transactions/:id` | `ADMIN`, `CASHIER` | Detail transaksi dan pembayaran |

#### Persediaan, laporan, pengaturan, dan operasional

| Metode | Path | Akses | Deskripsi |
|---|---|---|---|
| `GET` | `/stock/movements` | `ADMIN` | Riwayat mutasi stok dengan filter produk/tanggal |
| `POST` | `/stock/adjustments` | `ADMIN` | Penyesuaian masuk/keluar, pembelian, retur, rusak, kedaluwarsa |
| `POST` | `/stock/opname` | `ADMIN` | Stok opname multi-produk |
| `GET` | `/stock/cutover` | `ADMIN` | Informasi/kesiapan data cutover HPP |
| `GET` | `/stock/cutover/status` | `ADMIN` | Status cutover biaya |
| `POST` | `/stock/cutover/activate` | `ADMIN` | Mengaktifkan kaidah biaya setelah syarat terpenuhi |
| `GET` | `/reports/dashboard` | `ADMIN` | Ringkasan operasional dashboard |
| `GET` | `/settings` | Terautentikasi | Pengaturan toko untuk tampilan/POS |
| `PATCH` | `/settings` | `ADMIN` | Mengubah pengaturan toko dan parameter transaksi |
| `GET` | `/audit` | `ADMIN` | Daftar log audit dengan filter yang tersedia |
| `GET` | `/health` | Publik | Status kesehatan aplikasi |

### 8.3 Kontrak Operasi Kritis

#### Pembuatan transaksi POS

Field penting pada body `POST /transactions`:

| Field | Tipe | Aturan |
|---|---|---|
| `lines` | array objek | Minimal 1 baris; tiap baris `productId` UUID, `qty` bilangan bulat >= 1, `discountBps` opsional dalam batas |
| `discountBps` | integer opsional | Diskon tingkat transaksi, dibatasi maksimum pengaturan/konstanta |
| `payments` | array objek | Minimal 1, maksimum 4; tiap elemen `method` salah satu enum, `amount` integer sen positif, `reference` opsional |
| `customerId` | UUID opsional | Wajib untuk skenario utang yang valid; pelanggan harus aktif |
| `dueDate` | ISO-8601 opsional | Jatuh tempo; bawaan domain 30 hari untuk utang |
| `note` | string opsional | Maksimum 500 karakter |
| `idempotencyKey` | string | Wajib, 8–120 karakter |
| `expectedTotal` | integer sen opsional | Bila ada, harus sama dengan total hasil hitung server |

API memeriksa ulang harga dan stok berdasarkan `productId`, sehingga harga dari body tidak dipakai sebagai sumber kebenaran. Mesin pembayaran menentukan kembalian, DP, dan utang. Nilai yang dikembalikan mencakup ringkasan transaksi, status pembayaran, item, pembayaran, dan informasi untuk struk.

#### Pembayaran utang

`POST /debts/pay` menerima pelanggan, nominal, metode, referensi, catatan, kunci idempotensi, dan secara opsional daftar alokasi. Bila daftar alokasi tidak dikirim, server mengalokasikan dari invoice terbuka paling lama. Bila dikirim, total alokasi harus tepat sama dengan nominal dan setiap invoice harus milik pelanggan serta memiliki sisa cukup. Respons memuat pembayaran, alokasi, dan kondisi piutang terbaru.

### 8.4 Idempotensi dan Penanganan Konflik

| Skenario | Perilaku Sistem |
|---|---|
| Request pertama dengan kunci baru berhasil | Efek disimpan, respons dicatat di `idempotency_keys` |
| Request diulang dengan kunci dan payload sama | Respons pertama dikembalikan; tidak ada penulisan baru |
| Kunci sama, payload berbeda | Ditolak sebagai konflik; kunci tidak menghasilkan efek baru |
| Request gagal sebelum commit (validasi/stok) | Tidak ada efek; kunci tidak disimpan sebagai sukses |
| Kunci sama dipakai setelah total harga berubah | Sistem menolak replay lama atau meminta klien memeriksa ulang; perbaikan harga harus diselesaikan sebelum retry berhasil |
| Dua request bersamaan dengan kunci sama | Dikunci di database sehingga hanya satu yang mengeksekusi efek; yang lain menunggu/memperoleh replay atau konflik |

Implementasi tidak boleh mengandalkan pencegahan klik ganda di frontend saja. Frontend tetap menonaktifkan tombol saat mengirim, tetapi jaminan utama ada di server.

### 8.5 Penanganan Kesalahan dan Konsistensi Klien

- Kesalahan validasi input dikembalikan sebagai 400 dengan rincian field.
- Pelanggaran aturan bisnis seperti stok tidak cukup, pelanggan diblokir, limit kredit terlampaui, atau total tidak cocok dikembalikan dengan status 4xx dan kode/pesan yang dapat ditindaklanjuti.
- Untuk `TOTAL_MISMATCH`, klien POS memuat ulang harga dan menampilkan konfirmasi sebelum transaksi dikirim ulang.
- Bila access token kedaluwarsa, API mengembalikan 401. Frontend belum memiliki mekanisme refresh otomatis; halaman POS/admin mengakhiri sesi lokal dan meminta login kembali. Refresh otomatis tetap menjadi pekerjaan perbaikan pada roadmap.
- POS memakai `/products/pos` dengan Bearer token; respons `401`/`403` dipetakan ke `SESSION_EXPIRED`, bukan ditampilkan sebagai kegagalan katalog biasa.
- Respons kesalahan tidak boleh membocorkan detail internal Prisma/stack trace pada produksi.

### 8.6 Keterbatasan Kontrak Saat Ini

1. Katalog publik sudah dibatasi oleh filter server dan proyeksi field aman; data internal hanya tersedia melalui endpoint berizin (`/products/manage`, `/products/pos` tanpa biaya).
2. Endpoint order terautentikasi sudah selaras dengan skema (tanpa `deletedAt`), tetapi belum ada UI pengelolaan order dan belum diuji end-to-end dengan database nyata.
3. Belum ada endpoint void transaksi, write-off piutang yang terdokumentasi sebagai alur aktif, atau modul shift.
4. Belum ada versioning semantik per endpoint selain prefix `/api/v1`; perubahan breaking harus dikomunikasikan manual.
5. Swagger tidak aktif di production, sehingga dokumentasi kontrak produksi memerlukan artefak OpenAPI terpisah.

---

## 9. Strategi PWA

### 9.1 Kondisi Aktual

Aplikasi memiliki sebagian fondasi PWA berupa manifest dan konfigurasi web yang mendukung pemasangan:

| Elemen | Nilai/Keberadaan Saat Ini | Penilaian |
|---|---|---|
| Manifest | `apps/web/public/manifest.json`, ditautkan pada metadata aplikasi | Ada |
| `name` / `short_name` | `Warung` / `Warung` | Tidak konsisten dengan merek Hoki Mart |
| `description` | `PWA POS untuk warung dan toko kelontong` | Terlalu sempit: aplikasi juga katalog dan piutang; perlu diperbarui |
| `start_url` | `/` | Sesuai halaman publik |
| `display` | `standalone` | Mendukung tampilan aplikasi terpasang |
| Warna | `background_color #ffffff`, `theme_color #0f172a` | Tersedia |
| Ikon 192×192 | `/icons/icon-192.png` | **Berkas tidak ditemukan** di `public` |
| Ikon 512×512 | `/icons/icon-512.png` | **Berkas tidak ditemukan** di `public` |
| Service worker | Tidak ada implementasi/registrasi | Tidak tersedia |
| Cache luring | Tidak ada | Tidak tersedia |
| Offline fallback | Tidak ada | Tidak tersedia |
| Build | Next `output: 'standalone'` | Mendukung deployment mandiri, bukan syarat PWA |

Akibatnya:

1. PWA **belum dapat dipastikan dapat dipasang**. Browser akan meminta ikon manifest; karena kedua URL ikon mengembalikan 404, pemeriksaan installability kemungkinan besar gagal. Status ini tidak boleh ditulis sebagai "sudah installable".
2. Tidak ada kemampuan offline. Tanpa service worker, permintaan jaringan yang gagal tidak memiliki fallback dan aplikasi tidak dapat memuat ulang halaman saat luring.
3. Manifest masih memakai identitas lama dan deskripsi yang tidak mencakup seluruh fungsi Hoki Mart.
4. Tidak ada strategi pembaruan cache, versi aset, atau penanganan deployment baru.

### 9.2 Tindak Lanjut PWA yang Dibatasi

Status PWA saat ini **sebagian** dan tidak boleh diklaim dapat dipasang atau memiliki mode luring. Tindak lanjut yang diperlukan hanya untuk mengoreksi fondasi yang sudah ada:

| Prioritas | Pekerjaan | Kriteria Selesai |
|---|---|---|
| P1 | Perbarui identitas manifest (`name`/`short_name` Hoki Mart dan deskripsi sesuai cakupan) | Nilai manifest sesuai merek dan fungsi aplikasi |
| P1 | Sediakan ikon 192×192 dan 512×512 yang valid di `public/icons/` | `GET /icons/icon-192.png` dan `icon-512.png` mengembalikan 200 dengan dimensi benar |
| P1 | Verifikasi instalabilitas atau koreksi klaim | Manifest tanpa URL ikon hilang; tidak ada klaim PWA aktif sebelum terverifikasi |

Service worker, cache offline, sinkronisasi latar belakang, dan outbox transaksi **tidak termasuk ruang lingkup revisi ini** dan tidak dijadwalkan. Aplikasi tetap memerlukan koneksi jaringan ke API untuk operasi normal.

### 9.3 Batasan Operasional PWA

1. Aplikasi tidak memiliki service worker, cache luring, atau antrean transaksi luring.
2. Token, data transaksi, piutang, pelanggan, dan audit tidak disimpan untuk mode offline.
3. Seluruh transaksi POS dan pembayaran piutang tetap dilakukan online melalui API dengan Bearer token dan idempotensi server.
4. Sampai ikon dan identitas manifest diperbaiki, aplikasi tidak boleh dipromosikan sebagai PWA installable.

### 9.4 Status Penutup

PWA tetap berstatus **sebagian**. Tindak lanjut dibatasi pada koreksi manifest/ikon dan verifikasi installability; tidak ada rencana service worker atau mode offline pada dokumen ini.

---

## 10. Keamanan dan Kepatuhan

### 10.1 Aset yang Dilindungi

| Aset | Lokasi | Sensitivitas | Ancaman Utama |
|---|---|---|---|
| Kredensial pengguna | `users.passwordHash`, refresh token hash | Tinggi | Pencurian hash/token, brute force |
| Token akses dan refresh | Respons auth, `localStorage` web | Tinggi | XSS, pencurian perangkat, sesi tidak dicabut |
| Data transaksi dan piutang | Tabel transaksi, pembayaran, alokasi | Tinggi | Manipulasi nominal, akses kasir tidak sah, duplikasi |
| Data pelanggan | Nama, telepon, alamat, catatan | Sedang-tinggi | Kebocoran data pribadi, akses berlebih |
| Biaya dan HPP | `priceBuy`, `averageCost`, `hppUnitCost`, cutover | Tinggi bagi bisnis | Kebocoran margin melalui endpoint publik atau UI |
| Stok | `stockQty`, mutasi | Sedang | Manipulasi stok, race condition |
| Konfigurasi toko | `settings` | Sedang | Perubahan pajak/pembulatan oleh pihak tidak berwenang |
| Audit log | `audit_logs` | Sedang | Penghapusan jejak, kebocoran data sensitif dalam snapshot |
| Gambar produk | `uploads` | Rendah-sedang | Berkas berbahaya, path traversal, penggunaan ulang nama |

### 10.2 Autentikasi dan Manajemen Sesi

**Yang sudah diterapkan:**

- Password tidak disimpan mentah. Implementasi password mendukung Argon2id untuk hash baru dan verifikasi kompatibilitas terhadap hash scrypt lama/seed. Komentar skema yang hanya menyebut scrypt perlu diselaraskan dengan perilaku layanan terbaru.
- Access token JWT berumur pendek dengan masa berlaku bawaan 15 menit; refresh token berumur panjang dengan masa berlaku bawaan 30 hari.
- Refresh token disimpan dalam bentuk hash SHA-256; token mentah hanya dikembalikan ke klien. Rotasi token dan pelacakan `familyId` mendukung deteksi penggunaan ulang dan pencabutan keluarga sesi.
- `logout` mencabut refresh token; `logout-all` mencabut seluruh sesi pengguna. Perubahan password dapat memaksa sesi lain berakhir melalui `passwordChangedAt`.
- `JWT_SECRET` wajib diisi; aplikasi tidak boleh diam-diam memakai nilai rahasia bawaan.
- Token tidak dikirim melalui cookie oleh API saat ini, melainkan di body dan disimpan frontend di `localStorage`.

**Celah dan rekomendasi:**

1. **Refresh otomatis belum diintegrasikan di web.** Access token kedaluwarsa akan membuat request gagal. Implementasikan mekanisme refresh satu kali per tab/peramban, antrean request, dan redirect ke login bila refresh gagal.
2. **Logout UI belum memanggil server.** Saat ini UI hanya menghapus `localStorage`; refresh token tetap berlaku di server sampai kedaluwarsa atau dicabut melalui API. Panggil `/auth/logout` (dan sediakan opsi logout semua perangkat).
3. **Penyimpanan token di `localStorage` rentan XSS.** Pertimbangkan access token di memori dan refresh token di cookie `HttpOnly`, `Secure`, `SameSite` dengan proteksi CSRF, atau minimal terapkan CSP ketat dan sanitasi. Jika berpindah ke cookie, desain CSRF harus ditambahkan.
4. **Penegakan lockout belum terlihat.** `failedLoginCount` dan `lockedUntil` ada di model, tetapi layanan login belum terbukti mengunci akun setelah percobaan gagal. Tambahkan rate limiting per akun/IP dan penguncian sementara; catat audit `LOGIN_FAILED`.
5. **Masa berlaku dan kunci rotasi harus dapat dikonfigurasi aman.** Pastikan secret produksi berbeda dari pengembangan, panjang acak kuat, dan rotasi direncanakan.

### 10.3 Otorisasi

- Guard global menerapkan autentikasi pada seluruh rute kecuali `@Public()`. Decorator peran membatasi `ADMIN` dan `CASHIER`.
- Admin mengelola master data, pengguna, pengaturan, stok, cutover, dashboard, aging, dan audit.
- Kasir dapat membuat transaksi POS, melihat/menambah pelanggan sesuai izin, melihat daftar/detail piutang, dan menerima pembayaran.
- Publik hanya boleh mengakses health, katalog, dan pembuatan order.
- Frontend menyembunyikan navigasi berdasarkan peran dan memiliki `AdminGate`, tetapi **frontend bukan batas keamanan**. Semua pemeriksaan harus tetap di server.

Kontrol otorisasi yang sudah diterapkan: `GET /products` dan `GET /products/:id` memfilter `isActive`, `isPublic`, dan `deletedAt` di server serta hanya mengembalikan field katalog aman. Data lengkap untuk admin hanya melalui `GET /products/manage` (`ADMIN`), sedangkan POS memakai `GET /products/pos` (`ADMIN`/`CASHIER`) tanpa field biaya. Batas keamanan tetap berada di server dan route, bukan pada penyembunyian kolom di UI.

### 10.4 Keamanan Input, Berkas, dan HTTP

| Kontrol | Implementasi | Catatan |
|---|---|---|
| Validasi DTO | `ValidationPipe` global dengan whitelist dan penolakan properti tak dikenal | Beberapa endpoint masih menerima objek longgar; perlu diperketat |
| Kontrak domain | Zod dan enum di paket shared | Pastikan semua jalur tulis memakai validasi yang setara |
| Query database | Prisma parameterized | Mengurangi risiko SQL injection; query mentah harus dihindari/ditinjau |
| Header HTTP | Helmet | Standar; CSP/permissions policy perlu ditinjau untuk deployment |
| CORS | Origin diizinkan saat ini `http://localhost:3001` dan `3002` | Harus dikonfigurasi dari env untuk domain produksi, bukan di-hard-code |
| Unggah gambar | Hanya JPG/PNG/WebP, maksimum 5 MB, validasi MIME dan signature berkas | Pastikan nama berkas dibuat server, bukan dari input klien; path traversal ditolak |
| Penyajian unggahan | Static `/uploads`, rewrite Next | Jangan menyajikan berkas aktif (HTML/SVG) dari direktori unggahan; batasi tipe |
| Penanganan error | Filter exception dan envelope | Pastikan detail internal tidak tampil di production |
| Rate limiting | Belum terverifikasi | Perlu untuk login, pembuatan order, dan pembayaran |
| CSRF | Risiko rendah saat ini karena Bearer token di header, bukan cookie | Menjadi wajib bila beralih ke cookie sesi |

### 10.5 Rahasia dan Konfigurasi

- `DATABASE_URL`, `JWT_SECRET`, kredensial seed, dan kunci layanan lain tidak boleh di-commit. `.env.example` hanya templat.
- Template env memuat opsi yang tidak dipakai implementasi (misalnya penyimpanan objek atau layanan antrean). Operator tidak boleh berasumsi fitur aktif hanya karena variabel ada.
- Untuk produksi, gunakan secret manager/platform, rotasi kredensial database, akun database dengan hak minimum, serta pembatasan akses ke host/port basis data.
- Seed pengembangan harus menggunakan password awal yang kuat atau mewajibkan pergantian; kredensial demo tidak boleh aktif di produksi.
- Log aplikasi harus menghindari token, password, isi body sensitif, dan data pelanggan yang tidak perlu.

### 10.6 Audit, Privasi, dan Kepatuhan

**Audit:**

- `audit_logs` mencatat aksi domain penting dengan pelaku, entitas, nilai lama/baru yang disanitasi, alamat IP, user agent, dan `requestId`.
- Kolom seperti `passwordHash` dan `tokenHash` dilarang masuk ke snapshot audit.
- Audit bersifat append-only. Akses daftar audit dibatasi admin, tetapi belum ada UI dan mekanisme ekspor/retensi yang terdokumentasi.

**Privasi:**

- Data pribadi yang diproses mencakup akun pengguna, nama/telepon/alamat pelanggan, kontak pada order, serta catatan transaksi.
- Tujuan pemrosesan adalah operasional toko, pemesanan, dan penagihan piutang. Tidak ada tujuan pemasaran atau pelacakan yang terlihat.
- Kebijakan retensi, dasar pemrosesan, prosedur permintaan akses/koreksi/penghapusan, dan pemberitahuan privasi belum menjadi artefak aplikasi.
- Untuk kepatuhan Indonesia (antara lain prinsip perlindungan data pribadi), implementasi perlu didukung kebijakan organisasi, pembatasan akses, retensi, dan keamanan proses. Dokumen ini tidak menyatakan aplikasi telah tersertifikasi atau sepenuhnya patuh tanpa penilaian hukum dan organisasi.

### 10.7 Daftar Risiko Keamanan dan Prioritas

| ID | Risiko | Tingkat | Mitigasi Saat Ini | Tindakan |
|---|---|---|---|---|
| SEC-01 | Katalog publik membocorkan biaya dan produk nonaktif/privat | Terkendali | `GET /products` dan `/products/:id` memfilter `isActive`/`isPublic`/`deletedAt` dan memakai proyeksi field aman; `/products/manage` hanya ADMIN; `/products/pos` tanpa biaya | Uji regresi berkelanjutan dan uji integrasi PostgreSQL nyata |
| SEC-02 | Token di `localStorage` dapat dicuri melalui XSS | Tinggi | Bearer token, React escaping | P1: CSP, evaluasi cookie httpOnly + CSRF, pembersihan sesi |
| SEC-03 | Logout UI tidak mencabut refresh token di server | Tinggi | Endpoint logout tersedia | P1: panggil logout server; logout-all; uji sesi |
| SEC-04 | Access token habis tanpa refresh otomatis | Sedang | Login ulang manual | P1: integrasikan refresh dan penanganan 401 terpusat |
| SEC-05 | Belum ada rate limit/penegakan lockout yang terverifikasi | Sedang-tinggi | Field lockout tersedia | P1: rate limit login/order/debt, lockout, pemantauan |
| SEC-06 | CORS/URL API masih hard-coded lokal | Sedang | Daftar origin lokal | P1: konfigurasi env, allowlist domain, tolak wildcard dengan kredensial |
| SEC-07 | Upload lokal tanpa isolasi domain mungkin menyajikan berkas berbahaya | Sedang | Validasi tipe, ukuran, signature | P1: nama acak, Content-Type aman, `X-Content-Type-Options`, pisahkan domain/object storage |
| SEC-08 | Validasi DTO tidak konsisten | Sedang | ValidationPipe dan Zod | P2: audit seluruh endpoint, hapus `any`, uji input negatif |
| SEC-09 | Audit belum memiliki UI/retensi; cakupan bergantung disiplin service | Sedang | Append-only audit | P2: tinjau cakupan, retensi, akses terbatas |
| SEC-10 | Tidak ada backup teruji/enkripsi terdokumentasi | Tinggi untuk kelangsungan | Tidak ada artefak | P1 produksi: backup terenkripsi, uji restore, akses minimum |
| SEC-11 | Rahasia/env dan seed berisiko salah konfigurasi | Sedang | JWT secret wajib | P1: secret manager, audit konfigurasi, rotasi |
| SEC-12 | Tidak ada pemantauan keamanan/error terpusat | Sedang | Log aplikasi | P2: log terstruktur, alert login gagal/error 5xx |

---

## 11. Deployment dan DevOps

### 11.1 Kondisi Repositori Saat Ini

| Aspek | Kondisi Aktual | Implikasi |
|---|---|---|
| Lingkungan pengembangan | Windows lokal; API dan web dijalankan sebagai proses terpisah; PostgreSQL melalui `DATABASE_URL` | Belum ada deskripsi image/container yang terverifikasi |
| Build web | Next.js `output: 'standalone'` | Dapat dipaketkan untuk server Node tanpa seluruh `node_modules` |
| Build API | NestJS dikompilasi ke JavaScript | Dapat dijalankan dengan Node produksi |
| Database | Prisma Migrate dengan tiga migrasi | Perubahan skema harus melalui `migrate deploy` terkontrol, bukan `db push` |
| Gambar produk | Disk lokal `uploads` | Harus berada pada volume persisten dan ikut backup |
| Reverse proxy/TLS | Tidak ada konfigurasi di repositori | Harus disediakan pada deployment |
| Docker/Compose | Tidak ada Dockerfile/compose yang terverifikasi | Blueprint hanya dapat menetapkan target, bukan mengklaim implementasi |
| CI/CD | `.github/workflows` tidak berisi workflow | Belum ada pipeline otomatis |
| `infra/` | Tidak ada berkas implementasi | Folder kosong bukan bukti provisioning |
| Monitoring | `/health` statis dan log proses | Belum ada metrik, tracing, atau alert |
| Backup | Tidak ada skrip terdokumentasi | Belum ada jaminan pemulihan |
| Konfigurasi domain | `API_ORIGIN` untuk rewrite unggahan; panggilan API web masih localhost | Perlu refactor konfigurasi sebelum rilis |

### 11.2 Target Topologi Produksi yang Diusulkan

Topologi berikut adalah **rancangan target** untuk deployment awal berskala kecil. Tidak boleh dibaca sebagai infrastruktur yang sudah berjalan.

```mermaid
flowchart TB
    Pengguna["Pengguna, kasir, dan admin"] -->|"HTTPS"| Proxy["Reverse proxy + TLS + rate limit dasar"]
    Proxy -->|"/"| Web["Next.js web standalone"]
    Proxy -->|"/api/v1 dan /uploads"| API["NestJS API"]

    Web -->|"fetch same-origin melalui rewrite"| Proxy
    API --> DB[("PostgreSQL terkelola atau volume persisten")]
    API --> Storage[("Volume unggahan persisten atau object storage")]
    API --> Logs[("Log dan metrik terpusat")]
    API --> Backup[("Backup terenkripsi di lokasi terpisah")]
    DB --> Backup
    Storage --> Backup

    Secrets["Secret manager / env terproteksi"] -.-> API
    Secrets -.-> Web
```

Penjelasan desain:

1. **Satu domain publik.** Menyajikan web pada `/` dan meneruskan `/api/v1`, `/api/docs` (hanya staging), `/uploads`, serta `/health` ke API menyederhanakan CORS. Frontend harus diubah agar memanggil URL relatif/same-origin atau `NEXT_PUBLIC_API_URL` yang dapat dikonfigurasi.
2. **TLS di reverse proxy.** Sertifikat otomatis (misalnya ACME) dan pemaksaan HTTPS. Aplikasi tidak perlu menangani sertifikat sendiri.
3. **Dua proses stateless.** Web dan API dapat dijalankan sebagai layanan terpisah; API tetap membutuhkan akses disk/object storage untuk unggahan dan akses database.
4. **Database persisten.** Deployment awal dapat memakai PostgreSQL pada VPS dengan volume dan backup, tetapi layanan database terkelola lebih disarankan untuk patch/backup otomatis.
5. **Static build terpisah.** Build web menghasilkan output standalone; API dijalankan dengan Node produksi. Keduanya membaca konfigurasi dari environment, bukan nilai localhost tertanam.

### 11.3 Strategi Konfigurasi Lingkungan

| Variabel/konfigurasi target | Dev | Staging/Production | Catatan |
|---|---|---|---|
| `DATABASE_URL` | PostgreSQL lokal | Database terkelola, TLS bila tersedia | Jangan gunakan akun superuser aplikasi |
| `JWT_SECRET` | Nilai dev acak | Rahasia 256-bit+ dari secret manager | Rotasi dan panjang dicek startup |
| Masa akses/refresh | Default dev | Pendek untuk akses, refresh sesuai kebijakan | Pastikan logout/refresh bekerja |
| `API_ORIGIN` (rewrite web) | `http://localhost:3000` | Domain internal API | Dipakai server Next |
| URL API publik web | Saat ini hard-coded | Same-origin `/api/v1` atau env | Perlu perubahan kode |
| Origin CORS | `localhost:3001/3002` | Domain web resmi saja | Perlu perubahan kode |
| Lokasi unggahan | Folder lokal | Volume persisten/object storage | Backup dan izin akses |
| Mode produksi | `NODE_ENV=development` | `production` | Menonaktifkan Swagger dan detail error |
| Port API/web | 3000/3001 | Mengikuti platform | Proxy meneruskan sesuai rute |

### 11.4 Pipeline CI/CD Target

Pipeline berikut perlu dibuat dan diuji; saat ini belum tersedia di repositori.

```mermaid
flowchart LR
    Commit["Commit / Pull Request"] --> Install["pnpm install --frozen-lockfile"]
    Install --> Checks["Typecheck, lint, unit test, build"]
    Checks --> Migrate["Uji migrasi pada database sementara"]
    Migrate --> Package["Build artefak web dan API"]
    Package --> Staging["Deploy staging otomatis"]
    Staging --> Smoke["Smoke test dan uji integrasi kritis"]
    Smoke --> Approval{"Approval manual production"}
    Approval --> Backup["Backup database dan aset"]
    Backup --> ProdMigrate["prisma migrate deploy"]
    ProdMigrate --> ProdDeploy["Deploy API dan web"]
    ProdDeploy --> Verify["Health check dan smoke test"]
```

Kriteria pipeline:

- Gagal cepat pada typecheck/test/build; tidak ada deploy bila migrasi tidak dapat diterapkan pada salinan skema.
- Migrasi database dijalankan sekali oleh job khusus sebelum aplikasi baru melayani trafik, dengan backup dan rencana rollback.
- Artefak build tidak memuat berkas `.env` atau rahasia.
- Deploy API dan web dikoordinasikan agar perubahan kontrak tidak menimbulkan ketidakcocokan.
- Smoke test minimal mencakup health, login, katalog publik, pembuatan order uji, transaksi uji di database staging, dan pembayaran utang uji.
- Deployment production memerlukan persetujuan dan memiliki catatan rilis.

### 11.5 Backup, Pemulihan, dan Kelangsungan Operasional

Target usulan untuk tahap produksi awal (bukan hasil pengukuran):

| Komponen | Strategi Backup | Target Pemulihan Usulan |
|---|---|---|
| PostgreSQL | Backup harian penuh + log/inkremental bila platform mendukung, disimpan terenkripsi di lokasi terpisah | RPO ≤ 24 jam untuk awal; RTO ≤ 4 jam |
| Gambar unggahan | Sinkronisasi/backup volume atau versioning object storage | Selaras dengan RPO database |
| Rahasia/konfigurasi | Disimpan di secret manager dengan akses teraudit | Dapat dipulihkan oleh operator berwenang |
| Kode/artefak | Repositori Git dan registry artefak berversi | Versi sebelumnya dapat di-deploy ulang |
| Audit log | Termasuk backup database; retensi sesuai kebijakan | Dapat dipulihkan bersama data |

Prosedur wajib sebelum produksi:

1. Uji restore database ke lingkungan terpisah secara berkala, bukan hanya memeriksa keberadaan file backup.
2. Catat langkah pemulihan, penanggung jawab, dan kontak darurat.
3. Uji rekonsiliasi stok dan piutang setelah restore.
4. Pastikan file unggahan dan database dipulihkan pada titik waktu yang konsisten.

### 11.6 Observabilitas dan Operasi Harian

| Kebutuhan | Kondisi Saat Ini | Target |
|---|---|---|
| Health check | `GET /health` | Health read-only; pisahkan liveness/readiness bila perlu dan cek koneksi DB pada readiness |
| Log | Log aplikasi | Log terstruktur dengan request ID, tanpa data sensitif; retensi dan pencarian |
| Metrik | Tidak ada | Tingkat error, latensi, jumlah transaksi gagal, koneksi DB, penggunaan disk unggahan |
| Alert | Tidak ada | Error 5xx berulang, disk hampir penuh, backup gagal, login gagal berlebihan |
| Audit operasional | Tabel audit tersedia | Prosedur peninjauan berkala dan ekspor terkendali |
| Pembersihan data | Idempotensi punya `expiresAt`, tetapi pekerja pembersih belum terverifikasi | Job berkala menghapus kunci kedaluwarsa dan token refresh kedaluwarsa sesuai retensi |
| Runbook | Belum ada | Prosedur deploy, rollback, restore, rotasi rahasia, penanganan insiden |

### 11.7 Checklist Kesiapan Rilis

**Harus selesai sebelum produksi:**

- [x] Filter publik dan proyeksi aman untuk katalog; unit test memastikan biaya dan produk privat tidak terekspos (uji integrasi live tetap diperlukan).
- [x] Perbaikan query endpoint order (`deletedAt`) dan konversi transaksi; unit test API lulus (uji integrasi PostgreSQL nyata tetap diperlukan).
- [ ] Konfigurasi URL API dan CORS berbasis environment; tidak ada localhost tertanam.
- [ ] Refresh/logout sesi berfungsi di UI; penanganan 401 terpusat.
- [ ] Rate limiting login dan perlindungan brute force.
- [ ] HTTPS, domain, secret manager, database terkelola/backup teruji.
- [ ] Ikon PWA valid atau klaim PWA/instalasi dihapus dari materi rilis.
- [ ] Migrasi diuji pada database staging; backup sebelum migrasi.
- [ ] Smoke test staging dan rencana rollback.
- [ ] Uji integrasi PostgreSQL nyata untuk katalog publik, endpoint `/products/manage` dan `/products/pos`, order, transaksi, dan piutang.
- [ ] Kebijakan akses database dan rotasi kredensial seed.

**Sebaiknya selesai segera setelah rilis awal:**

- [ ] Metrik/alert dasar dan job pembersihan data kedaluwarsa.
- [ ] Audit aksesibilitas dan pengujian browser/perangkat.

---

## 12. Roadmap dan Rekomendasi

### 12.1 Prinsip Prioritas

Urutan prioritas tidak ditentukan oleh fitur yang paling menarik, melainkan oleh risiko dan ketergantungan:

1. **Amankan dan stabilkan yang sudah ada.** Perbaikan filter katalog publik, pemisahan endpoint manage/POS, dan perbaikan query order telah diterapkan; pertahankan uji regresinya.
2. **Konsistensi uang dan stok tidak boleh dikompromikan.** Setiap perubahan pada transaksi, pembayaran, atau persediaan memerlukan pengujian konkurensi dan integritas dengan database nyata.
3. **Jangan mengklaim fitur yang belum dapat dipakai.** PWA offline, shift kasir, payment gateway, dan pengiriman pesan otomatis bukan fitur aktif dan tidak termasuk ruang lingkup revisi ini.
4. **Sederhanakan operasi.** Utamakan perbaikan risiko operasional (konfigurasi deployment, sesi habis, order menggantung, stok tidak sinkron) dibanding ekspansi fitur.
5. **Tambahkan fitur hanya dengan persetujuan eksplisit.** Dokumen ini tidak menambahkan rencana fitur baru; perubahan ruang lingkup harus disetujui, diuji, dan diperbarui pada dokumen ini.

### 12.2 Roadmap Berbasis Fase

| Fase | Fokus | Estimasi Relatif | Hasil Utama |
|---|---|---|---|
| Fase 0: Penutupan rilis | Konfigurasi URL/CORS, refresh/logout server di web, rate limit/lockout, uji integrasi PostgreSQL, CI/CD, backup/restore | Kecil-menengah | Aplikasi layak diuji di staging dan dapat dipulihkan |
| Fase 1: Kualitas dan operasi | Observabilitas, normalisasi satuan uang, pengetatan DTO/Zod, koreksi manifest/ikon PWA, uji aksesibilitas/browser | Menengah | Rilis berulang lebih aman dan terpantau |

Tidak ada fase tambahan untuk payment gateway, pengiriman otomatis, shift kasir, PWA offline/outbox, multi-cabang, atau perluasan lintas kanal.

### 12.3 Backlog Terperinci

| ID | Item | Prioritas | Status | Nilai | Kriteria Penerimaan Ringkas |
|---|---|---|---|---|---|
| R-01 | Filter publik dan proyeksi aman produk; endpoint manage/POS | P0 | Selesai (kode + unit test) | Menutup kebocoran biaya/produk privat | `GET /products` publik hanya aktif/publik/non-deleted dengan field aman; `/products/manage` ADMIN; `/products/pos` ADMIN/CASHIER tanpa biaya; uji regresi lulus; uji integrasi live ditambahkan |
| R-02 | Perbaikan query `deletedAt` pada order dan konversi transaksi | P0 | Selesai (kode + unit test) | Mengaktifkan alur order admin | `findAll()`/`findOne()`/`updateStatus()` dan raw SQL konversi tidak memakai `deletedAt`; tanpa migrasi; uji integrasi PostgreSQL nyata ditambahkan |
| R-03 | Konfigurasi URL API dan CORS berbasis env | P1 | Belum | Memungkinkan deployment | Tidak ada localhost hard-coded; staging berjalan dengan origin resmi |
| R-04 | Integrasi refresh dan logout server di web | P1 | Belum | Sesi aman dan pengalaman pengguna stabil | 401 memicu refresh sekali; gagal refresh mengarah ke login; logout mencabut sesi server |
| R-05 | Rate limit login/order/pembayaran dan lockout | P1 | Belum | Mengurangi brute force/abuse | Percobaan berlebih ditolak sementara; audit login gagal tersedia |
| R-06 | Uji integrasi transaksi, piutang, order, stok, produk | P1 | Belum | Keyakinan rilis | Skenario sukses/gagal, idempotensi, konkurensi, peran endpoint, dan rollback tercakup dengan PostgreSQL nyata |
| R-07 | Pipeline CI/CD | P1 | Belum | Mencegah regresi | PR menjalankan typecheck/test/build/migrasi; deploy staging otomatis |
| R-08 | Backup, restore, dan runbook | P1 | Belum | Kelangsungan bisnis | Backup terenkripsi terjadwal; restore teruji dan tercatat |
| R-09 | Observabilitas dasar | P2 | Belum | Deteksi gangguan | Health siap, log terstruktur, metrik error/latensi, alert dasar |
| R-10 | Normalisasi satuan uang | P2 | Belum | Menghilangkan risiko konversi | Satu konvensi internal terdokumentasi; semua boundary teruji |
| R-11 | Pengetatan DTO/Zod | P2 | Belum | Validasi konsisten | Tidak ada DTO longgar pada endpoint tulis; input negatif diuji |
| R-12 | Koreksi manifest dan ikon PWA yang sudah ada | P1 | Belum | Konsistensi identitas dan klaim | Nama/deskripsi Hoki Mart; ikon 192/512 valid; klaim instalasi hanya setelah terverifikasi |
| R-13 | Audit aksesibilitas dan matriks browser | P2 | Belum | Kualitas pengguna | Temuan kritis/tinggi ditutup; browser utama diuji |

### 12.4 Indikator Keberhasilan Teknis

| Area | Indikator yang Diusulkan |
|---|---|
| Keamanan | Nol temuan kebocoran biaya/produk pada uji katalog; seluruh endpoint sensitif memiliki uji peran; tidak ada sesi yang tetap hidup setelah logout server diintegrasikan |
| Keandalan | 100% transaksi uji konkurensi tidak menggandakan stok/uang; seluruh pembayaran lulus uji alokasi dan rollback |
| Kualitas rilis | Semua PR lulus typecheck, unit, integrasi, build; tidak ada migrasi tanpa backup |
| Operasional | Dashboard dan alert dasar tersedia; waktu deteksi gangguan dan waktu pemulihan diukur |
| PWA | Manifest dan ikon konsisten; instalabilitas diverifikasi bila diklaim; tidak ada klaim mode offline |
| Pengalaman pengguna | Sesi kedaluwarsa ditangani jelas; kesalahan harga/stok memiliki pesan jelas; endpoint order teruji di integrasi |

---

## 13. Matriks Perubahan dan Ketertelusuran

### 13.1 Perubahan dari Blueprint Versi 1.0 ke Implementasi Revisi

| Topik | Blueprint 1.0 / Ekspektasi Lama | Revisi 2.1 Berbasis Implementasi | Alasan/Dampak |
|---|---|---|---|
| Cakupan tenant | Multi-tenant dengan RLS | Satu toko, satu basis data, tanpa `tenant_id` | Sesuai skala operasional; mengurangi kompleksitas |
| Laporan keuangan | SAK EMKM, laba rugi, arus kas, neraca | Dihapus dari fitur aktif; hanya dashboard | Implementasi laporan telah dibersihkan; fokus operasional |
| HPP | Laporan HPP dan/atau costing | HPP rata-rata internal + cutover, snapshot biaya | Mendukung penilaian persediaan tanpa laporan formal |
| Struktur order | Item JSONB | `order_items` ternormalisasi + snapshot | Integritas relasional dan analisis produk |
| Katalog dan produk | Satu endpoint katalog publik | `GET /products` dan `/products/:id` publik terfilter dengan proyeksi aman; `GET /products/manage` ADMIN; `GET /products/pos` ADMIN/CASHIER | Memisahkan data publik, admin, dan POS serta menutup kebocoran biaya |
| Perbaikan order | Query memakai `deletedAt` yang tidak ada di skema | Query order dan raw SQL konversi disesuaikan tanpa migrasi | Menghilangkan error skema tanpa perubahan database |
| Piutang | Saldo di pelanggan, relasi sederhana | Saldo dari transaksi + alokasi pembayaran banyak-ke-banyak | Mendukung pembayaran sebagian dan FIFO tanpa data basi |
| Stok | Kolom stok sebagai sumber utama | Ledger `stock_movements` + cache `stockQty` | Auditabilitas dan keamanan konkurensi |
| Idempotensi | Tidak menjadi fokus utama | Tabel idempotensi untuk POS, pembayaran, konversi order | Mencegah duplikasi keuangan |
| Penomoran | Berpotensi berbasis hitungan aplikasi | `DocumentSequence` atomik per bulan | Aman terhadap dua kasir bersamaan |
| Sesi | JWT stateless | JWT + refresh token berotasi, hash, deteksi reuse | Memungkinkan logout dan pencabutan sesi |
| Redis/BullMQ | Direncanakan untuk antrean | Tidak digunakan | Tidak ada kebutuhan asinkron aktif |
| Payment gateway | Midtrans/Xendit/QRIS otomatis | Tidak termasuk ruang lingkup; pencatatan manual metode transfer/QRIS hanya pada pembayaran piutang | Tidak ada integrasi dan rekonsiliasi |
| WhatsApp | Cloud API dan/atau deep link | Deep link `wa.me` aktif | Pengiriman otomatis dan pengingat tidak termasuk ruang lingkup |
| Laporan aging | Halaman laporan | API aging admin; halaman khusus dihapus; panel umur piutang ada di detail piutang | Dashboard dan detail piutang tetap memuat ringkasan aging |
| PWA | PWA lengkap dengan offline | Manifest saja; ikon hilang, tanpa service worker | Status sebagian; instalasi belum terverifikasi; offline di luar ruang lingkup |
| UI kit/state | shadcn, Zustand, React Query, Recharts, jsPDF | Komponen lokal, Context/reducer, `fetch` | Mengikuti implementasi aktual; sebagian dependensi tidak dipakai |
| Storage | MinIO/S3 | Disk lokal | Cukup untuk satu instance; perlu volume dan backup |
| Deployment | Docker/CI/monitoring | Belum ada artefak; menjadi target | Tidak boleh diklaim aktif |
| ERD | Sebagian konseptual | Mengikuti skema Prisma aktual dan migrasi | Dokumen dapat ditelusuri ke kode |

### 13.2 Ketertelusuran Kebutuhan ke Artefak

| Kebutuhan | Implementasi Utama | Bukti/Verifikasi |
|---|---|---|
| Katalog, keranjang, checkout | `apps/web/src/app/page.tsx`, `products`, `cart`, `checkout`; `products`/`orders` API; shared | Peninjauan kode; test yang tersedia; perlu uji E2E |
| Autentikasi/RBAC | `modules/auth`, `common` guard, `AdminGate`, halaman login | Unit test tersedia; celah refresh/logout UI |
| Dashboard | `reports.controller.ts`, `reports.service.ts`, `/admin` | Test dashboard tersedia; endpoint lain telah dihapus |
| Produk/kategori/pelanggan | Modul masing-masing; halaman `/admin/products` dan `/admin/stock` memakai endpoint `GET /products/manage`; halaman POS memakai endpoint `GET /products/pos` | API dan UI ada; katalog publik terfilter dengan proyeksi aman; unit test regresi lulus |
| Stok/HPP/cutover | `modules/stock`, `stock_movements`, `StockService` | Unit test tersedia; cutover produksi belum diuji dengan data nyata |
| POS | `transactions` API, halaman `/pos`, shared `calculateCart`/pembayaran | Unit test transaksi dan domain; POS memakai Bearer + `SESSION_EXPIRED`; perlu integrasi konkurensi |
| Piutang | `debts` API, `TransactionPayment`/`DebtPayment`/alokasi, halaman piutang | Unit test tersedia; detail piutang menampilkan umur piutang; halaman aging khusus dihapus |
| Order | `orders` API, `Order`/`OrderItem`, checkout WhatsApp, konversi transaksi | Perbaikan `deletedAt` selesai dan unit test lulus; belum ada UI order dan E2E live |
| PWA | `manifest.json`, metadata | Ikon tidak ditemukan; tidak ada service worker; offline di luar ruang lingkup |
| Deployment | Next standalone, Prisma migrations | Belum ada Docker/CI/infra nyata |

### 13.3 Prinsip Ketertelusuran Dokumen

Setiap klaim status dalam dokumen ini mengikuti aturan:

- **Aktif** hanya jika ada bukti kode yang dirutekan dan, untuk fitur UI, halaman/komponen yang menggunakannya.
- **Aktif (API saja)** jika endpoint ada tetapi tidak ada layar pengguna.
- **Internal** jika logika berjalan sebagai pendukung fitur lain dan tidak memiliki layar laporan.
- **Dihapus** hanya jika kode/route telah dihapus dari implementasi.
- **Tidak tersedia** tidak boleh dihitung sebagai fitur selesai.
- **Belum terverifikasi** digunakan ketika ada kode tetapi integrasi/konfigurasi belum terbukti berjalan.

### 13.4 Riwayat Revisi Dokumen

| Versi | Tanggal | Perubahan |
|---|---|---|
| 1.0 | Mengikuti dokumen lama | Blueprint awal berbasis rencana; sebagian fitur dan stack tidak sesuai implementasi akhir |
| 2.0 | 23 Desember 2026 | Revisi menyeluruh berbasis audit lokal; pembaruan stack, arsitektur, ERD, API, keamanan, PWA, deployment, roadmap, serta pembersihan fitur laporan |
| 2.1 | 23 Desember 2026 | Penyelarasan katalog publik aman, endpoint `/products/manage` dan `/products/pos`, perbaikan query `Order` tanpa migrasi, serta pembersihan rencana fitur yang tidak disetujui |

---

## 14. Lampiran Verifikasi

### 14.1 Bukti yang Ditinjau

| Artefak | Lokasi | Fokus Pemeriksaan |
|---|---|---|
| Skema Prisma | `apps/api/prisma/schema.prisma` | Model, enum, relasi, komentar desain, satuan uang |
| Migrasi | `apps/api/prisma/migrations/0001_init`, `0002_domain_rules`, `0003_inventory_average_cost` | Urutan evolusi skema dan aturan domain |
| Seed | `apps/api/prisma/seed.ts` | Data awal dan kompatibilitas autentikasi |
| Bootstrap API | `apps/api/src/main.ts`, `app.module.ts` | Prefix, CORS, Helmet, Swagger, static upload, guard |
| Modul API | `apps/api/src/modules/**` | Controller, DTO, service, transaksi, idempotensi, peran |
| Frontend | `apps/web/src/app/**`, `components/**`, `lib/**` | Route, peran UI, cart, sesi, POS, piutang, checkout |
| Konfigurasi web | `apps/web/next.config.mjs`, `apps/web/public/manifest.json` | Standalone, rewrite unggahan, manifest PWA |
| Paket shared | `packages/shared/src/**` | Enum, uang, keranjang, pembayaran, pesan WhatsApp |
| Workspace | `package.json`, `apps/api/package.json`, `apps/web/package.json`, `packages/shared/package.json`, `pnpm-workspace.yaml`, `turbo.json` | Stack, script, dependensi |
| Operasional | `.github/`, `infra/`, `scripts/` | Ketersediaan CI/CD, infrastruktur, dan skrip bantu |
| Dokumentasi lama | `Blueprint_Aplikasi_Web_Warung.md` | Perbandingan lingkup dan perubahan |

### 14.2 Status Verifikasi Teknis Terbaru

Berdasarkan verifikasi setelah perbaikan katalog publik, endpoint manage/POS, order, dan transaksi:

| Pemeriksaan | Status | Catatan |
|---|---|---|
| Typecheck API | Lulus | `tsc --noEmit` dengan binary lokal workspace |
| Typecheck web | Lulus | `tsc --noEmit` dengan binary lokal workspace |
| Test API | Lulus, 115 test / 18 file | Mencakup produk, route/peran, order, transaksi, dan layanan domain terkait |
| Test web | Lulus, 62 test / 5 file | Mencakup helper dan halaman terkait, termasuk detail produk |
| ESLint file terkait | Lulus | Dijalankan dengan `--max-warnings=0` pada file yang diubah |
| Test/build shared | Tidak dijalankan ulang pada verifikasi terakhir | Catatan verifikasi sebelumnya: 145 test shared lulus; jalankan ulang sebelum rilis |
| Uji E2E live PostgreSQL/server | Belum dilakukan | Unit test tidak menggantikan pembuktian alur end-to-end |

Lulusnya unit test tidak sama dengan terbuktinya seluruh alur end-to-end. Uji integrasi dengan PostgreSQL nyata, browser, dan perangkat tetap diperlukan. Verifikasi ini tidak mengubah kode aplikasi di luar file terkait dan tidak mengubah skema database.

### 14.3 Daftar Hal yang Belum Terverifikasi atau Perlu Diuji

| Area | Alasan Belum Terverifikasi | Pengujian yang Diperlukan |
|---|---|---|
| Endpoint order admin (daftar/detail/status/konversi) | Bug `deletedAt` sudah diperbaiki di kode dan unit test lulus, tetapi belum ada uji E2E live | Uji integrasi PostgreSQL nyata termasuk pembatalan/pengembalian stok, konversi, idempotensi, dan rollback |
| Filter dan keamanan katalog publik serta endpoint manage/POS | Filter dan proyeksi aman sudah diterapkan dan diuji unit; belum ada uji API live dengan database | Uji peran dan respons API nyata: produk nonaktif/privat/terhapus tidak muncul di katalog; `/products/manage` ADMIN; `/products/pos` ADMIN/CASHIER tanpa biaya |
| Refresh/logout sesi di web | UI belum memanggil refresh/logout server | Uji kedaluwarsa token, multi-tab, logout, revoke keluarga token |
| Lockout login | Field tersedia, penegakan belum terlihat | Uji percobaan gagal berulang dan rate limit |
| Konkurensi POS dan pembayaran utang | Unit test tidak menggantikan transaksi PostgreSQL nyata | Uji paralel dua kasir, dua pembayaran, stok terakhir, retry idempotensi |
| Cutover HPP dengan data nyata | Alur sensitif dan bergantung data historis | Uji staging dengan salinan data, verifikasi snapshot dan rollback |
| Perhitungan pajak/pembulatan lintas mode | Perlu kasus batas | Uji properti untuk inklusif/eksklusif, diskon, pembulatan kas, batas maksimum |
| Konsistensi satuan uang | Ada dua konvensi representasi | Uji konversi pada API, database, struk, pembayaran, HPP |
| PWA dan instalasi | Ikon tidak ada; service worker tidak tersedia dan di luar ruang lingkup | Uji manifest, ikon 200, Lighthouse, instalasi perangkat bila PWA diklaim |
| Kinerja dan skalabilitas | Tidak ada pengukuran beban | Uji beban katalog, POS, dashboard; ukur p95 dan pertumbuhan indeks |
| Aksesibilitas | Belum ada audit | Audit WCAG/axe dan uji keyboard/pembaca layar |
| Matriks browser/perangkat | Belum diuji | Uji Chrome, Edge, Firefox, Safari/Android target |
| Backup/restore | Belum ada artefak | Uji restore penuh dan rekonsiliasi data |
| Cutover produksi dan migrasi | Belum ada runbook | Latihan staging, checklist, penanggung jawab |
| Kepatuhan privasi | Kebijakan organisasi belum ada | Tinjauan retensi, dasar pemrosesan, hak subjek data |

### 14.4 Glosarium

| Istilah | Arti dalam Dokumen |
|---|---|
| Aging piutang | Pengelompokan umur piutang berdasarkan jatuh tempo/umur invoice: `current`, `d1_30`, `d31_60`, `d61_90`, `d90_plus` |
| Average cost / HPP rata-rata | Biaya rata-rata tertimbang persediaan yang menjadi dasar snapshot HPP |
| Basis poin (bps) | Satuan perseratus persen; 100 bps = 1%, 1100 bps = 11% |
| Cutover biaya | Aktivasi kaidah HPP rata-rata dan pengisian dasar biaya yang konsisten |
| Deep link WhatsApp | Tautan `wa.me` yang membuka percakapan dengan pesan terisi; pengguna tetap menekan kirim |
| FIFO alokasi | Pelunasan piutang dengan mengalokasikan pembayaran ke invoice tertua lebih dahulu |
| HPP | Harga Pokok Penjualan; dalam revisi ini menjadi data internal, bukan laporan formal |
| Idempotensi | Sifat operasi yang aman diulang dengan kunci sama tanpa menggandakan efek |
| Ledger | Catatan peristiwa append-only, khususnya mutasi stok |
| PWA | Progressive Web App; kemampuan aplikasi web untuk dipasang dan (bila dilengkapi) bekerja luring |
| RPO | Recovery Point Objective; toleransi kehilangan data |
| RTO | Recovery Time Objective; target waktu pemulihan layanan |
| Snapshot | Salinan nilai pada saat dokumen dibuat agar tidak berubah oleh perubahan master |
| Soft delete | Penandaan `deletedAt` alih-alih penghapusan fisik |
| Standalone output | Mode build Next.js yang menghasilkan server mandiri |
| Write-off | Penghapusan piutang tak tertagih dari posisi operasional, tanpa menghapus jejak |

### 14.5 Ringkasan Keputusan untuk Pembaca Teknis dan Nonteknis

1. **Sistem sudah memiliki inti operasional yang kuat:** katalog publik aman, order WhatsApp dengan pengelolaan lanjutan via API, POS dengan perhitungan uang terpusat, persediaan berbasis mutasi, piutang dengan alokasi dan idempotensi, serta dashboard admin.
2. **Batasan harus dibaca jujur:** laporan akuntansi formal, PWA offline, shift, payment gateway, dan pemrosesan pesan/otomasi WhatsApp bukan fitur aktif dan tidak termasuk ruang lingkup revisi ini.
3. **Perbaikan utama sudah diterapkan:** katalog publik kini terfilter dan aman, endpoint manage/POS terpisah sesuai peran, serta query order dan konversi transaksi tidak lagi memakai `deletedAt`. Risiko tersisa adalah sesi web yang belum terkelola penuh, konfigurasi deployment yang masih lokal, lockout/rate limit, dan belum adanya uji integrasi live.
4. **Urutan tindakan yang disarankan:** selesaikan konfigurasi deployment dan sesi web, tambahkan uji integrasi PostgreSQL, siapkan CI/CD serta backup, lalu lakukan observabilitas dan perbaikan kualitas. Fitur baru tidak diusulkan pada revisi ini.
5. **Blueprint ini adalah baseline implementasi:** setiap perubahan yang disetujui harus memperbarui dokumen ini beserta status, diagram, dan bukti verifikasinya.

---

*Dokumen ini merupakan revisi berbasis implementasi lokal Hoki Mart. Status fitur, risiko, dan roadmap wajib ditinjau ulang apabila kode, skema, atau konfigurasi berubah.*

