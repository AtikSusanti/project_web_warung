import 'reflect-metadata';

import { BadRequestException, type ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@warung/shared';
import { describe, expect, it } from 'vitest';

import { RolesGuard } from '../../common/guards/roles.guard.js';
import type { StockService } from './services/stock.service.js';
import { StockController } from './stock.controller.js';

type Handler = (...args: never[]) => unknown;

function context(role: UserRole, handler: Handler, controller: object): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({
      getRequest: () => ({ user: { role } }),
    }),
  } as unknown as ExecutionContext;
}

const findMovements = StockController.prototype.findMovements as unknown as Handler;
const adjust = StockController.prototype.adjust as unknown as Handler;
const opname = StockController.prototype.opname as unknown as Handler;

describe('StockController access', () => {
  const guard = new RolesGuard(new Reflector());

  it('hanya mengizinkan ADMIN mengakses manajemen stok', () => {
    expect(guard.canActivate(context('ADMIN', findMovements, StockController))).toBe(true);
    expect(guard.canActivate(context('ADMIN', adjust, StockController))).toBe(true);
    expect(guard.canActivate(context('ADMIN', opname, StockController))).toBe(true);

    expect(() => guard.canActivate(context('CASHIER', findMovements, StockController))).toThrow(
      ForbiddenException,
    );
    expect(() => guard.canActivate(context('CASHIER', adjust, StockController))).toThrow(
      ForbiddenException,
    );
  });

  it('menolak body penyesuaian stok yang tidak valid', () => {
    const controller = new StockController({} as StockService);

    expect(() =>
      controller.adjust({ productId: 'bukan-uuid', qty: 0, type: 'SALE' }, {
        sub: 'user-1',
        username: 'admin',
        role: 'ADMIN',
      }),
    ).toThrow(BadRequestException);
  });

  it('menolak body opname tanpa baris', () => {
    const controller = new StockController({} as StockService);

    expect(() =>
      controller.opname({ lines: [] }, {
        sub: 'user-1',
        username: 'admin',
        role: 'ADMIN',
      }),
    ).toThrow(BadRequestException);
  });
});
