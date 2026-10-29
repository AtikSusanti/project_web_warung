import { Module } from '@nestjs/common';

import { StockService } from './services/stock.service.js';
import { StockController } from './stock.controller.js';

@Module({
  controllers: [StockController],
  providers: [StockService],
  exports: [StockService],
})
export class StockModule {}
