'use client';

import { useEffect, useMemo, useState } from 'react';

import Header from '@/components/Header';
import ProductCard, { type ProductCardProps } from '@/components/ProductCard';

type ApiProduct = {
  id: string;
  sku: string;
  name: string;
  priceSell: number;
  stockQty: number;
  unit: string;
  imageUrl: string | null;
  category: { name: string } | null;
};

type Product = ProductCardProps & {
  category: string;
};

type ProductsResponse = {
  success: boolean;
  data: ApiProduct[];
  error: unknown;
};

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState<'name' | 'price-asc' | 'price-desc'>('name');

  useEffect(() => {
    let cancelled = false;

    fetch('http://localhost:3000/api/v1/products')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<ProductsResponse>;
      })
      .then((json) => {
        if (cancelled) return;
        if (!json.success) throw new Error('Gagal memuat produk dari server');
        const items: Product[] = (json.data ?? []).map((p) => ({
          id: p.id,
          sku: p.sku,
          name: p.name,
          price: p.priceSell,
          stock: p.stockQty,
          unit: p.unit,
          category: p.category?.name ?? 'Tanpa Kategori',
          imageUrl: p.imageUrl,
        }));
        setProducts(items);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Terjadi kesalahan yang tidak diketahui');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category))),
    [products],
  );

  const visible = useMemo(() => {
    let list = products;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter((p) => p.name.toLowerCase().includes(q));
    }
    if (category !== 'all') list = list.filter((p) => p.category === category);
    if (sort === 'price-asc') list = [...list].sort((a, b) => Number(a.price) - Number(b.price));
    else if (sort === 'price-desc')
      list = [...list].sort((a, b) => Number(b.price) - Number(a.price));
    else list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }, [products, query, category, sort]);

  return (
    <main className="min-h-screen bg-[#faf6ee] text-[#26332a]">
      <Header />
      <section className="relative isolate z-0 overflow-hidden bg-gradient-to-br from-[#fbeadf] via-[#f8dfce] to-[#f1cdb7]">
        <style>{`
          @keyframes hero-float {
            0%, 100% { transform: translate3d(0, 0, 0) rotate(0deg); }
            50% { transform: translate3d(0, -5px, 0) rotate(0.45deg); }
          }
          .hero-float {
            animation-name: hero-float;
            animation-timing-function: ease-in-out;
            animation-iteration-count: infinite;
            transform-origin: 50% 85%;
            will-change: transform;
          }
          @media (prefers-reduced-motion: reduce) {
            .hero-float { animation: none !important; }
          }
        `}</style>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-24 h-80 w-80 rounded-full bg-[#fff8f0]/70 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 top-20 h-64 w-64 rounded-full bg-[#f2bea0]/30 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-[32%] top-5 h-20 w-20 rounded-full border border-white/60 bg-white/20"
        />
        <div className="relative mx-auto max-w-6xl px-4 py-10 sm:py-14 lg:py-16">
          <div className="grid min-w-0 grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-8">
            <div className="min-w-0 max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#e6c7b1] bg-white/60 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#8a5b3d] backdrop-blur-sm">
                <span className="h-1.5 w-1.5 rounded-full bg-[#c8794f]" />
                Katalog Warung
              </span>
              <h1 className="mt-4 text-3xl font-bold leading-tight tracking-tight text-[#2f3a2f] sm:text-4xl lg:text-5xl">
                Belanja Kebutuhan Harian, Lebih Mudah!
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#685f55] sm:mt-4 sm:text-base">
                Temukan sembako, minuman, camilan, dan kebutuhan rumah tangga dalam satu tempat. Pilih
                produk, lalu tambahkan langsung ke keranjang.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="inline-flex items-center gap-2 rounded-full bg-white/75 px-3.5 py-1.5 text-sm font-medium text-[#3f5d43] ring-1 ring-inset ring-[#dfbda7]">
                  <svg
                    className="h-4 w-4 text-[#5c7a5f]"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
                    <path d="M3 6h18" />
                    <path d="M16 10a4 4 0 0 1 0 8" />
                  </svg>
                  {products.length} produk tersedia
                </span>
                <span className="text-xs text-[#75685d] sm:text-sm">
                  Harga dan stok mengikuti data toko
                </span>
              </div>
            </div>

            <div className="relative mx-auto w-full min-w-0 max-w-[300px] sm:max-w-[340px] lg:max-w-[360px]">
              <div className="relative aspect-[6/5] w-full">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-[6%] bottom-[1%] h-[9%] rounded-[50%] bg-[#b9754f]/25 blur-xl"
                />

                <div
                  aria-hidden="true"
                  className="absolute left-[18%] bottom-[9%] z-[5] h-[3%] w-[64%] rounded-full bg-[#c78361]/70 shadow-[0_3px_8px_rgba(107,55,31,0.16)]"
                />
                <div
                  aria-hidden="true"
                  className="absolute left-[22%] bottom-[10%] z-[5] h-[1%] w-[56%] rounded-full bg-white/25"
                />

                <div
                  aria-hidden="true"
                  className="absolute right-[1%] top-[14%] z-[15] h-[2.6%] w-[33%] rounded-full bg-gradient-to-r from-[#a95f43] via-[#d58b68] to-[#a95f43] shadow-[0_4px_8px_rgba(107,55,31,0.28)]"
                />
                <div
                  aria-hidden="true"
                  className="absolute right-[3%] top-[14.7%] z-[15] h-[0.8%] w-[29%] rounded-full bg-white/30"
                />
                <div
                  aria-hidden="true"
                  className="absolute right-[34%] top-[16%] z-[15] h-[15.5%] w-[6px] origin-top rotate-[3deg] rounded-full bg-[#b96b4c]"
                />
                <div
                  aria-hidden="true"
                  className="absolute right-[1.5%] top-[16%] z-[15] h-[15.5%] w-[6px] origin-top -rotate-[3deg] rounded-full bg-[#b96b4c]"
                />
                <div
                  aria-hidden="true"
                  className="absolute left-[5%] top-[31%] z-10 h-[51%] w-[90%] rounded-[2rem] bg-gradient-to-b from-[#f9d9c6] via-[#eeb08c] to-[#d98b63] shadow-[inset_0_14px_22px_rgba(112,57,32,0.14),inset_0_-12px_20px_rgba(112,57,32,0.2)]"
                />
                <div
                  aria-hidden="true"
                  className="absolute left-[7%] top-[33%] z-10 h-[47%] w-[86%] rounded-[1.7rem] opacity-25"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(90deg, transparent 0 18px, rgba(255,255,255,0.4) 18px 20px), repeating-linear-gradient(0deg, transparent 0 16px, rgba(112,57,32,0.25) 16px 18px)',
                  }}
                />

                <div
                  aria-hidden="true"
                  className="absolute left-[3%] top-[28%] z-[55] h-[9%] w-[94%] rounded-[50%] border-[5px] border-[#b96b4c] bg-[#f7d1ba]/25 shadow-[0_4px_10px_rgba(107,55,31,0.18)]"
                />
                <div
                  aria-hidden="true"
                  className="absolute left-[5%] top-[29%] z-[55] h-[7%] w-[90%] rounded-[50%] border-[2px] border-white/30"
                />

                <div className="absolute inset-0">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-[17%] left-[13%] z-[6] h-[31%] w-[74%] rounded-[50%] bg-[#8c4a2f]/15 blur-xl"
                  />
                  <div className="pointer-events-none absolute bottom-[38%] left-[7%] z-30 w-[34%] -rotate-[6deg]">
                    <div
                      className="hero-float w-full"
                      style={{
                        animationDuration: '6.8s',
                        animationDelay: '-2.1s',
                        filter: 'drop-shadow(0 10px 8px rgba(107,55,31,0.18))',
                      }}
                    >
                      <svg
                        viewBox="0 0 210 200"
                        className="h-auto w-full"
                        role="img"
                        aria-label="Ilustrasi Beras Pandan Wangi"
                      >
                        <defs>
                          <linearGradient id="rice-bag" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stopColor="#fff9e8" />
                            <stop offset=".55" stopColor="#f3e3bd" />
                            <stop offset="1" stopColor="#dfc08f" />
                          </linearGradient>
                          <linearGradient id="rice-side" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0" stopColor="#d4b27e" />
                            <stop offset="1" stopColor="#b58d5e" />
                          </linearGradient>
                          <linearGradient id="rice-green" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stopColor="#9fbd7a" />
                            <stop offset="1" stopColor="#5d814b" />
                          </linearGradient>
                        </defs>
                        <ellipse cx="105" cy="188" rx="58" ry="8" fill="#8c5a45" opacity=".14" />
                        <path
                          d="M28 58 Q28 34 52 30 L158 24 Q184 24 184 48 L190 162 Q190 184 164 188 L52 196 Q28 196 28 172 Z"
                          fill="url(#rice-bag)"
                          stroke="#d9bd8d"
                          strokeOpacity=".55"
                          strokeWidth="2"
                        />
                        <path d="M184 48 L198 56 L204 170 L190 162 Z" fill="url(#rice-side)" />
                        <path
                          d="M28 58 Q28 34 52 30 L158 24 Q184 24 184 48 L184 66 Q106 80 28 68 Z"
                          fill="#e5c99a"
                        />
                        <path
                          d="M32 70 Q110 82 184 66 L186 104 Q106 116 30 106 Z"
                          fill="#f8ecd2"
                        />
                        <path
                          d="M38 76 Q106 90 180 74 L182 88 Q106 102 34 90 Z"
                          fill="#fff"
                          opacity=".18"
                        />
                        <g transform="translate(-8 0)">
                          <circle cx="105" cy="126" r="38" fill="url(#rice-green)" />
                          <circle cx="105" cy="126" r="31" fill="#fdf8ea" />
                          <text
                            x="105"
                            y="121"
                            textAnchor="middle"
                            fontFamily="Arial Black, Arial, sans-serif"
                            fontSize="20"
                            fill="#6d8b56"
                          >
                            Beras
                          </text>
                          <text
                            x="105"
                            y="136"
                            textAnchor="middle"
                            fontFamily="Arial, sans-serif"
                            fontSize="8"
                            fontWeight="700"
                            fill="#8c6b45"
                          >
                            PANDAN WANGI
                          </text>
                          <text
                            x="105"
                            y="149"
                            textAnchor="middle"
                            fontFamily="Arial, sans-serif"
                            fontSize="8"
                            fontWeight="700"
                            fill="#8c6b45"
                          >
                            5 KG
                          </text>
                        </g>
                        <g fill="#fffaf0" opacity=".92">
                          <ellipse cx="76" cy="92" rx="3" ry="1.5" transform="rotate(-20 76 92)" />
                          <ellipse cx="96" cy="88" rx="3" ry="1.5" transform="rotate(12 96 88)" />
                          <ellipse cx="118" cy="94" rx="3" ry="1.5" transform="rotate(-8 118 94)" />
                          <ellipse cx="136" cy="86" rx="3" ry="1.5" transform="rotate(22 136 86)" />
                          <ellipse cx="88" cy="104" rx="3" ry="1.5" transform="rotate(18 88 104)" />
                          <ellipse cx="126" cy="106" rx="3" ry="1.5" transform="rotate(-16 126 106)" />
                        </g>
                        <path
                          d="M40 82 Q38 140 42 178"
                          stroke="#fff"
                          strokeOpacity=".35"
                          strokeWidth="6"
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>
                  </div>
                  <div className="pointer-events-none absolute bottom-[38%] left-[75%] z-40 w-[17%] rotate-[7deg]">
                    <div
                      className="hero-float w-full"
                      style={{
                        animationDuration: '7s',
                        animationDelay: '-4.1s',
                        filter: 'drop-shadow(0 9px 7px rgba(107,55,31,0.16))',
                      }}
                    >
                      <svg
                        viewBox="0 0 120 220"
                        className="h-auto w-full"
                        role="img"
                        aria-label="Ilustrasi Air Mineral Le Minerale"
                      >
                        <defs>
                          <linearGradient id="lem-water" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0" stopColor="#b7ecff" stopOpacity=".9" />
                            <stop offset=".42" stopColor="#43b8ec" stopOpacity=".96" />
                            <stop offset="1" stopColor="#1469ad" stopOpacity=".98" />
                          </linearGradient>
                          <linearGradient id="lem-side" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0" stopColor="#0e5f9f" />
                            <stop offset="1" stopColor="#084777" />
                          </linearGradient>
                          <linearGradient id="lem-label" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stopColor="#ffffff" />
                            <stop offset="1" stopColor="#e2f8ff" />
                          </linearGradient>
                          <linearGradient id="lem-cap" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0" stopColor="#3ba9dc" />
                            <stop offset="1" stopColor="#146ca9" />
                          </linearGradient>
                        </defs>
                        <ellipse cx="60" cy="212" rx="31" ry="6" fill="#8c5a45" opacity=".14" />
                        <rect x="45" y="9" width="30" height="17" rx="5" fill="url(#lem-cap)" />
                        <ellipse cx="60" cy="10" rx="15" ry="3.5" fill="#69c8f2" />
                        <path
                          d="M50 26 h20 v13 q0 4 -10 4 t-10 -4 Z"
                          fill="#b9ecff"
                          opacity=".85"
                        />
                        <path d="M47 38 h26 v5 h-26 z" fill="#d8f6ff" opacity=".75" />
                        <path
                          d="M51 43 C51 50 37 55 33 68 L28 190 C28 207 42 215 60 215 C78 215 92 207 92 190 L87 68 C83 55 69 50 69 43 Z"
                          fill="url(#lem-water)"
                          stroke="#d9f4ff"
                          strokeOpacity=".5"
                          strokeWidth="2"
                        />
                        <path d="M87 68 L99 76 L101 196 L92 190 Z" fill="url(#lem-side)" opacity=".7" />
                        <path
                          d="M38 78 Q34 140 38 196"
                          stroke="#fff"
                          strokeWidth="6"
                          opacity=".36"
                          strokeLinecap="round"
                        />
                        <path
                          d="M84 76 Q91 132 87 194"
                          stroke="#0b4f86"
                          strokeWidth="3"
                          opacity=".3"
                        />
                        <rect
                          x="33"
                          y="104"
                          width="54"
                          height="72"
                          rx="11"
                          fill="url(#lem-label)"
                          opacity=".98"
                        />
                        <rect x="37" y="109" width="46" height="61" rx="8" fill="#dff6ff" />
                        <text
                          x="60"
                          y="127"
                          textAnchor="middle"
                          fontFamily="Arial Black, Arial, sans-serif"
                          fontSize="10"
                          fill="#1d8fc8"
                        >
                          Le
                        </text>
                        <text
                          x="60"
                          y="141"
                          textAnchor="middle"
                          fontFamily="Arial Black, Arial, sans-serif"
                          fontSize="9.5"
                          fill="#d53c45"
                        >
                          Minerale
                        </text>
                        <path d="M48 156 l12 -18 12 18 z" fill="#5aa65a" opacity=".8" />
                        <text
                          x="60"
                          y="167"
                          textAnchor="middle"
                          fontFamily="Arial, sans-serif"
                          fontSize="6.5"
                          fontWeight="700"
                          letterSpacing=".6"
                          fill="#1d7aa6"
                        >
                          600 ml
                        </text>
                        <circle cx="50" cy="187" r="2.5" fill="#fff" opacity=".5" />
                        <circle cx="68" cy="181" r="1.8" fill="#fff" opacity=".42" />
                        <circle cx="62" cy="198" r="2" fill="#fff" opacity=".46" />
                      </svg>
                    </div>
                  </div>
                  <div className="pointer-events-none absolute bottom-[40%] left-[28%] z-20 w-[40%] -rotate-[5deg]">
                    <div
                      className="hero-float w-full"
                      style={{
                        animationDuration: '6.2s',
                        animationDelay: '-1.2s',
                        filter: 'drop-shadow(0 10px 8px rgba(107,55,31,0.2))',
                      }}
                    >
                      <svg
                        viewBox="0 0 260 190"
                        className="h-auto w-full"
                        role="img"
                        aria-label="Ilustrasi Indomie Goreng"
                      >
                        <defs>
                          <linearGradient id="ind-front" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0" stopColor="#fff8ee" />
                            <stop offset=".55" stopColor="#f3e2c9" />
                            <stop offset="1" stopColor="#e4c9a8" />
                          </linearGradient>
                          <linearGradient id="ind-red" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stopColor="#f05748" />
                            <stop offset="1" stopColor="#c22630" />
                          </linearGradient>
                          <linearGradient id="ind-green" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0" stopColor="#34ad62" />
                            <stop offset="1" stopColor="#0d7b40" />
                          </linearGradient>
                          <linearGradient id="ind-side" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0" stopColor="#b7272f" />
                            <stop offset="1" stopColor="#7f1a24" />
                          </linearGradient>
                          <radialGradient id="ind-bowl" cx="45%" cy="35%" r="70%">
                            <stop offset="0" stopColor="#a95a33" />
                            <stop offset="1" stopColor="#4a2418" />
                          </radialGradient>
                          <radialGradient id="ind-egg" cx="40%" cy="35%" r="70%">
                            <stop offset="0" stopColor="#fff7db" />
                            <stop offset="1" stopColor="#f1d37e" />
                          </radialGradient>
                        </defs>
                        <path
                          d="M20 46 Q20 32 38 30 L222 22 Q240 21 242 38 L246 150 Q246 166 228 168 L42 178 Q24 179 24 163 Z"
                          fill="url(#ind-front)"
                        />
                        <path d="M242 38 L258 46 L260 158 L246 150 Z" fill="url(#ind-side)" />
                        <path
                          d="M20 46 Q20 32 38 30 L222 22 Q240 21 242 38 L243 84 L22 96 Z"
                          fill="url(#ind-red)"
                        />
                        <path d="M22 96 L243 84 L244 118 L22 130 Z" fill="url(#ind-green)" />
                        <path
                          d="M22 130 L244 118 L246 150 Q246 166 228 168 L42 178 Q24 179 24 163 Z"
                          fill="url(#ind-front)"
                        />
                        <path
                          d="M30 48 Q28 90 31 160"
                          stroke="#fff"
                          strokeOpacity=".3"
                          strokeWidth="6"
                          strokeLinecap="round"
                        />
                        <g transform="rotate(-2.5 120 90)">
                          <text
                            x="52"
                            y="78"
                            fontFamily="Arial Black, Arial, sans-serif"
                            fontSize="34"
                            fontStyle="italic"
                            fill="#1c6cae"
                            stroke="#fff"
                            strokeWidth="3"
                            paintOrder="stroke"
                          >
                            Indomie
                          </text>
                          <text
                            x="56"
                            y="96"
                            fontFamily="Arial, sans-serif"
                            fontSize="8"
                            fontWeight="700"
                            letterSpacing="1.4"
                            fill="#fff7dd"
                          >
                            INSTANT NOODLES
                          </text>
                          <text
                            x="42"
                            y="147"
                            fontFamily="Arial Black, Arial, sans-serif"
                            fontSize="27"
                            fontStyle="italic"
                            fill="#ffd84d"
                            stroke="#a82029"
                            strokeWidth="3"
                            paintOrder="stroke"
                          >
                            Mi goreng
                          </text>
                          <text
                            x="50"
                            y="164"
                            fontFamily="Arial, sans-serif"
                            fontSize="7"
                            fontWeight="700"
                            letterSpacing="1.2"
                            fill="#9c3a2d"
                          >
                            FRIED NOODLES
                          </text>
                        </g>
                        <g transform="translate(176 132)">
                          <ellipse cx="0" cy="20" rx="46" ry="13" fill="#4a2418" opacity=".35" />
                          <path
                            d="M-45 2 Q0 -10 45 2 Q39 32 0 36 Q-39 32 -45 2Z"
                            fill="url(#ind-bowl)"
                          />
                          <ellipse cx="0" cy="3" rx="39" ry="11" fill="#7f3b22" />
                          <path
                            d="M-32 1 Q-18 -12 0 -3 Q18 -14 32 1 Q20 14 0 9 Q-20 14 -32 1Z"
                            fill="#f7c84c"
                          />
                          <path
                            d="M-24 4 Q-12 -5 0 1 Q12 -6 24 4"
                            stroke="#d99b25"
                            strokeWidth="2.5"
                            fill="none"
                            strokeLinecap="round"
                          />
                          <ellipse cx="10" cy="-2" rx="12" ry="8" fill="url(#ind-egg)" />
                          <circle cx="10" cy="-2" r="4" fill="#f2a51f" />
                          <circle cx="-12" cy="-1" r="2.5" fill="#4f8f42" />
                          <circle cx="-3" cy="-5" r="2" fill="#4f8f42" />
                        </g>
                      </svg>
                    </div>
                  </div>
                  <div className="pointer-events-none absolute bottom-[20%] left-[25%] z-[35] w-[20%] -rotate-[7deg]">
                    <div
                      className="hero-float w-full"
                      style={{
                        animationDuration: '6.7s',
                        animationDelay: '-2.8s',
                        filter: 'drop-shadow(0 10px 8px rgba(107,55,31,0.2))',
                      }}
                    >
                      <svg
                        viewBox="0 0 180 210"
                        className="h-auto w-full"
                        role="img"
                        aria-label="Ilustrasi Chitato Sapi Panggang"
                      >
                        <defs>
                          <linearGradient id="chi-bag" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stopColor="#7a3122" />
                            <stop offset=".55" stopColor="#4d2018" />
                            <stop offset="1" stopColor="#2f1411" />
                          </linearGradient>
                          <linearGradient id="chi-crimp" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0" stopColor="#9a432b" />
                            <stop offset="1" stopColor="#612719" />
                          </linearGradient>
                          <linearGradient id="chi-chip" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stopColor="#ffdf68" />
                            <stop offset=".6" stopColor="#f2b936" />
                            <stop offset="1" stopColor="#d98a20" />
                          </linearGradient>
                        </defs>
                        <path
                          d="M18 38 Q18 24 36 22 L150 18 Q168 18 168 34 L172 180 Q172 196 154 198 L38 202 Q20 202 20 186 Z"
                          fill="url(#chi-bag)"
                        />
                        <path d="M168 34 L180 42 L182 190 L172 180 Z" fill="#2a1210" />
                        <path
                          d="M18 38 Q18 24 36 22 L150 18 Q168 18 168 34 L169 52 Q94 64 19 54 Z"
                          fill="url(#chi-crimp)"
                        />
                        <path
                          d="M20 186 Q20 202 38 202 L154 198 Q172 196 172 180 L171 168 Q94 158 21 170 Z"
                          fill="url(#chi-crimp)"
                        />
                        <path
                          d="M38 58 Q94 48 158 44 L159 54 Q94 60 38 70 Z"
                          fill="#fff"
                          opacity=".08"
                        />
                        <path
                          d="M28 174 Q94 162 166 168 L170 182 Q94 174 26 188 Z"
                          fill="#1f0e0b"
                          opacity=".22"
                        />
                        <path
                          d="M30 48 Q28 110 32 180"
                          stroke="#fff"
                          strokeOpacity=".18"
                          strokeWidth="6"
                          strokeLinecap="round"
                        />
                        <text
                          x="90"
                          y="94"
                          textAnchor="middle"
                          fontFamily="Arial Black, Arial, sans-serif"
                          fontSize="29"
                          fontStyle="italic"
                          fill="#ffdf4d"
                          stroke="#3a1a14"
                          strokeWidth="2"
                          paintOrder="stroke"
                          transform="rotate(-3 90 94)"
                        >
                          Chitato
                        </text>
                        <text
                          x="90"
                          y="113"
                          textAnchor="middle"
                          fontFamily="Arial, sans-serif"
                          fontSize="8"
                          fontWeight="700"
                          letterSpacing="1.1"
                          fill="#fff1d0"
                          transform="rotate(-3 90 113)"
                        >
                          SAPI PANGGANG
                        </text>
                        <g transform="rotate(-4 90 160)">
                          <path
                            d="M45 150 Q68 132 92 148 Q110 160 95 178 Q70 192 48 176 Q34 164 45 150Z"
                            fill="url(#chi-chip)"
                          />
                          <path
                            d="M96 146 Q120 134 137 150 Q148 164 132 178 Q108 188 94 170Z"
                            fill="url(#chi-chip)"
                          />
                          <path
                            d="M52 157 Q67 147 83 156"
                            stroke="#fff2b0"
                            strokeWidth="3"
                            fill="none"
                            strokeLinecap="round"
                            opacity=".75"
                          />
                          <path
                            d="M103 154 Q118 147 129 157"
                            stroke="#fff2b0"
                            strokeWidth="3"
                            fill="none"
                            strokeLinecap="round"
                            opacity=".7"
                          />
                        </g>
                      </svg>
                    </div>
                  </div>
                  <div className="pointer-events-none absolute bottom-[28%] left-[60%] z-30 w-[30%] rotate-[6deg]">
                    <div
                      className="hero-float w-full"
                      style={{
                        animationDuration: '6.5s',
                        animationDelay: '-3.6s',
                        filter: 'drop-shadow(0 9px 7px rgba(107,55,31,0.18))',
                      }}
                    >
                      <svg
                        viewBox="0 0 240 160"
                        className="h-auto w-full"
                        role="img"
                        aria-label="Ilustrasi Oreo Original"
                      >
                        <defs>
                          <linearGradient id="oreo-blue" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stopColor="#4b86e8" />
                            <stop offset=".5" stopColor="#2b64c9" />
                            <stop offset="1" stopColor="#143c8f" />
                          </linearGradient>
                          <linearGradient id="oreo-side" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0" stopColor="#12357c" />
                            <stop offset="1" stopColor="#0b2356" />
                          </linearGradient>
                          <radialGradient id="oreo-cream" cx="42%" cy="36%" r="65%">
                            <stop offset="0" stopColor="#fffdf4" />
                            <stop offset="1" stopColor="#e8ddca" />
                          </radialGradient>
                        </defs>
                        <path
                          d="M16 48 Q16 32 34 30 L198 22 Q216 21 218 38 L222 124 Q222 140 204 142 L38 150 Q20 151 20 134 Z"
                          fill="url(#oreo-blue)"
                        />
                        <path d="M218 38 L234 46 L238 132 L222 124 Z" fill="url(#oreo-side)" />
                        <path
                          d="M16 48 Q16 32 34 30 L198 22 Q216 21 218 38 L219 58 Q110 70 20 62 Z"
                          fill="#76a7f2"
                          opacity=".55"
                        />
                        <path
                          d="M30 56 Q116 46 214 50 L215 58 Q118 66 28 72 Z"
                          fill="#fff"
                          opacity=".14"
                        />
                        <path
                          d="M26 126 Q120 140 220 124 L222 132 Q120 148 22 136 Z"
                          fill="#0a2a61"
                          opacity=".24"
                        />
                        <path
                          d="M28 44 Q26 100 30 136"
                          stroke="#fff"
                          strokeOpacity=".25"
                          strokeWidth="5"
                          strokeLinecap="round"
                        />
                        <text
                          x="82"
                          y="96"
                          textAnchor="middle"
                          fontFamily="Arial Black, Arial, sans-serif"
                          fontSize="38"
                          fill="#fff"
                          stroke="#0a2a61"
                          strokeWidth="2"
                          paintOrder="stroke"
                          transform="rotate(-2.5 82 96)"
                        >
                          OREO
                        </text>
                        <text
                          x="82"
                          y="116"
                          textAnchor="middle"
                          fontFamily="Arial, sans-serif"
                          fontSize="9"
                          fontWeight="700"
                          letterSpacing="1.8"
                          fill="#cfe5ff"
                          transform="rotate(-2.5 82 116)"
                        >
                          ORIGINAL
                        </text>
                        <g transform="translate(176 90) rotate(-6)">
                          <ellipse cx="0" cy="0" rx="32" ry="29" fill="#10131c" />
                          <ellipse cx="0" cy="0" rx="24" ry="21" fill="url(#oreo-cream)" />
                          <ellipse
                            cx="0"
                            cy="0"
                            rx="23"
                            ry="20"
                            fill="none"
                            stroke="#bfb5a7"
                            strokeWidth="2"
                          />
                          <g fill="#26202a">
                            <circle cx="-11" cy="-5" r="1.7" />
                            <circle cx="-4" cy="-10" r="1.7" />
                            <circle cx="5" cy="-8" r="1.7" />
                            <circle cx="12" cy="-3" r="1.7" />
                            <circle cx="-8" cy="4" r="1.7" />
                            <circle cx="0" cy="1" r="1.7" />
                            <circle cx="8" cy="6" r="1.7" />
                            <circle cx="-1" cy="10" r="1.7" />
                          </g>
                        </g>
                      </svg>
                    </div>
                  </div>
                  <div className="pointer-events-none absolute bottom-[27%] left-[46%] z-[45] w-[17%] -rotate-[2deg]">
                    <div
                      className="hero-float w-full"
                      style={{
                        animationDuration: '6.1s',
                        animationDelay: '-2.2s',
                        filter: 'drop-shadow(0 9px 7px rgba(107,55,31,0.18))',
                      }}
                    >
                      <svg
                        viewBox="0 0 150 230"
                        className="h-auto w-full"
                        role="img"
                        aria-label="Ilustrasi Minyak Goreng"
                      >
                        <defs>
                          <linearGradient id="oil-pouch" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stopColor="#ffe885" />
                            <stop offset=".5" stopColor="#ffc83d" />
                            <stop offset="1" stopColor="#e99a1c" />
                          </linearGradient>
                          <linearGradient id="oil-side" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0" stopColor="#d68c18" />
                            <stop offset="1" stopColor="#ac6208" />
                          </linearGradient>
                          <linearGradient id="oil-label" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stopColor="#fffdf5" />
                            <stop offset="1" stopColor="#f7e8c2" />
                          </linearGradient>
                          <mask
                            id="oil-handle-mask"
                            maskUnits="userSpaceOnUse"
                            maskContentUnits="userSpaceOnUse"
                            x="0"
                            y="0"
                            width="150"
                            height="230"
                          >
                            <rect width="150" height="230" fill="#fff" />
                            <ellipse cx="75" cy="49" rx="14" ry="8" fill="#000" />
                          </mask>
                        </defs>
                        <ellipse cx="75" cy="219" rx="45" ry="7" fill="#8c5a45" opacity=".14" />
                        <g mask="url(#oil-handle-mask)">
                          <path
                            d="M40 30 L110 30 L118 58 C124 92 126 144 124 190 C123 210 105 219 75 219 C45 219 27 210 26 190 C24 144 26 92 32 58 Z"
                            fill="url(#oil-pouch)"
                            stroke="#e4a52a"
                            strokeOpacity=".45"
                            strokeWidth="2"
                          />
                          <path d="M118 58 L134 66 L136 198 L124 190 Z" fill="url(#oil-side)" />
                          <path
                            d="M42 14 Q75 8 108 14 L110 32 Q75 40 40 32 Z"
                            fill="#fff7dd"
                            opacity=".92"
                          />
                          <path
                            d="M40 32 Q75 40 110 32 L112 62 Q75 70 38 62 Z"
                            fill="#fff6cf"
                            opacity=".5"
                          />
                          <path
                            d="M41 62 Q37 128 41 198"
                            stroke="#fff"
                            strokeOpacity=".36"
                            strokeWidth="7"
                            strokeLinecap="round"
                          />
                        </g>
                        <ellipse
                          cx="75"
                          cy="49"
                          rx="14"
                          ry="8"
                          fill="none"
                          stroke="#d89a21"
                          strokeWidth="2"
                          opacity=".45"
                        />
                        <rect
                          x="37"
                          y="92"
                          width="76"
                          height="78"
                          rx="14"
                          fill="url(#oil-label)"
                          opacity=".97"
                        />
                        <rect x="42" y="98" width="66" height="66" rx="10" fill="#fff9e8" />
                        <text
                          x="75"
                          y="115"
                          textAnchor="middle"
                          fontFamily="Arial Black, Arial, sans-serif"
                          fontSize="12"
                          fill="#b5521f"
                        >
                          MINYAK
                        </text>
                        <text
                          x="75"
                          y="130"
                          textAnchor="middle"
                          fontFamily="Arial, sans-serif"
                          fontSize="8.5"
                          fontWeight="700"
                          letterSpacing=".6"
                          fill="#b5521f"
                        >
                          GORENG
                        </text>
                        <text
                          x="75"
                          y="143"
                          textAnchor="middle"
                          fontFamily="Arial, sans-serif"
                          fontSize="7"
                          fontWeight="700"
                          letterSpacing="1"
                          fill="#a97435"
                        >
                          SAWIT
                        </text>
                        <path
                          d="M62 162 C55 151 58 143 66 140 C70 148 68 155 64 160 C71 151 80 148 84 154 C86 159 78 166 69 168 Z"
                          fill="#e19a28"
                        />
                        <path
                          d="M65 159 C62 153 64 149 67 146"
                          stroke="#fff2c9"
                          strokeWidth="2"
                          fill="none"
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>
                  </div>
                </div>

                <div
                  aria-hidden="true"
                  className="absolute left-[5%] top-[31%] z-50 h-[51%] w-[90%] overflow-hidden rounded-[2rem] border-[3px] border-[#b96b4c]/90 bg-[#eeb08c]/10 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.18)]"
                >
                  <div
                    className="absolute inset-0 opacity-25"
                    style={{
                      backgroundImage:
                        'repeating-linear-gradient(90deg, transparent 0 30px, rgba(255,255,255,0.36) 30px 32px), repeating-linear-gradient(0deg, transparent 0 34px, rgba(255,255,255,0.24) 34px 36px)',
                    }}
                  />
                  <div
                    className="absolute inset-x-0 top-0 h-[10%] bg-gradient-to-b from-[#f7d1ba]/35 to-transparent"
                  />
                </div>

                <div
                  aria-hidden="true"
                  className="absolute left-[8%] bottom-[15%] z-[55] h-[3.5%] w-[84%] rounded-full bg-gradient-to-r from-[#b96b4c] via-[#d58b68] to-[#b96b4c] shadow-[0_4px_8px_rgba(107,55,31,0.18)]"
                />

                <div
                  aria-hidden="true"
                  className="absolute left-[13%] bottom-0 z-[60] h-[13%] w-[13%]"
                >
                  <div className="absolute left-1/2 -top-[30%] h-[48%] w-[16%] -translate-x-1/2 rounded-full bg-[#a96247]" />
                  <div className="absolute inset-0 rounded-full bg-[#3e3832] shadow-[0_8px_12px_rgba(72,39,25,0.35)]">
                    <div className="absolute inset-[26%] rounded-full bg-[#d69a77]" />
                    <div className="absolute inset-[43%] rounded-full bg-[#8c5a45]" />
                  </div>
                </div>
                <div
                  aria-hidden="true"
                  className="absolute right-[15%] bottom-0 z-[60] h-[13%] w-[13%]"
                >
                  <div className="absolute left-1/2 -top-[30%] h-[48%] w-[16%] -translate-x-1/2 rounded-full bg-[#a96247]" />
                  <div className="absolute inset-0 rounded-full bg-[#3e3832] shadow-[0_8px_12px_rgba(72,39,25,0.35)]">
                    <div className="absolute inset-[26%] rounded-full bg-[#d69a77]" />
                    <div className="absolute inset-[43%] rounded-full bg-[#8c5a45]" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-6">
        <div className="grid gap-3 rounded-2xl border border-[#e6ddc8] bg-white p-3 shadow-sm sm:grid-cols-[1fr_auto_auto] sm:p-4">
          <div className="relative">
            <svg
              className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-[#8a8f7d]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.35-4.35" />
            </svg>
            <input
              type="search"
              placeholder="Cari produk…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full rounded-xl border border-[#e6ddc8] bg-[#faf6ee] py-2 pl-10 pr-4 text-sm text-[#26332a] placeholder:text-[#8a8f7d] focus:border-[#7fa083] focus:outline-none focus:ring-2 focus:ring-[#7fa083]/30"
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-xl border border-[#e6ddc8] bg-white px-4 py-2 text-sm text-[#26332a] focus:border-[#7fa083] focus:outline-none focus:ring-2 focus:ring-[#7fa083]/30"
          >
            <option value="all">Semua Kategori</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as 'name' | 'price-asc' | 'price-desc')}
            className="rounded-xl border border-[#e6ddc8] bg-white px-4 py-2 text-sm text-[#26332a] focus:border-[#7fa083] focus:outline-none focus:ring-2 focus:ring-[#7fa083]/30"
          >
            <option value="name">Urutkan: Nama A-Z</option>
            <option value="price-asc">Harga: Termurah</option>
            <option value="price-desc">Harga: Termahal</option>
          </select>
        </div>

        <p className="mt-4 text-sm text-[#8a8f7d]">
          Menampilkan <span className="font-medium">{visible.length}</span> dari{' '}
          <span className="font-medium">{products.length}</span> produk
        </p>

        {loading && (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="animate-pulse overflow-hidden rounded-2xl border border-[#e6ddc8] bg-white"
              >
                <div className="aspect-[4/3] bg-gradient-to-br from-[#eef4ea] to-[#e6ddc8]" />
                <div className="space-y-3 p-4">
                  <div className="h-2 w-1/3 bg-[#e6ddc8] rounded" />
                  <div className="h-4 w-3/4 bg-[#e6ddc8] rounded" />
                  <div className="h-2 w-1/2 bg-[#e6ddc8] rounded" />
                  <div className="h-6 w-1/3 bg-[#e6ddc8] rounded" />
                </div>
              </div>
            ))}
          </div>
        )}

        {error && (
          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-6 text-center text-red-700">
            Error: {error}
          </div>
        )}

        {!loading && !error && products.length === 0 && (
          <div className="mt-8 rounded-xl border border-[#e6ddc8] bg-white p-8 text-center text-[#8a8f7d]">
            Belum ada produk.
          </div>
        )}

        {!loading && !error && products.length > 0 && visible.length === 0 && (
          <div className="mt-8 rounded-xl border border-[#e6ddc8] bg-white p-8 text-center text-[#8a8f7d]">
            Tidak ada produk yang cocok dengan pencarian/filter.
          </div>
        )}

        {!loading && !error && visible.length > 0 && (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visible.map((p) => (
              <ProductCard
                key={p.id}
                id={p.id}
                name={p.name}
                price={p.price}
                stock={p.stock}
                unit={p.unit}
                category={p.category}
                imageUrl={p.imageUrl}
                sku={p.sku}
              />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
