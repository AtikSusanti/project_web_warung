'use client';

import { useMemo, useState } from 'react';

type ProductImageProps = {
  src: string | null;
  alt: string;
  className?: string;
  category?: string;
  sku?: string;
};

function getLocalImageUrls(sku?: string): string[] {
  const normalizedSku = sku?.trim();
  if (!normalizedSku) return [];
  return [`/images/products/${normalizedSku}.webp`, `/images/products/${normalizedSku}.svg`];
}

export default function ProductImage({ src, alt, className = '', sku }: ProductImageProps) {
  const sources = useMemo(() => {
    const candidates = [src?.trim(), ...getLocalImageUrls(sku)].filter((value): value is string =>
      Boolean(value),
    );
    return Array.from(new Set(candidates));
  }, [src, sku]);

  const [failedSources, setFailedSources] = useState<string[]>([]);
  const activeSource = sources.find((source) => !failedSources.includes(source));

  if (!activeSource) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center gap-2 overflow-hidden bg-gradient-to-br from-[#eef4ea] via-[#dfe9da] to-[#c9d9c4] ${className}`}
        role="img"
        aria-label={`Gambar ${alt} belum tersedia`}
      >
        <span className="absolute -right-8 -top-8 h-24 w-24 rounded-full bg-white/30" />
        <span className="absolute -bottom-10 -left-6 h-28 w-28 rounded-full bg-[#7fa083]/10" />
        <svg
          className="relative h-10 w-10 text-[#5c7a5f]"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
          <path d="M3 6h18" />
          <path d="M16 10a4 4 0 0 1 0 8" />
        </svg>
        <span className="relative text-[11px] font-semibold text-[#4c6b4f]">
          Gambar belum tersedia
        </span>
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br from-[#eef4ea] via-[#dfe9da] to-[#c9d9c4] ${className}`}
    >
      <img
        src={activeSource}
        alt={alt}
        loading="lazy"
        decoding="async"
        draggable={false}
        className="h-full w-full object-cover"
        onError={() => setFailedSources((failed) => [...failed, activeSource])}
      />
      <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#26332a]/5 to-transparent" />
    </div>
  );
}
