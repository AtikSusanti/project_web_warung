import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AdminSession } from '@/lib/admin';

import BalanceSheetPage from './page';

const { adminRequest } = vi.hoisted(() => ({ adminRequest: vi.fn() }));

vi.mock('@/components/admin/AdminGate', () => ({
  default: ({
    children,
  }: {
    children: (context: { session: AdminSession; expireSession: () => void }) => ReactNode;
  }) =>
    children({
      session: {
        accessToken: 'test-token',
        refreshToken: 'test-refresh-token',
        username: 'admin',
        role: 'ADMIN',
      },
      expireSession: vi.fn(),
    }),
}));

vi.mock('@/lib/admin', () => ({
  adminRequest,
  isAdminAuthError: () => false,
}));

describe('BalanceSheetPage', () => {
  beforeEach(() => {
    adminRequest.mockReset();
    adminRequest.mockResolvedValue({
      asOf: '2026-10-27T12:00:00.000Z',
      assets: {
        inventory: {
          totalValue: 2_600_000,
          costedValue: 2_000_000,
          estimatedValue: 600_000,
          productCount: 2,
          estimatedProductCount: 1,
        },
        receivables: {
          totalValue: 90_000,
          invoiceCount: 3,
          customerCount: 2,
        },
        measuredTotal: 2_690_000,
      },
      notes: ['Neraca ini parsial.', 'Kas belum tersedia.'],
    });
  });

  it('menampilkan aset terukur dan bagian yang belum tersedia', async () => {
    render(<BalanceSheetPage />);

    expect(await screen.findByText('Neraca (Parsial)')).toBeTruthy();
    expect(screen.getByText(/Neraca ini belum lengkap/)).toBeTruthy();
    expect(screen.getAllByText('Rp 26.900').length).toBeGreaterThan(0);
    expect(screen.getByText(/1 produk memakai harga beli/)).toBeTruthy();
    expect(screen.getAllByText('Belum tersedia').length).toBeGreaterThan(0);
    expect(adminRequest).toHaveBeenCalledWith(expect.anything(), '/reports/balance-sheet');
  });
});
