import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AdminSession } from '@/lib/admin';

import CashFlowPage from './page';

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

describe('CashFlowPage', () => {
  beforeEach(() => {
    adminRequest.mockReset();
    adminRequest.mockResolvedValue({
      from: '2026-10-01T00:00:00.000Z',
      to: '2026-10-31T23:59:59.999Z',
      summary: {
        grossReceipts: 110_000,
        changeTotal: 5_000,
        netReceipts: 105_000,
        paymentCount: 4,
      },
      byMethod: [
        { method: 'CASH', amount: 65_000, count: 2 },
        { method: 'TRANSFER', amount: 30_000, count: 1 },
        { method: 'QRIS', amount: 10_000, count: 1 },
      ],
      notes: ['Laporan arus kas ini parsial.', 'Saldo kas awal belum tersedia.'],
    });
  });

  it('menampilkan penerimaan dan komponen arus kas yang belum tersedia', async () => {
    render(<CashFlowPage />);

    expect(await screen.findByText('Ringkasan Arus Kas')).toBeTruthy();
    expect(screen.getByText(/Laporan ini parsial/)).toBeTruthy();
    expect(screen.getAllByText('Rp 1.100').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Rp 1.050').length).toBeGreaterThan(0);
    expect(screen.getByText('Rp 50')).toBeTruthy();
    expect(screen.getAllByText('Belum dapat dihitung').length).toBeGreaterThan(0);
    expect(adminRequest).toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining('/reports/cash-flow?from='),
    );
  });
});
