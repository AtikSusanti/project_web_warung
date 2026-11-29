import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ProductDetailPage from './page';

vi.mock('@/components/Header', () => ({
  default: () => <header>Header</header>,
}));

const product = {
  id: 'ale-ale',
  sku: 'SKU-ALE-001',
  barcode: null,
  name: 'ale ale',
  slug: 'ale-ale',
  description: null,
  categoryId: null,
  priceBuy: 100000,
  priceSell: 150000,
  priceWholesale: null,
  stockQty: 9,
  minStock: 1,
  wholesaleMinQty: null,
  unit: 'PCS',
  imageUrl: null,
  isActive: true,
  isFeatured: false,
  isPublic: true,
  version: 2,
  createdAt: '2026-10-22T06:29:50.836Z',
  updatedAt: '2026-10-30T23:50:28.757Z',
  deletedAt: null,
  category: null,
};

describe('ProductDetailPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('menampilkan Tanpa Kategori saat data kategori null', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: true, data: product }),
      }),
    );

    render(<ProductDetailPage params={Promise.resolve({ id: product.id })} />);

    expect(await screen.findByRole('heading', { name: 'ale ale' })).toBeInTheDocument();
    expect(screen.getAllByText('Tanpa Kategori').length).toBeGreaterThan(0);
  });
});
