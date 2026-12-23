import { mkdir, rm, writeFile } from 'node:fs/promises';

import { Injectable, InternalServerErrorException } from '@nestjs/common';

import {
  buildProductImageUrl,
  generateProductImageFilename,
  getProductImageDir,
  getProductImagePath,
  productImageFilePathForSave,
  type UploadedImageFile,
  validateProductImage,
} from './product-images.storage.js';

const SAVE_ATTEMPTS = 5;

@Injectable()
export class ProductImagesService {
  async save(file: UploadedImageFile | undefined): Promise<{ filename: string; imageUrl: string }> {
    const { extension, buffer } = validateProductImage(file);
    const dir = getProductImageDir();
    await mkdir(dir, { recursive: true });

    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
      const filename = generateProductImageFilename(extension);
      const filePath = productImageFilePathForSave(filename);
      try {
        await writeFile(filePath, buffer, { flag: 'wx' });
        return { filename, imageUrl: buildProductImageUrl(filename) };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
          continue;
        }
        await rm(filePath, { force: true }).catch(() => undefined);
        throw error;
      }
    }

    throw new InternalServerErrorException('Gagal membuat nama file gambar unik');
  }

  async remove(filename: string): Promise<void> {
    await rm(getProductImagePath(filename), { force: true });
  }
}
