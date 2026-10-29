-- ═══════════════════════════════════════════════════════════════════════════════
-- 0003_inventory_average_cost — HPP rata-rata tertimbang
-- ═══════════════════════════════════════════════════════════════════════════════
-- Kolom biaya sengaja nullable. NULL berarti "belum ada dasar biaya" (transaksi
-- lama / sebelum cutover), bukan nol. Nilai nol akan membuat laporan laba rugi
-- terlihat terlalu untung, jadi jangan pernah mengisi default 0.
--
-- Migrasi ini hanya menambah kolom dan constraint. Aktivasi cutover, pengisian
-- saldo awal, dan perhitungan averageCost dilakukan aplikasi setelah nilai
-- persediaan awal disetujui.
-- ═══════════════════════════════════════════════════════════════════════════════

ALTER TABLE "products" ADD COLUMN "averageCost" DECIMAL(14,2);

ALTER TABLE "transaction_items" ADD COLUMN "hppUnitCost" DECIMAL(14,2);

ALTER TABLE "order_items" ADD COLUMN "hppUnitCost" DECIMAL(14,2);

ALTER TABLE "products"
  ADD CONSTRAINT "products_averageCost_nonneg"
  CHECK ("averageCost" IS NULL OR "averageCost" >= 0);

ALTER TABLE "transaction_items"
  ADD CONSTRAINT "transaction_items_hppUnitCost_nonneg"
  CHECK ("hppUnitCost" IS NULL OR "hppUnitCost" >= 0);

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_hppUnitCost_nonneg"
  CHECK ("hppUnitCost" IS NULL OR "hppUnitCost" >= 0);

-- Laporan HPP hanya membaca baris yang sudah punya biaya. Partial index ini
-- menjaga query periode tetap ringan tanpa mengindeks transaksi lama yang NULL.
CREATE INDEX "transaction_items_hpp_report"
  ON "transaction_items" ("transactionId")
  WHERE "hppUnitCost" IS NOT NULL;

COMMENT ON COLUMN "products"."averageCost" IS
  'HPP rata-rata tertimbang dalam rupiah. NULL = belum ada dasar biaya.';
COMMENT ON COLUMN "transaction_items"."hppUnitCost" IS
  'HPP per unit dalam rupiah saat transaksi dibuat. NULL = sebelum cutover/tanpa dasar biaya.';
COMMENT ON COLUMN "order_items"."hppUnitCost" IS
  'HPP per unit dalam rupiah saat pesanan dibuat, dipakai saat konversi ke transaksi.';
