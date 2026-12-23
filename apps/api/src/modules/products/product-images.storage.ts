import { randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';

import {
  BadRequestException,
  PayloadTooLargeException,
} from '@nestjs/common';

export const PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const PRODUCT_IMAGE_PUBLIC_PREFIX = '/uploads/products/';

const MIME_TO_EXTENSION = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;

export type ProductImageExtension = (typeof MIME_TO_EXTENSION)[keyof typeof MIME_TO_EXTENSION];
export type ProductImageMimeType = keyof typeof MIME_TO_EXTENSION;

export const PRODUCT_IMAGE_MIME_TYPES = Object.keys(MIME_TO_EXTENSION) as ProductImageMimeType[];

export type UploadedImageFile = {
  originalname?: string;
  mimetype: string;
  size: number;
  buffer?: Buffer;
};

const PRODUCT_IMAGE_FILENAME_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

export function isProductImageMimeType(mimetype: string): mimetype is ProductImageMimeType {
  return Object.prototype.hasOwnProperty.call(MIME_TO_EXTENSION, mimetype);
}

export function getUploadRootDir(): string {
  const configured = process.env.UPLOAD_DIR?.trim();
  return resolve(process.cwd(), configured || './uploads');
}

export function getProductImageDir(): string {
  return join(getUploadRootDir(), 'products');
}

export function buildProductImageUrl(filename: string): string {
  return `${PRODUCT_IMAGE_PUBLIC_PREFIX}${filename}`;
}

export function isProductImageFilename(filename: string): boolean {
  return PRODUCT_IMAGE_FILENAME_PATTERN.test(filename);
}

export function assertProductImageFilename(filename: string): void {
  if (!isProductImageFilename(filename)) {
    throw new BadRequestException('Nama file gambar tidak valid');
  }
}

export function getProductImagePath(filename: string): string {
  assertProductImageFilename(filename);
  const dir = getProductImageDir();
  const filePath = resolve(dir, filename);
  if (dirname(filePath) !== dir) {
    throw new BadRequestException('Nama file gambar tidak valid');
  }
  return filePath;
}

export function detectProductImageExtension(buffer: Buffer): ProductImageExtension | null {
  if (!Buffer.isBuffer(buffer)) return null;

  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;
  if (isJpeg) return 'jpg';

  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  if (isPng) return 'png';

  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  if (isWebp) return 'webp';

  return null;
}

export function validateProductImage(file: UploadedImageFile | undefined): {
  extension: ProductImageExtension;
  mimeType: ProductImageMimeType;
  buffer: Buffer;
} {
  if (!file) {
    throw new BadRequestException('File gambar wajib dipilih');
  }

  const declaredMime = file.mimetype?.trim().toLowerCase() ?? '';
  if (!isProductImageMimeType(declaredMime)) {
    throw new BadRequestException('Format gambar harus JPG, PNG, atau WebP');
  }

  if (typeof file.size === 'number' && file.size > PRODUCT_IMAGE_MAX_BYTES) {
    throw new PayloadTooLargeException('Ukuran gambar maksimal 5 MB');
  }

  const buffer = file.buffer;
  if (!buffer || buffer.length === 0) {
    throw new BadRequestException('File gambar kosong');
  }

  if (buffer.length > PRODUCT_IMAGE_MAX_BYTES) {
    throw new PayloadTooLargeException('Ukuran gambar maksimal 5 MB');
  }

  const extension = detectProductImageExtension(buffer);
  if (!extension) {
    throw new BadRequestException('Isi file bukan gambar JPG, PNG, atau WebP yang valid');
  }

  if (MIME_TO_EXTENSION[declaredMime] !== extension) {
    throw new BadRequestException('Tipe file tidak sesuai dengan isi gambar');
  }

  return { extension, mimeType: declaredMime, buffer };
}

export function generateProductImageFilename(
  extension: ProductImageExtension,
  uuid: string = randomUUID(),
): string {
  return `${uuid}.${extension}`;
}

export function productImageFilePathForSave(filename: string): string {
  assertProductImageFilename(filename);
  return join(getProductImageDir(), filename);
}
