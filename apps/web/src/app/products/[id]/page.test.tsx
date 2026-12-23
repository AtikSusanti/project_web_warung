import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ProductDetailPage from './page';

vi.mock('@/components/Header', () => ({
  default: () => <header>Header</header>,
}));

const product = {
  id: 'ale-ale',
  sku: 'SKU-ALE-001',
  name: 'ale ale',
  description: null,
  priceSell: 150000,
  stockQty: 9,
  unit: 'PCS',
  imageUrl: null,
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
        json: () => Promise.resolve({ success: true, data: product }),
      }),
    );

    render(<ProductDetailPage params={Promise.resolve({ id: product.id })} />);

    expect(await screen.findByRole('heading', { name: 'ale ale' })).toBeInTheDocument();
    expect(screen.getAllByText('Tanpa Kategori').length).toBeGreaterThan(0);
    expect(screen.getByText('SKU: SKU-ALE-001')).toBeInTheDocument();
    expect(screen.queryByText(/Harga beli/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Minimal stok/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Harga grosir/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Barcode/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Tidak aktif/i)).not.toBeInTheDocument();
  });
});
