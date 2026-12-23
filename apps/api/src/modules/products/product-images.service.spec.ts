import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProductImagesService } from './product-images.service.js';
import {
  detectProductImageExtension,
  generateProductImageFilename,
  getProductImageDir,
  isProductImageFilename,
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_PUBLIC_PREFIX,
  type UploadedImageFile,
  validateProductImage,
} from './product-images.storage.js';

import type { PrismaService } from '../../prisma/prisma.service.js';
import type { StockService } from '../stock/services/stock.service.js';
import { ProductsService } from './products.service.js';

const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const WEBP_SIGNATURE = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from('VP8 ', 'ascii'),
]);

function imageFile(
  mimetype: string,
  buffer: Buffer,
  originalname = 'foto.jpg',
): UploadedImageFile {
  return { originalname, mimetype, size: buffer.length, buffer };
}

describe('validasi gambar produk', () => {
  it.each([
    ['JPEG', 'image/jpeg', JPEG_SIGNATURE, 'jpg'],
    ['PNG', 'image/png', PNG_SIGNATURE, 'png'],
    ['WebP', 'image/webp', WEBP_SIGNATURE, 'webp'],
  ])('menerima %s berdasarkan tipe dan isi file', (_label, mimetype, buffer, extension) => {
    const result = validateProductImage(imageFile(mimetype, buffer));

    expect(result.extension).toBe(extension);
    expect(result.mimeType).toBe(mimetype);
    expect(result.buffer).toBe(buffer);
    expect(detectProductImageExtension(buffer)).toBe(extension);
  });

  it('menolak file yang bukan gambar walau MIME mengaku gambar', () => {
    const file = imageFile('image/jpeg', Buffer.from('<script>alert(1)</script>'));

    expect(() => validateProductImage(file)).toThrow(BadRequestException);
  });

  it('menolak MIME yang tidak sesuai dengan isi file', () => {
    const file = imageFile('image/jpeg', PNG_SIGNATURE);

    expect(() => validateProductImage(file)).toThrow('Tipe file tidak sesuai dengan isi gambar');
  });

  it('menolak format selain JPG, PNG, dan WebP', () => {
    const file = imageFile('image/gif', Buffer.from('GIF89a'));

    expect(() => validateProductImage(file)).toThrow('Format gambar harus JPG, PNG, atau WebP');
  });

  it('menolak file kosong tanpa buffer', () => {
    expect(() => validateProductImage(imageFile('image/jpeg', Buffer.alloc(0)))).toThrow(
      'File gambar kosong',
    );
    expect(() =>
      validateProductImage({ mimetype: 'image/jpeg', size: 100, buffer: undefined }),
    ).toThrow(BadRequestException);
  });

  it('menolak file lebih dari 5 MB', () => {
    const tooBig = Buffer.alloc(PRODUCT_IMAGE_MAX_BYTES + 1);
    JPEG_SIGNATURE.copy(tooBig);

    expect(() => validateProductImage(imageFile('image/jpeg', tooBig))).toThrow(
      PayloadTooLargeException,
    );
    expect(() =>
      validateProductImage({
        mimetype: 'image/jpeg',
        size: PRODUCT_IMAGE_MAX_BYTES + 1,
        buffer: JPEG_SIGNATURE,
      }),
    ).toThrow('Ukuran gambar maksimal 5 MB');
  });
});

describe('penamaan file gambar produk', () => {
  it('membuat nama acak UUID dengan ekstensi sesuai isi', () => {
    const first = generateProductImageFilename('jpg');
    const second = generateProductImageFilename('jpg');

    expect(first).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/,
    );
    expect(second).not.toBe(first);
    expect(isProductImageFilename(first)).toBe(true);
    expect(generateProductImageFilename('webp', '11111111-2222-4333-8444-555555555555')).toBe(
      '11111111-2222-4333-8444-555555555555.webp',
    );
  });

  it('menolak nama file di luar pola upload yang dikelola', () => {
    expect(isProductImageFilename('../foto.jpg')).toBe(false);
    expect(isProductImageFilename('indomie.webp')).toBe(false);
    expect(isProductImageFilename('11111111-2222-4333-8444-555555555555.svg')).toBe(false);
  });
});

describe('ProductImagesService', () => {
  const originalUploadDir = process.env.UPLOAD_DIR;
  let uploadRoot: string;

  beforeEach(async () => {
    uploadRoot = await mkdtemp(join(tmpdir(), 'warung-product-image-'));
    process.env.UPLOAD_DIR = uploadRoot;
  });

  afterEach(async () => {
    if (originalUploadDir === undefined) {
      delete process.env.UPLOAD_DIR;
    } else {
      process.env.UPLOAD_DIR = originalUploadDir;
    }
    await rm(uploadRoot, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('menyimpan file dengan nama acak di uploads/products tanpa memakai nama asli', async () => {
    const service = new ProductImagesService();
    const buffer = Buffer.from(JPEG_SIGNATURE);

    const saved = await service.save(
      imageFile('image/jpeg', buffer, '../../nama-asli-penting.jpg'),
    );

    expect(saved.filename).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/,
    );
    expect(saved.filename).not.toContain('nama-asli');
    expect(saved.imageUrl).toBe(`${PRODUCT_IMAGE_PUBLIC_PREFIX}${saved.filename}`);
    expect(getProductImageDir()).toBe(join(uploadRoot, 'products'));
    expect(await readFile(join(uploadRoot, 'products', saved.filename))).toEqual(buffer);
  });

  it('tidak menimpa file lama saat menyimpan gambar baru', async () => {
    const service = new ProductImagesService();

    const first = await service.save(imageFile('image/png', PNG_SIGNATURE));
    const second = await service.save(imageFile('image/webp', WEBP_SIGNATURE));

    expect(second.filename).not.toBe(first.filename);
    expect(await readFile(join(uploadRoot, 'products', first.filename))).toEqual(PNG_SIGNATURE);
    expect(await readFile(join(uploadRoot, 'products', second.filename))).toEqual(WEBP_SIGNATURE);
  });

  it('menghapus hanya file upload terkelola yang valid', async () => {
    const service = new ProductImagesService();
    const saved = await service.save(imageFile('image/jpeg', JPEG_SIGNATURE));

    await service.remove(saved.filename);

    await expect(stat(join(uploadRoot, 'products', saved.filename))).rejects.toMatchObject({
      code: 'ENOENT',
    });
    await expect(service.remove('../foto.jpg')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('ProductsService pengelolaan file upload', () => {
  it('menghapus file upload baru yang belum dipakai produk', async () => {
    const count = vi.fn().mockResolvedValue(0);
    const remove = vi.fn().mockResolvedValue(undefined);
    const service = new ProductsService(
      { product: { count } } as unknown as PrismaService,
      {} as StockService,
      { remove } as unknown as ProductImagesService,
    );
    const filename = '11111111-2222-4333-8444-555555555555.jpg';

    await service.deleteUploadedImage(filename);

    expect(count).toHaveBeenCalledWith({
      where: { imageUrl: { contains: `${PRODUCT_IMAGE_PUBLIC_PREFIX}${filename}` } },
    });
    expect(remove).toHaveBeenCalledWith(filename);
  });

  it('tidak menghapus file yang sudah dipakai produk', async () => {
    const count = vi.fn().mockResolvedValue(1);
    const remove = vi.fn();
    const service = new ProductsService(
      { product: { count } } as unknown as PrismaService,
      {} as StockService,
      { remove } as unknown as ProductImagesService,
    );

    await expect(
      service.deleteUploadedImage('11111111-2222-4333-8444-555555555555.jpg'),
    ).rejects.toThrow('Gambar masih digunakan oleh produk');
    expect(remove).not.toHaveBeenCalled();
  });

  it('menolak nama file tidak valid tanpa menyentuh database atau file', async () => {
    const count = vi.fn();
    const remove = vi.fn();
    const service = new ProductsService(
      { product: { count } } as unknown as PrismaService,
      {} as StockService,
      { remove } as unknown as ProductImagesService,
    );

    await expect(service.deleteUploadedImage('indomie.webp')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(count).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('mendelegasikan upload ke ProductImagesService', async () => {
    const save = vi.fn().mockResolvedValue({
      filename: '11111111-2222-4333-8444-555555555555.jpg',
      imageUrl: '/uploads/products/11111111-2222-4333-8444-555555555555.jpg',
    });
    const service = new ProductsService(
      {} as PrismaService,
      {} as StockService,
      { save } as unknown as ProductImagesService,
    );
    const file = imageFile('image/jpeg', JPEG_SIGNATURE);

    await expect(service.uploadImage(file)).resolves.toMatchObject({
      imageUrl: '/uploads/products/11111111-2222-4333-8444-555555555555.jpg',
    });
    expect(save).toHaveBeenCalledWith(file);
  });
});
