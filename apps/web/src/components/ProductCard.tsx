'use client';

import Link from 'next/link';
import { useCart } from '@/lib/cartStore';
import ProductImage from './ProductImage';

export type ProductCardProps = {
  id: string;
  name: string;
  price: number;
  stock: number;
  unit: string;
  category: string;
  imageUrl: string | null;
  sku: string;
};

function formatRupiah(value: string | number): string {
  const n = Number(value) / 100;
  if (!Number.isFinite(n)) return 'Rp —';
  return `Rp ${n.toLocaleString('id-ID')}`;
}

export default function ProductCard({
  id,
  name,
  price,
  stock,
  unit,
  category,
  imageUrl,
  sku,
}: ProductCardProps) {
  const { addItem } = useCart();

  const isLow = stock <= 10 && stock > 0;
  const isOut = stock <= 0;
  const stockLabel = isOut ? 'Stok habis' : isLow ? 'Stok menipis' : 'Stok ready';
  const stockTone = isOut
    ? 'bg-red-100 text-red-700'
    : isLow
      ? 'bg-amber-100 text-amber-800'
      : 'bg-[#e8efe6] text-[#4c6b4f]';

  const handleAddToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    addItem({ id, name, price, stock, unit, category, imageUrl, sku, qty: 1 });
  };

  return (
    <Link
      href={`/products/${id}`}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[#e6ddc8] bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:border-[#c9d9c4] hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7fa083] focus-visible:ring-offset-2"
    >
      <ProductImage
        src={imageUrl}
        alt={name}
        className="aspect-[4/3] w-full border-b border-[#f0e9da]"
        category={category}
        sku={sku}
      />
      <div className="flex flex-1 flex-col gap-2.5 p-4 sm:p-5">
        <span className="w-fit max-w-full truncate rounded-full bg-[#eef4ea] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#5c7a5f]">
          {category}
        </span>
        <h3 className="line-clamp-2 min-h-10 text-sm font-semibold leading-5 text-[#26332a] group-hover:text-[#4c6b4f]">
          {name}
        </h3>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-1">
          <p className="text-lg font-bold text-[#3f5d43] sm:text-xl">{formatRupiah(price)}</p>
          <span
            className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${stockTone}`}
          >
            {stockLabel}
          </span>
        </div>
        <p className="text-xs text-[#8a8f7d]">
          Stok: {stock.toLocaleString('id-ID')} {unit}
        </p>
        <button
          type="button"
          onClick={handleAddToCart}
          disabled={stock <= 0}
          className="mt-2 w-full rounded-xl bg-[#5c7a5f] py-2.5 text-sm font-medium text-white transition hover:bg-[#4c6b4f] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {stock <= 0 ? 'Stok Habis' : 'Tambah ke Keranjang'}
        </button>
      </div>
    </Link>
  );
}
