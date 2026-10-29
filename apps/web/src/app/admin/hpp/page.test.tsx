import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AdminSession } from '@/lib/admin';

import HppPage from './page';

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

describe('HppPage', () => {
  beforeEach(() => {
    adminRequest.mockReset();
    adminRequest.mockImplementation(async (_session: unknown, path: string) => {
      if (path === '/stock/cutover') throw new Error('Preview tidak tersedia');
      return {
        from: '2026-10-01T00:00:00.000Z',
        to: '2026-10-28T23:59:59.999Z',
        groupBy: 'product',
        costingActive: false,
        summary: {
          revenue: 0,
          hppTotal: 0,
          grossProfit: 0,
          marginBps: null,
          itemQty: 0,
          transactionCount: 0,
          missingCostRevenue: 0,
          missingCostItemQty: 0,
        },
        rows: [],
      };
    });
  });

  it('hides activation form if cutover preview fails and allows retry', async () => {
    render(<HppPage />);

    expect(await screen.findByText('Preview tidak tersedia')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Aktifkan cutover HPP' })).toBeNull();

    adminRequest.mockImplementation(async (_session: unknown, path: string) => {
      if (path === '/stock/cutover') {
        return {
          active: false,
          activatedAt: null,
          activatedByName: null,
          productCount: 1,
          totalOpeningValue: 1000,
          missingCostCount: 0,
          canActivate: true,
          products: [
            {
              productId: 'c4b27bb2-9721-4d4e-b1a2-1f70ef9495c8',
              sku: 'SKU-1',
              name: 'Produk tes',
              stockQty: 1,
              priceBuy: 1000,
              averageCost: null,
              suggestedUnitCost: 1000,
              suggestedTotalValue: 1000,
            },
          ],
        };
      }
      return {
        from: '2026-10-01T00:00:00.000Z',
        to: '2026-10-28T23:59:59.999Z',
        groupBy: 'product',
        costingActive: false,
        summary: {
          revenue: 0,
          hppTotal: 0,
          grossProfit: 0,
          marginBps: null,
          itemQty: 0,
          transactionCount: 0,
          missingCostRevenue: 0,
          missingCostItemQty: 0,
        },
        rows: [],
      };
    });

    fireEvent.click(screen.getByRole('button', { name: 'Muat ulang preview' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Aktifkan cutover HPP' }).hasAttribute('disabled')).toBe(
        true,
      );
    });

    fireEvent.click(
      screen.getByText('Modal aktual sudah dicek'),
    );
    expect(screen.getByRole('button', { name: 'Aktifkan cutover HPP' }).hasAttribute('disabled')).toBe(
      false,
    );

    fireEvent.change(screen.getByDisplayValue('10.00'), { target: { value: '12.00' } });
    expect(screen.getByRole('button', { name: 'Aktifkan cutover HPP' }).hasAttribute('disabled')).toBe(
      true,
    );
  });
});
