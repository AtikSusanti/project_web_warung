import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AdminSession } from '@/lib/admin';

import IncomeStatementPage from './page';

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

describe('IncomeStatementPage', () => {
  beforeEach(() => {
    adminRequest.mockReset();
    adminRequest.mockResolvedValue({
      from: '2026-10-01T00:00:00.000Z',
      to: '2026-10-31T23:59:59.999Z',
      costingActive: false,
      summary: {
        revenue: 13_500,
        costedRevenue: 9_000,
        hppTotal: 6_000,
        grossProfit: 3_000,
        uncostedRevenue: 4_500,
        itemQty: 3,
        uncostedItemQty: 1,
        transactionCount: 1,
      },
    });
  });

  it('menampilkan laba kotor dan peringatan pendapatan tanpa HPP', async () => {
    render(<IncomeStatementPage />);

    expect(
      await screen.findByText(/Laba kotor hanya mencakup item yang memiliki HPP/),
    ).toBeTruthy();
    expect(screen.getByText(/Cutover HPP belum aktif/)).toBeTruthy();
    expect(screen.getAllByText('Rp 30').length).toBeGreaterThan(0);
    expect(adminRequest).toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining('/reports/income-statement?from='),
    );
  });
});
