'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useCart } from '@/lib/cartStore';
import CartDrawer from './CartDrawer';

export default function Header() {
  const { itemCount, isHydrated } = useCart();
  const pathname = usePathname();
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isAdminMenuOpen, setIsAdminMenuOpen] = useState(false);
  const adminMenuRef = useRef<HTMLDivElement>(null);
  const isCatalogPage =
    pathname === '/' || pathname === '/products' || pathname.startsWith('/products/');

  useEffect(() => {
    setIsAdminMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isAdminMenuOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (adminMenuRef.current && !adminMenuRef.current.contains(event.target as Node)) {
        setIsAdminMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsAdminMenuOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isAdminMenuOpen]);

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-[#e6ddc8] bg-[#faf6ee]/95 backdrop-blur-sm">
        <div
          className={`mx-auto flex h-16 max-w-6xl items-center justify-between ${
            isCatalogPage ? 'px-3 sm:px-4' : 'px-4'
          }`}
        >
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#7fa083] to-[#5c7a5f] text-white shadow-sm">
              <svg
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                <path d="m3.3 7 8.7 5 8.7-5" />
                <path d="M12 22V12" />
              </svg>
            </span>
            <span className="text-lg font-bold tracking-tight text-[#5b3a29]">Hoki Mart</span>
          </Link>
          <nav
            className={`flex items-center font-medium ${
              isCatalogPage ? 'gap-0.5 text-xs sm:gap-1 sm:text-sm' : 'gap-1 text-sm'
            }`}
          >
            <Link
              href="/"
              className={`rounded-full py-2 text-[#5c6b58] transition hover:bg-[#eef4ea] hover:text-[#3f5d43] ${
                isCatalogPage ? 'px-2 sm:px-4' : 'px-4'
              }`}
            >
              Beranda
            </Link>
            <Link
              href="/products"
              className={`rounded-full bg-[#5c7a5f] py-2 text-white shadow-sm transition hover:bg-[#4c6b4f] ${
                isCatalogPage ? 'px-2 sm:px-4' : 'px-4'
              }`}
            >
              Katalog
            </Link>
            {isCatalogPage && (
              <div className="relative" ref={adminMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsAdminMenuOpen((open) => !open)}
                  aria-haspopup="menu"
                  aria-expanded={isAdminMenuOpen}
                  className="flex items-center gap-1 rounded-full px-2 py-2 text-[#5c6b58] transition hover:bg-[#eef4ea] hover:text-[#3f5d43] sm:px-4"
                >
                  Area Pengelola
                  <svg
                    className={`h-4 w-4 transition-transform ${isAdminMenuOpen ? 'rotate-180' : ''}`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                {isAdminMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-20 mt-2 w-44 overflow-hidden rounded-xl border border-[#e6ddc8] bg-white py-1 shadow-lg"
                  >
                    <Link
                      href="/admin"
                      role="menuitem"
                      onClick={() => setIsAdminMenuOpen(false)}
                      className="block px-4 py-2.5 text-sm text-[#26332a] transition hover:bg-[#eef4ea]"
                    >
                      Login Admin
                    </Link>
                    <Link
                      href="/pos"
                      role="menuitem"
                      onClick={() => setIsAdminMenuOpen(false)}
                      className="block px-4 py-2.5 text-sm text-[#26332a] transition hover:bg-[#eef4ea]"
                    >
                      Login Kasir
                    </Link>
                  </div>
                )}
              </div>
            )}
          </nav>
          <button
            onClick={() => setIsCartOpen(true)}
            className="relative p-2 rounded-full text-[#5c7a5f] hover:bg-[#eef4ea] transition"
            aria-label={'Keranjang (' + itemCount + ' item)'}
          >
            <svg
              className="h-6 w-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
              <line x1="3" y1="6" x2="21" y2="6" />
              <path d="M16 10a4 4 0 0 1 0 8" />
            </svg>
            {isHydrated && itemCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#c0392b] text-white text-[10px] font-bold">
                {itemCount > 99 ? '99+' : itemCount}
              </span>
            )}
          </button>
        </div>
      </header>
      {isCartOpen && <CartDrawer onClose={() => setIsCartOpen(false)} />}
    </>
  );
}
