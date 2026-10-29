import { Module } from '@nestjs/common';

import { StockModule } from '../stock/stock.module.js';
import { TransactionsModule } from '../transactions/transactions.module.js';
import { DocumentSequenceModule } from './document-sequence.module.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';

@Module({
  imports: [DocumentSequenceModule, StockModule, TransactionsModule],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
