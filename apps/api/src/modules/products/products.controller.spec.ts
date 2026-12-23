import { describe, expect, it } from 'vitest';

import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator.js';
import { ROLES_KEY } from '../../common/decorators/roles.decorator.js';
import { ProductsController } from './products.controller.js';

describe('ProductsController endpoint upload gambar', () => {
  it('mewajibkan autentikasi dan role ADMIN untuk upload gambar', () => {
    expect(Reflect.getMetadata(ROLES_KEY, ProductsController.prototype.uploadImage)).toEqual([
      'ADMIN',
    ]);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, ProductsController.prototype.uploadImage)).toBe(
      undefined,
    );
  });

  it('mewajibkan autentikasi dan role ADMIN untuk pembersihan file upload', () => {
    expect(
      Reflect.getMetadata(ROLES_KEY, ProductsController.prototype.deleteUploadedImage),
    ).toEqual(['ADMIN']);
    expect(
      Reflect.getMetadata(IS_PUBLIC_KEY, ProductsController.prototype.deleteUploadedImage),
    ).toBe(undefined);
  });

  it('menyediakan katalog publik tanpa membuka jalur kelola admin atau POS', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, ProductsController.prototype.findAll)).toBe(true);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, ProductsController.prototype.findOne)).toBe(true);

    expect(
      Reflect.getMetadata(ROLES_KEY, ProductsController.prototype.findAllForAdmin),
    ).toEqual(['ADMIN']);
    expect(
      Reflect.getMetadata(IS_PUBLIC_KEY, ProductsController.prototype.findAllForAdmin),
    ).toBe(undefined);

    expect(Reflect.getMetadata(ROLES_KEY, ProductsController.prototype.findForPos)).toEqual([
      'ADMIN',
      'CASHIER',
    ]);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, ProductsController.prototype.findForPos)).toBe(
      undefined,
    );
  });
});
