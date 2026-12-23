import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import ProductImage from './ProductImage';

describe('ProductImage', () => {
  it('memakai gambar lokal berdasarkan SKU', () => {
    render(<ProductImage src={null} alt="Beras Pandan Wangi 5kg" sku="SBK-001" />);

    expect(screen.getByAltText('Beras Pandan Wangi 5kg')).toHaveAttribute(
      'src',
      '/images/products/SBK-001.webp',
    );
  });

  it('memakai gambar dari API lebih dulu jika tersedia', () => {
    render(
      <ProductImage
        src="https://example.com/beras.webp"
        alt="Beras Pandan Wangi 5kg"
        sku="SBK-001"
      />,
    );

    expect(screen.getByAltText('Beras Pandan Wangi 5kg')).toHaveAttribute(
      'src',
      'https://example.com/beras.webp',
    );
  });

  it('menampilkan foto upload sebelum fallback gambar SKU', () => {
    render(
      <ProductImage
        src="/uploads/products/11111111-2222-4333-8444-555555555555.jpg"
        alt="Beras Pandan Wangi 5kg"
        sku="SBK-001"
      />,
    );

    expect(screen.getByAltText('Beras Pandan Wangi 5kg')).toHaveAttribute(
      'src',
      '/uploads/products/11111111-2222-4333-8444-555555555555.jpg',
    );

    act(() => {
      screen
        .getByAltText('Beras Pandan Wangi 5kg')
        .dispatchEvent(new Event('error', { bubbles: true }));
    });
    expect(screen.getByAltText('Beras Pandan Wangi 5kg')).toHaveAttribute(
      'src',
      '/images/products/SBK-001.webp',
    );
  });

  it('menampilkan placeholder setelah semua sumber gambar gagal', () => {
    render(<ProductImage src="/gambar-rusak.webp" alt="Beras Pandan Wangi 5kg" sku="SBK-001" />);

    act(() => {
      screen
        .getByAltText('Beras Pandan Wangi 5kg')
        .dispatchEvent(new Event('error', { bubbles: true }));
    });
    expect(screen.getByAltText('Beras Pandan Wangi 5kg')).toHaveAttribute(
      'src',
      '/images/products/SBK-001.webp',
    );

    act(() => {
      screen
        .getByAltText('Beras Pandan Wangi 5kg')
        .dispatchEvent(new Event('error', { bubbles: true }));
    });
    expect(screen.getByAltText('Beras Pandan Wangi 5kg')).toHaveAttribute(
      'src',
      '/images/products/SBK-001.svg',
    );

    act(() => {
      screen
        .getByAltText('Beras Pandan Wangi 5kg')
        .dispatchEvent(new Event('error', { bubbles: true }));
    });
    expect(
      screen.getByRole('img', { name: 'Gambar Beras Pandan Wangi 5kg belum tersedia' }),
    ).toBeInTheDocument();
  });
});
