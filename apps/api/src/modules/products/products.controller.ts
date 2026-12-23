import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';

import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { JwtPayload } from '../../common/jwt-payload.js';
import { CreateProductDto, UpdateProductDto } from './dto/index.js';
import {
  isProductImageMimeType,
  PRODUCT_IMAGE_MAX_BYTES,
  type UploadedImageFile,
} from './product-images.storage.js';
import { ProductsService } from './products.service.js';

const productImageUploadOptions = {
  limits: {
    fileSize: PRODUCT_IMAGE_MAX_BYTES,
    files: 1,
  },
  fileFilter: (
    _req: unknown,
    file: { mimetype: string },
    callback: (error: Error | null, acceptFile: boolean) => void,
  ) => {
    if (!isProductImageMimeType(file.mimetype?.trim().toLowerCase() ?? '')) {
      callback(new BadRequestException('Format gambar harus JPG, PNG, atau WebP'), false);
      return;
    }
    callback(null, true);
  },
};

@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Post('upload-image')
  @Roles('ADMIN')
  @UseInterceptors(FileInterceptor('file', productImageUploadOptions))
  uploadImage(@UploadedFile() file: UploadedImageFile | undefined) {
    return this.productsService.uploadImage(file);
  }

  @Delete('upload-image/:filename')
  @Roles('ADMIN')
  deleteUploadedImage(@Param('filename') filename: string) {
    return this.productsService.deleteUploadedImage(filename);
  }

  @Post()
  @Roles('ADMIN')
  create(@Body() dto: CreateProductDto, @CurrentUser() user: JwtPayload) {
    return this.productsService.create(dto, user.sub);
  }

  @Get()
  @Public()
  findAll() {
    return this.productsService.findAll();
  }

  @Get('manage')
  @Roles('ADMIN')
  findAllForAdmin() {
    return this.productsService.findAllForAdmin();
  }

  @Get('pos')
  @Roles('ADMIN', 'CASHIER')
  findForPos() {
    return this.productsService.findForPos();
  }

  @Get(':id')
  @Public()
  findOne(@Param('id') id: string) {
    return this.productsService.findOne(id);
  }

  @Patch(':id')
  @Roles('ADMIN')
  update(@Param('id') id: string, @Body() dto: UpdateProductDto, @CurrentUser() user: JwtPayload) {
    return this.productsService.update(id, dto, user.sub);
  }

  @Delete(':id')
  @Roles('ADMIN')
  remove(@Param('id') id: string) {
    return this.productsService.remove(id);
  }
}
